/* VehicleService — единая точка данных автомобиля для всех экранов.
 * Опрашивает активный OBDAdapter, хранит последние значения и историю,
 * помечает происхождение каждого значения (DEMO / OBD / датчик). */
(function (HL) {
  'use strict';
  var HIST_LEN = 600;          // 10 минут при шаге 1 с
  var FAST = ['0C', '0D'];     // скорость и обороты — часто
  var SLOW_EVERY = 4;          // остальные — каждый 4-й цикл

  // Метаданные отображаемых параметров
  var META = {
    speed:   { name: 'Скорость',          unit: 'км/ч',  digits: 0, min: 0,   max: 200 },
    rpm:     { name: 'Обороты',           unit: 'об/мин', digits: 0, min: 0,   max: 7000 },
    coolant: { name: 'Температура ОЖ', short: 'Темп. ОЖ',    unit: '°C',    digits: 0, min: -40, max: 130, warn: 105, danger: 112 },
    outside: { name: 'Снаружи',           unit: '°C',    digits: 0, min: -40, max: 50 },
    voltage: { name: 'Напряжение',        unit: 'В',     digits: 1, min: 10,  max: 16, low: 12.0, high: 14.9 }
  };

  function VehicleService() {
    HL.Emitter.call(this);
    this.v = {};          // key → { value, ts, demo, src }
    this.hist = {};       // key → [{t, v}]
    this.obd = null;
    this.supported = [];
    this._cycle = 0;
    this._timer = null;
    this._histTimer = null;
    this._polling = false;
  }
  HL.Emitter.mixin(VehicleService);
  VehicleService.META = META;

  VehicleService.prototype.setObdAdapter = function (adapter) {
    var self = this;
    if (this._offStatus) this._offStatus();
    if (this._offLog) this._offLog();
    this.obd = adapter;
    this._offStatus = adapter.on('status', function (s) {
      HL.diagLog.add(s === 'error' ? 'error' : 'info', adapter.name, 'Статус: ' + VehicleService.statusText(s));
      if (s === 'connected') self._onConnected();
      if (s !== 'connected') self._invalidateObd();
      self.emit('status', s);
    });
    this._offLog = adapter.on('log', function (e) { HL.diagLog.add(e.level, adapter.name, e.msg); });
  };
  VehicleService.statusText = function (s) {
    return { disconnected: 'отключён', connecting: 'подключение…', connected: 'подключён', error: 'нет связи', unavailable: 'недоступен' }[s] || s;
  };
  VehicleService.prototype.connect = function () {
    var self = this;
    return this.obd.connect().catch(function (e) { HL.diagLog.add('error', self.obd.name, e.message); throw e; });
  };
  VehicleService.prototype.disconnect = function () { return this.obd.disconnect(); };

  VehicleService.prototype._onConnected = function () {
    var self = this;
    this.obd.getSupportedPids().then(function (list) {
      self.supported = list;
      HL.diagLog.add('info', self.obd.name, 'Поддерживаемые PID: ' + list.join(' '));
      self.emit('supported', list);
    }).catch(function () {});
  };
  VehicleService.prototype._invalidateObd = function () {
    var self = this;
    Object.keys(this.v).forEach(function (k) { if (self.v[k].src !== 'датчик') self.v[k].value = null; });
    this.emit('update', this.v);
  };

  VehicleService.prototype.start = function () {
    var self = this;
    // в рабочем режиме без OBD опрашивать нечего — обновляем экран раз в секунду, а не 4 раза
    this._timer = setInterval(function () { self._poll(); }, HL.LIVE ? 1000 : 250);
    this._histTimer = setInterval(function () { self._sampleHistory(); }, 1000);
  };

  VehicleService.prototype._set = function (key, value, src) {
    var demo = !!(this.obd && this.obd.getInfo().demo) || src === 'DEMO';
    this.v[key] = { value: value, ts: Date.now(), demo: demo, src: src };
  };

  VehicleService.prototype._poll = function () {
    var self = this;
    // Наружная температура: в 1999 г. PID 46 обычно нет → внешний датчик (в DEMO — симуляция)
    if (HL.store.get('demoMode')) this._set('outside', HL.demoSim.values().outside, 'датчик');
    if (this._polling || !this.obd || !this.obd.isConnected()) { this.emit('update', this.v); return; }
    this._polling = true;
    var slow = (this._cycle++ % SLOW_EVERY) === 0;
    var list = slow ? this.supported.filter(function (p) { return HL.pids.table[p]; }) : FAST;
    if (!list.length) list = FAST;
    var src = this.obd.getInfo().demo ? 'DEMO OBD' : 'OBD';
    this.obd.readPids(list).then(function (vals) {
      Object.keys(vals).forEach(function (k) { self._set(k, vals[k], src); });
      if (slow) return self.obd.readVoltage().then(function (volt) { if (volt !== null) self._set('voltage', volt, src + ' · AT RV'); });
    }).catch(function (e) {
      HL.diagLog.add('error', self.obd.name, 'Ошибка опроса: ' + e.message);
    }).then(function () { self._polling = false; self.emit('update', self.v); });
  };

  VehicleService.prototype._sampleHistory = function () {
    var now = Date.now(), self = this;
    Object.keys(this.v).forEach(function (k) {
      var h = self.hist[k] || (self.hist[k] = []);
      var val = self.v[k].value;
      h.push({ t: now, v: (val === null || val === undefined) ? null : val });
      if (h.length > HIST_LEN) h.shift();
    });
    this.emit('history');
  };

  VehicleService.prototype.get = function (key) { var e = this.v[key]; return e ? e.value : null; };
  VehicleService.prototype.entry = function (key) { return this.v[key] || null; };
  VehicleService.prototype.history = function (key, seconds) {
    var h = this.hist[key] || [];
    if (!seconds) return h;
    var from = Date.now() - seconds * 1000;
    return h.filter(function (p) { return p.t >= from; });
  };
  VehicleService.prototype.level = function (key, value) {
    var m = META[key]; if (!m || value === null || value === undefined) return '';
    if (m.danger !== undefined && value >= m.danger) return 'danger';
    if (m.warn !== undefined && value >= m.warn) return 'warn';
    if (m.low !== undefined && value < m.low) return 'warn';
    if (m.high !== undefined && value > m.high) return 'warn';
    return '';
  };

  HL.VehicleService = VehicleService;
})(window.HL = window.HL || {});
