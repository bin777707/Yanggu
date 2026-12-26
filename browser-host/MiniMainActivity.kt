package acr.browser.lightning

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.Bundle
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
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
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

    // 套壳网页版对话层（全屏覆盖主界面，无原生顶栏；浮动小药丸接管拍照/相册，投递走「临时文件->注入网页文件入口」）
    private var rootFrame: FrameLayout? = null
    private var chatRoot: FrameLayout? = null
    private var chatWebView: WebView? = null
    private var chatLoading: FrameLayout? = null
    private var chatPill: LinearLayout? = null
    private var chatFileCallback: ValueCallback<Array<Uri>>? = null
    private var chatPickerDirectPending = false
    private var chatPhotoFile: File? = null
    private var chatOpen = false

    private val chatFileLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val callback = chatFileCallback
            chatFileCallback = null
            val direct = chatPickerDirectPending
            chatPickerDirectPending = false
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
            if (callback != null) {
                // 网页自身「+」按钮打开的选择器：结果原样交还网页
                callback.onReceiveValue(uris)
            } else if (direct && !uris.isNullOrEmpty()) {
                // 悬浮「相册」直开的选择器：本地临时存压缩文件后注入网页入口（网页走自身上传接口），绝不在主线程读原图
                prepareAndInjectUris(uris.toList())
            }
            // 取消选择：仅复位标志，不留任何遮罩/暂存状态
        }

    private val chatCameraLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val f = chatPhotoFile
            chatPhotoFile = null
            hideChatLoading()
            if (result.resultCode == Activity.RESULT_OK && f != null && f.exists() && f.length() > 0) {
                val src = f
                Thread {
                    try {
                        val out = encodeTempJpegFromFile(src, "chat_upload.jpg", 1600, 85)
                        try { src.delete() } catch (t: Throwable) { }
                        if (out != null) {
                            val payload = buildInjectPayload(listOf(out))
                            try { out.delete() } catch (t: Throwable) { }
                            if (payload != null) {
                                runOnUiThread { injectPayload(payload, 0) }
                            } else {
                                runOnUiThread { toastViaMain("照片处理失败，请重试") }
                            }
                        } else {
                            runOnUiThread { toastViaMain("照片处理失败，请重试") }
                        }
                    } catch (t: Throwable) {
                        Log.w(TAG, "chat camera encode failed", t)
                        runOnUiThread { toastViaMain("照片处理失败，请重试") }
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
            val f = photoFile
            photoFile = null
            if (result.resultCode == Activity.RESULT_OK && f != null && f.exists() && f.length() > 0) {
                Thread {
                    try {
                        val bmp = decodeSampledFile(f, 2048) ?: throw IllegalStateException("decode")
                        val rotated = applyExifFile(f, bmp)
                        val url = bitmapToDataUrl(rotated, 88)
                        val name = f.name
                        f.delete()
                        runOnUiThread { deliverPhoto(url, name) }
                    } catch (t: Throwable) {
                        Log.w(TAG, "camera photo failed", t)
                        runOnUiThread { deliverPhoto(null, "error") }
                    }
                }.start()
            } else {
                f?.delete()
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
                    runOnUiThread { openChatWeb(u, t) }
                } else if (obj.optString("action") == "permStatus") {
                    runOnUiThread { deliverPerms() }
                } else if (obj.optString("action") == "openAppSettings") {
                    runOnUiThread { openAppSettings() }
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

        override fun onPermissionRequest(request: PermissionRequest?) {
            request?.grant(request.resources)
        }
    }

    private inner class ChatWebClient : WebViewClient() {
        override fun onPageFinished(view: WebView?, url: String?) {
            super.onPageFinished(view, url)
            injectCleanScript()
            // 原生加载层撤下：网页自身的 loading 画面不直接展示给用户
            Handler(Looper.getMainLooper()).postDelayed({ hideChatLoading() }, 450)
        }

        override fun onReceivedError(view: WebView?, request: android.webkit.WebResourceRequest?, error: android.webkit.WebResourceError?) {
            super.onReceivedError(view, request, error)
            val main = if (Build.VERSION.SDK_INT >= 26) request?.isForMainFrame == true else true
            if (main) {
                hideChatLoading()
                toastViaMain("网页版对话加载失败，请检查网络后重试")
            }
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
            webChromeClient = ChatChromeClient()
            webViewClient = ChatWebClient()
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        }
        chatWebView = wv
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
        pill.addView(pillBtn("拍照") { takeChatPhoto() })
        pill.addView(View(this@MiniMainActivity).apply {
            setBackgroundColor(Color.parseColor("#1F000000"))
            layoutParams = LinearLayout.LayoutParams(dp(1), dp(16))
        })
        pill.addView(pillBtn("相册") { launchShellPicker() })
        chatPill = pill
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
        root.visibility = View.GONE
        loading.visibility = View.GONE
        frame.addView(root)
        frame.addView(loading)
        chatRoot = root
    }

    private fun openChatWeb(url: String, _title: String) {
        ensureChatShell()
        if (chatWebView == null) return
        chatOpen = true
        hideSoftKeyboard()
        chatRoot?.visibility = View.VISIBLE
        try { webView.onPause() } catch (t: Throwable) { }
        val target = url.ifEmpty { "https://www.doubao.com/chat/" }
        if (chatWebView?.url != target) {
            showChatLoading()
            // 兜底：6 秒后无论如何撤下加载层，绝不把用户困在 loading 上
            Handler(Looper.getMainLooper()).postDelayed({ if (chatOpen) hideChatLoading() }, 6000)
            chatWebView?.loadUrl(target)
        } else {
            hideChatLoading()
            injectCleanScript()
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
        chatPickerDirectPending = false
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

    private fun launchShellPicker() {
        if (chatFileCallback != null || chatPickerDirectPending) return
        chatPickerDirectPending = true
        hideChatLoading()
        val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "image/*"
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }
        try {
            chatFileLauncher.launch(intent)
        } catch (t: Throwable) {
            chatPickerDirectPending = false
            Log.w(TAG, "shell picker failed", t)
            toastViaMain("无法打开相册，请重试")
        }
    }

    // 后台线程：把 URI 解码压缩成临时 JPEG 文件，再组装注入载荷
    private fun prepareAndInjectUris(uris: List<Uri>) {
        Thread {
            try {
                val files = mutableListOf<File>()
                uris.take(9).forEachIndexed { i, uri ->
                    val f = encodeTempJpegFromUri(uri, "up_$i.jpg", 1600, 85)
                    if (f != null) files.add(f)
                }
                if (files.isEmpty()) {
                    runOnUiThread { toastViaMain("图片读取失败，请重试") }
                    return@Thread
                }
                val payload = buildInjectPayload(files)
                files.forEach { try { it.delete() } catch (t: Throwable) { } }
                if (payload == null) {
                    runOnUiThread { toastViaMain("图片处理失败，请重试") }
                    return@Thread
                }
                runOnUiThread { injectPayload(payload, 0) }
            } catch (t: Throwable) {
                Log.w(TAG, "prepare chat uris failed", t)
                runOnUiThread { toastViaMain("图片处理失败，请重试") }
            }
        }.start()
    }

    private fun encodeTempJpegFromUri(uri: Uri, outName: String, maxDim: Int, quality: Int): File? {
        val bmp = decodeSampledUri(uri, maxDim) ?: return null
        val rotated = applyExifUri(uri, bmp)
        return writeTempJpeg(rotated, outName, quality)
    }

    private fun encodeTempJpegFromFile(src: File, outName: String, maxDim: Int, quality: Int): File? {
        val bmp = decodeSampledFile(src, maxDim) ?: return null
        val rotated = applyExifFile(src, bmp)
        return writeTempJpeg(rotated, outName, quality)
    }

    private fun writeTempJpeg(bmp: Bitmap, outName: String, quality: Int): File? {
        return try {
            val out = File(tempPhotoDir(), outName)
            out.outputStream().use { os ->
                val ok = bmp.compress(Bitmap.CompressFormat.JPEG, quality, os)
                if (!ok) return null
            }
            try { bmp.recycle() } catch (t: Throwable) { }
            if (out.exists() && out.length() > 0) out else null
        } catch (t: Throwable) {
            Log.w(TAG, "write temp jpeg failed", t)
            try { bmp.recycle() } catch (t2: Throwable) { }
            null
        }
    }

    // 后台线程调用：临时文件 -> base64 注入载荷 [[name, mime, b64], ...]
    private fun buildInjectPayload(files: List<File>): String? {
        return try {
            val arr = JSONArray()
            files.forEach { f ->
                val row = JSONArray()
                row.put(f.name)
                row.put("image/jpeg")
                row.put(Base64.encodeToString(f.readBytes(), Base64.NO_WRAP))
                arr.put(row)
            }
            arr.toString()
        } catch (t: Throwable) {
            null
        }
    }

    // 把文件以「模拟用户选择文件」的方式注入网页 file input，之后由网页自身上传接口接管
    private fun injectPayload(payload: String, attempt: Int) {
        val wv = chatWebView ?: return
        val js = "(function(){var DATA=" + payload + ";" +
            "function mk(d){var bin=atob(d[2]);var a=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return new File([a],d[0],{type:d[1]});}" +
            "function tryIn(){var inp=document.querySelector('input[type=file]');if(!inp)return'none';" +
            "var dt=new DataTransfer();DATA.forEach(function(d){try{dt.items.add(mk(d))}catch(e){}});" +
            "if(!dt.files.length)return'none';" +
            "try{inp.files=dt.files}catch(e){return'none'}" +
            "inp.dispatchEvent(new Event('input',{bubbles:true}));" +
            "inp.dispatchEvent(new Event('change',{bubbles:true}));return'ok';}" +
            "var r=tryIn();if(r==='ok')return'ok';" +
            (if (attempt == 0) {
                "var b=[].slice.call(document.querySelectorAll('button,[role=button]')).filter(function(x){var s=((x.getAttribute('aria-label')||'')+' '+(x.title||'')+' '+(x.textContent||''));return/附件|上传|添加|相册|图片|文件|拍照/.test(s)});" +
                    "if(b.length){b[0].click();return'search';}return'none'"
            } else {
                "return'none'"
            }) +
            "})()"
        wv.evaluateJavascript(js) { r ->
            when (r) {
                "\"ok\"" -> { /* 网页已接收文件，自身上传接口接管 */ }
                "\"search\"" -> Handler(Looper.getMainLooper()).postDelayed({ injectPayload(payload, 1) }, 650)
                else -> toastViaMain("网页附件入口未找到，请点输入框旁的 + 号选图")
            }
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
            val uri = androidx.core.content.FileProvider.getUriForFile(this, "$packageName.miniphoto", f)
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }
            if (intent.resolveActivity(packageManager) == null) {
                chatPhotoFile = null
                toastViaMain("未找到相机应用")
                return
            }
            chatCameraLauncher.launch(intent)
        } catch (t: Throwable) {
            Log.w(TAG, "chat camera launch failed", t)
            chatPhotoFile = null
        }
    }

    private fun injectCleanScript() {
        val wv = chatWebView ?: return
        // 屏蔽：整屏 loading/splash、页眉、顶部通栏短条、贴左窄高侧栏；对话区与输入框不动
        // 侧栏只在浅层布局容器里扫描（深度<=5、节点上限），避免整页遍历测量造成卡顿
        val js = "(function(){try{" +
            "var hide=function(el){if(el)el.style.setProperty('display','none','important')};" +
            "document.querySelectorAll('[class*=loading],[class*=Loading],[class*=splash],[class*=Splash]').forEach(function(el){var r=el.getBoundingClientRect();if(r.width>window.innerWidth*0.5&&r.height>window.innerHeight*0.5)hide(el)});" +
            "document.querySelectorAll('header,[role=banner]').forEach(hide);" +
            "document.querySelectorAll('aside,[class*=sidebar],[class*=Sidebar],[class*=sider],[class*=Sider]').forEach(function(el){var r=el.getBoundingClientRect();if(r.left<=30&&r.width>0&&r.width<420)hide(el)});" +
            "var W=window.innerWidth,H=window.innerHeight,stack=[{el:document.body,d:0}],n=0;" +
            "while(stack.length&&n<4000){var it=stack.pop(),el=it.el;n++;" +
            "var r=el.getBoundingClientRect();" +
            "if(it.d>0&&r.top<=2&&r.height>0&&r.height<110&&r.width>W*0.4&&r.bottom<H*0.3)hide(el);" +
            "else if(it.d>0&&r.left<=2&&r.width>=170&&r.width<=380&&r.height>H*0.55)hide(el);" +
            "else if(it.d<5){var ch=el.children;for(var i=ch.length-1;i>=0;i--)stack.push({el:ch[i],d:it.d+1})}}" +
            "}catch(e){}})()"
        wv.evaluateJavascript(js, null)
        val h = Handler(Looper.getMainLooper())
        h.postDelayed({ wv.evaluateJavascript(js, null) }, 1100)
        h.postDelayed({ wv.evaluateJavascript(js, null) }, 2800)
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
            val uri = androidx.core.content.FileProvider.getUriForFile(this, "$packageName.miniphoto", f)
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }
            if (intent.resolveActivity(packageManager) == null) {
                photoFile = null
                deliverPhoto(null, "nocamera")
                return
            }
            cameraLauncher.launch(intent)
        } catch (t: Throwable) {
            Log.w(TAG, "launch camera failed", t)
            photoFile = null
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
        if (url.isEmpty()) url = "https://www.doubao.com/"
        if (!url.contains("://")) url = "https://$url"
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
