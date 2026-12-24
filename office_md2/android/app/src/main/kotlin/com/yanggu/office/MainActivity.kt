package com.yanggu.office

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.database.Cursor
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

/**
 * Single FlutterActivity replacing 799 legacy Activities while delegating 100% of
 * document editing, rendering, PDF, scanning, and AI operations directly to the real
 * installed native engine (zero crippled built-in toy editors):
 *   - Primary:  cn.wps.moffice_eng (WPS Office v18.25.2, 64-bit arm64-v8a)
 *   - Fallback: com.kingsoft.moffice_pro (Office Pro v11.4.1.12, legacy 32-bit)
 */
class MainActivity : FlutterActivity() {
    companion object {
        private const val INTENT_CHANNEL = "com.yanggu.office/intent"
        private const val ENGINE_CHANNEL = "com.yanggu.office/engine"
        private const val ENGINE_V18_PKG = "cn.wps.moffice_eng"
        private const val ENGINE_V11_PKG = "com.kingsoft.moffice_pro"
        private val ENGINE_PRIORITY = listOf(ENGINE_V18_PKG, ENGINE_V11_PKG)
        private const val ORIGINAL_ACTIVITY = "cn.wps.moffice.documentmanager.PreStartActivity2"
        private const val ACTION_WPS_SAVE = "cn.wps.moffice.file.save"
        private const val ACTION_WPS_CLOSE = "cn.wps.moffice.file.close"

        // Exported activities verified directly in office-oth/AndroidManifest.xml (WPS v18.25.2)
        private val V18_TOOLS = mapOf(
            "new_doc" to listOf("cn.wps.moffice.main.NewDocAction"),
            "all_docs" to listOf("cn.wps.moffice.main.AllDocAction"),
            "scan" to listOf(
                "cn.wps.moffice.scan.common.home.NewScanActivity",
                "cn.wps.moffice.scan.archive.ScanMainActivity"
            ),
            "scan_qr" to listOf("cn.wps.moffice.main.ScanQrCodeAction"),
            "pdf_home" to listOf("cn.wps.moffice.main.pdfhome.StartPDFHomeActivity"),
            "pdf_edit" to listOf("cn.wps.pdf_edit_activity"),
            "pdf2word" to listOf("cn.wps.pdf2word_activity"),
            "pdf_sign" to listOf("cn.wps.pdf_sign_activity"),
            "pdf_fill_form" to listOf("cn.wps.pdf_fill_form_activity"),
            "pdf_chat" to listOf("cn.wps.pdf_chat_activity"),
            "pdf_read_aloud" to listOf("cn.wps.pdf_read_aloud_activity"),
            "pdf_tools" to listOf("cn.wps.pdf_tools_activity"),
            "doc_tools" to listOf("cn.wps.doc_tools_activity"),
            "doc2pdf" to listOf("cn.wps.doc2pdf_activity"),
            "doc2pic" to listOf("cn.wps.doc2pic_activity"),
            "doc2longpic" to listOf("cn.wps.doc2longpic_activity"),
            "img2pdf" to listOf("cn.wps.img2pdf_activity"),
            "convert_pdf" to listOf("cn.wps.moffice.service.lite.work.exportpdf.ConvertPdfMainActivity"),
            "doc_summary" to listOf("cn.wps.doc_summary_activity"),
            "ai_spellcheck" to listOf("cn.wps.doc_ai_spellcheck_activity"),
            "ai_extract" to listOf("cn.wps.img_ai_extract_activity"),
            "img_translate" to listOf("cn.wps.img_translate_activity")
        )
    }

    private var pendingFile: Map<String, Any>? = null
    private var intentChannel: MethodChannel? = null
    private var engineChannel: MethodChannel? = null
    private var engineReceiverRegistered = false

