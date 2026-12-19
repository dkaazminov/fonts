package ru.harrier.launcher;

import android.content.ContentResolver;
import android.content.Context;
import android.content.res.Configuration;
import android.database.Cursor;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.regex.Pattern;

/**
 * Состояние магнитолы для верхней строки (только сама магнитола, не автомобиль):
 * громкость медиа, интернет, ночной режим.
 *
 * Ночной режим: сигнал габаритов/фар приходит с CAN-декодера в прошивку, а она
 * включает «ночь». Приложениям это видно либо как системный ночной режим (uiMode),
 * либо как флаг в системных настройках прошивки (имя зависит от производителя) —
 * проверяем оба. Подходящие ключи попадают в отчёт «Магнитола».
 */
final class CarState {

    // ключи прошивок с сигналом подсветки/фар; night_display — это «ночная подсветка» Android, не фары
    private static final Pattern ILL_KEY = Pattern.compile(
            "(^|[_.])(ill|illum|illumination|headlight|head_light|lamp|small_light|car_light|backlight_night|night_mode|car_night|daynight|day_night)([_.]|$)",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern NOT_ILL = Pattern.compile("night_display|twilight|accessibility|lockscreen|notification",
            Pattern.CASE_INSENSITIVE);

    private CarState() { }

    static String volume(Context ctx) {
        try {
            AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            JSONObject o = new JSONObject();
            o.put("cur", am.getStreamVolume(AudioManager.STREAM_MUSIC));
            o.put("max", am.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
            return o.toString();
        } catch (Exception e) {
            return "{\"cur\":0,\"max\":0}";
        }
    }

    static void setVolume(Context ctx, int v) {
        try {
            AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            am.setStreamVolume(AudioManager.STREAM_MUSIC, Math.max(0, Math.min(max, v)), 0);
        } catch (Exception ignored) { }
    }

    /**
     * Сеть для верхней строки, как в штатной: Wi-Fi с уровнем 0–4 и SIM с уровнем 0–4 и поколением (4G…).
     * {"type":"wifi|cell|eth|none","wifi":{"on":true,"level":3},"cell":{"sim":true,"level":2,"gen":"4G"}}
     */
    static String netInfo(Context ctx) {
        JSONObject o = new JSONObject();
        try {
            o.put("type", net(ctx));
            JSONObject w = new JSONObject();
            try {
                android.net.wifi.WifiManager wm = (android.net.wifi.WifiManager) ctx.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                android.net.wifi.WifiInfo wi = wm == null ? null : wm.getConnectionInfo();
                boolean on = wi != null && wi.getNetworkId() != -1;
                w.put("on", on);
                if (on) w.put("level", android.net.wifi.WifiManager.calculateSignalLevel(wi.getRssi(), 5));
            } catch (Exception ignored) { }
            o.put("wifi", w);
            JSONObject c = new JSONObject();
            try {
                android.telephony.TelephonyManager tm = (android.telephony.TelephonyManager) ctx.getSystemService(Context.TELEPHONY_SERVICE);
                boolean sim = tm != null && tm.getSimState() == android.telephony.TelephonyManager.SIM_STATE_READY;
                c.put("sim", sim);
                if (sim && Build.VERSION.SDK_INT >= 28) {
                    android.telephony.SignalStrength ss = tm.getSignalStrength();
                    if (ss != null) c.put("level", ss.getLevel());
                }
                if (sim) {
                    try { c.put("gen", gen(tm.getNetworkType())); } catch (Exception ignored) { }  // Android 11+ просит разрешение — тогда без подписи
                }
            } catch (Exception ignored) { }
            o.put("cell", c);
        } catch (Exception ignored) { }
        return o.toString();
    }

    @SuppressWarnings("deprecation")
    private static String gen(int t) {
        switch (t) {
            case android.telephony.TelephonyManager.NETWORK_TYPE_GPRS: case android.telephony.TelephonyManager.NETWORK_TYPE_EDGE:
            case android.telephony.TelephonyManager.NETWORK_TYPE_CDMA: case android.telephony.TelephonyManager.NETWORK_TYPE_1xRTT:
            case android.telephony.TelephonyManager.NETWORK_TYPE_GSM: return "2G";
            case android.telephony.TelephonyManager.NETWORK_TYPE_UMTS: case android.telephony.TelephonyManager.NETWORK_TYPE_EVDO_0:
            case android.telephony.TelephonyManager.NETWORK_TYPE_EVDO_A: case android.telephony.TelephonyManager.NETWORK_TYPE_HSDPA:
            case android.telephony.TelephonyManager.NETWORK_TYPE_HSUPA: case android.telephony.TelephonyManager.NETWORK_TYPE_HSPA:
            case android.telephony.TelephonyManager.NETWORK_TYPE_HSPAP: case android.telephony.TelephonyManager.NETWORK_TYPE_TD_SCDMA: return "3G";
            case android.telephony.TelephonyManager.NETWORK_TYPE_LTE: case android.telephony.TelephonyManager.NETWORK_TYPE_IWLAN: return "4G";
            case 20: return "5G";
            default: return "";
        }
    }

    /** wifi | cell | eth | none */
    static String net(Context ctx) {
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (Build.VERSION.SDK_INT >= 23) {
                NetworkCapabilities c = cm.getNetworkCapabilities(cm.getActiveNetwork());
                if (c == null) return "none";
                if (c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return "wifi";
                if (c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return "cell";
                if (c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return "eth";
                return "none";
            }
            android.net.NetworkInfo ni = cm.getActiveNetworkInfo();
            if (ni == null || !ni.isConnected()) return "none";
            return ni.getType() == ConnectivityManager.TYPE_WIFI ? "wifi" : "cell";
        } catch (Exception e) {
            return "none";
        }
    }

    static boolean night(Context ctx) {
        int ui = ctx.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        if (ui == Configuration.UI_MODE_NIGHT_YES) return true;
        for (String[] kv : illKeys(ctx)) {
            String v = kv[1] == null ? "" : kv[1].trim();
            if (v.equals("1") || v.equalsIgnoreCase("true") || v.equalsIgnoreCase("on") || v.equalsIgnoreCase("night")) return true;
        }
        return false;
    }

    /** Для отчёта: какие ключи подсветки/фар есть в прошивке и их значения. */
    static JSONObject report(Context ctx) {
        JSONObject o = new JSONObject();
        try {
            o.put("uiModeNight", (ctx.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES);
            o.put("night", night(ctx));
            JSONArray keys = new JSONArray();
            for (String[] kv : illKeys(ctx)) keys.put(kv[0] + "=" + kv[1]);
            o.put("illKeys", keys);
            try {
                o.put("screenBrightness", android.provider.Settings.System.getInt(ctx.getContentResolver(),
                        android.provider.Settings.System.SCREEN_BRIGHTNESS));
            } catch (Exception ignored) { }
        } catch (Exception ignored) { }
        return o;
    }

    private static java.util.List<String[]> illKeys(Context ctx) {
        java.util.List<String[]> out = new java.util.ArrayList<>();
        for (String table : new String[] { "system", "global", "secure" }) {
            Cursor c = null;
            try {
                ContentResolver cr = ctx.getContentResolver();
                c = cr.query(Uri.parse("content://settings/" + table), new String[] { "name", "value" }, null, null, null);
                if (c == null) continue;
                while (c.moveToNext()) {
                    String name = c.getString(0);
                    if (name != null && ILL_KEY.matcher(name).find() && !NOT_ILL.matcher(name).find()) {
                        out.add(new String[] { table + ":" + name, c.getString(1) });
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (c != null) c.close();
            }
        }
        return out;
    }
}
