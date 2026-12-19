/* ELM327Adapter — каркас для реального адаптера ELM327 (Bluetooth SPP / USB / Wi-Fi).
 *
 * СОСТОЯНИЕ: подключение заблокировано (HL.safety.hardwareAllowed() === false).
 * Протокольная логика (очередь команд, инициализация, разбор ответов) реализована,
 * чтобы подключить оборудование без переделки интерфейса — достаточно транспорта.
 *
 * Транспорт (интерфейс):
 *   open() → Promise, close() → Promise, write(str), onData(cb(str))
 * Возможные реализации: AndroidBluetoothTransport (через AndroidBridge), WebSerialTransport.
 * Каждая команда проходит HL.safety.checkObdCommand — пишущие режимы OBD отсекаются.
 */
(function (HL) {
  'use strict';

  function ELM327Adapter(transport, transportName) {
    HL.OBDAdapter.call(this, 'elm327', 'ELM327 (' + (transportName || 'Bluetooth / USB / Wi-Fi') + ')');
    this.transport = transport || null;
    this._buf = '';
    this._queue = [];
    this._busy = false;
    this.protocol = null;
    this.status = HL.safety.hardwareAllowed() ? 'disconnected' : 'unavailable';
  }
  ELM327Adapter.prototype = Object.create(HL.OBDAdapter.prototype);
  ELM327Adapter.prototype.constructor = ELM327Adapter;

  ELM327Adapter.prototype.getInfo = function () {
    return { id: this.id, name: this.name, transport: this.transport ? 'задан' : 'не задан',
             protocol: this.protocol || 'авто (ATSP0)', demo: false, readOnly: true,
             note: 'Подключение заблокировано до проверки совместимости' };
  };

  ELM327Adapter.prototype.connect = function () {
    if (!HL.safety.hardwareAllowed()) {
      this._setStatus('unavailable');
      return Promise.reject(new Error('Аппаратный режим заблокирован до проверки совместимости'));
    }
    if (!this.transport) return Promise.reject(new Error('Не задан транспорт'));
    var self = this;
    self._setStatus('connecting');
    self.transport.onData(function (chunk) { self._onData(chunk); });
    return self.transport.open()
      .then(function () { return self.send('ATZ', 4000); })
      .then(function () { return self.send('ATE0'); })
      .then(function () { return self.send('ATL0'); })
      .then(function () { return self.send('ATH0'); })
      .then(function () { return self.send('ATSP0'); })
      .then(function () { return self.send('0100', 8000); })   // запуск автоопределения протокола
      .then(function () { return self.send('ATDPN'); })
      .then(function (p) { self.protocol = p; self._setStatus('connected'); })
      .catch(function (e) { self._setStatus('error'); throw e; });
  };
  ELM327Adapter.prototype.disconnect = function () {
    this._setStatus('disconnected');
    return this.transport ? this.transport.close() : Promise.resolve();
  };

  /** Отправка одной команды с ожиданием приглашения '>'. Все команды — через safety. */
  ELM327Adapter.prototype.send = function (cmd, timeoutMs) {
    var check = HL.safety.checkObdCommand(cmd);
    if (!check.ok) { this._log('error', 'Заблокировано: ' + check.reason); return Promise.reject(new Error(check.reason)); }
    var self = this;
    return new Promise(function (resolve, reject) {
      self._queue.push({ cmd: cmd, resolve: resolve, reject: reject, timeout: timeoutMs || 2500 });
      self._pump();
    });
  };
  ELM327Adapter.prototype._pump = function () {
    if (this._busy || !this._queue.length) return;
    var job = this._queue.shift(), self = this;
    this._busy = true; this._buf = ''; this._job = job;
    job.timer = setTimeout(function () {
      self._busy = false; self._job = null;
      job.reject(new Error('Таймаут ответа на ' + job.cmd)); self._pump();
    }, job.timeout);
    this.transport.write(job.cmd + '\r');
  };
  ELM327Adapter.prototype._onData = function (chunk) {
    this._buf += chunk;
    if (this._buf.indexOf('>') < 0 || !this._job) return;
    var job = this._job, text = this._buf.replace('>', '').trim();
    clearTimeout(job.timer);
    this._busy = false; this._job = null;
    job.resolve(text); this._pump();
  };

  ELM327Adapter.prototype.getSupportedPids = function () {
    var self = this, all = [];
    function step(base) {
      return self.send('01' + (base < 16 ? '0' : '') + base.toString(16).toUpperCase()).then(function (r) {
        var list = HL.pids.parseSupported(r);
        all = all.concat(list);
        var next = base + 0x20;
        var nextHex = (next < 16 ? '0' : '') + next.toString(16).toUpperCase();
        return (list.indexOf(nextHex) >= 0 && next < 0x60) ? step(next) : all;
      });
    }
    return step(0);
  };
  ELM327Adapter.prototype.readPids = function (list) {
    var self = this, out = {};
    return list.reduce(function (p, pid) {
      return p.then(function () {
        return self.send('01' + pid).then(function (r) {
          var d = HL.pids.decode(r); if (!d.error) out[d.key] = d.value;
        }).catch(function () {});
      });
    }, Promise.resolve()).then(function () { return out; });
  };
  ELM327Adapter.prototype.readVoltage = function () {
    return this.send('ATRV').then(function (r) { var v = parseFloat(r); return isNaN(v) ? null : v; });
  };
  ELM327Adapter.prototype.readDTCs = function () {
    var self = this, res = {};
    return self.send('03', 5000).then(function (r) { res.stored = HL.pids.parseDTCs(r, 0x43); })
      .then(function () { return self.send('07', 5000); })
      .then(function (r) { res.pending = HL.pids.parseDTCs(r, 0x47); res.mil = res.stored.length > 0; return res; });
  };
  ELM327Adapter.prototype.clearDTCs = function () {
    // Режим 04 разрешается safety только после разблокировки и явного подтверждения.
    return this.send('04');
  };

  HL.ELM327Adapter = ELM327Adapter;
})(window.HL = window.HL || {});
