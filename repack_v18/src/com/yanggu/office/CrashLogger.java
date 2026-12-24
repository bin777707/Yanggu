package com.yanggu.office;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.util.Log;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Earliest-startup crash & boot checkpoint recorder.
 * Zero external dependencies. Writes to app-private files dir AND mirrors to
 * app-specific external files dir (accessible over USB without root).
 */
public final class CrashLogger {
    public static final String TAG = "YangguOfficeDiag";
    private static final String PREFS = "yanggu_diag_prefs";
    private static final String KEY_PENDING = "crash_pending";
    private static final String KEY_LAST_STAGE = "last_stage";
    private static final String CRASH_FILE = "yanggu-crash.txt";
    private static final String BOOT_FILE = "yanggu-boot.log";
    private static final int MAX_LOG_BYTES = 128 * 1024;

    private static volatile boolean installed = false;
    private static Context appCtx;

    private CrashLogger() {}

    public static synchronized void install(Context context) {
        install(context, true);
    }

    public static synchronized void install(Context context, final boolean autoLaunchCrashUi) {
        if (context == null) return;
        appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        if (installed) return;
        installed = true;

        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
            @Override
            public void uncaughtException(Thread thread, Throwable throwable) {
                try {
                    String where = "UNCAUGHT[" + (thread != null ? thread.getName() : "?") + "]";
                    recordCrash(where, throwable);
                    if (autoLaunchCrashUi && appCtx != null) {
                        String report = readFullReport(appCtx);
                        android.content.Intent i = new android.content.Intent(appCtx, CrashReportActivity.class);
                        i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK
                                | android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK);
                        i.putExtra("auto_crash", true);
                        i.putExtra("report_text", report.length() > 60000 ? report.substring(0, 60000) : report);
                        appCtx.startActivity(i);
                        android.os.Process.killProcess(android.os.Process.myPid());
                        System.exit(10);
                        return;
                    }
                } catch (Throwable ignored) {
                }
                if (previous != null) {
                    previous.uncaughtException(thread, throwable);
                } else {
                    android.os.Process.killProcess(android.os.Process.myPid());
                    System.exit(10);
                }
            }
        });
        checkpoint("CrashLogger.installed (autoLaunch=" + autoLaunchCrashUi + ")");
    }

    public static void checkpoint(String stage) {
        Log.i(TAG, "CHECKPOINT: " + stage);
        if (appCtx == null) return;
        try {
            appCtx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit()
                    .putString(KEY_LAST_STAGE, now() + " | " + stage)
                    .commit();
            appendText(new File(appCtx.getFilesDir(), BOOT_FILE), now() + " [BOOT] " + stage + "\n");
        } catch (Throwable ignored) {
        }
    }

    public static void recordError(String where, Throwable t) {
        Log.e(TAG, "ERROR @ " + where, t);
        if (appCtx == null) return;
        try {
            String block = formatThrowable(where, t, false);
            appendText(new File(appCtx.getFilesDir(), BOOT_FILE), block + "\n");
        } catch (Throwable ignored) {
        }
    }

    public static void recordCrash(String where, Throwable t) {
        Log.e(TAG, "CRASH @ " + where, t);
        if (appCtx == null) return;
        try {
            String full = buildDeviceHeader() + "\n" + formatThrowable(where, t, true);
            writeText(new File(appCtx.getFilesDir(), CRASH_FILE), full);
            File ext = appCtx.getExternalFilesDir(null);
            if (ext != null) {
                writeText(new File(ext, CRASH_FILE), full);
            }
            appCtx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit()
                    .putBoolean(KEY_PENDING, true)
                    .commit();
        } catch (Throwable ignored) {
        }
    }

    public static boolean hasPendingCrash(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_PENDING, false);
    }

    public static void clearPendingFlag(Context context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_PENDING, false).apply();
    }

    public static void clearAllLogs(Context context) {
        try {
            new File(context.getFilesDir(), CRASH_FILE).delete();
            new File(context.getFilesDir(), BOOT_FILE).delete();
            File ext = context.getExternalFilesDir(null);
            if (ext != null) {
                new File(ext, CRASH_FILE).delete();
            }
            clearPendingFlag(context);
        } catch (Throwable ignored) {
        }
    }

    public static String readFullReport(Context context) {
        appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        StringBuilder sb = new StringBuilder();
        sb.append(buildDeviceHeader()).append("\n");
        String lastStage = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getString(KEY_LAST_STAGE, "(none)");
        sb.append("Last checkpoint: ").append(lastStage).append("\n");
        sb.append("========================================\n");

        String crash = readText(new File(context.getFilesDir(), CRASH_FILE));
        if (!crash.isEmpty()) {
            sb.append("[LAST CRASH REPORT]\n").append(crash).append("\n");
            sb.append("========================================\n");
        } else {
            sb.append("[LAST CRASH REPORT]\n(无未处理崩溃记录)\n");
            sb.append("========================================\n");
        }

        String boot = readText(new File(context.getFilesDir(), BOOT_FILE));
        sb.append("[BOOT & ERROR LOG]\n");
        sb.append(boot.isEmpty() ? "(暂无启动记录)\n" : boot);
        return sb.toString();
    }

    public static File exportReportToFile(Context context) throws Exception {
        String content = readFullReport(context);
        File dir = context.getExternalFilesDir(null);
        if (dir == null) dir = context.getFilesDir();
        String fname = "office-diag-" + new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.ROOT).format(new Date()) + ".txt";
        File out = new File(dir, fname);
        writeText(out, content);
        return out;
    }

    private static String buildDeviceHeader() {
        String ver = "unknown";
        int code = -1;
        String pkg = appCtx != null ? appCtx.getPackageName() : "?";
        if (appCtx != null) {
            try {
                PackageInfo pi = appCtx.getPackageManager().getPackageInfo(pkg, 0);
                ver = pi.versionName;
                code = pi.versionCode;
            } catch (Throwable ignored) {
            }
        }
        String abis = Build.VERSION.SDK_INT >= 21 ? join(Build.SUPPORTED_ABIS) : Build.CPU_ABI;
        return "Time: " + now()
                + "\nPackage: " + pkg + " (" + ver + " / " + code + ")"
                + "\nDevice: " + Build.MANUFACTURER + " " + Build.MODEL
                + "\nAndroid: " + Build.VERSION.RELEASE + " (SDK " + Build.VERSION.SDK_INT + ")"
                + "\nABI: " + abis;
    }

    private static String formatThrowable(String where, Throwable t, boolean includeTrace) {
        StringBuilder sb = new StringBuilder();
        sb.append(now()).append(" [").append(where).append("] ");
        if (t == null) {
            sb.append("null throwable\n");
            return sb.toString();
        }
        sb.append(t.getClass().getName()).append(": ").append(t.getMessage()).append("\n");
        if (includeTrace) {
            StringWriter sw = new StringWriter();
            t.printStackTrace(new PrintWriter(sw));
            sb.append(sw.toString());
        } else {
            StackTraceElement[] els = t.getStackTrace();
            for (int i = 0; i < Math.min(els.length, 6); i++) {
                sb.append("  at ").append(els[i].toString()).append("\n");
            }
        }
        return sb.toString();
    }

    private static String now() {
        return new SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.ROOT).format(new Date());
    }

    private static String join(String[] arr) {
        if (arr == null || arr.length == 0) return "?";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < arr.length; i++) {
            if (i > 0) sb.append(", ");
            sb.append(arr[i]);
        }
        return sb.toString();
    }

    private static void writeText(File file, String text) {
        try {
            FileOutputStream fos = new FileOutputStream(file, false);
            fos.write(text.getBytes(StandardCharsets.UTF_8));
            fos.flush();
            fos.close();
        } catch (Throwable ignored) {
        }
    }

    private static void appendText(File file, String text) {
        try {
            if (file.exists() && file.length() > MAX_LOG_BYTES) {
                String old = readText(file);
                if (old.length() > MAX_LOG_BYTES / 2) {
                    old = old.substring(old.length() - MAX_LOG_BYTES / 2);
                }
                writeText(file, "...(truncated)...\n" + old + text);
                return;
            }
            FileOutputStream fos = new FileOutputStream(file, true);
            fos.write(text.getBytes(StandardCharsets.UTF_8));
            fos.flush();
            fos.close();
        } catch (Throwable ignored) {
        }
    }

    private static String readText(File file) {
        if (!file.exists() || !file.isFile()) return "";
        try {
            long len = Math.min(file.length(), MAX_LOG_BYTES);
            FileInputStream fis = new FileInputStream(file);
            if (file.length() > len) fis.skip(file.length() - len);
            byte[] buf = new byte[(int) len];
            int n = fis.read(buf);
            fis.close();
            return n > 0 ? new String(buf, 0, n, StandardCharsets.UTF_8) : "";
        } catch (Throwable ignored) {
            return "";
        }
    }
}
