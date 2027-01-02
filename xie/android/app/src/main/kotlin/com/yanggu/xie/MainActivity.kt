package com.yanggu.xie

import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.widget.Toast
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import moe.shizuku.server.IShizukuService
import moe.shizuku.server.IRemoteProcess
import rikka.shizuku.Shizuku
import rikka.shizuku.ShizukuBinderWrapper
import rikka.shizuku.SystemServiceHelper
import java.io.BufferedReader
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.security.MessageDigest
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

/**
 * 颉 —— 临时 Root 启动器（唯一链路：GhostLock 5.4 / CVE-2026-43499）
 *
 * 职责划分：
 *   Flutter 只负责 UI 与呈现；所有特权动作都走这里，且只通过 Shizuku(shell) 执行。
 *
 * 载荷调用方式（来自 R0rt1z2/GhostLock@5.4 的 root.sh，已核对）：
 *   preload 无参运行，成功标志 "Su daemon ready"，
 *   root 证明写 /data/local/tmp/ghostlock.proof，su 客户端装到 /data/local/tmp/su，
 *   su 失败时退化为 127.0.0.1:9999 的 bind shell。
 */
class MainActivity : FlutterActivity() {

    private val ctrlChannel = "xie/ctrl"
    private val logChannel = "xie/log"

    private var events: EventChannel.EventSink? = null
    private val main = Handler(Looper.getMainLooper())
    private val pool = Executors.newCachedThreadPool()
    private val logRing = ArrayList<String>()
    private val logLock = Any()

    private var proc: IRemoteProcess? = null
    @Volatile private var running = false
    private var runLogFile: File? = null
    private var lastVerdict: String = "none"

    private var permissionResult: MethodChannel.Result? = null

