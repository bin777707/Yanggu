package app.shuyi.journal;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;

import java.util.Calendar;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

final class Theme {
    static final String BRAND = "书忆";
    static final String SLOGAN = "🌿 书忆 · 提笔留念";

    static final int MUTED = Color.parseColor("#8A908A");
    static final int DANGER = Color.parseColor("#E25454");
    static final int MINT = Color.parseColor("#7A9A72");
    static final int MINT_DEEP = Color.parseColor("#5D7A68");
    static final int INK = Color.parseColor("#2B3A29");

    static final String[][] THEMES = {
        {"shuyi", "青纸墨绿", "草木香气，温和治愈 (推荐)", "#FBF9F5", "#FFFFFF", "#7A9A72", "#5D7A68", "#E2E7E2", "#4CB050", "#2B3A29"},
        {"autumn", "暮秋暖橙", "暖阳晚霞，温馨惬意", "#FCF7F2", "#FFFFFF", "#E2A48E", "#D48265", "#F7EBDD", "#E2A48E", "#3D2C2A"},
        {"night", "深墨夜鸮", "月下蝉鸣，深夜静谧", "#161A18", "#202622", "#6E947B", "#9CB597", "#2A332D", "#9CB597", "#E2E7E2"},
        {"pure", "极简素白", "纯净无杂，白纸黑字", "#F7F7F7", "#FFFFFF", "#333333", "#111111", "#EBEBEB", "#333333", "#111111"},
        {"mist", "雨后青雾", "安静清透，适合慢慢写", "#F4F8F7", "#FFFFFF", "#6E9A96", "#4E7874", "#E3F0EE", "#4CB09C", "#263A38"},
    };
    static final String[][] PRESETS = {
        {"🌸 樱花粉", "#E8A0BF", "#FDF6FA", "#4A3038"},
        {"🌿 薄荷青", "#6BAF8D", "#F2F9F5", "#2A4034"},
        {"💜 薰衣草", "#9B8EC4", "#F8F6FC", "#36304A"},
        {"🌊 海盐蓝", "#7BA8C9", "#F4F9FC", "#2D3D4A"},
    };
    static final String[][] FONTS = {
        {"system", "系统默认", "清晰易读，适合长文"},
        {"song", "宋体", "端庄清雅，书卷气息"},
        {"hand", "行楷手写", "温柔手写，提笔留念"},
        {"cute", "可爱圆体", "圆润可爱，活泼手账"},
        {"yuan", "清新圆体", "轻盈清雅，信纸风格"},
        {"grass", "草书", "挥洒写意，随性记录"},
    };
    static final String[][] TEMPLATES = {
        {"classic", "经典", "日期、图片、正文、标签、品牌"},
        {"minimal", "极简", "纯文字大字，适合分享一句心得"},
        {"letter", "书信", "仿信纸风格，正文居中"},
        {"scrap", "手账", "活泼手账，心情天气置顶"},
        {"mono", "黑白", "黑白极简，图片自动转灰"},
    };
    static final String[][] MOODS = {
        {"ecstasy", "狂喜", "🤩", "#F1A80B", "5", "这个月你能量满满！记得分享快乐给身边的人 ✨"},
        {"happy", "开心", "😊", "#4CB050", "4", "这个月心情不错，保持这份好心情继续前行 ☀️"},
        {"calm", "平静", "😌", "#2196F3", "3", "这个月内心平静安详，享受这份宁静时光 🌿"},
        {"gloomy", "阴郁", "😞", "#9C28B1", "2", "这个月有些小情绪，不妨出去走走散散心 🌥️"},
        {"sad", "难过", "😢", "#E91E63", "1", "这个月辛苦了，给自己一个温暖的拥抱 🌧️"},
    };
    static final String[][] WEATHERS = {
        {"sunny", "晴天", "☀️"}, {"cloudy", "阴天", "☁️"}, {"rainy", "雨天", "🌧️"},
        {"snowy", "雪天", "❄️"}, {"windy", "有风", "🍃"},
    };
    static final String[] WEEK = {"周日", "周一", "周二", "周三", "周四", "周五", "周六"};

    static class Palette {
        int bg, card, primary, primaryDeep, soft, dot, ink, muted;
        boolean dark;
        String name, desc, id;
    }

    static Palette palette(String id, Map<String, String> custom) {
        Palette p = new Palette();
        p.id = id;
        if ("custom".equals(id)) {
            p.name = "自定义配色"; p.desc = "自由搭配你的专属皮肤";
            p.primary = parse(custom.get("primary"), "#7A9A72");
            p.bg = parse(custom.get("bg"), "#FBF9F5");
            p.ink = parse(custom.get("ink"), "#2B3A29");
            p.card = isDark(p.bg) ? Color.parseColor("#202622") : Color.WHITE;
            p.primaryDeep = mix(p.primary, Color.parseColor("#263326"), .25f);
            p.soft = mix(p.primary, Color.WHITE, .86f);
            p.dot = p.primary;
            p.muted = MUTED;
            p.dark = isDark(p.bg);
            return p;
        }
        String[] row = THEMES[0];
        for (String[] r : THEMES) if (r[0].equals(id)) row = r;
        p.name = row[1]; p.desc = row[2];
        p.bg = Color.parseColor(row[3]); p.card = Color.parseColor(row[4]);
        p.primary = Color.parseColor(row[5]); p.primaryDeep = Color.parseColor(row[6]);
        p.soft = Color.parseColor(row[7]); p.dot = Color.parseColor(row[8]);
        p.ink = Color.parseColor(row[9]);
        p.muted = p.dark ? Color.parseColor("#8C958E") : MUTED;
        p.dark = "night".equals(id);
        return p;
    }

