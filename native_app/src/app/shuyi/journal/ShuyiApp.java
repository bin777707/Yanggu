package app.shuyi.journal;

import android.app.Application;
import android.content.Context;
import android.content.Intent;

import java.io.File;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;

/**
 * 最早启动的兜底：在 Activity / ContentProvider 加载前安装崩溃处理器并记录启动检查点。
 * 即使进程在 Main.onCreate 之前或发生 native 崩溃，下一次打开也能看到上次停在哪一步。
 */
public class ShuyiApp extends Application {
    public static final String BOOT = "shuyi-boot.log";
    public static final String CRASH = "shuyi-crash.txt";
    public static final String STARTING = "shuyi-booting.flag";

    public static void mark(Context c, String step) {
        try {
            File f = new File(c.getFilesDir(), BOOT);
            try (FileOutputStream out = new FileOutputStream(f, true)) {
                out.write((System.currentTimeMillis() + " " + step + "\n").getBytes(StandardCharsets.UTF_8));
            }
        } catch (Throwable ignored) {}
    }

    public static String traceOf(Throwable e) {
        StringWriter sw = new StringWriter();
        sw.write("书忆 3.0.5 · 启动/运行异常\n");
        if (e == null) sw.write("未知错误\n");
        else {
            sw.write(e.toString());
            sw.write('\n');
            e.printStackTrace(new PrintWriter(sw));
        }
        return sw.toString();
    }

    static void save(Context c, String s) {
        try {
            try (FileOutputStream out = new FileOutputStream(new File(c.getFilesDir(), CRASH))) {
                out.write(s.getBytes(StandardCharsets.UTF_8));
            }
        } catch (Throwable ignored) {}
    }

    static String read(Context c, String name) {
        try {
            File f = new File(c.getFilesDir(), name);
            if (!f.exists()) return "";
            int len = (int) f.length();
            byte[] raw = new byte[len];
            try (java.io.FileInputStream in = new java.io.FileInputStream(f)) {
                int off = 0;
                while (off < len) {
                    int n = in.read(raw, off, len - off);
                    if (n <= 0) break;
                    off += n;
                }
            }
            return new String(raw, StandardCharsets.UTF_8);
        } catch (Throwable ignored) { return ""; }
    }

    @Override protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        try {
            File flag = new File(base.getFilesDir(), STARTING);
            if (flag.exists()) {
                // 上一次启动未能走到“就绪”，保留诊断信息供 CrashReport 展示
                String prev = read(base, BOOT);
                save(base, "上次启动未完成，最后检查点：\n" + prev
                    + "\n异常堆栈：\n" + read(base, CRASH));
            }
            try (FileOutputStream out = new FileOutputStream(flag)) { out.write('1'); } catch (Throwable ignored) {}
            mark(base, "attachBaseContext");
        } catch (Throwable ignored) {}
        try {
            Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
                String trace = traceOf(e) + "\n启动检查点：\n" + read(base, BOOT);
                save(base, trace);
                try {
                    Intent i = new Intent(base, CrashReport.class);
                    i.putExtra(CrashReport.EXTRA, trace);
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    base.startActivity(i);
                } catch (Throwable ignored) {}
                try { android.os.Process.killProcess(android.os.Process.myPid()); } catch (Throwable ignored) {}
                System.exit(10);
            });
        } catch (Throwable ignored) {}
    }

    @Override public void onCreate() {
        super.onCreate();
        mark(this, "Application.onCreate");
    }

    static void ready(Context c) {
        try { new File(c.getFilesDir(), STARTING).delete(); } catch (Throwable ignored) {}
        mark(c, "READY");
    }
}
