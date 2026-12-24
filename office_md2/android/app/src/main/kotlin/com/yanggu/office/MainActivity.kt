package com.yanggu.office

import android.content.Intent
import android.database.Cursor
import android.net.Uri
import android.provider.OpenableColumns
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/**
 * Single FlutterActivity replacing 351 legacy Activities from Office_Pro_11.4.1.12.apk.
 * Exposes a minimal MethodChannel bridge for Android "Open with" (ACTION_VIEW) intents.
 */
class MainActivity : FlutterActivity() {
    private val channelName = "com.yanggu.office/intent"
    private var pendingFile: Map<String, Any>? = null
    private var channel: MethodChannel? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channelName)
        channel?.setMethodCallHandler { call, result ->
            when (call.method) {
                "consumeInitialFile" -> {
                    result.success(pendingFile)
                    pendingFile = null
                }
                else -> result.notImplemented()
            }
        }
        handleViewIntent(intent, dispatchLive = false)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleViewIntent(intent, dispatchLive = true)
    }

    private fun handleViewIntent(intent: Intent?, dispatchLive: Boolean) {
        if (intent?.action != Intent.ACTION_VIEW) return
        val uri: Uri = intent.data ?: return
        try {
            val fileName = queryDisplayName(uri) ?: uri.lastPathSegment ?: "imported_document"
            val bytes = contentResolver.openInputStream(uri)?.use { input ->
                // Guard against accidentally loading huge (>40MB) non-document files into memory
                val buf = input.readBytes()
                if (buf.size > 40 * 1024 * 1024) return
                buf
            } ?: return
            val payload = mapOf<String, Any>(
                "name" to fileName,
                "bytes" to bytes
            )
            if (dispatchLive && channel != null) {
                channel?.invokeMethod("onOpenFile", payload)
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
