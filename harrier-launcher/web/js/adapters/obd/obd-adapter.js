/* OBDAdapter — абстрактный интерфейс источника данных двигателя.
 *
 * Любая реализация (DEMO, ELM327, Toyota TDI, …) обязана предоставить:
 *   connect()            → Promise<void>
 *   disconnect()         → Promise<void>
 *   getInfo()            → { id, name, transport, protocol, demo:boolean, readOnly:boolean }
 *   getSupportedPids()   → Promise<string[]>        // например ['04','05','0C','0D']
 *   readPids(pids)       → Promise<{[key]: number}> // ключи из HL.pids.table[pid].key
 *   readVoltage()        → Promise<number|null>     // напряжение на разъёме (ELM: AT RV)
 *   readDTCs()           → Promise<{stored:string[], pending:string[], mil:boolean}>
 *   clearDTCs()          → Promise<void>            // в реальном режиме блокируется HL.safety
 * Состояние: this.status ∈ disconnected | connecting | connected | error | unavailable
 * События:   'status' (status), 'log' ({level, msg})
 */
(function (HL) {
  'use strict';

  function OBDAdapter(id, name) {
    HL.Emitter.call(this);
    this.id = id; this.name = name;
    this.status = 'disconnected';
  }
  HL.Emitter.mixin(OBDAdapter);
  function notImpl(name) { return Promise.reject(new Error('OBDAdapter.' + name + ' не реализован')); }
  OBDAdapter.prototype.connect = function () { return notImpl('connect'); };
  OBDAdapter.prototype.disconnect = function () { return notImpl('disconnect'); };
  OBDAdapter.prototype.getInfo = function () { return { id: this.id, name: this.name, demo: false, readOnly: true }; };
  OBDAdapter.prototype.getSupportedPids = function () { return notImpl('getSupportedPids'); };
  OBDAdapter.prototype.readPids = function () { return notImpl('readPids'); };
  OBDAdapter.prototype.readVoltage = function () { return notImpl('readVoltage'); };
  OBDAdapter.prototype.readDTCs = function () { return notImpl('readDTCs'); };
  OBDAdapter.prototype.clearDTCs = function () { return notImpl('clearDTCs'); };
  OBDAdapter.prototype.isConnected = function () { return this.status === 'connected'; };
  OBDAdapter.prototype._setStatus = function (s) {
    if (this.status === s) return;
    this.status = s; this.emit('status', s);
  };
  OBDAdapter.prototype._log = function (level, msg) { this.emit('log', { level: level, msg: msg }); };

  /* ---------------- DEMO-реализация ----------------
   * Данные берутся из HL.demoSim, проходят через кодировщик → декодер PID,
   * поэтому DEMO проверяет и цепочку разбора ответов ЭБУ. */
  // Профиль поддерживаемых PID, типичный для 1MZ-FE / Lexus RX300 1999 (ISO 9141-2).
  // PID 42 (напряжение ЭБУ) и 46 (наружная температура) в машинах 1999 г. обычно отсутствуют.
  var DEMO_SUPPORTED = ['04', '05', '06', '07', '08', '09', '0C', '0D', '0E', '0F', '10', '11', '14'];

  function DemoOBDAdapter() {
    OBDAdapter.call(this, 'demo-obd', 'DEMO OBD (симуляция)');
  }
  DemoOBDAdapter.prototype = Object.create(OBDAdapter.prototype);
  DemoOBDAdapter.prototype.constructor = DemoOBDAdapter;

  DemoOBDAdapter.prototype.getInfo = function () {
    var four = HL.store.get('engine') === '5S-FE';
    return { id: this.id, name: this.name, transport: 'виртуальный', protocol: 'ISO 9141-2 (симуляция)',
             ecu: (four ? '5S-FE 2.2 I4' : '1MZ-FE 3.0 V6') + ' · DEMO', demo: true, readOnly: true };
  };
  DemoOBDAdapter.prototype.connect = function () {
    var self = this;
    if (!HL.demoSim.state.obdPlugged) {
      self._setStatus('error');
      self._log('error', 'DEMO: адаптер не отвечает (в DEMO-панели отключён OBD)');
      return Promise.reject(new Error('Адаптер не отвечает'));
    }
    self._setStatus('connecting');
    self._log('info', 'DEMO: ATZ → ELM327 v1.5 (виртуальный)');
    return new Promise(function (res) {
      setTimeout(function () {
        if (!HL.demoSim.state.obdPlugged) { self._setStatus('error'); return res(); }
        self._log('info', 'DEMO: протокол ISO 9141-2 определён, ЭБУ отвечает');
        self._setStatus('connected'); res();
      }, 700);
    });
  };
  DemoOBDAdapter.prototype.disconnect = function () {
    this._setStatus('disconnected');
    this._log('info', 'DEMO: соединение закрыто');
    return Promise.resolve();
  };
  DemoOBDAdapter.prototype._guard = function () {
    if (!HL.demoSim.state.obdPlugged) { this._setStatus('error'); return Promise.reject(new Error('Нет связи с адаптером')); }
    if (this.status !== 'connected') return Promise.reject(new Error('Адаптер не подключён'));
    return null;
  };
  DemoOBDAdapter.prototype.getSupportedPids = function () {
    var g = this._guard(); if (g) return g;
    // «Отвечаем» маской и разбираем её настоящим парсером
    var raw = HL.pids.encodeSupported(0x00, DEMO_SUPPORTED);
    return Promise.resolve(HL.pids.parseSupported(raw).filter(function (p) { return HL.pids.table[p]; }));
  };
  DemoOBDAdapter.prototype.readPids = function (list) {
    var g = this._guard(); if (g) return g;
    var s = HL.demoSim.values(), out = {};
    list.forEach(function (pid) {
      if (DEMO_SUPPORTED.indexOf(pid) < 0) return;           // ЭБУ ответил бы NO DATA
      var def = HL.pids.table[pid];
      if (!def || s[def.key] === undefined) return;
      var r = HL.pids.decode(HL.pids.encode(pid, s[def.key]));
      if (!r.error) out[r.key] = r.value;
    });
    return Promise.resolve(out);
  };
  DemoOBDAdapter.prototype.readVoltage = function () {
    var g = this._guard(); if (g) return g;
    return Promise.resolve(Math.round(HL.demoSim.values().voltage * 10) / 10); // ELM327 ATRV даёт 0.1 В
  };
  DemoOBDAdapter.prototype.readDTCs = function () {
    var g = this._guard(); if (g) return g;
    var d = HL.demoSim.state.dtcs;
    var stored = HL.pids.parseDTCs(HL.pids.encodeDTCs(d.stored, 0x43), 0x43);
    var pending = HL.pids.parseDTCs(HL.pids.encodeDTCs(d.pending, 0x47), 0x47);
    return Promise.resolve({ stored: stored, pending: pending, mil: stored.length > 0 });
  };
  DemoOBDAdapter.prototype.clearDTCs = function () {
    var g = this._guard(); if (g) return g;
    // Только виртуальный автомобиль. Реальные адаптеры проходят через HL.safety.
    HL.demoSim.clearDtcs();
    this._log('warn', 'DEMO: виртуальные ошибки сброшены (в автомобиль ничего не отправлялось)');
    return Promise.resolve();
  };

  HL.OBDAdapter = OBDAdapter;
  HL.DemoOBDAdapter = DemoOBDAdapter;
  HL.DEMO_SUPPORTED_PIDS = DEMO_SUPPORTED;
})(window.HL = window.HL || {});
