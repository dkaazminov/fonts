package ru.harrier.launcher;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Установка приложения (APK) по ссылке, например AutoKit для CarPlay или релиз с GitHub.
 * Файл качается потоком прямо на диск (без загрузки в память, что важно при 1 ГБ ОЗУ),
 * затем открывается системный установщик Android: пользователь сам нажимает «Установить».
 * Ход загрузки уходит в JS: HL.app.onInstall({state, name, pct, error}).
 */
final class ApkInstaller {
    interface Listener { void onStatus(String json); }

    static final String AUTOKIT_HTTP = "http://121.40.123.198:8080/";
    private static final int MAX_BYTES = 300 * 1024 * 1024;
    private final Activity act;
    private final Listener listener;
    private volatile boolean busy;
    private String state = "idle", name = "", error = "";
    private int pct;

    ApkInstaller(Activity act, Listener listener) { this.act = act; this.listener = listener; }

    String status() {
        try {
            JSONObject o = new JSONObject();
            o.put("state", state); o.put("name", name); o.put("pct", pct); o.put("error", error);
            o.put("allowed", canInstall());
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    private void set(String st, int p, String err) {
        state = st; pct = p; error = err == null ? "" : err;
        listener.onStatus(status());
    }

    /** Разрешено ли лаунчеру ставить приложения (Android 8+ спрашивает отдельно). */
    boolean canInstall() {
        return Build.VERSION.SDK_INT < 26 || act.getPackageManager().canRequestPackageInstalls();
    }

    /** Открыть системную настройку «Установка неизвестных приложений» для лаунчера. */
    void openPermission() {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            act.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + act.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception ignored) { }
    }

    boolean install(String url, String title) {
        if (busy || url == null) return false;
        String u = url.trim();
        // http разрешён только для официального адреса AutoKit от Carlinkit (см. network_security_config)
        if (!u.startsWith("https://") && !u.startsWith(AUTOKIT_HTTP)) { set("error", 0, "Ссылка должна начинаться с https://"); return false; }
        busy = true;
        name = title == null || title.isEmpty() ? "приложение" : title;
        new Thread(() -> {
            try {
                set("downloading", 0, null);
                File dir = new File(act.getCacheDir(), "apk");
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
                File f = new File(dir, "app.apk");
                download(u, f);
                if (!isZip(f)) throw new IOException("По ссылке не APK-файл (возможно, страница сайта, а не прямая ссылка)");
                Uri uri = FileProvider.getUriForFile(act, act.getPackageName() + ".files", f);
                Intent i = new Intent(Intent.ACTION_VIEW)
                        .setDataAndType(uri, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                act.runOnUiThread(() -> {
                    try { act.startActivity(i); } catch (Exception e) { set("error", 100, "Не открылся установщик Android"); }
                });
                set("installer", 100, null);
            } catch (Exception e) {
                set("error", pct, e.getMessage() == null ? e.toString() : e.getMessage());
            } finally {
                busy = false;
            }
        }, "apk-installer").start();
        return true;
    }

    /** Потоковая загрузка с ручными редиректами (GitHub отдаёт релизы через 302 на другой домен). */
    private void download(String url, File out) throws IOException {
        String cur = url;
        for (int hop = 0; hop < 6; hop++) {
            HttpURLConnection c = (HttpURLConnection) new URL(cur).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000);
            c.setReadTimeout(60000);
            c.setRequestProperty("User-Agent", "HarrierLauncher");
            try {
                int code = c.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = c.getHeaderField("Location");
                    if (loc == null) throw new IOException("HTTP " + code + " без адреса");
                    cur = new URL(new URL(cur), loc).toString();
                    continue;
                }
                if (code != 200) throw new IOException("Сервер ответил HTTP " + code);
                long total = c.getContentLengthLong();
                if (total > MAX_BYTES) throw new IOException("Файл слишком большой");
                byte[] buf = new byte[64 * 1024];
                long done = 0; int lastPct = -1;
                try (InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(out)) {
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        fo.write(buf, 0, n);
                        done += n;
                        if (done > MAX_BYTES) throw new IOException("Файл слишком большой");
                        int p = total > 0 ? (int) (done * 100 / total) : 0;
                        if (p != lastPct && (p - lastPct >= 2 || p == 100)) { lastPct = p; set("downloading", p, null); }
                    }
                }
                return;
            } finally {
                c.disconnect();
            }
        }
        throw new IOException("Слишком много перенаправлений");
    }

    private static boolean isZip(File f) {
        try (RandomAccessFile r = new RandomAccessFile(f, "r")) {
            return r.length() > 1024 && r.read() == 'P' && r.read() == 'K';
        } catch (Exception e) { return false; }
    }
}
