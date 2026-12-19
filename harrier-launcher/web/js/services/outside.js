/* Температура на улице для главного экрана (APK).
   1) Со штатной панели климата, если прошивка её там показывает (ClimateReader → outTemp).
   2) Иначе — погода из интернета (Open-Meteo, без ключа) по примерному месту магнитолы:
      координаты округлены до 0,1° (~10 км), точное место наружу не уходит.
   Запрос раз в 20 минут, только пока лаунчер на экране; последнее значение хранится до 3 часов. */
(function (HL) {
  'use strict';
  var EVERY = 20 * 60 * 1000, STALE = 3 * 60 * 60 * 1000, CAN_FRESH = 10 * 60 * 1000;
  var out = {
    value: null, source: null, ts: 0,
    init: function () {
      var c = HL.store.get('outsideCache');
      if (c && typeof c.v === 'number' && Date.now() - c.ts < STALE) this.set(c.v, c.src, c.ts, true);
      var self = this;
      setTimeout(function () { self.fetch(); }, 8000);
      setInterval(function () { if (!document.hidden) self.fetch(); }, EVERY);
    },
    /** Значение со штатной панели — приоритетнее погоды. */
    fromCan: function (t) { if (typeof t === 'number' && isFinite(t)) this.set(t, 'can', Date.now()); },
    set: function (v, src, ts, quiet) {
      this.value = v; this.source = src; this.ts = ts;
      if (!quiet) HL.store.set('outsideCache', { v: v, src: src, ts: ts });
      HL.bus.emit('outside', this.get());
    },
    get: function () {
      if (this.value === null || Date.now() - this.ts > STALE) return null;
      return { value: this.value, source: this.source, ts: this.ts };
    },
    fetch: function () {
      var self = this, b = window.AndroidBridge;
      if (this.source === 'can' && Date.now() - this.ts < CAN_FRESH) return;
      if (!b || !b.getRoughLocation || !window.fetch) return;
      var loc = ''; try { loc = b.getRoughLocation() || ''; } catch (e) { loc = ''; }
      var m = /^(-?\d+(?:\.\d)?),(-?\d+(?:\.\d)?)$/.exec(loc);
      if (!m) return;
      fetch('https://api.open-meteo.com/v1/forecast?latitude=' + m[1] + '&longitude=' + m[2] + '&current=temperature_2m', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          var t = j && j.current && j.current.temperature_2m;
          if (typeof t === 'number' && !(self.source === 'can' && Date.now() - self.ts < CAN_FRESH)) self.set(t, 'web', Date.now());
        })
        .catch(function () { /* нет интернета — покажем последнее значение */ });
    },
    /** «+5°», «−3°», «0°» */
    fmt: function (v) { var r = Math.round(v); return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r) + '°'; }
  };
  HL.outside = out;
})(window.HL = window.HL || {});
