package app.shuyi.journal;

import static app.shuyi.journal.Screens.BOLD;
import static app.shuyi.journal.Screens.NORMAL;
import static app.shuyi.journal.Screens.btn;
import static app.shuyi.journal.Screens.bodyFont;
import static app.shuyi.journal.Screens.choice;
import static app.shuyi.journal.Screens.diaryCard;
import static app.shuyi.journal.Screens.ellipsis;
import static app.shuyi.journal.Screens.empty;
import static app.shuyi.journal.Screens.fg;
import static app.shuyi.journal.Screens.h1;
import static app.shuyi.journal.Screens.listRow;
import static app.shuyi.journal.Screens.moodChip;
import static app.shuyi.journal.Screens.photos;
import static app.shuyi.journal.Screens.pillChip;
import static app.shuyi.journal.Screens.screen;
import static app.shuyi.journal.Screens.scroll;
import static app.shuyi.journal.Screens.section;
import static app.shuyi.journal.Screens.statChip;
import static app.shuyi.journal.Screens.sub;
import static app.shuyi.journal.Screens.weatherChip;
import static app.shuyi.journal.Screens.wrapRow;
import static app.shuyi.journal.Screens.gridRow;
import static app.shuyi.journal.Screens.preview;

import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.net.Uri;
import android.text.InputType;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

final class Screens2 {
    /* ================= 情绪温度计 ================= */
    static int statYear = Calendar.getInstance().get(Calendar.YEAR);
    static int statMonth = Calendar.getInstance().get(Calendar.MONTH);

    static View stats(Main a) {
        String key = String.format(Locale.US, "%04d-%02d", statYear, statMonth + 1);
        List<Data.Diary> list = new ArrayList<>();
        int chars = 0;
        Map<String, Integer> counts = new HashMap<>();
        for (String[] m : Theme.MOODS) counts.put(m[0], 0);
        for (Data.Diary d : a.store.data.diaries) {
            if (!d.date.startsWith(key)) continue;
            list.add(d); chars += Theme.charCount(d.content);
            counts.put(d.mood, counts.getOrDefault(d.mood, 0) + 1);
        }
        list.sort((x, y) -> x.date.compareTo(y.date));
        String top = "平静"; int best = -1;
        for (Map.Entry<String, Integer> e : counts.entrySet()) if (e.getValue() > best) { best = e.getValue(); top = Theme.mood(e.getKey())[1]; }
        String tip = Theme.MOODS[2][5];
        for (String[] m : Theme.MOODS) if (m[1].equals(top)) tip = m[5];
        int streak = a.store.streakDays();

        List<View> kids = new ArrayList<>();
        LinearLayout monthCard = UI.col(a, 16, 18, 16, 20, 0);
        monthCard.setBackground(UI.round(a.p.card, 22, null, 0)); monthCard.setElevation(UI.dp(4));
        LinearLayout head = UI.row(a, 0, 0, 0, 0, 4);
        View prev = UI.icon(a, UI.I_CHEVRON, a.p.primaryDeep, 26); prev.setRotation(180);
        prev.setOnClickListener(v -> { statMonth--; if (statMonth < 0) { statMonth = 11; statYear--; } a.render(); });
        head.addView(prev); head.addView(UI.spacer(1));
        head.addView(UI.txt(a, statYear + "年" + (statMonth + 1) + "月", 20, fg(a), BOLD));
        head.addView(UI.spacer(1));
        View next = UI.icon(a, UI.I_CHEVRON, a.p.muted, 26);
        next.setOnClickListener(v -> { statMonth++; if (statMonth > 11) { statMonth = 0; statYear++; } a.render(); });
        head.addView(next);
        monthCard.addView(head);
        monthCard.addView(UI.margin(UI.divider(a, Screens.soft(a)), 0, 16, 0, 12));
        monthCard.addView(UI.row(a, 0, 0, 0, 0, 18,
            statChip(a, "☰", list.size() + " 篇"), statChip(a, "Tt", chars + " 字"),
            statChip(a, "🌿", "连写 " + streak + " 天")));
        monthCard.addView(UI.margin(UI.row(a, 0, 0, 0, 0, 6,
            UI.txt(a, "🙂", 16, Color.parseColor("#4CB050"), NORMAL),
            UI.txt(a, "本月高频心情: " + top, 13.5f, fg(a), NORMAL)), 0, 12, 0, 0));
        monthCard.addView(UI.margin(sub(a, tip), 0, 8, 0, 0));
        kids.add(monthCard);

        LinearLayout dist = UI.col(a, 16, 18, 16, 20, 0);
        dist.setBackground(UI.round(a.p.card, 22, null, 0)); dist.setElevation(UI.dp(4));
        dist.addView(UI.row(a, 0, 0, 0, 0, 8, UI.icon(a, UI.I_PALETTE, a.p.primaryDeep, 20), h1(a, "心情分布比例")));
        LinearLayout drow = UI.row(a, 0, 18, 0, 0, 14);
        drow.addView(new Charts.DonutView(a, counts, list.size()));
        LinearLayout legend = UI.col(a, 0, 0, 0, 0, 1);
        legend.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        for (String[] m : Theme.MOODS) {
            LinearLine.legend(a, legend, m, counts.get(m[0]));
        }
        drow.addView(legend);
        dist.addView(drow);
        kids.add(dist);

        LinearLayout trend = UI.col(a, 16, 18, 16, 20, 0);
        trend.setBackground(UI.round(a.p.card, 22, null, 0)); trend.setElevation(UI.dp(4));
        trend.addView(UI.row(a, 0, 0, 0, 0, 8, UI.icon(a, UI.I_EDIT, a.p.primaryDeep, 20), h1(a, "情绪波形走势")));
        trend.addView(UI.margin(sub(a, "记录每月的情绪走势，看清心灵晴雨表"), 0, 4, 0, 0));
        List<Double> vals = new ArrayList<>(); List<String> labs = new ArrayList<>();
        for (Data.Diary d : list) {
            vals.add(Double.parseDouble(Theme.mood(d.mood)[4]));
            Calendar c = Theme.parseDay(d.date);
            labs.add((c.get(Calendar.MONTH) + 1) + "/" + c.get(Calendar.DAY_OF_MONTH));
        }
        if (vals.size() >= 2) trend.addView(new Charts.TrendView(a, vals, labs));
        else trend.addView(UI.margin(sub(a, "多写几天，就能看到心情曲线啦 🌿"), 0, 32, 0, 16));
        kids.add(trend);
        return screen(a, "情绪温度计", true, null, kids.toArray(new View[0]));
    }
    static class LinearLine {
        static void legend(Main a, LinearLayout parent, String[] m, int count) {
            LinearLayout r = UI.row(a, 0, 5, 0, 5, 7);
            TextView dot = new TextView(a);
            dot.setBackground(UI.round(Color.parseColor(m[3]), 999, null, 0));
            dot.setLayoutParams(new LinearLayout.LayoutParams(UI.dp(10), UI.dp(10)));
            r.addView(dot);
            r.addView(UI.txt(a, m[2], 14, fg(a), NORMAL));
            r.addView(UI.txt(a, m[1], 13.5f, fg(a), NORMAL));
            r.addView(UI.spacer(1));
            r.addView(sub(a, count + " 次"));
            parent.addView(r);
        }
    }

