package app.shuyi.journal;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Calendar;
import java.util.HashMap;
import java.util.Locale;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

final class Data {
    static String str(JSONObject o, String k, String def) {
        try { return o.optString(k, def); } catch (Exception e) { return def; }
    }
    static JSONArray arr(JSONObject o, String k) {
        Object v = o.opt(k);
        return v instanceof JSONArray ? (JSONArray) v : new JSONArray();
    }
    static JSONObject obj(JSONObject o, String k) {
        Object v = o.opt(k);
        return v instanceof JSONObject ? (JSONObject) v : new JSONObject();
    }
    static List<String> strList(JSONArray a) {
        List<String> out = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) out.add(a.optString(i));
        return out;
    }
    static JSONArray jsonList(List<String> l) {
        JSONArray a = new JSONArray();
        for (String s : l) a.put(s);
        return a;
    }
    static long stamp(String iso) {
        if (iso == null || iso.isEmpty()) return 0;
        String s = iso.replace('T', ' ').replaceAll("\\.\\d+Z?$", "").trim();
        String[] fmts = {"yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd HH:mm", "yyyy-MM-dd"};
        for (String f : fmts) {
            try { return new java.text.SimpleDateFormat(f, Locale.US).parse(s).getTime(); }
            catch (Exception ignored) {}
        }
        return 0;
    }

    static class Diary {
        String id = "", date = "", time = "", content = "", mood = "happy", weather = "sunny";
        String category = "日常", location = "", createdAt = "", updatedAt = "";
        boolean favorite;
        List<String> tags = new ArrayList<>(), images = new ArrayList<>();
        Diary() {}
        JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id); o.put("date", date); o.put("time", time); o.put("content", content);
                o.put("mood", mood); o.put("weather", weather); o.put("category", category);
                o.put("location", location); o.put("favorite", favorite);
                o.put("tags", jsonList(tags)); o.put("images", jsonList(images));
                o.put("createdAt", createdAt); o.put("updatedAt", updatedAt);
            } catch (Exception ignored) {}
            return o;
        }
        static Diary fromJson(JSONObject o) {
            Diary d = new Diary();
            d.id = str(o, "id", ""); d.date = str(o, "date", ""); d.time = str(o, "time", "");
            d.content = str(o, "content", ""); d.mood = str(o, "mood", "happy");
            d.weather = str(o, "weather", "sunny"); d.category = str(o, "category", "日常");
            d.location = str(o, "location", ""); d.favorite = o.optBoolean("favorite");
            d.tags = strList(arr(o, "tags")); d.images = strList(arr(o, "images"));
            d.createdAt = str(o, "createdAt", ""); d.updatedAt = str(o, "updatedAt", "");
            return d;
        }
        String sortKey() { return date + " " + time; }
    }

    static class Capsule {
        String id = "", title = "", content = "", unlockAt = "", createdAt = "";
        boolean remind = true;
        List<String> images = new ArrayList<>();
        JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id); o.put("title", title); o.put("content", content);
                o.put("unlockAt", unlockAt); o.put("createdAt", createdAt);
                o.put("remind", remind); o.put("images", jsonList(images));
            } catch (Exception ignored) {}
            return o;
        }
        static Capsule fromJson(JSONObject o) {
            Capsule c = new Capsule();
            c.id = str(o, "id", ""); c.title = str(o, "title", ""); c.content = str(o, "content", "");
            c.unlockAt = str(o, "unlockAt", ""); c.createdAt = str(o, "createdAt", "");
            c.remind = o.optBoolean("remind", true); c.images = strList(arr(o, "images"));
            return c;
        }
    }

    static class WishItem {
        String id = "", text = ""; boolean done;
        JSONObject toJson() {
            JSONObject o = new JSONObject();
            try { o.put("id", id); o.put("text", text); o.put("done", done); } catch (Exception ignored) {}
            return o;
        }
        static WishItem fromJson(JSONObject o) {
            WishItem w = new WishItem();
            w.id = str(o, "id", ""); w.text = str(o, "text", ""); w.done = o.optBoolean("done");
            return w;
        }
    }

    static class Wish {
        String id = "", title = "", emoji = "🎯", createdAt = "";
        List<WishItem> subItems = new ArrayList<>();
        JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id); o.put("title", title); o.put("emoji", emoji);
                o.put("createdAt", createdAt);
                JSONArray a = new JSONArray();
                for (WishItem s : subItems) a.put(s.toJson());
                o.put("subItems", a);
            } catch (Exception ignored) {}
            return o;
        }
        static Wish fromJson(JSONObject o) {
            Wish w = new Wish();
            w.id = str(o, "id", ""); w.title = str(o, "title", ""); w.emoji = str(o, "emoji", "🎯");
            w.createdAt = str(o, "createdAt", "");
            for (int i = 0; i < arr(o, "subItems").length(); i++)
                w.subItems.add(WishItem.fromJson(arr(o, "subItems").optJSONObject(i)));
            return w;
        }
    }

    static class Leaf {
        String id = "", text = "", author = "匿名", createdAt = "";
        boolean mine;
        List<String> responses = new ArrayList<>();
        long expiresAt;
        JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id); o.put("text", text); o.put("author", author);
                o.put("createdAt", createdAt); o.put("mine", mine);
                o.put("responses", jsonList(responses)); o.put("expiresAt", expiresAt);
            } catch (Exception ignored) {}
            return o;
        }
        static Leaf fromJson(JSONObject o) {
            Leaf l = new Leaf();
            l.id = str(o, "id", ""); l.text = str(o, "text", ""); l.author = str(o, "author", "匿名");
            l.createdAt = str(o, "createdAt", ""); l.mine = o.optBoolean("mine");
            l.responses = strList(arr(o, "responses"));
            l.expiresAt = o.optLong("expiresAt", System.currentTimeMillis() + 7L * 86400000);
            return l;
        }
    }

    static class Category {
        String id = "", name = "", color = "#7A9A72";
        JSONObject toJson() {
            JSONObject o = new JSONObject();
            try { o.put("id", id); o.put("name", name); o.put("color", color); } catch (Exception ignored) {}
            return o;
        }
        static Category fromJson(JSONObject o) {
            Category c = new Category();
            c.id = str(o, "id", ""); c.name = str(o, "name", ""); c.color = str(o, "color", "#7A9A72");
            return c;
        }
    }

    static class WebDav {
        String url = "", user = "", pass = "", file = "shuyi-journal.json", lastSync = "";
        boolean auto;
        JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("url", url); o.put("user", user); o.put("pass", pass);
                o.put("file", file); o.put("lastSync", lastSync); o.put("auto", auto);
            } catch (Exception ignored) {}
            return o;
        }
        static WebDav fromJson(JSONObject o) {
            WebDav w = new WebDav();
            w.url = str(o, "url", ""); w.user = str(o, "user", ""); w.pass = str(o, "pass", "");
            w.file = str(o, "file", "shuyi-journal.json"); w.lastSync = str(o, "lastSync", "");
            w.auto = o.optBoolean("auto");
            return w;
        }
    }

    static class Settings {
        String theme = "shuyi", font = "system", appLockPin = "", lastCategory = "日常";
        double fontSize = 1.0;
        boolean autoBackup = true;
        Map<String, String> customColors = Theme.customDefault();
        WebDav webdav = new WebDav();
        JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("theme", theme); o.put("font", font); o.put("appLockPin", appLockPin);
                o.put("lastCategory", lastCategory); o.put("fontSize", fontSize);
                o.put("autoBackup", autoBackup);
                JSONObject cc = new JSONObject();
                for (Map.Entry<String, String> en : customColors.entrySet()) cc.put(en.getKey(), en.getValue());
                o.put("customColors", cc);
                o.put("webdav", webdav.toJson());
            } catch (Exception ignored) {}
            return o;
        }
        static Settings fromJson(JSONObject o) {
            Settings s = new Settings();
            s.theme = str(o, "theme", "shuyi"); s.font = str(o, "font", "system");
            s.appLockPin = str(o, "appLockPin", ""); s.lastCategory = str(o, "lastCategory", "日常");
            s.fontSize = o.optDouble("fontSize", 1.0); s.autoBackup = o.optBoolean("autoBackup", true);
            JSONObject cc = obj(o, "customColors");
            for (String k : new String[]{"bg", "primary", "ink"}) s.customColors.put(k, str(cc, k, s.customColors.get(k)));
            s.webdav = WebDav.fromJson(obj(o, "webdav"));
            return s;
        }
    }

    static class AppData {
        List<Diary> diaries = new ArrayList<>();
        List<Capsule> capsules = new ArrayList<>();
        List<Wish> wishes = new ArrayList<>();
        List<Leaf> leaves = new ArrayList<>();
        List<Category> categories = new ArrayList<>();
        Settings settings = new Settings();
        String backupAt = "";
        JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                JSONArray a = new JSONArray(); for (Diary x : diaries) a.put(x.toJson()); o.put("diaries", a);
                a = new JSONArray(); for (Capsule x : capsules) a.put(x.toJson()); o.put("capsules", a);
                a = new JSONArray(); for (Wish x : wishes) a.put(x.toJson()); o.put("wishes", a);
                a = new JSONArray(); for (Leaf x : leaves) a.put(x.toJson()); o.put("leaves", a);
                a = new JSONArray(); for (Category x : categories) a.put(x.toJson()); o.put("categories", a);
                o.put("settings", settings.toJson()); o.put("backupAt", backupAt);
            } catch (Exception ignored) {}
            return o;
        }
        String encode() { return toJson().toString(); }
        static AppData fromJson(JSONObject o) {
            AppData d = new AppData();
            for (int i = 0; i < arr(o, "diaries").length(); i++) d.diaries.add(Diary.fromJson(arr(o, "diaries").optJSONObject(i)));
            for (int i = 0; i < arr(o, "capsules").length(); i++) d.capsules.add(Capsule.fromJson(arr(o, "capsules").optJSONObject(i)));
            for (int i = 0; i < arr(o, "wishes").length(); i++) d.wishes.add(Wish.fromJson(arr(o, "wishes").optJSONObject(i)));
            for (int i = 0; i < arr(o, "leaves").length(); i++) d.leaves.add(Leaf.fromJson(arr(o, "leaves").optJSONObject(i)));
            if (arr(o, "categories").length() == 0) d.categories = defaultCategories();
            else for (int i = 0; i < arr(o, "categories").length(); i++) d.categories.add(Category.fromJson(arr(o, "categories").optJSONObject(i)));
            d.settings = Settings.fromJson(obj(o, "settings"));
            d.backupAt = str(o, "backupAt", "");
            return d;
        }
        static List<Category> defaultCategories() {
            String[][] def = {
                {"daily", "日常", "#7A9A72"}, {"life", "生活", "#E2A48E"}, {"travel", "旅行", "#6FB1A8"},
                {"work", "工作", "#8AA6D6"}, {"study", "学习", "#B08BC4"}, {"mood", "心情", "#E8A0BF"},
                {"essay", "随笔", "#9B8EC4"},
            };
            List<Category> out = new ArrayList<>();
            for (String[] r : def) { Category c = new Category(); c.id = r[0]; c.name = r[1]; c.color = r[2]; out.add(c); }
            return out;
        }
        static AppData demo() {
            AppData d = new AppData();
            d.categories = defaultCategories();
            java.util.Calendar now = java.util.Calendar.getInstance();
            String[] day = new String[3];
            String[] iso = new String[3];
            for (int k = 0; k < 3; k++) {
                int delta = k == 0 ? -1 : k == 1 ? 0 : -4;
                java.util.Calendar c = java.util.Calendar.getInstance();
                c.add(java.util.Calendar.DAY_OF_MONTH, delta);
                day[k] = Theme.dayKey(c);
                iso[k] = day[k] + "T" + (k == 2 ? "20:18" : k == 1 ? "12:50" : "12:51") + ":00";
            }
            Diary a = new Diary();
            a.id = "demo_1"; a.date = day[0]; a.time = "12:51"; a.mood = "happy"; a.weather = "sunny";
            a.category = "生活"; a.location = "湖畔步道"; a.tags.add("散步"); a.tags.add("晚风");
            a.content = "傍晚吹着晚风散步，路边的树影子软软的。\n没有繁杂琐事的一天，安安静静属于自己。把落日和影子都收进今天的小口袋里，慢慢走，慢慢看，风也温柔。";
            a.images.add("demo-sunset.jpg"); a.images.add("demo-sunset.jpg");
            a.createdAt = iso[0]; a.updatedAt = iso[0];
            d.diaries.add(a);
            Diary b = new Diary();
            b.id = "demo_2"; b.date = day[1]; b.time = "12:50"; b.mood = "happy"; b.weather = "cloudy";
            b.category = "日常"; b.location = "窗边"; b.favorite = true; b.tags.add("冷饮"); b.tags.add("音乐");
            b.content = "买到喜欢的冷饮，耳机里循环喜欢的歌。\n生活的幸福感，从来都是这些不起眼的小事拼凑起来的。\n把所有温柔小事都记在这里，慢慢收藏。";
            b.images.add("demo-drink.jpg"); b.createdAt = iso[1]; b.updatedAt = iso[1];
            d.diaries.add(b);
            Diary c = new Diary();
            c.id = "demo_3"; c.date = day[2]; c.time = "20:18"; c.mood = "calm"; c.weather = "rainy";
            c.category = "生活"; c.location = "家里"; c.tags.add("雨天"); c.tags.add("独处");
            c.content = "窗外下起细细的雨，泡了一杯热茶，翻几页旧书。\n不赶时间，也不急着成为谁，只是安静地听雨声落在玻璃上，心里慢慢松了下来。";
            c.images.add("demo-rain.jpg"); c.createdAt = iso[2]; c.updatedAt = iso[2];
            d.diaries.add(c);
            Capsule cap = new Capsule();
            cap.id = "cap_1"; cap.title = "写给明年今天的自己";
            cap.content = "希望你依然愿意为小小的日落停留，依然保留写日记的习惯。";
            cap.createdAt = iso[1];
            java.util.Calendar u = java.util.Calendar.getInstance(); u.add(java.util.Calendar.DAY_OF_MONTH, 180);
            cap.unlockAt = Theme.dayKey(u);
            d.capsules.add(cap);
            Capsule cap2 = new Capsule();
            cap2.id = "cap_2"; cap2.title = "那年夏天"; cap2.content = "等考完试，想把这些天的心情和晚自习的风都封存起来。";
            cap2.createdAt = iso[0];
            java.util.Calendar u2 = java.util.Calendar.getInstance(); u2.add(java.util.Calendar.DAY_OF_MONTH, 365);
            cap2.unlockAt = Theme.dayKey(u2);
            d.capsules.add(cap2);
            Wish w = new Wish(); w.id = "wish_1"; w.title = "旅行清单"; w.emoji = "🧳"; w.createdAt = iso[1];
            for (String t : new String[]{"去三个没去过的地方", "去大理发呆", "看一次海边日出"}) {
                WishItem wi = new WishItem(); wi.id = Theme.uid("s"); wi.text = t; w.subItems.add(wi);
            }
            d.wishes.add(w);
            Wish w2 = new Wish(); w2.id = "wish_2"; w2.title = "🎯 生活目标"; w2.emoji = "🎯"; w2.createdAt = iso[1];
            String[] titles = {"5 公里跑进 30 分", "学做 10 道菜", "读完 20 本书"};
            for (int i = 0; i < titles.length; i++) {
                WishItem wi = new WishItem(); wi.id = Theme.uid("s"); wi.text = titles[i]; wi.done = i < 2; w2.subItems.add(wi);
            }
            d.wishes.add(w2);
            Leaf l = new Leaf(); l.id = "leaf_1";
            l.text = "今天一个人看了场电影，散场的时候天刚好黑下来，忽然觉得也挺自在的。";
            l.createdAt = iso[2]; l.responses.add("抱抱你 🌿"); l.responses.add("今天也辛苦了");
            l.expiresAt = System.currentTimeMillis() + 6L * 86400000;
            d.leaves.add(l);
            Leaf l2 = new Leaf(); l2.id = "leaf_2"; l2.author = "我"; l2.mine = true;
            l2.text = "希望明年这个时候，我已经能坦然地和自己相处了。";
            l2.createdAt = iso[1]; l2.responses.add("会好起来的");
            l2.expiresAt = System.currentTimeMillis() + 7L * 86400000;
            d.leaves.add(l2);
            return d;
        }
    }

    static class Store {
        AppData data = AppData.demo();
        String backupInfo = "";
        private final File mainFile, backupFile;
        private long lastBackup;

        static String readText(File f) throws Exception {
            java.io.FileInputStream in = new java.io.FileInputStream(f);
            try (java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream()) {
                byte[] b = new byte[8192]; int n;
                while ((n = in.read(b)) > 0) bo.write(b, 0, n);
                in.close();
                return new String(bo.toByteArray(), StandardCharsets.UTF_8);
            }
        }
        static void writeText(File f, String s) throws Exception {
            try (FileOutputStream out = new FileOutputStream(f)) {
                out.write(s.getBytes(StandardCharsets.UTF_8));
            }
        }
        Store(Context c) {
            File dir = c.getFilesDir();
            mainFile = new File(dir, "shuyi_journal.json");
            backupFile = new File(dir, "shuyi_backup.json");
            load();
        }
        private void load() {
            try {
                if (mainFile.exists()) {
                    data = AppData.fromJson(new JSONObject(readText(mainFile)));
                } else { data = AppData.demo(); persist(); }
                if (backupFile.exists()) {
                    JSONObject b = new JSONObject(readText(backupFile));
                    backupInfo = str(b, "backupAt", "").replace('T', ' ').substring(0, Math.min(16, str(b, "backupAt", "").length()))
                        + " · " + arr(b, "diaries").length() + " 篇";
                }
            } catch (Exception e) { data = AppData.demo(); }
        }
        void persist() {
            try (FileOutputStream out = new FileOutputStream(mainFile)) {
                out.write(data.encode().getBytes(StandardCharsets.UTF_8));
                autoBackup();
            } catch (Exception ignored) {}
        }
        boolean backup() {
            try {
                data.backupAt = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US).format(new java.util.Date());
                writeText(backupFile, data.encode());
                backupInfo = data.backupAt.replace('T', ' ').substring(0, 16) + " · " + data.diaries.size() + " 篇";
                lastBackup = System.currentTimeMillis();
                return true;
            } catch (Exception e) { return false; }
        }
        void autoBackup() {
            if (!data.settings.autoBackup) return;
            if (lastBackup > 0 && System.currentTimeMillis() - lastBackup < 45000) return;
            backup();
        }
        int restoreBackup() throws Exception {
            data = AppData.fromJson(new JSONObject(readText(backupFile)));
            persist();
            return data.diaries.size();
        }
        List<Diary> diaries() {
            List<Diary> l = new ArrayList<>(data.diaries);
            Collections.sort(l, (x, y) -> y.sortKey().compareTo(x.sortKey()));
            return l;
        }
        Diary diary(String id) {
            for (Diary d : data.diaries) if (d.id.equals(id)) return d;
            return null;
        }
        void saveDiary(Diary d) {
            String now = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US).format(new java.util.Date());
            d.updatedAt = now;
            if (d.id.isEmpty()) { d.id = Theme.uid("d"); d.createdAt = now; data.diaries.add(d); }
            else for (int i = 0; i < data.diaries.size(); i++)
                if (data.diaries.get(i).id.equals(d.id)) { data.diaries.set(i, d); return; }
            persist();
        }
        void deleteDiary(String id) {
            data.diaries.removeIf(d -> d.id.equals(id)); persist();
        }
        void saveCapsule(Capsule c) {
            if (c.id.isEmpty()) c.id = Theme.uid("cap"); else data.capsules.removeIf(x -> x.id.equals(c.id));
            data.capsules.add(c); persist();
        }
        void saveWish(Wish w) {
            if (w.id.isEmpty()) w.id = Theme.uid("wish"); else data.wishes.removeIf(x -> x.id.equals(w.id));
            data.wishes.add(w); persist();
        }
        void saveLeaf(Leaf l) { data.leaves.add(0, l); persist(); }
        int streakDays() {
            java.util.Set<String> days = new java.util.HashSet<>();
            for (Diary d : data.diaries) days.add(d.date);
            Calendar c = Calendar.getInstance();
            String key = Theme.dayKey(c);
            if (!days.contains(key)) { c.add(Calendar.DAY_OF_MONTH, -1); key = Theme.dayKey(c); }
            int n = 0;
            while (days.contains(key)) {
                n++; c.add(Calendar.DAY_OF_MONTH, -1); key = Theme.dayKey(c);
            }
            return n;
        }
        int[] applyRemote(AppData remote) {
            Map<String, Diary> map = new LinkedHashMap<>();
            for (Diary d : data.diaries) map.put(d.id, d);
            int added = 0, updated = 0;
            for (Diary r : remote.diaries) {
                Diary cur = map.get(r.id);
                if (cur == null) { map.put(r.id, r); added++; }
                else if (Data.stamp(r.updatedAt) > Data.stamp(cur.updatedAt)) { map.put(r.id, r); updated++; }
            }
            data.diaries = new ArrayList<>(map.values());
            Map<String, Capsule> cp = new LinkedHashMap<>();
            for (Capsule c : data.capsules) cp.put(c.id, c);
            for (Capsule r : remote.capsules) if (!cp.containsKey(r.id)) { cp.put(r.id, r); added++; }
            data.capsules = new ArrayList<>(cp.values());
            Map<String, Wish> wp = new LinkedHashMap<>();
            for (Wish w : data.wishes) wp.put(w.id, w);
            for (Wish r : remote.wishes) if (!wp.containsKey(r.id)) { wp.put(r.id, r); added++; }
            data.wishes = new ArrayList<>(wp.values());
            persist();
            return new int[]{added, updated};
        }
        File exportFile(String name, String content) {
            try {
                File f = new File(mainFile.getParentFile(), name);
                writeText(f, content);
                return f;
            } catch (Exception e) { return null; }
        }
    }
}
