package ru.harrier.launcher;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ContentValues;
import android.content.Context;
import android.content.IntentFilter;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Оболочка WebView для веб-лаунчера.
 *
 * Страница грузится из assets через WebViewAssetLoader по адресу
 * https://appassets.androidplatform.net/app/index.html — это локальный
 * виртуальный домен, сеть не используется (разрешения INTERNET у приложения нет).
 *
 * AndroidBridge намеренно НЕ даёт доступа к Bluetooth, USB, CAN или камерам
 * (GPS — это приёмник самой магнитолы, читается только скорость):
 * подключение реальных устройств автомобиля заблокировано до проверки совместимости.
 */
public class MainActivity extends Activity {

    // Интерфейс: скачанное обновление (files/web) или встроенная копия (assets/web) — см. WebUpdater
    private static final String START_URL = "https://appassets.androidplatform.net/app/index.html";
    private static final long CHECK_EVERY_MS = 30 * 60 * 1000;

    private WebView web;
    private GpsSpeed gps;
    private InstalledApps apps;
    private ApkInstaller installer;
    private SyuCan syu;
    private BroadcastReceiver pkgReceiver;
    private WebUpdater updater;
    private final android.os.Handler handler = new android.os.Handler(android.os.Looper.getMainLooper());
    private long lastCheckAt;
    private BroadcastReceiver volReceiver;
    private android.database.ContentObserver settingsObserver;
    private Boolean lastNight;

    private void pushNight() {
        boolean n = CarState.night(this);
        if (lastNight != null && lastNight == n) return;
        lastNight = n;
        if (web != null) web.evaluateJavascript("window.HL&&HL.app&&HL.app.onNight&&HL.app.onNight(" + n + ")", null);
    }

