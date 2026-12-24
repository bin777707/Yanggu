package app.shuyi.journal;

import android.content.Context;
import android.content.res.Resources;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

final class UI {
    static float density;
    static final Map<String, Bitmap> cache = new HashMap<>();
    static final Handler MAIN = new Handler(Looper.getMainLooper());

    static void init(Context c) {
        ctx = c;
        DisplayMetrics m = c.getResources().getDisplayMetrics();
        density = m.density;
    }
    static int dp(float v) { return Math.round(v * (density == 0 ? 1 : density)); }
    static int spPx(float v) { return Math.round(v * (density == 0 ? 1 : density)); }

    static GradientDrawable round(int color, float radiusDp, Integer stroke, float strokeDp) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(radiusDp));
        if (stroke != null) g.setStroke(dp(strokeDp), stroke);
        return g;
    }

    static void lp(View v, float l, float t, float r, float b) {
        if (v.getLayoutParams() instanceof ViewGroup.MarginLayoutParams) {
            ViewGroup.MarginLayoutParams p = (ViewGroup.MarginLayoutParams) v.getLayoutParams();
            p.leftMargin = dp(l); p.topMargin = dp(t); p.rightMargin = dp(r); p.bottomMargin = dp(b);
        }
    }
    static void pad(View v, float l, float t, float r, float b) {
        v.setPadding(dp(l), dp(t), dp(r), dp(b));
    }
    static <T extends View> T margin(T v, float l, float t, float r, float b) {
        lp(v, l, t, r, b);
        return v;
    }

    static LinearLayout col(Context c, float padL, float padT, float padR, float padB, float gap, View... kids) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.VERTICAL);
        pad(l, padL, padT, padR, padB);
        for (View v : kids) { if (gap > 0 && l.getChildCount() > 0) lp(v, 0, gap, 0, 0); l.addView(v); }
        return l;
    }
    static LinearLayout row(Context c, float padL, float padT, float padR, float padB, float gap, View... kids) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        pad(l, padL, padT, padR, padB);
        for (View v : kids) { if (gap > 0 && l.getChildCount() > 0) lp(v, gap, 0, 0, 0); l.addView(v); }
        return l;
    }
    static View spacer(int weight) {
        View v = new View(UI.ctx);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, 1, weight);
        v.setLayoutParams(p);
        return v;
    }
    static Context ctx;

    static TextView txt(Context c, String s, float sizeSp, int color, int style, Typeface font) {
        TextView t = new TextView(c);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp);
        t.setTextColor(color);
        t.setTypeface(font == null ? Typeface.DEFAULT : font, style);
        t.setIncludeFontPadding(false);
        t.setLineSpacing(dp(2), 1f);
        return t;
    }
    static TextView txt(Context c, String s, float sizeSp, int color, int style) {
        return txt(c, s, sizeSp, color, style, null);
    }

    static View card(Context c, Theme.Palette p, float padDp, View.OnClickListener click, View... kids) {
        LinearLayout l = col(c, padDp, padDp, padDp, padDp, 0, kids);
        l.setBackground(round(p.card, 22, null, 0));
        l.setElevation(dp(4));
        if (click != null) { l.setOnClickListener(click); l.setClickable(true); }
        return l;
    }

    static TextView pill(Context c, String s, int bg, int fg, float sp, float px, float py, Typeface font) {
        TextView t = txt(c, s, sp, fg, Typeface.BOLD, font);
        t.setBackground(round(bg, 999, null, 0));
        pad(t, px, py, px, py);
        t.setGravity(Gravity.CENTER);
        return t;
    }
    static TextView pill(Context c, String s, int bg, int fg, float sp, float px, float py) {
        return pill(c, s, bg, fg, sp, px, py, null);
    }

    static View divider(Context c, int color) {
        View v = new View(c);
        v.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));
        v.setBackgroundColor(color);
        return v;
    }

    static ImageView img(Context c, String src, int wDp, int hDp, float radiusDp, int placeholder) {
        ImageView v = new ImageView(c);
        v.setScaleType(ImageView.ScaleType.CENTER_CROP);
        v.setClipToOutline(true);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
            wDp <= 0 ? ViewGroup.LayoutParams.MATCH_PARENT : dp(wDp), dp(hDp));
        v.setLayoutParams(p);
        if (radiusDp > 0) v.setOutlineProvider(new android.view.ViewOutlineProvider() {
            @Override public void getOutline(View view, android.graphics.Outline o) {
                try { o.setRoundRect(0, 0, view.getWidth(), view.getHeight(), dp(radiusDp)); }
                catch (Throwable ignored) { o.setEmpty(); }
            }
        });
        Bitmap b = bitmap(c, src);
        if (b != null) v.setImageBitmap(b);
        else v.setImageDrawable(round(placeholder != 0 ? placeholder : Color.parseColor("#EFEFEA"), radiusDp, null, 0));
        return v;
    }

    static Bitmap bitmap(Context c, String src) {
        if (src == null || src.isEmpty()) return null;
        Bitmap b = cache.get(src);
        if (b != null) return b;
        try {
            InputStream in;
            if (src.startsWith("data:image")) {
                byte[] raw = Base64.decode(src.substring(src.indexOf(',') + 1), Base64.DEFAULT);
                in = new ByteArrayInputStream(raw);
            } else {
                in = c.getAssets().open(src.startsWith("assets/") ? src.substring(7) : src);
            }
            BitmapFactory.Options opt = new BitmapFactory.Options();
            opt.inSampleSize = 2;
            b = BitmapFactory.decodeStream(in, null, opt);
            in.close();
            if (b != null && cache.size() < 40) cache.put(src, b);
            return b;
        } catch (Exception e) { return null; }
    }

    /* ---------- 简洁线性图标（原生 Canvas 绘制，不依赖任何资源包） ---------- */
    static final int I_BOOK = 1, I_CAL = 2, I_BAG = 3, I_GEAR = 4, I_EDIT = 5,
        I_SEARCH = 6, I_PALETTE = 7, I_BACK = 8, I_CHEVRON = 9, I_SPA = 10,
        I_DOTS = 11, I_MORE = 12, I_SHARE = 13, I_CHECK = 14, I_STAR = 15;

    static class IconView extends View {
        final int kind;
        int color;
        IconView(Context c, int kind, int color, float sizeDp) {
            super(c); this.kind = kind; this.color = color;
            int s = dp(sizeDp);
            setLayoutParams(new LinearLayout.LayoutParams(s, s));
        }
        @Override protected void onDraw(Canvas canvas) {
            float w = getWidth(), h = getHeight();
            Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            p.setColor(color); p.setStyle(Paint.Style.STROKE);
            p.setStrokeWidth(dp(1.9f)); p.setStrokeCap(Paint.Cap.ROUND); p.setStrokeJoin(Paint.Join.ROUND);
            float x = w * .16f, y = h * .16f, rw = w * .68f, rh = h * .68f;
            switch (kind) {
                case I_BOOK:
                    canvas.drawRoundRect(new android.graphics.RectF(x, y, rw + x, rh + y), dp(3), dp(3), p);
                    canvas.drawLine(x + rw * .28f, y, x + rw * .28f, y + rh, p);
                    canvas.drawLine(x + rw * .45f, y + rh * .33f, x + rw * .80f, y + rh * .33f, p);
                    canvas.drawLine(x + rw * .45f, y + rh * .55f, x + rw * .72f, y + rh * .55f, p);
                    break;
                case I_CAL:
                    canvas.drawRoundRect(new android.graphics.RectF(x, y + h * .08f, x + rw, y + rh * .88f), dp(3), dp(3), p);
                    canvas.drawLine(x, y + h * .30f, x + rw, y + h * .30f, p);
                    canvas.drawLine(x + rw * .25f, y, x + rw * .25f, y + h * .20f, p);
                    canvas.drawLine(x + rw * .75f, y, x + rw * .75f, y + h * .20f, p);
                    break;
                case I_BAG:
                    // 背包：顶部提手 + 圆角包身 + 前袋（替代原先像挂锁的造型）
                    Path hp = new Path();
                    hp.moveTo(x + rw * .34f, y + rh * .30f);
                    hp.lineTo(x + rw * .34f, y + rh * .12f);
                    hp.lineTo(x + rw * .66f, y + rh * .12f);
                    hp.lineTo(x + rw * .66f, y + rh * .30f);
                    canvas.drawPath(hp, p);
                    canvas.drawRoundRect(new android.graphics.RectF(x + rw * .12f, y + rh * .30f, x + rw * .88f, y + rh * .98f), dp(4), dp(4), p);
                    canvas.drawRoundRect(new android.graphics.RectF(x + rw * .28f, y + rh * .56f, x + rw * .72f, y + rh * .88f), dp(2), dp(2), p);
                    break;
                case I_GEAR:
                    canvas.drawCircle(w / 2, h / 2, rw * .22f, p);
                    canvas.drawCircle(w / 2, h / 2, rw * .44f, p);
                    for (int i = 0; i < 8; i++) {
                        double a = i * Math.PI / 4;
                        float x1 = (float) (w / 2 + Math.cos(a) * rw * .44f);
                        float y1 = (float) (h / 2 + Math.sin(a) * rw * .44f);
                        float x2 = (float) (w / 2 + Math.cos(a) * rw * .56f);
                        float y2 = (float) (h / 2 + Math.sin(a) * rw * .56f);
                        canvas.drawLine(x1, y1, x2, y2, p);
                    }
                    break;
                case I_EDIT:
                    canvas.drawLine(x + rw * .12f, y + rh * .86f, x + rw * .86f, y + rh * .12f, p);
                    canvas.drawLine(x + rw * .72f, y + rh * .04f, x + rw * .96f, y + rh * .28f, p);
                    canvas.drawLine(x + rw * .08f, y + rh * .98f, x + rw * .24f, y + rh * .92f, p);
                    break;
                case I_SEARCH:
                    canvas.drawCircle(x + rw * .42f, y + rh * .42f, rw * .36f, p);
                    canvas.drawLine(x + rw * .70f, y + rh * .70f, x + rw * .98f, y + rh * .98f, p);
                    break;
                case I_PALETTE:
                    canvas.drawCircle(w / 2, h / 2, rw * .46f, p);
                    p.setStyle(Paint.Style.FILL);
                    for (int i = 0; i < 4; i++) {
                        double a = i * Math.PI / 2 + .4;
                        canvas.drawCircle((float) (w / 2 + Math.cos(a) * rw * .22f),
                            (float) (h / 2 + Math.sin(a) * rw * .22f), dp(2.2f), p);
                    }
                    break;
                case I_BACK:
                    canvas.drawLine(x + rw * .15f, h / 2, x + rw * .9f, h / 2, p);
                    canvas.drawLine(x + rw * .45f, y + rh * .22f, x + rw * .12f, h / 2, p);
                    canvas.drawLine(x + rw * .45f, y + rh * .78f, x + rw * .12f, h / 2, p);
                    break;
                case I_CHEVRON:
                    canvas.drawLine(x + rw * .35f, y + rh * .20f, x + rw * .65f, h / 2, p);
                    canvas.drawLine(x + rw * .65f, h / 2, x + rw * .35f, y + rh * .80f, p);
                    break;
                case I_SPA:
                    p.setStyle(Paint.Style.FILL);
                    canvas.drawCircle(w / 2, h * .34f, rw * .15f, p);
                    canvas.drawCircle(w * .28f, h * .62f, rw * .13f, p);
                    canvas.drawCircle(w * .72f, h * .62f, rw * .13f, p);
                    p.setStyle(Paint.Style.STROKE);
                    canvas.drawLine(w / 2, h * .42f, w / 2, h * .88f, p);
                    break;
                case I_DOTS:
                    p.setStyle(Paint.Style.FILL);
                    canvas.drawCircle(w / 2, h * .25f, dp(2.2f), p);
                    canvas.drawCircle(w / 2, h * .5f, dp(2.2f), p);
                    canvas.drawCircle(w / 2, h * .75f, dp(2.2f), p);
                    break;
                case I_MORE:
                    p.setStyle(Paint.Style.FILL);
                    canvas.drawCircle(w * .25f, h / 2, dp(2.2f), p);
                    canvas.drawCircle(w * .5f, h / 2, dp(2.2f), p);
                    canvas.drawCircle(w * .75f, h / 2, dp(2.2f), p);
                    break;
                case I_SHARE:
                    canvas.drawLine(w / 2, h * .15f, w / 2, h * .68f, p);
                    canvas.drawLine(w * .3f, h * .35f, w / 2, h * .14f, p);
                    canvas.drawLine(w * .7f, h * .35f, w / 2, h * .14f, p);
                    canvas.drawRoundRect(new android.graphics.RectF(x, y + rh * .62f, x + rw, y + rh), dp(2), dp(2), p);
                    break;
                case I_STAR: {
                    Path sp = new Path();
                    for (int i = 0; i < 10; i++) {
                        double ang = -Math.PI / 2 + i * Math.PI / 5;
                        float rad = (i % 2 == 0) ? rw * .5f : rw * .22f;
                        float px = (float) (w / 2 + Math.cos(ang) * rad), py = (float) (h / 2 + Math.sin(ang) * rad);
                        if (i == 0) sp.moveTo(px, py); else sp.lineTo(px, py);
                    }
                    sp.close();
                    p.setStyle(Paint.Style.FILL);
                    canvas.drawPath(sp, p);
                    break;
                }
                case I_CHECK:
                    canvas.drawLine(x + rw * .18f, h / 2, x + rw * .42f, y + rh * .75f, p);
                    canvas.drawLine(x + rw * .42f, y + rh * .75f, x + rw * .85f, y + rh * .22f, p);
                    break;
            }
        }
    }
    /** 44dp 最小点击热区：图标居中，整个区域可点。 */
    static View tap(Context c, View icon, View.OnClickListener l) {
        FrameLayout f = new FrameLayout(c);
        int box = dp(44);
        f.setLayoutParams(new LinearLayout.LayoutParams(box, box));
        f.addView(icon, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        f.setClickable(true);
        f.setFocusable(true);
        f.setOnClickListener(l);
        return f;
    }
    static IconView icon(Context c, int kind, int color) { return new IconView(c, kind, color, 23); }
    static IconView icon(Context c, int kind, int color, float sizeDp) { return new IconView(c, kind, color, sizeDp); }
}