    /* ================= 时光胶囊 ================= */
    static View capsules(Main a) {
        List<View> kids = new ArrayList<>();
        kids.add(UI.margin(sub(a, "把此刻的心情封存起来，留给未来的自己开启。"), 4, 0, 4, 10));
        List<Data.Capsule> caps = new ArrayList<>(a.store.data.capsules);
        caps.sort((x, y) -> x.unlockAt.compareTo(y.unlockAt));
        if (caps.isEmpty()) kids.add(empty(a, "🕰️", "还没有胶囊", "封存一段话给未来的自己吧", v -> editCapsule(a, null)));
        for (Data.Capsule c : caps) {
            long u = Data.stamp(c.unlockAt);
            boolean locked = u > System.currentTimeMillis();
            boolean opened = c.content.startsWith("✨");
            LinearLayout card = UI.col(a, 15, 14, 15, 15, 0);
            card.setBackground(UI.round(a.p.card, 20, null, 0)); card.setElevation(UI.dp(3));
            LinearLayout h = UI.row(a, 0, 0, 0, 0, 8);
            h.addView(UI.txt(a, locked ? "🔒" : opened ? "📜" : "✉️", 19, fg(a), NORMAL));
            h.addView(UI.txt(a, c.title, 15.5f, fg(a), BOLD));
            h.addView(UI.spacer(1));
            View more = a.iconBtn( UI.I_MORE, a.p.muted, v -> {
                LinearLayout box = UI.col(a, 0, 0, 0, 0, 2,
                    listRow(a, "✏️ 修改", "", true, x -> editCapsule(a, c)),
                    listRow(a, "🗑 删除", "", false, x -> a.confirm("删除胶囊", "确定删除这个时光胶囊吗？", () -> {
                        a.store.data.capsules.removeIf(z -> z.id.equals(c.id)); a.store.persist(); a.render();
                    })));
                a.sheet(box);
            });
            h.addView(more);
            card.addView(h);
            card.addView(UI.margin(sub(a, locked ? "封存中 · " + Theme.formatDate(c.unlockAt, false) + " 开启"
                : opened ? "已开启 · " + Theme.formatDate(c.unlockAt, false) : "待开启 · 点此打开"), 0, 8, 0, 0));
            if (locked) card.addView(UI.margin(sub(a, c.content), 0, 8, 0, 0));
            card.setOnClickListener(v -> {
                if (locked) { a.toast("🔒 将在 " + Theme.formatDate(c.unlockAt, false) + " 开启"); return; }
                if (!opened) {
                    c.content = "✨ " + c.content;
                    a.store.persist(); a.render();
                }
                new AlertDialog.Builder(a).setTitle(c.title)
                    .setMessage(c.content.replaceFirst("^✨ ", ""))
                    .setPositiveButton("收好", null).show();
            });
            kids.add(UI.margin(card, 0, 0, 0, 6));
        }
        return screen(a, "时光胶囊", true, java.util.Collections.singletonList(a.iconBtn( UI.I_EDIT, a.p.primaryDeep, v -> editCapsule(a, null))),
            kids.toArray(new View[0]));
    }
    static void editCapsule(Main a, Data.Capsule c) {
        a.input(c == null ? "新建时光胶囊" : "修改胶囊", "标题", c == null ? "写给未来的自己" : c.title, "", title -> {
            if (title.isEmpty()) return;
            a.input("封存内容", "想对未来的自己说的话", c == null ? "" : c.content.replaceFirst("^✨ ", ""), "", body -> {
                if (body.isEmpty()) return;
                a.input("开启时间", "多少天后开启（数字）", "30", "", days -> {
                    int n = 30; try { n = Integer.parseInt(days); } catch (Exception ignored) {}
                    Calendar u = Calendar.getInstance(); u.add(Calendar.DAY_OF_MONTH, Math.max(1, n));
                    Data.Capsule x = c == null ? new Data.Capsule() : c;
                    if (c == null) { x.id = Theme.uid("cap"); x.createdAt = Theme.dayKey(Calendar.getInstance()) + "T12:00:00"; }
                    x.title = title; x.content = body;
                    if (c == null || Data.stamp(c.unlockAt) <= System.currentTimeMillis()) x.unlockAt = Theme.dayKey(u);
                    a.store.saveCapsule(x); a.render();
                });
            });
        });
    }

