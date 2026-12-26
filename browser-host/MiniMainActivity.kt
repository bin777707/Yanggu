package acr.browser.lightning

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.util.Base64
import android.util.Log
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * 豆包 mini 主入口：全屏 WebView 承载界面（assets/demo.html，经 WebViewAssetLoader 以标准 HTTPS 来源加载）。
 *
 * 界面内点击「关于豆包」底部空白区 -> JS 经 MiniBridge.postMessage 发起 openBrowser，
 * 这里直接启动应用内嵌的 Lightning 浏览器（DefaultBrowserActivity）。
 * 浏览器源码与本应用一起编译进同一个 APK，无需另行安装任何浏览器。
 */
class MiniMainActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var lastLoginHash = 0
    private var lastMsToken: String = ""

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val callback = filePathCallback
            filePathCallback = null
            if (callback != null) {
                val uris = if (result.resultCode == Activity.RESULT_OK) {
                    WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
                } else {
                    null
                }
                callback.onReceiveValue(uris)
            }
        }

    private inner class MiniBridge {
        @JavascriptInterface
        fun postMessage(message: String) {
            try {
                val obj = JSONObject(message)
                if (obj.optString("action") == "mediaPerms") {
                    runOnUiThread { requestMediaPermissions() }
                } else if (obj.optString("action") == "openLogin") {
                    val target = obj.optString("url").ifEmpty { "https://www.doubao.com/chat/" }
                    runOnUiThread { openBrowser(target) }
                } else if (obj.optString("action") == "importCookie") {
                    runOnUiThread { deliverLogin(true) }
                } else if (obj.optString("action") == "api") {
                    handleApi(obj)
                } else if (obj.optString("action") == "openBrowser") {
                    val url = obj.optString("url")
                    runOnUiThread { openBrowser(url) }
                }
            } catch (t: Throwable) {
                Log.w(TAG, "bad bridge message: $message", t)
            }
        }
    }

    private inner class MiniChromeClient : WebChromeClient() {

        override fun onShowFileChooser(
            webView: WebView?,
            filePathCallback: ValueCallback<Array<Uri>>?,
            fileChooserParams: FileChooserParams?
        ): Boolean {
            this@MiniMainActivity.filePathCallback?.onReceiveValue(null)
            this@MiniMainActivity.filePathCallback = filePathCallback
            val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
            }
            return try {
                fileChooserLauncher.launch(intent)
                true
            } catch (t: Throwable) {
                Log.w(TAG, "file chooser launch failed", t)
                this@MiniMainActivity.filePathCallback = null
                false
            }
        }

        override fun onJsAlert(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
            if (result == null) return false
            AlertDialog.Builder(this@MiniMainActivity)
                .setMessage(message)
                .setPositiveButton(android.R.string.ok) { _, _ -> result.confirm() }
                .setOnCancelListener { result.cancel() }
                .show()
            return true
        }

        override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
            if (result == null) return false
            AlertDialog.Builder(this@MiniMainActivity)
                .setMessage(message)
                .setPositiveButton(android.R.string.ok) { _, _ -> result.confirm() }
                .setNegativeButton(android.R.string.cancel) { _, _ -> result.cancel() }
                .setOnCancelListener { result.cancel() }
                .show()
            return true
        }

        override fun onJsPrompt(
            view: WebView?,
            url: String?,
            message: String?,
            defaultValue: String?,
            result: JsPromptResult?
        ): Boolean {
            if (result == null) return false
            val input = EditText(this@MiniMainActivity).apply {
                setText(defaultValue ?: "")
                setSelection(text.length)
            }
            AlertDialog.Builder(this@MiniMainActivity)
                .setMessage(message)
                .setView(input)
                .setPositiveButton(android.R.string.ok) { _, _ -> result.confirm(input.text.toString()) }
                .setNegativeButton(android.R.string.cancel) { _, _ -> result.cancel() }
                .setOnCancelListener { result.cancel() }
                .show()
            return true
        }

        override fun onPermissionRequest(request: PermissionRequest?) {
            // 本地演示界面：直接授予音视频采集（界面内的语音/视频功能）
            request?.grant(request.resources)
        }

        override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
            if (consoleMessage != null) {
                Log.d(TAG, "[js] ${consoleMessage.message()} @${consoleMessage.sourceId()}:${consoleMessage.lineNumber()}")
            }
            return true
        }
    }

    @Suppress("DEPRECATION")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webView = WebView(this)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            useWideViewPort = true
            loadWithOverviewMode = true
        }
        webView.addJavascriptInterface(MiniBridge(), "MiniBridge")

        // 以 HTTPS 来源加载 assets 内的单文件界面，localStorage / 网络请求行为与普通网页一致
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }
        }
        webView.webChromeClient = MiniChromeClient()

        // 新系统强制边到边：给 WebView 加系统栏内边距，顶栏不被状态栏遮挡
        ViewCompat.setOnApplyWindowInsetsListener(webView) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }

        setContentView(webView)
        webView.loadUrl("https://appassets.androidplatform.net/assets/demo.html")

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

    private fun requestMediaPermissions() {
        val need = mutableListOf<String>()
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            need.add(Manifest.permission.CAMERA)
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            need.add(Manifest.permission.RECORD_AUDIO)
        }
        if (need.isNotEmpty()) {
            requestPermissions(need.toTypedArray(), 7)
        }
    }

    private fun deliverLogin(force: Boolean) {
        if (!::webView.isInitialized) return
        val cookie = try {
            CookieManager.getInstance().getCookie("https://www.doubao.com/chat/")
                ?: CookieManager.getInstance().getCookie("https://www.doubao.com")
                ?: ""
        } catch (t: Throwable) { "" }
        val hasSession = cookie.split(';').any { it.trim().startsWith("sessionid=") }
        if (!hasSession) {
            if (force) {
                webView.evaluateJavascript("window.__nativeLogin&&window.__nativeLogin(null)", null)
            }
            return
        }
        val h = cookie.hashCode()
        if (!force && h == lastLoginHash) return
        lastLoginHash = h
        val payload = JSONObject().put("cookie", cookie).put("session", true).toString()
        webView.evaluateJavascript("window.__nativeLogin&&window.__nativeLogin($payload)", null)
    }

    private fun handleApi(obj: JSONObject) {
        val id = obj.optString("id")
        if (id.isEmpty()) return
        var urlStr = obj.optString("url")
        val hdrs = obj.optJSONObject("headers")
        // 签名请求（带 Authorization 头，如 TOP/ImageX 网关）查询串被签名覆盖，禁止改动 URL
        val hasSignedAuth = hdrs != null && hdrs.keys().asSequence().any { it.equals("Authorization", ignoreCase = true) }
        val tk = lastMsToken
        if (!hasSignedAuth && tk.isNotEmpty() && urlStr.contains("doubao.com") && !urlStr.contains("msToken=")) {
            urlStr += (if (urlStr.contains("?")) "&" else "?") + "msToken=" + URLEncoder.encode(tk, "UTF-8")
        }
        val method = obj.optString("method", "GET").uppercase()
        val stream = obj.optBoolean("stream", false)
        val bodyStr = if (obj.has("body") && !obj.isNull("body")) obj.optString("body") else null
        val bodyB64 = if (obj.has("bodyB64") && !obj.isNull("bodyB64")) obj.optString("bodyB64") else null
        Thread {
            var status = 0
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    connectTimeout = 15000
                    readTimeout = if (stream) 120000 else 60000
                    instanceFollowRedirects = true
                }
                val ck = try { CookieManager.getInstance().getCookie(urlStr) ?: "" } catch (t: Throwable) { "" }
                if (ck.isNotEmpty()) conn.setRequestProperty("Cookie", ck)
                conn.setRequestProperty("User-Agent", WebSettings.getDefaultUserAgent(this@MiniMainActivity))
                var hasAcceptEnc = false
                if (hdrs != null) {
                    val keys = hdrs.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        if (k.equals("Cookie", ignoreCase = true)) continue
                        if (k.equals("Accept-Encoding", ignoreCase = true)) hasAcceptEnc = true
                        conn.setRequestProperty(k, hdrs.optString(k))
                    }
                }
                if (!hasAcceptEnc) conn.setRequestProperty("Accept-Encoding", "identity")
                if (!bodyB64.isNullOrEmpty()) {
                    conn.doOutput = true
                    conn.outputStream.use { it.write(Base64.decode(bodyB64, Base64.DEFAULT)) }
                } else if (bodyStr != null) {
                    conn.doOutput = true
                    conn.outputStream.use { it.write(bodyStr.toByteArray(Charsets.UTF_8)) }
                }
                status = conn.responseCode
                try {
                    val h = conn.getHeaderField("x-ms-token")
                    if (!h.isNullOrEmpty()) lastMsToken = h
                } catch (t: Throwable) { }
                val input = try { conn.inputStream } catch (e: Exception) { conn.errorStream }
                if (stream) {
                    val reader = input?.bufferedReader(Charsets.UTF_8)
                    if (reader != null) {
                        while (true) {
                            val line = reader.readLine() ?: break
                            val chunk = line + "\n"
                            this@MiniMainActivity.runOnUiThread { deliverChunk(id, chunk, false, status) }
                        }
                    }
                    this@MiniMainActivity.runOnUiThread { deliverChunk(id, "", true, status) }
                } else {
                    val text = input?.bufferedReader(Charsets.UTF_8)?.readText() ?: ""
                    this@MiniMainActivity.runOnUiThread { deliverResult(id, status, text) }
                }
            } catch (t: Throwable) {
                Log.w(TAG, "api request failed: $urlStr", t)
                this@MiniMainActivity.runOnUiThread {
                    if (stream) deliverChunk(id, "", true, status) else deliverResult(id, status, "")
                }
            } finally {
                conn?.disconnect()
            }
        }.start()
    }

    private fun deliverResult(id: String, status: Int, body: String) {
        if (!::webView.isInitialized) return
        val js = "window.__apiResult&&window.__apiResult(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(body) + ")"
        webView.evaluateJavascript(js, null)
    }

    private fun deliverChunk(id: String, chunk: String, done: Boolean, status: Int) {
        if (!::webView.isInitialized) return
        val js = "window.__apiChunk&&window.__apiChunk(" + JSONObject.quote(id) + "," + JSONObject.quote(chunk) + "," + done + "," + status + ")"
        webView.evaluateJavascript(js, null)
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

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) webView.onResume()
        try { deliverLogin(false) } catch (t: Throwable) { }
    }

    override fun onPause() {
        if (::webView.isInitialized) webView.onPause()
        super.onPause()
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
