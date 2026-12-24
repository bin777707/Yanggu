package com.yanggu.office;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.text.Editable;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Pure local, zero-network, zero-ad Material Design 2 launcher injected directly into
 * WPS Office v18.25.2 (cn.wps.moffice_eng) as classes17.dex.
 *
 * Uses ONLY standard Android framework classes (no AndroidX / no resource ID collisions).
 * Launches the untouched internal core engine (PreStartActivity2 + offline scan/PDF tools).
 */
public class CleanHomeActivity extends Activity {
    private static final String PREFS = "yanggu_clean_office";
    private static final String KEY_DARK = "dark_mode";
    private static final String KEY_RECENTS = "recents_paths";
    private static final int REQ_PICK_FILE = 401;
    private static final int REQ_STORAGE_PERM = 402;

    private static final int COLOR_BRAND = Color.parseColor("#E95144");
    private static final int COLOR_WRITER = Color.parseColor("#4285F4");
    private static final int COLOR_SHEET = Color.parseColor("#0F9D58");
    private static final int COLOR_SLIDES = Color.parseColor("#F47721");
    private static final int COLOR_PDF = Color.parseColor("#D93025");
    private static final int COLOR_SCAN = Color.parseColor("#0097A7");
    private static final int COLOR_TEXT = Color.parseColor("#5F6368");

    private static final Set<String> DOC_EXTS = new HashSet<>(Arrays.asList(
            "doc", "docx", "wps", "rtf", "odt", "txt", "md",
            "xls", "xlsx", "xlsm", "et", "csv", "ods",
            "ppt", "pptx", "dps", "odp",
            "pdf"
    ));

    private static final String[] FILTER_LABELS = {"全部", "文档", "表格", "演示", "PDF", "文本"};
    private static final String[][] OFFLINE_TOOLS = {
            {"新建文档", "cn.wps.moffice.main.NewDocAction", "#4285F4"},
            {"智能扫描 v3", "cn.wps.moffice.scan.common.home.NewScanActivity", "#0097A7"},
            {"PDF 主页", "cn.wps.moffice.main.pdfhome.StartPDFHomeActivity", "#D93025"},
            {"PDF 编辑", "cn.wps.pdf_edit_activity", "#D93025"},
            {"PDF 签名", "cn.wps.pdf_sign_activity", "#E95144"},
            {"PDF 填表", "cn.wps.pdf_fill_form_activity", "#F47721"},
            {"文档转 PDF", "cn.wps.doc2pdf_activity", "#D93025"},
            {"文档转长图", "cn.wps.doc2longpic_activity", "#F47721"},
            {"图片转 PDF", "cn.wps.img2pdf_activity", "#0097A7"},
            {"扫二维码", "cn.wps.moffice.main.ScanQrCodeAction", "#0F9D58"},
            {"全部文件", "cn.wps.moffice.main.AllDocAction", "#5F6368"}
    };

    private SharedPreferences prefs;
    private boolean darkMode = false;
    private int activeTab = 0; // 0=最近/文件, 1=离线工具
    private int activeFilter = 0; // 0=All,1=Writer,2=Sheet,3=Slides,4=PDF,5=Text
    private String searchQuery = "";

    private final List<File> allLocalFiles = new ArrayList<>();
    private LinearLayout rootLayout;
    private LinearLayout contentContainer;
    private LinearLayout chipBar;
    private View tabRecentBtn;
    private View tabToolsBtn;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        CrashLogger.install(this);
        CrashLogger.checkpoint("CleanHomeActivity.onCreate");
        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        darkMode = prefs.getBoolean(KEY_DARK, false);
        buildUi();
        requestLocalStorageIfNeeded();
        refreshLocalFiles();
        if (CrashLogger.hasPendingCrash(this)) {
            Intent report = new Intent(this, CrashReportActivity.class);
            report.putExtra("auto_crash", true);
            String full = CrashLogger.readFullReport(this);
            report.putExtra("report_text", full.length() > 60000 ? full.substring(0, 60000) : full);
            startActivity(report);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshLocalFiles();
    }

