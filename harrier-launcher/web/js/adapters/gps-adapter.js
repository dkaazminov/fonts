/* Скорость по GPS — собственный приёмник магнитолы (не устройство автомобиля, только чтение).
 *
 * В APK координаты получает MainActivity (LocationManager, GPS_PROVIDER) и передаёт сюда
 * через HL.gps._fix(...) / HL.gps._status(...). В браузере GPS недоступен — используется DEMO.
 *
 * Состояния: unavailable (нет моста), off (выключено в настройках), denied (нет разрешения),
 * disabled (геолокация выключена в системе), searching (поиск спутников), fix (есть данные). */
(function (HL) {
  'use strict';
  var STALE_MS = 4000;      // без новых точек дольше — считаем, что сигнал потерян
  var STILL_KMH = 2;        // ниже — показываем 0 (дрожание GPS на стоянке)

  function Gps() {
    HL.Emitter.call(this);
    this.status = 'unavailable';
    this.speed = null;       // км/ч
    this.accuracy = null;    // м
    this.sats = null;        // спутников в решении
    this.satsVisible = null;
    this.lastAt = 0;
    this._smooth = null;
    var self = this;
    setInterval(function () { self._checkStale(); }, 1000);
  }
  Gps.prototype = Object.create(HL.Emitter.prototype);
  Gps.prototype.constructor = Gps;

  Gps.prototype.bridge = function () { var b = window.AndroidBridge; return b && b.startGps ? b : null; };
  Gps.prototype.available = function () { return !!this.bridge(); };
  /** Используется ли GPS как источник скорости на главном экране. */
  Gps.prototype.active = function () { return this.available() && HL.store.get('speedSource') !== 'demo'; };

  Gps.prototype.start = function () {
    var b = this.bridge();
    if (!b) { this._set('unavailable'); return; }
    if (HL.store.get('speedSource') === 'demo') { this.stop(); this._set('off'); return; }
    this._set('searching');
    try { b.startGps(); } catch (e) { this._set('unavailable'); }
  };
  Gps.prototype.stop = function () {
    var b = this.bridge();
    if (b && b.stopGps) try { b.stopGps(); } catch (e) {}
    this.speed = null; this._smooth = null;
  };

  /** Вызывается из Android: speed — м/с (или -1, если неизвестна), accuracy — м. */
  Gps.prototype._fix = function (speedMs, accuracy, sats) {
    if (this.status === 'off') return;
    var kmh = speedMs >= 0 ? speedMs * 3.6 : null;
    if (kmh !== null) {
      // лёгкое сглаживание, без запаздывания при разгоне
      this._smooth = this._smooth === null ? kmh : this._smooth + (kmh - this._smooth) * 0.75;
      this.speed = this._smooth < STILL_KMH ? 0 : this._smooth;
    }
    this.accuracy = accuracy >= 0 ? accuracy : null;
    if (sats >= 0) this.sats = sats;
    this.lastAt = Date.now();
    if (this.status !== 'fix') this._set('fix');
    this.emit('update', this);
  };
  /** Вызывается из Android: searching | denied | disabled; satsVisible — видимые спутники. */
  Gps.prototype._status = function (st, satsVisible, satsUsed) {
    if (typeof satsVisible === 'number' && satsVisible >= 0) this.satsVisible = satsVisible;
    if (typeof satsUsed === 'number' && satsUsed >= 0) this.sats = satsUsed;
    if (st && st !== this.status && !(st === 'searching' && this.status === 'fix')) this._set(st);
    else this.emit('update', this);
  };
  Gps.prototype._checkStale = function () {
    if (this.status === 'fix' && Date.now() - this.lastAt > STALE_MS) {
      this.speed = null; this._smooth = null; this._set('searching');
    }
  };
  Gps.prototype._set = function (st) {
    var prev = this.status; this.status = st;
    if (st !== 'fix') { this.speed = null; this._smooth = null; }
    if (prev !== st && HL.diagLog) HL.diagLog.add(st === 'fix' ? 'ok' : (st === 'denied' || st === 'disabled' ? 'warn' : 'info'), 'GPS', Gps.statusText(st));
    this.emit('status', st);
    this.emit('update', this);
  };
  Gps.statusText = function (st) {
    return ({
      unavailable: 'GPS доступен только в APK на магнитоле',
      off: 'Скорость по GPS выключена в настройках',
      denied: 'Нет разрешения на геолокацию',
      disabled: 'Геолокация выключена в настройках Android',
      searching: 'Поиск спутников…',
      fix: 'Есть сигнал GPS'
    })[st] || st;
  };

  HL.Gps = Gps;
})(window.HL = window.HL || {});
