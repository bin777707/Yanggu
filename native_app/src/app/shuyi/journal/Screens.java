package app.shuyi.journal;

import static app.shuyi.journal.Screens2.searchSheet;
import static app.shuyi.journal.Screens2.paletteSheet;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.view.ViewGroup;
import android.net.Uri;
import android.text.InputType;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

final class Screens {
    static final int NORMAL = Typeface.NORMAL, BOLD = Typeface.BOLD;
    static int fg(Main a) { return a.p.ink; }
    static int soft(Main a) { return a.p.soft; }
    static int deep(Main a) { return a.p.primaryDeep; }

    static View scroll(Main a, View... kids) {
        ScrollView sv = new ScrollView(a);
        sv.setFillViewport(false);
        LinearLayout box = UI.col(a, 16, 4, 16, 26, 0, kids);
        sv.addView(box);
        return sv;
    }
    static View screen(Main a, String title, boolean back, List<View> actions, View... kids) {
        LinearLayout root = UI.col(a, 0, 0, 0, 0, 0, a.topBar(title, back, actions), scroll(a, kids));
        root.setBackgroundColor(a.p.bg);
        return root;
    }
    static TextView h1(Main a, String s) { return UI.txt(a, s, 18, fg(a), BOLD); }
    static TextView sub(Main a, String s) { return UI.txt(a, s, 12.5f, a.p.muted, NORMAL); }

    static View section(Main a, String title, int icon) {
        LinearLayout l = UI.row(a, 4, 16, 4, 8, 7);
        if (icon != 0) l.addView(UI.icon(a, icon, deep(a), 18));
        l.addView(h1(a, title));
        return l;
    }
    static View pillChip(Main a, String label, int bg, int color, float sp) {
        return UI.pill(a, label, bg, color, sp, 10, 4);
    }
    static View moodChip(Main a, String id, boolean withLabel) {
        String[] m = Theme.mood(id);
        int c = Color.parseColor(m[3]);
        return pillChip(a, withLabel ? m[2] + " " + m[1] : m[2], Theme.mix(c, Color.WHITE, .87f), c, withLabel ? 12 : 16);
    }
    static View weatherChip(Main a, String id, boolean withLabel) {
        String[] w = Theme.weather(id);
        return pillChip(a, withLabel ? w[2] + " " + w[1] : w[2], a.p.soft, a.p.dark ? a.p.ink : Color.parseColor("#6E7870"), 12);
    }
    static View statChip(Main a, String icon, String text) {
        TextView t = UI.txt(a, icon + "  " + text, 12, fg(a), NORMAL);
        t.setBackground(UI.round(soft(a), 11, null, 0));
        UI.pad(t, 10, 7, 10, 7);
        return t;
    }
    static View btn(Main a, String label, boolean ghost, boolean danger, View.OnClickListener click) {
        TextView t = UI.txt(a, label, 14, danger ? Theme.DANGER : ghost ? deep(a) : Color.WHITE, BOLD);
        t.setBackground(UI.round(danger ? Color.parseColor("#FBECEC") : ghost ? soft(a) : a.p.primary, 14, null, 0));
        UI.pad(t, 18, 11, 18, 11);
        t.setGravity(Gravity.CENTER);
        t.setOnClickListener(click);
        return t;
    }
    static View choice(Main a, String label, boolean active, View.OnClickListener click) {
        TextView t = UI.txt(a, label, 13, active ? deep(a) : fg(a), active ? BOLD : NORMAL);
        t.setBackground(UI.round(active ? soft(a) : a.p.card, 999, active ? a.p.primary : soft(a), 1.2f));
        UI.pad(t, 13, 7, 13, 7);
        t.setOnClickListener(click);
        return t;
    }
    static View wrapRow(Main a, List<View> chips, float gap) {
        LinearLayout rows = UI.col(a, 0, 0, 0, 0, 0);
        LinearLayout cur = UI.row(a, 0, 0, 0, 0, gap);
        int limit = a.getResources().getDisplayMetrics().widthPixels - UI.dp(72);
        int used = 0;
        for (View c : chips) {
            c.measure(View.MeasureSpec.UNSPECIFIED, View.MeasureSpec.UNSPECIFIED);
            int w = c.getMeasuredWidth();
            if (used > 0 && used + w + UI.dp(gap) > limit) {
                rows.addView(cur);
                cur = UI.row(a, 0, 0, 0, 0, gap);
                used = 0;
            }
            cur.addView(c);
            used += w + UI.dp(gap);
        }
        if (cur.getChildCount() > 0) rows.addView(cur);
        return rows;
    }
    static LinearLayout listRow(Main a, String title, String value, boolean next, View.OnClickListener click) {
        LinearLayout l = UI.row(a, 2, 12, 2, 12, 8);
        l.addView(UI.txt(a, title, 14.5f, fg(a), NORMAL));
        l.addView(UI.spacer(1));
        if (value != null && !value.isEmpty()) l.addView(sub(a, value));
        if (next) l.addView(UI.icon(a, UI.I_CHEVRON, a.p.muted, 18));
        if (click != null) l.setOnClickListener(click);
        return l;
    }
    static View photos(Main a, List<String> imgs, int max, int heightDp) {
        if (imgs == null || imgs.isEmpty()) return new View(a);
        int n = Math.min(max, imgs.size());
        LinearLayout box = UI.col(a, 0, 10, 0, 0, 6);
        if (n == 1) {
            box.addView(UI.img(a, imgs.get(0), 0, heightDp, 12, soft(a)));
        } else {
            LinearLayout r = UI.row(a, 0, 0, 0, 0, 6);
            for (int i = 0; i < n; i++) {
                ImageViewCell cell = new ImageViewCell(a, imgs.get(i), heightDp, soft(a));
                cell.setLayoutParams(new LinearLayout.LayoutParams(0, UI.dp(heightDp), 1));
                r.addView(cell);
            }
            box.addView(r);
        }
        return box;
    }
    static class ImageViewCell extends View {
        final Bitmap b; final int radius, placeholder;
        ImageViewCell(Context c, String src, int hDp, int ph) {
            super(c); b = UI.bitmap(c, src); radius = UI.dp(12); placeholder = ph;
            setLayoutParams(new LinearLayout.LayoutParams(0, UI.dp(hDp), 1));
            setOutlineProvider(new android.view.ViewOutlineProvider() {
                @Override public void getOutline(View v, android.graphics.Outline o) {
                    try { o.setRoundRect(0, 0, v.getWidth(), v.getHeight(), radius); }
                    catch (Throwable ignored) { o.setEmpty(); }
                }
            });
            setClipToOutline(true);
        }
        @Override protected void onDraw(Canvas cv) {
            if (b != null) {
                float scale = Math.max(getWidth() / (float) b.getWidth(), getHeight() / (float) b.getHeight());
                int dw = Math.round(b.getWidth() * scale), dh = Math.round(b.getHeight() * scale);
                cv.drawBitmap(b, null, new android.graphics.RectF((getWidth() - dw) / 2, (getHeight() - dh) / 2,
                    (getWidth() + dw) / 2, (getHeight() + dh) / 2), null);
            } else {
                Paint pt = new Paint(); pt.setColor(placeholder); cv.drawRect(0, 0, getWidth(), getHeight(), pt);
            }
        }
    }
    static void ellipsis(TextView t, int lines) {
        t.setMaxLines(lines);
        t.setEllipsize(TextUtils.TruncateAt.END);
    }
    static Typeface bodyFont(Main a) {
        String f = Theme.fontFile(a.store.data.settings.font);
        return f.isEmpty() ? ("song".equals(a.store.data.settings.font) ? Typeface.SERIF : Typeface.DEFAULT)
            : Theme.font(a, a.store.data.settings.font);
    }

