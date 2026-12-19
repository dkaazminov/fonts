package ru.harrier.launcher;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.view.MotionEvent;
import android.view.View;

import org.json.JSONObject;

import java.util.Locale;

/**
 * Своя панель климата поверх штатной (только показ). Рисуется одним View на Canvas,
 * без WebView и картинок: почти не тратит память (важно при 1 ГБ ОЗУ).
 * Полностью непрозрачная, чтобы штатная панель под ней не просвечивала.
 */
final class ClimatePanelView extends View {

    private static final int BG = 0xFF07080A, CARD = 0xFF15181D, LINE = 0x14FFFFFF;
    private static final int TEXT = 0xFFECEEF1, TEXT2 = 0xFF8D929A, TEXT3 = 0xFF4B5058;
    private static final int ACCENT = 0xFF3FA2FF, ACCENT_BG = 0x263FA2FF, WARM = 0xFFFF8A3D, WARM_BG = 0x24FF8A3D, OFF_BG = 0xFF1F2329;

    private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF r = new RectF();
    private final float d;
    private JSONObject s = new JSONObject();

    ClimatePanelView(Context ctx) {
        super(ctx);
        d = ctx.getResources().getDisplayMetrics().density;
        p.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
    }

    void setState(JSONObject st) {
        s = st == null ? new JSONObject() : st;
        invalidate();
    }

    /** Касания забираем себе: под панелью штатные кнопки, случайно нажимать их не нужно. */
    @Override
    public boolean onTouchEvent(MotionEvent e) { return true; }

    private Boolean bool(String k) { return s.has(k) && !s.isNull(k) ? s.optBoolean(k) : null; }

    @Override
    protected void onDraw(Canvas c) {
        float w = getWidth(), h = getHeight();
        c.drawColor(BG);
        float pad = Math.min(10 * d, h * 0.06f);
        r.set(pad, pad, w - pad, h - pad);
        p.setStyle(Paint.Style.FILL);
        p.setColor(CARD);
        float rad = Math.min(22 * d, h * 0.16f);
        c.drawRoundRect(r, rad, rad, p);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(1);
        p.setColor(LINE);
        c.drawRoundRect(r, rad, rad, p);
        p.setStyle(Paint.Style.FILL);

        boolean off = Boolean.FALSE.equals(bool("power"));
        float ih = r.height(), x0 = r.left + ih * 0.28f;

        // температура: одна (Harrier — однозонный климат)
        String t = temp();
        p.setTextSize(ih * 0.46f);
        p.setColor(off ? TEXT3 : TEXT);
        float base = r.centerY() + ih * 0.16f;
        c.drawText(t, x0, base, p);
        float tw = p.measureText(t);
        if (t.matches("[0-9,]+")) {
            p.setTextSize(ih * 0.13f);
            p.setColor(TEXT2);
            c.drawText("°C", x0 + tw + ih * 0.04f, base - ih * 0.25f, p);
            tw += ih * 0.22f;
        }
        if (off) {
            p.setTextSize(ih * 0.12f);
            p.setColor(TEXT2);
            c.drawText("ВЫКЛ", x0, base + ih * 0.2f, p);
        }

        // разделитель
        float sx = x0 + tw + ih * 0.3f;
        p.setColor(LINE);
        c.drawRect(sx, r.top + ih * 0.22f, sx + Math.max(1, d), r.bottom - ih * 0.22f, p);

        // кнопки-индикаторы: верхний ряд
        float cx = sx + ih * 0.28f, rowH = ih * 0.27f, y1 = r.top + ih * 0.17f;
        cx = chip(c, cx, y1, rowH, "AUTO", bool("auto"), false);
        cx = chip(c, cx, y1, rowH, "A/C", bool("ac"), false);
        cx = chip(c, cx, y1, rowH, "MAX", bool("max"), true);
        cx = chip(c, cx, y1, rowH, "ЗАДНЕЕ", bool("rear"), true);
        Boolean rc = bool("recirc");
        if (rc != null) chip(c, cx, y1, rowH, rc ? "САЛОН ⟲" : "УЛИЦА ⇢", Boolean.TRUE, false);

        // нижний ряд: режим обдува и вентилятор
        float y2 = r.bottom - ih * 0.17f - rowH;
        float mx = sx + ih * 0.28f;
        String mode = mode(s.optString("mode", ""));
        if (!mode.isEmpty()) {
            p.setTextSize(rowH * 0.5f);
            p.setColor(TEXT2);
            c.drawText(mode, mx, y2 + rowH * 0.68f, p);
            mx += p.measureText(mode) + ih * 0.35f;
        }
        if (s.has("fan") && !s.isNull("fan")) {
            int fan = s.optInt("fan");
            float bw = rowH * 0.32f, gap = rowH * 0.16f;
            for (int i = 1; i <= 7; i++) {
                float bh = rowH * (0.35f + i * 0.09f);
                r.set(mx, y2 + rowH - bh, mx + bw, y2 + rowH);
                p.setColor(!off && i <= fan ? ACCENT : OFF_BG);
                c.drawRoundRect(r, bw / 2, bw / 2, p);
                mx += bw + gap;
            }
            p.setTextSize(rowH * 0.6f);
            p.setColor(TEXT);
            c.drawText(String.valueOf(fan), mx + gap, y2 + rowH * 0.8f, p);
        }
    }

    /** Таблетка-индикатор; null — прошивка не отдаёт, не рисуем. */
    private float chip(Canvas c, float x, float y, float hh, String label, Boolean on, boolean warm) {
        if (on == null) return x;
        p.setTextSize(hh * 0.46f);
        p.setFakeBoldText(true);
        float tw = p.measureText(label), cw = tw + hh * 0.9f;
        r.set(x, y, x + cw, y + hh);
        p.setColor(on ? (warm ? WARM_BG : ACCENT_BG) : OFF_BG);
        c.drawRoundRect(r, hh / 2, hh / 2, p);
        p.setColor(on ? (warm ? WARM : ACCENT) : TEXT3);
        c.drawText(label, x + hh * 0.45f, y + hh * 0.66f, p);
        p.setFakeBoldText(false);
        return x + cw + hh * 0.28f;
    }

    private String temp() {
        if (!s.has("tempL") || s.isNull("tempL")) return "--";
        double v = s.optDouble("tempL");
        if (v <= 17.5) return "LO";
        if (v >= 32.5) return "HI";
        return String.format(Locale.ROOT, "%.1f", v).replace('.', ',');
    }

    private static String mode(String m) {
        switch (m) {
            case "face": return "Лицо";
            case "bilevel": return "Лицо + ноги";
            case "feet": return "Ноги";
            case "feetdef": return "Ноги + стекло";
            case "def": return "Стекло";
            default: return "";
        }
    }
}
