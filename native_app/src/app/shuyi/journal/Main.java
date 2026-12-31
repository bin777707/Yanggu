package app.shuyi.journal;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.widget.TextView;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Toast;

import java.io.File;
import java.util.Calendar;
import java.io.FileOutputStream;

public final class Main extends Activity {
    Data.Store store;
    Theme.Palette p;
    int tab = 0;
    String overlay = null;
    Sync.LanServer lanServer;
    String lanUrl = "";
    FrameLayout content;
    LinearLayout root;
    final android.os.Handler autoHandler = new android.os.Handler(android.os.Looper.getMainLooper());
    long lastAutoSync;
    final Runnable autoSyncTask = new Runnable() {
        @Override public void run() {
            autoHandler.removeCallbacks(this);
            try {
                Data.Settings s = store.data.settings;
                if (s.webdav.auto && !s.webdav.url.trim().isEmpty()
                        && System.currentTimeMillis() - lastAutoSync >= 600000L) {
                    lastAutoSync = System.currentTimeMillis();
                    final String body = store.data.encode();
                    final Data.WebDav cfg = new Data.WebDav();
                    cfg.url = s.webdav.url; cfg.user = s.webdav.user; cfg.pass = s.webdav.pass; cfg.file = s.webdav.file;
                    new Thread(() -> {
                        try {
                            Sync.request("PUT", cfg, body);
                            s.webdav.lastSync = Theme.dayKey(Calendar.getInstance()) + "T" + Theme.timeNow();
                            store.persist();
                        } catch (Exception ignored) {}
                    }).start();
                }
            } catch (Exception ignored) {}
            autoHandler.postDelayed(this, 600000L);
        }
    };

    interface Callback<T> { void call(T v); }

    @Override protected void onCreate(Bundle b) {
        ShuyiApp.mark(this, "Main.onCreate before super");
        super.onCreate(b);
        ShuyiApp.mark(this, "Main.onCreate after super");
        installCrashHandler(this);
        try {
            UI.init(this);
            ShuyiApp.mark(this, "UI.init");
            store = new Data.Store(this);
            ShuyiApp.mark(this, "Data.Store");
            applyTheme();
            root = new LinearLayout(this);
            root.setOrientation(LinearLayout.VERTICAL);
            root.setBackgroundColor(p.bg);
            content = new FrameLayout(this);
            content.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
            root.addView(content);
            root.addView(bottomNav());
            ShuyiApp.mark(this, "bottomNav");
            setContentView(root);
            ShuyiApp.mark(this, "setContentView");
            render();
            ShuyiApp.mark(this, "render");
            autoSyncTask.run();
            ShuyiApp.ready(this);
        } catch (Throwable e) {
            showFatal(e);
        }
    }