    /* ================= 时光足迹 / 日记卡片 ================= */
    static int timelineMode = 0;
    static String moodFilter = null;

    static View timeline(Main a) {
        List<View> acts = new ArrayList<>();
        acts.add(a.iconBtn(UI.I_SEARCH, fg(a), v -> searchSheet(a)));
        acts.add(a.iconBtn(UI.I_PALETTE, fg(a), v -> paletteSheet(a)));
        List<DiaryItems> diaries = new ArrayList<>();
        for (Data.Diary d : a.store.diaries()) {
            if (moodFilter != null && !moodFilter.equals(d.mood)) continue;
            diaries.add(new DiaryItems(d));
        }
        LinearLayout seg = UI.row(a, 4, 2, 4, 2, 4);
        seg.setBackground(UI.round(soft(a), 16, null, 0));
        for (int i = 0; i < 2; i++) {
            final int m = i;
            TextView b = UI.txt(a, i == 0 ? "时光足迹" : "日记卡片", 14,
                timelineMode == m ? deep(a) : a.p.muted, timelineMode == m ? BOLD : NORMAL);
            b.setGravity(Gravity.CENTER);
            b.setBackground(UI.round(timelineMode == m ? a.p.card : Color.TRANSPARENT, 12, null, 0));
            UI.pad(b, 0, 9, 0, 9);
            LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(0, UI.dp(36), 1);
            b.setLayoutParams(bp);
            b.setOnClickListener(v -> { timelineMode = m; a.render(); });
            seg.addView(b);
        }
        List<View> kids = new ArrayList<>();
        kids.add(seg);
        if (moodFilter != null) {
            LinearLayout f = UI.row(a, 0, 8, 0, 0, 8);
            String[] m = Theme.mood(moodFilter);
            f.addView(choice(a, m[2] + " " + m[1], true, v -> { moodFilter = null; a.render(); }));
            f.addView(UI.spacer(1));
            f.addView(btn(a, "清除筛选", true, false, v -> { moodFilter = null; a.render(); }));
            kids.add(f);
        }
        if (diaries.isEmpty()) {
            kids.add(empty(a, "🌱", "还没有日记", "写下第一篇，慢慢收藏生活里的小温柔",
                v -> a.open("editor:new")));
        } else if (timelineMode == 0) {
            Map<String, List<Data.Diary>> groups = new LinkedHashMap<>();
            for (DiaryItems di : diaries) groups.computeIfAbsent(di.d.date, k -> new ArrayList<>()).add(di.d);
            for (Map.Entry<String, List<Data.Diary>> e : groups.entrySet()) kids.add(timelineGroup(a, e.getKey(), e.getValue()));
        } else {
            for (int i = 0; i < diaries.size(); i += 2) {
                LinearLayout r = UI.row(a, 0, 0, 0, 10, 10);
                r.addView(cardTile(a, diaries.get(i).d));
                if (i + 1 < diaries.size()) r.addView(cardTile(a, diaries.get(i + 1).d));
                else r.addView(UI.spacer(1));
                kids.add(r);
            }
        }
        return screen(a, "书忆", false, acts, kids.toArray(new View[0]));
    }
    static class DiaryItems { Data.Diary d; DiaryItems(Data.Diary d) { this.d = d; } }

