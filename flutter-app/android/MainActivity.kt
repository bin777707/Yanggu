package com.yanggu.doubao_mini

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

/**
 * 内置完整开源浏览器（Lightning Browser，MPL-2.0，CI 从源码构建后整包嵌入
 * assets/browser.apk）。首次打开时走系统安装器装上，之后经 ACTION_VIEW 直达；
 * 安装完成回到本应用时自动打开目标链接。
 */
class MainActivity : FlutterActivity() {
    private var pendingUrl: String? = null
    private val browserPackage = "acr.browser.lightning"

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "mini/browser")
            .setMethodCallHandler { call, result ->
                if (call.method == "openBrowser") {
                    val url = call.argument<String>("url") ?: ""
                    openBrowser(url)
                    result.success(null)
                } else {
                    result.notImplemented()
                }
            }
    }

    override fun onResume() {
        super.onResume()
        val u = pendingUrl
        if (u != null && isBrowserInstalled()) {
            pendingUrl = null
            launchBrowser(u)
        }
    }

    private fun isBrowserInstalled(): Boolean {
        return try {
            packageManager.getPackageInfo(browserPackage, 0)
            true
        } catch (e: PackageManager.NameNotFoundException) {
            false
        }
    }

    private fun launchBrowser(url: String) {
        val intent = packageManager.getLaunchIntentForPackage(browserPackage) ?: return
        intent.action = Intent.ACTION_VIEW
        val target = when {
            url.startsWith("http://") || url.startsWith("https://") -> url
            url.isBlank() -> "https://www.bing.com"
            else -> "https://www.bing.com/search?q=" + Uri.encode(url)
        }
        intent.data = Uri.parse(target)
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            startActivity(intent)
        } catch (e: Exception) {
        }
    }

    private fun openBrowser(url: String) {
        if (isBrowserInstalled()) {
            launchBrowser(url)
            return
        }
        pendingUrl = url
        if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
            val settings = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:$packageName")
            )
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                startActivity(settings)
            } catch (e: Exception) {
            }
            return
        }
        try {
            val out = File(cacheDir, "browser.apk")
            assets.open("flutter_assets/assets/browser.apk").use { input ->
                out.outputStream().use { output -> input.copyTo(output) }
            }
            val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", out)
            val install = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(install)
        } catch (e: Exception) {
            // 安装发起失败时保留 pendingUrl：用户手动安装后回到应用会自动打开
        }
    }
}
