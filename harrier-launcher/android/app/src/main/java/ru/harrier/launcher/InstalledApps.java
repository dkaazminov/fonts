package ru.harrier.launcher;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.webkit.WebResourceResponse;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.URLDecoder;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Приложения магнитолы для меню «Все приложения»: список, запуск и иконки.
 * Иконки отдаются веб-части по адресу /appicon/<пакет>/<активити>.png (PNG 144×144, кэш в памяти).
 */
final class InstalledApps implements WebViewAssetLoader.PathHandler {

    private static final int ICON_PX = 144;
    private final Context ctx;
    private final Map<String, byte[]> iconCache = new HashMap<>();

    InstalledApps(Context ctx) { this.ctx = ctx; }

    /** JSON-массив {pkg, cls, label} всех приложений с иконкой в лаунчере, кроме нашего. */
    String list() {
        PackageManager pm = ctx.getPackageManager();
        Intent main = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> ris = pm.queryIntentActivities(main, 0);
        JSONArray out = new JSONArray();
        for (ResolveInfo ri : ris) {
            if (ri.activityInfo == null || ctx.getPackageName().equals(ri.activityInfo.packageName)) continue;
            try {
                JSONObject o = new JSONObject();
                o.put("pkg", ri.activityInfo.packageName);
                o.put("cls", ri.activityInfo.name);
                o.put("label", String.valueOf(ri.loadLabel(pm)));
                out.put(o);
            } catch (Exception ignored) { }
        }
        return out.toString();
    }

    boolean launch(String pkg, String cls) {
        try {
            Intent i = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                    .setComponent(new ComponentName(pkg, cls))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
            ctx.startActivity(i);
            return true;
        } catch (Exception e) {
            Intent i = ctx.getPackageManager().getLaunchIntentForPackage(pkg);
            if (i == null) return false;
            try { ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true; } catch (Exception e2) { return false; }
        }
    }

    void clearIcons() { synchronized (iconCache) { iconCache.clear(); } }

    /** path: "<пакет>/<активити>.png" (после префикса /appicon/). */
    @Override
    public WebResourceResponse handle(String path) {
        try {
            String p = path.endsWith(".png") ? path.substring(0, path.length() - 4) : path;
            int slash = p.indexOf('/');
            if (slash <= 0) return null;
            String pkg = URLDecoder.decode(p.substring(0, slash), "UTF-8");
            String cls = URLDecoder.decode(p.substring(slash + 1), "UTF-8");
            byte[] png;
            synchronized (iconCache) { png = iconCache.get(pkg + "/" + cls); }
            if (png == null) {
                Drawable d;
                PackageManager pm = ctx.getPackageManager();
                try { d = pm.getActivityIcon(new ComponentName(pkg, cls)); }
                catch (Exception e) { d = pm.getApplicationIcon(pkg); }
                png = toPng(d);
                synchronized (iconCache) { iconCache.put(pkg + "/" + cls, png); }
            }
            WebResourceResponse r = new WebResourceResponse("image/png", null, new ByteArrayInputStream(png));
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "max-age=86400");
            r.setResponseHeaders(h);
            return r;
        } catch (Exception e) {
            return null; // веб-часть покажет букву вместо иконки
        }
    }

    private static byte[] toPng(Drawable d) {
        Bitmap bmp;
        if (d instanceof BitmapDrawable && ((BitmapDrawable) d).getBitmap() != null) {
            bmp = Bitmap.createScaledBitmap(((BitmapDrawable) d).getBitmap(), ICON_PX, ICON_PX, true);
        } else {
            bmp = Bitmap.createBitmap(ICON_PX, ICON_PX, Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(bmp);
            d.setBounds(0, 0, ICON_PX, ICON_PX);
            d.draw(c);
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        bmp.compress(Bitmap.CompressFormat.PNG, 100, out);
        return out.toByteArray();
    }
}