    @Override
    public void onConfigurationChanged(android.content.res.Configuration c) {
        super.onConfigurationChanged(c);
        pushNight();
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        apps = new InstalledApps(this);
        installer = new ApkInstaller(this, json -> { if (web != null) web.post(() -> web.evaluateJavascript(
                "window.HL&&HL.app&&HL.app.onInstall&&HL.app.onInstall(" + json + ")", null)); });
        updater = new WebUpdater(this, json -> {
            if (web != null) web.post(() -> web.evaluateJavascript(
                    "window.HL&&HL.app&&HL.app.onUpdateStatus&&HL.app.onUpdateStatus(" + json + ")", null));
        });
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/app/", updater)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .addPathHandler("/appicon/", apps)   // иконки приложений для меню
                .build();

        web = new WebView(this);
        web.setBackgroundColor(0xFF000000);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // localStorage для настроек
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);                   // системный масштаб шрифта не ломает вёрстку

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Только локальные страницы; внешние ссылки не открываем.
                return !"appassets.androidplatform.net".equals(request.getUrl().getHost());
            }
        });
        gps = new GpsSpeed(this, web);
        // климат с CAN-декодера (только чтение) → в веб-часть
        // громкость кнопками руля/ручкой и смена ночного режима (фары) — сразу в верхнюю строку
        volReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                web.evaluateJavascript("window.HL&&HL.app&&HL.app.onVolume&&HL.app.onVolume(" + CarState.volume(MainActivity.this) + ")", null);
            }
        };
        IntentFilter vf = new IntentFilter("android.media.VOLUME_CHANGED_ACTION");
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(volReceiver, vf, Context.RECEIVER_EXPORTED);
        else registerReceiver(volReceiver, vf);
        settingsObserver = new android.database.ContentObserver(handler) {
            @Override
            public void onChange(boolean selfChange) { pushNight(); }
        };
        try {
            getContentResolver().registerContentObserver(android.provider.Settings.System.CONTENT_URI, true, settingsObserver);
            getContentResolver().registerContentObserver(android.provider.Settings.Global.CONTENT_URI, true, settingsObserver);
        } catch (Exception ignored) { }
        ClimateReader.setListener(json -> web.post(() -> web.evaluateJavascript(
                "window.HL&&HL.app&&HL.app.onClimate&&HL.app.onClimate(" + json + ")", null)));
        // CAN напрямую из службы прошивки FYT/SYU (только чтение); если её нет — остаётся чтение штатного окна
        syu = new SyuCan(this, json -> web.post(() -> web.evaluateJavascript(
                "window.HL&&HL.app&&HL.app.onClimate&&HL.app.onClimate(" + json + ")", null)));
        syu.start();
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        setContentView(web);
        hideSystemUi();
        web.loadUrl(START_URL);

        // установили / удалили приложение — обновить меню
        pkgReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                apps.clearIcons();
                web.evaluateJavascript("window.HL&&HL.apps&&HL.apps.load()", null);
            }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_PACKAGE_ADDED);
        f.addAction(Intent.ACTION_PACKAGE_REMOVED);
        f.addAction(Intent.ACTION_PACKAGE_CHANGED);
        f.addDataScheme("package");
        registerReceiver(pkgReceiver, f);
    }

    /** Кнопка «Домой» магнитолы, когда лаунчер уже открыт: на главный экран. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (web != null) web.evaluateJavascript(
                "window.HL&&HL.app&&(HL.ui.closeModal(),HL.modules.launcher.close(),HL.app.go('dashboard'))", null);
    }

    private void hideSystemUi() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    public void onBackPressed() {
        // Как лаунчер мы не закрываемся: «Назад» отдаём веб-части.
        web.evaluateJavascript("window.HL && HL.app && HL.app.onBack && HL.app.onBack()", null);
    }

    @Override
    protected void onStart() {
        super.onStart();
        // экономия ОЗУ/процессора: пока лаунчер скрыт, WebView стоит на паузе
        if (web != null) { web.onResume(); web.resumeTimers(); }
        if (gps != null) gps.resume();
        scheduleChecks();
    }

    /** Проверка обновлений: через 15 с после показа и далее каждые 30 минут, пока лаунчер на экране. */
    private final Runnable checkTask = new Runnable() {
        @Override
        public void run() {
            lastCheckAt = System.currentTimeMillis();
            updater.checkAsync();
            handler.postDelayed(this, CHECK_EVERY_MS);
        }
    };

    private void scheduleChecks() {
        handler.removeCallbacks(checkTask);
        long since = System.currentTimeMillis() - lastCheckAt;
        handler.postDelayed(checkTask, since > CHECK_EVERY_MS ? 15000 : CHECK_EVERY_MS - since);
    }

    @Override
    protected void onStop() {
        handler.removeCallbacks(checkTask);
        if (gps != null) gps.pause();
        if (web != null) { web.onPause(); web.pauseTimers(); }
        super.onStop();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == GpsSpeed.PERMISSION_REQUEST && gps != null) {
            gps.onPermissionResult(results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED);
        }
    }

    @Override
    protected void onDestroy() {
        if (gps != null) gps.pause();
        ClimateReader.setListener(null);
        if (syu != null) syu.stop();
        if (volReceiver != null) try { unregisterReceiver(volReceiver); } catch (Exception ignored) { }
        if (settingsObserver != null) try { getContentResolver().unregisterContentObserver(settingsObserver); } catch (Exception ignored) { }
        if (pkgReceiver != null) try { unregisterReceiver(pkgReceiver); } catch (Exception ignored) { }
        if (web != null) web.destroy();
        super.onDestroy();
    }

    /** Методы, доступные из JS как window.AndroidBridge. */
    private class Bridge {

        @JavascriptInterface
        public String getPlatformInfo() {
            try {
                JSONObject o = new JSONObject();
                o.put("platform", "android");
                o.put("sdk", Build.VERSION.SDK_INT);
                o.put("release", Build.VERSION.RELEASE);
                o.put("model", Build.MODEL);
                o.put("hardware", Build.HARDWARE);
                o.put("appVersion", BuildConfigHolder.versionName(MainActivity.this));
                return o.toString();
            } catch (Exception e) {
                return "{\"platform\":\"android\"}";
            }
        }

        /** Запуск внешнего приложения (музыка/навигация). kind: "music" | "navigation". */
        @JavascriptInterface
        public boolean launchApp(String kind, String pkg) {
            PackageManager pm = getPackageManager();
            Intent i = null;
            if (pkg != null && !pkg.isEmpty()) i = pm.getLaunchIntentForPackage(pkg);
            if (i == null && "music".equals(kind)) {
                i = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_MUSIC);
            } else if (i == null && "navigation".equals(kind)) {
                i = new Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0"));
            }
            if (i == null || i.resolveActivity(pm) == null) return false;
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                startActivity(i);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        /** Сохранение текстового отчёта диагностики в «Загрузки». */
        @JavascriptInterface
        public boolean saveText(String name, String text) {
            if (Build.VERSION.SDK_INT < 29) return false; // на старых Android нужен WRITE_EXTERNAL_STORAGE
            try {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.DISPLAY_NAME, name.replaceAll("[^A-Za-z0-9._-]", "_"));
                v.put(MediaStore.Downloads.MIME_TYPE, "text/plain");
                v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) return false;
                try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                    if (os == null) return false;
                    os.write(text.getBytes(StandardCharsets.UTF_8));
                }
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        /** Отправить текст через «Поделиться» (Telegram и т. п.) — для отчёта о магнитоле. */
        @JavascriptInterface
        public boolean shareText(String subject, String text) {
            try {
                Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(Intent.EXTRA_SUBJECT, subject)
                        .putExtra(Intent.EXTRA_TEXT, text);
                if (send.resolveActivity(getPackageManager()) == null) return false;
                startActivity(Intent.createChooser(send, subject).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        /** Обновления с GitHub: состояние, проверка сейчас, установка новой версии APK. */
        @JavascriptInterface
        public String getUpdateStatus() { return updater.statusJson(); }

        @JavascriptInterface
        public void checkUpdates() { lastCheckAt = System.currentTimeMillis(); updater.checkAsync(); }

        @JavascriptInterface
        public void installUpdate() { updater.installApkAsync(); }

        /** Все приложения магнитолы для меню. */
        @JavascriptInterface
        public String getApps() { return apps.list(); }

        @JavascriptInterface
        public boolean launchComponent(String pkg, String cls) { return apps.launch(pkg, cls); }

        /** Скорость по GPS магнитолы (только чтение). */
        @JavascriptInterface
        public void startGps() { gps.start(); }

        @JavascriptInterface
        public void stopGps() { gps.stop(); }

        /** Сведения о магнитоле для раздела «Диагностика → Магнитола» (только чтение). */
        @JavascriptInterface
        public String getHeadUnitInfo() { return HeadUnitInfo.collect(MainActivity.this); }

        /** Климат с CAN-декодера: последнее прочитанное состояние (JSON) или пустая строка. */
        @JavascriptInterface
        public String getClimate() {
            String s = SyuCan.state();
            if (s == null) s = ClimateReader.state();
            return s == null ? "" : s;
        }

        /** Примерное место (0,1°) для погоды на главном экране, или пустая строка. */
        @JavascriptInterface
        public String getRoughLocation() { return GpsSpeed.roughLocation(MainActivity.this); }

        /** Диагностика климата: что видит служба (события и окна). */
        @JavascriptInterface
        public String climateDiag() {
            try {
                org.json.JSONObject o = new org.json.JSONObject(ClimateReader.diag());
                o.put("syu", SyuCan.diag());
                return o.toString();
            } catch (Exception e) { return ClimateReader.diag(); }
        }

        /** Включено ли чтение климата («Спец. возможности» → Harrier: климат с CAN). */
        @JavascriptInterface
        public String climateAccess() {
            if (SyuCan.state() != null) return "on";
            boolean on = ClimateReader.enabled(MainActivity.this);
            return on ? (ClimateReader.running() ? "on" : "starting") : "off";
        }

        /** Открыть системные «Спец. возможности», чтобы включить чтение климата. */
        @JavascriptInterface
        public boolean openClimateAccess() {
            try {
                startActivity(new Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        /** Верхняя строка: громкость медиа магнитолы, интернет, ночной режим (фары). */
        @JavascriptInterface
        public String getVolume() { return CarState.volume(MainActivity.this); }

        @JavascriptInterface
        public void setVolume(int v) { CarState.setVolume(MainActivity.this, v); }

        @JavascriptInterface
        public String getNetInfo() { return CarState.netInfo(MainActivity.this); }

        @JavascriptInterface
        public String getNet() { return CarState.net(MainActivity.this); }

        @JavascriptInterface
        public boolean isNight() { return CarState.night(MainActivity.this); }

        /** Установка приложений по ссылке (AutoKit для CarPlay, релизы с GitHub). */
        @JavascriptInterface
        public boolean installApk(String url, String name) { return installer.install(url, name); }

        @JavascriptInterface
        public String installStatus() { return installer.status(); }

        @JavascriptInterface
        public void openInstallPermission() { runOnUiThread(installer::openPermission); }

        @JavascriptInterface
        public void keepScreenOn(final boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }
    }

    /** Имя версии без генерации BuildConfig. */
    private static final class BuildConfigHolder {
        static String versionName(Activity a) {
            try {
                return a.getPackageManager().getPackageInfo(a.getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "?";
            }
        }
    }
}
