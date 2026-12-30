package com.yanggu.mini13k;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Vibrator;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * 13K 街机厅 —— 纯离线小游戏壳。
 *
 * 网页（web/）被塞进 assets，通过自定义的 https://appassets.local 虚拟域名读取：
 * 这样游戏里 fetch / localStorage / ES module 都和一个真实网站一致，
 * 但又完全不出网（APK 连 INTERNET 权限都没有）。
 */
public class MainActivity extends Activity {

    private static final String HOST = "appassets.local";
    private static final String ENTRY = "https://" + HOST + "/index.html";

    private WebView web;
    private AssetManager assets;
    private final Map<String, String> mime = new HashMap<>();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        // 默认竖屏进游戏库，进游戏后由网页调用 App.setOrientation 切换
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);

        assets = getAssets();
        buildMime();

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#070B0E"));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(false);
        s.setLoadWithOverviewMode(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= 26) {
            s.setSafeBrowsingEnabled(false);
        }

        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        if (Build.VERSION.SDK_INT >= 23) s.setOffscreenPreRaster(false);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setLongClickable(false);
        web.setHapticFeedbackEnabled(false);
        web.setWebContentsDebuggingEnabled(true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serve(request.getUrl().toString());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // 离线应用：不理任何外部跳转
                return true;
            }
        });

        web.addJavascriptInterface(new Bridge(), "App");
        setContentView(web);
        watchSystemBars();
        web.loadUrl(ENTRY);
        immersive();
    }

    private void buildMime() {
        mime.put("html", "text/html");
        mime.put("htm", "text/html");
        mime.put("js", "application/javascript");
        mime.put("mjs", "application/javascript");
        mime.put("css", "text/css");
        mime.put("json", "application/json");
        mime.put("webmanifest", "application/manifest+json");
        mime.put("png", "image/png");
        mime.put("jpg", "image/jpeg");
        mime.put("jpeg", "image/jpeg");
        mime.put("gif", "image/gif");
        mime.put("webp", "image/webp");
        mime.put("svg", "image/svg+xml");
        mime.put("ico", "image/x-icon");
        mime.put("mp3", "audio/mpeg");
        mime.put("wav", "audio/wav");
        mime.put("ogg", "audio/ogg");
        mime.put("m4a", "audio/mp4");
        mime.put("woff", "font/woff");
        mime.put("woff2", "font/woff2");
        mime.put("ttf", "font/ttf");
        mime.put("txt", "text/plain");
        mime.put("wasm", "application/wasm");
    }

    /** 从 assets 里读出网页资源，冒充一个 https 站点返回给 WebView */
    private WebResourceResponse serve(String url) {
        try {
            String path = url;
            int q = path.indexOf('?');
            if (q >= 0) path = path.substring(0, q);
            int h = path.indexOf("://");
            if (h >= 0) {
                path = path.substring(h + 3);
                int slash = path.indexOf('/');
                path = slash >= 0 ? path.substring(slash) : "/";
            }
            if (path.equals("/") || path.isEmpty()) path = "/index.html";
            if (path.contains("..")) return notFound();

            String assetPath = path.substring(1);
            InputStream is = assets.open(assetPath);
            String ext = "bin";
            int dot = assetPath.lastIndexOf('.');
            if (dot >= 0) ext = assetPath.substring(dot + 1).toLowerCase(Locale.US);
            String type = mime.get(ext);
            if (type == null) type = "application/octet-stream";

            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "max-age=86400");
            headers.put("Access-Control-Allow-Origin", "*");

            String encoding = null;
            if (type.startsWith("text/") || type.contains("javascript") || type.contains("json")
                    || type.contains("xml") || type.contains("svg")) {
                encoding = "utf-8";
            }
            return new WebResourceResponse(type, encoding, 200, "OK", headers, is);
        } catch (IOException e) {
            return notFound();
        }
    }

    private WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
    }

    /**
     * 全屏沉浸。Android 11+ 用 WindowInsetsController（setSystemUiVisibility 在部分国产 ROM 上
     * 会被系统栏重新盖上来），旧版本回落到老标志位。
     */
    private void immersive() {
        View d = getWindow().getDecorView();
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        }
        d.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    /** 系统栏一旦冒出来（下拉通知、切后台回来、小白条手势），过一会儿再收回去 */
    private void watchSystemBars() {
        View d = getWindow().getDecorView();
        d.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30 && insets.isVisible(WindowInsets.Type.statusBars())) {
                v.postDelayed(this::immersive, 1600);
            }
            return v.onApplyWindowInsets(insets);
        });
        d.setOnSystemUiVisibilityChangeListener(vis -> {
            if ((vis & View.SYSTEM_UI_FLAG_FULLSCREEN) == 0) {
                d.postDelayed(this::immersive, 1600);
            }
        });
    }

    @Override
    public void onConfigurationChanged(android.content.res.Configuration cfg) {
        super.onConfigurationChanged(cfg);
        immersive();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    /** 网页里的返回键：先交给 JS（关面板 / 回到游戏库），没人处理才退出 */
    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript(
                "(function(){try{return window.__onBack?String(window.__onBack()):'false'}catch(e){return 'false'}})()",
                value -> {
                    boolean handled = value != null && value.contains("true");
                    if (!handled) {
                        if (web.canGoBack()) web.goBack();
                        else finish();
                    }
                });
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) {
            // 退到后台就把整个 WebView 的 JS 计时器 / rAF 停掉：
            // 不然 js13k 那些 requestAnimationFrame 死循环在后台照样跑满 CPU，纯耗电。
            web.onPause();
            web.pauseTimers();
            web.setLayerType(View.LAYER_TYPE_NONE, null);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.resumeTimers();
            web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            web.onResume();
            immersive();
        }
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /** 暴露给网页的原生能力（只做必要的这几件） */
    public class Bridge {

        @JavascriptInterface
        public void setOrientation(final String mode) {
            runOnUiThread(() -> {
                if ("landscape".equals(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                } else if ("portrait".equals(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);
                }
            });
        }

        @JavascriptInterface
        public void toast(final String msg) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show());
        }

        @JavascriptInterface
        public void vibrate(final int ms) {
            try {
                Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
                if (v != null && v.hasVibrator()) v.vibrate(Math.max(1, ms));
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public String version() {
            return "1.0";
        }

        @JavascriptInterface
        public void fullscreen() {
            runOnUiThread(MainActivity.this::immersive);
        }
    }
}
