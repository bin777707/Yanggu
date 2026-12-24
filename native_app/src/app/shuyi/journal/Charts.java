package app.shuyi.journal;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;
import android.widget.LinearLayout;

import java.util.List;
import java.util.Map;

final class Charts {
    static class DonutView extends View {
        final Map<String, Integer> counts;
        final int total;
        DonutView(Context c, Map<String, Integer> counts, int total) {
            super(c); this.counts = counts; this.total = total;
            int s = UI.dp(138);
            setLayoutParams(new LinearLayout.LayoutParams(s, s));
        }
        @Override protected void onDraw(Canvas cv) {
            float cx = getWidth() / 2f, cy = getHeight() / 2f;
            float r = Math.min(cx, cy) - UI.dp(5), sw = UI.dp(26);
            Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(sw);
            RectF box = new RectF(cx - r + sw / 2, cy - r + sw / 2, cx + r - sw / 2, cy + r - sw / 2);
            if (total == 0) { p.setColor(Color.parseColor("#EDEFEA")); cv.drawArc(box, 0, 360, false, p); return; }
            float start = -90;
            Paint tp = new Paint(Paint.ANTI_ALIAS_FLAG);
            tp.setColor(Color.WHITE); tp.setTextSize(UI.spPx(11)); tp.setFakeBoldText(true);
            for (String[] m : Theme.MOODS) {
                int n = counts.containsKey(m[0]) ? counts.get(m[0]) : 0;
                if (n == 0) continue;
                float sweep = 360f * n / total;
                p.setColor(Color.parseColor(m[3]));
                cv.drawArc(box, start, sweep, false, p);
                if (n * 1f / total >= .15f) {
                    double mid = Math.toRadians(start + sweep / 2);
                    float tx = cx + (float) (Math.cos(mid) * (r - sw / 2));
                    float ty = cy + (float) (Math.sin(mid) * (r - sw / 2));
                    String label = Math.round(n * 100f / total) + "%";
                    float w = tp.measureText(label);
                    cv.drawText(label, tx - w / 2, ty + UI.dp(4), tp);
                }
                start += sweep;
            }
        }
    }

    static class TrendView extends View {
        final List<Double> values;
        final List<String> labels;
        TrendView(Context c, List<Double> values, List<String> labels) {
            super(c); this.values = values; this.labels = labels;
            setLayoutParams(new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, UI.dp(190)));
        }
        @Override protected void onDraw(Canvas cv) {
            int w = getWidth(), h = getHeight();
            float l = UI.dp(40), r = UI.dp(12), t = UI.dp(12), b = UI.dp(26);
            float pw = w - l - r, ph = h - t - b;
            Paint grid = new Paint(Paint.ANTI_ALIAS_FLAG); grid.setColor(Color.parseColor("#EFEFEA")); grid.setStrokeWidth(1);
            Paint lab = new Paint(Paint.ANTI_ALIAS_FLAG); lab.setColor(Color.parseColor("#8A908A")); lab.setTextSize(UI.spPx(10.5f));
            String[] ys = {"狂喜", "开心", "平静", "阴郁", "难过"};
            for (int i = 0; i < 5; i++) {
                float y = t + ph * i / 4;
                cv.drawLine(l, y, w - r, y, grid);
                cv.drawText(ys[i], 0, y + UI.dp(4), lab);
            }
            if (values.size() < 2) return;
            float[] xs = new float[values.size()], ys2 = new float[values.size()];
            for (int i = 0; i < values.size(); i++) {
                xs[i] = l + pw * i / (values.size() - 1);
                ys2[i] = t + (float) ((5 - values.get(i)) / 4 * ph);
            }
            Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG); fill.setColor(Color.parseColor("#237A9A72"));
            android.graphics.Path fp = new android.graphics.Path();
            fp.moveTo(xs[0], t + ph);
            for (int i = 0; i < xs.length; i++) fp.lineTo(xs[i], ys2[i]);
            fp.lineTo(xs[xs.length - 1], t + ph); fp.close();
            cv.drawPath(fp, fill);
            Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
            line.setColor(Color.parseColor("#7A9A72")); line.setStrokeWidth(UI.dp(2.5f));
            line.setStyle(Paint.Style.STROKE); line.setStrokeJoin(Paint.Join.ROUND);
            for (int i = 1; i < xs.length; i++) cv.drawLine(xs[i - 1], ys2[i - 1], xs[i], ys2[i], line);
            Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG); dot.setColor(Color.WHITE);
            Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG); ring.setColor(Color.parseColor("#7A9A72"));
            ring.setStyle(Paint.Style.STROKE); ring.setStrokeWidth(UI.dp(2.4f));
            int step = Math.max(1, (int) Math.ceil(xs.length / 5.0));
            for (int i = 0; i < xs.length; i++) {
                cv.drawCircle(xs[i], ys2[i], UI.dp(5.5f), dot);
                cv.drawCircle(xs[i], ys2[i], UI.dp(5.5f), ring);
                if ((i % step == 0 || i == xs.length - 1) && i < labels.size())
                    cv.drawText(labels.get(i), xs[i] - lab.measureText(labels.get(i)) / 2, h - UI.dp(7), lab);
            }
        }
    }
}