    static View timelineGroup(Main a, String day, List<Data.Diary> list) {
        Calendar c = Theme.parseDay(day);
        LinearLayout row = UI.row(a, 0, 6, 0, 0, 0);
        LinearLayout dateCol = UI.col(a, 0, 0, 0, 0, 3);
        dateCol.setLayoutParams(new LinearLayout.LayoutParams(UI.dp(60), ViewGroup.LayoutParams.WRAP_CONTENT));
        dateCol.addView(UI.txt(a, "" + c.get(Calendar.DAY_OF_MONTH), 30, deep(a), BOLD));
        dateCol.addView(UI.txt(a, (c.get(Calendar.MONTH) + 1) + "月", 12.5f, deep(a), NORMAL));
        if (!list.isEmpty() && list.get(0).time != null) dateCol.addView(UI.txt(a, list.get(0).time, 10.5f, a.p.muted, NORMAL));
        row.addView(dateCol);
        View rail = new View(a) {
            @Override protected void onDraw(Canvas cv) {
                Paint pt = new Paint(); pt.setColor(a.p.soft); pt.setStrokeWidth(UI.dp(1.5f));
                cv.drawLine(getWidth() / 2f, UI.dp(10), getWidth() / 2f, getHeight(), pt);
                pt.setColor(a.p.dot);
                cv.drawCircle(getWidth() / 2f, UI.dp(12), UI.dp(6), pt);
            }
        };
        rail.setLayoutParams(new LinearLayout.LayoutParams(UI.dp(24), ViewGroup.LayoutParams.MATCH_PARENT));
        row.addView(rail);
        LinearLayout cards = UI.col(a, 0, 0, 0, 0, 10);
        cards.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        for (Data.Diary d : list) cards.addView(diaryCard(a, d));
        row.addView(cards);
        return row;
    }