    static int parse(String hex, String def) {
        try { return Color.parseColor(hex == null || hex.length() != 7 ? def : hex); }
        catch (Exception e) { return Color.parseColor(def); }
    }
    static String hex(int c) {
        return String.format(Locale.US, "#%02X%02X%02X", Color.red(c), Color.green(c), Color.blue(c));
    }
    static int mix(int a, int b, float ratio) {
        return Color.rgb(
            Math.round(Color.red(a) * (1 - ratio) + Color.red(b) * ratio),
            Math.round(Color.green(a) * (1 - ratio) + Color.green(b) * ratio),
            Math.round(Color.blue(a) * (1 - ratio) + Color.blue(b) * ratio));
    }
    static boolean isDark(int c) {
        return (0.299 * Color.red(c) + 0.587 * Color.green(c) + 0.114 * Color.blue(c)) / 255 < .35;
    }

    static String[] mood(String id) {
        for (String[] m : MOODS) if (m[0].equals(id)) return m;
        return MOODS[1];
    }
    static String[] weather(String id) {
        for (String[] w : WEATHERS) if (w[0].equals(id)) return w;
        return WEATHERS[1];
    }
    static String fontFile(String id) {
        switch (id) {
            case "song": return "";
            case "hand": return "fonts/MaShanZheng-Regular.ttf";
            case "cute": return "fonts/ZCOOLKuaiLe-Regular.ttf";
            case "yuan": return "fonts/ZCOOLXiaoWei-Regular.ttf";
            case "grass": return "fonts/LongCang-Regular.ttf";
            default: return "";
        }
    }
    static Typeface font(Context c, String id) {
        String f = fontFile(id);
        if (f.isEmpty()) return "song".equals(id) ? Typeface.SERIF : Typeface.DEFAULT;
        try { return Typeface.createFromAsset(c.getAssets(), f); }
        catch (Throwable e) { return Typeface.DEFAULT; }
    }
    static int charCount(String s) {
        int n = 0;
        for (int i = 0; i < s.length(); i++) if (!Character.isWhitespace(s.charAt(i))) n++;
        return n;
    }
    static String dayKey(Calendar c) {
        return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR),
            c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }
    static Calendar parseDay(String key) {
        Calendar c = Calendar.getInstance();
        try {
            String[] p = key.split("-");
            c.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]), 0, 0, 0);
        } catch (Exception e) {}
        return c;
    }
    static String formatDate(String key, boolean week) {
        Calendar c = parseDay(key);
        String s = c.get(Calendar.YEAR) + "年 " + (c.get(Calendar.MONTH) + 1) + "月" + c.get(Calendar.DAY_OF_MONTH) + "日";
        return week ? s + " · " + WEEK[c.get(Calendar.DAY_OF_WEEK) - 1] : s;
    }
    static String timeNow() {
        Calendar c = Calendar.getInstance();
        return String.format(Locale.US, "%02d:%02d", c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE));
    }
    static String uid(String prefix) {
        return prefix + "_" + Long.toString(System.currentTimeMillis(), 36)
            + "_" + Integer.toHexString((int) (System.nanoTime() & 0x7fffffff));
    }
    static String relTime(String iso) {
        try {
            java.text.SimpleDateFormat fmt = new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US);
            long t = fmt.parse(iso.replace('T', ' ').replaceAll("\\.\\d+Z?$", "")).getTime();
            if (t <= 0) return "刚刚";
            long min = (System.currentTimeMillis() - t) / 60000;
            if (min < 1) return "刚刚";
            if (min < 60) return min + "分钟前";
            if (min < 1440) return (min / 60) + "小时前";
            if (min < 43200) return (min / 1440) + "天前";
            return formatDate(dayKey(new java.util.Date(t)), false);
        } catch (Exception e) { return "刚刚"; }
    }
    static String dayKey(java.util.Date d) {
        Calendar c = Calendar.getInstance(); c.setTime(d);
        return dayKey(c);
    }
    static String polish(String input) {
        String t = input.trim();
        if (t.isEmpty()) return t;
        t = t.replaceAll("\\s*,\\s*", "，");
        if (!t.matches(".*[。！？.!?]$")) t += "。";
        return t;
    }
    static Map<String, String> customDefault() {
        Map<String, String> m = new HashMap<>();
        m.put("bg", "#FBF9F5"); m.put("primary", "#7A9A72"); m.put("ink", "#2B3A29");
        return m;
    }
}