    private int dp(float val) {
        return (int) TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, val, getResources().getDisplayMetrics());
    }

    private int bgColor() {
        return darkMode ? Color.parseColor("#121212") : Color.parseColor("#F5F5F7");
    }

    private int cardColor() {
        return darkMode ? Color.parseColor("#1E1E1E") : Color.WHITE;
    }

    private int textPrimary() {
        return darkMode ? Color.parseColor("#F1F3F4") : Color.parseColor("#202124");
    }

    private int textSecondary() {
        return darkMode ? Color.parseColor("#9AA0A6") : Color.parseColor("#5F6368");
    }

    private int dividerColor() {
        return darkMode ? Color.parseColor("#2E2E2E") : Color.parseColor("#E0E0E0");
    }

    private GradientDrawable roundBg(int color, float radiusDp, int strokeColor, int strokePx) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radiusDp));
        if (strokePx > 0) d.setStroke(strokePx, strokeColor);
        return d;
    }

    private void buildUi() {
        rootLayout = new LinearLayout(this);
        rootLayout.setOrientation(LinearLayout.VERTICAL);
        rootLayout.setBackgroundColor(bgColor());
        setContentView(rootLayout);

        // MD2 Top AppBar
        LinearLayout appBar = new LinearLayout(this);
        appBar.setOrientation(LinearLayout.HORIZONTAL);
        appBar.setGravity(Gravity.CENTER_VERTICAL);
        appBar.setPadding(dp(16), dp(12), dp(8), dp(12));
        appBar.setBackgroundColor(darkMode ? Color.parseColor("#1E1E1E") : COLOR_BRAND);
        if (Build.VERSION.SDK_INT >= 21) {
            appBar.setElevation(dp(4));
            getWindow().setStatusBarColor(darkMode ? Color.parseColor("#121212") : Color.parseColor("#C93E32"));
        }

        TextView badge = new TextView(this);
        badge.setText("W");
        badge.setTextColor(COLOR_BRAND);
        badge.setTypeface(Typeface.DEFAULT_BOLD);
        badge.setTextSize(15);
        badge.setGravity(Gravity.CENTER);
        badge.setBackground(roundBg(Color.WHITE, 6, 0, 0));
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(dp(28), dp(28));
        bp.rightMargin = dp(10);
        appBar.addView(badge, bp);

        TextView title = new TextView(this);
        title.setText("Office · 纯净离线版");
        title.setTextColor(Color.WHITE);
        title.setTextSize(18);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        appBar.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        appBar.addView(makeBarAction("日志", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                Intent report = new Intent(CleanHomeActivity.this, CrashReportActivity.class);
                String full = CrashLogger.readFullReport(CleanHomeActivity.this);
                report.putExtra("report_text", full.length() > 60000 ? full.substring(0, 60000) : full);
                startActivity(report);
            }
        }));
        appBar.addView(makeBarAction("导入", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                pickLocalDocument();
            }
        }));
        appBar.addView(makeBarAction(darkMode ? "亮色" : "深色", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                darkMode = !darkMode;
                prefs.edit().putBoolean(KEY_DARK, darkMode).apply();
                buildUi();
                renderContent();
            }
        }));
        rootLayout.addView(appBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // Search Box
        LinearLayout searchWrap = new LinearLayout(this);
        searchWrap.setPadding(dp(14), dp(10), dp(14), dp(6));
        EditText search = new EditText(this);
        search.setHint("搜索本地文档名或扩展名...");
        search.setText(searchQuery);
        search.setTextColor(textPrimary());
        search.setHintTextColor(textSecondary());
        search.setTextSize(14);
        search.setSingleLine(true);
        search.setPadding(dp(14), dp(9), dp(14), dp(9));
        search.setBackground(roundBg(cardColor(), 8, dividerColor(), 1));
        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {
                searchQuery = s == null ? "" : s.toString().trim().toLowerCase(Locale.ROOT);
                renderContent();
            }
            @Override public void afterTextChanged(Editable s) {}
        });
        searchWrap.addView(search, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        rootLayout.addView(searchWrap);

        // Filter Chips
        HorizontalScrollView hsv = new HorizontalScrollView(this);
        hsv.setHorizontalScrollBarEnabled(false);
        chipBar = new LinearLayout(this);
        chipBar.setOrientation(LinearLayout.HORIZONTAL);
        chipBar.setPadding(dp(14), dp(2), dp(14), dp(6));
        hsv.addView(chipBar);
        rootLayout.addView(hsv, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        renderChips();

        // Scrollable Content
        ScrollView scroll = new ScrollView(this);
        contentContainer = new LinearLayout(this);
        contentContainer.setOrientation(LinearLayout.VERTICAL);
        contentContainer.setPadding(dp(14), dp(4), dp(14), dp(16));
        scroll.addView(contentContainer);
        rootLayout.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        // Bottom 2-tab MD2 navigation
        LinearLayout bottomBar = new LinearLayout(this);
        bottomBar.setOrientation(LinearLayout.HORIZONTAL);
        bottomBar.setBackgroundColor(cardColor());
        bottomBar.setPadding(0, dp(8), 0, dp(8));
        if (Build.VERSION.SDK_INT >= 21) bottomBar.setElevation(dp(8));

        tabRecentBtn = makeBottomTab("文件与最近", 0);
        tabToolsBtn = makeBottomTab("离线工具 (11)", 1);
        bottomBar.addView(tabRecentBtn, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        bottomBar.addView(tabToolsBtn, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        rootLayout.addView(bottomBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        renderContent();
    }

    private TextView makeBarAction(String label, View.OnClickListener click) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextColor(Color.WHITE);
        tv.setTextSize(13);
        tv.setPadding(dp(10), dp(6), dp(10), dp(6));
        tv.setOnClickListener(click);
        return tv;
    }

    private TextView makeBottomTab(String label, final int tabIdx) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setGravity(Gravity.CENTER);
        tv.setPadding(dp(8), dp(8), dp(8), dp(8));
        tv.setTextSize(14);
        tv.setTypeface(activeTab == tabIdx ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
        tv.setTextColor(activeTab == tabIdx ? COLOR_BRAND : textSecondary());
        tv.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                activeTab = tabIdx;
                chipBar.setVisibility(tabIdx == 0 ? View.VISIBLE : View.GONE);
                updateBottomTabStyles();
                renderContent();
            }
        });
        return tv;
    }

    private void updateBottomTabStyles() {
        ((TextView) tabRecentBtn).setTextColor(activeTab == 0 ? COLOR_BRAND : textSecondary());
        ((TextView) tabRecentBtn).setTypeface(activeTab == 0 ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
        ((TextView) tabToolsBtn).setTextColor(activeTab == 1 ? COLOR_BRAND : textSecondary());
        ((TextView) tabToolsBtn).setTypeface(activeTab == 1 ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
    }

    private void renderChips() {
        chipBar.removeAllViews();
        for (int i = 0; i < FILTER_LABELS.length; i++) {
            final int idx = i;
            TextView chip = new TextView(this);
            chip.setText(FILTER_LABELS[i]);
            chip.setTextSize(12.5f);
            boolean sel = activeFilter == i;
            chip.setTextColor(sel ? Color.WHITE : textPrimary());
            chip.setBackground(roundBg(sel ? COLOR_BRAND : cardColor(), 16, dividerColor(), sel ? 0 : 1));
            chip.setPadding(dp(14), dp(6), dp(14), dp(6));
            chip.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    activeFilter = idx;
                    renderChips();
                    renderContent();
                }
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.rightMargin = dp(8);
            chipBar.addView(chip, lp);
        }
    }

    private void renderContent() {
        contentContainer.removeAllViews();
        if (activeTab == 1) {
            renderToolsTab();
            return;
        }
        renderFilesTab();
    }

    private void renderFilesTab() {
        List<File> filtered = new ArrayList<>();
        for (File f : allLocalFiles) {
            String ext = extOf(f.getName());
            if (!matchesFilter(ext, activeFilter)) continue;
            if (!searchQuery.isEmpty() && !f.getName().toLowerCase(Locale.ROOT).contains(searchQuery)) {
                continue;
            }
            filtered.add(f);
        }

        // Offline badge card
        LinearLayout infoCard = new LinearLayout(this);
        infoCard.setOrientation(LinearLayout.HORIZONTAL);
        infoCard.setGravity(Gravity.CENTER_VERTICAL);
        infoCard.setPadding(dp(12), dp(10), dp(12), dp(10));
        infoCard.setBackground(roundBg(cardColor(), 8, dividerColor(), 1));
        TextView infoTxt = new TextView(this);
        infoTxt.setText("纯本地离线模式 · 已禁用联网/广告/推送权限 · " + filtered.size() + " 份文档");
        infoTxt.setTextColor(textSecondary());
        infoTxt.setTextSize(11.5f);
        infoCard.addView(infoTxt, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        LinearLayout.LayoutParams ip = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        ip.bottomMargin = dp(10);
        contentContainer.addView(infoCard, ip);

        if (filtered.isEmpty()) {
            LinearLayout empty = new LinearLayout(this);
            empty.setOrientation(LinearLayout.VERTICAL);
            empty.setGravity(Gravity.CENTER);
            empty.setPadding(dp(20), dp(40), dp(20), dp(24));

            TextView et = new TextView(this);
            et.setText("暂未发现本地文档");
            et.setTextColor(textPrimary());
            et.setTextSize(16);
            et.setTypeface(Typeface.DEFAULT_BOLD);
            empty.addView(et);

            TextView sub = new TextView(this);
            sub.setText("点击下方「导入本地文档」或授权全部文件访问权限，自动列出 Documents / Download 中的 Office 文档");
            sub.setTextColor(textSecondary());
            sub.setTextSize(13);
            sub.setGravity(Gravity.CENTER);
            sub.setPadding(0, dp(8), 0, dp(16));
            empty.addView(sub);

            Button importBtn = new Button(this);
            importBtn.setText("导入本地文档");
            importBtn.setTextColor(Color.WHITE);
            importBtn.setBackground(roundBg(COLOR_BRAND, 6, 0, 0));
            importBtn.setPadding(dp(20), dp(8), dp(20), dp(8));
            importBtn.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    pickLocalDocument();
                }
            });
            empty.addView(importBtn);

            if (Build.VERSION.SDK_INT >= 30 && !Environment.isExternalStorageManager()) {
                Button grantBtn = new Button(this);
                grantBtn.setText("授权浏览全部本地文件");
                grantBtn.setTextColor(COLOR_BRAND);
                grantBtn.setBackground(roundBg(cardColor(), 6, COLOR_BRAND, 2));
                LinearLayout.LayoutParams gp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                gp.topMargin = dp(10);
                grantBtn.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        openAllFilesPermission();
                    }
                });
                empty.addView(grantBtn, gp);
            }

            contentContainer.addView(empty);
            return;
        }

        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.getDefault());
        int limit = Math.min(filtered.size(), 120);
        for (int i = 0; i < limit; i++) {
            final File f = filtered.get(i);
            final String ext = extOf(f.getName());
            LinearLayout card = new LinearLayout(this);
            card.setOrientation(LinearLayout.HORIZONTAL);
            card.setGravity(Gravity.CENTER_VERTICAL);
            card.setPadding(dp(12), dp(10), dp(12), dp(10));
            card.setBackground(roundBg(cardColor(), 8, dividerColor(), 1));

            TextView icon = new TextView(this);
            icon.setText(badgeText(ext));
            icon.setTextColor(Color.WHITE);
            icon.setTextSize(12);
            icon.setTypeface(Typeface.DEFAULT_BOLD);
            icon.setGravity(Gravity.CENTER);
            icon.setBackground(roundBg(colorForExt(ext), 8, 0, 0));
            LinearLayout.LayoutParams iconP = new LinearLayout.LayoutParams(dp(40), dp(40));
            iconP.rightMargin = dp(12);
            card.addView(icon, iconP);

            LinearLayout meta = new LinearLayout(this);
            meta.setOrientation(LinearLayout.VERTICAL);
            TextView name = new TextView(this);
            name.setText(f.getName());
            name.setTextColor(textPrimary());
            name.setTextSize(14.5f);
            name.setTypeface(Typeface.DEFAULT_BOLD);
            name.setSingleLine(true);
            name.setEllipsize(TextUtils.TruncateAt.MIDDLE);
            meta.addView(name);

            TextView detail = new TextView(this);
            detail.setText(ext.toUpperCase(Locale.ROOT) + " · " + fmtSize(f.length()) + " · " + sdf.format(new Date(f.lastModified())));
            detail.setTextColor(textSecondary());
            detail.setTextSize(11.5f);
            detail.setPadding(0, dp(3), 0, 0);
            meta.addView(detail);

            card.addView(meta, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

            card.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    openInsideEngine(f);
                }
            });
            card.setOnLongClickListener(new View.OnLongClickListener() {
                @Override
                public boolean onLongClick(View v) {
                    showFileInfoDialog(f);
                    return true;
                }
            });

            LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            cp.bottomMargin = dp(8);
            contentContainer.addView(card, cp);
        }
    }

    private void renderToolsTab() {
        TextView hdr = new TextView(this);
        hdr.setText("直连内置 WPS v18.25.2 核心引擎（纯离线可用项）");
        hdr.setTextColor(textSecondary());
        hdr.setTextSize(12);
        hdr.setPadding(dp(2), dp(2), dp(2), dp(10));
        contentContainer.addView(hdr);

        for (final String[] tool : OFFLINE_TOOLS) {
            LinearLayout card = new LinearLayout(this);
            card.setOrientation(LinearLayout.HORIZONTAL);
            card.setGravity(Gravity.CENTER_VERTICAL);
            card.setPadding(dp(14), dp(12), dp(14), dp(12));
            card.setBackground(roundBg(cardColor(), 8, dividerColor(), 1));

            View dot = new View(this);
            dot.setBackground(roundBg(Color.parseColor(tool[2]), 5, 0, 0));
            LinearLayout.LayoutParams dpLp = new LinearLayout.LayoutParams(dp(10), dp(28));
            dpLp.rightMargin = dp(12);
            card.addView(dot, dpLp);

            LinearLayout info = new LinearLayout(this);
            info.setOrientation(LinearLayout.VERTICAL);
            TextView t = new TextView(this);
            t.setText(tool[0]);
            t.setTextColor(textPrimary());
            t.setTextSize(15);
            t.setTypeface(Typeface.DEFAULT_BOLD);
            info.addView(t);

            TextView sub = new TextView(this);
            sub.setText(tool[1]);
            sub.setTextColor(textSecondary());
            sub.setTextSize(11);
            info.addView(sub);
            card.addView(info, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

            TextView arrow = new TextView(this);
            arrow.setText("›");
            arrow.setTextSize(22);
            arrow.setTextColor(textSecondary());
            card.addView(arrow);

            card.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    launchInternalActivity(tool[1]);
                }
            });

            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.bottomMargin = dp(8);
            contentContainer.addView(card, lp);
        }
    }

    private void openInsideEngine(File file) {
        saveRecent(file.getAbsolutePath());
        String ext = extOf(file.getName());
        String mime = mimeForExt(ext);
        CrashLogger.checkpoint("openInsideEngine: " + file.getName() + " (" + mime + ")");
        try {
            // Allow local file:// handoff to same-package internal WPS engine on Android 7+
            if (Build.VERSION.SDK_INT >= 24) {
                android.os.StrictMode.setVmPolicy(new android.os.StrictMode.VmPolicy.Builder().build());
            }
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setComponent(new ComponentName(getPackageName(), "cn.wps.moffice.documentmanager.PreStartActivity2"));
            intent.setDataAndType(Uri.fromFile(file), mime);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            intent.putExtra("OpenMode", "pdf".equals(ext) ? "ReadOnly" : "Normal");
            intent.putExtra("SavePath", file.getAbsolutePath());
            intent.putExtra("ThirdPackage", getPackageName());
            intent.putExtra("ClearBuffer", true);
            intent.putExtra("ClearTrace", true);
            startActivity(intent);
        } catch (Throwable e) {
            CrashLogger.recordError("openInsideEngine", e);
            Toast.makeText(this, "打开失败（已记录至日志）: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private void launchInternalActivity(String clsName) {
        CrashLogger.checkpoint("launchInternalActivity: " + clsName);
        try {
            Intent intent = new Intent();
            intent.setComponent(new ComponentName(getPackageName(), clsName));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Throwable e) {
            CrashLogger.recordError("launchInternalActivity:" + clsName, e);
            Toast.makeText(this, "无法启动模块（已记录至日志）: " + clsName + "\n" + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private void showFileInfoDialog(final File file) {
        new AlertDialog.Builder(this)
                .setTitle(file.getName())
                .setMessage("大小: " + fmtSize(file.length()) + "\n路径: " + file.getAbsolutePath())
                .setPositiveButton("打开", new android.content.DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(android.content.DialogInterface d, int w) {
                        openInsideEngine(file);
                    }
                })
                .setNegativeButton("关闭", null)
                .show();
    }

    private void pickLocalDocument() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        try {
            startActivityForResult(intent, REQ_PICK_FILE);
        } catch (Exception e) {
            Toast.makeText(this, "无法打开文件选择器", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PICK_FILE && resultCode == RESULT_OK && data != null && data.getData() != null) {
            File copied = copyUriToLocal(data.getData());
            if (copied != null) {
                refreshLocalFiles();
                openInsideEngine(copied);
            }
        }
    }

    private File copyUriToLocal(Uri uri) {
        try {
            ContentResolver cr = getContentResolver();
            String name = "imported_doc";
            Cursor c = cr.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (c != null) {
                if (c.moveToFirst() && c.getColumnIndex(OpenableColumns.DISPLAY_NAME) >= 0) {
                    name = c.getString(c.getColumnIndex(OpenableColumns.DISPLAY_NAME));
                }
                c.close();
            }
            File dir = new File(getFilesDir(), "workspace");
            if (!dir.exists()) dir.mkdirs();
            File dst = new File(dir, name);
            InputStream in = cr.openInputStream(uri);
            if (in == null) return null;
            FileOutputStream out = new FileOutputStream(dst);
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            in.close();
            out.close();
            return dst;
        } catch (Exception e) {
            Toast.makeText(this, "导入失败: " + e.getMessage(), Toast.LENGTH_LONG).show();
            return null;
        }
    }

    private void requestLocalStorageIfNeeded() {
        if (Build.VERSION.SDK_INT >= 23 && Build.VERSION.SDK_INT < 30) {
            if (checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{
                        Manifest.permission.READ_EXTERNAL_STORAGE,
                        Manifest.permission.WRITE_EXTERNAL_STORAGE
                }, REQ_STORAGE_PERM);
            }
        }
    }

    private void openAllFilesPermission() {
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
                i.setData(Uri.parse("package:" + getPackageName()));
                startActivity(i);
            } catch (Exception e) {
                startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
            }
        }
    }

    private void refreshLocalFiles() {
        allLocalFiles.clear();
        Set<String> seen = new HashSet<>();

        // 1. Saved recents
        String recents = prefs.getString(KEY_RECENTS, "");
        for (String p : recents.split("\n")) {
            if (p.isEmpty()) continue;
            File f = new File(p);
            if (f.exists() && f.isFile() && seen.add(f.getAbsolutePath())) {
                allLocalFiles.add(f);
            }
        }

        // 2. Local app workspace
        File ws = new File(getFilesDir(), "workspace");
        scanDir(ws, 2, seen);

        // 3. Common user folders
        File dl = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        File docs = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS);
        scanDir(dl, 2, seen);
        scanDir(docs, 2, seen);

        Collections.sort(allLocalFiles, new Comparator<File>() {
            @Override
            public int compare(File a, File b) {
                return Long.compare(b.lastModified(), a.lastModified());
            }
        });
        if (contentContainer != null && activeTab == 0) renderContent();
    }

    private void scanDir(File dir, int depth, Set<String> seen) {
        if (dir == null || depth < 0 || !dir.exists() || !dir.isDirectory()) return;
        File[] list = dir.listFiles();
        if (list == null) return;
        for (File f : list) {
            if (allLocalFiles.size() > 300) return;
            if (f.isDirectory() && !f.getName().startsWith(".")) {
                scanDir(f, depth - 1, seen);
            } else if (f.isFile()) {
                String ext = extOf(f.getName());
                if (DOC_EXTS.contains(ext) && seen.add(f.getAbsolutePath())) {
                    allLocalFiles.add(f);
                }
            }
        }
    }

    private void saveRecent(String path) {
        List<String> list = new ArrayList<>();
        list.add(path);
        String old = prefs.getString(KEY_RECENTS, "");
        for (String p : old.split("\n")) {
            if (!p.isEmpty() && !p.equals(path) && list.size() < 40) list.add(p);
        }
        StringBuilder sb = new StringBuilder();
        for (String s : list) {
            if (sb.length() > 0) sb.append('\n');
            sb.append(s);
        }
        prefs.edit().putString(KEY_RECENTS, sb.toString()).apply();
    }

    private static String extOf(String name) {
        int i = name.lastIndexOf('.');
        return (i >= 0 && i < name.length() - 1) ? name.substring(i + 1).toLowerCase(Locale.ROOT) : "";
    }

    private static boolean matchesFilter(String ext, int f) {
        if (f == 0) return true;
        if (f == 1) return Arrays.asList("doc", "docx", "wps", "rtf", "odt").contains(ext);
        if (f == 2) return Arrays.asList("xls", "xlsx", "xlsm", "et", "csv", "ods").contains(ext);
        if (f == 3) return Arrays.asList("ppt", "pptx", "dps", "odp").contains(ext);
        if (f == 4) return "pdf".equals(ext);
        if (f == 5) return Arrays.asList("txt", "md").contains(ext);
        return true;
    }

    private static String badgeText(String ext) {
        if (Arrays.asList("doc", "docx", "wps", "rtf", "odt").contains(ext)) return "W";
        if (Arrays.asList("xls", "xlsx", "xlsm", "et", "csv", "ods").contains(ext)) return "X";
        if (Arrays.asList("ppt", "pptx", "dps", "odp").contains(ext)) return "P";
        if ("pdf".equals(ext)) return "PDF";
        return "T";
    }

    private static int colorForExt(String ext) {
        if (Arrays.asList("doc", "docx", "wps", "rtf", "odt").contains(ext)) return COLOR_WRITER;
        if (Arrays.asList("xls", "xlsx", "xlsm", "et", "csv", "ods").contains(ext)) return COLOR_SHEET;
        if (Arrays.asList("ppt", "pptx", "dps", "odp").contains(ext)) return COLOR_SLIDES;
        if ("pdf".equals(ext)) return COLOR_PDF;
        return COLOR_TEXT;
    }

    private static String mimeForExt(String ext) {
        if ("xlsx".equals(ext)) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        if ("xls".equals(ext) || "et".equals(ext)) return "application/vnd.ms-excel";
        if ("xlsm".equals(ext)) return "application/vnd.ms-excel.sheet.macroEnabled.12";
        if ("csv".equals(ext)) return "text/csv";
        if ("docx".equals(ext)) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        if ("doc".equals(ext)) return "application/msword";
        if ("pptx".equals(ext)) return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
        if ("ppt".equals(ext) || "dps".equals(ext)) return "application/vnd.ms-powerpoint";
        if ("pdf".equals(ext)) return "application/pdf";
        if ("md".equals(ext)) return "text/markdown";
        return "text/plain";
    }

    private static String fmtSize(long bytes) {
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return String.format(Locale.ROOT, "%.1f KB", bytes / 1024.0);
        return String.format(Locale.ROOT, "%.2f MB", bytes / (1024.0 * 1024.0));
    }
}
