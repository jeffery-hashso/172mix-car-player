package com.mix172.carplayer;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Matrix;
import android.graphics.Rect;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.DisplayCutout;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;

/**
 * Full-screen immersive landscape WebView shell.
 * - resizeableActivity + configChanges keep split-screen (e.g. Gaode Maps + 172Mix) from reloading audio.
 * - Back key sends the app to background without killing playback.
 * - AndroidCar @JavascriptInterface bridge drives MusicPlaybackService and OfflineCacheManager.
 * - onShowFileChooser lets the WebView <input type=file> pick a custom wallpaper from the gallery.
 */
public class MainActivity extends Activity {

    private static final String TAG = "172MixMain";
    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_NOTIFICATIONS = 1002;
    private static final int REQ_WALLPAPER_PICK = 1003;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private BroadcastReceiver stateReceiver;
    private boolean receiverRegistered = false;
    private final Handler uiHandler = new Handler(Looper.getMainLooper());
    private volatile boolean uiVisible = false;
    private volatile String lastStateJson = null;
    private volatile String lastSafeInsetsJson = null;
    private boolean isPhoneDevice = false;
    private volatile boolean lastTopCutoutCentered = false;
    private int loadRetryCount = 0;
    private String webViewUa = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        applyCutoutMode();
        applySmartOrientation();
        applyImmersive();

        boolean serverOk = true;
        try {
            Local172MixServer.start(getApplicationContext());
        } catch (Throwable t) {
            serverOk = false;
            Log.e(TAG, "Local server start failed: " + t.getMessage(), t);
        }

