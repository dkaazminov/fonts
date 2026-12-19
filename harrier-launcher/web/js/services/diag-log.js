/* Журнал диагностики: события подключения, чтения параметров и ошибок. */
(function (HL) {
  'use strict';
  var MAX = 500;
  var log = new HL.Emitter();
  log.entries = [];
  log.add = function (level, src, msg) {
    var e = { t: new Date(), level: level, src: src, msg: msg, demo: HL.store.get('demoMode') };
    log.entries.push(e);
    if (log.entries.length > MAX) log.entries.shift();
    log.emit('entry', e);
    return e;
  };
  log.clear = function () { log.entries = []; log.emit('clear'); };
  log.toText = function () {
    return log.entries.map(function (e) {
      return HL.util.fmtTimeSec(e.t) + ' [' + e.level.toUpperCase() + '] ' + (e.demo ? '[DEMO] ' : '') + e.src + ': ' + e.msg;
    }).join('\n');
  };
  HL.diagLog = log;
})(window.HL = window.HL || {});
