package acr.browser.lightning

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ComponentName
import android.content.Intent
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.drawable.GradientDrawable
import android.graphics.Matrix
import android.media.ExifInterface
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.util.Log
import android.util.Size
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
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.KeyEvent
import android.view.WindowManager
import android.os.SystemClock
import android.content.ContentValues
import android.content.pm.ActivityInfo
import java.io.ByteArrayInputStream
import java.io.FileInputStream
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.core.app.ActivityOptionsCompat
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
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
    private var photoFile: File? = null
    // 权限被授予后要自动继续的动作：camera / picker / chatCamera
    private var pendingPermAction: String = ""

    // 套壳网页版对话层（全屏覆盖主界面，无原生顶栏；浮动小药丸接管拍照/相册，拍照走裁剪存系统相册、再由网页原生入口选取上传）
    private var rootFrame: FrameLayout? = null
    private var chatRoot: FrameLayout? = null
    private var chatWebView: WebView? = null
    private var chatLoading: FrameLayout? = null
    private var chatPill: LinearLayout? = null
    private var chatFileCallback: ValueCallback<Array<Uri>>? = null
    private var chatPhotoFile: File? = null
    private var chatOpen = false
    private var chatPillBg: GradientDrawable? = null
    private var chatBackBg: GradientDrawable? = null
    private var chatSpinner: ProgressBar? = null
    private var chatLoadTip: TextView? = null
    private val chatChromeTexts = mutableListOf<TextView>()
    private var chatChromeDark = false
    private var chatCropRoot: FrameLayout? = null
    private var chatCropImage: ImageView? = null
    private var chatCropBox: CropBoxView? = null
    private var chatCropBitmap: Bitmap? = null
    private var chatCropTemp: File? = null
    private var chatCropOpen = false
    private var appThemeDark = false
    private var themeReloadGuard = ""

    private val chatFileLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val callback = chatFileCallback
            chatFileCallback = null
            hideChatLoading()
            val uris = if (result.resultCode == Activity.RESULT_OK) {
                try {
                    WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
                } catch (t: Throwable) {
                    Log.w(TAG, "parse chat picker result failed", t)
                    null
                }
            } else {
                null
            }
            // 网页自身附件入口的选择器：结果原样交还网页（悬浮拍照走裁剪存相册流程，不经此处）
            callback?.onReceiveValue(uris)
            // 取消选择：不留任何遮罩/暂存状态
        }

    private val chatCameraLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val pending = readPendingCapture()
            val f = chatPhotoFile ?: pending.first
            chatPhotoFile = null
            clearPendingCapture()
            hideChatLoading()
            if (result.resultCode == Activity.RESULT_OK) {
                val src = f ?: File(tempPhotoDir(), "chat_capture.jpg")
                Thread {
                    try {
                        val bmp = resolveCapturedBitmap(result.data, f, pending.second) ?: throw IllegalStateException("empty")
                        runOnUiThread { showChatCrop(bmp, src) }
                    } catch (t: Throwable) {
                        Log.w(TAG, "chat camera decode failed", t)
                        try { src.delete() } catch (t2: Throwable) { }
                        runOnUiThread { nativeToast("照片处理失败，请重试") }
                    }
                }.start()
            } else {
                try { f?.delete() } catch (t: Throwable) { }
            }
        }

    private val permLauncher =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            deliverPerms()
            runPendingPermAction()
        }

    private val cameraLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val pending = readPendingCapture()
            val f = photoFile ?: pending.first
            photoFile = null
            clearPendingCapture()
            if (result.resultCode == Activity.RESULT_OK) {
                Thread {
                    try {
                        val bmp = resolveCapturedBitmap(result.data, f, pending.second)
                        if (bmp != null) {
                            val url = bitmapToDataUrl(bmp, 88)
                            val name = f?.name ?: "camera.jpg"
                            runOnUiThread { deliverPhoto(url, name) }
                        } else {
                            Log.w(TAG, "camera capture empty: file=" + (f?.absolutePath ?: "null") + " len=" + (f?.length() ?: -1L))
                            runOnUiThread { deliverPhoto(null, "error") }
                        }
                    } catch (t: Throwable) {
                        Log.w(TAG, "camera photo failed", t)
                        runOnUiThread { deliverPhoto(null, "error") }
                    } finally {
                        try { f?.delete() } catch (t2: Throwable) { }
                    }
                }.start()
            } else {
                try { f?.delete() } catch (t: Throwable) { }
                deliverPhoto(null, "cancel")
            }
        }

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
                    val kind = obj.optString("for")
                    runOnUiThread { requestMediaPermissions("", kind) }
                } else if (obj.optString("action") == "takePhoto") {
                    runOnUiThread { takePhoto() }
                } else if (obj.optString("action") == "listImages") {
                    runOnUiThread { listImages() }
                } else if (obj.optString("action") == "openChatWeb") {
                    val u = obj.optString("url")
                    val t = obj.optString("title")
                    val ck = obj.optString("cookie")
                    runOnUiThread { openChatWeb(u, t, ck) }
                } else if (obj.optString("action") == "closeChatWeb") {
                    runOnUiThread { closeChatWeb() }
                } else if (obj.optString("action") == "permStatus") {
                    runOnUiThread { deliverPerms() }
                } else if (obj.optString("action") == "shellTheme") {
                    val dark = obj.optBoolean("dark")
                    runOnUiThread {
                        appThemeDark = dark
                        themeReloadGuard = ""
                        applyShellChromeTheme(dark)
                        applyWebForceDark(dark)
                        if (chatOpen) forceWebTheme(dark)
                    }
                } else if (obj.optString("action") == "openAppSettings") {
                    runOnUiThread { openAppSettings() }
                } else if (obj.optString("action") == "cacheAvatar") {
                    val u = obj.optString("url")
                    if (u.isNotEmpty()) Thread { cacheAvatarNative(u) }.start()
                } else if (obj.optString("action") == "cacheImg") {
                    val u = obj.optString("url")
                    if (u.isNotEmpty()) Thread { cacheImageNative(u) }.start()
                } else if (obj.optString("action") == "savePhoto") {
                    val d = obj.optString("data")
                    val n = obj.optString("name").ifEmpty { "IMG_" + System.currentTimeMillis() + ".jpg" }
                    if (d.isNotEmpty()) Thread { savePhotoNative(d, n) }.start()
                } else if (obj.optString("action") == "openGame") {
                    val entry = obj.optString("entry")
                    val title = obj.optString("title")
                    val orient = obj.optString("orientation")
                    val imported = obj.optBoolean("imported", false)
                    val gid = obj.optString("gameId").ifEmpty { "game" }
                    val prof = obj.optString("profile")
                    runOnUiThread { openGame(entry, title, orient, imported, gid, prof) }
                } else if (obj.optString("action") == "gameStatus") {
                    Thread { deliverGameStatus() }.start()
                } else if (obj.optString("action") == "importGameHtml") {
                    runOnUiThread { importGameHtml() }
                } else if (obj.optString("action") == "openMcExternal") {
                    openMcExternal()
                } else if (obj.optString("action") == "fetchImages") {
                    val ids = obj.optJSONArray("ids") ?: JSONArray()
                    val wanted = List(ids.length()) { ids.optLong(it) }.filter { it > 0 }
                    Thread { fetchImages(wanted) }.start()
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
                } else if (obj.optString("action") == "storageInfo") {
                    Thread { deliverStorageInfo() }.start()
                } else if (obj.optString("action") == "clearStorage") {
                    val what = obj.optString("what").ifEmpty { "all" }
                    Thread { clearStorage(what) }.start()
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
            // createIntent 内部已按 input[multiple] 设置 EXTRA_ALLOW_MULTIPLE，无需额外处理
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

    private inner class ChatChromeClient : WebChromeClient() {
        override fun onShowFileChooser(
            webView: WebView?,
            filePathCallback: ValueCallback<Array<Uri>>?,
            fileChooserParams: FileChooserParams?
        ): Boolean {
            // 网页自身附件入口：标准通道，结果原样交还网页（悬浮按钮的拍照/相册走临时文件注入通道）
            hideChatLoading()
            chatFileCallback?.onReceiveValue(null)
            chatFileCallback = filePathCallback
            val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            }
            return try {
                chatFileLauncher.launch(intent)
                true
            } catch (t: Throwable) {
                Log.w(TAG, "chat file chooser failed", t)
                chatFileCallback = null
                false
            }
        }

        override fun onProgressChanged(view: WebView?, newProgress: Int) {
            super.onProgressChanged(view, newProgress)
            if (newProgress >= 90) hideChatLoading()
        }

        override fun onPermissionRequest(request: PermissionRequest?) {
            request?.grant(request.resources)
        }
    }

    private inner class ChatWebClient : WebViewClient() {
        override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
            super.onPageStarted(view, url, favicon)
            forceWebTheme(appThemeDark)
        }

        override fun onPageFinished(view: WebView?, url: String?) {
            super.onPageFinished(view, url)
            if (!shellRetryFailed) { shellRetryCount = 0; shellPageFailed = false }
            shellRetryFailed = false
            injectCleanScript()
            forceWebTheme(appThemeDark)
            Handler(Looper.getMainLooper()).postDelayed({ detectChatPageTheme() }, 900)
            Handler(Looper.getMainLooper()).postDelayed({ detectChatPageTheme() }, 2600)
            Handler(Looper.getMainLooper()).postDelayed({ probeChatContent(url) }, 2600)
            Handler(Looper.getMainLooper()).postDelayed({ probeChatContent(url) }, 4200)
            // 原生加载层撤下：网页自身的 loading 画面不直接展示给用户
            Handler(Looper.getMainLooper()).postDelayed({ hideChatLoading() }, 450)
        }

        override fun onReceivedError(view: WebView?, request: android.webkit.WebResourceRequest?, error: android.webkit.WebResourceError?) {
            super.onReceivedError(view, request, error)
            val main = if (Build.VERSION.SDK_INT >= 26) request?.isForMainFrame == true else true
            if (main) {
                val u = request?.url?.toString() ?: view?.url ?: ""
                val code = error?.errorCode ?: -1
                val netErr = code == WebViewClient.ERROR_CONNECT || code == WebViewClient.ERROR_IO || code == WebViewClient.ERROR_TIMEOUT || code == WebViewClient.ERROR_HOST_LOOKUP || code == WebViewClient.ERROR_UNKNOWN
                if (netErr) shellRetryFailed = true
                if (netErr && u.contains("doubao.com") && shellRetryCount < 2) {
                    shellRetryCount++
                    val v = view
                    Handler(Looper.getMainLooper()).postDelayed({ try { v?.reload() } catch (t: Throwable) { } }, 1000L + shellRetryCount * 800L)
                    return
                }
                shellPageFailed = true
                hideChatLoading()
                try { Toast.makeText(this@MiniMainActivity, "网页版对话加载失败，已切换为直连阅读模式", Toast.LENGTH_LONG).show() } catch (t: Throwable) { }
                if (u.isNotEmpty() && shellFailNotifiedUrl != u) { shellFailNotifiedUrl = u; notifyShellFail(u) }
            }
        }
    }

    @Suppress("DEPRECATION")
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.action == "com.larus.nova.EXIT_ALL") finishAffinity()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (intent?.action == "com.larus.nova.EXIT_ALL") { finishAffinity(); return }
        webView = WebView(this)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_NO_CACHE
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

        // 根容器：主界面 WebView 与套壳网页版对话层共用同一容器，系统栏内边距统一加在容器上
        val frame = FrameLayout(this)
        rootFrame = frame
        frame.addView(webView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        // 新系统强制边到边：给根容器加系统栏内边距，顶栏不被状态栏遮挡
        ViewCompat.setOnApplyWindowInsetsListener(frame) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }

        setContentView(frame)

        Thread { startupStorageHygiene() }.start()

        webView.loadUrl("https://appassets.androidplatform.net/assets/demo.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (chatCropOpen) {
                    hideChatCrop(true)
                    return
                }
                if (chatOpen) {
                    closeChatWeb()
                    return
                }
                webView.evaluateJavascript("window.__miniBack ? window.__miniBack() : false") { result ->
                    if (result != "true") {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        })
    }

    private fun hasPerm(p: String): Boolean =
        checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED

    // 照片访问：Android 13+ READ_MEDIA_IMAGES（或部分访问），更早 READ_EXTERNAL_STORAGE
    private fun hasPhotosPerm(): Boolean {
        return if (Build.VERSION.SDK_INT >= 33) {
            hasPerm("android.permission.READ_MEDIA_IMAGES") ||
                hasPerm("android.permission.READ_MEDIA_VISUAL_USER_SELECTED")
        } else {
            hasPerm(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
    }

    private fun permStatusJson(): JSONObject {
        return JSONObject()
            .put("camera", hasPerm(Manifest.permission.CAMERA))
            .put("mic", hasPerm(Manifest.permission.RECORD_AUDIO))
            .put("photos", hasPhotosPerm())
    }

    private fun deliverPerms() {
        if (!::webView.isInitialized) return
        val js = "window.__nativePerms&&window.__nativePerms(" + permStatusJson().toString() + ")"
        webView.evaluateJavascript(js, null)
    }

    /**
     * 按场景最小化申请权限，避免一上来弹相机+麦克风+相册三连弹窗：
     * kind=camera 只申请相机；picker 只申请相册；call 申请麦克风+相机；空=全部（旧行为）
     * @param after 权限拿到后自动继续的动作："camera" / "picker" / ""（仅请求并回传状态）
     */
    private fun requestMediaPermissions(after: String, kind: String = "") {
        pendingPermAction = after
        val need = mutableListOf<String>()
        fun addCam() { if (!hasPerm(Manifest.permission.CAMERA)) need.add(Manifest.permission.CAMERA) }
        fun addMic() { if (!hasPerm(Manifest.permission.RECORD_AUDIO)) need.add(Manifest.permission.RECORD_AUDIO) }
        fun addPhotos() {
            if (!hasPhotosPerm()) {
                if (Build.VERSION.SDK_INT >= 33) {
                    need.add("android.permission.READ_MEDIA_IMAGES")
                    if (Build.VERSION.SDK_INT >= 34) need.add("android.permission.READ_MEDIA_VISUAL_USER_SELECTED")
                } else if (Build.VERSION.SDK_INT >= 23) {
                    need.add(Manifest.permission.READ_EXTERNAL_STORAGE)
                }
            }
        }
        when (kind) {
            "camera" -> addCam()
            "picker" -> addPhotos()
            "call" -> { addMic(); addCam() }
            else -> { addCam(); addMic(); addPhotos() }
        }
        if (need.isEmpty()) {
            deliverPerms()
            runPendingPermAction()
        } else {
            permLauncher.launch(need.toTypedArray())
        }
    }

    private fun runPendingPermAction() {
        val act = pendingPermAction
        pendingPermAction = ""
        when (act) {
            "camera" -> if (hasPerm(Manifest.permission.CAMERA)) launchCamera() else deliverPhoto(null, "denied")
            "chatCamera" -> if (hasPerm(Manifest.permission.CAMERA)) launchChatCamera() else {
                try { webView.evaluateJavascript("toast&&toast('相机权限未开启')", null) } catch (t: Throwable) { }
            }
            "picker" -> if (hasPhotosPerm()) Thread { listImagesImpl() }.start() else deliverImageList(JSONArray(), true)
        }
    }

    private fun deliverPhoto(dataUrl: String?, name: String) {
        if (!::webView.isInitialized) return
        val js = "window.__nativePhoto&&window.__nativePhoto(" +
            (if (dataUrl == null) "null" else JSONObject.quote(dataUrl)) + "," + JSONObject.quote(name) + ")"
        webView.evaluateJavascript(js, null)
    }

    /* ---------------- 套壳网页版对话 ---------------- */

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun ensureChatShell() {
        if (chatWebView != null) return
        val frame = rootFrame ?: return
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#FFFFFF"))
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        }
        val wv = WebView(this).apply {
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowContentAccess = true
                databaseEnabled = true
                userAgentString = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
                cacheMode = WebSettings.LOAD_DEFAULT
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                useWideViewPort = true
                loadWithOverviewMode = true
                setSupportZoom(true)
                builtInZoomControls = true
                displayZoomControls = false
            }
            // 与主界面共用同一 Cookie 存储，网页版登录态互通
            try { CookieManager.getInstance().setAcceptCookie(true) } catch (t: Throwable) { }
            try { CookieManager.getInstance().setAcceptThirdPartyCookies(this, true) } catch (t: Throwable) { }
            webChromeClient = ChatChromeClient()
            webViewClient = ChatWebClient()
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        }
        chatWebView = wv
        applyWebForceDark(appThemeDark)
        root.addView(wv)
        // 浮动小药丸：半透明白底细边框，贴近网页自身视觉；只跟随输入法上浮，不设原生顶栏
        val pillBg = GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(18).toFloat()
            setColor(Color.parseColor("#E8FFFFFF"))
            setStroke(dp(1), Color.parseColor("#14000000"))
        }
        fun pillBtn(text: String, onClick: () -> Unit): TextView {
            return TextView(this).apply {
                this.text = text
                textSize = 13f
                setTextColor(Color.parseColor("#1F2328"))
                gravity = Gravity.CENTER
                setPadding(dp(13), dp(8), dp(13), dp(8))
                isClickable = true
                isFocusable = true
                setOnClickListener { onClick() }
            }
        }
        val pill = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = pillBg
            if (Build.VERSION.SDK_INT >= 21) elevation = dp(4).toFloat()
        }
        val camBtn = pillBtn("拍照") { takeChatPhoto() }
        chatChromeTexts.add(camBtn)
        pill.addView(camBtn)
        chatPill = pill
        chatPillBg = pillBg
        val pillLp = FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.END)
        pillLp.setMargins(0, 0, dp(14), dp(76))
        pill.layoutParams = pillLp
        root.addView(pill)
        // 左上小圆返回：半透明白底与网页白底融为一体（系统返回手势同样可用）
        val backBg = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Color.parseColor("#E8FFFFFF"))
            setStroke(dp(1), Color.parseColor("#14000000"))
        }
        val backBtn = TextView(this).apply {
            text = "‹"
            textSize = 22f
            setTextColor(Color.parseColor("#1F2328"))
            gravity = Gravity.CENTER
            setPadding(0, 0, dp(2), dp(2))
            background = backBg
            isClickable = true
            isFocusable = true
            setOnClickListener { closeChatWeb() }
        }
        val backLp = FrameLayout.LayoutParams(dp(36), dp(36), Gravity.TOP or Gravity.START)
        backLp.setMargins(dp(12), dp(10), 0, 0)
        backBtn.layoutParams = backLp
        chatChromeTexts.add(backBtn)
        chatBackBg = backBg
        root.addView(backBtn)
        // 跟随输入法：键盘弹起时药丸整体上浮，避免压住网页输入框
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            try {
                val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
                pillLp.bottomMargin = dp(76) + ime
                pill.layoutParams = pillLp
            } catch (t: Throwable) { }
            insets
        }
        // 原生加载层：纯白底 + 小灰转圈 + 「加载中」，与网页自身白底加载融为一体（无品牌装饰）
        val loading = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#FFFFFF"))
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        }
        val center = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
        }
        val spinner = ProgressBar(this).apply {
            isIndeterminate = true
            try {
                if (Build.VERSION.SDK_INT >= 21) {
                    indeterminateTintList = ColorStateList.valueOf(Color.parseColor("#B9BEC6"))
                }
            } catch (t: Throwable) { }
            layoutParams = LinearLayout.LayoutParams(dp(30), dp(30)).apply { gravity = Gravity.CENTER_HORIZONTAL }
        }
        val tip = TextView(this).apply {
            text = "加载中"
            textSize = 12f
            setTextColor(Color.parseColor("#9AA0A6"))
            gravity = Gravity.CENTER
            val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { gravity = Gravity.CENTER_HORIZONTAL }
            lp.topMargin = dp(10)
            layoutParams = lp
        }
        center.addView(spinner)
        center.addView(tip)
        loading.addView(center, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        loading.setOnClickListener { hideChatLoading() }
        chatLoading = loading
        chatSpinner = spinner
        chatLoadTip = tip
        applyShellChromeTheme(chatChromeDark)
        root.visibility = View.GONE
        loading.visibility = View.GONE
        frame.addView(root)
        frame.addView(loading)
        chatRoot = root
    }

    private fun openChatWeb(url: String, _title: String, cookie: String = "") {
        ensureChatShell()
        shellFailNotifiedUrl = ""
        probeRetryUrl = ""
        shellRetryCount = 0
        shellRetryFailed = false
        shellProbeOk = false
        applyWebForceDark(appThemeDark)
        applyShellChromeTheme(appThemeDark)
        try {
            if (cookie.isNotBlank()) {
                val cm = CookieManager.getInstance()
                cm.setAcceptCookie(true)
                cookie.split(';').forEach { p ->
                    val kv = p.trim()
                    if (kv.contains('=')) cm.setCookie("https://www.doubao.com", kv)
                }
                cm.flush()
            }
        } catch (t: Throwable) { }
        if (chatWebView == null) return
        chatOpen = true
        hideSoftKeyboard()
        chatRoot?.visibility = View.VISIBLE
        try { webView.onPause() } catch (t: Throwable) { }
        val target = url.ifEmpty { "https://www.doubao.com/chat/" }
        if (chatWebView?.url != target || shellPageFailed) {
            shellPageFailed = false
            showChatLoading()
            // 兜底：6 秒后无论如何撤下加载层，绝不把用户困在 loading 上
            Handler(Looper.getMainLooper()).postDelayed({ if (chatOpen) hideChatLoading() }, 6000)
            chatWebView?.loadUrl(target)
            Handler(Looper.getMainLooper()).postDelayed({
                if (chatOpen && !shellProbeOk && probeRetryUrl != target) probeChatContent(target)
            }, 9000)
        } else {
            hideChatLoading()
            injectCleanScript()
            detectChatPageTheme()
        }
        chatWebView?.onResume()
        chatWebView?.requestFocus()
    }

    private fun showChatLoading() {
        chatLoading?.visibility = View.VISIBLE
    }

    private fun hideChatLoading() {
        chatLoading?.visibility = View.GONE
    }

    private fun hideSoftKeyboard() {
        try {
            val imm = getSystemService(android.view.inputmethod.InputMethodManager::class.java)
            val token = currentFocus?.windowToken ?: chatWebView?.windowToken ?: webView.windowToken
            if (imm != null && token != null) imm.hideSoftInputFromWindow(token, 0)
        } catch (t: Throwable) { }
    }

    private fun toastViaMain(msg: String) {
        try {
            if (::webView.isInitialized) {
                webView.evaluateJavascript("toast&&toast(" + JSONObject.quote(msg) + ")", null)
            }
        } catch (t: Throwable) { }
    }

    private fun closeChatWeb() {
        if (!chatOpen) return
        chatOpen = false
        chatFileCallback?.onReceiveValue(null)
        chatFileCallback = null
        if (chatCropOpen) hideChatCrop(true)
        chatRoot?.visibility = View.GONE
        hideChatLoading()
        chatWebView?.onPause()
        hideSoftKeyboard()
        Thread { purgeShellTempFiles() }.start()
        try { webView.onResume() } catch (t: Throwable) { }
        // 网页版里登录/操作后把最新 Cookie 同步回主界面的数据层（有登录态才提示）
        try {
            CookieManager.getInstance().flush()
            val ck = CookieManager.getInstance().getCookie("https://www.doubao.com/chat/") ?: ""
            if (ck.split(';').any { it.trim().startsWith("sessionid=") }) deliverLogin(true)
        } catch (t: Throwable) { }
    }

    private fun tempPhotoDir(): File = File(cacheDir, "miniphoto").apply { mkdirs() }

    // 关壳/启动时清理套壳临时文件（固定名覆盖写入，正常路径下投递后即删，这里兜底防残留）
    private fun purgeShellTempFiles() {
        try {
            val dir = File(cacheDir, "miniphoto")
            dir.listFiles()?.forEach { f ->
                val n = f.name
                if (n == "chat_capture.jpg" || n == "chat_upload.jpg" || n.startsWith("up_")) {
                    try { f.delete() } catch (t: Throwable) { }
                }
            }
        } catch (t: Throwable) { }
    }

    // 套壳浮动件主题：跟随所在网页的明暗（网页深色时药丸/返回钮/加载层同步变深，与页面融为一体）
    private fun applyShellChromeTheme(dark: Boolean) {
        chatChromeDark = dark
        try {
            val bg = Color.parseColor(if (dark) "#E81B1B1F" else "#E8FFFFFF")
            val stroke = Color.parseColor(if (dark) "#26FFFFFF" else "#14000000")
            chatPillBg?.setColor(bg)
            chatPillBg?.setStroke(dp(1), stroke)
            chatBackBg?.setColor(bg)
            chatBackBg?.setStroke(dp(1), stroke)
            val tc = Color.parseColor(if (dark) "#F2F2F5" else "#1F2328")
            chatChromeTexts.forEach { it.setTextColor(tc) }
            try { chatRoot?.setBackgroundColor(Color.parseColor(if (dark) "#000000" else "#FFFFFF")) } catch (t: Throwable) { }
            chatLoading?.setBackgroundColor(Color.parseColor(if (dark) "#111113" else "#FFFFFF"))
            chatLoadTip?.setTextColor(Color.parseColor(if (dark) "#8E8E93" else "#9AA0A6"))
            if (Build.VERSION.SDK_INT >= 21) {
                chatSpinner?.indeterminateTintList = ColorStateList.valueOf(Color.parseColor(if (dark) "#5A5A5E" else "#B9BEC6"))
            }
        } catch (t: Throwable) { }
    }

    private fun applyWebForceDark(dark: Boolean) {
        val wv = chatWebView ?: return
        try {
            val cls = Class.forName("androidx.webkit.WebSettingsCompat")
            val m = cls.getMethod("setForceDarkBehavior", android.webkit.WebSettings::class.java, Int::class.javaPrimitiveType)
            val off = try { cls.getField("FORCE_DARK_BEHAVIOR_FORCE_DARK_OFF").getInt(null) } catch (t: Throwable) { 0 }
            val on = try { cls.getField("FORCE_DARK_BEHAVIOR_FORCE_DARK_ON").getInt(null) } catch (t: Throwable) { 1 }
            m.invoke(null, wv.settings, if (dark) on else off)
            try { cls.getMethod("setForceDark", android.webkit.WebSettings::class.java, Boolean::class.javaPrimitiveType).invoke(null, wv.settings, dark) } catch (t: Throwable) { }
        } catch (t: Throwable) { }
    }

    // 让网页版跟随应用主题：纠偏网页自身的主题标记与已存偏好；明暗仍不一致时由检测流程重载一次
    private fun forceWebTheme(dark: Boolean) {
        val wv = chatWebView ?: return
        val js = "(function(){try{var dark=" + dark + ";var root=document.documentElement;" +
            "if(root){root.style.colorScheme=dark?'dark':'light';root.setAttribute('data-theme',dark?'dark':'light');}" +
            "[root,document.body].forEach(function(el){if(!el)return;try{el.classList.toggle('dark',dark);el.classList.toggle('light',!dark);el.classList.toggle('theme-dark',dark);el.classList.toggle('theme-light',!dark);}catch(e){}});" +
            "}catch(e){}})()"
        wv.evaluateJavascript(js, null)
        injectDarkVars(dark)
    }

    // Dark-Reader 式动态翻转：把网页 :root 的 CSS 变量颜色按明度翻转（原文存档防二次翻转），
    // 与 Chromium 强制深色算法叠加，让豆包网页跟随软件的亮/暗状态（进会话前按 appThemeDark 启用）
    private fun injectDarkVars(dark: Boolean) {
        val wv = chatWebView ?: return
        val js = "(function(){try{" +
            "var st=document.getElementById('__miniDarkVars');" +
            "if(!" + dark + "){if(st)st.remove();try{delete window.__miniOrigVars;}catch(e){}return;}" +
            "if(!st){st=document.createElement('style');st.id='__miniDarkVars';(document.head||document.documentElement).appendChild(st);}" +
            "var root=document.documentElement;" +
            "if(!window.__miniOrigVars)window.__miniOrigVars={};" +
            "var cs=getComputedStyle(root);for(var i=0;i<cs.length;i++){var p=cs[i];if(p.indexOf('--')===0&&!(p in window.__miniOrigVars)){var v=cs.getPropertyValue(p).trim();if(v)window.__miniOrigVars[p]=v;}}" +
            "function hc(h){h=h.replace('#','');if(h.length===3)h=h.charAt(0)+h.charAt(0)+h.charAt(1)+h.charAt(1)+h.charAt(2)+h.charAt(2);if(h.length<6)return null;return[parseInt(h.substr(0,2),16),parseInt(h.substr(2,2),16),parseInt(h.substr(4,2),16)];}" +
            "function hsl2rgb(h,s,l){function f(p,q,t){t=((t%1)+1)%1;if(t<1/6)return p+(q-p)*6*t;if(t<1/2)return q;if(t<2/3)return p+(q-p)*(2/3-t)*6;return p;}if(s===0)return[l,l,l];var q=l<0.5?l*(1+s):l+s-l*s;var p=2*l-q;return[f(p,q,h+1/3),f(p,q,h),f(p,q,h-1/3)];}" +
            "function flip(v){var m=v.match(/^#([0-9a-fA-F]{3,8})$/),rgb=null,a='';" +
            "if(m){var c=hc(m[1]);if(!c)return null;rgb=c;if(m[1].length===8)a=','+(parseInt(m[1].substr(6,2),16)/255).toFixed(3);}" +
            "else{m=v.match(/^rgba?\\(([^)]+)\\)$/i);if(m){var ps=m[1].split(',');rgb=[parseFloat(ps[0]),parseFloat(ps[1]),parseFloat(ps[2])];if(ps[3]!=null)a=','+ps[3].trim();}}" +
            "if(!rgb){m=v.match(/^hsla?\\(([^)]+)\\)$/i);if(!m)return null;var q=m[1].split(',');var c2=hsl2rgb(parseFloat(q[0])/360,parseFloat(q[1])/100,parseFloat(q[2])/100);rgb=[c2[0]*255,c2[1]*255,c2[2]*255];}" +
            "var r=rgb[0]/255,g=rgb[1]/255,b=rgb[2]/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,s=0,h=0;" +
            "if(mx!==mn){var d=mx-mn;s=l>0.5?d/(2-mx-mn):d/(mx+mn);if(mx===r)h=(g-b)/d+(g<b?6:0);else if(mx===g)h=(b-r)/d+2;else h=(r-g)/d+4;h/=6;}" +
            "var oc=hsl2rgb(h,s,1-l);return 'rgb('+Math.round(oc[0]*255)+','+Math.round(oc[1]*255)+','+Math.round(oc[2]*255)+a+')';}" +
            "var rules='';for(var p in window.__miniOrigVars){var fv=flip(window.__miniOrigVars[p]);if(fv)rules+=p+':'+fv+' !important;';}" +
            "if(rules)st.textContent=':root{'+rules+'}';" +
            "}catch(e){}})()"
        wv.evaluateJavascript(js, null)
    }

    private fun detectChatPageTheme() {
        val wv = chatWebView ?: return
        val js = "(function(){try{var b=document.body||document.documentElement;if(!b)return'';" +
            "var bg=getComputedStyle(b).backgroundColor;var m=bg.match(/[\\d.]+/g);" +
            "if(!m||m.length<3)return'';var r=parseFloat(m[0]),g=parseFloat(m[1]),bl=parseFloat(m[2]);" +
            "return (0.2126*r+0.7152*g+0.0722*bl)<100?'dark':'light'}catch(e){return''}})()"
        wv.evaluateJavascript(js) { r ->
            val detected: Boolean? = when (r) {
                "\"dark\"" -> true
                "\"light\"" -> false
                else -> null
            }
            if (detected != null) {
                if (detected != appThemeDark) forceWebTheme(appThemeDark)
            }
        }
    }

    private var shellRetryCount = 0
    private var shellRetryFailed = false
    private var shellPageFailed = false
    private var shellProbeOk = false
    private var shellFailNotifiedUrl = ""
    private var probeRetryUrl = ""

    private fun probeChatContent(url: String?) {
        val wv = chatWebView ?: return
        if (!chatOpen) return
        val u = url ?: wv.url ?: return
        if (!u.contains("doubao.com")) return
        val js = "(function(){try{var b=document.body;if(!b)return'empty';var t=(b.innerText||'').trim();var inter=b.querySelectorAll('textarea,[contenteditable],button,[role=button],a,img,video');var vis=0;for(var i=0;i<inter.length;i++){var e=inter[i];var r=e.getBoundingClientRect();var s=getComputedStyle(e);if(s.display!=='none'&&s.visibility!=='hidden'&&r.width>24&&r.height>16){if(e.tagName==='IMG'&&(!e.complete||e.naturalWidth===0))continue;vis++;if(vis>=2)return'ok';}}if(t.length>80)return'ok';return'empty';}catch(e){return''}})()"
        wv.evaluateJavascript(js) { r ->
            if (r == "\"ok\"") {
                shellPageFailed = false
                shellProbeOk = true
                hideChatLoading()
            } else if (r == "\"empty\"" && chatOpen && shellFailNotifiedUrl != u) {
                if (probeRetryUrl != u) {
                    probeRetryUrl = u
                    try { Toast.makeText(this, "网页加载较慢，正在自动重试", Toast.LENGTH_SHORT).show() } catch (t: Throwable) { }
                    try { wv.reload() } catch (t: Throwable) { }
                    Handler(Looper.getMainLooper()).postDelayed({ probeChatContent(u) }, 6000)
                } else {
                    shellFailNotifiedUrl = u
                    shellPageFailed = true
                    try { Toast.makeText(this, "网页版内容未加载，已切换为直连阅读模式", Toast.LENGTH_LONG).show() } catch (t: Throwable) { }
                    notifyShellFail(u)
                }
            }
        }
    }

    private fun notifyShellFail(url: String) {
        try {
            if (::webView.isInitialized) {
                try { webView.onResume() } catch (t: Throwable) { }
                webView.evaluateJavascript("window.__nativeShellFail&&window.__nativeShellFail(" + JSONObject.quote(url) + ")", null)
            }
        } catch (t: Throwable) { }
    }

    /* 拍照后裁剪并存入系统相册；随后由用户在网页原生「+」入口选取上传（投递只走网页自身标准流程） */

    private fun showChatCrop(bmp: Bitmap, temp: File) {
        try {
            if (chatCropRoot == null) {
                val r = buildChatCropOverlay()
                chatRoot?.addView(r, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
                chatCropRoot = r
            }
            chatCropBitmap = bmp
            chatCropTemp = temp
            chatCropOpen = true
            chatCropImage?.setImageBitmap(bmp)
            chatCropRoot?.visibility = View.VISIBLE
            chatCropBox?.post { chatCropBox?.resetCrop(bmp.width, bmp.height) }
        } catch (t: Throwable) {
            Log.w(TAG, "show chat crop failed", t)
            try { bmp.recycle() } catch (t2: Throwable) { }
            try { temp.delete() } catch (t2: Throwable) { }
            toastViaMain("照片处理失败，请重试")
        }
    }

    private fun hideChatCrop(deleteTemp: Boolean) {
        chatCropOpen = false
        chatCropRoot?.visibility = View.GONE
        try { chatCropBitmap?.recycle() } catch (t: Throwable) { }
        chatCropBitmap = null
        if (deleteTemp) {
            try { chatCropTemp?.delete() } catch (t: Throwable) { }
        }
        chatCropTemp = null
    }

    private fun nativeToast(msg: String) {
        try { Toast.makeText(this, msg, Toast.LENGTH_LONG).show() } catch (t: Throwable) { }
    }

    private fun saveChatCrop() {
        val bmp = chatCropBitmap ?: return
        val box = chatCropBox ?: return
        val cropped = box.cropBitmap(bmp)
        if (cropped == null) {
            nativeToast("裁剪失败，请重试")
            return
        }
        Thread {
            try {
                val name = "IMG_" + System.currentTimeMillis() + ".jpg"
                var ok = false
                if (android.os.Build.VERSION.SDK_INT >= 29) {
                    var uri: android.net.Uri? = null
                    try {
                        val values = android.content.ContentValues().apply {
                            put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, name)
                            put(android.provider.MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                            put(android.provider.MediaStore.Images.Media.RELATIVE_PATH, android.os.Environment.DIRECTORY_PICTURES + "/DoubaoMini")
                            put(android.provider.MediaStore.Images.Media.IS_PENDING, 1)
                        }
                        uri = contentResolver.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                        if (uri != null) {
                            contentResolver.openOutputStream(uri)?.use { os -> ok = cropped.compress(Bitmap.CompressFormat.JPEG, 92, os) }
                            values.clear()
                            values.put(android.provider.MediaStore.Images.Media.IS_PENDING, 0)
                            contentResolver.update(uri, values, null, null)
                        }
                    } catch (t: Throwable) {
                        Log.w(TAG, "save to MediaStore failed", t)
                        try { uri?.let { contentResolver.delete(it, null, null) } } catch (t2: Throwable) { }
                        ok = false
                    }
                }
                if (!ok) {
                    val dir = getExternalFilesDir(Environment.DIRECTORY_PICTURES) ?: tempPhotoDir()
                    dir.mkdirs()
                    val f = File(dir, name)
                    ok = f.outputStream().use { os -> cropped.compress(Bitmap.CompressFormat.JPEG, 92, os) }
                    if (ok && f.exists() && f.length() > 0) {
                        try { MediaScannerConnection.scanFile(this@MiniMainActivity, arrayOf(f.absolutePath), arrayOf("image/jpeg"), null) } catch (t: Throwable) { }
                    }
                }
                try { cropped.recycle() } catch (t: Throwable) { }
                if (ok) {
                    runOnUiThread {
                        hideChatCrop(true)
                        nativeToast("已保存到系统相册，在网页输入框的 + 号中选择上传")
                    }
                } else {
                    runOnUiThread { nativeToast("保存失败，请重试") }
                }
            } catch (t: Throwable) {
                Log.w(TAG, "save cropped photo failed", t)
                runOnUiThread { nativeToast("保存失败，请重试") }
            }
        }.start()
    }

    private fun buildChatCropOverlay(): FrameLayout {
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#F2000000"))
            isClickable = true
            isFocusable = true
            visibility = View.GONE
        }
        val title = TextView(this).apply {
            text = "裁剪照片"
            textSize = 15f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            setPadding(0, dp(14), 0, dp(10))
        }
        root.addView(title, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP))
        val img = ImageView(this).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
        }
        chatCropImage = img
        val imgLp = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        imgLp.setMargins(0, dp(54), 0, dp(96))
        img.layoutParams = imgLp
        root.addView(img)
        val box = CropBoxView(this)
        chatCropBox = box
        val boxLp = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        boxLp.setMargins(0, dp(54), 0, dp(96))
        box.layoutParams = boxLp
        root.addView(box)
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
        }
        bar.addView(TextView(this).apply {
            text = "拖动裁剪框或角点调整范围"
            textSize = 12f
            setTextColor(Color.parseColor("#B3FFFFFF"))
            gravity = Gravity.CENTER
        })
        fun cropBtn(text: String, white: Boolean, onClick: () -> Unit): TextView {
            val bg = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(22).toFloat()
                if (white) {
                    setColor(Color.WHITE)
                } else {
                    setColor(Color.parseColor("#26FFFFFF"))
                    setStroke(dp(1), Color.parseColor("#4DFFFFFF"))
                }
            }
            return TextView(this).apply {
                this.text = text
                textSize = 14f
                setTextColor(if (white) Color.parseColor("#141416") else Color.WHITE)
                gravity = Gravity.CENTER
                setPadding(dp(18), dp(10), dp(18), dp(10))
                background = bg
                isClickable = true
                isFocusable = true
                setOnClickListener { onClick() }
            }
        }
        val btnRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(0, dp(12), 0, 0)
        }
        val cancelBtn = cropBtn("取消", false) { hideChatCrop(true) }
        val cancelLp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        cancelLp.setMargins(0, 0, dp(12), 0)
        cancelBtn.layoutParams = cancelLp
        btnRow.addView(cancelBtn)
        btnRow.addView(cropBtn("保存到相册", true) { saveChatCrop() })
        bar.addView(btnRow)
        val barLp = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM)
        barLp.setMargins(0, 0, 0, dp(18))
        bar.layoutParams = barLp
        root.addView(bar)
        return root
    }

    private inner class CropBoxView(ctx: Context) : View(ctx) {
        private val imageRect = RectF()
        private val crop = RectF()
        private var bmpW = 0
        private var bmpH = 0
        private var mode = 0
        private var lastX = 0f
        private var lastY = 0f
        private val minSize: Float get() = dp(72).toFloat()
        private val handleR: Float get() = dp(30).toFloat()
        private val dimPaint = Paint().apply {
            color = Color.parseColor("#B3000000")
            style = Paint.Style.FILL
        }
        private val borderPaint = Paint().apply {
            color = Color.WHITE
            style = Paint.Style.STROKE
            strokeWidth = dp(1).toFloat() + 0.5f
        }
        private val cornerPaint = Paint().apply {
            color = Color.WHITE
            style = Paint.Style.STROKE
            strokeWidth = dp(2).toFloat() + 0.5f
            strokeCap = Paint.Cap.ROUND
        }
        private val gridPaint = Paint().apply {
            color = Color.parseColor("#33FFFFFF")
            style = Paint.Style.STROKE
            strokeWidth = 1f
        }

        fun resetCrop(bw: Int, bh: Int) {
            bmpW = bw
            bmpH = bh
            layoutImageRect()
            crop.set(imageRect)
            crop.inset(imageRect.width() * 0.08f, imageRect.height() * 0.08f)
            invalidate()
        }

        private fun layoutImageRect() {
            if (bmpW <= 0 || bmpH <= 0 || width <= 0 || height <= 0) return
            val scale = minOf(width.toFloat() / bmpW, height.toFloat() / bmpH)
            val dw = bmpW * scale
            val dh = bmpH * scale
            val l = (width - dw) / 2f
            val t = (height - dh) / 2f
            imageRect.set(l, t, l + dw, t + dh)
        }

        override fun onSizeChanged(w: Int, h: Int, ow: Int, oh: Int) {
            super.onSizeChanged(w, h, ow, oh)
            val wasEmpty = crop.isEmpty
            layoutImageRect()
            if (wasEmpty && bmpW > 0) {
                crop.set(imageRect)
                crop.inset(imageRect.width() * 0.08f, imageRect.height() * 0.08f)
            } else {
                clampCrop()
            }
            invalidate()
        }

        private fun clampCrop() {
            if (imageRect.isEmpty || crop.isEmpty) return
            if (crop.width() < minSize) {
                val c = (crop.left + crop.right) / 2f
                crop.left = c - minSize / 2f
                crop.right = c + minSize / 2f
            }
            if (crop.height() < minSize) {
                val c = (crop.top + crop.bottom) / 2f
                crop.top = c - minSize / 2f
                crop.bottom = c + minSize / 2f
            }
            crop.left = maxOf(imageRect.left, minOf(crop.left, imageRect.right - minSize))
            crop.right = crop.left + maxOf(minSize, minOf(crop.width(), imageRect.right - crop.left))
            crop.top = maxOf(imageRect.top, minOf(crop.top, imageRect.bottom - minSize))
            crop.bottom = crop.top + maxOf(minSize, minOf(crop.height(), imageRect.bottom - crop.top))
        }

        fun cropBitmap(src: Bitmap): Bitmap? {
            if (bmpW <= 0 || imageRect.isEmpty) return null
            val sx = bmpW.toFloat() / imageRect.width()
            val sy = bmpH.toFloat() / imageRect.height()
            val x0 = ((crop.left - imageRect.left) * sx).toInt().coerceIn(0, bmpW - 1)
            val y0 = ((crop.top - imageRect.top) * sy).toInt().coerceIn(0, bmpH - 1)
            val w = (crop.width() * sx).toInt().coerceIn(1, bmpW - x0)
            val h = (crop.height() * sy).toInt().coerceIn(1, bmpH - y0)
            return try {
                Bitmap.createBitmap(src, x0, y0, w, h)
            } catch (t: Throwable) {
                null
            }
        }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            if (bmpW <= 0 || crop.isEmpty) return
            val w = width.toFloat()
            val h = height.toFloat()
            canvas.drawRect(0f, 0f, w, crop.top, dimPaint)
            canvas.drawRect(0f, crop.bottom, w, h, dimPaint)
            canvas.drawRect(0f, crop.top, crop.left, crop.bottom, dimPaint)
            canvas.drawRect(crop.right, crop.top, w, crop.bottom, dimPaint)
            canvas.drawRect(crop, borderPaint)
            val gx1 = crop.left + crop.width() / 3f
            val gx2 = crop.left + crop.width() * 2f / 3f
            val gy1 = crop.top + crop.height() / 3f
            val gy2 = crop.top + crop.height() * 2f / 3f
            canvas.drawLine(gx1, crop.top, gx1, crop.bottom, gridPaint)
            canvas.drawLine(gx2, crop.top, gx2, crop.bottom, gridPaint)
            canvas.drawLine(crop.left, gy1, crop.right, gy1, gridPaint)
            canvas.drawLine(crop.left, gy2, crop.right, gy2, gridPaint)
            val len = dp(18).toFloat()
            val l = crop.left
            val t = crop.top
            val r = crop.right
            val b = crop.bottom
            canvas.drawLine(l, t + len, l, t, cornerPaint)
            canvas.drawLine(l, t, l + len, t, cornerPaint)
            canvas.drawLine(r - len, t, r, t, cornerPaint)
            canvas.drawLine(r, t, r, t + len, cornerPaint)
            canvas.drawLine(l, b - len, l, b, cornerPaint)
            canvas.drawLine(l, b, l + len, b, cornerPaint)
            canvas.drawLine(r - len, b, r, b, cornerPaint)
            canvas.drawLine(r, b - len, r, b, cornerPaint)
        }

        private fun cornerMode(x: Float, y: Float): Int {
            fun near(px: Float, py: Float): Boolean {
                val dx = (x - px).toDouble()
                val dy = (y - py).toDouble()
                return Math.hypot(dx, dy) < handleR
            }
            return when {
                near(crop.left, crop.top) -> 2
                near(crop.right, crop.top) -> 3
                near(crop.left, crop.bottom) -> 4
                near(crop.right, crop.bottom) -> 5
                else -> 0
            }
        }

        override fun onTouchEvent(e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    if (bmpW <= 0 || crop.isEmpty) return false
                    lastX = e.x
                    lastY = e.y
                    val cm = cornerMode(e.x, e.y)
                    mode = if (cm != 0) cm else if (crop.contains(e.x, e.y)) 1 else 0
                    if (mode != 0) {
                        parent?.requestDisallowInterceptTouchEvent(true)
                        return true
                    }
                    return false
                }
                MotionEvent.ACTION_MOVE -> {
                    if (mode == 0) return false
                    val dx = e.x - lastX
                    val dy = e.y - lastY
                    lastX = e.x
                    lastY = e.y
                    when (mode) {
                        1 -> crop.offset(dx, dy)
                        2 -> {
                            crop.left += dx
                            crop.top += dy
                        }
                        3 -> {
                            crop.right += dx
                            crop.top += dy
                        }
                        4 -> {
                            crop.left += dx
                            crop.bottom += dy
                        }
                        5 -> {
                            crop.right += dx
                            crop.bottom += dy
                        }
                    }
                    clampCrop()
                    invalidate()
                    return true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    val had = mode != 0
                    mode = 0
                    return had
                }
            }
            return false
        }
    }

    private fun takeChatPhoto() {
        if (hasPerm(Manifest.permission.CAMERA)) {
            launchChatCamera()
        } else {
            requestMediaPermissions("chatCamera", "camera")
        }
    }

    private fun launchChatCamera() {
        try {
            hideChatLoading()
            // 固定文件名覆盖写入：套壳拍照只保留最近一张临时文件，投递后即删，不累积膨胀
            val f = File(tempPhotoDir(), "chat_capture.jpg")
            chatPhotoFile = f
            markPendingCapture(f)
            val uri = androidx.core.content.FileProvider.getUriForFile(this, "$packageName.miniphoto", f)
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }
            if (intent.resolveActivity(packageManager) == null) {
                chatPhotoFile = null
                clearPendingCapture()
                toastViaMain("未找到相机应用")
                return
            }
            chatCameraLauncher.launch(intent)
        } catch (t: Throwable) {
            Log.w(TAG, "chat camera launch failed", t)
            chatPhotoFile = null
            clearPendingCapture()
        }
    }

    private fun injectCleanScript() {
        val wv = chatWebView ?: return
        // 屏蔽：全屏 loading 遮罩、页眉、贴左窄侧栏；跳过含输入框/主区域的元素，绝不做整块几何扫描（曾误杀对话主体导致白屏）
        val js = "(function(){try{" +
            "var hide=function(el){if(el)el.style.setProperty('display','none','important')};" +
            "var danger=function(el){try{var root=document.getElementById('root');if(root&&(el===root||el.contains(root)))return true;return !!el.querySelector('textarea,[contenteditable=\"true\"],main')}catch(e){return false}};" +
            "document.querySelectorAll('[class*=loading],[class*=Loading],[class*=splash],[class*=Splash]').forEach(function(el){var r=el.getBoundingClientRect();if(!danger(el)&&getComputedStyle(el).position==='fixed'&&r.width>=window.innerWidth*0.9&&r.height>=window.innerHeight*0.9)hide(el)});" +
            "document.querySelectorAll('header,[role=banner]').forEach(function(el){if(!danger(el))hide(el)});" +
            "document.querySelectorAll('aside,[class*=sidebar],[class*=Sidebar],[class*=sider],[class*=Sider]').forEach(function(el){var r=el.getBoundingClientRect();if(!danger(el)&&r.left<=30&&r.width>0&&r.width<340)hide(el)});" +
            "" +
            "}catch(e){}})()"
        val h = Handler(Looper.getMainLooper())
        h.postDelayed({ wv.evaluateJavascript(js, null) }, 1500)
        h.postDelayed({ wv.evaluateJavascript(js, null) }, 3200)
    }

    /* ---------------- 存储管理 ---------------- */

    private fun dirSize(root: File, cap: Int = 20000): Long {
        var total = 0L
        var count = 0
        val stack = ArrayDeque<File>()
        stack.add(root)
        while (stack.isNotEmpty() && count < cap) {
            val f = stack.removeLast()
            count++
            try {
                if (f.isDirectory) {
                    f.listFiles()?.forEach { stack.add(it) }
                } else if (f.isFile) {
                    total += f.length()
                }
            } catch (t: Throwable) { }
        }
        return total
    }

    private fun webCacheDir(): File = File(applicationInfo.dataDir, "app_webview/Default/HTTP Cache")

    private fun webCodeCacheDir(): File = File(applicationInfo.dataDir, "app_webview/Default/Code Cache")

    private fun storageInfoJson(): JSONObject {
        val temp = dirSize(File(cacheDir, "miniphoto"))
        val web = dirSize(webCacheDir()) + dirSize(webCodeCacheDir())
        var other = 0L
        try {
            cacheDir.listFiles()?.forEach { f ->
                if (f.name != "miniphoto") other += dirSize(f)
            }
        } catch (t: Throwable) { }
        return JSONObject()
            .put("temp", temp)
            .put("web", web)
            .put("other", other)
            .put("total", temp + web + other)
    }

    private fun deliverStorageInfo() {
        if (!::webView.isInitialized) return
        val info = storageInfoJson()
        val js = "window.__nativeStorage&&window.__nativeStorage(" + info.toString() + ")"
        runOnUiThread {
            try { webView.evaluateJavascript(js, null) } catch (t: Throwable) { }
        }
    }

    private fun deleteContents(dir: File) {
        try {
            dir.listFiles()?.forEach { f ->
                try {
                    if (f.isDirectory) f.deleteRecursively() else f.delete()
                } catch (t: Throwable) { }
            }
        } catch (t: Throwable) { }
    }

    // 后台线程调用；清理后自动回传最新占用
    private fun clearStorage(what: String) {
        try {
            if (what == "temp" || what == "all") {
                deleteContents(File(cacheDir, "miniphoto"))
            }
            if (what == "web" || what == "all") {
                runOnUiThread {
                    try { webView.clearCache(true) } catch (t: Throwable) { }
                    try { chatWebView?.clearCache(true) } catch (t: Throwable) { }
                }
                deleteContents(webCacheDir())
                deleteContents(webCodeCacheDir())
            }
            if (what == "all") {
                try {
                    cacheDir.listFiles()?.forEach { f ->
                        if (f.name != "miniphoto") {
                            try {
                                if (f.isDirectory) f.deleteRecursively() else f.delete()
                            } catch (t: Throwable) { }
                        }
                    }
                } catch (t: Throwable) { }
            }
        } catch (t: Throwable) {
            Log.w(TAG, "clear storage failed", t)
        }
        deliverStorageInfo()
    }

    // 启动时清残留：临时照片超过 24 小时删除；网页缓存超过 400MB 自动清空，防无声膨胀
    private fun startupStorageHygiene() {
        try {
            val dir = File(cacheDir, "miniphoto")
            val now = System.currentTimeMillis()
            dir.listFiles()?.forEach { f ->
                try {
                    if (now - f.lastModified() > 24L * 3600 * 1000) f.delete()
                } catch (t: Throwable) { }
            }
            val webBytes = dirSize(webCacheDir()) + dirSize(webCodeCacheDir())
            if (webBytes > 400L * 1024 * 1024) {
                runOnUiThread {
                    try { webView.clearCache(true) } catch (t: Throwable) { }
                    try { chatWebView?.clearCache(true) } catch (t: Throwable) { }
                }
            }
        } catch (t: Throwable) { }
    }

    private fun takePhoto() {
        if (hasPerm(Manifest.permission.CAMERA)) {
            launchCamera()
        } else {
            requestMediaPermissions("camera", "camera")
        }
    }

    private fun launchCamera() {
        try {
            val dir = File(cacheDir, "miniphoto").apply { mkdirs() }
            val f = File(dir, "IMG_" + System.currentTimeMillis() + ".jpg")
            photoFile = f
            markPendingCapture(f)
            val uri = androidx.core.content.FileProvider.getUriForFile(this, "$packageName.miniphoto", f)
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }
            if (intent.resolveActivity(packageManager) == null) {
                photoFile = null
                clearPendingCapture()
                deliverPhoto(null, "nocamera")
                return
            }
            cameraLauncher.launch(intent)
        } catch (t: Throwable) {
            Log.w(TAG, "launch camera failed", t)
            photoFile = null
            clearPendingCapture()
            deliverPhoto(null, "error")
        }
    }

    private fun listImages() {
        if (hasPhotosPerm()) {
            Thread { listImagesImpl() }.start()
        } else {
            requestMediaPermissions("picker", "picker")
        }
    }

    private fun deliverImageList(items: JSONArray, done: Boolean) {
        if (!::webView.isInitialized) return
        val payload = items.toString()
        val js = "window.__nativeImageList&&window.__nativeImageList(" +
            JSONObject.quote(payload) + "," + done + ")"
        runOnUiThread { if (::webView.isInitialized) webView.evaluateJavascript(js, null) }
    }

    private fun openAppSettings() {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.fromParts("package", packageName, null)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (t: Throwable) {
            Log.w(TAG, "open app settings failed", t)
        }
    }

    private fun listImagesImpl() {
        // 缩略图走系统缩略图缓存（loadThumbnail）分块回传：比逐张全图解码采样快得多；
        // 每块 10 张立即交付，界面边加载边显示
        var items = JSONArray()
        try {
            val coll = MediaStore.Images.Media.EXTERNAL_CONTENT_URI
            val proj = arrayOf(
                MediaStore.Images.Media._ID,
                MediaStore.Images.Media.DISPLAY_NAME,
                MediaStore.Images.Media.WIDTH,
                MediaStore.Images.Media.HEIGHT
            )
            val cursor = contentResolver.query(coll, proj, null, null, MediaStore.Images.Media.DATE_ADDED + " DESC")
            var count = 0
            cursor?.use { c ->
                while (c.moveToNext() && count < 60) {
                    val id = c.getLong(0)
                    val name = c.getString(1) ?: ("IMG_" + id + ".jpg")
                    val w = c.getInt(2)
                    val h = c.getInt(3)
                    val uri = coll.buildUpon().appendPath(id.toString()).build()
                    var thumb = ""
                    try {
                        val bmp = if (Build.VERSION.SDK_INT >= 29) {
                            contentResolver.loadThumbnail(uri, Size(240, 240), null)
                        } else {
                            decodeSampledUri(uri, 240)
                        }
                        if (bmp != null) thumb = bitmapToDataUrl(bmp, 58)
                    } catch (t: Throwable) { }
                    items.put(
                        JSONObject()
                            .put("id", id).put("name", name).put("w", w).put("h", h)
                            .put("uri", uri.toString()).put("thumb", thumb)
                    )
                    count++
                    if (count % 10 == 0) {
                        deliverImageList(items, false)
                        items = JSONArray()
                    }
                }
            }
        } catch (t: Throwable) {
            Log.w(TAG, "list images failed", t)
        } finally {
            val rest = items
            runOnUiThread { deliverImageList(rest, true) }
        }
    }

    private fun cacheAvatarNative(url: String) {
        try {
            val conn = (java.net.URL(url).openConnection() as java.net.HttpURLConnection).apply {
                connectTimeout = 8000; readTimeout = 8000; requestMethod = "GET"
                setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36")
            }
            if (conn.responseCode !in 200..299) { conn.disconnect(); return }
            val bmp = BitmapFactory.decodeStream(conn.inputStream)
            conn.disconnect()
            if (bmp == null) return
            val data = bitmapToDataUrl(Bitmap.createScaledBitmap(bmp, 96, 96, true), 82)
            runOnUiThread {
                if (::webView.isInitialized) webView.evaluateJavascript("window.__nativeAvatar&&window.__nativeAvatar(" + JSONObject.quote(url) + "," + JSONObject.quote(data) + ")", null)
            }
        } catch (t: Throwable) { Log.w(TAG, "cacheAvatar failed", t) }
    }

    private fun markPendingCapture(f: File) {
        try { File(tempPhotoDir(), "pending_capture.txt").writeText(f.absolutePath + "|" + System.currentTimeMillis()) } catch (t: Throwable) { }
    }

    private fun readPendingCapture(): Pair<File?, Long> {
        try {
            val pf = File(tempPhotoDir(), "pending_capture.txt")
            if (pf.exists()) {
                val parts = pf.readText().trim().split("|")
                if (parts.size >= 2) {
                    val ts = parts[1].toLongOrNull() ?: System.currentTimeMillis()
                    return Pair(File(parts[0]), ts)
                }
            }
        } catch (t: Throwable) { }
        return Pair(null, System.currentTimeMillis())
    }

    private fun clearPendingCapture() {
        try { File(tempPhotoDir(), "pending_capture.txt").delete() } catch (t: Throwable) { }
    }

    private fun resolveCapturedBitmap(data: Intent?, f: File?, launchTs: Long): Bitmap? {
        try {
            if (f != null && f.exists() && f.length() > 0) {
                val bmp = decodeSampledFile(f, 2048)
                if (bmp != null) return applyExifFile(f, bmp)
            }
        } catch (t: Throwable) { Log.w(TAG, "capture file decode failed", t) }
        try {
            val uri = data?.data
            if (uri != null) {
                val bmp = decodeSampledUri(uri, 2048)
                if (bmp != null) return applyExifUri(uri, bmp)
            }
        } catch (t: Throwable) { }
        try {
            val th = data?.extras?.get("data") as? Bitmap
            if (th != null) return th
        } catch (t: Throwable) { }
        try {
            val cand = tempPhotoDir().listFiles()?.filter { it.isFile && it.name.endsWith(".jpg", true) && it.lastModified() >= launchTs - 30000 }?.maxByOrNull { it.lastModified() }
            if (cand != null && cand.length() > 0) {
                val bmp = decodeSampledFile(cand, 2048)
                if (bmp != null) return applyExifFile(cand, bmp)
            }
        } catch (t: Throwable) { }
        try {
            if (hasPhotosPerm()) {
                val base = MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                val since = ((launchTs - 120000L) / 1000L).toString()
                contentResolver.query(base, arrayOf(MediaStore.Images.Media._ID), MediaStore.Images.Media.DATE_ADDED + ">=?", arrayOf(since), MediaStore.Images.Media.DATE_ADDED + " DESC")?.use { c ->
                    if (c.moveToFirst()) {
                        val u = base.buildUpon().appendPath(c.getLong(0).toString()).build()
                        val bmp = decodeSampledUri(u, 2048)
                        if (bmp != null) return applyExifUri(u, bmp)
                    }
                }
            }
        } catch (t: Throwable) { Log.w(TAG, "capture mediastore fallback failed", t) }
        return null
    }

    private fun cacheImageNative(url: String) {
        try {
            val conn = (java.net.URL(url).openConnection() as java.net.HttpURLConnection).apply {
                connectTimeout = 9000; readTimeout = 9000; requestMethod = "GET"
                setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36")
            }
            if (conn.responseCode !in 200..299) { conn.disconnect(); return }
            val bmp = BitmapFactory.decodeStream(conn.inputStream)
            conn.disconnect()
            if (bmp == null) return
            val maxDim = 1024f
            val scale = minOf(1f, maxDim / maxOf(bmp.width, bmp.height).toFloat())
            val scaled = if (scale < 1f) Bitmap.createScaledBitmap(bmp, maxOf(1, (bmp.width * scale).toInt()), maxOf(1, (bmp.height * scale).toInt()), true) else bmp
            val data = bitmapToDataUrl(scaled, 80)
            runOnUiThread {
                if (::webView.isInitialized) webView.evaluateJavascript("window.__nativeImgCache&&window.__nativeImgCache(" + JSONObject.quote(url) + "," + JSONObject.quote(data) + ")", null)
            }
        } catch (t: Throwable) { Log.w(TAG, "cacheImg failed", t) }
    }

    private val gameImportLauncher =
        registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            if (uri == null) return@registerForActivityResult
            Thread {
                var ok = false
                try {
                    val dir = File(filesDir, "games/mc").apply { mkdirs() }
                    val dest = File(dir, "index.html")
                    contentResolver.openInputStream(uri)?.use { input -> dest.outputStream().use { out -> input.copyTo(out) } }
                    ok = dest.exists() && dest.length() > 0
                } catch (t: Throwable) { Log.w(TAG, "import game html copy failed", t) }
                runOnUiThread {
                    if (::webView.isInitialized) webView.evaluateJavascript("window.__gameImported&&window.__gameImported(" + ok + ")", null)
                }
            }.start()
        }

    private fun importGameHtml() {
        try {
            gameImportLauncher.launch(arrayOf("text/html", "text/plain", "application/octet-stream"))
        } catch (t: Throwable) {
            Log.w(TAG, "import game html failed", t)
            toastViaMain("无法打开文件选择器")
        }
    }

    private fun deliverGameStatus() {
        val mc = File(filesDir, "games/mc/index.html").exists()
        val payload = JSONObject().put("mc", mc).toString()
        runOnUiThread {
            if (::webView.isInitialized) webView.evaluateJavascript("window.__gameStatus&&window.__gameStatus(" + JSONObject.quote(payload) + ")", null)
        }
    }


    private fun openMcExternal() {
        Thread {
            try {
                val dir = File(cacheDir, "games/mc").apply { mkdirs() }
                val out = File(dir, "index.html")
                if (!out.exists() || out.length() < 1000000) {
                    assets.open("games/mc/index.html").use { input -> out.outputStream().use { o -> input.copyTo(o) } }
                }
                runOnUiThread {
                    try {
                        val uri = androidx.core.content.FileProvider.getUriForFile(this, "$packageName.miniphoto", out)
                        val i = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(uri, "text/html")
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        try {
                            startActivity(Intent.createChooser(i, "打开 Minecraft"))
                        } catch (t2: Throwable) {
                            startActivity(i)
                        }
                    } catch (t: Throwable) {
                        Log.w(TAG, "open mc external failed", t)
                        toastViaMain("打开外部浏览器失败")
                    }
                }
            } catch (t: Throwable) {
                Log.w(TAG, "copy mc external failed", t)
                runOnUiThread { toastViaMain("释放游戏文件失败，请重试") }
            }
        }.start()
    }

    private fun openGame(entry: String, title: String, orient: String, imported: Boolean, gameId: String, profile: String) {
        try {
            val i = Intent(this, GameActivity::class.java).apply {
                putExtra("entry", entry)
                putExtra("title", title)
                putExtra("orientation", orient)
                putExtra("imported", imported)
                putExtra("gameId", gameId)
                putExtra("profile", profile)
            }
            startActivity(i)
        } catch (t: Throwable) {
            Log.w(TAG, "open game failed", t)
            toastViaMain("打开游戏失败，请重试")
        }
    }

    private fun savePhotoNative(dataUrl: String, name: String) {
        try {
            val b64 = dataUrl.substringAfter(",", dataUrl)
            val bytes = Base64.decode(b64, Base64.DEFAULT)
            val safeName = name.replace(Regex("[^A-Za-z0-9._-]"), "_").ifEmpty { "IMG_" + System.currentTimeMillis() + ".jpg" }
            var saved = false
            try {
                val values = ContentValues().apply {
                    put(MediaStore.Images.Media.DISPLAY_NAME, safeName)
                    put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_DCIM + "/Doubao")
                    }
                }
                val uri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                if (uri != null) {
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                    saved = true
                }
            } catch (t: Throwable) { Log.w(TAG, "savePhoto mediastore failed", t) }
            if (!saved) {
                val dir = getExternalFilesDir(Environment.DIRECTORY_PICTURES) ?: filesDir
                File(dir, safeName).writeBytes(bytes)
            }
            Log.i(TAG, "photo saved " + safeName + " bytes=" + bytes.size)
        } catch (t: Throwable) { Log.w(TAG, "savePhoto failed", t) }
    }

    private fun fetchImages(ids: List<Long>) {
        for (id in ids) {
            var payload: String? = null
            try {
                val uri = MediaStore.Images.Media.EXTERNAL_CONTENT_URI.buildUpon().appendPath(id.toString()).build()
                var name = "IMG_" + id + ".jpg"
                contentResolver.query(uri, arrayOf(MediaStore.Images.Media.DISPLAY_NAME), null, null, null)?.use { c ->
                    if (c.moveToFirst()) c.getString(0)?.let { name = it }
                }
                val bmp = decodeSampledUri(uri, 2048)
                val url = if (bmp != null) bitmapToDataUrl(applyExifUri(uri, bmp), 88) else ""
                payload = JSONObject().put("id", id).put("name", name).put("url", url).toString()
            } catch (t: Throwable) {
                Log.w(TAG, "fetch image $id failed", t)
                payload = JSONObject().put("id", id).put("name", "").put("url", "").toString()
            }
            if (payload != null) {
                val p = payload
                runOnUiThread {
                    if (::webView.isInitialized) {
                        webView.evaluateJavascript("window.__nativeImageFile&&window.__nativeImageFile(" + JSONObject.quote(p) + ")", null)
                    }
                }
            }
        }
    }

    private fun sampleSize(w: Int, h: Int, maxDim: Int): Int {
        var s = 1
        var cw = w
        var ch = h
        while (cw > maxDim || ch > maxDim) {
            cw /= 2; ch /= 2; s *= 2
        }
        if (maxDim == 200) {
            // 缩略图：按边长比例采样到 ~200px
            val m = maxOf(w, h)
            if (m > 200) {
                var v = 1
                while (m / (v * 2) >= 200) v *= 2
                s = maxOf(s, v)
            }
        }
        return s
    }

    private fun decodeSampledFile(f: File, maxDim: Int): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(f.absolutePath, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        val opts = BitmapFactory.Options().apply {
            inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, maxDim)
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        return BitmapFactory.decodeFile(f.absolutePath, opts)
    }

    private fun decodeSampledUri(uri: Uri, maxDim: Int): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        val opts = BitmapFactory.Options().apply {
            inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, maxDim)
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        return contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
    }

    private fun rotated(bmp: Bitmap, degrees: Float): Bitmap {
        if (degrees == 0f) return bmp
        val m = Matrix().apply { postRotate(degrees) }
        val out = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true)
        if (out !== bmp) bmp.recycle()
        return out
    }

    private fun applyExifFile(f: File, bmp: Bitmap): Bitmap {
        return try {
            val ex = ExifInterface(f.absolutePath)
            when (ex.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                ExifInterface.ORIENTATION_ROTATE_90 -> rotated(bmp, 90f)
                ExifInterface.ORIENTATION_ROTATE_180 -> rotated(bmp, 180f)
                ExifInterface.ORIENTATION_ROTATE_270 -> rotated(bmp, 270f)
                else -> bmp
            }
        } catch (t: Throwable) { bmp }
    }

    private fun applyExifUri(uri: Uri, bmp: Bitmap): Bitmap {
        return try {
            val ex = contentResolver.openInputStream(uri)?.use { ExifInterface(it) } ?: return bmp
            when (ex.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                ExifInterface.ORIENTATION_ROTATE_90 -> rotated(bmp, 90f)
                ExifInterface.ORIENTATION_ROTATE_180 -> rotated(bmp, 180f)
                ExifInterface.ORIENTATION_ROTATE_270 -> rotated(bmp, 270f)
                else -> bmp
            }
        } catch (t: Throwable) { bmp }
    }

    private fun bitmapToDataUrl(bmp: Bitmap, quality: Int): String {
        val baos = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, quality, baos)
        try { bmp.recycle() } catch (t: Throwable) { }
        return "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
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
        if (url.isEmpty()) url = "https://www.doubao.com/chat/"
        if (!url.contains("://")) url = "https://$url"
        if (url == "https://www.doubao.com" || url == "https://www.doubao.com/") url = "https://www.doubao.com/chat/"
        val uri = Uri.parse(url)
        // 切去完整浏览器前先收起套壳并暂停主界面：返回时落回原生首页，不留套壳残留页，键盘一并收起避免手势冲突
        if (chatOpen) closeChatWeb()
        hideSoftKeyboard()
        try { if (::webView.isInitialized) webView.onPause() } catch (t: Throwable) { }
        // 优先同应用隐式 VIEW（命中内嵌浏览器 DefaultBrowserActivity 的过滤器）
        val implicit = Intent(Intent.ACTION_VIEW, uri).apply {
            setPackage(packageName)
            addCategory(Intent.CATEGORY_BROWSABLE)
        }
        val fadeOpts = ActivityOptionsCompat.makeCustomAnimation(this, android.R.anim.fade_in, android.R.anim.fade_out)
        try {
            startActivity(implicit, fadeOpts.toBundle())
            return
        } catch (t: Throwable) {
            Log.w(TAG, "implicit browser intent failed, fallback explicit", t)
        }
        val explicit = Intent(Intent.ACTION_VIEW, uri).apply {
            component = ComponentName(packageName, "acr.browser.lightning.DefaultBrowserActivity")
        }
        try {
            startActivity(explicit, fadeOpts.toBundle())
        } catch (t: Throwable) {
            Log.w(TAG, "explicit browser intent failed", t)
        }
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) webView.onResume()
        try { deliverLogin(false) } catch (t: Throwable) { }
        try { deliverPerms() } catch (t: Throwable) { }
    }

    override fun onPause() {
        if (::webView.isInitialized) webView.onPause()
        try { chatWebView?.onPause() } catch (t: Throwable) { }
        super.onPause()
    }

    override fun onDestroy() {
        try { chatWebView?.destroy() } catch (t: Throwable) { }
        chatWebView = null
        if (::webView.isInitialized) {
            webView.destroy()
        }
        super.onDestroy()
    }

    companion object {
        private const val TAG = "MiniMainActivity"
    }
}
private class ImportedGamesPathHandler(private val base: File) : WebViewAssetLoader.PathHandler {
    override fun handle(path: String): WebResourceResponse {
        val rel = path.trimStart('/')
        val f = File(base, if (rel.isEmpty()) "index.html" else rel)
        if (!f.isFile) {
            return WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, ByteArrayInputStream(ByteArray(0)))
        }
        val mime = when (f.extension.lowercase()) {
            "html", "htm" -> "text/html"
            "js", "mjs" -> "application/javascript"
            "css" -> "text/css"
            "json" -> "application/json"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "gif" -> "image/gif"
            "svg" -> "image/svg+xml"
            "wasm" -> "application/wasm"
            "mp3" -> "audio/mpeg"
            "mp4" -> "video/mp4"
            else -> "application/octet-stream"
        }
        return WebResourceResponse(mime, "utf-8", 200, "OK", null, FileInputStream(f))
    }
}

class GameActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private var ball: View? = null
    private var ballFade: Runnable? = null
    private var panelTx = 0f
    private var panelTy = 0f
    private var keypad: LinearLayout? = null
    private var interceptView: View? = null
    private var interceptOn = false
    private var renderGoneCount = 0
    private var gameId: String = "game"
    private var profile: String = "casual"
    private var rootFrame: FrameLayout? = null
    private var keyOverrides: MutableMap<String, Int> = mutableMapOf()
    private val longPressers = mutableMapOf<View, Runnable>()
    private val longFired = mutableSetOf<View>()
    private val handler = Handler(Looper.getMainLooper())
    private val repeaters = mutableMapOf<View, Runnable>()

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        gameId = intent.getStringExtra("gameId") ?: "game"
        profile = intent.getStringExtra("profile") ?: ""
        keyOverrides = loadKeyOverrides()
        val orient = intent.getStringExtra("orientation") ?: "" 
        if (orient == "landscape") requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        else if (orient == "portrait") requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        rootFrame = root
        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mediaPlaybackRequiresUserGesture = false
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            settings.setSupportZoom(true)
            settings.builtInZoomControls = false
            settings.displayZoomControls = false
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(consoleMessage: ConsoleMessage): Boolean {
                    try { Log.w("GameActivity", "console " + consoleMessage.message() + " @ " + consoleMessage.sourceId() + ":" + consoleMessage.lineNumber()) } catch (t: Throwable) { }
                    return true
                }
            }
        }
        root.addView(webView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        interceptView = View(this).apply {
            visibility = View.GONE
            setOnTouchListener { _, _ -> true }
        }
        root.addView(interceptView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(root)
        buildKeypad(root)
        buildBall(root)
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/games/", ImportedGamesPathHandler(File(filesDir, "games")))
            .addPathHandler("/games-import/", ImportedGamesPathHandler(File(filesDir, "games/mc")))
            .build()
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val u = request.url
                if (u.host != "appassets.androidplatform.net") {
                    return WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, ByteArrayInputStream(ByteArray(0)))
                }
                var target = u
                if (u.path?.endsWith("/") == true) {
                    target = u.buildUpon().path(u.path + "index.html").build()
                }
                // MC 单文件已去除 Rocket Loader 类型残留，wasm 由页面内存解码，不需要
                // 跨源隔离头（外部浏览器无隔离头可正常运行）；COEP 可能拦截 data/blob worker。
                return loader.shouldInterceptRequest(target)
                    ?: return WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, ByteArrayInputStream(ByteArray(0)))
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                renderGoneCount++
                if (renderGoneCount == 1) {
                    handler.postDelayed({ try { view.reload() } catch (t: Throwable) { } }, 800)
                } else {
                    try { Toast.makeText(this@GameActivity, "游戏进程被回收，请重新打开", Toast.LENGTH_SHORT).show() } catch (t: Throwable) { }
                    finish()
                }
                return true
            }

            @Suppress("DEPRECATION")
            override fun onReceivedError(view: WebView, errorCode: Int, description: String, failingUrl: String) {
                if (failingUrl == view.url) {
                    Log.w("GameActivity", "load error " + errorCode + " " + description + " " + failingUrl)
                    try { Toast.makeText(this@GameActivity, "游戏加载失败，请重试", Toast.LENGTH_SHORT).show() } catch (t: Throwable) { }
                }
            }
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val kp = keypad
                if (kp != null && kp.visibility == View.VISIBLE) {
                    kp.visibility = View.GONE
                    return
                }
                if (::webView.isInitialized && webView.canGoBack()) webView.goBack() else finish()
            }
        })
        val imported = intent.getBooleanExtra("imported", false)
        val entry = intent.getStringExtra("entry") ?: ""
        if (imported) {
            webView.loadUrl("https://appassets.androidplatform.net/games-import/" + entry.trimStart('/'))
        } else if (entry.startsWith("games/mc/")) {
            webView.loadUrl("https://appassets.androidplatform.net/assets/" + entry.trimStart('/'))
            scheduleMcWatchdog()
        } else {
            val url = "https://appassets.androidplatform.net/" + entry.trimStart('/')
            Thread {
                ensureLocalGamesCopied()
                runOnUiThread { webView.loadUrl(url) }
            }.start()
        }
        webView.requestFocus()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) immersive()
    }

    @Suppress("DEPRECATION")
    private fun immersive() {
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
    }

    private fun buildBall(root: FrameLayout) {
        val size = dp(46)
        val b = TextView(this).apply {
            text = "键"
            textSize = 16f
            setTextColor(Color.parseColor("#555555"))
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.WHITE)
                setStroke(dp(1), Color.parseColor("#33000000"))
            }
            alpha = 0.35f
            elevation = dp(6).toFloat()
            isClickable = true
        }
        ball = b
        val prefs = getSharedPreferences("gameui", Context.MODE_PRIVATE)
        val startL = prefs.getInt("ball_l", -1)
        val startT = prefs.getInt("ball_t", -1)
        val lp = FrameLayout.LayoutParams(size, size).apply {
            gravity = Gravity.TOP or Gravity.START
            if (startL >= 0 && startT >= 0) {
                leftMargin = startL
                topMargin = startT
            } else {
                leftMargin = dp(16)
                topMargin = dp(140)
            }
        }
        root.addView(b, lp)
        if (startL < 0) {
            root.post {
                try {
                    val p = b.layoutParams as? FrameLayout.LayoutParams
                    if (p != null && root.width > size) {
                        p.leftMargin = root.width - size - dp(10)
                        p.topMargin = (root.height / 2 - size / 2).coerceIn(0, maxOf(0, root.height - size))
                        b.layoutParams = p
                    }
                } catch (t: Throwable) { }
            }
        }
        fun wake() {
            try { b.animate().cancel() } catch (t: Throwable) { }
            b.alpha = 0.95f
            ballFade?.let { handler.removeCallbacks(it) }
            val fade = Runnable {
                try { b.animate().alpha(0.35f).setDuration(400).start() } catch (t: Throwable) { b.alpha = 0.35f }
            }
            ballFade = fade
            handler.postDelayed(fade, 1600)
        }
        var downX = 0f
        var downY = 0f
        var startLm = 0
        var startTm = 0
        var downT = 0L
        var movedPx = 0f
        b.setOnTouchListener { v, e ->
            val p = v.layoutParams as? FrameLayout.LayoutParams
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    try { v.parent?.requestDisallowInterceptTouchEvent(true) } catch (t: Throwable) { }
                    downX = e.rawX
                    downY = e.rawY
                    downT = SystemClock.uptimeMillis()
                    startLm = p?.leftMargin ?: 0
                    startTm = p?.topMargin ?: 0
                    movedPx = 0f
                    wake()
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    if (p != null) {
                        val rw = maxOf(root.width, dp(240))
                        val rh = maxOf(root.height, dp(320))
                        val dx = e.rawX - downX
                        val dy = e.rawY - downY
                        movedPx = maxOf(Math.abs(dx), Math.abs(dy))
                        if (movedPx > dp(6).toFloat()) {
                            p.leftMargin = (startLm + dx.toInt()).coerceIn(0, maxOf(0, rw - size))
                            p.topMargin = (startTm + dy.toInt()).coerceIn(0, maxOf(0, rh - size))
                            v.layoutParams = p
                        }
                    }
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    val isTap = e.actionMasked == MotionEvent.ACTION_UP && movedPx < dp(14).toFloat() &&
                        SystemClock.uptimeMillis() - downT < 500
                    if (isTap) {
                        toggleKeypad()
                    } else if (p != null) {
                        val rw = maxOf(root.width, dp(240))
                        p.leftMargin = if (p.leftMargin + size / 2 < rw / 2) dp(10) else maxOf(dp(10), rw - size - dp(10))
                        v.layoutParams = p
                        try {
                            getSharedPreferences("gameui", Context.MODE_PRIVATE).edit()
                                .putInt("ball_l", p.leftMargin).putInt("ball_t", p.topMargin).apply()
                        } catch (t: Throwable) { }
                    }
                    wake()
                    true
                }
                else -> true
            }
        }
        handler.postDelayed({ wake() }, 900)
    }

    private fun toggleKeypad() {
        val kp = keypad ?: return
        kp.visibility = if (kp.visibility == View.VISIBLE) View.GONE else View.VISIBLE
    }

    private fun sendKey(code: Int, action: Int, repeat: Int) {
        try {
            val now = SystemClock.uptimeMillis()
            webView.dispatchKeyEvent(KeyEvent(now, now, action, code, repeat))
        } catch (t: Throwable) { }
    }

    private data class KeySlot(val id: String, val keycode: Int, val label: String)

    private val keyChoices: List<Pair<String, Int>> = listOf(
        "W" to KeyEvent.KEYCODE_W, "A" to KeyEvent.KEYCODE_A, "S" to KeyEvent.KEYCODE_S, "D" to KeyEvent.KEYCODE_D,
        "↑" to KeyEvent.KEYCODE_DPAD_UP, "↓" to KeyEvent.KEYCODE_DPAD_DOWN, "←" to KeyEvent.KEYCODE_DPAD_LEFT, "→" to KeyEvent.KEYCODE_DPAD_RIGHT,
        "空格" to KeyEvent.KEYCODE_SPACE, "Shift" to KeyEvent.KEYCODE_SHIFT_LEFT, "Ctrl" to KeyEvent.KEYCODE_CTRL_LEFT,
        "E" to KeyEvent.KEYCODE_E, "F" to KeyEvent.KEYCODE_F, "Q" to KeyEvent.KEYCODE_Q, "R" to KeyEvent.KEYCODE_R,
        "T" to KeyEvent.KEYCODE_T, "Z" to KeyEvent.KEYCODE_Z, "X" to KeyEvent.KEYCODE_X, "C" to KeyEvent.KEYCODE_C,
        "Enter" to KeyEvent.KEYCODE_ENTER, "Esc" to KeyEvent.KEYCODE_ESCAPE, "Tab" to KeyEvent.KEYCODE_TAB, "J" to KeyEvent.KEYCODE_J, "K" to KeyEvent.KEYCODE_K
    ) + (1..9).map { it.toString() to (KeyEvent.KEYCODE_1 + it - 1) }

    private fun keyLabel(code: Int): String = keyChoices.firstOrNull { it.second == code }?.first ?: "键"

    private fun profileSlots(p: String): List<List<KeySlot>> {
        fun s(id: String, kc: Int, label: String) = KeySlot(id, kc, label)
        val arrows = listOf(
            s("up", KeyEvent.KEYCODE_DPAD_UP, "↑"), s("down", KeyEvent.KEYCODE_DPAD_DOWN, "↓"),
            s("left", KeyEvent.KEYCODE_DPAD_LEFT, "←"), s("right", KeyEvent.KEYCODE_DPAD_RIGHT, "→"))
        return when (p) {
            "arrows" -> listOf(arrows + listOf(s("enter", KeyEvent.KEYCODE_ENTER, "Enter"), s("space", KeyEvent.KEYCODE_SPACE, "空格")))
            "platformer" -> listOf(
                listOf(s("wu", KeyEvent.KEYCODE_W, "W")),
                listOf(s("wa", KeyEvent.KEYCODE_A, "A"), s("ws", KeyEvent.KEYCODE_S, "S"), s("wd", KeyEvent.KEYCODE_D, "D"), s("space", KeyEvent.KEYCODE_SPACE, "空格")),
                arrows)
            "tour" -> listOf(
                listOf(s("wu", KeyEvent.KEYCODE_W, "W")),
                listOf(s("wa", KeyEvent.KEYCODE_A, "A"), s("ws", KeyEvent.KEYCODE_S, "S"), s("wd", KeyEvent.KEYCODE_D, "D")),
                listOf(s("space", KeyEvent.KEYCODE_SPACE, "空格"), s("shift", KeyEvent.KEYCODE_SHIFT_LEFT, "Shift")),
                listOf(s("j", KeyEvent.KEYCODE_J, "攻击J"), s("k", KeyEvent.KEYCODE_K, "防御K")),
                arrows)
            "mc" -> listOf(
                listOf(s("wu", KeyEvent.KEYCODE_W, "W")),
                listOf(s("wa", KeyEvent.KEYCODE_A, "A"), s("ws", KeyEvent.KEYCODE_S, "S"), s("wd", KeyEvent.KEYCODE_D, "D")),
                listOf(s("space", KeyEvent.KEYCODE_SPACE, "跳"), s("shift", KeyEvent.KEYCODE_SHIFT_LEFT, "潜行"), s("e", KeyEvent.KEYCODE_E, "背包"), s("f", KeyEvent.KEYCODE_F, "F")),
                listOf(s("q", KeyEvent.KEYCODE_Q, "丢弃"), s("esc", KeyEvent.KEYCODE_ESCAPE, "Esc"), s("enter", KeyEvent.KEYCODE_ENTER, "Enter"), s("tab", KeyEvent.KEYCODE_TAB, "Tab")),
                arrows,
                (1..9).map { s("n" + it, KeyEvent.KEYCODE_1 + it - 1, it.toString()) })
            else -> listOf(arrows, listOf(s("enter", KeyEvent.KEYCODE_ENTER, "Enter"), s("space", KeyEvent.KEYCODE_SPACE, "空格"), s("esc", KeyEvent.KEYCODE_ESCAPE, "Esc")))
        }
    }

    private fun loadKeyOverrides(): MutableMap<String, Int> {
        val m = mutableMapOf<String, Int>()
        try {
            val raw = getSharedPreferences("gamekeys_" + gameId, Context.MODE_PRIVATE).getString("slots", "") ?: ""
            raw.split(";").forEach { part ->
                val kv = part.split("=")
                if (kv.size == 2) {
                    val v = kv[1].toIntOrNull()
                    if (v != null) m[kv[0]] = v
                }
            }
        } catch (t: Throwable) { }
        return m
    }

    private fun saveKeyOverrides() {
        try {
            val raw = keyOverrides.entries.joinToString(";") { it.key + "=" + it.value }
            getSharedPreferences("gamekeys_" + gameId, Context.MODE_PRIVATE).edit().putString("slots", raw).apply()
        } catch (t: Throwable) { }
    }

    private fun showRebindDialog(slot: KeySlot, btn: TextView) {
        val names = keyChoices.map { it.first }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("设置按键 · " + slot.label)
            .setItems(names) { _, which ->
                val kc = keyChoices[which].second
                keyOverrides[slot.id] = kc
                saveKeyOverrides()
                btn.text = keyLabel(kc)
            }
            .setNeutralButton("隐藏此按键") { _, _ ->
                keyOverrides[slot.id] = -1
                saveKeyOverrides()
                rebuildKeypad()
            }
            .setPositiveButton("恢复默认") { _, _ ->
                keyOverrides.remove(slot.id)
                saveKeyOverrides()
                rebuildKeypad()
            }
            .setNegativeButton("取消", null)
            .show()
    }

    private fun rebuildKeypad() {
        val root = rootFrame ?: return
        val kp = keypad ?: return
        root.removeView(kp)
        buildKeypad(root)
    }

    private fun keyButton(slot: KeySlot, code: Int, label: String): TextView {
        val wide = slot.id == "space"
        val t = TextView(this).apply {
            text = label
            textSize = if (label.length > 2) 11f else 15f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                cornerRadius = dp(10).toFloat()
                setColor(Color.parseColor("#B32E2E33"))
                setStroke(dp(1), Color.parseColor("#44FFFFFF"))
            }
            val lp = LinearLayout.LayoutParams(0, dp(48), if (wide) 1.6f else 1f)
            lp.setMargins(dp(4), dp(4), dp(4), dp(4))
            layoutParams = lp
            isClickable = true
        }
        t.setOnTouchListener { v, e ->
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    v.isPressed = true
                    longFired.remove(v)
                    sendKey(code, KeyEvent.ACTION_DOWN, 0)
                    val r = object : Runnable {
                        var n = 0
                        override fun run() {
                            n++
                            sendKey(code, KeyEvent.ACTION_DOWN, n)
                            handler.postDelayed(this, 140)
                        }
                    }
                    repeaters[v] = r
                    handler.postDelayed(r, 350)
                    val lpRun = Runnable {
                        longFired.add(v)
                        repeaters.remove(v)?.let { handler.removeCallbacks(it) }
                        sendKey(code, KeyEvent.ACTION_UP, 0)
                        showRebindDialog(slot, t)
                    }
                    longPressers[v] = lpRun
                    handler.postDelayed(lpRun, 550)
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    v.isPressed = false
                    repeaters.remove(v)?.let { handler.removeCallbacks(it) }
                    longPressers.remove(v)?.let { handler.removeCallbacks(it) }
                    if (!longFired.remove(v)) sendKey(code, KeyEvent.ACTION_UP, 0)
                    true
                }
                else -> false
            }
        }
        return t
    }

    private fun keypadRow(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_HORIZONTAL
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    }

    private fun buildKeypad(root: FrameLayout) {
        val kp = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            background = GradientDrawable().apply {
                cornerRadius = dp(14).toFloat()
                setColor(Color.parseColor("#A6141418"))
            }
            val pp = dp(10)
            setPadding(pp, pp, pp, pp)
        }
        fun topBtn(label: String): TextView = TextView(this).apply {
            text = label
            textSize = 13f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                cornerRadius = dp(16).toFloat()
                setColor(Color.parseColor("#B32E2E33"))
            }
            val lp = LinearLayout.LayoutParams(0, dp(40), 1f)
            lp.setMargins(dp(4), dp(4), dp(4), dp(4))
            layoutParams = lp
        }
        val top = keypadRow()
        val interceptBtn = topBtn("拦截触摸：关")
        interceptBtn.setOnClickListener {
            interceptOn = !interceptOn
            interceptView?.visibility = if (interceptOn) View.VISIBLE else View.GONE
            interceptBtn.text = if (interceptOn) "拦截触摸：开" else "拦截触摸：关"
        }
        val resetBtn = topBtn("重置按键")
        resetBtn.setOnClickListener {
            keyOverrides.clear()
            saveKeyOverrides()
            rebuildKeypad()
        }
        val backBtn = topBtn("返回游戏库")
        backBtn.setOnClickListener { finish() }
        val hideBtn = topBtn("收起")
        hideBtn.setOnClickListener { kp.visibility = View.GONE }
        top.addView(interceptBtn)
        top.addView(resetBtn)
        top.addView(backBtn)
        top.addView(hideBtn)
        val handleWrap = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        val handle = View(this).apply {
            background = GradientDrawable().apply {
                cornerRadius = dp(4).toFloat()
                setColor(Color.parseColor("#88FFFFFF"))
            }
            val hp = LinearLayout.LayoutParams(dp(56), dp(6))
            hp.setMargins(0, 0, 0, dp(8))
            layoutParams = hp
        }
        handleWrap.addView(handle)
        var hdX = 0f
        var hdY = 0f
        var hsTx = 0f
        var hsTy = 0f
        handle.setOnTouchListener { v, e ->
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    try { v.parent?.parent?.requestDisallowInterceptTouchEvent(true) } catch (t: Throwable) { }
                    hdX = e.rawX
                    hdY = e.rawY
                    hsTx = panelTx
                    hsTy = panelTy
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val rh = maxOf(root.height, dp(320))
                    panelTx = (hsTx + (e.rawX - hdX)).coerceIn(-dp(120).toFloat(), dp(120).toFloat())
                    panelTy = (hsTy + (e.rawY - hdY)).coerceIn(-(rh * 3 / 4).toFloat(), dp(40).toFloat())
                    kp.translationX = panelTx
                    kp.translationY = panelTy
                    true
                }
                else -> true
            }
        }
        kp.addView(handleWrap)
        kp.addView(top)
        val rows = profileSlots(profile.ifEmpty { "casual" })
        for (rowSlots in rows) {
            val row = keypadRow()
            var any = false
            for (slot in rowSlots) {
                val eff = keyOverrides[slot.id]
                if (eff == -1) continue
                val code = eff ?: slot.keycode
                val label = if (eff == null) slot.label else keyLabel(code)
                row.addView(keyButton(slot, code, label))
                any = true
            }
            if (any) kp.addView(row)
        }
        val hint = TextView(this).apply {
            text = "拖动面板顶部小条移动面板 · 长按按键可改键或隐藏，自动记忆"
            textSize = 11f
            setTextColor(Color.parseColor("#AAAAAA"))
            gravity = Gravity.CENTER
        }
        kp.addView(hint)
        keypad = kp
        val lp = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            setMargins(dp(8), 0, dp(8), dp(12))
        }
        root.addView(kp, lp)
        kp.translationX = panelTx
        kp.translationY = panelTy
    }

    private fun ensureLocalGamesCopied() {
        try {
            val destBase = File(filesDir, "games")
            val marker = File(destBase, ".copied_v2")
            if (marker.exists() && File(destBase, "minigames/index.html").exists()) return
            destBase.mkdirs()
            copyAssetTree("games", destBase)
            try { marker.writeText("ok") } catch (t: Throwable) { }
        } catch (t: Throwable) { Log.w("GameActivity", "copy games failed", t) }
    }

    private fun copyAssetTree(assetPath: String, destDir: File) {
        val names = assets.list(assetPath) ?: return
        for (name in names) {
            if (name == "mc") continue
            try {
                val childAsset = assetPath + "/" + name
                val dest = File(destDir, name)
                val sub = assets.list(childAsset)
                if (sub != null && sub.isNotEmpty()) {
                    dest.mkdirs()
                    copyAssetTree(childAsset, dest)
                } else {
                    dest.parentFile?.mkdirs()
                    assets.open(childAsset).use { input -> dest.outputStream().use { out -> input.copyTo(out) } }
                }
            } catch (t: Throwable) { Log.w("GameActivity", "copy asset failed: " + name, t) }
        }
    }

    private fun scheduleMcWatchdog() {
        val diagJs = "(function(){var t=document.getElementById('boot_status');var s=t?t.textContent:'';" +
            "var l='';try{l=(window.__log||[]).slice(-3).join(' | ')}catch(e){}" +
            "var er='';try{er=window.__err||''}catch(e){}" +
            "return s+' || '+l+' || '+er;})()"
        val check = object : Runnable {
            var round = 0
            override fun run() {
                round++
                try {
                    webView.evaluateJavascript(diagJs) { result ->
                        try {
                            if (result != null && result.contains("Loading Eaglercraft")) {
                                val plain = result.replace("\\\"", "\"").replace("\"", "").trim()
                                val tail = if (plain.length > 150) plain.takeLast(150) else plain
                                val msg = if (round <= 1)
                                    "MC 仍在加载运行时，请稍候…（" + tail + "）"
                                else
                                    "MC 卡在加载页。诊断：" + tail + " 可返回游戏库改用「浏览器」打开"
                                Toast.makeText(this@GameActivity, msg, Toast.LENGTH_LONG).show()
                            }
                        } catch (t: Throwable) { }
                    }
                } catch (t: Throwable) { }
                if (round < 2) handler.postDelayed(this, 45000)
            }
        }
        handler.postDelayed(check, 25000)
    }

    override fun onDestroy() {
        repeaters.values.forEach { handler.removeCallbacks(it) }
        repeaters.clear()
        longPressers.values.forEach { handler.removeCallbacks(it) }
        longPressers.clear()
        if (::webView.isInitialized) webView.destroy()
        super.onDestroy()
    }
}

