package acr.browser.lightning

import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import org.json.JSONObject

/**
 * 豆包 mini 主入口：全屏 WebView 承载界面（assets/demo.html）。
 *
 * 界面内点击「关于豆包」底部空白区 -> JS 经 MiniBridge.postMessage 发起 openBrowser，
 * 这里直接启动应用内嵌的 Lightning 浏览器（DefaultBrowserActivity）。
 * 浏览器源码与本应用一起编译进同一个 APK，无需另行安装任何浏览器。
 */
class MiniMainActivity : ComponentActivity() {

    private lateinit var webView: WebView

    private inner class MiniBridge {
        @JavascriptInterface
        fun postMessage(message: String) {
            try {
                val obj = JSONObject(message)
                if (obj.optString("action") == "openBrowser") {
                    val url = obj.optString("url")
                    runOnUiThread { openBrowser(url) }
                }
            } catch (t: Throwable) {
                Log.w(TAG, "bad bridge message: $message", t)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webView = WebView(this)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            useWideViewPort = true
            loadWithOverviewMode = true
        }
        webView.addJavascriptInterface(MiniBridge(), "MiniBridge")
        webView.webViewClient = WebViewClient()
        setContentView(webView)
        webView.loadUrl("file:///android_asset/demo.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript("window.__miniBack ? window.__miniBack() : false") { result ->
                    if (result != "true") {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        })
    }

    private fun openBrowser(rawUrl: String) {
        var url = rawUrl.trim()
        if (url.isEmpty()) url = "https://www.doubao.com/"
        if (!url.contains("://")) url = "https://$url"
        val uri = Uri.parse(url)
        // 优先同应用隐式 VIEW（命中内嵌浏览器 DefaultBrowserActivity 的过滤器）
        val implicit = Intent(Intent.ACTION_VIEW, uri).apply {
            setPackage(packageName)
            addCategory(Intent.CATEGORY_BROWSABLE)
        }
        try {
            startActivity(implicit)
            return
        } catch (t: Throwable) {
            Log.w(TAG, "implicit browser intent failed, fallback explicit", t)
        }
        val explicit = Intent(Intent.ACTION_VIEW, uri).apply {
            component = ComponentName(packageName, "acr.browser.lightning.DefaultBrowserActivity")
        }
        try {
            startActivity(explicit)
        } catch (t: Throwable) {
            Log.w(TAG, "explicit browser intent failed", t)
        }
    }

    override fun onDestroy() {
        if (::webView.isInitialized) {
            webView.destroy()
        }
        super.onDestroy()
    }

    companion object {
        private const val TAG = "MiniMainActivity"
    }
}