        try {
            webView = new WebView(this);
        } catch (Throwable t) {
            Log.e(TAG, "WebView init failed: " + t.getMessage(), t);
            TextView tv = new TextView(this);
            tv.setBackgroundColor(Color.parseColor("#070C18"));
            tv.setTextColor(Color.WHITE);
            tv.setTextSize(18f);
            tv.setPadding(48, 48, 48, 48);
            tv.setText("172Mix 车机音乐台：系统 WebView 初始化失败\n\n原因：" + t.getMessage() + "\n请检查车机系统 Android System WebView 组件。");
            setContentView(tv);
            return;
        }
        webView.setBackgroundColor(Color.parseColor("#070C18"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        if (Build.VERSION.SDK_INT >= 21) {
            webView.setNestedScrollingEnabled(false);
        }

        WebSettings s = webView.getSettings();
        try {
            webViewUa = s.getUserAgentString();
            Log.i(TAG, "WebView UA: " + webViewUa);
        } catch (Throwable ignored) {}
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        // Viewport meta drives the real CSS size (1920x720 @1.0x / 1280x480 @1.5x / 960x360 @2.0x / phone 360x800)
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSaveFormData(false);

        webView.addJavascriptInterface(new AndroidCarBridge(), "AndroidCar");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                if (uri != null && "127.0.0.1".equals(uri.getHost())) return false;
                return true; // keep the car deck self-contained
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return url == null || !url.startsWith("http://127.0.0.1:");
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                try {
                    if (request == null || !"GET".equalsIgnoreCase(request.getMethod())) return null;
                    Uri uri = request.getUrl();
                    if (uri == null || !"127.0.0.1".equals(uri.getHost())) return null;
                    String path = uri.getPath();
                    if (path == null || path.isEmpty() || "/".equals(path)) path = "/index.html";
                    if (path.startsWith("/api/") || path.contains("..")) return null;
                    String rel = path.startsWith("/") ? path.substring(1) : path;
                    InputStream is = getAssets().open("www/" + rel);
                    String mime = guessMime(rel);
                    String encoding = mime.startsWith("text/") || mime.contains("javascript") || mime.contains("json") || mime.contains("svg") ? "utf-8" : null;
                    return new WebResourceResponse(mime, encoding, is);
                } catch (Throwable ignored) {
                    return null;
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (url != null && url.startsWith("http://127.0.0.1:")) {
                    loadRetryCount = 0;
                }
                if (lastSafeInsetsJson != null) {
                    dispatchSafeInsetsToWeb(lastSafeInsetsJson);
                } else {
                    refreshCutoutInsets();
                }
                String state = MusicPlaybackService.getStateJson();
                dispatchStateToWeb(state);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (Build.VERSION.SDK_INT >= 23 && request != null && request.isForMainFrame()) {
                    int code = error != null ? error.getErrorCode() : -1;
                    String desc = error != null && error.getDescription() != null ? error.getDescription().toString() : "unknown";
                    handleMainFrameLoadError(view, code, desc);
                }
            }

            @Override
            @SuppressWarnings("deprecation")
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                if (failingUrl != null && failingUrl.startsWith("http://127.0.0.1:")) {
                    handleMainFrameLoadError(view, errorCode, description);
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                Log.e(TAG, "WebView render process gone, reloading activity");
                uiHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (!isFinishing()) recreate();
                    }
                });
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    try { filePathCallback.onReceiveValue(null); } catch (Exception ignored) {}
                }
                filePathCallback = callback;
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("image/*");
                    try {
                        startActivityForResult(intent, REQ_FILE_CHOOSER);
                    } catch (ActivityNotFoundException notFound) {
                        Intent getContent = new Intent(Intent.ACTION_GET_CONTENT);
                        getContent.addCategory(Intent.CATEGORY_OPENABLE);
                        getContent.setType("image/*");
                        startActivityForResult(Intent.createChooser(getContent, "选择背景图片"), REQ_FILE_CHOOSER);
                    }
                    return true;
                } catch (Throwable t) {
                    Log.w(TAG, "file chooser failed: " + t.getMessage());
                    filePathCallback = null;
                    try { callback.onReceiveValue(null); } catch (Exception ignored) {}
                    return false;
                }
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                if (consoleMessage != null) {
                    Log.d("172MixWeb", consoleMessage.message() + " @" + consoleMessage.lineNumber());
                }
                return true;
            }
        });

        setContentView(webView, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        webView.requestFocus(View.FOCUS_DOWN);
        installCutoutInsetsListener();

        registerStateReceiver();
        requestNotificationPermissionIfNeeded();

        if (serverOk) {
            webView.loadUrl("http://127.0.0.1:" + Local172MixServer.getPort() + "/");
        } else {
            webView.loadData("<html><body style='background:#070C18;color:#fff;font-family:sans-serif;padding:40px'><h2>172Mix 本地服务启动失败</h2><p>请重启应用重试。</p></body></html>", "text/html; charset=utf-8", "utf-8");
        }
    }

    private static String guessMime(String path) {
        String lower = path.toLowerCase(java.util.Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private void handleMainFrameLoadError(final WebView view, final int code, final String desc) {
        Log.e(TAG, "WebView main-frame error code=" + code + " desc=" + desc + " retry=" + loadRetryCount);
        if (loadRetryCount < 3) {
            loadRetryCount++;
            try { Local172MixServer.start(getApplicationContext()); } catch (Throwable ignored) {}
            uiHandler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    if (webView != null && !isFinishing()) {
                        webView.loadUrl("http://127.0.0.1:" + Local172MixServer.getPort() + "/");
                    }
                }
            }, 700L * loadRetryCount);
            return;
        }
        String targetUrl = "http://127.0.0.1:" + Local172MixServer.getPort() + "/";
        String safeDesc = desc == null ? "unknown" : desc.replace("<", "&lt;");
        String safeUa = webViewUa == null ? "" : webViewUa.replace("<", "&lt;");
        String html = "<html><body style='background:#070C18;color:#F5F9FF;font-family:sans-serif;padding:28px;line-height:1.6'>"
                + "<h2 style='color:#00E5FF;margin-top:0'>172Mix 本地界面加载异常</h2>"
                + "<p>错误码：" + code + "（" + safeDesc + "）<br/>本地端口：" + Local172MixServer.getPort() + "</p>"
                + "<p style='font-size:12px;opacity:0.75;word-break:break-all'>Android " + Build.VERSION.RELEASE + " (SDK " + Build.VERSION.SDK_INT + ") · " + safeUa + "</p>"
                + "<p><a href='" + targetUrl + "' style='display:inline-block;padding:12px 24px;border-radius:10px;background:#00E5FF;color:#03111C;font-weight:bold;text-decoration:none'>点击重新加载</a></p>"
                + "</body></html>";
        try {
            view.loadDataWithBaseURL(targetUrl, html, "text/html", "utf-8", null);
        } catch (Throwable ignored) {}
    }

    // ------------------------------------------------------------------ Cutout & Immersive / lifecycle
    private void applyCutoutMode() {
        if (Build.VERSION.SDK_INT >= 28) {
            try {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                if (Build.VERSION.SDK_INT >= 30) {
                    lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
                } else {
                    lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                }
                getWindow().setAttributes(lp);
            } catch (Throwable t) {
                Log.w(TAG, "applyCutoutMode failed: " + t.getMessage());
            }
        }
    }

    /**
     * Reads exact live DisplayCutout + system bar insets (handles Xiaomi Civi 3 centered dual-pill
     * cutout in portrait AND both left/right landscape orientations) and forwards CSS-dp values
     * to window.__applyNativeSafeInsets(...).
     */
    private void installCutoutInsetsListener() {
        try {
            final View decor = getWindow().getDecorView();
            decor.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    computeAndPushSafeInsets(insets);
                    return v.onApplyWindowInsets(insets);
                }
            });
            decor.post(new Runnable() {
                @Override
                public void run() {
                    refreshCutoutInsets();
                }
            });
        } catch (Throwable t) {
            Log.w(TAG, "installCutoutInsetsListener failed: " + t.getMessage());
        }
    }

    private void refreshCutoutInsets() {
        try {
            View decor = getWindow().getDecorView();
            if (Build.VERSION.SDK_INT >= 23) {
                WindowInsets wi = decor.getRootWindowInsets();
                if (wi != null) {
                    computeAndPushSafeInsets(wi);
                    return;
                }
            }
            decor.requestApplyInsets();
        } catch (Throwable ignored) {}
    }

    private void computeAndPushSafeInsets(WindowInsets insets) {
        if (insets == null) return;
        try {
            DisplayMetrics dm = getResources().getDisplayMetrics();
            float density = dm.density > 0f ? dm.density : 1f;
            boolean isPortrait = dm.heightPixels >= dm.widthPixels;

            int cutTopPx = 0, cutRightPx = 0, cutBottomPx = 0, cutLeftPx = 0;
            int sysTopPx = 0, sysRightPx = 0, sysBottomPx = 0, sysLeftPx = 0;
            boolean topCutoutCentered = false;
            int cutoutWidthDp = 0;
            int cutoutHeightDp = 0;

            if (Build.VERSION.SDK_INT >= 28) {
                DisplayCutout cutout = insets.getDisplayCutout();
                if (cutout != null) {
                    cutTopPx = cutout.getSafeInsetTop();
                    cutRightPx = cutout.getSafeInsetRight();
                    cutBottomPx = cutout.getSafeInsetBottom();
                    cutLeftPx = cutout.getSafeInsetLeft();
                    java.util.List<Rect> rects = cutout.getBoundingRects();
                    if (rects != null && dm.widthPixels > 0) {
                        for (Rect r : rects) {
                            if (r == null || r.width() <= 0 || r.height() <= 0) continue;
                            boolean nearTop = r.top <= Math.round(28 * density) && r.bottom <= Math.round(90 * density);
                            boolean centeredX = r.left > dm.widthPixels * 0.18f && r.right < dm.widthPixels * 0.82f;
                            if (isPhoneDevice && isPortrait && nearTop && centeredX) {
                                topCutoutCentered = true;
                                cutoutWidthDp = (int) Math.ceil(r.width() / density);
                                cutoutHeightDp = Math.max(
                                        (int) Math.ceil(cutTopPx / density),
                                        (int) Math.ceil(r.bottom / density));
                                break;
                            }
                        }
                    }
                }
            }

            if (Build.VERSION.SDK_INT >= 30) {
                Insets cut = insets.getInsets(WindowInsets.Type.displayCutout());
                cutTopPx = Math.max(cutTopPx, cut.top);
                cutRightPx = Math.max(cutRightPx, cut.right);
                cutBottomPx = Math.max(cutBottomPx, cut.bottom);
                cutLeftPx = Math.max(cutLeftPx, cut.left);

                // Use ignoringVisibility for systemBars so Xiaomi gesture pill / status bar space is never lost
                Insets bars = insets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars());
                sysTopPx = bars.top;
                sysRightPx = bars.right;
                sysBottomPx = bars.bottom;
                sysLeftPx = bars.left;
            } else {
                @SuppressWarnings("deprecation")
                int t = insets.getSystemWindowInsetTop();
                @SuppressWarnings("deprecation")
                int r = insets.getSystemWindowInsetRight();
                @SuppressWarnings("deprecation")
                int b = insets.getSystemWindowInsetBottom();
                @SuppressWarnings("deprecation")
                int l = insets.getSystemWindowInsetLeft();
                sysTopPx = t;
                sysRightPx = r;
                sysBottomPx = b;
                sysLeftPx = l;
            }

            int cutTopDp = (int) Math.ceil(cutTopPx / density);
            int cutRightDp = (int) Math.ceil(cutRightPx / density);
            int cutBottomDp = (int) Math.ceil(cutBottomPx / density);
            int cutLeftDp = (int) Math.ceil(cutLeftPx / density);

            int sysTopDp = (int) Math.ceil(sysTopPx / density);
            int sysBottomDp = (int) Math.ceil(sysBottomPx / density);

            if (topCutoutCentered && cutoutHeightDp < cutTopDp) {
                cutoutHeightDp = cutTopDp;
            }

            // On phones (e.g. Xiaomi Civi 3):
            // - Portrait + centered dual-pill cutout: ZERO extra top height! Left/right header wings
            //   sit directly beside the centered dual-pill while status bar hides cleanly via immersive sticky.
            // - Portrait + corner punch-hole: clear top cutout + status bar normally.
            // - Landscape: clear left or right pill cutout (+4dp cushion) and slim bottom gesture cushion.
            // On car head units (no cutout, fullscreen immersive): keep 0px wasted chrome unless cutout exists.
            int safeTop, safeRight, safeBottom, safeLeft;
            if (isPhoneDevice) {
                if (isPortrait) {
                    if (topCutoutCentered) {
                        safeTop = 0;
                    } else {
                        safeTop = Math.max(cutTopDp, sysTopDp);
                        if (cutTopDp > 0) safeTop = Math.max(safeTop, cutTopDp + 4);
                    }
                    safeBottom = Math.max(cutBottomDp, Math.min(sysBottomDp, 28));
                    safeLeft = cutLeftDp > 0 ? cutLeftDp + 4 : 0;
                    safeRight = cutRightDp > 0 ? cutRightDp + 4 : 0;
                } else {
                    safeTop = cutTopDp > 0 ? cutTopDp + 4 : 0;
                    safeLeft = cutLeftDp > 0 ? cutLeftDp + 4 : 0;
                    safeRight = cutRightDp > 0 ? cutRightDp + 4 : 0;
                    safeBottom = Math.max(cutBottomDp, Math.min(sysBottomDp, 16));
                }
            } else {
                safeTop = cutTopDp > 0 ? cutTopDp + 2 : 0;
                safeRight = cutRightDp > 0 ? cutRightDp + 2 : 0;
                safeBottom = cutBottomDp > 0 ? cutBottomDp + 2 : 0;
                safeLeft = cutLeftDp > 0 ? cutLeftDp + 2 : 0;
            }

            if (lastTopCutoutCentered != topCutoutCentered) {
                lastTopCutoutCentered = topCutoutCentered;
                applyImmersive();
            }

            String side = "none";
            if (cutTopDp > 0) side = "top";
            else if (cutLeftDp > 0) side = "left";
            else if (cutRightDp > 0) side = "right";

            JSONObject o = new JSONObject();
            o.put("top", safeTop);
            o.put("right", safeRight);
            o.put("bottom", safeBottom);
            o.put("left", safeLeft);
            o.put("cutoutTop", cutTopDp);
            o.put("cutoutLeft", cutLeftDp);
            o.put("cutoutRight", cutRightDp);
            o.put("cutoutSide", side);
            o.put("topCutoutCentered", topCutoutCentered);
            o.put("cutoutWidth", cutoutWidthDp);
            o.put("cutoutHeight", cutoutHeightDp);
            o.put("isPhone", isPhoneDevice);
            o.put("model", Build.MODEL);
            String json = o.toString();
            if (!json.equals(lastSafeInsetsJson)) {
                lastSafeInsetsJson = json;
                Log.i(TAG, "safeInsets -> " + json);
            }
            dispatchSafeInsetsToWeb(json);
        } catch (Throwable t) {
            Log.w(TAG, "computeAndPushSafeInsets failed: " + t.getMessage());
        }
    }

    private void dispatchSafeInsetsToWeb(final String json) {
        if (json == null || webView == null) return;
        final String js = "window.__applyNativeSafeInsets && window.__applyNativeSafeInsets(" + JSONObject.quote(json) + ");";
        Runnable r = new Runnable() {
            @Override
            public void run() {
                if (webView != null) {
                    try { webView.evaluateJavascript(js, null); } catch (Exception ignored) {}
                }
            }
        };
        if (Looper.myLooper() == Looper.getMainLooper()) r.run();
        else uiHandler.post(r);
    }

    /**
     * Smart orientation: car head units / tablets stay landscape; phones (e.g. Xiaomi Civi 3 2400x1080,
     * smallestWidthDp < 500 and aspect <= 2.4) rotate freely between portrait and landscape.
     */
    private void applySmartOrientation() {
        try {
            DisplayMetrics dm = getResources().getDisplayMetrics();
            int longSide = Math.max(dm.widthPixels, dm.heightPixels);
            int shortSide = Math.min(dm.widthPixels, dm.heightPixels);
            double ratio = shortSide > 0 ? (double) longSide / shortSide : 1.0;
            Configuration cfg = getResources().getConfiguration();
            int smallestDp = cfg.smallestScreenWidthDp;
            if (smallestDp <= 0) smallestDp = (int) (shortSide / Math.max(1f, dm.density));
            isPhoneDevice = smallestDp < 500 && ratio <= 2.4;
            if (!isPhoneDevice && dm.widthPixels >= dm.heightPixels) {
                // 车机 / 平板横屏：锁正横屏，避免无重力传感器车机用 SENSOR_LANDSCAPE 异常翻转；竖屏大车机保持自然方向
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
            }
            Log.i(TAG, "orientation: " + longSide + "x" + shortSide + " ratio=" + String.format("%.2f", ratio)
                    + " smallestDp=" + smallestDp + " -> " + (isPhoneDevice ? "free (phone)" : (dm.widthPixels >= dm.heightPixels ? "landscape (car/tablet)" : "natural (portrait car)")));
        } catch (Throwable t) {
            Log.w(TAG, "applySmartOrientation failed: " + t.getMessage());
        }
    }

    @SuppressWarnings("deprecation")
    private void applyImmersive() {
        try {
            View decor = getWindow().getDecorView();
            DisplayMetrics dm = getResources().getDisplayMetrics();
            boolean isPortrait = dm.heightPixels >= dm.widthPixels;
            if (isPhoneDevice && isPortrait && !lastTopCutoutCentered) {
                // 非居中挖孔手机竖屏：通透全面屏（保留状态栏，内容区下移避让）
                decor.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
            } else {
                // 车机 & 手机横屏 & 小米 Civi 3 居中双药丸挖孔竖屏（左右翼与药丸齐平，零多余顶栏高度）
                decor.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyImmersive();
        uiHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                refreshCutoutInsets();
            }
        }, 80);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersive();
            refreshCutoutInsets();
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // 返回键退后台继续播放，不杀进程、不断播
        moveTaskToBack(true);
    }

    private static boolean isHandledMediaKey(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_HEADSETHOOK:
            case KeyEvent.KEYCODE_MEDIA_NEXT:
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
            case KeyEvent.KEYCODE_MEDIA_REWIND:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_STOP:
                return true;
            default:
                return false;
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (event != null && isHandledMediaKey(keyCode)) {
            MusicPlaybackService.handleHardwareKey(getApplicationContext(), event);
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public boolean onKeyUp(int keyCode, KeyEvent event) {
        if (event != null && isHandledMediaKey(keyCode)) {
            MusicPlaybackService.handleHardwareKey(getApplicationContext(), event);
            return true;
        }
        return super.onKeyUp(keyCode, event);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        applyImmersive();
    }

    @Override
    protected void onResume() {
        super.onResume();
        uiVisible = true;
        applyImmersive();
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
        }
        dispatchStateToWeb(MusicPlaybackService.getStateJson());
    }

    @Override
    protected void onPause() {
        // 仅界面可见期间才向 WebView 推送播放状态，后台零 evaluateJavascript 开销
        uiVisible = false;
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (receiverRegistered && stateReceiver != null) {
            try { unregisterReceiver(stateReceiver); } catch (Exception ignored) {}
        }
        receiverRegistered = false;
        if (filePathCallback != null) {
            try { filePathCallback.onReceiveValue(null); } catch (Exception ignored) {}
            filePathCallback = null;
        }
        if (webView != null) {
            try {
                webView.loadUrl("about:blank");
                webView.removeAllViews();
                webView.destroy();
            } catch (Exception ignored) {}
            webView = null;
        }
        // NOTE: Local172MixServer and MusicPlaybackService intentionally stay alive so
        // background playback keeps streaming even if the activity is recreated.
        super.onDestroy();
    }

    // ------------------------------------------------------------------ Native custom wallpaper picker + disk persistence
    private void openWallpaperPicker() {
        Intent openDoc = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        openDoc.addCategory(Intent.CATEGORY_OPENABLE);
        openDoc.setType("image/*");
        Intent getContent = new Intent(Intent.ACTION_GET_CONTENT);
        getContent.addCategory(Intent.CATEGORY_OPENABLE);
        getContent.setType("image/*");
        Intent pick = new Intent(Intent.ACTION_PICK, android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI);
        pick.setType("image/*");
        Intent[] candidates = new Intent[]{openDoc, getContent, pick};
        for (Intent intent : candidates) {
            try {
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivityForResult(Intent.createChooser(intent, "选择背景图片"), REQ_WALLPAPER_PICK);
                return;
            } catch (Throwable t) {
                Log.w(TAG, "wallpaper picker candidate failed: " + t.getMessage());
            }
        }
        Toast.makeText(this, "未找到可用的图库应用", Toast.LENGTH_SHORT).show();
    }

    /** Background thread: decode content URI (EXIF-corrected), scale to <=1920px, JPEG q88 → 172mix_cache/custom_bg.jpg */
    private void processWallpaperUri(final Uri uri) {
        if (uri == null) return;
        new Thread(new Runnable() {
            @Override
            public void run() {
                File tmpIn = null;
                try {
                    tmpIn = new File(getCacheDir(), "wp_in_" + System.currentTimeMillis());
                    InputStream in = getContentResolver().openInputStream(uri);
                    if (in == null) throw new java.io.IOException("无法读取所选图片");
                    FileOutputStream fos = new FileOutputStream(tmpIn);
                    try {
                        byte[] buf = new byte[16384];
                        int n;
                        while ((n = in.read(buf)) != -1) fos.write(buf, 0, n);
                        fos.flush();
                    } finally {
                        try { in.close(); } catch (Exception ignored) {}
                        try { fos.close(); } catch (Exception ignored) {}
                    }

                    // 1) bounds → inSampleSize
                    BitmapFactory.Options bounds = new BitmapFactory.Options();
                    bounds.inJustDecodeBounds = true;
                    BitmapFactory.decodeFile(tmpIn.getAbsolutePath(), bounds);
                    int rawW = bounds.outWidth;
                    int rawH = bounds.outHeight;
                    if (rawW <= 0 || rawH <= 0) throw new java.io.IOException("图片解码失败");
                    int sample = 1;
                    while ((rawW / (sample * 2)) >= 1920 && (rawH / (sample * 2)) >= 1920) sample *= 2;

                    // 2) decode
                    BitmapFactory.Options opts = new BitmapFactory.Options();
                    opts.inSampleSize = sample;
                    opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
                    Bitmap bmp = BitmapFactory.decodeFile(tmpIn.getAbsolutePath(), opts);
                    if (bmp == null) throw new java.io.IOException("图片解码失败");

                    // 3) EXIF orientation correction
                    int orientation = ExifInterface.ORIENTATION_NORMAL;
                    try {
                        ExifInterface exif = new ExifInterface(tmpIn.getAbsolutePath());
                        orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
                    } catch (Throwable ignored) {}
                    Matrix m = new Matrix();
                    switch (orientation) {
                        case ExifInterface.ORIENTATION_ROTATE_90: m.postRotate(90); break;
                        case ExifInterface.ORIENTATION_ROTATE_180: m.postRotate(180); break;
                        case ExifInterface.ORIENTATION_ROTATE_270: m.postRotate(270); break;
                        case ExifInterface.ORIENTATION_FLIP_HORIZONTAL: m.postScale(-1f, 1f); break;
                        case ExifInterface.ORIENTATION_FLIP_VERTICAL: m.postScale(1f, -1f); break;
                        case ExifInterface.ORIENTATION_TRANSPOSE: m.postRotate(90); m.postScale(-1f, 1f); break;
                        case ExifInterface.ORIENTATION_TRANSVERSE: m.postRotate(270); m.postScale(-1f, 1f); break;
                        default: break;
                    }

                    // 4) scale so the longest side is at most 1920px
                    int bw = bmp.getWidth();
                    int bh = bmp.getHeight();
                    float scale = Math.min(1f, 1920f / Math.max(bw, bh));
                    int outW = Math.max(1, Math.round(bw * scale));
                    int outH = Math.max(1, Math.round(bh * scale));
                    if (scale < 1f) m.postScale(scale, scale);
                    Bitmap out = Bitmap.createBitmap(bmp, 0, 0, bw, bh, m, true);
                    if (out != bmp) bmp.recycle();

                    // 5) JPEG quality 88 → memory buffer
                    ByteArrayOutputStream bos = new ByteArrayOutputStream();
                    out.compress(Bitmap.CompressFormat.JPEG, 88, bos);
                    out.recycle();
                    final byte[] jpeg = bos.toByteArray();

                    // 6) atomic persistence to 172mix_cache/custom_bg.jpg
                    boolean ok = OfflineCacheManager.getInstance(MainActivity.this).saveCustomWallpaper(jpeg);
                    if (!ok) throw new java.io.IOException("写入自定义壁纸失败");
                    final String url = "/api/wallpaper/custom?t=" + System.currentTimeMillis();
                    Log.i(TAG, "custom wallpaper saved " + outW + "x" + outH + " (" + jpeg.length + " bytes)");
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (webView != null) {
                                try {
                                    webView.evaluateJavascript(
                                            "window.onAndroidWallpaperSaved && window.onAndroidWallpaperSaved(" + JSONObject.quote(url) + ")",
                                            null);
                                } catch (Exception ignored) {}
                            }
                            Toast.makeText(MainActivity.this, "自定义壁纸已保存并应用", Toast.LENGTH_SHORT).show();
                        }
                    });
                } catch (Throwable t) {
                    Log.w(TAG, "processWallpaperUri failed: " + t.getMessage());
                    final String msg = t.getMessage() == null ? "图片处理失败" : t.getMessage();
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            Toast.makeText(MainActivity.this, "背景图处理失败：" + msg, Toast.LENGTH_SHORT).show();
                        }
                    });
                } finally {
                    if (tmpIn != null) {
                        //noinspection ResultOfMethodCallIgnored
                        tmpIn.delete();
                    }
                }
            }
        }, "172mix-wallpaper").start();
    }

    // ------------------------------------------------------------------ File chooser result (custom wallpaper)
    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_WALLPAPER_PICK) {
            if (resultCode == RESULT_OK && data != null) {
                Uri picked = data.getData();
                if (picked == null && data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                    picked = data.getClipData().getItemAt(0).getUri();
                }
                if (picked != null) processWallpaperUri(picked);
            }
            return;
        }
        if (requestCode == REQ_FILE_CHOOSER) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                    int count = data.getClipData().getItemCount();
                    results = new Uri[count];
                    for (int i = 0; i < count; i++) results[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                } else if (data.getDataString() != null) {
                    results = new Uri[]{Uri.parse(data.getDataString())};
                }
            }
            if (filePathCallback != null) {
                try { filePathCallback.onReceiveValue(results); } catch (Exception ignored) {}
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    // ------------------------------------------------------------------ Notifications permission (Android 13+)
    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33) {
            try {
                if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIFICATIONS);
                }
            } catch (Throwable ignored) {}
        }
    }

    // ------------------------------------------------------------------ Native -> Web playback state & seek HUD
    private void registerStateReceiver() {
        stateReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent == null) return;
                String act = intent.getAction();
                if (MusicPlaybackService.ACTION_STATE_CHANGED.equals(act)) {
                    dispatchStateToWeb(intent.getStringExtra("state"));
                } else if (MusicPlaybackService.ACTION_SEEK_FEEDBACK.equals(act)) {
                    dispatchSeekFeedbackToWeb(intent.getStringExtra("feedback"));
                }
            }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(MusicPlaybackService.ACTION_STATE_CHANGED);
        f.addAction(MusicPlaybackService.ACTION_SEEK_FEEDBACK);
        try {
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(stateReceiver, f, Context.RECEIVER_NOT_EXPORTED);
            else registerReceiver(stateReceiver, f);
            receiverRegistered = true;
        } catch (Exception e) {
            Log.w(TAG, "register state receiver failed: " + e.getMessage());
        }
    }

    private void dispatchSeekFeedbackToWeb(String feedbackJson) {
        if (feedbackJson == null || !uiVisible || webView == null) return;
        final String js = "window.onAndroidSeekFeedback && window.onAndroidSeekFeedback(" + JSONObject.quote(feedbackJson) + ");";
        Runnable r = new Runnable() {
            @Override
            public void run() {
                if (webView != null && uiVisible) {
                    try { webView.evaluateJavascript(js, null); } catch (Exception ignored) {}
                }
            }
        };
        if (Looper.myLooper() == Looper.getMainLooper()) r.run();
        else uiHandler.post(r);
    }

    private void dispatchStateToWeb(String stateJson) {
        if (stateJson == null) return;
        lastStateJson = stateJson;
        // 仅在界面可见（onResume ~ onPause）时才执行 evaluateJavascript，避免后台空耗车机 CPU/GPU
        if (!uiVisible || webView == null) return;
        final String js = "window.onAndroidPlaybackState && window.onAndroidPlaybackState(" + JSONObject.quote(stateJson) + ");";
        Runnable r = new Runnable() {
            @Override
            public void run() {
                if (webView != null && uiVisible) {
                    try { webView.evaluateJavascript(js, null); } catch (Exception ignored) {}
                }
            }
        };
        if (Looper.myLooper() == Looper.getMainLooper()) r.run();
        else uiHandler.post(r);
    }

    // ------------------------------------------------------------------ @JavascriptInterface bridge
    private class AndroidCarBridge {

        @JavascriptInterface
        public boolean isNative() {
            return true;
        }

        @JavascriptInterface
        public String getDeviceInfo() {
            try {
                JSONObject o = new JSONObject();
                o.put("native", true);
                o.put("model", Build.MODEL);
                o.put("manufacturer", Build.MANUFACTURER);
                o.put("sdk", Build.VERSION.SDK_INT);
                o.put("port", Local172MixServer.getPort());
                o.put("webviewUa", webViewUa);
                o.put("cacheDir", OfflineCacheManager.getInstance(MainActivity.this).describeLocation());
                return o.toString();
            } catch (Exception e) {
                return "{\"native\":true}";
            }
        }

        @JavascriptInterface
        public void playQueue(String queueJson, int index, boolean autoplay, int startPositionMs) {
            try {
                Intent i = new Intent(MainActivity.this, MusicPlaybackService.class).setAction(MusicPlaybackService.ACTION_PLAY_QUEUE);
                i.putExtra("queue", queueJson);
                i.putExtra("index", index);
                i.putExtra("autoplay", autoplay);
                i.putExtra("startMs", startPositionMs);
                if (Build.VERSION.SDK_INT >= 26) startForegroundService(i);
                else startService(i);
            } catch (Throwable t) {
                Log.w(TAG, "playQueue failed: " + t.getMessage());
            }
        }

        @JavascriptInterface
        public void togglePlay() {
            MusicPlaybackService.control(MusicPlaybackService.ACTION_TOGGLE);
        }

        @JavascriptInterface
        public void pause() {
            MusicPlaybackService.control(MusicPlaybackService.ACTION_PAUSE);
        }

        @JavascriptInterface
        public void resume() {
            MusicPlaybackService.control(MusicPlaybackService.ACTION_RESUME);
        }

        @JavascriptInterface
        public void next() {
            MusicPlaybackService.control(MusicPlaybackService.ACTION_NEXT);
        }

        @JavascriptInterface
        public void prev() {
            MusicPlaybackService.control(MusicPlaybackService.ACTION_PREV);
        }

        @JavascriptInterface
        public void seekTo(int ms) {
            MusicPlaybackService.seekToStatic(ms);
        }

        @JavascriptInterface
        public void setVolume(int percent) {
            MusicPlaybackService.setVolumePercent(percent);
        }

        @JavascriptInterface
        public void setMuted(boolean muted) {
            MusicPlaybackService.setMutedStatic(muted);
        }

        @JavascriptInterface
        public void setMode(String mode) {
            MusicPlaybackService.setModeStatic(mode);
        }

        @JavascriptInterface
        public void setEqPreset(String preset, String gainsJson) {
            MusicPlaybackService.setEqStatic(gainsJson);
        }

        @JavascriptInterface
        public void setSpeed(float rate) {
            MusicPlaybackService.setSpeedStatic(rate);
        }

        /** 原生图库选背景图：选图后后台 EXIF 校正 + 缩放 1920 + JPEG 88 落盘 172mix_cache/custom_bg.jpg */
        @JavascriptInterface
        public void pickWallpaper() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    openWallpaperPicker();
                }
            });
        }

        @JavascriptInterface
        public String getState() {
            return MusicPlaybackService.getStateJson();
        }

        @JavascriptInterface
        public void setKeepScreenOn(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        /** Idle auto-dim hardware backlight brightness: -1.0f restores system default, 0.05..1.0 dims window. */
        @JavascriptInterface
        public void setScreenBrightness(final float brightness) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        WindowManager.LayoutParams lp = getWindow().getAttributes();
                        if (brightness < 0f) {
                            lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
                        } else {
                            lp.screenBrightness = Math.max(0.05f, Math.min(1.0f, brightness));
                        }
                        getWindow().setAttributes(lp);
                    } catch (Throwable ignored) {}
                }
            });
        }

        @JavascriptInterface
        public void setSystemBars(final String colorHex) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        int c = Color.parseColor(colorHex);
                        getWindow().setStatusBarColor(c);
                        getWindow().setNavigationBarColor(c);
                    } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public void saveFavorites(String json) {
            try {
                OfflineCacheManager.getInstance(MainActivity.this).saveFavorites(json);
            } catch (Throwable ignored) {}
        }

        @JavascriptInterface
        public void toast(final String msg) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try { Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show(); } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public void minimize() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    moveTaskToBack(true);
                }
            });
        }
    }
}
