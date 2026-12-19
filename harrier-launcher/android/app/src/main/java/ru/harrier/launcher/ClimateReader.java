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
    private final android.os.Handler handler = new android.os.Handler(android.os.Looper.getMainLooper());
    private boolean scanPending;
    private AccessibilityNodeInfo pendingSrc;

    /* Диагностика «что видит служба»: последние события и окна. Показывается на экране климата. */
    private static final java.util.ArrayDeque<String> diagEvents = new java.util.ArrayDeque<>();
    private static volatile String diagWindows = "[]";

    private static final Pattern TEMP = Pattern.compile(
            "^\\s*(LO|HI|LOW|HIGH|\\d{2}(?:[.,]\\d)?)\\s*(?:°\\s*C?|℃|C)?\\s*$", Pattern.CASE_INSENSITIVE);
    private static final Pattern KEYWORD = Pattern.compile(
            "^(AUTO|A/?C|DUAL|POWER|OFF|ON|MAX|REAR|FRONT|ECO|SYNC|RECIRC|°C|℃)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern FAN_ID = Pattern.compile("fan|wind|blow|speed|level|feng", Pattern.CASE_INSENSITIVE);

    static void setListener(Listener l) { listener = l; }

    static String state() { return lastState; }

    static String dump() { return lastDump; }

    /** Диагностика для экрана климата: события, окна, распознано ли. */
    static String diag() {
        try {
            JSONObject o = new JSONObject();
            synchronized (diagEvents) { o.put("events", new JSONArray(new ArrayList<>(diagEvents))); }
            o.put("windows", new JSONArray(diagWindows));
            o.put("learned", learnedPkg == null ? "" : learnedPkg);
            o.put("running", running);
            o.put("found", lastState != null);
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    private static void addDiag(String line) {
        synchronized (diagEvents) {
            diagEvents.addFirst(line);
            while (diagEvents.size() > 20) diagEvents.removeLast();
        }
    }

    /** Включена ли служба в «Спец. возможностях». */
    static boolean enabled(Context ctx) {
        try {
            String list = Settings.Secure.getString(ctx.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
            if (list == null) return false;
            // общий выключатель «Спец. возможностей» (на некоторых прошивках снимается отдельно)
            if (Settings.Secure.getInt(ctx.getContentResolver(), Settings.Secure.ACCESSIBILITY_ENABLED, 0) == 0) return false;
            String me = new ComponentName(ctx, ClimateReader.class).flattenToString();
            String meShort = new ComponentName(ctx, ClimateReader.class).flattenToShortString();
            for (String s : list.split(":")) if (s.equalsIgnoreCase(me) || s.equalsIgnoreCase(meShort)) return true;
        } catch (Exception ignored) { }
        return false;
    }

    static boolean running() { return running; }

    @Override
    protected void onServiceConnected() { running = true; addDiag("служба запущена"); }

    @Override
    public boolean onUnbind(android.content.Intent intent) { running = false; return super.onUnbind(intent); }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent e) {
        // падение службы роняет и лаунчер (общий процесс), а Android перестаёт её запускать — ничего не выпускаем наружу
        try { handle(e); } catch (Throwable ignored) { }
    }

    private void handle(AccessibilityEvent e) {
        if (e == null) return;
        CharSequence pkg = e.getPackageName();
        if (pkg == null || getPackageName().contentEquals(pkg)) return;
        CharSequence cls = e.getClassName();
        List<CharSequence> et = e.getText();
        String evText = et == null || et.isEmpty() ? "" : TextUtils.join(" | ", et);
        if (e.getEventType() == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED || !evText.isEmpty()) {
            addDiag(new java.text.SimpleDateFormat("HH:mm:ss", Locale.ROOT).format(new java.util.Date())
                    + " " + AccessibilityEvent.eventTypeToString(e.getEventType()).replace("TYPE_", "")
                    + " " + pkg + (cls == null ? "" : " / " + cls.toString().replaceAll("^.*\\.", ""))
                    + (evText.isEmpty() ? "" : " «" + (evText.length() > 120 ? evText.substring(0, 120) + "…" : evText) + "»"));
        }
        // текст прямо в событии: у некоторых прошивок окно климата не отдаёт дерево элементов
        if (!evText.isEmpty()) {
            List<Item> items = new ArrayList<>();
            for (CharSequence c : et) {
                if (c == null) continue;
                for (String part : c.toString().split("[\\s|]+")) {
                    if (part.isEmpty()) continue;
                    Item it = new Item(); it.text = part; it.id = ""; it.cls = "event"; it.visible = true; items.add(it);
                }
            }
            if (isClimate(items, pkg.toString())) { learnedPkg = pkg.toString(); publish(pkg.toString(), items); }
        }
        // источник события — запасной путь, если окна нет в списке окон (некликабельные всплывашки)
        AccessibilityNodeInfo src = null;
        try { src = e.getSource(); } catch (Exception ignored) { }
        if (src != null) pendingSrc = src;
        // события не теряем: если рано — сканируем чуть позже (панель часто приходит одним событием)
        if (scanPending) return;
        long wait = Math.max(0, 200 - (System.currentTimeMillis() - lastScanAt));
        scanPending = true;
        handler.postDelayed(() -> {
            scanPending = false;
            lastScanAt = System.currentTimeMillis();
            AccessibilityNodeInfo s2 = pendingSrc; pendingSrc = null;
            try { scan(s2); } catch (Throwable ignored) { }
        }, wait);
    }

    @Override
    public void onInterrupt() { }

    /** Просматривает все окна на экране (и источник события) и ищет панель климата. */
    private void scan(AccessibilityNodeInfo src) {
        JSONArray diagW = new JSONArray();
        boolean done = false;
        List<AccessibilityWindowInfo> windows = getWindows();
        if (windows != null) for (AccessibilityWindowInfo w : windows) {
            AccessibilityNodeInfo root = w.getRoot();
            CharSequence p = root == null ? null : root.getPackageName();
            String title = android.os.Build.VERSION.SDK_INT >= 24 && w.getTitle() != null ? w.getTitle().toString() : "";
            if (root == null) { diagW.put("окно тип " + w.getType() + " «" + title + "»: нет доступа к содержимому"); continue; }
            if (p == null || getPackageName().contentEquals(p)) continue;
            List<Item> items = new ArrayList<>();
            collect(root, items, 0);
            diagW.put(windowDiag("окно тип " + w.getType() + " «" + title + "» " + p, items));
            if (!done && isClimate(items, p.toString())) {
                learnedPkg = p.toString();
                publish(p.toString(), items);
                done = true;
            }
        }
        if (src != null) {
            AccessibilityNodeInfo root = src;
            for (int i = 0; i < 30; i++) { AccessibilityNodeInfo up = root.getParent(); if (up == null) break; root = up; }
            CharSequence p = root.getPackageName();
            if (p != null && !getPackageName().contentEquals(p)) {
                List<Item> items = new ArrayList<>();
                collect(root, items, 0);
                diagW.put(windowDiag("источник события " + p, items));
                if (!done && isClimate(items, p.toString())) { learnedPkg = p.toString(); publish(p.toString(), items); }
            }
        }
        diagWindows = diagW.toString();
    }

    private static String windowDiag(String head, List<Item> items) {
        StringBuilder b = new StringBuilder(head).append(" — элементов: ").append(items.size());
        int n = 0;
        for (Item it : items) {
            if (n++ >= 30) { b.append("\n   …"); break; }
            b.append("\n   ").append(it.text.isEmpty() ? "·" : "«" + it.text + "»")
             .append(it.id.isEmpty() ? "" : " #" + it.id).append(" <").append(it.cls).append(">")
             .append(it.selected || it.checked ? " [вкл]" : "").append(it.visible ? "" : " [скрыт]");
        }
        return b.toString();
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

    private static final Pattern ID_OUT = Pattern.compile("out(side|door|_?temp)|ambient|env(ir)?|exterior", Pattern.CASE_INSENSITIVE);
    private static final Pattern OUT_LABEL = Pattern.compile("^(OUT(SIDE)?|OUTDOOR|EXT|AMB(IENT)?|НАРУЖ\\S*|УЛИЦ\\S*|室外|外)\\s*[:：]?\\s*", Pattern.CASE_INSENSITIVE);
    private static final Pattern NUM_T = Pattern.compile("^\\s*([-−+]?\\d{1,2}(?:[.,]\\d)?)\\s*(?:°\\s*C?|℃|C)?\\s*$");

    private static boolean isOutId(Item it) { return !it.id.isEmpty() && ID_OUT.matcher(it.id).find(); }

    /** Температура улицы, если штатная панель её показывает: по id (out_temp…) или подписи («OUT 5°C»). */
    static Double outsideTemp(List<Item> items) {
        for (Item it : items) {
            if (!it.visible || it.text.isEmpty()) continue;
            String t = it.text;
            Matcher lab = OUT_LABEL.matcher(t);
            boolean byLabel = lab.find();
            if (byLabel) t = t.substring(lab.end());
            if (!byLabel && !isOutId(it)) continue;
            Matcher m = NUM_T.matcher(t);
            if (!m.matches()) continue;
            double d = Double.parseDouble(m.group(1).replace('−', '-').replace(',', '.'));
            if (d >= -50 && d <= 60) return d;
        }
        return null;
    }

    private static Boolean or(Boolean a, boolean b) { return (a != null && a) || b; }

    private void publish(String pkg, List<Item> items) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("pkg", pkg);

            List<Item> temps = new ArrayList<>();
            for (Item it : items) if (it.visible && !isOutId(it) && parseTemp(it.text) != null) temps.add(it);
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
            Double out = outsideTemp(items);
            if (out != null) o.put("outTemp", out);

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
