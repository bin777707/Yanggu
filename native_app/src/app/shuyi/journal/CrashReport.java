package app.shuyi.journal;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.File;

/** 崩溃兜底页：不再静默闪退，直接展示可分享的错误堆栈。 */
public class CrashReport extends Activity {
    public static final String EXTRA = "trace";

    static String read(File f) {
        try {
            int len = (int) f.length();
            if (len <= 0) return "";
            byte[] raw = new byte[len];
            try (java.io.FileInputStream in = new java.io.FileInputStream(f)) {
                int off = 0;
                while (off < len) {
                    int n = in.read(raw, off, len - off);
                    if (n <= 0) break;
                    off += n;
                }
            }
            return new String(raw, java.nio.charset.StandardCharsets.UTF_8);
        } catch (Throwable ignored) { return ""; }
    }

    static String traceOf(Throwable e) {
        StringBuilder sb = new StringBuilder();
        sb.append("书忆 3.0.2 · 启动/运行异常\n");
        sb.append(e == null ? "未知错误" : e.toString()).append('\n');
        if (e != null) {
            java.io.StringWriter sw = new java.io.StringWriter();
            e.printStackTrace(new java.io.PrintWriter(sw));
            sb.append(sw.toString());
        }
        return sb.toString();
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        String trace = "";
        try { trace = getIntent().getStringExtra(EXTRA); } catch (Throwable ignored) {}
        if (trace == null || trace.isEmpty()) {
            try { trace = read(new File(getFilesDir(), "shuyi-crash.txt")); } catch (Throwable ignored) {}
        }
        if (trace == null || trace.isEmpty()) trace = "未知错误：请重新打开书忆";
        final String report = trace;
        try { UI.init(this); } catch (Throwable ignored) {}

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#FBF9F5"));
        UI.pad(root, 18, 28, 18, 24);

        TextView title = new TextView(this);
        title.setText("书忆遇到了一点问题 🍃");
        title.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 20);
        title.setTextColor(Color.parseColor("#2B3A29"));
        title.setTypeface(Typeface.DEFAULT_BOLD);
        root.addView(title);

        TextView desc = new TextView(this);
        desc.setText("请把下面的错误信息截图或分享给开发者，我会立刻修复。");
        desc.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 13);
        desc.setTextColor(Color.parseColor("#8A908A"));
        UI.pad(desc, 0, 8, 0, 14);
        root.addView(desc);

        TextView body = new TextView(this);
        body.setText(report);
        body.setTextIsSelectable(true);
        body.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 11);
        body.setTextColor(Color.parseColor("#333333"));
        body.setTypeface(Typeface.MONOSPACE);
        body.setBackgroundColor(Color.WHITE);
        UI.pad(body, 12, 12, 12, 12);
        try { body.setBackground(UI.round(Color.WHITE, 12, Color.parseColor("#E2E7E2"), 1)); } catch (Throwable ignored) {}
        ScrollView sv = new ScrollView(this);
        sv.addView(body);
        sv.setLayoutParams(new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        root.addView(sv);

        TextView share = new TextView(this);
        share.setText("分享错误日志");
        share.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 14);
        share.setTextColor(Color.WHITE);
        share.setTypeface(Typeface.DEFAULT_BOLD);
        share.setGravity(Gravity.CENTER);
        try { share.setBackground(UI.round(Color.parseColor("#7A9A72"), 14, null, 0)); } catch (Throwable ignored) {}
        UI.pad(share, 16, 11, 16, 11);
        UI.lp(share, 0, 14, 0, 0);
        share.setOnClickListener(v -> {
            try {
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("text/plain");
                i.putExtra(Intent.EXTRA_TEXT, report);
                startActivity(Intent.createChooser(i, "分享错误日志"));
            } catch (Throwable ignored) {}
        });
        root.addView(share);

        TextView retry = new TextView(this);
        retry.setText("重新打开书忆");
        retry.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 13);
        retry.setTextColor(Color.parseColor("#5D7A68"));
        retry.setGravity(Gravity.CENTER);
        UI.pad(retry, 16, 10, 16, 10);
        retry.setOnClickListener(v -> {
            try {
                startActivity(new Intent(this, Main.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP));
                finish();
            } catch (Throwable ignored) {}
        });
        root.addView(retry);
        setContentView(root);
    }
}
