package com.yanggu.office;

import android.app.ActivityManager;
import android.app.Application;
import android.content.Context;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Process;

import java.lang.reflect.Constructor;
import java.lang.reflect.Method;
import java.util.List;

/**
 * Unbreakable diagnostic Application wrapper for WPS Office v18.25.2 (Route B).
 *
 * - Runs in :crash process with ZERO WPS initialization (100% crash-proof log viewer).
 * - In main process, installs CrashLogger BEFORE any WPS code or ContentProvider executes,
 *   then delegates cleanly to cn.wps.moffice.OfficeApp(Application) inside try/catch.
 * - Any startup Throwable from OfficeApp is captured with full stack trace and surfaced
 *   immediately in CrashReportActivity (one-tap Copy Log) instead of silent OS termination.
 */
public class SafeApplication extends Application {
    private static final String DELEGATE_CLASS = "cn.wps.moffice.OfficeApp";
    private Object delegate;
    private boolean crashProc = false;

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