    private val engineEventReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val action = intent?.action ?: return
            val savePath = intent.getStringExtra("SavePath")
            when (action) {
                ACTION_WPS_SAVE -> {
                    engineChannel?.invokeMethod("onEngineFileSaved", mapOf("path" to savePath))
                }
                ACTION_WPS_CLOSE -> {
                    engineChannel?.invokeMethod("onEngineFileClosed", mapOf("path" to savePath))
                }
            }
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        intentChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, INTENT_CHANNEL)
        intentChannel?.setMethodCallHandler { call, result ->
            when (call.method) {
                "consumeInitialFile" -> {
                    result.success(pendingFile)
                    pendingFile = null
                }
                else -> result.notImplemented()
            }
        }

        engineChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, ENGINE_CHANNEL)
        engineChannel?.setMethodCallHandler { call, result ->
            when (call.method) {
                "getEngineStatus" -> result.success(getInstalledEnginesStatus())
                "openWithOriginalEngine" -> {
                    val path = call.argument<String>("path")
                    val mimeType = call.argument<String>("mimeType") ?: "*/*"
                    val readOnly = call.argument<Boolean>("readOnly") ?: false
                    val preferredPkg = call.argument<String>("preferredPackage")
                    if (path.isNullOrBlank()) {
                        result.success(mapOf("ok" to false, "error" to "Empty file path"))
                    } else {
                        result.success(launchOriginalEngine(path, mimeType, readOnly, preferredPkg))
                    }
                }
                "launchEngineTool" -> {
                    val toolId = call.argument<String>("toolId") ?: ""
                    val path = call.argument<String>("path")
                    val mimeType = call.argument<String>("mimeType") ?: "*/*"
                    result.success(launchV18Tool(toolId, path, mimeType))
                }
                "openSystemChooser" -> {
                    val path = call.argument<String>("path")
                    val mimeType = call.argument<String>("mimeType") ?: "*/*"
                    if (path.isNullOrBlank()) {
                        result.success(mapOf("ok" to false, "error" to "Empty file path"))
                    } else {
                        result.success(launchSystemChooser(path, mimeType))
                    }
                }
                else -> result.notImplemented()
            }
        }

        registerEngineReceiver()
        handleViewIntent(intent, dispatchLive = false)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleViewIntent(intent, dispatchLive = true)
    }

    override fun onDestroy() {
        if (engineReceiverRegistered) {
            try {
                unregisterReceiver(engineEventReceiver)
            } catch (_: Exception) {
            }
            engineReceiverRegistered = false
        }
        super.onDestroy()
    }

    private fun registerEngineReceiver() {
        if (engineReceiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(ACTION_WPS_SAVE)
            addAction(ACTION_WPS_CLOSE)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(engineEventReceiver, filter, Context.RECEIVER_EXPORTED)
        } else {
            registerReceiver(engineEventReceiver, filter)
        }
        engineReceiverRegistered = true
    }

    @Suppress("DEPRECATION")
    private fun queryPackageVersion(pkg: String): String? {
        return try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
            } else {
                packageManager.getPackageInfo(pkg, 0)
            }
            info.versionName ?: "unknown"
        } catch (_: Exception) {
            null
        }
    }

    private fun displayNameForPkg(pkg: String): String = when (pkg) {
        ENGINE_V18_PKG -> "WPS 新版引擎 (64位 arm64-v8a)"
        ENGINE_V11_PKG -> "Office Pro 旧版引擎 (32位)"
        else -> pkg
    }

    private fun getInstalledEnginesStatus(): Map<String, Any?> {
        val installed = mutableListOf<Map<String, Any?>>()
        for (pkg in ENGINE_PRIORITY) {
            val ver = queryPackageVersion(pkg)
            if (ver != null) {
                installed.add(
                    mapOf(
                        "packageName" to pkg,
                        "versionName" to ver,
                        "displayName" to displayNameForPkg(pkg),
                        "supportsV18Tools" to (pkg == ENGINE_V18_PKG)
                    )
                )
            }
        }
        val active = installed.firstOrNull()
        return mapOf(
            "installed" to (active != null),
            "packageName" to (active?.get("packageName") ?: ENGINE_V18_PKG),
            "versionName" to active?.get("versionName"),
            "displayName" to active?.get("displayName"),
            "supportsV18Tools" to (installed.any { it["packageName"] == ENGINE_V18_PKG }),
            "availableEngines" to installed
        )
    }

    private fun resolveTargetPackage(preferredPkg: String?): String? {
        if (!preferredPkg.isNullOrBlank() && queryPackageVersion(preferredPkg) != null) {
            return preferredPkg
        }
        for (pkg in ENGINE_PRIORITY) {
            if (queryPackageVersion(pkg) != null) return pkg
        }
        return null
    }

    private fun launchOriginalEngine(
        path: String,
        mimeType: String,
        readOnly: Boolean,
        preferredPkg: String?
    ): Map<String, Any?> {
        val file = File(path)
        if (!file.exists()) {
            return mapOf("ok" to false, "error" to "File not found: $path")
        }
        val targetPkg = resolveTargetPackage(preferredPkg)
            ?: return mapOf("ok" to false, "error" to "未检测到 WPS v18.25.2 ($ENGINE_V18_PKG) 或 Office Pro ($ENGINE_V11_PKG)")

        return try {
            val uri = FileProvider.getUriForFile(this, "${applicationContext.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                component = ComponentName(targetPkg, ORIGINAL_ACTIVITY)
                setDataAndType(uri, mimeType)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                if (!readOnly) addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                putExtra("OpenMode", if (readOnly) "ReadOnly" else "Normal")
                putExtra("SendSaveBroad", true)
                putExtra("SendCloseBroad", true)
                putExtra("SavePath", file.absolutePath)
                putExtra("ThirdPackage", applicationContext.packageName)
                putExtra("ClearBuffer", true)
                putExtra("ClearTrace", true)
            }
            grantUriPermission(
                targetPkg,
                uri,
                if (readOnly) Intent.FLAG_GRANT_READ_URI_PERMISSION
                else Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            )
            startActivity(intent)
            mapOf("ok" to true, "packageName" to targetPkg)
        } catch (e: Exception) {
            try {
                val uri = FileProvider.getUriForFile(this, "${applicationContext.packageName}.fileprovider", file)
                val fallback = Intent(Intent.ACTION_VIEW).apply {
                    `package` = targetPkg
                    setDataAndType(uri, mimeType)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    if (!readOnly) addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                    putExtra("OpenMode", if (readOnly) "ReadOnly" else "Normal")
                    putExtra("SavePath", file.absolutePath)
                    putExtra("SendSaveBroad", true)
                    putExtra("SendCloseBroad", true)
                }
                startActivity(fallback)
                mapOf("ok" to true, "packageName" to targetPkg)
            } catch (e2: Exception) {
                mapOf("ok" to false, "error" to (e2.message ?: e.message ?: "Unable to launch engine"))
            }
        }
    }

    private fun launchV18Tool(toolId: String, path: String?, mimeType: String): Map<String, Any?> {
        if (queryPackageVersion(ENGINE_V18_PKG) == null) {
            return mapOf("ok" to false, "error" to "未安装 WPS v18.25.2 新版引擎 ($ENGINE_V18_PKG)")
        }
        val candidates = V18_TOOLS[toolId]
            ?: return mapOf("ok" to false, "error" to "未知工具: $toolId")

        val hasFile = !path.isNullOrBlank() && File(path).exists()
        val uri: Uri? = if (hasFile) {
            val file = File(path!!)
            FileProvider.getUriForFile(this, "${applicationContext.packageName}.fileprovider", file).also {
                grantUriPermission(
                    ENGINE_V18_PKG,
                    it,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                )
            }
        } else null

        var lastError: String? = null
        for (activity in candidates) {
            val actions = if (hasFile) listOf(Intent.ACTION_VIEW, Intent.ACTION_SEND) else listOf(Intent.ACTION_VIEW)
            for (action in actions) {
                try {
                    val intent = Intent(action).apply {
                        component = ComponentName(ENGINE_V18_PKG, activity)
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        putExtra("ThirdPackage", applicationContext.packageName)
                        if (uri != null) {
                            if (action == Intent.ACTION_SEND) {
                                type = mimeType
                                putExtra(Intent.EXTRA_STREAM, uri)
                            } else {
                                setDataAndType(uri, mimeType)
                            }
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                        }
                    }
                    startActivity(intent)
                    return mapOf("ok" to true, "activity" to activity)
                } catch (e: Exception) {
                    lastError = e.message
                }
            }
        }
        return mapOf("ok" to false, "error" to (lastError ?: "无法启动新版引擎工具"))
    }

    private fun launchSystemChooser(path: String, mimeType: String): Map<String, Any?> {
        val file = File(path)
        if (!file.exists()) {
            return mapOf("ok" to false, "error" to "File not found: $path")
        }
        return try {
            val uri = FileProvider.getUriForFile(this, "${applicationContext.packageName}.fileprovider", file)
            val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, mimeType)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }
            val chooser = Intent.createChooser(viewIntent, "选择打开方式").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(chooser)
            mapOf("ok" to true)
        } catch (e: Exception) {
            mapOf("ok" to false, "error" to (e.message ?: "Unable to open chooser"))
        }
    }

    private fun handleViewIntent(intent: Intent?, dispatchLive: Boolean) {
        if (intent?.action != Intent.ACTION_VIEW) return
        val uri: Uri = intent.data ?: return
        try {
            val fileName = queryDisplayName(uri) ?: uri.lastPathSegment ?: "imported_document"
            val bytes = contentResolver.openInputStream(uri)?.use { input ->
                val buf = input.readBytes()
                if (buf.size > 40 * 1024 * 1024) return
                buf
            } ?: return
            val payload = mapOf<String, Any>(
                "name" to fileName,
                "bytes" to bytes
            )
            if (dispatchLive && intentChannel != null) {
                intentChannel?.invokeMethod("onOpenFile", payload)
            } else {
                pendingFile = payload
            }
        } catch (_: Exception) {
        }
    }

    private fun queryDisplayName(uri: Uri): String? {
        if (uri.scheme == "file") return uri.lastPathSegment
        var cursor: Cursor? = null
        return try {
            cursor = contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            if (cursor != null && cursor.moveToFirst()) {
                val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0) cursor.getString(idx) else null
            } else {
                null
            }
        } catch (_: Exception) {
            null
        } finally {
            cursor?.close()
        }
    }
}