    static void installCrashHandler(final Main me) {
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            String trace = CrashReport.traceOf(e) + "\n启动检查点：\n" + ShuyiApp.read(me, ShuyiApp.BOOT);
            try { Data.Store.writeText(new File(me.getFilesDir(), "shuyi-crash.txt"), trace); } catch (Throwable ignored) {}
            try {
                Intent i = new Intent(me, CrashReport.class);
                i.putExtra(CrashReport.EXTRA, trace);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                me.startActivity(i);
            } catch (Throwable ignored) {}
            try { android.os.Process.killProcess(android.os.Process.myPid()); } catch (Throwable ignored) {}
            System.exit(10);
        });
    }

    void showFatal(Throwable e) {
        final String trace = CrashReport.traceOf(e) + "\n启动检查点：\n" + ShuyiApp.read(this, ShuyiApp.BOOT);
        try { Data.Store.writeText(new File(getFilesDir(), "shuyi-crash.txt"), trace); } catch (Throwable ignored) {}
        try {
            UI.init(this);
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setBackgroundColor(Color.parseColor("#FBF9F5"));
            UI.pad(box, 18, 28, 18, 24);
            TextView title = new TextView(this);
            title.setText("书忆遇到了一点问题 🍃");
            title.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 20);
            title.setTextColor(Color.parseColor("#2B3A29"));
            title.setTypeface(Typeface.DEFAULT_BOLD);
            box.addView(title);
            TextView desc = new TextView(this);
            desc.setText("请把下面的错误信息截图或分享给开发者，我会立刻修复。");
            desc.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 13);
            desc.setTextColor(Color.parseColor("#8A908A"));
            UI.pad(desc, 0, 8, 0, 14);
            box.addView(desc);
            TextView body = new TextView(this);
            body.setText(trace);
            body.setTextIsSelectable(true);
            body.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 11);
            body.setTextColor(Color.parseColor("#333333"));
            body.setTypeface(Typeface.MONOSPACE);
            body.setBackgroundColor(Color.WHITE);
            UI.pad(body, 12, 12, 12, 12);
            ScrollView sv = new ScrollView(this);
            sv.addView(body);
            sv.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
            box.addView(sv);
            TextView share = new TextView(this);
            share.setText("分享错误日志");
            share.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 14);
            share.setTextColor(Color.WHITE);
            share.setGravity(Gravity.CENTER);
            try { share.setBackground(UI.round(Color.parseColor("#7A9A72"), 14, null, 0)); } catch (Throwable ignored) {}
            UI.pad(share, 16, 11, 16, 11);
            UI.lp(share, 0, 14, 0, 0);
            share.setOnClickListener(v -> {
                try {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType("text/plain");
                    i.putExtra(Intent.EXTRA_TEXT, trace);
                    startActivity(Intent.createChooser(i, "分享错误日志"));
                } catch (Throwable ignored) {}
            });
            box.addView(share);
            TextView retry = new TextView(this);
            retry.setText("重新打开书忆");
            retry.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 13);
            retry.setTextColor(Color.parseColor("#5D7A68"));
            retry.setGravity(Gravity.CENTER);
            UI.pad(retry, 16, 10, 16, 10);
            retry.setOnClickListener(v -> {
                try {
                    Intent i = new Intent(this, CrashReport.class);
                    i.putExtra(CrashReport.EXTRA, trace);
                    startActivity(i);
                    finish();
                } catch (Throwable ignored) {}
            });
            box.addView(retry);
            setContentView(box);
        } catch (Throwable ignored) {
            try {
                Intent i = new Intent(this, CrashReport.class);
                i.putExtra(CrashReport.EXTRA, trace);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            } catch (Throwable ignored2) {}
        }
    }
    @Override protected void onDestroy() {
        autoHandler.removeCallbacks(autoSyncTask);
        if (lanServer != null) lanServer.stop();
        super.onDestroy();
    }

    void applyTheme() {
        p = Theme.palette(store.data.settings.theme, store.data.settings.customColors);
        try {
            android.view.Window w = getWindow();
            w.setStatusBarColor(p.bg);
            w.setNavigationBarColor(p.bg);
            View decor = w.getDecorView();
            int flags = p.dark ? 0 : android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            decor.setSystemUiVisibility(flags);
        } catch (Exception ignored) {}
    }
    void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }

    View topBar(String title, boolean back, java.util.List<View> actions) {
        LinearLayout bar = UI.row(this, 16, 10, 10, 10, 0);
        bar.setBackgroundColor(p.bg);
        bar.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, UI.dp(64)));
        if (back) {
            View b = UI.icon(this, UI.I_BACK, p.ink, 24);
            b.setOnClickListener(v -> close());
            bar.addView(b);
            LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
            TextView t = UI.txt(this, title, 20, p.ink, Typeface.BOLD);
            t.setGravity(Gravity.CENTER);
            t.setLayoutParams(tp);
            bar.addView(t);
        } else {
            if (!"书忆".equals(title)) {
                TextView t = UI.txt(this, title, 21, p.ink, Typeface.BOLD);
                t.setGravity(Gravity.CENTER);
                t.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
                bar.addView(t);
            } else {
                TextView t = UI.txt(this, "🌿  书忆", 21, p.ink, Typeface.BOLD);
                t.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
                bar.addView(t);
            }
        }
        if (actions != null) for (View a : actions) bar.addView(a);
        if (actions == null || actions.isEmpty()) bar.addView(UI.spacer(1));
        return bar;
    }

    View iconBtn(int kind, int color, View.OnClickListener l) {
        return UI.tap(this, UI.icon(this, kind, color, 23), l);
    }

    View bottomNav() {
        String[] labels = {"日记", "日历", "书包", "设定"};
        int[] icons = {UI.I_BOOK, UI.I_CAL, UI.I_BAG, UI.I_GEAR};
        FrameLayout bar = new FrameLayout(this);
        bar.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, UI.dp(96)));
        // 导航条：固定在底部 64dp 高的白色胶囊
        LinearLayout pill = new LinearLayout(this);
        pill.setOrientation(LinearLayout.HORIZONTAL);
        pill.setGravity(Gravity.CENTER_VERTICAL);
        FrameLayout.LayoutParams pp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, UI.dp(64), Gravity.BOTTOM);
        pp.setMargins(UI.dp(14), 0, UI.dp(14), UI.dp(10));
        pill.setLayoutParams(pp);
        pill.setBackground(UI.round(p.card, 999, p.soft, 1));
        pill.setElevation(UI.dp(8));
        pill.setPadding(UI.dp(6), UI.dp(6), UI.dp(6), UI.dp(6));
        for (int i = 0; i < 4; i++) {
            final int idx = i;
            boolean active = tab == i;
            LinearLayout cell = UI.col(this, 0, 0, 0, 0, 1);
            cell.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1));
            cell.setGravity(Gravity.CENTER);
            cell.setBackground(UI.round(active ? p.soft : Color.TRANSPARENT, 999, null, 0));
            cell.addView(UI.icon(this, icons[i], active ? p.primaryDeep : p.muted, 22));
            cell.addView(UI.txt(this, labels[i], 11, active ? p.primaryDeep : p.muted, active ? Typeface.BOLD : Typeface.NORMAL));
            cell.setOnClickListener(v -> { if (!overlayMustStay()) { tab = idx; overlay = null; render(); } });
            pill.addView(cell);
            if (i == 1) {
                // 中间留给写日记按钮的槽位，底部显示文字「写日记」
                LinearLayout slot = UI.col(this, 0, 0, 0, 0, 0);
                slot.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1.2f));
                slot.setGravity(Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
                slot.addView(UI.txt(this, "写日记", 11, p.primaryDeep, Typeface.BOLD));
                pill.addView(slot);
            }
        }
        bar.addView(pill);
        // 中央写日记按钮：上浮于导航条之上，白色笔形图标
        FrameLayout write = new FrameLayout(this);
        FrameLayout.LayoutParams wp = new FrameLayout.LayoutParams(UI.dp(60), UI.dp(60), Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        write.setLayoutParams(wp);
        write.setBackground(UI.round(p.primary, 999, Color.WHITE, 3));
        write.setElevation(UI.dp(10));
        write.setClickable(true);
        write.setContentDescription("写日记");
        write.setOnClickListener(v -> { overlay = "editor:new"; render(); });
        View pen = UI.icon(this, UI.I_EDIT, Color.WHITE, 26);
        write.addView(pen, new FrameLayout.LayoutParams(UI.dp(26), UI.dp(26), Gravity.CENTER));
        bar.addView(write);
        return bar;
    }
    boolean overlayMustStay() { return false; }

    void setTab(int i) { tab = i; overlay = null; render(); }
    void open(String o) { overlay = o; render(); }
    void close() { overlay = null; render(); }

    void render() {
        try {
            applyTheme();
            root.setBackgroundColor(p.bg);
            content.removeAllViews();
            View v;
            if (overlay != null) {
                if (overlay.startsWith("detail:")) v = Screens2.detail(this, overlay.substring(7));
                else if (overlay.startsWith("editor:")) v = Screens2.editor(this, overlay.substring(7));
                else if (overlay.equals("stats")) v = Screens2.stats(this);
                else if (overlay.equals("capsules")) v = Screens2.capsules(this);
                else if (overlay.equals("wishes")) v = Screens2.wishes(this);
                else if (overlay.equals("treehole")) v = Screens2.treehole(this);
                else if (overlay.startsWith("share:")) v = Screens2.share(this, overlay.substring(6));
                else v = Screens.timeline(this);
            } else {
                switch (tab) {
                    case 0: v = Screens.timeline(this); break;
                    case 1: v = Screens.calendar(this); break;
                    case 2: v = Screens.backpack(this); break;
                    default: v = Screens2.settings(this); break;
                }
            }
            content.addView(v);
            root.removeViewAt(1);
            root.addView(bottomNav());
        } catch (Throwable e) {
            showFatal(e);
        }
    }

    void sheet(View body) {
        LinearLayout wrap = UI.col(this, 18, 12, 18, 22, 0, body);
        AlertDialog d = new AlertDialog.Builder(this)
            .setView(new ScrollView(this) {{ addView(wrap); }})
            .create();
        d.getWindow().setGravity(Gravity.BOTTOM);
        d.getWindow().setBackgroundDrawable(UI.round(p.card, 26, null, 0));
        d.getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        d.show();
    }
    void confirm(String title, String msg, Runnable yes) {
        new AlertDialog.Builder(this).setTitle(title).setMessage(msg)
            .setNegativeButton("取消", null)
            .setPositiveButton("确定", (d, w) -> yes.run()).show();
    }
    void input(String title, String label, String initial, String hint, Callback<String> cb) {
        EditText et = new EditText(this);
        et.setText(initial); et.setHint(hint);
        et.setTextColor(p.ink); et.setHintTextColor(p.muted);
        et.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 15);
        et.setBackground(UI.round(p.soft, 12, null, 0));
        et.setPadding(UI.dp(12), UI.dp(10), UI.dp(12), UI.dp(10));
        LinearLayout box = UI.col(this, 18, 14, 18, 6, 0,
            UI.txt(this, label, 12.5f, p.muted, Typeface.NORMAL), et);
        new AlertDialog.Builder(this).setTitle(title).setView(box)
            .setNegativeButton("取消", null)
            .setPositiveButton("确定", (d, w) -> cb.call(et.getText().toString().trim())).show();
    }
    void picker(String title, String[] items, Callback<Integer> cb) {
        new AlertDialog.Builder(this).setTitle(title).setItems(items, (d, i) -> cb.call(i)).show();
    }
    void shareFile(File f, String text) {
        try {
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("image/png");
            i.putExtra(Intent.EXTRA_TEXT, text);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Uri uri = new Uri.Builder().scheme("content")
                .authority(getPackageName() + ".fileprovider")
                .appendEncodedPath(f.getAbsolutePath()).build();
            i.putExtra(Intent.EXTRA_STREAM, uri);
            startActivity(Intent.createChooser(i, "分享到"));
        } catch (Exception e) { toast("无法分享：" + e.getMessage()); }
    }
}