    /* ================= 心愿清单 ================= */
    static View wishes(Main a) {
        int total = 0, done = 0;
        for (Data.Wish w : a.store.data.wishes) for (Data.WishItem s : w.subItems) { total++; if (s.done) done++; }
        int pct = total == 0 ? 0 : done * 100 / total;
        List<View> kids = new ArrayList<>();
        LinearLayout progress = UI.col(a, 16, 16, 16, 16, 0);
        progress.setBackground(UI.round(a.p.card, 20, null, 0)); progress.setElevation(UI.dp(3));
        progress.addView(UI.row(a, 0, 0, 0, 0, 4,
            UI.txt(a, "完成进度", 15, fg(a), BOLD), UI.spacer(1),
            UI.txt(a, pct + "%", 20, a.p.primaryDeep, BOLD)));
        LinearLayout tr = UI.margin(new LinearLayout(a), 0, 10, 0, 0);
        tr.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, UI.dp(10)));
        tr.setBackground(UI.round(Screens.soft(a), 999, null, 0)); tr.setClipToOutline(true);
        LinearLayout fl = new LinearLayout(a);
        fl.setLayoutParams(new LinearLayout.LayoutParams(UI.dp(Math.max(1, pct)), UI.dp(10)));
        fl.setBackgroundColor(a.p.primary); tr.addView(fl);
        progress.addView(tr);
        progress.addView(UI.margin(sub(a, "已完成 " + done + " / " + total), 0, 8, 0, 0));
        kids.add(progress);
        if (a.store.data.wishes.isEmpty()) kids.add(empty(a, "🎯", "还没有心愿", "写下第一个小小的愿望吧", null));
        for (Data.Wish w : a.store.data.wishes) {
            LinearLayout card = UI.col(a, 15, 13, 15, 13, 0);
            card.setBackground(UI.round(a.p.card, 20, null, 0)); card.setElevation(UI.dp(3));
            LinearLayout h = UI.row(a, 0, 0, 0, 0, 8);
            h.addView(UI.txt(a, w.emoji, 19, fg(a), NORMAL));
            h.addView(UI.txt(a, w.title, 16, fg(a), BOLD));
            h.addView(UI.spacer(1));
            h.addView(a.iconBtn( UI.I_EDIT, a.p.primaryDeep, v -> a.input("添加心愿", "想完成的事", "", "写下具体的小目标", t -> {
                if (t.isEmpty()) return;
                Data.WishItem wi = new Data.WishItem(); wi.id = Theme.uid("s"); wi.text = t;
                w.subItems.add(wi); a.store.persist(); a.render();
            })));
            h.addView(a.iconBtn( UI.I_MORE, a.p.muted, v -> a.confirm("删除清单", "删除「" + w.title + "」吗？", () -> {
                a.store.data.wishes.removeIf(z -> z.id.equals(w.id)); a.store.persist(); a.render();
            })));
            card.addView(h);
            for (Data.WishItem s : w.subItems) {
                LinearLayout r = listRow(a, s.text, "", false, v -> { s.done = !s.done; a.store.persist(); a.render(); });
                TextView mark = UI.txt(a, s.done ? "☑" : "☐", 17, s.done ? a.p.primaryDeep : a.p.muted, NORMAL);
                r.addView(mark, 0);
                if (s.done) {
                    TextView t = (TextView) r.getChildAt(1);
                    t.setTextColor(a.p.muted); t.setPaintFlags(t.getPaintFlags() | android.graphics.Paint.STRIKE_THRU_TEXT_FLAG);
                }
                card.addView(r);
            }
            kids.add(UI.margin(card, 0, 0, 0, 10));
        }
        return screen(a, "心愿清单", true, java.util.Collections.singletonList(a.iconBtn( UI.I_EDIT, a.p.primaryDeep,
            v -> a.input("新建心愿清单", "清单名称", "", "如：旅行清单", t -> {
                if (t.isEmpty()) return;
                Data.Wish w = new Data.Wish(); w.id = Theme.uid("wish"); w.title = t;
                w.createdAt = Theme.dayKey(Calendar.getInstance()) + "T12:00:00";
                a.store.saveWish(w); a.render();
            }))), kids.toArray(new View[0]));
    }

    /* ================= 树洞小屋 ================= */
    static View treehole(Main a) {
        List<View> kids = new ArrayList<>();
        LinearLayout note = UI.row(a, 14, 12, 14, 12, 10);
        note.setBackground(UI.round(Screens.soft(a), 18, null, 0));
        note.addView(UI.txt(a, "🍃", 20, fg(a), NORMAL));
        note.addView(sub(a, "把不方便说出口的话轻轻放在这里，叶片 7 天后会自动消融。"));
        kids.add(note);
        for (Data.Leaf l : a.store.data.leaves) {
            LinearLayout card = UI.col(a, 15, 14, 15, 14, 0);
            card.setBackground(UI.round(a.p.card, 20, null, 0)); card.setElevation(UI.dp(3));
            card.addView(UI.row(a, 0, 0, 0, 0, 4,
                UI.txt(a, l.mine ? "🙂 我" : "🌿 匿名", 12.5f, a.p.primaryDeep, BOLD),
                UI.spacer(1), sub(a, Theme.relTime(l.createdAt))));
            card.addView(UI.margin(UI.txt(a, l.text, 14.5f, fg(a), NORMAL), 0, 10, 0, 0));
            if (!l.responses.isEmpty()) {
                List<View> chips = new ArrayList<>();
                for (String r : l.responses) chips.add(pillChip(a, r, Screens.soft(a), fg(a), 12));
                card.addView(wrapRow(a, chips, 6));
            }
            card.addView(UI.row(a, 0, 4, 0, 0, 0, UI.spacer(1),
                btn(a, "回应 " + l.responses.size() + "  ·  写一句", true, false,
                    v -> a.input("给这片叶子一个回应", "温柔的话", "", "抱抱你 🌿", t -> {
                        if (t.isEmpty()) return;
                        l.responses.add(t); a.store.persist(); a.render();
                    }))));
            kids.add(UI.margin(card, 0, 12, 0, 0));
        }
        return screen(a, "树洞小屋", true, java.util.Collections.singletonList(a.iconBtn( UI.I_EDIT, a.p.primaryDeep,
            v -> a.input("放进树洞", "此刻想悄悄说点什么", "", "写下来…", t -> {
                if (t.isEmpty()) return;
                Data.Leaf l = new Data.Leaf(); l.id = Theme.uid("leaf"); l.text = t;
                l.author = "我"; l.mine = true; l.createdAt = Theme.dayKey(Calendar.getInstance()) + "T12:00:00";
                l.expiresAt = System.currentTimeMillis() + 7L * 86400000;
                a.store.saveLeaf(l); a.render();
            }))), kids.toArray(new View[0]));
    }

    /* ================= 写日记 / 编辑 ================= */
    static class EditorState {
        String id, date, time, mood, weather, category, content = "", tags = "", location = "";
        boolean favorite;
        static EditorState current;
    }
    static View editor(Main a, String target) {
        EditorState state = EditorState.current;
        if (state == null || !target.equals(state.id)) {
            Data.Diary d = "new".equals(target) ? null : a.store.diary(target);
            state = new EditorState();
            state.id = d == null ? "new" : d.id;
            Calendar now = Calendar.getInstance();
            state.date = d == null ? Theme.dayKey(now) : d.date;
            state.time = d == null ? Theme.timeNow() : d.time;
            state.mood = d == null ? "happy" : d.mood;
            state.weather = d == null ? "sunny" : d.weather;
            state.category = d == null ? a.store.data.settings.lastCategory : d.category;
            state.favorite = d != null && d.favorite;
            if (d != null) {
                state.content = d.content; state.tags = String.join(" ", d.tags); state.location = d.location;
            }
            EditorState.current = state;
        }
        final EditorState st = state;
        List<View> acts = new ArrayList<>();
        acts.add(a.iconBtn( UI.I_CHECK, a.p.primaryDeep, v -> {
            st.content = editorBody != null ? editorBody.getText().toString() : st.content;
            st.tags = editorTags != null ? editorTags.getText().toString() : st.tags;
            st.content = Theme.polish(st.content);
            a.toast("已润色语句 ✨");
            if (editorBody != null) editorBody.setText(st.content);
        }));
        TextView saveBtn = UI.txt(a, "保存", 15, a.p.primaryDeep, BOLD);
        saveBtn.setPadding(UI.dp(10), UI.dp(10), UI.dp(10), UI.dp(10));
        saveBtn.setOnClickListener(v -> saveEditor(a, st));
        acts.add(saveBtn);
        EditText body = new EditText(a);
        editorBody = body;
        body.setText(st.content);
        body.setHint("今天有什么想记下来的？\n一句心情、一段散步、一点温柔…");
        body.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 16.5f);
        body.setTextColor(fg(a)); body.setHintTextColor(a.p.muted);
        body.setTypeface(bodyFont(a));
        body.setBackground(UI.round(Theme.mix(a.p.primary, Color.WHITE, .9f), 14, Theme.mix(a.p.primary, Color.WHITE, .6f), 1));
        UI.pad(body, 12, 12, 12, 12);
        body.setGravity(Gravity.TOP);
        body.setMinLines(7);
        body.setLineSpacing(UI.dp(4), 1f);
        EditText tags = new EditText(a); editorTags = tags;
        tags.setText(st.tags);
        tags.setHint("标签，用空格分开（如：散步 晚风）");
        tags.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 14);
        tags.setTextColor(fg(a)); tags.setHintTextColor(a.p.muted);
        tags.setBackground(UI.round(Theme.mix(a.p.primary, Color.WHITE, .9f), 13, Theme.mix(a.p.primary, Color.WHITE, .6f), 1));
        UI.pad(tags, 14, 12, 14, 12);
        TextView counter = sub(a, Theme.charCount(st.content) + " 字");
        body.addTextChangedListener(new android.text.TextWatcher() {
            public void beforeTextChanged(CharSequence s, int x, int y, int z) {}
            public void onTextChanged(CharSequence s, int x, int y, int z) { counter.setText(Theme.charCount(s.toString()) + " 字"); }
            public void afterTextChanged(android.text.Editable s) {}
        });
        LinearLayout first = UI.col(a, 14, 13, 14, 14, 0);
        first.setBackground(UI.round(a.p.card, 20, null, 0)); first.setElevation(UI.dp(3));
        first.addView(UI.row(a, 0, 0, 0, 0, 6,
            UI.txt(a, "📅  " + Theme.formatDate(st.date, true), 13.5f, fg(a), NORMAL),
            UI.spacer(1), sub(a, st.time)));
        first.addView(UI.margin(UI.divider(a, Screens.soft(a)), 0, 12, 0, 10));
        first.addView(body);
        first.addView(UI.margin(UI.row(a, 0, 0, 0, 0, 4, counter, UI.spacer(1),
            btn(a, "＋ 添加图片", true, false, v -> pickPhoto(a, st))), 0, 8, 0, 0));
        if (!draftImages.isEmpty()) first.addView(photos(a, draftImages, 4, 100));

        LinearLayout second = UI.col(a, 14, 14, 14, 14, 0);
        second.setBackground(UI.round(a.p.card, 20, null, 0)); second.setElevation(UI.dp(3));
        second.addView(section(a, "此刻心情", 0));
        List<View> moodChips = new ArrayList<>();
        for (String[] m : Theme.MOODS) moodChips.add(choice(a, m[2] + " " + m[1], m[0].equals(st.mood), v -> {
            cacheEditor(st); st.mood = m[0]; a.render();
        }));
        second.addView(gridRow(a, moodChips, 3, 8));
        second.addView(UI.margin(section(a, "今日天气", 0), 0, 12, 0, 0));
        List<View> wChips = new ArrayList<>();
        for (String[] w : Theme.WEATHERS) wChips.add(choice(a, w[2] + " " + w[1], w[0].equals(st.weather), v -> {
            cacheEditor(st); st.weather = w[0]; a.render();
        }));
        second.addView(gridRow(a, wChips, 3, 8));
        second.addView(UI.margin(section(a, "分类与标签", 0), 0, 12, 0, 0));
        List<View> cChips = new ArrayList<>();
        for (Data.Category c : a.store.data.categories) cChips.add(choice(a, c.name, c.name.equals(st.category), v -> {
            cacheEditor(st); st.category = c.name; a.render();
        }));
        second.addView(gridRow(a, cChips, 4, 8));
        second.addView(UI.margin(tags, 0, 10, 0, 0));
        LinearLayout favRow = UI.row(a, 14, 12, 14, 12, 10);
        favRow.setBackground(UI.round(Theme.mix(a.p.primary, Color.WHITE, .9f), 14, null, 0));
        favRow.addView(UI.icon(a, UI.I_STAR, Color.parseColor("#F1A80B"), 18));
        favRow.addView(UI.txt(a, "收藏这篇日记", 14.5f, fg(a), NORMAL));
        favRow.addView(UI.spacer(1));
        android.widget.Switch fav = new android.widget.Switch(a);
        fav.setChecked(st.favorite);
        fav.setThumbTintList(android.content.res.ColorStateList.valueOf(Color.WHITE));
        fav.setTrackTintList(android.content.res.ColorStateList.valueOf(st.favorite ? a.p.primary : Theme.mix(a.p.ink, Color.WHITE, .7f)));
        fav.setOnCheckedChangeListener((btn, on) -> { cacheEditor(st); st.favorite = on; });
        favRow.addView(fav);
        favRow.setOnClickListener(v -> fav.setChecked(!fav.isChecked()));
        second.addView(UI.margin(favRow, 0, 12, 0, 0));
        return screen(a, "new".equals(target) ? "写日记" : "编辑日记", true, acts, first, second);
    }
    static EditText editorBody, editorTags;
    static List<String> draftImages = new ArrayList<>();
    static void cacheEditor(EditorState st) {
        if (editorBody != null) st.content = editorBody.getText().toString();
        if (editorTags != null) st.tags = editorTags.getText().toString();
    }
    static void pickPhoto(Main a, EditorState st) {
        cacheEditor(st);
        Intent i = new Intent(Intent.ACTION_PICK, android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI);
        i.setType("image/*");
        try { a.startActivityForResult(Intent.createChooser(i, "选择图片"), 901); } catch (Exception e) { a.toast("无法打开相册"); }
    }
    static void saveEditor(Main a, EditorState st) {
        cacheEditor(st);
        if (st.content.trim().isEmpty()) { a.toast("写点什么再保存吧 🌿"); return; }
        Data.Diary d = "new".equals(st.id) ? new Data.Diary() : a.store.diary(st.id);
        if (d == null) d = new Data.Diary();
        d.content = st.content.trim(); d.date = st.date; d.time = st.time;
        d.mood = st.mood; d.weather = st.weather; d.category = st.category;
        d.favorite = st.favorite;
        d.tags = new ArrayList<>();
        for (String s : st.tags.split("[\\s,，#]+")) if (!s.isEmpty()) d.tags.add(s);
        if (!draftImages.isEmpty()) d.images = new ArrayList<>(draftImages);
        a.store.saveDiary(d);
        EditorState.current = null; draftImages.clear();
        a.overlay = null; a.tab = 0; a.render();
        a.toast("已保存 ✓");
    }

    /* ================= 日记详情 ================= */
    static View detail(Main a, String id) {
        Data.Diary d = a.store.diary(id);
        if (d == null) return empty(a, "🍃", "日记不见了", "可能已被删除", v -> a.close());
        List<View> acts = new ArrayList<>();
        acts.add(a.iconBtn( UI.I_EDIT, a.p.primaryDeep, v -> a.open("editor:" + d.id)));
        acts.add(a.iconBtn( UI.I_DOTS, fg(a), v -> {
            LinearLayout box = UI.col(a, 0, 0, 0, 0, 2,
                listRow(a, "✏️  编辑日记", "", true, x -> a.open("editor:" + d.id)),
                listRow(a, "🖼  生成分享卡片", "", true, x -> a.open("share:" + d.id)),
                listRow(a, d.favorite ? "★ 取消收藏" : "☆ 收藏日记", "", false, x -> {
                    d.favorite = !d.favorite; a.store.saveDiary(d); a.render();
                }),
                listRow(a, "🗑  删除日记", "", false, x -> a.confirm("删除日记", "删除后无法恢复，确定吗？", () -> {
                    a.store.deleteDiary(d.id); a.overlay = null; a.render();
                })));
            a.sheet(box);
        }));
        LinearLayout meta = UI.col(a, 15, 15, 15, 14, 0);
        meta.setBackground(UI.round(a.p.card, 20, null, 0)); meta.setElevation(UI.dp(3));
        LinearLayout top = UI.row(a, 0, 0, 0, 0, 6);
        LinearLayout left = UI.col(a, 0, 0, 0, 0, 3);
        left.addView(UI.txt(a, Theme.formatDate(d.date, true), 15.5f, fg(a), BOLD));
        left.addView(sub(a, "记于 " + d.time + " · 约 " + Theme.charCount(d.content) + " 字"));
        top.addView(left); top.addView(UI.spacer(1));
        top.addView(moodChip(a, d.mood, true));
        top.addView(weatherChip(a, d.weather, true));
        meta.addView(top);
        if (!d.tags.isEmpty() || !d.location.isEmpty()) {
            List<View> chips = new ArrayList<>();
            if (!d.category.isEmpty()) chips.add(pillChip(a, d.category, Screens.soft(a), a.p.primaryDeep, 11));
            if (!d.location.isEmpty()) chips.add(sub(a, "📍 " + d.location));
            for (String t : d.tags) chips.add(sub(a, "#" + t));
            meta.addView(UI.margin(wrapRow(a, chips, 8), 0, 10, 0, 0));
        }
        TextView body = new TextView(a);
        body.setText(d.content);
        body.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 16.5f);
        body.setTextColor(fg(a)); body.setTypeface(bodyFont(a));
        body.setTextIsSelectable(true);
        body.setLineSpacing(UI.dp(4), 1f);
        body.setPadding(UI.dp(4), UI.dp(20), UI.dp(4), UI.dp(20));
        List<View> kids = new ArrayList<>();
        kids.add(meta); kids.add(body);
        for (String img : d.images) kids.add(UI.margin(photos(a, java.util.Collections.singletonList(img), 1, 220), 0, 0, 0, 10));
        kids.add(UI.margin(UI.row(a, 0, 10, 0, 0, 10,
            btn(a, "🖼  生成分享卡片", false, false, v -> a.open("share:" + d.id)),
            btn(a, d.favorite ? "★ 已收藏" : "☆ 收藏", true, false, v -> {
                d.favorite = !d.favorite; a.store.saveDiary(d); a.render();
            })), 0, 6, 0, 0));
        return screen(a, "书忆", true, acts, kids.toArray(new View[0]));
    }

    /* ================= 设定 ================= */
    static View settings(Main a) {
        Data.Settings s = a.store.data.settings;
        List<View> kids = new ArrayList<>();
        kids.add(section(a, "外观", 0));
        kids.add(UI.card(a, a.p, 4, null,
            listRow(a, "主题配色", Theme.palette(s.theme, s.customColors).name, true, v -> paletteSheet(a)),
            listRow(a, "日记字体", fontName(s.font), true, v -> fontSheet(a)),
            listRow(a, "文字大小", String.format(Locale.US, "%.1f×", s.fontSize), false, null)));
        kids.add(section(a, "备份与导出", 0));
        kids.add(UI.card(a, a.p, 4, null,
            listRow(a, "自动本地备份", a.store.backupInfo.isEmpty() ? "尚未备份" : a.store.backupInfo, false, v -> {
                s.autoBackup = !s.autoBackup; a.store.persist(); a.render();
            }),
            listRow(a, "立即备份", "记录完整快照", true, v -> {
                a.toast(a.store.backup() ? "已备份到本机 ✓" : "备份失败"); a.render();
            }),
            listRow(a, "从备份恢复", a.store.backupInfo.isEmpty() ? "无备份" : a.store.backupInfo, true, v ->
                a.confirm("恢复本地备份", "将用最近一次备份覆盖当前数据，确定吗？", () -> {
                    try { a.toast("已恢复 " + a.store.restoreBackup() + " 篇日记"); a.render(); }
                    catch (Exception e) { a.toast("没有可用备份"); }
                })),
            listRow(a, "导出 JSON 备份", "", true, v -> exportData(a, false)),
            listRow(a, "导出 Markdown", "", true, v -> exportData(a, true))));
        kids.add(section(a, "WebDAV 同步", 0));
        LinearLayout dav = UI.col(a, 15, 14, 15, 14, 0);
        dav.setBackground(UI.round(a.p.card, 20, null, 0)); dav.setElevation(UI.dp(3));
        dav.addView(sub(a, "使用你自己的 WebDAV（坚果云 / 群晖 / Nextcloud 等），文件只存在你的网盘，不经过任何第三方。"));
        EditText url = field(a, "服务器地址", s.webdav.url, "https://dav.example.com/diary/");
        EditText user = field(a, "用户名（可选）", s.webdav.user, "");
        EditText pass = field(a, "密码（可选）", s.webdav.pass, "");
        pass.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        dav.addView(UI.margin(url, 0, 10, 0, 0));
        LinearLayout cred = UI.row(a, 0, 8, 0, 0, 8);
        user.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        pass.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        cred.addView(user); cred.addView(pass);
        dav.addView(cred);
        LinearLayout davActs = UI.margin(UI.row(a, 0, 12, 0, 0, 8,
            btn(a, "测试连接", true, false, v -> davAction(a, url, user, pass, "test")),
            btn(a, "上传", false, false, v -> davAction(a, url, user, pass, "up")),
            btn(a, "下载合并", true, false, v -> davAction(a, url, user, pass, "down"))), 0, 12, 0, 0);
        dav.addView(davActs);
        dav.addView(listRow(a, "自动同步（每 10 分钟）", s.webdav.auto ? "已开启" : "已关闭", false, v -> {
            s.webdav.auto = !s.webdav.auto; a.store.persist(); a.render();
        }));
        if (!s.webdav.lastSync.isEmpty()) dav.addView(sub(a, "上次同步：" + s.webdav.lastSync.replace('T', ' ').substring(0, Math.min(16, s.webdav.lastSync.length()))));
        kids.add(dav);

        kids.add(section(a, "局域网直连", 0));
        LinearLayout lan = UI.col(a, 15, 14, 15, 14, 0);
        lan.setBackground(UI.round(a.p.card, 20, null, 0)); lan.setElevation(UI.dp(3));
        lan.addView(sub(a, "同一 Wi-Fi 下两台设备直接互传，不经过互联网。"));
        if (a.lanServer != null) {
            TextView addr = UI.txt(a, a.lanUrl, 12.5f, a.p.primaryDeep, BOLD);
            addr.setTextIsSelectable(true);
            lan.addView(UI.margin(addr, 0, 10, 0, 0));
        }
        lan.addView(UI.margin(UI.row(a, 0, 12, 0, 0, 8,
            btn(a, a.lanServer == null ? "开启本机共享" : "关闭共享", a.lanServer != null, false, v -> {
                if (a.lanServer != null) { a.lanServer.stop(); a.lanServer = null; a.lanUrl = ""; a.toast("局域网共享已关闭"); }
                else {
                    try { a.lanServer = new Sync.LanServer(a.store); a.lanUrl = a.lanServer.start(); a.toast("局域网共享已开启"); }
                    catch (Exception e) { a.toast("启动失败：" + e.getMessage()); }
                }
                a.render();
            }),
            btn(a, "从附近设备接收", true, false, v -> a.input("局域网直连同步", "输入对方设备地址", "", "http://192.168.x.x:8765/", ip -> {
                if (ip.isEmpty()) return;
                new Thread(() -> {
                    try {
                        String body = Sync.lanGet(ip.endsWith("/") ? ip : ip + "/");
                        int[] r = a.store.applyRemote(Data.AppData.fromJson(new org.json.JSONObject(body)));
                        a.runOnUiThread(() -> { a.toast("已接收：新增 " + r[0] + "，更新 " + r[1]); a.render(); });
                    } catch (Exception e) { a.runOnUiThread(() -> a.toast("连接失败，请确认同一 Wi-Fi")); }
                }).start();
            }))), 0, 10, 0, 0));
        kids.add(lan);

        kids.add(section(a, "隐私与安全", 0));
        kids.add(UI.card(a, a.p, 4, null,
            listRow(a, "应用锁 PIN", s.appLockPin.isEmpty() ? "未设置" : "已开启", true, v ->
                a.input("设置应用锁", "4 位数字 PIN（留空则关闭）", s.appLockPin, "", pin -> {
                    if (!pin.isEmpty() && !pin.matches("\\d{4}")) { a.toast("请输入 4 位数字"); return; }
                    s.appLockPin = pin; a.store.persist(); a.render();
                })),
            listRow(a, "重置示例数据", "清空当前所有日记", true, v ->
                a.confirm("重置数据", "将清空当前所有日记并恢复示例内容，确定吗？", () -> {
                    a.store.data = Data.AppData.demo(); a.store.persist(); a.render(); a.toast("已重置");
                }))));
        LinearLayout about = UI.col(a, 0, 26, 0, 20, 4);
        about.setGravity(Gravity.CENTER_HORIZONTAL);
        about.addView(UI.txt(a, "🌿", 26, a.p.dot, NORMAL));
        about.addView(UI.txt(a, Theme.BRAND, 20, fg(a), BOLD));
        about.addView(sub(a, Theme.SLOGAN));
        about.addView(sub(a, "所有内容仅存于本机 · 无需账号 · 无云端上传"));
        kids.add(about);
        return screen(a, "设定", false, null, kids.toArray(new View[0]));
    }
    static void davAction(Main a, EditText url, EditText user, EditText pass, String action) {
        Data.Settings s = a.store.data.settings;
        s.webdav.url = url.getText().toString().trim();
        s.webdav.user = user.getText().toString().trim();
        s.webdav.pass = pass.getText().toString();
        a.store.persist();
        if (s.webdav.url.isEmpty()) { a.toast("请先填写 WebDAV 地址"); return; }
        new Thread(() -> {
            try {
                if ("test".equals(action)) {
                    try { Sync.request("GET", s.webdav, null); }
                    catch (Exception ex) {
                        if (!ex.getMessage().contains("远端文件不存在")) throw ex;
                    }
                    a.runOnUiThread(() -> a.toast("连接成功 ✓"));
                }
                else if ("up".equals(action)) {
                    Sync.request("PUT", s.webdav, a.store.data.encode());
                    s.webdav.lastSync = Theme.dayKey(Calendar.getInstance()) + "T" + Theme.timeNow();
                    a.runOnUiThread(() -> { a.toast("已上传到 WebDAV"); a.render(); });
                } else {
                    Data.AppData remote = Sync.download(s.webdav);
                    int[] r = a.store.applyRemote(remote);
                    a.runOnUiThread(() -> { a.toast("同步完成：新增 " + r[0] + "，更新 " + r[1]); a.render(); });
                }
            } catch (Exception e) {
                a.runOnUiThread(() -> a.toast(e.getMessage().replaceFirst("^Exception: ", "")));
            }
        }).start();
    }
    static String fontName(String id) {
        for (String[] f : Theme.FONTS) if (f[0].equals(id)) return f[1];
        return "系统默认";
    }
    static EditText field(Main a, String label, String val, String hint) {
        EditText e = new EditText(a);
        e.setHint(label); e.setText(val);
        e.setTextColor(fg(a)); e.setHintTextColor(a.p.muted);
        e.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 13.5f);
        e.setBackground(UI.round(Screens.soft(a), 12, null, 0));
        UI.pad(e, 12, 10, 12, 10);
        return e;
    }
    static void exportData(Main a, boolean md) {
        StringBuilder sb = new StringBuilder();
        if (md) {
            sb.append("# 书忆 · 日记导出\n\n");
            for (Data.Diary d : a.store.diaries()) sb.append("## ").append(Theme.formatDate(d.date, true))
                .append(" ").append(d.time).append("\n\n").append(d.content).append("\n\n");
        } else sb.append(a.store.data.encode());
        Calendar c = Calendar.getInstance();
        String stamp = String.format(Locale.US, "%04d%02d%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
        File f = a.store.exportFile((md ? "书忆-日记-" : "书忆-备份-") + stamp + (md ? ".md" : ".json"), sb.toString());
        if (f == null) { a.toast("导出失败"); return; }
        Intent i = new Intent(Intent.ACTION_SEND);
        i.setType(md ? "text/markdown" : "application/json");
        i.putExtra(Intent.EXTRA_TEXT, sb.toString());
        a.startActivity(Intent.createChooser(i, "导出备份"));
    }
    static void fontSheet(Main a) {
        Data.Settings s = a.store.data.settings;
        LinearLayout box = UI.col(a, 0, 0, 0, 0, 0);
        box.addView(UI.txt(a, "日记字体", 19, fg(a), BOLD));
        for (String[] f : Theme.FONTS) box.addView(listRow(a, f[1] + "  ·  " + f[2],
            f[0].equals(s.font) ? "✓" : "", false, v -> {
                s.font = f[0]; a.store.persist(); a.render();
            }));
        a.sheet(box);
    }

    /* ================= 分享卡片 ================= */
    static String shareTemplate = "classic";
    static View share(Main a, String id) {
        Data.Diary d = a.store.diary(id);
        if (d == null) return empty(a, "🍃", "日记不见了", "", v -> a.close());
        List<View> chips = new ArrayList<>();
        for (String[] t : Theme.TEMPLATES) chips.add(choice(a, t[1], t[0].equals(shareTemplate), v -> {
            shareTemplate = t[0]; a.render();
        }));
        View preview = new SharePreview(a, d, shareTemplate);
        return screen(a, "分享卡片", true, java.util.Collections.singletonList(a.iconBtn( UI.I_SHARE, a.p.primaryDeep, v -> exportShare(a, d))),
            UI.margin(preview, 0, 6, 0, 14),
            section(a, "选择模板", 0),
            wrapRow(a, chips, 8),
            UI.margin(btn(a, "保存 / 分享图片", false, false, v -> exportShare(a, d)), 0, 20, 0, 0));
    }
    static class SharePreview extends View {
        final Data.Diary d; final String tpl;
        SharePreview(Main a, Data.Diary d, String tpl) {
            super(a); this.d = d; this.tpl = tpl;
            setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, UI.dp(460)));
        }
        @Override protected void onDraw(Canvas cv) {
            drawCard((Main) getContext(), cv, d, tpl, getWidth(), getHeight());
        }
    }
    static void drawCard(Main a, Canvas cv, Data.Diary d, String tpl, int w, int h) {
        boolean mono = "mono".equals(tpl);
        int bg = mono ? Color.WHITE : a.p.card;
        int ink = mono ? Color.parseColor("#222222") : fg(a);
        int accent = mono ? Color.parseColor("#444444") : a.p.primaryDeep;
        Paint pt = new Paint(Paint.ANTI_ALIAS_FLAG);
        pt.setColor(bg); cv.drawRoundRect(new android.graphics.RectF(0, 0, w, h), UI.dp(22), UI.dp(22), pt);
        float x = UI.dp(22), y = UI.dp(22), cw = w - UI.dp(44);
        if (!"minimal".equals(tpl)) {
            pt.setColor(ink); pt.setFakeBoldText(true); pt.setTextSize(UI.spPx(15));
            cv.drawText(Theme.formatDate(d.date, true), x, y + UI.dp(16), pt);
            pt.setFakeBoldText(false); pt.setColor(a.p.muted); pt.setTextSize(UI.spPx(11));
            cv.drawText("记于 " + d.time, x, y + UI.dp(34), pt);
            y += UI.dp(52);
        } else {
            pt.setTextSize(UI.spPx(20));
            cv.drawText(Theme.mood(d.mood)[2] + "  " + Theme.weather(d.weather)[2], x, y + UI.dp(22), pt);
            y += UI.dp(46);
        }
        if (!"minimal".equals(tpl) && !"letter".equals(tpl) && !d.images.isEmpty()) {
            Bitmap b = UI.bitmap(a, d.images.get(0));
            if (b != null) {
                float ph = UI.dp(146);
                float s = Math.max(cw / b.getWidth(), ph / b.getHeight());
                int dw = Math.round(b.getWidth() * s), dh = Math.round(b.getHeight() * s);
                Paint imagePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
                if (mono) {
                    android.graphics.ColorMatrix cm = new android.graphics.ColorMatrix();
                    cm.setSaturation(0);
                    imagePaint.setColorFilter(new android.graphics.ColorMatrixColorFilter(cm));
                }
                cv.save();
                cv.clipRect(x, y, x + cw, y + ph, android.graphics.Region.Op.INTERSECT);
                cv.drawBitmap(b, null, new android.graphics.RectF(x + (cw - dw) / 2, y + (ph - dh) / 2,
                    x + (cw + dw) / 2, y + (ph + dh) / 2), imagePaint);
                cv.restore();
                y += ph + UI.dp(14);
            }
        }
        pt.setColor(ink);
        pt.setTextSize(UI.spPx("minimal".equals(tpl) ? 21 : 15));
        pt.setTypeface("minimal".equals(tpl) ? Theme.font(a, "hand") : bodyFont(a));
        float lh = pt.getTextSize() * 1.8f;
        List<String> lines = new ArrayList<>();
        for (String para : d.content.split("\n")) {
            String rest = para;
            while (!rest.isEmpty()) {
                int take = pt.breakText(rest, true, cw, null);
                if (take <= 0) break;
                lines.add(rest.substring(0, take));
                rest = rest.substring(take);
            }
        }
        int maxLines = (int) Math.min(lines.size(), Math.max(0, (h - y - UI.dp(60)) / Math.max(1, lh)));
        for (int i = 0; i < maxLines; i++) {
            cv.drawText(lines.get(i), x, y + (i + 1) * lh - lh * .25f, pt);
        }
        pt.setTypeface(Typeface.DEFAULT); pt.setFakeBoldText(true); pt.setTextSize(UI.spPx(13)); pt.setColor(accent);
        cv.drawText("🌿  " + Theme.BRAND, x, h - UI.dp(22), pt);
        pt.setFakeBoldText(false); pt.setColor(a.p.muted); pt.setTextSize(UI.spPx(11));
        String tags = String.join(" ", d.tags);
        cv.drawText(tags, w - UI.dp(22) - pt.measureText(tags), h - UI.dp(22), pt);
    }
    static void exportShare(Main a, Data.Diary d) {
        try {
            int w = UI.dp(320), h = UI.dp(460);
            Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            drawCard(a, new Canvas(b), d, shareTemplate, w, h);
            File f = new File(a.getCacheDir(), "书忆-分享-" + shareTemplate + ".png");
            try (FileOutputStream os = new FileOutputStream(f)) { b.compress(Bitmap.CompressFormat.PNG, 100, os); }
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("image/png");
            i.putExtra(Intent.EXTRA_TEXT, Theme.SLOGAN);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.putExtra(Intent.EXTRA_STREAM, new Uri.Builder().scheme("content")
                .authority(a.getPackageName() + ".fileprovider")
                .appendEncodedPath(f.getAbsolutePath()).build());
            a.startActivity(Intent.createChooser(i, "分享卡片"));
        } catch (Exception e) { a.toast("生成图片失败"); }
    }

    /* ================= 弹层 ================= */
    static void paletteSheet(Main a) {
        Data.Settings s = a.store.data.settings;
        LinearLayout box = UI.col(a, 0, 0, 0, 0, 0);
        box.addView(UI.txt(a, "切换主题", 19, fg(a), BOLD));
        box.addView(UI.margin(sub(a, "选一种写日记的心情色彩"), 0, 3, 0, 10));
        for (String[] t : Theme.THEMES) {
            Theme.Palette pal = Theme.palette(t[0], s.customColors);
            LinearLayout r = listRow(a, t[1], t[0].equals(s.theme) ? "当前" : t[2], false, v -> {
                s.theme = t[0]; a.store.persist(); a.render();
            });
            TextView sw = new TextView(a);
            sw.setBackground(UI.round(pal.primary, 9, t[0].equals(s.theme) ? pal.primaryDeep : pal.soft, 2));
            sw.setText(t[0].equals(s.theme) ? "✓" : "");
            sw.setTextColor(Color.WHITE); sw.setGravity(Gravity.CENTER);
            sw.setLayoutParams(new LinearLayout.LayoutParams(UI.dp(26), UI.dp(26)));
            r.addView(sw);
            box.addView(r);
        }
        box.addView(listRow(a, "自定义配色", "自由搭配你的专属皮肤", false, v -> presetSheet(a)));
        a.sheet(box);
    }
    static void presetSheet(Main a) {
        Data.Settings s = a.store.data.settings;
        LinearLayout box = UI.col(a, 0, 0, 0, 0, 0);
        box.addView(UI.txt(a, "自定义配色", 19, fg(a), BOLD));
        for (String[] p : Theme.PRESETS) {
            box.addView(listRow(a, p[0], "", false, v -> {
                s.theme = "custom"; s.customColors.put("primary", p[1]);
                s.customColors.put("bg", p[2]); s.customColors.put("ink", p[3]);
                a.store.persist(); a.render();
            }));
        }
        a.sheet(box);
    }
    static void searchSheet(Main a) {
        EditText et = field(a, "", "", "搜索日记内容、标签、地点…");
        LinearLayout results = UI.col(a, 0, 10, 0, 0, 10);
        android.text.TextWatcher watcher = new android.text.TextWatcher() {
            public void beforeTextChanged(CharSequence s, int x, int y, int z) {}
            public void afterTextChanged(android.text.Editable s) {}
            public void onTextChanged(CharSequence s, int x, int y, int z) {
                results.removeAllViews();
                String q = s.toString().toLowerCase(Locale.US);
                int n = 0;
                for (Data.Diary d : a.store.diaries()) {
                    if (!q.isEmpty() && !(d.content.toLowerCase(Locale.US).contains(q)
                        || d.tags.toString().toLowerCase(Locale.US).contains(q)
                        || d.category.toLowerCase(Locale.US).contains(q))) continue;
                    results.addView(diaryCard(a, d));
                    if (++n >= 20) break;
                }
                if (n == 0) results.addView(sub(a, "没有找到，试试换个关键词吧"));
            }
        };
        et.addTextChangedListener(watcher);
        watcher.onTextChanged("", 0, 0, 0);
        LinearLayout box = UI.col(a, 0, 0, 0, 0, 0, et, results);
        a.sheet(box);
    }
}