    static View diaryCard(Main a, Data.Diary d) {
        LinearLayout card = UI.col(a, 14, 13, 14, 12, 0);
        card.setBackground(UI.round(a.p.card, 20, null, 0));
        card.setElevation(UI.dp(3));
        LinearLayout top = UI.row(a, 0, 0, 0, 0, 6);
        top.addView(moodChip(a, d.mood, false));
        top.addView(weatherChip(a, d.weather, false));
        top.addView(UI.spacer(1));
        if (d.favorite) top.addView(UI.txt(a, "★", 14, Color.parseColor("#F1A80B"), NORMAL));
        if (d.category != null && !d.category.isEmpty() && !"日常".equals(d.category))
            top.addView(pillChip(a, d.category, soft(a), deep(a), 10.5f));
        card.addView(top);
        TextView body = UI.txt(a, d.content, 14.5f, fg(a), NORMAL, bodyFont(a));
        ellipsis(body, 3);
        UI.lp(body, 0, 9, 0, 0);
        card.addView(body);
        card.addView(photos(a, d.images, 4, 104));
        if (!d.tags.isEmpty()) {
            LinearLayout tags = UI.row(a, 0, 8, 0, 0, 6);
            for (int i = 0; i < Math.min(4, d.tags.size()); i++)
                tags.addView(pillChip(a, "#" + d.tags.get(i), soft(a), deep(a), 10.5f));
            card.addView(tags);
        }
        LinearLayout foot = UI.row(a, 0, 2, 0, 0, 0);
        foot.addView(UI.spacer(1));
        View more = UI.icon(a, UI.I_MORE, a.p.muted, 19);
        more.setOnClickListener(v -> diaryMenu(a, d));
        foot.addView(more);
        card.addView(foot);
        card.setOnClickListener(v -> a.open("detail:" + d.id));
        return card;
    }
    static void diaryMenu(Main a, Data.Diary d) {
        LinearLayout box = UI.col(a, 0, 0, 0, 0, 2,
            listRow(a, "✏️  编辑日记", "", true, v -> a.open("editor:" + d.id)),
            listRow(a, d.favorite ? "★ 取消收藏" : "☆ 收藏日记", "", false, v -> {
                d.favorite = !d.favorite; a.store.saveDiary(d); a.render();
            }),
            listRow(a, "🖼  生成分享卡片", "", true, v -> a.open("share:" + d.id)),
            listRow(a, "🗑  删除日记", "", false, v -> a.confirm("删除日记", "删除后无法恢复，确定吗？", () -> {
                a.store.deleteDiary(d.id); a.render(); a.toast("已删除");
            })));
        a.sheet(box);
    }
    static View cardTile(Main a, Data.Diary d) {
        LinearLayout card = UI.col(a, 12, 12, 12, 12, 0);
        card.setBackground(UI.round(a.p.card, 20, null, 0));
        card.setElevation(UI.dp(3));
        Calendar c = Theme.parseDay(d.date);
        LinearLayout top = UI.row(a, 0, 0, 0, 0, 4);
        top.addView(UI.txt(a, (c.get(Calendar.MONTH) + 1) + "月" + c.get(Calendar.DAY_OF_MONTH) + "日",
            12.5f, deep(a), BOLD));
        top.addView(UI.spacer(1));
        top.addView(moodChip(a, d.mood, false));
        card.addView(top);
        TextView body = UI.txt(a, d.content, 13, fg(a), NORMAL, bodyFont(a));
        ellipsis(body, 4); UI.lp(body, 0, 7, 0, 0);
        card.addView(body);
        if (!d.images.isEmpty()) {
            View im = new ImageViewCell(a, d.images.get(0), 54, soft(a));
            im.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, UI.dp(54)));
            UI.lp(im, 0, 7, 0, 0);
            card.addView(im);
        }
        card.setOnClickListener(v -> a.open("detail:" + d.id));
        card.setLayoutParams(new LinearLayout.LayoutParams(0, UI.dp(190), 1));
        return card;
    }
    static View empty(Main a, String emoji, String title, String desc, View.OnClickListener action) {
        LinearLayout l = UI.col(a, 30, 56, 30, 30, 0);
        l.setGravity(Gravity.CENTER_HORIZONTAL);
        l.addView(UI.txt(a, emoji, 40, fg(a), NORMAL));
        l.addView(UI.margin(UI.txt(a, title, 23, deep(a), BOLD), 0, 10, 0, 0));
        TextView s = UI.txt(a, desc, 13, a.p.muted, NORMAL);
        s.setGravity(Gravity.CENTER); UI.lp(s, 0, 6, 0, 0);
        l.addView(s);
        if (action != null) l.addView(UI.margin(btn(a, "开始记录", false, false, action), 0, 16, 0, 0));
        return l;
    }

    /* ================= 日历视图 ================= */
    static int calYear = Calendar.getInstance().get(Calendar.YEAR);
    static int calMonth = Calendar.getInstance().get(Calendar.MONTH);
    static String calSelected = Theme.dayKey(Calendar.getInstance());

    static View calendar(Main a) {
        List<View> acts = new ArrayList<>();
        acts.add(a.iconBtn(UI.I_PALETTE, fg(a), v -> paletteSheet(a)));
        Map<String, List<Data.Diary>> byDay = new HashMap<>();
        for (Data.Diary d : a.store.data.diaries) byDay.computeIfAbsent(d.date, k -> new ArrayList<>()).add(d);
        Calendar first = Calendar.getInstance();
        first.set(calYear, calMonth, 1, 0, 0, 0);
        int days = first.getActualMaximum(Calendar.DAY_OF_MONTH);
        int lead = first.get(Calendar.DAY_OF_WEEK) - 1;
        LinearLayout card = UI.col(a, 16, 18, 16, 16, 0);
        card.setBackground(UI.round(a.p.card, 22, null, 0));
        card.setElevation(UI.dp(4));
        LinearLayout head = UI.row(a, 0, 0, 0, 0, 4);
        View prev = UI.icon(a, UI.I_CHEVRON, deep(a), 26);
        prev.setRotation(180);
        prev.setOnClickListener(v -> { calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } a.render(); });
        head.addView(prev);
        head.addView(UI.spacer(1));
        head.addView(UI.txt(a, calYear + "年" + (calMonth + 1) + "月", 19, fg(a), BOLD));
        TextView monthBtn = UI.txt(a, "Month", 12.5f, deep(a), BOLD);
        monthBtn.setBackground(UI.round(Color.TRANSPARENT, 999, a.p.primary, 1));
        UI.pad(monthBtn, 12, 4, 12, 4);
        UI.lp(monthBtn, 12, 0, 0, 0);
        head.addView(monthBtn);
        head.addView(UI.spacer(1));
        View next = UI.icon(a, UI.I_CHEVRON, a.p.muted, 26);
        next.setOnClickListener(v -> { calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } a.render(); });
        head.addView(next);
        card.addView(head);
        card.addView(UI.margin(UI.divider(a, soft(a)), 0, 14, 0, 8));
        LinearLayout wk = UI.row(a, 0, 6, 0, 0, 0);
        for (String s : new String[]{"周日", "周一", "周二", "周三", "周四", "周五", "周六"}) {
            TextView t = UI.txt(a, s, 12.5f, a.p.muted, NORMAL);
            t.setGravity(Gravity.CENTER);
            t.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            wk.addView(t);
        }
        card.addView(wk);
        for (int r = 0; r < (lead + days + 6) / 7; r++) {
            LinearLayout line = UI.row(a, 0, 4, 0, 0, 0);
            for (int col = 0; col < 7; col++) {
                int dayNum = r * 7 + col - lead + 1;
                boolean valid = dayNum >= 1 && dayNum <= days;
                View cell = valid ? dayCell(a, calYear, calMonth, dayNum, byDay) : new View(a);
                cell.setLayoutParams(new LinearLayout.LayoutParams(0, UI.dp(64), 1));
                line.addView(cell);
            }
            card.addView(line);
        }
        List<View> kids = new ArrayList<>();
        kids.add(card);
        List<Data.Diary> selected = byDay.getOrDefault(calSelected, new ArrayList<>());
        Collections.sort(selected, (x, y) -> y.time.compareTo(x.time));
        Calendar sc = Theme.parseDay(calSelected);
        LinearLayout titleRow = UI.row(a, 4, 22, 4, 10, 8);
        titleRow.addView(pillChip(a, "" + sc.get(Calendar.DAY_OF_MONTH), Color.parseColor("#E9F0F8"), Color.parseColor("#4A79B8"), 12.5f));
        titleRow.addView(h1(a, "选中日期的日记"));
        kids.add(titleRow);
        if (selected.isEmpty()) {
            kids.add(UI.card(a, a.p, 22, null, UI.txt(a, "这一天还是空白，写点什么吧 🌿", 13.5f, a.p.muted, NORMAL)));
        } else for (Data.Diary d : selected) kids.add(calendarDiaryCard(a, sc, d));
        return screen(a, "日历视图", false, acts, kids.toArray(new View[0]));
    }

    static View dayCell(Main a, int year, int month, int day, Map<String, List<Data.Diary>> byDay) {
        String key = String.format(Locale.US, "%04d-%02d-%02d", year, month + 1, day);
        List<Data.Diary> list = byDay.getOrDefault(key, new ArrayList<>());
        String photo = null;
        for (Data.Diary d : list) if (!d.images.isEmpty()) { photo = d.images.get(0); break; }
        boolean sel = key.equals(calSelected);
        boolean future = Calendar.getInstance().getTimeInMillis() > Theme.parseDay(key).getTimeInMillis();
        LinearLayout cell = UI.col(a, 0, 4, 0, 0, 1);
        cell.setGravity(Gravity.CENTER_HORIZONTAL);
        cell.setOnClickListener(v -> { calSelected = key; a.render(); });
        if (photo != null) {
            View cir = new CircleDay(a, photo, "" + day, sel, a.p.primaryDeep);
            cir.setLayoutParams(new LinearLayout.LayoutParams(UI.dp(46), UI.dp(46)));
            cell.addView(cir);
        } else {
            TextView t = UI.txt(a, "" + day, 16, future ? Theme.mix(a.p.muted, a.p.bg, .45f) : fg(a), sel ? BOLD : NORMAL);
            t.setGravity(Gravity.CENTER);
            t.setLayoutParams(new LinearLayout.LayoutParams(UI.dp(46), UI.dp(46)));
            t.setBackground(UI.round(sel ? Color.TRANSPARENT : Color.TRANSPARENT, 999,
                sel ? a.p.primaryDeep : null, sel ? 2 : 0));
            cell.addView(t);
        }
        if (!list.isEmpty() && photo == null)
            cell.addView(UI.txt(a, Theme.mood(list.get(0).mood)[2], 12, fg(a), NORMAL));
        return cell;
    }
    static class CircleDay extends View {
        final Bitmap b; final String text; final boolean sel; final int accent;
        CircleDay(Context c, String src, String t, boolean sel, int accent) {
            super(c); b = UI.bitmap(c, src); text = t; this.sel = sel; this.accent = accent;
            setOutlineProvider(new android.view.ViewOutlineProvider() {
                @Override public void getOutline(View v, android.graphics.Outline o) {
                    try { o.setOval(0, 0, v.getWidth(), v.getHeight()); }
                    catch (Throwable ignored) { o.setEmpty(); }
                }
            });
            setClipToOutline(true);
        }
        @Override protected void onDraw(Canvas cv) {
            if (b != null) {
                float s = Math.max(getWidth() / (float) b.getWidth(), getHeight() / (float) b.getHeight());
                int dw = Math.round(b.getWidth() * s), dh = Math.round(b.getHeight() * s);
                cv.drawBitmap(b, null, new android.graphics.RectF((getWidth() - dw) / 2, (getHeight() - dh) / 2,
                    (getWidth() + dw) / 2, (getHeight() + dh) / 2), null);
            } else { Paint pt = new Paint(); pt.setColor(Color.LTGRAY); cv.drawCircle(getWidth()/2f, getHeight()/2f, getWidth()/2f, pt); }
            Paint tp = new Paint(Paint.ANTI_ALIAS_FLAG); tp.setColor(Color.WHITE); tp.setFakeBoldText(true);
            tp.setTextSize(UI.spPx(14)); tp.setShadowLayer(4, 0, 0, Color.parseColor("#66000000"));
            cv.drawText(text, getWidth() / 2f - tp.measureText(text) / 2, getHeight() / 2f + UI.dp(5), tp);
            if (sel) {
                Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG); ring.setColor(accent);
                ring.setStyle(Paint.Style.STROKE); ring.setStrokeWidth(UI.dp(2.4f));
                cv.drawCircle(getWidth() / 2f, getHeight() / 2f, getWidth() / 2f - UI.dp(1), ring);
            }
        }
    }
    static View calendarDiaryCard(Main a, Calendar sc, Data.Diary d) {
        LinearLayout root = UI.row(a, 14, 13, 14, 13, 10);
        root.setBackground(UI.round(a.p.card, 20, null, 0));
        root.setElevation(UI.dp(3));
        LinearLayout left = UI.col(a, 0, 0, 0, 0, 4);
        left.addView(UI.txt(a, "" + sc.get(Calendar.DAY_OF_MONTH), 29, deep(a), BOLD));
        left.addView(pillChip(a, (sc.get(Calendar.MONTH) + 1) + "月", soft(a), deep(a), 10.5f));
        left.addView(sub(a, d.time));
        root.addView(left);
        LinearLayout right = UI.col(a, 0, 0, 0, 0, 0);
        right.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        LinearLayout head = UI.row(a, 0, 0, 0, 0, 5);
        head.addView(moodChip(a, d.mood, false));
        head.addView(weatherChip(a, d.weather, false));
        head.addView(UI.spacer(1));
        if (!d.images.isEmpty()) head.addView(photos(a, d.images, 2, 72));
        right.addView(head);
        TextView body = UI.txt(a, d.content, 13.5f, fg(a), NORMAL, bodyFont(a));
        ellipsis(body, 3); UI.lp(body, 0, 6, 0, 0);
        right.addView(body);
        root.addView(right);
        root.setOnClickListener(v -> a.open("detail:" + d.id));
        return root;
    }

    /* ================= 书包 ================= */
    static View backpack(Main a) {
        Data.AppData d = a.store.data;
        Calendar now = Calendar.getInstance();
        String monthKey = String.format(Locale.US, "%04d-%02d", now.get(Calendar.YEAR), now.get(Calendar.MONTH) + 1);
        List<Data.Diary> month = new ArrayList<>();
        int monthChars = 0, allChars = 0;
        for (Data.Diary x : d.diaries) {
            int n = Theme.charCount(x.content);
            allChars += n;
            if (x.date.startsWith(monthKey)) { month.add(x); monthChars += n; }
        }
        Map<String, Integer> moodCount = new HashMap<>();
        for (Data.Diary x : month) moodCount.put(x.mood, moodCount.getOrDefault(x.mood, 0) + 1);
        String top = "平静"; int best = -1;
        for (Map.Entry<String, Integer> e : moodCount.entrySet()) if (e.getValue() > best) { best = e.getValue(); top = Theme.mood(e.getKey())[1]; }
        String tip = "这个月内心平静安详，享受这份宁静时光 🌿";
        for (String[] m : Theme.MOODS) if (m[1].equals(top)) tip = m[5];
        int streak = a.store.streakDays();
        int locked = 0, ready = 0;
        for (Data.Capsule c : d.capsules) {
            long u = Data.stamp(c.unlockAt);
            if (u > System.currentTimeMillis()) locked++;
            else if (!c.content.startsWith("✨")) ready++;
        }
        int opened = Math.max(0, d.capsules.size() - locked - ready);
        int totalSubs = 0, doneSubs = 0;
        for (Data.Wish w : d.wishes) for (Data.WishItem s : w.subItems) { totalSubs++; if (s.done) doneSubs++; }
        int pct = totalSubs == 0 ? 0 : doneSubs * 100 / totalSubs;
        int h = now.get(Calendar.HOUR_OF_DAY);
        String greet = h < 6 ? "夜深了" : h < 11 ? "早上好" : h < 14 ? "中午好" : h < 18 ? "下午好" : "晚上好";

        List<View> kids = new ArrayList<>();
        LinearLayout greeting = UI.col(a, 6, 8, 6, 18, 5);
        greeting.addView(UI.txt(a, greet, 25, fg(a), BOLD));
        greeting.addView(UI.row(a, 0, 0, 0, 0, 7,
            UI.txt(a, now.get(Calendar.YEAR) + "年" + (now.get(Calendar.MONTH) + 1) + "月" + now.get(Calendar.DAY_OF_MONTH) + "日", 14, a.p.muted, NORMAL),
            UI.txt(a, "·  持续 " + streak + " 天", 14, deep(a), BOLD)));
        kids.add(greeting);

        LinearLayout moodCard = UI.col(a, 16, 16, 16, 18, 0);
        moodCard.setBackground(UI.round(a.p.card, 22, null, 0)); moodCard.setElevation(UI.dp(4));
        LinearLayout mh = UI.row(a, 0, 0, 0, 0, 12);
        TextView iconBox = UI.txt(a, "📊", 20, Color.WHITE, NORMAL);
        iconBox.setBackground(UI.round(Color.parseColor("#E5A07C"), 14, null, 0));
        UI.pad(iconBox, 10, 10, 10, 10);
        mh.addView(iconBox);
        mh.addView(UI.txt(a, "情绪温度计", 19, fg(a), BOLD));
        mh.addView(UI.spacer(1));
        mh.addView(UI.icon(a, UI.I_CHEVRON, a.p.muted, 20));
        moodCard.addView(mh);
        List<View> chips = new ArrayList<>();
        chips.add(statChip(a, "☰", "本月 " + month.size() + " 篇"));
        chips.add(statChip(a, "Tt", "本月 " + monthChars + " 字"));
        chips.add(statChip(a, "📖", "共 " + d.diaries.size() + " 篇"));
        chips.add(statChip(a, "📄", "共 " + allChars + " 字"));
        chips.add(statChip(a, "🌿", "连写 " + streak + " 天"));
        chips.add(statChip(a, "🙂", "高频: " + top));
        View wrapped = wrapRow(a, chips, 8);
        UI.lp(wrapped, 0, 15, 0, 0);
        moodCard.addView(wrapped);
        TextView mt = UI.txt(a, tip, 13, a.p.muted, NORMAL);
        UI.lp(mt, 0, 13, 0, 0);
        moodCard.addView(mt);
        moodCard.setOnClickListener(v -> a.open("stats"));
        kids.add(moodCard);

        LinearLayout halves = UI.row(a, 0, 14, 0, 0, 12);
        LinearLayout capCard = UI.col(a, 15, 16, 13, 16, 0);
        capCard.setBackground(UI.round(a.p.card, 22, null, 0)); capCard.setElevation(UI.dp(4));
        capCard.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        LinearLayout ch = UI.row(a, 0, 0, 0, 0, 4);
        ch.addView(UI.txt(a, "时光胶囊", 17, fg(a), BOLD));
        ch.addView(UI.spacer(1)); ch.addView(UI.icon(a, UI.I_CHEVRON, a.p.muted, 18));
        capCard.addView(ch);
        for (String[] s : new String[][]{{"🔒", "封存中", "" + locked}, {"✉️", "待开启", "" + ready}, {"📜", "已开启", "" + opened}}) {
            LinearLineHolder.addStatRow(a, capCard, s[0], s[1], s[2]);
        }
        capCard.setOnClickListener(v -> a.open("capsules"));
        halves.addView(capCard);

        LinearLayout wishCard = UI.col(a, 15, 16, 13, 16, 0);
        wishCard.setBackground(UI.round(a.p.card, 22, null, 0)); wishCard.setElevation(UI.dp(4));
        wishCard.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        LinearLayout wh = UI.row(a, 0, 0, 0, 0, 4);
        wh.addView(UI.txt(a, "心愿清单", 17, fg(a), BOLD));
        wh.addView(UI.spacer(1)); wh.addView(UI.icon(a, UI.I_CHEVRON, a.p.muted, 18));
        wishCard.addView(wh);
        LinearLayout bar = UI.row(a, 0, 24, 0, 0, 8);
        LinearLayout track = new LinearLayout(a);
        track.setLayoutParams(new LinearLayout.LayoutParams(0, UI.dp(11), 1));
        track.setBackground(UI.round(soft(a), 999, null, 0));
        track.setClipToOutline(true);
        LinearLayout fill = new LinearLayout(a);
        fill.setLayoutParams(new LinearLayout.LayoutParams(UI.dp(Math.max(1, pct)), UI.dp(11)));
        fill.setBackgroundColor(a.p.primary);
        track.addView(fill);
        bar.addView(track);
        bar.addView(UI.txt(a, pct + "%", 14, deep(a), BOLD));
        wishCard.addView(bar);
        wishCard.addView(UI.margin(UI.txt(a, "已完成 " + doneSubs + "/" + totalSubs, 12.5f, a.p.muted, NORMAL), 0, 14, 0, 0));
        wishCard.setOnClickListener(v -> a.open("wishes"));
        halves.addView(wishCard);
        kids.add(halves);

        LinearLayout treeCard = UI.col(a, 16, 16, 16, 18, 0);
        treeCard.setBackground(UI.round(a.p.card, 22, null, 0)); treeCard.setElevation(UI.dp(4));
        LinearLayout th = UI.row(a, 0, 0, 0, 0, 12);
        TextView ticon = UI.txt(a, "🌲", 20, Color.WHITE, NORMAL);
        ticon.setBackground(UI.round(Color.parseColor("#9BAEDB"), 14, null, 0));
        UI.pad(ticon, 10, 10, 10, 10);
        th.addView(ticon);
        th.addView(UI.txt(a, "树洞小屋", 19, fg(a), BOLD));
        th.addView(UI.spacer(1)); th.addView(UI.icon(a, UI.I_CHEVRON, a.p.muted, 20));
        treeCard.addView(th);
        if (!d.leaves.isEmpty()) {
            Data.Leaf leaf = d.leaves.get(0);
            TextView lt = UI.txt(a, leaf.text, 14.5f, fg(a), NORMAL);
            ellipsis(lt, 2); UI.lp(lt, 0, 14, 0, 0);
            treeCard.addView(lt);
            treeCard.addView(UI.margin(sub(a, Theme.relTime(leaf.createdAt) + " · " + leaf.responses.size() + " 个回应"), 0, 6, 0, 0));
        } else treeCard.addView(UI.margin(sub(a, "有些话，想悄悄放进树洞里…"), 0, 14, 0, 0));
        treeCard.setOnClickListener(v -> a.open("treehole"));
        kids.add(treeCard);
        return screen(a, "书包", false, null, kids.toArray(new View[0]));
    }
    static class LinearLineHolder {
        static void addStatRow(Main a, LinearLayout parent, String icon, String label, String count) {
            LinearLayout r = UI.row(a, 0, 11, 0, 0, 8);
            r.addView(UI.txt(a, icon, 14, fg(a), NORMAL));
            r.addView(UI.txt(a, label, 13.5f, fg(a), NORMAL));
            r.addView(UI.spacer(1));
            r.addView(pillChip(a, count, soft(a), deep(a), 12.5f));
            parent.addView(r);
        }
    }

    /* 占位：后续方法在 Screens2.java 中实现（同包静态导入） */
}
