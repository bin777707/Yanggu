package com.yanggu.link

import android.content.ClipData
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import java.net.Inet4Address
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import java.io.File
import android.net.wifi.WifiManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/**
 * 提供 Dart 侧需要的原生能力：
 * - link/platform：acquireMulticastLock / releaseMulticastLock，允许接收 224.0.0.167 组播发现报文。
 * - link/launcher_icon：setVariant，记录待切换的桌面图标配色。
 *
 * 桌面图标：清单中每个配色对应一个 activity-alias（.IconTeal、.IconAutumn …）。
 * 切换请求先写入 SharedPreferences，在应用进入后台（onStop）时真正启用新别名、停用旧别名，
 * 使用 DONT_KILL_APP，避免切换时杀掉进程。
 *
 * 注意：包名 com.yanggu.link 对应 `flutter create --org com.yanggu` 生成的应用包名，
 * 若你的 applicationId 不同，请同步修改本文件的 package 与目录。
 */
class MainActivity : FlutterActivity() {
    private var multicastLock: WifiManager.MulticastLock? = null
    private var nearby: LinkNearby? = null

    private val prefs by lazy { getSharedPreferences("launcher_icon", Context.MODE_PRIVATE) }

    override fun onCreate(savedInstanceState: Bundle?) {
        // 必须在 super.onCreate 之前设置窗口底色
        if (prefs.contains("window_bg")) {
            window.setBackgroundDrawable(ColorDrawable(prefs.getInt("window_bg", 0)))
        }
        super.onCreate(savedInstanceState)
        // 每次启动都把启动入口收敛为“恰好一个”，避免别名状态与记录不一致时出现双图标。
        syncLauncherAlias(prefs.getString("current", "teal") ?: "teal")
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        nearby = LinkNearby(this, flutterEngine.dartExecutor.binaryMessenger)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "link/platform")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "acquireMulticastLock" -> {
                        acquireMulticastLock()
                        result.success(null)
                    }
                    "releaseMulticastLock" -> {
                        releaseMulticastLock()
                        result.success(null)
                    }
                    else -> result.notImplemented()
                }
            }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "link/netinfo")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "listNetworks" -> result.success(listNetworks())
                    else -> result.notImplemented()
                }
            }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "link/open_file")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "open" -> {
                        val path = call.argument<String>("path")
                        result.success(path != null && openFile(path))
                    }
                    else -> result.notImplemented()
                }
            }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "link/launcher_icon")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "setWindowBackground" -> {
                        // 冷启动时窗口底色，避免 Flutter 首帧前闪出系统默认底色（仿书忆）
                        val c = call.argument<Number>("color")
                        if (c != null) prefs.edit().putInt("window_bg", c.toInt()).apply()
                        result.success(true)
                    }
                    "setVariant" -> {
                        val variant = call.argument<String>("variant")
                        if (variant != null && ICON_VARIANT.matches(variant)) {
                            prefs.edit().putString("pending", variant).apply()
                            result.success(true)
                        } else {
                            result.success(false)
                        }
                    }
                    else -> result.notImplemented()
                }
            }
    }

    /**
     * 列出所有网络的 IPv4 地址，并标注是否为 VPN、是否为 Wi-Fi / 以太网。
     * 只有 Wi-Fi / 以太网且不是 VPN 的网络才算物理网卡。
     */
    private fun listNetworks(): List<Map<String, Any?>> {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val out = mutableListOf<Map<String, Any?>>()
        for (network in cm.allNetworks) {
            val lp = cm.getLinkProperties(network) ?: continue
            val caps = cm.getNetworkCapabilities(network)
            val vpn = caps?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true
            val wifi = caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
            val eth = caps?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true
            for (la in lp.linkAddresses) {
                val addr = la.address
                if (addr !is Inet4Address) continue
                val ip = addr.hostAddress ?: continue
                out.add(
                    mapOf(
                        "name" to (lp.interfaceName ?: ""),
                        "ip" to ip,
                        "prefix" to la.prefixLength,
                        "vpn" to vpn,
                        "physical" to (wifi || eth),
                    )
                )
            }
        }
        return out
    }

    /** 用系统默认应用打开文件；没有可处理的应用时返回 false。 */
    private fun openFile(path: String): Boolean {
        val file = File(path)
        if (!file.exists()) return false
        return try {
            // getUriForFile 也可能因路径不在 FileProvider 范围内而抛出，必须放进 try。
            val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
            val ext = file.extension.lowercase()
            val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "*/*"
            val intent = Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, mime)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            // setClipData 返回 void，不能链式调用；ClipData 让部分机型稳定授予读取权限。
            intent.clipData = ClipData.newRawUri("", uri)
            try {
                startActivity(intent)
            } catch (e: android.content.ActivityNotFoundException) {
                // 没有默认应用（图片等类型常见）时交给系统选择器，而不是直接失败。
                startActivity(Intent.createChooser(intent, "打开方式"))
            }
            true
        } catch (e: Exception) {
            false
        }
    }

    override fun onStop() {
        applyPendingIcon()
        super.onStop()
    }

    private fun applyPendingIcon() {
        val pending = prefs.getString("pending", null) ?: return
        val current = prefs.getString("current", "teal") ?: "teal"
        if (pending == current) return
        if (syncLauncherAlias(pending)) {
            prefs.edit().putString("current", pending).apply()
        }
    }

    /**
     * 只保留 [variant] 对应的启动别名处于启用状态，其余全部禁用。
     * 枚举的是系统中真实存在的别名，而不是依赖记录，因此不会残留多余入口。
     * 返回 false 表示未找到目标别名（例如未打包该配色），此时保持现状。
     */
    private fun syncLauncherAlias(variant: String): Boolean {
        val pm = packageManager
        val wanted = "Icon${aliasSuffix(variant)}"
        val probe = Intent(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .setPackage(packageName)
        val aliases = pm.queryIntentActivities(probe, PackageManager.MATCH_DISABLED_COMPONENTS)
            .map { it.activityInfo.name.substringAfterLast('.') }
            .filter { it.startsWith("Icon") }
            .toSet()
        if (wanted !in aliases) return false
        for (name in aliases) {
            val state = if (name == wanted) {
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED
            } else {
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED
            }
            try {
                pm.setComponentEnabledSetting(
                    ComponentName(this, "$packageName.$name"), state, PackageManager.DONT_KILL_APP
                )
            } catch (_: IllegalArgumentException) {
                // 单个别名异常不影响其余别名
            }
        }
        return true
    }

    private fun acquireMulticastLock() {
        if (multicastLock?.isHeld == true) return
        val wifi = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
        multicastLock = wifi.createMulticastLock("link-multicast").apply {
            setReferenceCounted(false)
            acquire()
        }
    }

    private fun releaseMulticastLock() {
        multicastLock?.let { if (it.isHeld) it.release() }
        multicastLock = null
    }

    override fun onDestroy() {
        nearby?.dispose()
        nearby = null
        releaseMulticastLock()
        super.onDestroy()
    }

    companion object {
        /** 图标变体 id：配色 id（可带 _light / _dark 后缀），与清单中的 activity-alias 一一对应。 */
        private val ICON_VARIANT = Regex("^[a-z]+(_(light|dark))?$")

        /** 变体 id → 别名名称：teal_light → .IconTealLight；旧版 teal → .IconTeal（兼容入口）。 */
        private fun aliasSuffix(variant: String): String =
            variant.split('_').joinToString("") { part -> part.replaceFirstChar { it.uppercase() } }
    }
}
