package ru.harrier.launcher;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Build;
import android.webkit.WebResourceResponse;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Iterator;
import java.util.Locale;

/**
 * Обновления «по воздуху» с GitHub.
 *
 * Интерфейс (web/) скачивается в files/web и подменяет встроенный в APK без переустановки;
 * каждый файл проверяется по SHA-256 из update.json. Страница отдаётся по адресу /app/…:
 * сначала из files/web, иначе из assets/web (встроенная копия — работает и без интернета).
 *
 * Новая версия самого APK только скачивается и открывается в системном установщике —
 * пользователь подтверждает установку сам.
 */
final class WebUpdater implements WebViewAssetLoader.PathHandler {

    /** Ветка репозитория, из которой приходят обновления. */
    static final String BASE = "https://raw.githubusercontent.com/dkaazminov/fonts/claude/inspiring-ritchie-pr5222/harrier-launcher/";

    interface Listener {
        void onStatus(String json);
    }

    private final Activity act;
    private final File live, next, old;
    private final Listener listener;
    private volatile boolean busy;
    private volatile String status = "idle";
    private volatile String error = "";
    private volatile long lastCheck;
    private volatile int apkAvailable;     // versionCode новой версии APK, 0 — нет
    private volatile String apkFile = "";

    WebUpdater(Activity act, Listener listener) {
        this.act = act;
        this.listener = listener;
        this.live = new File(act.getFilesDir(), "web");
        this.next = new File(act.getFilesDir(), "web-next");
        this.old = new File(act.getFilesDir(), "web-old");
        // APK обновили вручную — скачанный ранее интерфейс мог устареть относительно встроенного
        try {
            File stamp = new File(act.getFilesDir(), "web.apkcode");
            String code = String.valueOf(versionCode());
            if (!stamp.exists() || !code.equals(readString(new FileInputStream(stamp)))) {
                deleteTree(live);
                writeString(stamp, code);
            }
        } catch (Exception ignored) { }
    }

    /* ---------------- раздача страницы ---------------- */

    @Override
    public WebResourceResponse handle(String path) {
        if (path.contains("..")) return null;
        try {
            File f = new File(live, path);
            InputStream in = f.isFile() && new File(live, "update.json").isFile()
                    ? new FileInputStream(f) : act.getAssets().open("web/" + path, AssetManager.ACCESS_STREAMING);
            return new WebResourceResponse(mime(path), null, in);
        } catch (IOException e) {
            return null;
        }
    }

    private static String mime(String p) {
        String l = p.toLowerCase(Locale.ROOT);
        if (l.endsWith(".html")) return "text/html";
        if (l.endsWith(".js")) return "text/javascript";
        if (l.endsWith(".css")) return "text/css";
        if (l.endsWith(".json")) return "application/json";
        if (l.endsWith(".webp")) return "image/webp";
        if (l.endsWith(".png")) return "image/png";
        if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
        if (l.endsWith(".svg")) return "image/svg+xml";
        return "text/plain";
    }

    /* ---------------- проверка обновлений ---------------- */

    String currentId() {
        try {
            return manifest(true).optString("id", "?");
        } catch (Exception e) {
            return "?";
        }
    }

    private JSONObject manifest(boolean current) throws Exception {
        File f = new File(live, "update.json");
        InputStream in = current && f.isFile() ? new FileInputStream(f) : act.getAssets().open("web/update.json");
        return new JSONObject(readString(in));
    }

    void checkAsync() {
        if (busy) return;
        busy = true;
        new Thread(() -> {
            try {
                check();
            } finally {
                busy = false;
                notifyStatus();
            }
        }, "web-updater").start();
    }

