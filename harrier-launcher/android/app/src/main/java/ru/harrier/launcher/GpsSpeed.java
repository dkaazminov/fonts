package ru.harrier.launcher;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.GnssStatus;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import android.webkit.WebView;

import java.util.Locale;

/**
 * Скорость по GPS-приёмнику магнитолы. Только чтение, в автомобиль ничего не отправляется.
 * Данные уходят в веб-часть: HL.gps._fix(скорость м/с, точность м, спутники) и HL.gps._status(...).
 */
final class GpsSpeed implements LocationListener {

    static final int PERMISSION_REQUEST = 41;
    private static volatile Location last;

    /** Примерное место для погоды: округлено до ~10 км (0,1°), точные координаты наружу не уходят. */
    static String roughLocation(android.content.Context ctx) {
        Location l = last;
        if (l == null) {
            try {
                LocationManager lm = (LocationManager) ctx.getSystemService(android.content.Context.LOCATION_SERVICE);
                for (String p : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER}) {
                    @SuppressWarnings("MissingPermission") Location x = lm.getLastKnownLocation(p);
                    if (x != null && (l == null || x.getTime() > l.getTime())) l = x;
                }
            } catch (Exception ignored) { }
        }
        if (l == null) return "";
        return String.format(Locale.US, "%.1f,%.1f", l.getLatitude(), l.getLongitude());
    }

    private final Activity activity;
    private final WebView web;
    private final LocationManager lm;
    private boolean wanted;      // веб-часть попросила GPS
    private boolean running;     // подписка на обновления активна
    private Location prev;
    private int satsUsed = -1;
    private GnssStatus.Callback gnssCallback;

    GpsSpeed(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        this.lm = (LocationManager) activity.getSystemService(Context.LOCATION_SERVICE);
    }

    /** Из JS (любой поток). */
    void start() { activity.runOnUiThread(() -> { wanted = true; resume(); }); }

    void stop() { activity.runOnUiThread(() -> { wanted = false; pause(); }); }

    /** onStart активити и после выдачи разрешения. */
    void resume() {
        if (!wanted || running) return;
        if (lm == null) { status("disabled"); return; }
        if (!hasPermission()) {
            if (Build.VERSION.SDK_INT >= 23) {
                activity.requestPermissions(new String[]{
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION}, PERMISSION_REQUEST);
            }
            status("denied");
            return;
        }
        subscribe();
    }

    /** onStop активити: экран лаунчера не виден — GPS не держим. */
    void pause() {
        if (!running) return;
        try { lm.removeUpdates(this); } catch (Exception ignored) { }
        if (Build.VERSION.SDK_INT >= 24 && gnssCallback != null) {
            try { lm.unregisterGnssStatusCallback(gnssCallback); } catch (Exception ignored) { }
        }
        running = false;
        prev = null;
    }

    void onPermissionResult(boolean granted) {
        if (granted) resume(); else status("denied");
    }

    private boolean hasPermission() {
        return Build.VERSION.SDK_INT < 23
                || activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @SuppressLint("MissingPermission")
    private void subscribe() {
        try {
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 500, 0f, this, Looper.getMainLooper());
        } catch (Exception e) {
            status("disabled");
            return;
        }
        running = true;
        if (Build.VERSION.SDK_INT >= 24) {
            gnssCallback = new GnssStatus.Callback() {
                @Override
                public void onSatelliteStatusChanged(GnssStatus st) {
                    int used = 0;
                    for (int i = 0; i < st.getSatelliteCount(); i++) if (st.usedInFix(i)) used++;
                    satsUsed = used;
                    js(String.format(Locale.US, "HL.gps._status(null,%d,%d)", st.getSatelliteCount(), used));
                }
            };
            try { lm.registerGnssStatusCallback(gnssCallback, new android.os.Handler(Looper.getMainLooper())); } catch (Exception ignored) { }
        }
        status(lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ? "searching" : "disabled");
    }

    @Override
    public void onLocationChanged(Location loc) {
        float speed = -1f;
        if (loc.hasSpeed()) {
            speed = loc.getSpeed();
        } else if (prev != null) {
            long dt = loc.getTime() - prev.getTime();
            if (dt > 0 && dt < 5000) speed = prev.distanceTo(loc) / (dt / 1000f);
        }
        prev = loc;
        last = loc;
        float acc = loc.hasAccuracy() ? loc.getAccuracy() : -1f;
        js(String.format(Locale.US, "HL.gps._fix(%.3f,%.1f,%d)", speed, acc, satsUsed));
    }

    @Override public void onProviderEnabled(String provider) { status("searching"); }
    @Override public void onProviderDisabled(String provider) { status("disabled"); }
    @Override public void onStatusChanged(String provider, int s, Bundle extras) { }

    private void status(String st) { js("HL.gps._status('" + st + "')"); }

    private void js(String code) {
        web.post(() -> web.evaluateJavascript("window.HL&&HL.gps&&" + code, null));
    }
}
