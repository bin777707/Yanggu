package com.yanggu.office;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import java.util.Locale;
import java.util.Map;
import java.util.WeakHashMap;

import cn.wps.moffice.base.KApplication;

/**
 * Drop-in subclass of WPS Office's REAL cn.wps.moffice.base.KApplication!
 *
 * Compiled against a compile-only stub (NOT packaged in classes17.dex), so at
 * runtime ART links directly to the real KApplication in classes9.dex:
 *   - SafeKApplication instanceof KApplication == true
 *   - SafeKApplication instanceof KSupportApplication == true
 *   - ALL real KApplication / KSupportApplication / OfficeApp hooks run verbatim!
 *   - Blocks stripped offline ad/Firebase/analytics/push ActivityLifecycleCallbacks
 *     (prevents FirebaseInAppMessage.onActivityCreated NPE) and wraps remaining ones.
 *   - Includes a zero-overhead startup watchdog: if startup hangs >=10s (deadlock OR
 *     stuck splash Activity without reaching a real UI screen), opens :crash diagnostics.
 */
public class SafeKApplication extends KApplication {
    private static final String[] BLOCKED_CALLBACK_KEYWORDS = {
            "firebase", "inappmessage", "applovin", "facebook", "bytedance",
            "pangle", "ironsource", "vungle", "admob", "gms.ads", "measurement",
            "analytics", "appsflyer", "com.adjust.", "bugly", "apminsight",
            "umeng", "miglobaladsdk", "mbridge", "mintegral", "unity3d", "mopub",
            "omid", "crashlytics", "sensorsdata", "getui", "mipush", "fcm",
    };

    private boolean crashProc = false;
    private volatile boolean startupCompleted = false;
    private volatile String lastActivity = "(none)";
    private final Map<ActivityLifecycleCallbacks, SafeLifecycleCallback> wrappedCallbacks = new WeakHashMap<>();

    @Override
    public void registerActivityLifecycleCallbacks(ActivityLifecycleCallbacks callback) {
        if (callback == null) return;
        String cls = callback.getClass().getName();
        String low = cls.toLowerCase(Locale.ROOT);
        for (String kw : BLOCKED_CALLBACK_KEYWORDS) {
            if (low.contains(kw)) {
                CrashLogger.checkpoint("Blocked offline ALC: " + cls);
                return;
            }
        }
        SafeLifecycleCallback wrapper = new SafeLifecycleCallback(callback, cls);
        synchronized (wrappedCallbacks) {
            wrappedCallbacks.put(callback, wrapper);
        }
        super.registerActivityLifecycleCallbacks(wrapper);
    }

    @Override
    public void unregisterActivityLifecycleCallbacks(ActivityLifecycleCallbacks callback) {
        if (callback == null) return;
        SafeLifecycleCallback wrapper;
        synchronized (wrappedCallbacks) {
            wrapper = wrappedCallbacks.remove(callback);
        }
        super.unregisterActivityLifecycleCallbacks(wrapper != null ? wrapper : callback);
    }

    private final class SafeLifecycleCallback implements ActivityLifecycleCallbacks {
        private final ActivityLifecycleCallbacks real;
        private final String name;

        SafeLifecycleCallback(ActivityLifecycleCallbacks real, String name) {
            this.real = real;
            this.name = name;
        }

        @Override public void onActivityCreated(Activity a, Bundle b) {
            String sn = a.getClass().getName();
            lastActivity = "created:" + sn;
            CrashLogger.checkpoint("ALC.created:" + sn);
            try { real.onActivityCreated(a, b); } catch (Throwable t) { CrashLogger.recordError("ALC.created:" + name, t); }
        }
        @Override public void onActivityStarted(Activity a) {
            try { real.onActivityStarted(a); } catch (Throwable t) { CrashLogger.recordError("ALC.started:" + name, t); }
        }
        @Override public void onActivityResumed(Activity a) {
            String sn = a.getClass().getName();
            lastActivity = "resumed:" + sn;
            CrashLogger.checkpoint("ALC.resumed:" + sn);
            if (!sn.contains("PreStart") && !sn.contains("Splash") && !sn.contains("CrashReport")) {
                startupCompleted = true;
            }
            try { real.onActivityResumed(a); } catch (Throwable t) { CrashLogger.recordError("ALC.resumed:" + name, t); }
        }
        @Override public void onActivityPaused(Activity a) {
            try { real.onActivityPaused(a); } catch (Throwable t) { CrashLogger.recordError("ALC.paused:" + name, t); }
        }
        @Override public void onActivityStopped(Activity a) {
            try { real.onActivityStopped(a); } catch (Throwable t) { CrashLogger.recordError("ALC.stopped:" + name, t); }
        }
        @Override public void onActivitySaveInstanceState(Activity a, Bundle b) {
            try { real.onActivitySaveInstanceState(a, b); } catch (Throwable t) { CrashLogger.recordError("ALC.save:" + name, t); }
        }
        @Override public void onActivityDestroyed(Activity a) {
            try { real.onActivityDestroyed(a); } catch (Throwable t) { CrashLogger.recordError("ALC.destroyed:" + name, t); }
        }
    }

