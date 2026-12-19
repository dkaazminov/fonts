package ru.harrier.launcher;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Сведения о магнитоле для отчёта «Магнитола». Только чтение: модель, прошивка,
 * приложения и системные свойства, по которым видно, как прошивка работает с CAN-декодером.
 * Серийные номера, IMEI и MAC-адреса в отчёт не попадают.
 */
final class HeadUnitInfo {

    private static final Pattern CAN_PKG = Pattern.compile(
            "can|syu|fyt|microntek|mtc|hiworld|raise|xbs|simplesoft|carinfo|carsetting|carservice|vehicle|"
                    + "climate|aircon|mcu|tpms|avm|zjinnova|zxw|\\.car\\.|\\.car$|autochips|sprd|unisoc|kswservice|^com\\.ts\\.",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern CAN_PROP = Pattern.compile(
            "can|mcu|fyt|syu|car|customer|platform|ui_|factory|protocol|vendor\\.model|product\\.(model|brand|name)|"
                    + "build\\.(display|version\\.incremental|date)",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern PRIVATE = Pattern.compile("serial|imei|meid|mac|wifi|bt\\.addr|bluetooth|iccid|sn\\b",
            Pattern.CASE_INSENSITIVE);

    static String collect(Context ctx) {
        JSONObject o = new JSONObject();
        try {
            o.put("manufacturer", Build.MANUFACTURER);
            o.put("model", Build.MODEL);
            o.put("brand", Build.BRAND);
            o.put("device", Build.DEVICE);
            o.put("board", Build.BOARD);
            o.put("hardware", Build.HARDWARE);
            o.put("display", Build.DISPLAY);
            o.put("release", Build.VERSION.RELEASE);
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("webview", webViewVersion(ctx));

            PackageManager pm = ctx.getPackageManager();
            List<ApplicationInfo> apps = pm.getInstalledApplications(0);
            JSONArray can = new JSONArray();
            List<String> all = new ArrayList<>();
            for (ApplicationInfo a : apps) {
                all.add(a.packageName + ((a.flags & ApplicationInfo.FLAG_SYSTEM) != 0 ? " [system]" : ""));
                if (CAN_PKG.matcher(a.packageName).find()) {
                    JSONObject p = new JSONObject();
                    p.put("pkg", a.packageName);
                    p.put("label", String.valueOf(pm.getApplicationLabel(a)));
                    p.put("system", (a.flags & ApplicationInfo.FLAG_SYSTEM) != 0);
                    can.put(p);
                }
            }
            Collections.sort(all);
            o.put("canPackages", can);
            o.put("allPackages", new JSONArray(all));

            JSONArray props = new JSONArray();
            for (String line : getprop()) {
                if (CAN_PROP.matcher(line).find() && !PRIVATE.matcher(line).find()) props.put(line);
            }
            o.put("canProps", props);
        } catch (Exception e) {
            try { o.put("error", e.toString()); } catch (Exception ignored) { }
        }
        return o.toString();
    }

    private static String webViewVersion(Context ctx) {
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                PackageInfo p = WebView.getCurrentWebViewPackage();
                if (p != null) return p.packageName + " " + p.versionName;
            }
        } catch (Exception ignored) { }
        return "";
    }

    private static List<String> getprop() {
        List<String> out = new ArrayList<>();
        try {
            Process p = Runtime.getRuntime().exec("getprop");
            try (BufferedReader r = new BufferedReader(new InputStreamReader(p.getInputStream()))) {
                String line;
                while ((line = r.readLine()) != null && out.size() < 3000) out.add(line);
            }
            p.destroy();
        } catch (Exception ignored) { }
        return out;
    }

    private HeadUnitInfo() { }
}