    private void check() {
        status = "checking";
        notifyStatus();
        try {
            JSONObject remote = new JSONObject(new String(download(BASE + "web/update.json?t=" + System.currentTimeMillis()), "UTF-8"));
            lastCheck = System.currentTimeMillis();
            // новая версия APK?
            JSONObject apk = remote.optJSONObject("apk");
            if (apk != null && apk.optInt("versionCode") > versionCode()) {
                apkAvailable = apk.optInt("versionCode");
                apkFile = apk.optString("file");
            } else {
                apkAvailable = 0;
            }
            // APK новее, чем у этого приложения, — интерфейс может требовать новых функций: ждём установки APK
            if (apkAvailable > 0) { status = "apk"; return; }
            String id = remote.optString("id");
            if (id.isEmpty() || id.equals(currentId())) { status = "uptodate"; return; }

            status = "downloading";
            notifyStatus();
            JSONObject cur = manifest(true).optJSONObject("files");
            JSONObject files = remote.getJSONObject("files");
            deleteTree(next);
            Iterator<String> it = files.keys();
            while (it.hasNext()) {
                String p = it.next(), sha = files.getString(p);
                if (p.contains("..")) throw new IOException("bad path " + p);
                File dst = new File(next, p);
                //noinspection ResultOfMethodCallIgnored
                dst.getParentFile().mkdirs();
                byte[] data = null;
                // файл не изменился — берём локальную копию, не тратим трафик
                if (cur != null && sha.equals(cur.optString(p))) {
                    try { data = readAll(openCurrent(p)); } catch (IOException ignored) { }
                }
                if (data == null || !sha.equals(sha256(data))) data = download(BASE + "web/" + p);
                if (!sha.equals(sha256(data))) throw new IOException("контрольная сумма не совпала: " + p);
                writeBytes(dst, data);
            }
            writeBytes(new File(next, "update.json"), remote.toString().getBytes("UTF-8"));
            // атомарная замена
            deleteTree(old);
            if (live.exists() && !live.renameTo(old)) throw new IOException("не удалось заменить файлы");
            if (!next.renameTo(live)) { old.renameTo(live); throw new IOException("не удалось заменить файлы"); }
            deleteTree(old);
            status = "updated";
            error = "";
        } catch (Exception e) {
            status = "error";
            error = e.getMessage() == null ? e.toString() : e.getMessage();
        }
    }

    private InputStream openCurrent(String p) throws IOException {
        File f = new File(live, p);
        return f.isFile() ? new FileInputStream(f) : act.getAssets().open("web/" + p);
    }

    String statusJson() {
        try {
            JSONObject o = new JSONObject();
            o.put("status", status);
            o.put("error", error);
            o.put("webId", currentId());
            o.put("ota", new File(live, "update.json").isFile());
            o.put("lastCheck", lastCheck);
            o.put("apkVersionCode", versionCode());
            o.put("apkAvailable", apkAvailable);
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    private void notifyStatus() { listener.onStatus(statusJson()); }

    /* ---------------- установка новой версии APK ---------------- */

    void installApkAsync() {
        if (apkAvailable == 0 || apkFile.isEmpty() || busy) return;
        busy = true;
        new Thread(() -> {
            try {
                status = "apk-downloading";
                notifyStatus();
                File dir = new File(act.getCacheDir(), "apk");
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
                File f = new File(dir, "update.apk");
                writeBytes(f, download(BASE + apkFile));
                Uri uri = FileProvider.getUriForFile(act, act.getPackageName() + ".files", f);
                Intent i = new Intent(Intent.ACTION_VIEW)
                        .setDataAndType(uri, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                act.runOnUiThread(() -> act.startActivity(i));
                status = "apk";
            } catch (Exception e) {
                status = "error";
                error = e.getMessage() == null ? e.toString() : e.getMessage();
            } finally {
                busy = false;
                notifyStatus();
            }
        }, "apk-updater").start();
    }

    /* ---------------- утилиты ---------------- */

    private long versionCode() {
        try {
            PackageInfo p = act.getPackageManager().getPackageInfo(act.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    private static byte[] download(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(60000);
        c.setRequestProperty("Cache-Control", "no-cache");
        try {
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode() + " — " + url);
            return readAll(c.getInputStream());
        } finally {
            c.disconnect();
        }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        try (InputStream is = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    private static String readString(InputStream in) throws IOException { return new String(readAll(in), "UTF-8"); }

    private static void writeBytes(File f, byte[] data) throws IOException {
        try (OutputStream o = new FileOutputStream(f)) { o.write(data); }
    }

    private static void writeString(File f, String s) throws IOException { writeBytes(f, s.getBytes("UTF-8")); }

    private static String sha256(byte[] data) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(data);
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format(Locale.ROOT, "%02x", b));
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