    @Override
    protected void attachBaseContext(Context base) {
        crashProc = SafeApplication.isCrashProcess(base);
        CrashLogger.install(base, !crashProc);
        if (crashProc) {
            super.attachBaseContext(base);
            return;
        }
        CrashLogger.checkpoint("SafeKApplication.attachBaseContext -> super(KApplication)");
        startWatchdog(base);
        try {
            super.attachBaseContext(base);
            CrashLogger.checkpoint("KApplication.attachBaseContext OK");
        } catch (Throwable t) {
            CrashLogger.recordCrash("KApplication.attachBaseContext", t);
            launchCrashViewer(base, "KApplication.attachBaseContext", t);
        }
    }

    @Override
    public void onCreate() {
        if (crashProc) {
            super.onCreate();
            return;
        }
        CrashLogger.checkpoint("SafeKApplication.onCreate -> super(KApplication)");
        try {
            super.onCreate();
            CrashLogger.checkpoint("KApplication.onCreate OK");
        } catch (Throwable t) {
            launchCrashViewer(this, "KApplication.onCreate", t);
        }
    }

    private void startWatchdog(final Context ctx) {
        final Handler mainHandler = new Handler(Looper.getMainLooper());
        final long startMs = System.currentTimeMillis();
        final long[] lastPong = { startMs };
        final Runnable pong = new Runnable() {
            @Override public void run() { lastPong[0] = System.currentTimeMillis(); }
        };
        Thread wt = new Thread(new Runnable() {
            @Override public void run() {
                while (!startupCompleted) {
                    mainHandler.post(pong);
                    try { Thread.sleep(2000L); } catch (InterruptedException e) { return; }
                    if (startupCompleted) return;
                    long now = System.currentTimeMillis();
                    long stalled = now - lastPong[0];
                    long elapsed = now - startMs;
                    if (stalled >= 10000L || elapsed >= 15000L) {
                        StringBuilder sb = new StringBuilder();
                        sb.append(stalled >= 10000L ? "MAIN_THREAD_STALL" : "STARTUP_TIMEOUT_ON_PRE_START")
                          .append(" elapsed=").append(elapsed).append("ms")
                          .append(" stalled=").append(stalled).append("ms")
                          .append(" lastActivity=").append(lastActivity).append("\n\n");
                        try {
                            Thread mt = Looper.getMainLooper().getThread();
                            sb.append("Main thread state: ").append(mt.getState()).append("\n");
                            for (StackTraceElement ste : mt.getStackTrace()) {
                                sb.append("  at ").append(ste).append("\n");
                            }
                        } catch (Throwable ex) {
                            sb.append("Stack error: ").append(ex).append("\n");
                        }
                        launchCrashViewer(ctx, "WATCHDOG", new RuntimeException(sb.toString()));
                        return;
                    }
                }
            }
        }, "yanggu-kapp-watchdog");
        wt.setDaemon(true);
        wt.start();
    }

    private void launchCrashViewer(Context ctx, String where, Throwable t) {
        try {
            if (t != null) CrashLogger.recordCrash(where, t);
            String report = CrashLogger.readFullReport(ctx);
            Intent i = new Intent(ctx, CrashReportActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            i.putExtra("auto_crash", true);
            i.putExtra("report_text", report.length() > 60000 ? report.substring(0, 60000) : report);
            ctx.startActivity(i);
        } catch (Throwable ignored) {
        }
    }
}
