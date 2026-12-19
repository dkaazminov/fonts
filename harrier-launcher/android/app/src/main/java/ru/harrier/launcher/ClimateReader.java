package ru.harrier.launcher;

import android.accessibilityservice.AccessibilityService;
import android.content.ComponentName;
import android.content.Context;
import android.graphics.Rect;
import android.provider.Settings;
import android.text.TextUtils;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Климат с CAN-декодера — ТОЛЬКО ЧТЕНИЕ.
 *
 * Декодер подключён к штатной программе прошивки, и она показывает всплывающую панель
 * климата (температура, AUTO, A/C, DUAL…), когда крутят ручки. Эта служба «Спец. возможностей»
 * читает текст с той панели и передаёт значения лаунчеру. Она ничего не нажимает
 * и не отправляет в автомобиль: в конфигурации нет canPerformGestures, а
 * performAction здесь не вызывается.
 *
 * Последний «снимок» панели (тексты, id элементов) попадает в отчёт «Магнитола»,
 * чтобы по нему можно было уточнить разбор под конкретную прошивку.
 */
public class ClimateReader extends AccessibilityService {

    public interface Listener { void onClimate(String json); }

    private static volatile Listener listener;
    private static volatile String lastState = null;
    private static volatile String lastDump = null;
    private static volatile String lastKey = null;
    private static volatile String learnedPkg = null;
    private static volatile boolean running = false;

    private long lastScanAt;

