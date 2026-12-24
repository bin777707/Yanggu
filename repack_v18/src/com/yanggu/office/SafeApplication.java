package com.yanggu.office;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.Application;
import android.content.Context;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.os.Process;

import java.lang.reflect.Constructor;
import java.lang.reflect.Method;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.WeakHashMap;

/**
 * Unbreakable diagnostic Application wrapper for WPS Office v18.25.2 (Route B).
 *
 * - Runs in :crash process with ZERO WPS initialization (100% crash-proof log viewer).
 * - In main process, installs CrashLogger BEFORE any WPS code or ContentProvider executes,
 *   then delegates cleanly to cn.wps.moffice.OfficeApp(Application) inside try/catch.
 * - Filters out ad/Firebase/analytics/push ActivityLifecycleCallbacks (which throw NPEs when
 *   offline providers are stripped, e.g. FirebaseInAppMessage.onActivityCreated) AND wraps
 *   every remaining callback in try/catch so no stray listener can crash any Activity.
 */
public class SafeApplication extends Application {
    private static final String DELEGATE_CLASS = "cn.wps.moffice.OfficeApp";
    private static final String[] BLOCKED_CALLBACK_KEYWORDS = {
            "firebase", "inappmessage", "applovin", "facebook", "bytedance",
            "pangle", "ironsource", "vungle", "admob", "gms.ads", "measurement",
            "analytics", "appsflyer", "com.adjust.", "bugly", "apminsight",
            "umeng", "miglobaladsdk", "mbridge", "mintegral", "unity3d", "mopub",
            "omid", "crashlytics", "sensorsdata", "getui", "mipush", "fcm",
    };

    private Object delegate;
    private boolean crashProc = false;
    private final Map<ActivityLifecycleCallbacks, SafeLifecycleCallback> wrappedCallbacks = new WeakHashMap<>();

    @Override
    public void registerActivityLifecycleCallbacks(ActivityLifecycleCallbacks callback) {
        if (callback == null) return;
        String cls = callback.getClass().getName();
        String low = cls.toLowerCase(Locale.ROOT);
        for (String kw : BLOCKED_CALLBACK_KEYWORDS) {
            if (low.contains(kw)) {
                CrashLogger.checkpoint("Blocked offline lifecycle callback: " + cls);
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

    private static final class SafeLifecycleCallback implements ActivityLifecycleCallbacks {
        private final ActivityLifecycleCallbacks real;
        private final String name;

        SafeLifecycleCallback(ActivityLifecycleCallbacks real, String name) {
            this.real = real;
            this.name = name;
        }

        @Override public void onActivityCreated(Activity a, Bundle b) {
            try { real.onActivityCreated(a, b); } catch (Throwable t) { CrashLogger.recordError("ALC.created:" + name, t); }
        }
        @Override public void onActivityStarted(Activity a) {
            try { real.onActivityStarted(a); } catch (Throwable t) { CrashLogger.recordError("ALC.started:" + name, t); }
        }
        @Override public void onActivityResumed(Activity a) {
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

    public static boolean isCrashProcess(Context ctx) {
        try {
            String pn = getCurrentProcessName(ctx);
            return pn != null && pn.endsWith(":crash");
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static String getCurrentProcessName(Context ctx) {
        if (Build.VERSION.SDK_INT >= 28) {
            return Application.getProcessName();
        }
        try {
            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null) {
                List<ActivityManager.RunningAppProcessInfo> list = am.getRunningAppProcesses();
                if (list != null) {
                    int myPid = Process.myPid();
                    for (ActivityManager.RunningAppProcessInfo info : list) {
                        if (info.pid == myPid) return info.processName;
                    }
                }
            }
        } catch (Throwable ignored) {
        }
        return null;
    }

    @Override
    protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        crashProc = isCrashProcess(base);
        CrashLogger.install(base, !crashProc);
        if (crashProc) {
            CrashLogger.checkpoint("SafeApplication(:crash).attachBaseContext");
            return;
        }
        CrashLogger.checkpoint("SafeApplication(main).attachBaseContext");
        try {
            Class<?> cls = Class.forName(DELEGATE_CLASS, true, base.getClassLoader());
            Constructor<?> ctor = cls.getConstructor(Application.class);
            delegate = ctor.newInstance(this);
            CrashLogger.checkpoint("OfficeApp instantiated OK");
            invokeIfPresent(delegate, "onBaseContextAttached", new Class<?>[]{Context.class}, base);
            CrashLogger.checkpoint("OfficeApp.onBaseContextAttached OK");
        } catch (Throwable t) {
            CrashLogger.recordCrash("SafeApplication.attachBaseContext(" + DELEGATE_CLASS + ")", t);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        if (crashProc) return;
        CrashLogger.checkpoint("SafeApplication(main).onCreate");
        if (delegate != null) {
            try {
                invokeIfPresent(delegate, "onCreate", new Class<?>[0]);
                CrashLogger.checkpoint("OfficeApp.onCreate OK");
            } catch (Throwable t) {
                CrashLogger.recordCrash("SafeApplication.onCreate(" + DELEGATE_CLASS + ")", t);
            }
        } else {
            CrashLogger.checkpoint("OfficeApp delegate is null (see crash log above)");
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (!crashProc && delegate != null) {
            try {
                invokeIfPresent(delegate, "onConfigurationChanged", new Class<?>[]{Configuration.class}, newConfig);
            } catch (Throwable t) {
                CrashLogger.recordError("OfficeApp.onConfigurationChanged", t);
            }
        }
    }

    @Override
    public void onLowMemory() {
        super.onLowMemory();
        if (!crashProc && delegate != null) {
            try {
                invokeIfPresent(delegate, "onLowMemory", new Class<?>[0]);
            } catch (Throwable t) {
                CrashLogger.recordError("OfficeApp.onLowMemory", t);
            }
        }
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (!crashProc && delegate != null) {
            try {
                invokeIfPresent(delegate, "onTrimMemory", new Class<?>[]{int.class}, level);
            } catch (Throwable t) {
                CrashLogger.recordError("OfficeApp.onTrimMemory", t);
            }
        }
    }

    @Override
    public void onTerminate() {
        super.onTerminate();
        if (!crashProc && delegate != null) {
            try {
                invokeIfPresent(delegate, "onTerminate", new Class<?>[0]);
            } catch (Throwable t) {
                CrashLogger.recordError("OfficeApp.onTerminate", t);
            }
        }
    }

    private static void invokeIfPresent(Object target, String name, Class<?>[] params, Object... args) throws Exception {
        Class<?> c = target.getClass();
        while (c != null) {
            try {
                Method m = c.getDeclaredMethod(name, params);
                m.setAccessible(true);
                m.invoke(target, args);
                return;
            } catch (NoSuchMethodException ignored) {
                c = c.getSuperclass();
            }
        }
    }
}
