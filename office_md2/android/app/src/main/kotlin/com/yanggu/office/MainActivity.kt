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
 * Single FlutterActivity replacing 351 legacy Activities from Office_Pro_11.4.1.12.apk.
 * Exposes two clean MethodChannel bridges:
 *   1. com.yanggu.office/intent — inbound ACTION_VIEW document open intents
 *   2. com.yanggu.office/engine — outbound delegation to original com.kingsoft.moffice_pro
 *      engine (PreStartActivity2 + FileProvider + save/close BroadcastReceiver) so Excel/Word/PPT/PDF
 *      retain 100% original editing, formula, chart, and rendering behavior.
 */
class MainActivity : FlutterActivity() {
    companion object {
        private const val INTENT_CHANNEL = "com.yanggu.office/intent"
        private const val ENGINE_CHANNEL = "com.yanggu.office/engine"
        private const val ORIGINAL_PKG = "com.kingsoft.moffice_pro"
        private const val ORIGINAL_ACTIVITY = "cn.wps.moffice.documentmanager.PreStartActivity2"
        private const val ACTION_WPS_SAVE = "cn.wps.moffice.file.save"
        private const val ACTION_WPS_CLOSE = "cn.wps.moffice.file.close"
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
                "getEngineStatus" -> result.success(getOriginalEngineStatus())
                "openWithOriginalEngine" -> {
                    val path = call.argument<String>("path")
                    val mimeType = call.argument<String>("mimeType") ?: "*/*"
                    val readOnly = call.argument<Boolean>("readOnly") ?: false
                    if (path.isNullOrBlank()) {
                        result.success(mapOf("ok" to false, "error" to "Empty file path"))
                    } else {
                        result.success(launchOriginalEngine(path, mimeType, readOnly))
                    }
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
    private fun getOriginalEngineStatus(): Map<String, Any?> {
        return try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(
                    ORIGINAL_PKG,
                    PackageManager.PackageInfoFlags.of(0)
                )
            } else {
                packageManager.getPackageInfo(ORIGINAL_PKG, 0)
            }
            mapOf(
                "installed" to true,
                "packageName" to ORIGINAL_PKG,
                "versionName" to info.versionName
            )
        } catch (_: PackageManager.NameNotFoundException) {
            mapOf(
                "installed" to false,
                "packageName" to ORIGINAL_PKG,
                "versionName" to null
            )
        } catch (e: Exception) {
            mapOf(
                "installed" to false,
                "packageName" to ORIGINAL_PKG,
                "versionName" to null,
                "error" to e.message
            )
        }
    }

    private fun launchOriginalEngine(path: String, mimeType: String, readOnly: Boolean): Map<String, Any?> {
        val file = File(path)
        if (!file.exists()) {
            return mapOf("ok" to false, "error" to "File not found: $path")
        }
        return try {
            val uri = FileProvider.getUriForFile(this, "${applicationContext.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                component = ComponentName(ORIGINAL_PKG, ORIGINAL_ACTIVITY)
                setDataAndType(uri, mimeType)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                if (!readOnly) {
                    addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                }
                // Verified third-party Intent extras present in Office_Pro_11.4.1.12.apk classes.dex
                putExtra("OpenMode", if (readOnly) "ReadOnly" else "Normal")
                putExtra("SendSaveBroad", true)
                putExtra("SendCloseBroad", true)
                putExtra("SavePath", file.absolutePath)
                putExtra("ThirdPackage", applicationContext.packageName)
                putExtra("ClearBuffer", true)
                putExtra("ClearTrace", true)
            }
            grantUriPermission(
                ORIGINAL_PKG,
                uri,
                if (readOnly) Intent.FLAG_GRANT_READ_URI_PERMISSION
                else Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            )
            startActivity(intent)
            mapOf("ok" to true)
        } catch (e: Exception) {
            // Secondary fallback: package-scoped VIEW intent without explicit Activity name
            try {
                val uri = FileProvider.getUriForFile(this, "${applicationContext.packageName}.fileprovider", file)
                val fallback = Intent(Intent.ACTION_VIEW).apply {
                    `package` = ORIGINAL_PKG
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
                mapOf("ok" to true)
            } catch (e2: Exception) {
                mapOf("ok" to false, "error" to (e2.message ?: e.message ?: "Unable to launch original engine"))
            }
        }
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
            // Silently ignore unreadable external URIs
        }
    }

    private fun queryDisplayName(uri: Uri): String? {
        if (uri.scheme == "file") {
            return uri.lastPathSegment
        }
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