    private static final Pattern TEMP = Pattern.compile(
            "^\\s*(LO|HI|LOW|HIGH|\\d{2}(?:[.,]\\d)?)\\s*(?:°\\s*C?|℃|C)?\\s*$", Pattern.CASE_INSENSITIVE);
    private static final Pattern KEYWORD = Pattern.compile(
            "^(AUTO|A/?C|DUAL|POWER|OFF|ON|MAX|REAR|FRONT|ECO|SYNC|RECIRC|°C|℃)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern FAN_ID = Pattern.compile("fan|wind|blow|speed|level|feng", Pattern.CASE_INSENSITIVE);

    static void setListener(Listener l) { listener = l; }

    static String state() { return lastState; }

    static String dump() { return lastDump; }

    /** Включена ли служба в «Спец. возможностях». */
    static boolean enabled(Context ctx) {
        try {
            String list = Settings.Secure.getString(ctx.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
            if (list == null) return false;
            String me = new ComponentName(ctx, ClimateReader.class).flattenToString();
            String meShort = new ComponentName(ctx, ClimateReader.class).flattenToShortString();
            for (String s : list.split(":")) if (s.equalsIgnoreCase(me) || s.equalsIgnoreCase(meShort)) return true;
        } catch (Exception ignored) { }
        return false;
    }

    static boolean running() { return running; }

    @Override
    protected void onServiceConnected() { running = true; }

    @Override
    public boolean onUnbind(android.content.Intent intent) { running = false; return super.onUnbind(intent); }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent e) {
        if (e == null) return;
        CharSequence pkg = e.getPackageName();
        if (pkg == null || getPackageName().contentEquals(pkg)) return;
        long now = System.currentTimeMillis();
        if (now - lastScanAt < 200) return;          // не чаще 5 раз в секунду
        lastScanAt = now;
        try { scan(); } catch (Exception ignored) { }
    }

    @Override
    public void onInterrupt() { }

    /** Просматривает все окна на экране и ищет окно с панелью климата. */
    private void scan() {
        List<AccessibilityWindowInfo> windows = getWindows();
        if (windows == null) return;
        for (AccessibilityWindowInfo w : windows) {
            AccessibilityNodeInfo root = w.getRoot();
            if (root == null) continue;
            CharSequence p = root.getPackageName();
            if (p == null || getPackageName().contentEquals(p)) continue;
            List<Item> items = new ArrayList<>();
            collect(root, items, 0);
            if (isClimate(items, p.toString())) {
                learnedPkg = p.toString();
                publish(p.toString(), items);
                return;
            }
        }
    }

    private static final class Item {
        String text, id, cls;
        Rect r = new Rect();
        boolean selected, checked, checkable, enabled, visible;
    }

    private static void collect(AccessibilityNodeInfo n, List<Item> out, int depth) {
        if (n == null || depth > 25 || out.size() > 260) return;
        CharSequence t = n.getText();
        if (TextUtils.isEmpty(t)) t = n.getContentDescription();
        String id = n.getViewIdResourceName();
        // всё с текстом, отметкой или id: значки панели (вентилятор, обдув, рециркуляция) — это картинки с id
        if (!TextUtils.isEmpty(t) || n.isCheckable() || n.isSelected() || id != null) {
            Item it = new Item();
            it.text = t == null ? "" : t.toString().trim();
            it.id = id == null ? "" : id.replaceAll("^.*:id/", "");
            it.cls = n.getClassName() == null ? "" : n.getClassName().toString().replaceAll("^.*\\.", "");
            n.getBoundsInScreen(it.r);
            it.selected = n.isSelected();
            it.checked = n.isChecked();
            it.checkable = n.isCheckable();
            it.enabled = n.isEnabled();
            it.visible = n.isVisibleToUser();
            out.add(it);
        }
        for (int i = 0; i < n.getChildCount(); i++) collect(n.getChild(i), out, depth + 1);
    }

    /** Окно климата: есть температура и хотя бы одно слово с панели (AUTO, A/C, DUAL…). */
    private static boolean isClimate(List<Item> items, String pkg) {
        int temps = 0, words = 0;
        for (Item it : items) {
            if (!it.visible) continue;
            if (parseTemp(it.text) != null) temps++;
            else if (KEYWORD.matcher(it.text).matches()) words++;
        }
        if (pkg.equals(learnedPkg) && temps > 0) return true;
        return temps > 0 && words > 0;
    }

    /** 32.0 / 32,0 / 32 / LO / HI → градусы (LO = 17.5, HI = 32.5, как в адаптере лаунчера). */
    static Double parseTemp(String s) {
        if (s == null) return null;
        Matcher m = TEMP.matcher(s);
        if (!m.matches()) return null;
        String v = m.group(1).toUpperCase(Locale.ROOT);
        if (v.startsWith("LO")) return 17.5;
        if (v.startsWith("HI")) return 32.5;
        double d = Double.parseDouble(v.replace(',', '.'));
        return d >= 15 && d <= 33 ? d : null;
    }

    private static final Pattern ID_FAN = Pattern.compile("fan|wind|blow(er)?_?(level|speed|lv)|speed|level|feng", Pattern.CASE_INSENSITIVE);
    private static final Pattern ID_FACE = Pattern.compile("face|head|body|upper|chest|front_blow", Pattern.CASE_INSENSITIVE);
    private static final Pattern ID_FEET = Pattern.compile("foot|feet|leg|down|lower", Pattern.CASE_INSENSITIVE);
    private static final Pattern ID_WIN = Pattern.compile("window|windshield|glass|defog|defrost_front|front_defrost|demist", Pattern.CASE_INSENSITIVE);
    private static final Pattern ID_RECIRC = Pattern.compile("cycle|circ|loop|inner|inside|in_out|recirc", Pattern.CASE_INSENSITIVE);
    private static final Pattern ID_OUTER = Pattern.compile("outer|outside|fresh|out_loop|loop_out", Pattern.CASE_INSENSITIVE);
    private static final Pattern ID_REAR = Pattern.compile("rear", Pattern.CASE_INSENSITIVE);
    private static final Pattern ID_MAX = Pattern.compile("max|front_?(frost|defrost|heat)", Pattern.CASE_INSENSITIVE);
    private static final Pattern ID_NUM = Pattern.compile("^(.*?)_?(\\d{1,2})$");

    /** «Горит» ли значок: отмечен прошивкой, иначе — просто показан. */
    private static boolean lit(Item it, boolean stateful) { return stateful ? (it.selected || it.checked) : it.visible; }

    /**
     * Значки без текста (вентилятор, режим обдува, рециркуляция, обогрев стёкол): разбор по id элементов.
     * У разных прошивок id разные — что не распознано, остаётся null и в лаунчере не показывается.
     */
    private static void iconStates(List<Item> items, JSONObject o) throws Exception {
        boolean stateful = false;
        for (Item it : items) if (it.visible && (it.selected || it.checked)) stateful = true;
        // вентилятор: полоски с номерами в id (wind_1..wind_7) — сколько горит
        java.util.Map<String, int[]> groups = new java.util.HashMap<>();
        for (Item it : items) {
            if (it.id.isEmpty()) continue;
            Matcher m = ID_NUM.matcher(it.id);
            if (!m.matches() || !ID_FAN.matcher(m.group(1)).find()) continue;
            int[] g = groups.get(m.group(1));
            if (g == null) { g = new int[2]; groups.put(m.group(1), g); }
            g[0]++;
            if (lit(it, stateful)) g[1]++;
        }
        for (int[] g : groups.values()) if (g[0] >= 4 && !o.has("fan")) o.put("fan", g[1]);
        // режим обдува: какие зоны горят
        Boolean face = null, feet = null, win = null, recirc = null, rear = null, max = null;
        for (Item it : items) {
            if (it.id.isEmpty() || !it.text.isEmpty() && parseTemp(it.text) != null) continue;
            String id = it.id;
            boolean on = lit(it, stateful);
            if (ID_REAR.matcher(id).find()) { rear = or(rear, on); continue; }
            if (ID_MAX.matcher(id).find()) { max = or(max, on); continue; }
            if (ID_OUTER.matcher(id).find()) { if (on) recirc = Boolean.FALSE; continue; }
            if (ID_RECIRC.matcher(id).find()) { if (recirc == null || on) recirc = on; continue; }
            if (ID_WIN.matcher(id).find()) win = or(win, on);
            if (ID_FACE.matcher(id).find()) face = or(face, on);
            if (ID_FEET.matcher(id).find()) feet = or(feet, on);
        }
        if (face != null || feet != null || win != null) {
            boolean f = face == Boolean.TRUE, l = feet == Boolean.TRUE, w = win == Boolean.TRUE;
            String mode = w && !f && !l ? "def" : w && l ? "feetdef" : f && l ? "bilevel" : l ? "feet" : f ? "face" : null;
            if (mode != null) o.put("mode", mode);
        }
        if (recirc != null) o.put("recirc", recirc);
        if (rear != null && !o.has("rear")) o.put("rear", rear);
        if (max != null && (!o.has("max") || o.isNull("max"))) o.put("max", max);
    }

    private static Boolean or(Boolean a, boolean b) { return (a != null && a) || b; }

    private void publish(String pkg, List<Item> items) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("pkg", pkg);

            List<Item> temps = new ArrayList<>();
            for (Item it : items) if (it.visible && parseTemp(it.text) != null) temps.add(it);
            Collections.sort(temps, (a, b) -> Integer.compare(a.r.centerX(), b.r.centerX()));
            if (!temps.isEmpty()) {
                o.put("tempL", parseTemp(temps.get(0).text));
                o.put("tempR", parseTemp(temps.get(temps.size() - 1).text));
            }
            // Отмечает ли прошивка кнопки (selected/checked)? Если нет — состояние кнопок неизвестно (null).
            boolean stateful = false;
            for (Item it : items) if (it.visible && (it.selected || it.checked || it.checkable)) stateful = true;
            for (Item it : items) {
                if (!it.visible) continue;
                String k = it.text.toUpperCase(Locale.ROOT).replace("/", "");
                String key = null;
                if (k.equals("AUTO")) key = "auto";
                else if (k.equals("AC")) key = "ac";
                else if (k.equals("DUAL") || k.equals("SYNC")) key = "dual";
                else if (k.equals("POWER")) key = "power";
                else if (k.equals("REAR")) key = "rear";
                else if (k.equals("MAX")) key = "max";
                // состояние кнопки видно, только если прошивка отмечает её selected/checked
                if (key != null) o.put(key, stateful ? Boolean.valueOf(it.selected || it.checked) : JSONObject.NULL);
                if (it.id.length() > 0 && FAN_ID.matcher(it.id).find() && it.text.matches("\\d")) o.put("fan", Integer.parseInt(it.text));
            }
            iconStates(items, o);

            JSONArray raw = new JSONArray();
            for (Item it : items) {
                raw.put(it.text + (it.id.isEmpty() ? "" : " #" + it.id) + " <" + it.cls + ">"
                        + (it.selected ? " [sel]" : "") + (it.checked ? " [chk]" : "") + (it.visible ? "" : " [hidden]")
                        + " @" + it.r.left + "," + it.r.top + "-" + it.r.right + "," + it.r.bottom);
            }
            String key = o.toString();
            o.put("ts", System.currentTimeMillis());
            String state = o.toString();
            o.put("raw", raw);
            lastDump = o.toString();
            lastState = state;
            if (!key.equals(lastKey)) {          // слушателя зовём только при изменении значений
                lastKey = key;
                Listener l = listener;
                if (l != null) l.onClimate(state);
            }
        } catch (Exception ignored) { }
    }
}
