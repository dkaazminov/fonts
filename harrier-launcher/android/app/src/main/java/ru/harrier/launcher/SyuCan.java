package ru.harrier.launcher;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Binder;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Parcel;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.Map;
import java.util.TreeMap;

/**
 * Данные CAN-декодера напрямую из системной службы прошивки FYT/SYU (com.syu.ms) — ТОЛЬКО ЧТЕНИЕ.
 *
 * Штатные приложения (com.syu.canbus, com.syu.air) получают климат так же: подключаются к
 * com.syu.ms/app.ToolkitService (действие com.syu.ms.toolkit), берут модуль CANBUS (7) и
 * подписываются на коды U_AIR_*. Здесь используются только register/unregister —
 * метод cmd() (запись в автомобиль) не вызывается нигде.
 *
 * Интерфейс com.syu.ipc восстановлен сообществом (не официальная документация), поэтому
 * все сырые значения попадают в диагностику — по ним уточняется разбор под конкретную машину.
 */
final class SyuCan {
    interface Listener { void onClimate(String json); }

    private static final String T_TOOLKIT = "com.syu.ipc.IRemoteToolkit";
    private static final String T_MODULE = "com.syu.ipc.IRemoteModule";
    private static final String T_CALLBACK = "com.syu.ipc.IModuleCallback";
    private static final int TX_GET_MODULE = 1, TX_REGISTER = 3, TX_UNREGISTER = 4, TX_UPDATE = 1;
    static final int MODULE_MAIN = 0, MODULE_CANBUS = 7;

    // коды FinalCanbus (по разбору сообщества); остальные видны в диагностике сырыми
    static final int U_AIR_POWER = 10, U_AIR_AC = 11, U_AIR_CYCLE = 12, U_AIR_AUTO = 13,
            U_AIR_WIND_LEVEL_LEFT = 21, U_AIR_TEMP_LEFT = 27, U_AIR_TEMP_RIGHT = 28, U_AIR_TEMP_UNIT = 37;
    static final int U_TEMP_OUT = 40;   // модуль MAIN

    private static volatile String status = "не подключено";
    private static volatile String lastState;
    private static final Map<String, String> raw = new TreeMap<>();
    private static final Map<Integer, int[]> can = new TreeMap<>();
    private static volatile Integer outRaw;
    /** Журнал изменений «код: было → стало» — по нему видно, какая кнопка какой код меняет. */
    private static final java.util.ArrayDeque<String> changes = new java.util.ArrayDeque<>();
    private static final Map<String, Integer> changeCount = new java.util.HashMap<>();

    private final Context ctx;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private IBinder canModule, mainModule;
    private boolean bound;
    private String lastKey;

    /** Получатель обновлений (IModuleCallback.update) — со стороны лаунчера. */
    private final Binder canCb = new Callback(MODULE_CANBUS), mainCb = new Callback(MODULE_MAIN);

    private final class Callback extends Binder {
        final int module;
        Callback(int module) { this.module = module; attachInterface(null, T_CALLBACK); }
        @Override
        protected boolean onTransact(int code, Parcel data, Parcel reply, int flags) {
            if (code != TX_UPDATE) {
                try { return super.onTransact(code, data, reply, flags); } catch (Exception e) { return false; }
            }
            try {
                data.enforceInterface(T_CALLBACK);
                int c = data.readInt();
                int[] ints = data.createIntArray();
                float[] flts = data.createFloatArray();
                String[] strs = data.createStringArray();
                onUpdate(module, c, ints, flts, strs);
                if (reply != null) reply.writeNoException();
            } catch (Throwable ignored) { }
            return true;
        }
    }