    // ---------------------------------------------------------------- lifecycle

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Shizuku.addRequestPermissionResultListener { requestCode, grantResult ->
            if (requestCode == REQ_SHIZUKU_PERMISSION) {
                val ok = grantResult == PackageManager.PERMISSION_GRANTED
                main.post {
                    permissionResult?.success(ok)
                    permissionResult = null
                    emitState("idle")
                }
            }
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        EventChannel(flutterEngine.dartExecutor.binaryMessenger, logChannel)
            .setStreamHandler(object : EventChannel.StreamHandler {
                override fun onListen(args: Any?, sink: EventChannel.EventSink?) {
                    events = sink
                }

                override fun onCancel(args: Any?) {
                    events = null
                }
            })

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, ctrlChannel)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "status" -> result.success(shizukuStatus())
                    "requestPermission" -> requestShizukuPermission(result)
                    "installShizuku" -> result.success(installBundledShizuku())
                    "openApp" -> { openShizukuApp(call.argument<String>("pkg") ?: ""); result.success(true) }
                    "prepare" -> pool.execute { result.success(preparePayload()) }
                    "start" -> {
                        val timeout = (call.argument<Int>("timeoutSec") ?: 600).toLong()
                        startRun(timeout, result)
                    }
                    "stop" -> { stopRun(); result.success(true) }
                    "exportLog" -> pool.execute { result.success(exportLog()) }
                    "clearLog" -> { synchronized(logLock) { logRing.clear() }; result.success(true) }
                    "deviceInfo" -> pool.execute { result.success(deviceInfo()) }
                    "adbHint" -> result.success(adbStartHint())
                    "openWirelessDebug" -> { openWirelessDebugging(); result.success(true) }
                    "reboot" -> pool.execute { result.success(shellRun("svc power reboot 2>&1 || reboot 2>&1", 20000)) }
                    "verdict" -> result.success(lastVerdict)
                    else -> result.notImplemented()
                }
            }
    }

    override fun onDestroy() {
        stopRun()
        pool.shutdownNow()
        super.onDestroy()
    }

    // ------------------------------------------------------------------ logging

    private fun logLine(src: String, text: String) {
        val line = if (src == "out") text else "· $text"
        synchronized(logLock) {
            logRing.add(line)
            if (logRing.size > 40000) logRing.subList(0, 5000).clear()
        }
        try {
            runLogFile?.let { f ->
                FileOutputStream(f, true).use { out ->
                    out.write((line + "\n").toByteArray())
                    out.flush()
                }
            }
        } catch (_: Throwable) {
        }
        main.post { events?.success(mapOf("t" to "log", "src" to src, "line" to line)) }
    }

    private fun emitState(state: String, code: Int? = null) {
        val m = HashMap<String, Any?>()
        m["t"] = "state"
        m["state"] = state
        m["code"] = code
        main.post { events?.success(m) }
    }

    private fun emitVerdict(kind: String, detail: Map<String, Any?>) {
        lastVerdict = kind
        val m = HashMap<String, Any?>(detail)
        m["t"] = "verdict"
        m["kind"] = kind
        main.post { events?.success(m) }
    }

    // ------------------------------------------------------------------ Shizuku

    private fun shizukuStatus(): Map<String, Any?> {
        val m = HashMap<String, Any?>()
        val installed = try {
            packageManager.getPackageInfo(SHIZUKU_PKG, 0) != null
        } catch (_: Throwable) {
            false
        }
        val running = try {
            Shizuku.pingBinder()
        } catch (_: Throwable) {
            false
        }
        var granted = 0
        var version = -1
        if (running) {
            granted = try {
                Shizuku.checkSelfPermission()
            } catch (_: Throwable) {
                0
            }
            version = try {
                Shizuku.getVersion()
            } catch (_: Throwable) {
                -1
            }
        }
        m["installed"] = installed
        m["running"] = running
        m["granted"] = granted == PackageManager.PERMISSION_GRANTED
        m["version"] = version
        m["uid"] = try {
            if (running && granted == PackageManager.PERMISSION_GRANTED)
                rikka.shizuku.Shizuku.getUid() else -1
        } catch (_: Throwable) {
            -1
        }
        m["fork"] = SHIZUKU_FORK_NAME
        m["forkVersion"] = SHIZUKU_FORK_VERSION
        return m
    }

    private fun requestShizukuPermission(result: MethodChannel.Result) {
        if (!Shizuku.pingBinder()) {
            result.success(false)
            return
        }
        if (Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED) {
            result.success(true)
            return
        }
        permissionResult = result
        try {
            Shizuku.requestPermission(REQ_SHIZUKU_PERMISSION)
        } catch (t: Throwable) {
            permissionResult = null
            logLine("app", "请求 Shizuku 授权失败：${t.message}")
            result.success(false)
        }
    }

    /** 内置 Shizuku-Next（分支版）安装：assets 里的 apk → 系统安装器（FileProvider） */
    private fun installBundledShizuku(): Map<String, Any?> {
        val m = HashMap<String, Any?>()
        try {
            val list = assets.list("shizuku") ?: emptyArray()
            val apkName = list.firstOrNull { it.endsWith(".apk") }
                ?: return mapOf(
                    "ok" to false,
                    "message" to "APK 未打包进 App（构建时没取到 Shizuku-Next），请手动安装分支版"
                )
            val dir = File(getExternalFilesDir(null), "apk").apply { mkdirs() }
            val out = File(dir, "Shizuku-Next.apk")
            assets.open("shizuku/$apkName").use { input ->
                FileOutputStream(out).use { o -> input.copyTo(o) }
            }
            out.setReadable(true, false)
            logLine("app", "内置分支版已解出：${out.absolutePath}（${out.length()} 字节）")

            val uri = androidx.core.content.FileProvider.getUriForFile(
                this, "$packageName.fileprovider", out
            )
            val i = Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(i)
            m["ok"] = true
            m["path"] = out.absolutePath
            m["message"] = "已调用系统安装器，请确认安装 Shizuku-Next（首次需允许『安装未知应用』）"
        } catch (t: Throwable) {
            logLine("app", "调起安装器失败：${t.javaClass.simpleName} ${t.message}")
            m["ok"] = false
            m["message"] = "调起安装器失败：${t.message ?: t.javaClass.simpleName}"
        }
        return m
    }

    /** 给有电脑的人：一条 adb 命令把分支版服务拉起来（无线调试开启后）。 */
    private fun adbStartHint(): String {
        val pkg = SHIZUKU_PKG
        val paths = listOf(
            "/storage/emulated/0/Android/data/$pkg/start.sh",
            "/storage/emulated/0/Android/data/$pkg/files/start.sh",
            "/sdcard/Android/data/$pkg/start.sh"
        )
        return "adb shell sh ${paths[0]}\n" +
            "# 若提示找不到，试：\n" +
            "#   adb shell sh ${paths[1]}\n" +
            "#   adb shell sh ${paths[2]}\n" +
            "# 或者：adb shell pm grant $pkg android.permission.WRITE_SECURE_SETTINGS"
    }

    /** 直接跳到系统「无线调试」页（Shizuku 的启动靠它）。 */
    private fun openWirelessDebugging() {
        val candidates = listOf(
            Intent("android.settings.APPLICATION_DEVELOPMENT_SETTINGS"),
            Intent(android.provider.Settings.ACTION_SETTINGS)
        )
        for (i in candidates) {
            try {
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(i)
                return
            } catch (_: Throwable) {
            }
        }
        toast("打不开开发者选项，请手动进 设置 → 开发者选项 → 无线调试")
    }

    private fun openShizukuApp(pkg: String) {
        val target = if (pkg.isNotBlank()) pkg else SHIZUKU_PKG
        try {
            val i = packageManager.getLaunchIntentForPackage(target)
            if (i != null) {
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(i)
            } else {
                toast("没有找到 $target")
            }
        } catch (t: Throwable) {
            toast("打开失败：${t.message}")
        }
    }

    // --------------------------------------------------------------- sh helpers

    /** 通过 Shizuku 以 shell 身份执行一段 sh，收集输出（带超时）。 */
    private fun shellRun(script: String, timeoutMs: Long = 30000): String {
        if (!shizukuReady()) return "E_SHIZUKU: 未授权 Shizuku"
        val sb = StringBuilder()
        var shell: Shell? = null
        try {
            val sh = spawn(script)
            shell = sh
            val err = StringBuilder()
            val t2 = Thread {
                try {
                    BufferedReader(InputStreamReader(sh.err)).use { r ->
                        r.forEachLine { err.append(it).append('\n') }
                    }
                } catch (_: Throwable) {
                }
            }
            t2.start()
            BufferedReader(InputStreamReader(sh.out)).use { r ->
                r.forEachLine { sb.append(it).append('\n') }
            }
            t2.join(2000)
            sh.remote.waitFor()
            if (err.isNotEmpty()) sb.append(err)
        } catch (t: Throwable) {
            sb.append("E_SHIZUKU: ").append(t.message ?: t.javaClass.simpleName).append('\n')
        } finally {
            shell?.destroy()
        }
        return sb.toString()
    }

    /** Shizuku 服务端 Binder（v11+ 直接用 getBinder，老版本走 SystemServiceHelper 包装）。 */
    private fun shizukuService(): IShizukuService {
        val binder = Shizuku.getBinder() ?: throw IllegalStateException("Shizuku binder 已断开")
        val preV11 = try {
            Shizuku.isPreV11()
        } catch (_: Throwable) {
            false
        }
        val target = if (preV11) {
            ShizukuBinderWrapper(SystemServiceHelper.getSystemService("shizuku"))
        } else {
            binder
        }
        return IShizukuService.Stub.asInterface(target)
    }

    private class Shell {
        val remote: IRemoteProcess
        val out: java.io.InputStream
        val err: java.io.InputStream

        constructor(remote: IRemoteProcess) {
            this.remote = remote
            this.out = ParcelFileDescriptor.AutoCloseInputStream(remote.inputStream)
            this.err = ParcelFileDescriptor.AutoCloseInputStream(remote.errorStream)
        }

        fun destroy() = try {
            remote.destroy()
        } catch (_: Throwable) {
        }
    }

    /** 以 shell 身份起一个 sh -c <script>，拿到流。 */
    private fun spawn(script: String): Shell =
        Shell(shizukuService().newProcess(arrayOf("sh", "-c", script), null, null))

    private fun shizukuReady(): Boolean = try {
        Shizuku.pingBinder() && Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED
    } catch (_: Throwable) {
        false
    }

    // ---------------------------------------------------------------- payload

    private fun payloadDir(): File = File(getExternalFilesDir(null), "payload")

    private fun preparePayload(): Map<String, Any?> {
        val m = HashMap<String, Any?>()
        val dir = payloadDir()
        try {
            dir.mkdirs()
            val preload = File(dir, "preload")
            assets.open("payload/preload").use { input ->
                FileOutputStream(preload).use { out -> input.copyTo(out) }
            }
            preload.setExecutable(true, false)
            preload.setReadable(true, false)
            val conf = File(dir, "ionstack-pgim10.conf")
            try {
                assets.open("payload/ionstack-pgim10.conf").use { input ->
                    FileOutputStream(conf).use { out -> input.copyTo(out) }
                }
                conf.setReadable(true, false)
            } catch (_: Throwable) {
                // conf 可选：GhostLock 会退回内置 target.h 的值
            }
            m["ok"] = true
            m["path"] = preload.absolutePath
            m["size"] = preload.length()
            m["sha256"] = sha256(preload)
            m["conf"] = conf.exists()
            m["confSha256"] = if (conf.exists()) sha256(conf) else ""
            try {
                m["payloadVersion"] = assets.open("payload/VERSION").use {
                    it.readBytes().toString(Charsets.UTF_8).trim()
                }
            } catch (_: Throwable) {
                m["payloadVersion"] = "ghostlock54-pgim10"
            }
        } catch (t: Throwable) {
            m["ok"] = false
            m["message"] = t.message ?: t.javaClass.simpleName
        }
        return m
    }

    private fun sha256(f: File): String = try {
        val md = MessageDigest.getInstance("SHA-256")
        f.inputStream().use { input ->
            val buf = ByteArray(1 shl 16)
            while (true) {
                val r = input.read(buf)
                if (r <= 0) break
                md.update(buf, 0, r)
            }
        }
        md.digest().joinToString("") { "%02x".format(it) }
    } catch (_: Throwable) {
        ""
    }

    // ------------------------------------------------------------------- run

    private fun stamp(): String =
        SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date())

    private fun startRun(timeoutSec: Long, result: MethodChannel.Result) {
        if (running) {
            result.success(false)
            return
        }
        if (!shizukuReady()) {
            logLine("app", "Shizuku 未授权，无法启动（先完成①②）")
            result.success(false)
            return
        }
        running = true
        result.success(true)

        pool.execute {
            val ts = stamp()
            val dir = File(filesDir, "logs").apply { mkdirs() }
            runLogFile = File(dir, "run-$ts.log")
            synchronized(logLock) { logRing.clear() }
            emitState("running")
            emitVerdict("none", mapOf("detail" to "运行中"))

            val payload = preparePayload()
            if (payload["ok"] != true) {
                logLine("app", "载荷解包失败：${payload["message"]}")
                finishRun(-1, "fail", "载荷解包失败")
                return@execute
            }
            val pdir = payloadDir().absolutePath
            logLine("app", "载荷 $pdir/preload  size=${payload["size"]}  sha256=${payload["sha256"]}")
            logLine("app", "conf=${if (payload["conf"] == true) "ionstack-pgim10.conf 已内置（device 端 /data/local/tmp/xie/ionstack.conf）" else "无（用编译进 target.h 的偏移）"}")

            // 0) 环境证据（这些正是失败时最需要看的东西）
            logLine("app", "采集设备环境…")
            val env = shellRun(ENV_PROBE, 20000)
            env.split('\n').filter { it.isNotBlank() }.forEach { logLine("env", it) }

            // 1) 准备远端目录并跑 preload
            val script = buildString {
                append("set -u\n")
                append("D=/data/local/tmp/xie\n")
                append("APP='").append(pdir).append("'\n")
                append("rm -rf \"\$D\"; mkdir -p \"\$D\" || { echo XIE_STAGE_FAIL=1; exit 90; }\n")
                append("cp -f \"\$APP/preload\" \"\$D/preload\" 2>&1 || { echo XIE_STAGE_FAIL=2; exit 91; }\n")
                append("chmod 755 \"\$D/preload\" 2>&1 || { echo XIE_STAGE_FAIL=3; exit 92; }\n")
                append("if [ -f \"\$APP/ionstack-pgim10.conf\" ]; then cp -f \"\$APP/ionstack-pgim10.conf\" \"\$D/ionstack.conf\"; export IONSTACK_CONFIG=\"\$D/ionstack.conf\"; echo XIE_CONF=ionstack.conf; fi\n")
                append("rm -f /data/local/tmp/ghostlock.proof /data/local/tmp/su\n")
                append("echo XIE_PRELOAD_SHA=\$(sha256sum \"\$D/preload\" 2>/dev/null | cut -d' ' -f1)\n")
                append("echo XIE_STAGE_OK=1\n")
                append("cd \"\$D\" || exit 93\n")
                append("exec ./preload\n")
            }
            logLine("app", "在 /data/local/tmp/xie 启动 GhostLock（超时 ${timeoutSec}s）…")

            var exitCode = -1
            var timedOut = false
            val started = System.currentTimeMillis()
            var shell: Shell? = null
            try {
                val sh = spawn(script)
                shell = sh
                proc = sh.remote
                val errThread = Thread {
                    try {
                        BufferedReader(InputStreamReader(sh.err)).use { r ->
                            r.forEachLine { logLine("err", it) }
                        }
                    } catch (_: Throwable) {
                    }
                }
                errThread.start()
                val deadline = started + timeoutSec * 1000
                BufferedReader(InputStreamReader(sh.out)).use { r ->
                    var line = r.readLine()
                    while (line != null) {
                        logLine("out", line)
                        if (System.currentTimeMillis() > deadline) {
                            timedOut = true
                            sh.destroy()
                            break
                        }
                        line = r.readLine()
                    }
                }
                errThread.join(3000)
                exitCode = try {
                    sh.remote.waitFor()
                } catch (_: Throwable) {
                    -1
                }
            } catch (t: Throwable) {
                logLine("err", "启动失败：${t.javaClass.simpleName} ${t.message}")
                logLine("app", "→ 常见原因：Shizuku 服务已断开（掉线）、被系统冻结、或 /data/local/tmp 不可写")
                exitCode = -2
            } finally {
                shell?.destroy()
                proc = null
            }

            val elapsed = (System.currentTimeMillis() - started) / 1000
            logLine("app", "preload 结束 code=$exitCode 用时 ${elapsed}s${if (timedOut) "（超时被终止）" else ""}")

            // 2) 结果取证
            logLine("app", "读取 root 证明与 su 状态…")
            val post = shellRun(POST_PROBE, 25000)
            post.split('\n').filter { it.isNotBlank() }.forEach { logLine("verdict", it) }

            val verdict = decide(exitCode, timedOut, post)
            emitVerdict(verdict.first, verdict.second)
            finishRun(exitCode, verdict.first, verdict.second["hint"] as? String ?: "")
        }
    }

    private fun finishRun(code: Int, kind: String, hint: String) {
        running = false
        emitState(if (kind == "ready" || kind == "partial") "done" else "failed", code)
        logLine("app", "结束：$kind${if (hint.isNotBlank()) " —— $hint" else ""}")
        logLine("app", "日志已写入 App 私有目录，点『导出到 Download』生成诊断包")
    }

    private fun stopRun() {
        running = false
        try {
            proc?.destroy()
        } catch (_: Throwable) {
        }
        proc = null
        emitState("stopped")
        logLine("app", "已请求停止")
    }

    /** 与 root.sh 的判据对齐，并给出可执行的下一步。 */
    private fun decide(
        exitCode: Int,
        timedOut: Boolean,
        post: String
    ): Pair<String, Map<String, Any?>> {
        val text = synchronized(logLock) { logRing.joinToString("\n") }
        val proof = post.contains("ROOTED uid=")
        val ready = text.contains("Su daemon ready")
        val suInstallFailed = text.contains("Su install failed")
        val marks = ArrayList<String>()
        if (text.contains("Slide kaslr leak failed")) marks.add("slide_leak")
        if (text.contains("abandoning boot")) marks.add("abandon_boot")
        if (text.contains("no ionroot near newest")) marks.add("ionroot")
        if (text.contains("write did not land")) marks.add("write")
        if (text.contains("Su install failed")) marks.add("su_install")

        val m = HashMap<String, Any?>()
        m["marks"] = marks
        m["elapsedExit"] = exitCode
        m["timedOut"] = timedOut

        return when {
            ready -> {
                m["hint"] = "已拿到 root：/data/local/tmp/su -c id 可直接用（重启失效）"
                Pair("ready", m)
            }
            proof || suInstallFailed -> {
                m["hint"] = "内存原语成功但 su 客户端没装好：可用 127.0.0.1:9999 bind shell"
                Pair("partial", m)
            }
            marks.contains("slide_leak") -> {
                m["hint"] = "KASLR/bootid 泄漏失败 → 优先怀疑 conf 里 slide_sysctl_bootid 推算值，改 /data/local/tmp/xie/ionstack.conf 后重试"
                Pair("fail", m)
            }
            marks.contains("write") -> {
                m["hint"] = "读写没落地 → 检查 kernel_phys_load / PAGE_OFFSET（39 位）与 scratch 页"
                Pair("fail", m)
            }
            marks.contains("ionroot") -> {
                m["hint"] = "ashmem 入口附近找不到 ionroot → ashmem_misc 入口偏移或内核状态已被上次尝试污染（重启后重试）"
                Pair("fail", m)
            }
            timedOut -> {
                m["hint"] = "超时：内核可能已卡住，建议重启后重试一次"
                Pair("timeout", m)
            }
            exitCode == -2 -> {
                m["hint"] = "进程没起来 → Shizuku 掉线或 /data/local/tmp 不可写（用内置 Shizuku-Next 的 watchdog 重启服务）"
                Pair("fail", m)
            }
            else -> {
                m["hint"] = "未知失败：导出诊断包（含环境 + 全量日志）再分析"
                Pair("fail", m)
            }
        }
    }

    // ------------------------------------------------------------- 诊断包导出

    private fun exportLog(): Map<String, Any?> {
        val m = HashMap<String, Any?>()
        val header = StringBuilder()
        header.append("# 颉 诊断包（临时 Root 启动器）\n")
        header.append("# 生成时间：").append(SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date())).append('\n')
        header.append("# 机型：").append(Build.MANUFACTURER).append(' ').append(Build.MODEL)
            .append("  device=").append(Build.DEVICE).append("  product=").append(Build.PRODUCT).append('\n')
        header.append("# Android：").append(Build.VERSION.RELEASE).append(" (SDK ")
            .append(Build.VERSION.SDK_INT).append(")  build=").append(Build.DISPLAY).append('\n')
        header.append("# App：").append(packageName).append("  Shizuku 分支：")
            .append(SHIZUKU_FORK_NAME).append(' ').append(SHIZUKU_FORK_VERSION).append('\n')
        header.append("# 最后判定：").append(lastVerdict).append('\n')
        header.append("# ------------------------------------------------------------------\n")
        header.append("# [环境]\n")
        header.append(if (shizukuReady()) shellRun(ENV_PROBE, 20000) else "Shizuku 未授权，环境未采集\n")
        header.append("# [载荷]\n")
        val pd = payloadDir()
        val preload = File(pd, "preload")
        header.append("# preload=").append(preload.absolutePath)
            .append(" size=").append(if (preload.exists()) preload.length() else -1)
            .append(" sha256=").append(if (preload.exists()) sha256(preload) else "-").append('\n')
        val conf = File(pd, "ionstack-pgim10.conf")
        if (conf.exists()) {
            header.append("# ---- ionstack-pgim10.conf ----\n")
            header.append(conf.readText()).append('\n')
            header.append("# ---- /conf ----\n")
        }
        header.append("# ------------------------------------------------------------------\n")
        header.append("# [运行日志]\n")

        val body = StringBuilder()
        body.append(header)
        synchronized(logLock) { logRing.forEach { body.append(it).append('\n') } }
        val text = body.toString()

        val name = "颉-诊断-${stamp()}.log"
        var savedPath = ""
        // ① MediaStore（无需任何权限，Android 10+）
        try {
            val values = android.content.ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, "text/plain")
                if (Build.VERSION.SDK_INT >= 29) {
                    put(MediaStore.MediaColumns.RELATIVE_PATH, "Download")
                }
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            if (uri != null) {
                contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(text.toByteArray())
                    out.flush()
                }
                savedPath = "/storage/emulated/0/Download/$name"
                logLine("app", "诊断包已写入 Download（MediaStore）：$savedPath")
            }
        } catch (t: Throwable) {
            logLine("app", "MediaStore 写入失败：${t.message}")
        }
        // ② 再用 Shizuku(shell) 兜底落一份，确保「放 Download 不被限制」
        if (shizukuReady()) {
            try {
                val b64 = android.util.Base64.encodeToString(text.toByteArray(), android.util.Base64.NO_WRAP)
                val target = "/sdcard/Download/$name"
                val tmp = "/data/local/tmp/xie-export.b64"
                var off = 0
                shellRun("rm -f $tmp", 10000)
                while (off < b64.length) {
                    val chunk = b64.substring(off, minOf(off + 60000, b64.length))
                    shellRun("printf %s '$chunk' >> $tmp", 20000)
                    off += 60000
                }
                val out = shellRun(
                    "base64 -d $tmp > '$target' 2>&1; echo RC=\$?; ls -l '$target' 2>&1; rm -f $tmp",
                    30000
                )
                out.split('\n').filter { it.isNotBlank() }.forEach { logLine("app", "shell: $it") }
                if (out.contains("RC=0")) {
                    if (savedPath.isEmpty()) savedPath = target
                    m["shellPath"] = target
                }
            } catch (t: Throwable) {
                logLine("app", "shell 导出失败：${t.message}")
            }
        }
        m["ok"] = savedPath.isNotEmpty()
        m["path"] = savedPath
        m["bytes"] = text.toByteArray().size
        if (savedPath.isEmpty()) m["message"] = "没有可用落点（Shizuku 未授权且 MediaStore 失败）"
        return m
    }

    private fun deviceInfo(): Map<String, Any?> {
        val m = HashMap<String, Any?>()
        m["shizuku"] = shizukuStatus()
        m["payload"] = preparePayload()
        m["env"] = if (shizukuReady()) shellRun(ENV_PROBE, 20000) else "Shizuku 未授权"
        m["verdict"] = lastVerdict
        return m
    }

    private fun toast(s: String) = main.post {
        Toast.makeText(this, s, Toast.LENGTH_SHORT).show()
    }

    companion object {
        private const val REQ_SHIZUKU_PERMISSION = 4242
        private const val SHIZUKU_PKG = "moe.shizuku.privileged.api"
        private const val SHIZUKU_FORK_NAME = "Shizuku-Next (rushiranpise fork)"
        private const val SHIZUKU_FORK_VERSION = "v14.0.49-next"

        /** 失败时最需要的一屏证据：内核身份、SELinux、受限开关、设备节点权限、Shizuku 自身状态。 */
        private const val ENV_PROBE = """
id
getprop ro.product.device; getprop ro.build.display.id
uname -a
cat /proc/version
getenforce 2>&1
cat /proc/sys/kernel/kptr_restrict 2>&1
cat /proc/sys/kernel/perf_event_paranoid 2>&1
ls -l /dev/uhid /dev/ashmem /dev/configfs 2>&1
ls -l /data/local/tmp 2>&1 | head -30
cat /proc/sys/kernel/random/boot_id 2>&1
command -v busybox
command -v sha256sum
command -v base64
command -v nc
"""
        private const val POST_PROBE = """
echo ===proof===
cat /data/local/tmp/ghostlock.proof 2>&1
echo ===su===
ls -l /data/local/tmp/su /data/local/tmp/xie/su 2>&1
/data/local/tmp/su -c id 2>&1 | head -3
echo ===end===
"""
    }
}
