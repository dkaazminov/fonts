/* Диагностический центр: подключение, параметры, ошибки (DTC), проверка датчиков, журнал. */
(function (HL) {
  'use strict';
  var U = HL.util;
  var TABS = [
    { id: 'conn', name: 'Подключение', icon: 'obd' },
    { id: 'params', name: 'Параметры', icon: 'list', obd: true },
    { id: 'dtc', name: 'Ошибки', icon: 'warn', obd: true },
    { id: 'sensors', name: 'Датчики', icon: 'check', obd: true },
    { id: 'log', name: 'Журнал', icon: 'clock' },
    { id: 'unit', name: 'Магнитола', icon: 'list' }
  ];

  // В рабочем режиме вкладки чтения OBD скрыты, пока OBD-адаптер не подключён
  if (HL.LIVE) TABS = TABS.filter(function (t) { return !t.obd; });

  var diag = {
    tab: 'conn',
    init: function (el) {
      var self = this;
      this.el = el;
      this.adapters = HL.app.obdAdapters;
      el.innerHTML = '<div class="diag"><div class="card diag-nav">' +
        TABS.map(function (t) { return '<button data-tab="' + t.id + '">' + U.icon(t.icon) + t.name + '</button>'; }).join('') +
        '<div class="dn-status" data-status></div></div><div class="card diag-body" data-body></div></div>';
      U.on(el, '[data-tab]', function (e, b) { self.open(b.getAttribute('data-tab')); });
      U.on(el, '[data-do]', function (e, b) { self.action(b.getAttribute('data-do'), b); });
      HL.app.vehicle.on('status', function () { self.renderStatus(); if (self.tab === 'conn') self.render(); });
      HL.app.vehicle.on('supported', function () { if (self.tab === 'conn') self.render(); });
      HL.diagLog.on('entry', function (e) { if (self.tab === 'log') self.appendLog(e); });
      HL.diagLog.on('clear', function () { if (self.tab === 'log') self.render(); });
      this.open(HL.LIVE ? 'unit' : 'conn');
    },
    show: function () { this.renderStatus(); },
    open: function (tab) {
      this.tab = tab;
      U.$$('[data-tab]', this.el).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === tab); });
      this.render();
    },
    obd: function () { return HL.app.vehicle.obd; },
    renderStatus: function () {
      var o = this.obd(), info = o.getInfo();
      U.$('[data-status]', this.el).innerHTML = '<b>' + U.esc(info.name) + '</b><br>' + HL.VehicleService.statusText(o.status) +
        (info.demo ? ' · <span class="demo-tag">DEMO</span>' : '');
    },
    render: function () {
      var b = U.$('[data-body]', this.el);
      b.innerHTML = this['tab_' + this.tab]();
      if (this.tab === 'log') { var l = U.$('.log', b); l.scrollTop = l.scrollHeight; }
    },

    tab_conn: function () {
      var o = this.obd(), info = o.getInfo(), conn = o.status === 'connected';
      var can = HL.app.can.getCompatibility();
      var cards = this.adapters.map(function (a) {
        var i = a.getInfo(), active = a === o;
        var st = active && a.status === 'connected' && i.demo ? 'demo' : a.status;
        var btn = '';
        if (active) btn = conn ? '<button class="btn sm" data-do="disconnect">Отключить</button>' : '<button class="btn sm primary" data-do="connect">Подключить</button>';
        else btn = '<button class="btn sm" disabled>' + (a.status === 'unavailable' ? 'Заблокировано' : 'Выбрать') + '</button>';
        return '<div class="adp' + (active ? ' active' : '') + '"><div class="adp-h">' + U.icon('obd') + U.esc(i.name) + HL.ui.statusPill(st) + '</div>' +
          '<p>' + U.esc(i.transport ? 'Транспорт: ' + i.transport + ' · ' : '') + U.esc(i.protocol || '') + '</p>' +
          (i.note ? '<p>' + U.esc(i.note) + '</p>' : '') + btn + '</div>';
      }).join('');
      cards += '<div class="adp"><div class="adp-h">' + U.icon('link') + 'CAN-шина<span class="pill off"><i></i>Не подтверждено</span></div>' +
        '<p>' + U.esc(can.note) + '</p><button class="btn sm" disabled>Отключено</button></div>';
      return '<h3>Подключение</h3><div class="adapters">' + cards + '</div>' +
        '<dl class="kv"><dt>Активный адаптер</dt><dd>' + U.esc(info.name) + '</dd>' +
        '<dt>Протокол</dt><dd>' + U.esc(info.protocol || '—') + '</dd>' +
        '<dt>ЭБУ</dt><dd>' + U.esc(info.ecu || '—') + '</dd>' +
        '<dt>Поддерживаемых PID</dt><dd>' + (conn ? HL.app.vehicle.supported.length : '—') + '</dd>' +
        '<dt>Режим</dt><dd>Только чтение · управляющие команды заблокированы</dd></dl>' +
        '<div class="note"><b>Совместимость Harrier 1999.</b> Японские Harrier (MCU1x/SXU1x) этого года могут не поддерживать стандартный OBD2: ' +
        'у них собственная диагностика Toyota (DLC1 под капотом, коды миганием при замыкании TE1–E1). Lexus RX300 (США) — OBD2 по ISO 9141-2. ' +
        'Перед подключением реального адаптера нужно проверить разъём и протокол конкретного автомобиля.</div>';
    },
    tab_params: function () {
      var rows = this._params || [];
      return '<h3>Чтение параметров</h3><div class="toolbar"><button class="btn primary" data-do="readParams">' + U.icon('list') + 'Считать параметры</button>' +
        '<span class="grow muted" style="font-size:.75rem">' + (this._paramsAt ? 'Считано в ' + U.fmtTimeSec(this._paramsAt) + (this.obd().getInfo().demo ? ' · DEMO' : '') : 'Однократный опрос всех поддерживаемых PID') + '</span></div>' +
        (rows.length ? rows.map(function (r) {
          return '<div class="prow' + (r.ok ? '' : ' na') + '"><span class="pu">' + r.pid + '</span><span class="pn">' + U.esc(r.name) + '</span>' +
            '<span class="pv">' + (r.ok ? U.fmtNum(r.value, r.digits) : 'нет ответа') + '</span><span class="pu">' + (r.ok ? r.unit : '') + '</span></div>';
        }).join('') : '<div class="empty">' + U.icon('obd') + 'Нажмите «Считать параметры»</div>');
    },
    tab_dtc: function () {
      var d = this._dtc, demo = this.obd().getInfo().demo;
      var list = '';
      if (!d) list = '<div class="empty">' + U.icon('warn') + 'Нажмите «Считать ошибки»</div>';
      else if (!d.stored.length && !d.pending.length) list = '<div class="empty">' + U.icon('check') + 'Ошибок не найдено' + (demo ? ' (DEMO)' : '') + '</div>';
      else {
        list = d.stored.map(function (c) { return dtcRow(c, true); }).join('') + d.pending.map(function (c) { return dtcRow(c, false); }).join('');
      }
      return '<h3>Коды неисправностей</h3><div class="toolbar">' +
        '<button class="btn primary" data-do="readDtc">' + U.icon('wrench') + 'Считать ошибки</button>' +
        '<button class="btn danger" data-do="clearDtc"' + (demo && d && (d.stored.length || d.pending.length) ? '' : ' disabled') + '>Сбросить' + (demo ? ' (DEMO)' : '') + '</button>' +
        '<span class="grow"></span>' + (d ? '<span class="pill ' + (d.mil ? 'err' : 'ok') + '"><i></i>Check Engine: ' + (d.mil ? 'горит' : 'не горит') + '</span>' : '') + '</div>' +
        list +
        '<div class="note"><b>Сброс ошибок</b> (режим OBD 04) — команда, меняющая состояние ЭБУ. В этой версии она выполняется только для виртуального автомобиля DEMO; ' +
        'для реального адаптера заблокирована предохранителем до проверки совместимости.' + (demo ? ' Ошибки для проверки можно добавить в DEMO-панели.' : '') + '</div>';
    },
    tab_sensors: function () {
      var res = this._sensors;
      var items = this.sensorList().map(function (s) {
        var st = res ? res[s.id] : null;
        var cls = st === 'busy' ? 'busy' : st === true ? 'ok' : st === false ? 'no' : '';
        var ico = st === true ? U.icon('check') : st === false ? U.icon('close') : '';
        return '<div class="s ' + cls + '"><span class="si">' + ico + '</span><span class="grow">' + U.esc(s.name) + '<small>' + U.esc(s.src) + '</small></span></div>';
      }).join('');
      return '<h3>Проверка датчиков</h3><div class="toolbar"><button class="btn primary" data-do="checkSensors"' + (this._checking ? ' disabled' : '') + '>' + U.icon('check') + 'Проверить доступность</button>' +
        '<span class="grow muted" style="font-size:.75rem">' + (this._sensorSummary || 'Опрос каждого источника данных на ответ') + '</span></div><div class="sens">' + items + '</div>';
    },
    tab_log: function () {
      return '<div class="toolbar"><h3 style="margin:0" class="grow">Журнал диагностики</h3>' +
        '<button class="btn sm" data-do="exportLog">Экспорт</button><button class="btn sm" data-do="clearLog">Очистить</button></div>' +
        '<div class="log">' + HL.diagLog.entries.map(logLine).join('') + '</div>';
    },
    appendLog: function (e) {
      var l = U.$('.log', this.el); if (!l) return;
      var atBottom = l.scrollTop + l.clientHeight >= l.scrollHeight - 20;
      l.insertAdjacentHTML('beforeend', logLine(e));
      if (atBottom) l.scrollTop = l.scrollHeight;
    },

    sensorList: function () {
      var list = Object.keys(HL.pids.table).map(function (pid) {
        var d = HL.pids.table[pid]; return { id: 'pid' + pid, pid: pid, name: d.name, src: 'OBD PID ' + pid };
      });
      list.push({ id: 'volt', name: 'Напряжение на разъёме OBD', src: 'ELM327 AT RV' });
      list.push({ id: 'out', name: 'Наружная температура', src: 'Внешний датчик' });
      list.push({ id: 'cam', name: 'Камера видеорегистратора', src: 'CameraAdapter' });
      list.push({ id: 'can', name: 'CAN-шина', src: 'CANAdapter' });
      return list;
    },

    action: function (a) {
      var self = this, svc = HL.app.vehicle, o = this.obd(), name = o.name;
      if (a === 'connect') { svc.connect().catch(function (e) { HL.ui.toast(e.message, 'error'); }); }
      if (a === 'disconnect') { svc.disconnect(); }
      if (a === 'readParams') {
        HL.diagLog.add('info', name, 'Чтение параметров (режим 01)');
        o.getSupportedPids().then(function (sup) {
          var pids = Object.keys(HL.pids.table);
          return o.readPids(pids).then(function (vals) {
            self._params = pids.map(function (pid) {
              var d = HL.pids.table[pid];
              return { pid: pid, name: d.name, unit: d.unit, digits: d.digits, ok: sup.indexOf(pid) >= 0 && vals[d.key] !== undefined, value: vals[d.key] };
            }).sort(function (x, y) { return y.ok - x.ok; });
            self._paramsAt = new Date();
            HL.diagLog.add('info', name, 'Получено значений: ' + Object.keys(vals).length + ' из ' + pids.length);
            self.render();
          });
        }).catch(function (e) { HL.ui.toast(e.message, 'error'); HL.diagLog.add('error', name, e.message); });
      }
      if (a === 'readDtc') {
        HL.diagLog.add('info', name, 'Чтение кодов неисправностей (режимы 03, 07)');
        o.readDTCs().then(function (d) {
          self._dtc = d;
          HL.diagLog.add(d.stored.length ? 'warn' : 'info', name, 'Сохранённые: ' + (d.stored.join(', ') || 'нет') + '; ожидающие: ' + (d.pending.join(', ') || 'нет'));
          self.render();
        }).catch(function (e) { HL.ui.toast(e.message, 'error'); HL.diagLog.add('error', name, e.message); });
      }
      if (a === 'clearDtc') {
        if (!o.getInfo().demo) { HL.ui.toast(HL.safety.checkObdCommand('04').reason, 'error'); return; }
        HL.ui.confirm({ title: 'Сбросить ошибки?', text: 'DEMO: будут сброшены ошибки виртуального автомобиля. В реальный автомобиль ничего не отправляется.', ok: 'Сбросить', danger: true })
          .then(function (ok) {
            if (!ok) return;
            o.clearDTCs().then(function () { return o.readDTCs(); }).then(function (d) { self._dtc = d; self.render(); HL.ui.toast('DEMO: ошибки сброшены', 'ok'); });
          });
      }
      if (a === 'checkSensors') this.checkSensors();
      if (a === 'exportLog') this.exportLog();
      if (a === 'saveUnit') this.saveUnitReport();
      if (a === 'shareUnit') this.shareUnitReport();
      if (a === 'clearLog') HL.diagLog.clear();
    },

    checkSensors: function () {
      var self = this, o = this.obd(), list = this.sensorList(), res = {};
      this._sensors = res; this._checking = true; this._sensorSummary = 'Проверка…';
      list.forEach(function (s) { res[s.id] = 'busy'; });
      this.render();
      HL.diagLog.add('info', 'Датчики', 'Проверка доступности ' + list.length + ' источников');
      var supP = o.isConnected() ? o.getSupportedPids().catch(function () { return []; }) : Promise.resolve([]);
      supP.then(function (sup) {
        var i = 0;
        (function next() {
          if (i >= list.length) {
            self._checking = false;
            var okN = list.filter(function (s) { return res[s.id] === true; }).length;
            self._sensorSummary = 'Доступно ' + okN + ' из ' + list.length + (o.getInfo().demo ? ' · DEMO' : '');
            HL.diagLog.add('info', 'Датчики', self._sensorSummary);
            if (self.tab === 'sensors') self.render();
            return;
          }
          var s = list[i++];
          var p;
          if (s.pid) p = Promise.resolve(sup.indexOf(s.pid) >= 0);
          else if (s.id === 'volt') p = o.isConnected() ? o.readVoltage().then(function (v) { return v !== null; }).catch(function () { return false; }) : Promise.resolve(false);
          else if (s.id === 'out') p = Promise.resolve(HL.app.vehicle.get('outside') !== null);
          else if (s.id === 'cam') p = Promise.resolve(['demo', 'live'].indexOf(HL.app.cameras.summary()) >= 0);
          else p = Promise.resolve(false);
          p.then(function (ok) {
            res[s.id] = ok;
            if (!ok) HL.diagLog.add('warn', 'Датчики', s.name + ': нет ответа');
            if (self.tab === 'sensors') self.render();
            setTimeout(next, 90);
          });
        })();
      });
    },

    /* ---- «Магнитола»: только чтение сведений о прошивке и CAN-приложениях ---- */
    unitInfo: function () {
      var b = window.AndroidBridge;
      if (!b || !b.getHeadUnitInfo) return null;
      try { return JSON.parse(b.getHeadUnitInfo()); } catch (e) { return { error: String(e) }; }
    },
    tab_unit: function () {
      var g = HL.app.gps, gpsRow = '<div class="srow"><span class="sl">GPS-приёмник<small>' + U.esc(HL.Gps.statusText(g.status)) +
        (g.satsVisible !== null ? ' · видно спутников: ' + g.satsVisible : '') + (g.accuracy !== null ? ' · точность ' + Math.round(g.accuracy) + ' м' : '') + '</small></span></div>';
      var info = this.unitInfo();
      if (!info) return '<h3 class="dh">Магнитола</h3>' + gpsRow +
        '<p class="muted">Сведения о магнитоле и CAN-приложениях доступны в APK. Откройте этот раздел на магнитоле и нажмите «Сохранить отчёт».</p>';
      if (info.error) return '<h3 class="dh">Магнитола</h3><p class="muted">Ошибка чтения: ' + U.esc(info.error) + '</p>';
      var rows = [['Модель', info.manufacturer + ' ' + info.model], ['Android', info.release + ' (API ' + info.sdk + ')'],
        ['Прошивка', info.display], ['Платформа', info.hardware + ' · ' + info.board], ['WebView', info.webview || '—']]
        .map(function (r) { return '<div class="srow"><span class="sl">' + r[0] + '</span><span class="mono">' + U.esc(r[1] || '—') + '</span></div>'; }).join('');
      var can = (info.canPackages || []).map(function (p) { return '<li><b>' + U.esc(p.label) + '</b> <span class="mono">' + U.esc(p.pkg) + '</span></li>'; }).join('');
      var props = (info.canProps || []).slice(0, 40).map(function (l) { return '<li class="mono">' + U.esc(l) + '</li>'; }).join('');
      var share = window.AndroidBridge.shareText ? '<button class="btn sm primary" data-do="shareUnit">Отправить в Telegram…</button>' : '';
      return '<h3 class="dh">Магнитола <span style="float:right;display:flex;gap:.5rem">' + share +
        '<button class="btn sm' + (share ? '' : ' primary') + '" data-do="saveUnit">Сохранить в файл</button></span></h3>' +
        '<p class="muted">Только чтение. Отчёт нужен, чтобы понять, как прошивка отдаёт данные CAN-декодера (климат, температура снаружи, двери).</p>' +
        rows + gpsRow +
        '<h4>Приложения, связанные с CAN и автомобилем</h4>' + (can ? '<ul class="plist">' + can + '</ul>' : '<p class="muted">Не найдено</p>') +
        (props ? '<h4>Системные свойства</h4><ul class="plist">' + props + '</ul>' : '');
    },
    unitReportText: function (info) {
      return 'Harrier Launcher ' + HL.VERSION + ' — отчёт о магнитоле\n' + new Date().toString() + '\n\n' + JSON.stringify(info, null, 2);
    },
    /** «Поделиться» Android: Telegram, WhatsApp, почта — что установлено на магнитоле. */
    shareUnitReport: function () {
      var info = this.unitInfo();
      if (!info) { HL.ui.toast('Отчёт доступен в APK на магнитоле', 'info'); return; }
      var ok = window.AndroidBridge.shareText('Отчёт о магнитоле — Harrier Launcher', this.unitReportText(info));
      if (!ok) HL.ui.toast('Нет приложений, чтобы отправить отчёт. Сохраните его в файл.', 'error');
    },
    saveUnitReport: function () {
      var info = this.unitInfo();
      if (!info) { HL.ui.toast('Отчёт доступен в APK на магнитоле', 'info'); return; }
      var text = this.unitReportText(info);
      var ok = window.AndroidBridge.saveText('harrier-headunit-' + Date.now() + '.txt', text);
      HL.ui.toast(ok ? 'Отчёт сохранён в «Загрузки»' : 'Не удалось сохранить отчёт', ok ? 'ok' : 'error');
    },

    exportLog: function () {
      var text = HL.diagLog.toText() || '(журнал пуст)';
      if (window.AndroidBridge && window.AndroidBridge.saveText) {
        var ok = window.AndroidBridge.saveText('harrier-diag-' + Date.now() + '.txt', text);
        HL.ui.toast(ok ? 'Журнал сохранён в «Загрузки»' : 'Не удалось сохранить журнал', ok ? 'ok' : 'error');
        return;
      }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      a.download = 'harrier-diag.txt';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      HL.ui.toast('Журнал выгружен в файл', 'ok');
    }
  };

  function dtcRow(code, stored) {
    return '<div class="dtc' + (stored ? ' stored' : '') + '"><span class="code">' + code + '</span><span class="desc">' + U.esc(HL.dtcDb.describe(code)) +
      '<small>' + HL.dtcDb.system(code) + ' · ' + (stored ? 'сохранённая' : 'ожидающая (pending)') + '</small></span></div>';
  }
  function logLine(e) {
    return '<div class="l-' + e.level + '"><span class="lt">' + U.fmtTimeSec(e.t) + '</span> ' + (e.demo ? '[DEMO] ' : '') + U.esc(e.src) + ': ' + U.esc(e.msg) + '</div>';
  }

  HL.modules = HL.modules || {};
  HL.modules.diagnostics = diag;
})(window.HL = window.HL || {});
