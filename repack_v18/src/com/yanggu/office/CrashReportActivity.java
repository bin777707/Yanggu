package com.yanggu.office;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;

/**
 * Built-in diagnostic & crash report viewer.
 * One-tap Copy Log to clipboard, Export .txt, Clear Log, or Share.
 */
public class CrashReportActivity extends Activity {
    private static final int COLOR_BRAND = Color.parseColor("#E95144");
    private static final int COLOR_BG = Color.parseColor("#121212");
    private static final int COLOR_CARD = Color.parseColor("#1E1E1E");

    private TextView reportView;
    private String currentReport = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        CrashLogger.install(this);
        boolean autoFromCrash = getIntent().getBooleanExtra("auto_crash", false);
        if (autoFromCrash) {
            CrashLogger.clearPendingFlag(this);
        }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(COLOR_BG);
        setContentView(root);

        if (Build.VERSION.SDK_INT >= 21) {
            getWindow().setStatusBarColor(Color.parseColor("#0A0A0A"));
        }

        // Top AppBar
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(16), dp(12), dp(12), dp(12));
        bar.setBackgroundColor(COLOR_BRAND);

        TextView title = new TextView(this);
        title.setText(autoFromCrash ? "检测到启动/运行崩溃" : "崩溃检查与诊断日志");
        title.setTextColor(Color.WHITE);
        title.setTextSize(17);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        bar.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        TextView backBtn = new TextView(this);
        backBtn.setText("关闭");
        backBtn.setTextColor(Color.WHITE);
        backBtn.setTextSize(14);
        backBtn.setPadding(dp(10), dp(6), dp(10), dp(6));
        backBtn.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { finish(); }
        });
        bar.addView(backBtn);
        root.addView(bar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // Hint banner
        TextView hint = new TextView(this);
        hint.setText(autoFromCrash
                ? "上次运行捕获到未处理异常。请点击「一键复制 Log」发给我定位修复。"
                : "包含设备信息、最近启动检查点、错误堆栈与崩溃记录，纯本地保存。");
        hint.setTextColor(Color.parseColor("#CFD8DC"));
        hint.setTextSize(12.5f);
        hint.setPadding(dp(14), dp(10), dp(14), dp(8));
        root.addView(hint);

        // Action row
        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setPadding(dp(14), dp(2), dp(14), dp(10));

        actions.addView(makeBtn("一键复制 Log", COLOR_BRAND, Color.WHITE, new View.OnClickListener() {
            @Override public void onClick(View v) { copyLog(); }
        }), weightedLp(8));
        actions.addView(makeBtn("分享", Color.parseColor("#2F3338"), Color.WHITE, new View.OnClickListener() {
            @Override public void onClick(View v) { shareLog(); }
        }), weightedLp(8));
        actions.addView(makeBtn("导出 .txt", Color.parseColor("#2F3338"), Color.WHITE, new View.OnClickListener() {
            @Override public void onClick(View v) { exportLog(); }
        }), weightedLp(8));
        actions.addView(makeBtn("清空", Color.parseColor("#2F3338"), Color.parseColor("#FFAB91"), new View.OnClickListener() {
            @Override public void onClick(View v) {
                CrashLogger.clearAllLogs(CrashReportActivity.this);
                refresh();
                Toast.makeText(CrashReportActivity.this, "日志已清空", Toast.LENGTH_SHORT).show();
            }
        }), weightedLp(0));
        root.addView(actions);

        // Scrollable monospace report
        ScrollView vScroll = new ScrollView(this);
        vScroll.setPadding(dp(12), 0, dp(12), dp(12));
        HorizontalScrollView hScroll = new HorizontalScrollView(this);
        reportView = new TextView(this);
        reportView.setTypeface(Typeface.MONOSPACE);
        reportView.setTextSize(11.5f);
        reportView.setTextColor(Color.parseColor("#E8EAED"));
        reportView.setTextIsSelectable(true);
        reportView.setPadding(dp(12), dp(12), dp(12), dp(12));
        reportView.setBackground(roundBg(COLOR_CARD, 8));
        hScroll.addView(reportView);
        vScroll.addView(hScroll);
        root.addView(vScroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        refresh();
    }

    private void refresh() {
        String passed = getIntent().getStringExtra("report_text");
        if (passed != null && !passed.isEmpty()) {
            currentReport = passed;
        } else {
            currentReport = CrashLogger.readFullReport(this);
        }
        reportView.setText(currentReport);
    }

    private void copyLog() {
        try {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            cm.setPrimaryClip(ClipData.newPlainText("Office Crash Log", currentReport));
            Toast.makeText(this, "已复制完整 Log 到剪贴板（" + currentReport.length() + " 字符）", Toast.LENGTH_SHORT).show();
        } catch (Throwable t) {
            Toast.makeText(this, "复制失败: " + t.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private void shareLog() {
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(Intent.EXTRA_SUBJECT, "Office 崩溃诊断日志");
            send.putExtra(Intent.EXTRA_TEXT, currentReport);
            startActivity(Intent.createChooser(send, "分享诊断日志"));
        } catch (Throwable t) {
            Toast.makeText(this, "无法分享: " + t.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    private void exportLog() {
        try {
            File f = CrashLogger.exportReportToFile(this);
            Toast.makeText(this, "已保存至:\n" + f.getAbsolutePath(), Toast.LENGTH_LONG).show();
        } catch (Throwable t) {
            Toast.makeText(this, "导出失败: " + t.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private Button makeBtn(String label, int bg, int fg, View.OnClickListener click) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextSize(12);
        b.setTextColor(fg);
        b.setAllCaps(false);
        b.setBackground(roundBg(bg, 6));
        b.setPadding(dp(8), dp(6), dp(8), dp(6));
        b.setOnClickListener(click);
        return b;
    }

    private LinearLayout.LayoutParams weightedLp(int rightMarginDp) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(40), 1f);
        lp.rightMargin = dp(rightMarginDp);
        return lp;
    }

    private GradientDrawable roundBg(int color, float radiusDp) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radiusDp));
        return d;
    }

    private int dp(float v) {
        return (int) TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }
}