    private final ServiceConnection conn = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder toolkit) {
            new Thread(() -> attach(toolkit), "syu-can").start();
        }
        @Override
        public void onServiceDisconnected(ComponentName name) { status = "служба com.syu.ms отключилась"; canModule = mainModule = null; }
    };

    SyuCan(Context ctx, Listener listener) { this.ctx = ctx.getApplicationContext(); this.listener = listener; }

    static String state() { return lastState; }

    void start() {
        if (bound) return;
        try {
            ctx.getPackageManager().getPackageInfo("com.syu.ms", 0);
        } catch (Exception e) { status = "нет com.syu.ms (не прошивка FYT/SYU)"; return; }
        try {
            Intent i = new Intent("com.syu.ms.toolkit").setPackage("com.syu.ms");
            bound = ctx.bindService(i, conn, Context.BIND_AUTO_CREATE);
            if (!bound) {
                i = new Intent().setComponent(new ComponentName("com.syu.ms", "app.ToolkitService"));
                bound = ctx.bindService(i, conn, Context.BIND_AUTO_CREATE);
            }
            status = bound ? "подключение к com.syu.ms…" : "com.syu.ms не пускает (bindService = false)";
        } catch (Throwable e) { status = "ошибка подключения: " + e; }
    }

    void stop() {
        try {
            if (canModule != null) for (int c : codes()) unregister(canModule, canCb, c);
            if (mainModule != null) for (int c = 0; c <= 160; c++) unregister(mainModule, mainCb, c);
        } catch (Throwable ignored) { }
        if (bound) try { ctx.unbindService(conn); } catch (Throwable ignored) { }
        bound = false;
    }

    private static int[] codes() {
        int[] c = new int[133];
        for (int i = 0; i < 131; i++) c[i] = i;     // все коды климата 10–96 и соседние
        c[131] = 1001; c[132] = 1014;
        return c;
    }

    private void attach(IBinder toolkit) {
        try {
            canModule = getModule(toolkit, MODULE_CANBUS);
            mainModule = getModule(toolkit, MODULE_MAIN);
            int ok = 0;
            if (canModule != null) for (int c : codes()) if (register(canModule, canCb, c)) ok++;
            if (mainModule != null) for (int c = 0; c <= 160; c++) if (register(mainModule, mainCb, c)) ok++;
            status = canModule == null ? "модуль CANBUS (7) недоступен" : "подключено · подписок: " + ok;
        } catch (Throwable e) { status = "ошибка: " + e; }
    }

    private static IBinder getModule(IBinder toolkit, int id) throws Exception {
        Parcel d = Parcel.obtain(), r = Parcel.obtain();
        try {
            d.writeInterfaceToken(T_TOOLKIT);
            d.writeInt(id);
            toolkit.transact(TX_GET_MODULE, d, r, 0);
            r.readException();
            return r.readStrongBinder();
        } finally { d.recycle(); r.recycle(); }
    }

    /** Подписка на код (flag 1 — прислать текущее значение сразу, как делает com.syu.air). Только чтение. */
    private static boolean register(IBinder module, Binder cb, int code) {
        Parcel d = Parcel.obtain(), r = Parcel.obtain();
        try {
            d.writeInterfaceToken(T_MODULE);
            d.writeStrongBinder(cb);
            d.writeInt(code);
            d.writeInt(1);
            module.transact(TX_REGISTER, d, r, 0);
            r.readException();
            return true;
        } catch (Throwable e) { return false; } finally { d.recycle(); r.recycle(); }
    }

    private static void unregister(IBinder module, Binder cb, int code) {
        Parcel d = Parcel.obtain(), r = Parcel.obtain();
        try {
            d.writeInterfaceToken(T_MODULE);
            d.writeStrongBinder(cb);
            d.writeInt(code);
            module.transact(TX_UNREGISTER, d, r, 0);
        } catch (Throwable ignored) { } finally { d.recycle(); r.recycle(); }
    }

    private void onUpdate(int module, int code, int[] ints, float[] flts, String[] strs) {
        String v = (ints == null ? "" : Arrays.toString(ints)) + (flts == null || flts.length == 0 ? "" : " f" + Arrays.toString(flts))
                + (strs == null || strs.length == 0 ? "" : " s" + Arrays.toString(strs));
        String key = (module == MODULE_MAIN ? "main." : "can.") + code;
        synchronized (raw) {
            String prev = raw.put(key, v);
            Integer n = prev != null && !prev.equals(v) ? changeCount.merge(key, 1, Integer::sum) : null;
            if (n != null && n <= 15) synchronized (changes) {   // >15 изменений — «шумный» код (часы и т. п.), не засоряет журнал
                changes.addFirst(new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.ROOT).format(new java.util.Date())
                        + "  " + key + ": " + prev + " → " + v);
                while (changes.size() > 40) changes.removeLast();
            }
        }
        if (ints == null || ints.length == 0) return;
        if (module == MODULE_MAIN && code == U_TEMP_OUT) outRaw = ints[0];
        if (module == MODULE_CANBUS) synchronized (can) { can.put(code, ints.clone()); }
        main.removeCallbacks(publish);
        main.postDelayed(publish, 120);       // пачку обновлений склеиваем в одно
    }

    private final Runnable publish = this::publishNow;

    private void publishNow() {
        try {
            JSONObject o = new JSONObject();
            Integer tl = val(U_AIR_TEMP_LEFT), tr = val(U_AIR_TEMP_RIGHT), unit = val(U_AIR_TEMP_UNIT);
            boolean f = unit != null && unit == 1;
            Double l = decodeTemp(tl, f), r = decodeTemp(tr, f);
            Double out = outRaw == null || outRaw < -50 || outRaw > 60 ? null : (double) outRaw;
            if (l == null && out == null) return;
            o.put("ok", l != null);
            o.put("pkg", "com.syu.ms");
            o.put("src", "syu");
            if (l != null) { o.put("tempL", l); o.put("tempR", r != null ? r : l); }
            Integer p = val(U_AIR_POWER), ac = val(U_AIR_AC), cy = val(U_AIR_CYCLE), au = val(U_AIR_AUTO), fan = val(U_AIR_WIND_LEVEL_LEFT);
            if (p != null) o.put("power", p != 0);
            if (ac != null) o.put("ac", ac != 0);
            if (cy != null) o.put("recirc", cy != 0);
            if (au != null) o.put("auto", au != 0);
            if (fan != null && fan >= 0 && fan <= 7) o.put("fan", fan);
            if (out != null) o.put("outTemp", out);
            String key = o.toString();
            o.put("ts", System.currentTimeMillis());
            String state = o.toString();
            lastState = state;
            if (!key.equals(lastKey)) { lastKey = key; listener.onClimate(state); }
        } catch (Exception ignored) { }
    }

    private static Integer val(int code) {
        synchronized (can) { int[] v = can.get(code); return v == null || v.length == 0 ? null : v[0]; }
    }

    /**
     * Кодировка температуры у машин разная: °C, °C×2, °C×10 или °F. Значения вне шкалы — LO/HI.
     * Сырые числа видны в диагностике, по ним можно уточнить.
     */
    static Double decodeTemp(Integer raw, boolean fahrenheit) {
        if (raw == null) return null;
        int v = raw;
        if (v == -2 || v == 0 || v == 254) return 17.5;     // LO
        if (v == -3) return 32.0;                           // Harrier: −3 — штатная панель показывает «32.0» (максимум)
        if (v == -1 || v == 255) return 32.5;               // HI
        if (fahrenheit || (v >= 59 && v <= 90)) return Math.round((v - 32) * 5 / 9.0 * 2) / 2.0;
        if (v >= 15 && v <= 33) return (double) v;
        if (v >= 34 && v <= 66) return v / 2.0;
        if (v >= 150 && v <= 330) return Math.round(v / 5.0) / 2.0;
        return null;
    }

    /** Для экрана «Что видит служба»: состояние подключения и все сырые коды. */
    static JSONObject diag() {
        JSONObject o = new JSONObject();
        try {
            o.put("status", status);
            JSONArray ch = new JSONArray();
            synchronized (changes) { for (String c : changes) ch.put(c); }
            o.put("changes", ch);
            // нулевые коды не показываем — их больше сотни, а смысл в ненулевых
            JSONArray a = new JSONArray();
            int zeros = 0;
            synchronized (raw) {
                for (Map.Entry<String, String> e : raw.entrySet()) {
                    if (e.getValue().equals("[0]")) { zeros++; continue; }
                    a.put(e.getKey() + " = " + e.getValue());
                }
            }
            o.put("codes", a);
            o.put("zeros", zeros);
        } catch (Exception ignored) { }
        return o;
    }
}
