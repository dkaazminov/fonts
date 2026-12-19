/* Экран мониторинга: основные показатели, параметры двигателя, история. */
(function (HL) {
  'use strict';
  var U = HL.util;
  var MAIN = [
    { key: 'speed', icon: 'gauge' }, { key: 'rpm', icon: 'engine' }, { key: 'coolant', icon: 'coolant' },
    { key: 'outside', icon: 'thermo' }, { key: 'voltage', icon: 'battery' }
  ];
  var MAIN_KEYS = MAIN.map(function (m) { return m.key; });

  var mon = {
    sel: 'speed',
    seconds: 60,
    init: function (el) {
      var self = this, META = HL.VehicleService.META;
      this.el = el;
      el.innerHTML =
        '<div class="mon">' +
          '<div class="mon-tiles">' + MAIN.map(function (m) {
            return '<div class="card mtile" data-k="' + m.key + '"><div class="w-head">' + U.icon(m.icon) + '<span>' + (META[m.key].short || META[m.key].name) + '</span>' +
              '<span class="demo-tag" data-demo>DEMO</span></div><span class="num"><span data-v>--</span><span class="unit">' + META[m.key].unit + '</span></span>' +
              '<canvas data-spark></canvas></div>';
          }).join('') + '</div>' +
          '<div class="mon-bottom">' +
            '<div class="card mon-chart"><div class="chart-head"><span class="grow" data-ct>История</span>' +
              '<div class="seg" data-seg><button data-s="60" class="on">1 мин</button><button data-s="300">5 мин</button><button data-s="600">10 мин</button></div></div>' +
              '<canvas data-chart></canvas></div>' +
            '<div class="card mon-params"><div class="chart-head" style="display:flex;align-items:center;gap:.5rem;margin-bottom:.2rem">' +
              '<span class="panel-h" style="margin:0;flex:1">Параметры двигателя</span><span data-conn></span></div>' +
              '<div class="ptable" data-params></div></div>' +
          '</div>' +
        '</div>';
      U.on(el, '[data-k]', function (e, t) { self.select(t.getAttribute('data-k')); });
      U.on(el, '[data-s]', function (e, b) {
        self.seconds = +b.getAttribute('data-s');
        U.$$('[data-s]', el).forEach(function (x) { x.classList.toggle('on', x === b); });
        self.drawChart();
      });
      HL.app.vehicle.on('update', function () { if (self.active) self.renderValues(); });
      HL.app.vehicle.on('history', function () { if (self.active) { self.drawChart(); self.drawSparks(); } });
      HL.app.vehicle.on('supported', function () { self.buildParams(); });
      this.buildParams();
      this.select(this.sel);
    },
    show: function () { this.active = true; this.renderValues(); var self = this; requestAnimationFrame(function () { self.drawChart(); self.drawSparks(); }); },
    hide: function () { this.active = false; },
    select: function (key) {
      if (MAIN_KEYS.indexOf(key) < 0) return;
      this.sel = key;
      if (!this.el) return;
      U.$$('.mtile', this.el).forEach(function (t) { t.classList.toggle('sel', t.getAttribute('data-k') === key); });
      var m = HL.VehicleService.META[key];
      U.setText(U.$('[data-ct]', this.el), 'История: ' + m.name + ', ' + m.unit);
      this.drawChart();
    },
    buildParams: function () {
      var sup = HL.app.vehicle.supported;
      var rows = Object.keys(HL.pids.table).filter(function (pid) {
        return MAIN_KEYS.indexOf(HL.pids.table[pid].key) < 0;
      }).sort(function (a, b) { return (sup.indexOf(b) >= 0) - (sup.indexOf(a) >= 0); });
      U.$('[data-params]', this.el).innerHTML = rows.map(function (pid) {
        var d = HL.pids.table[pid], ok = sup.indexOf(pid) >= 0;
        return '<div class="prow' + (ok ? '' : ' na') + '" data-p="' + d.key + '"><span class="pn">' + d.name + '</span>' +
          '<span class="pv" data-pv>' + (ok ? '--' : 'не поддерж.') + '</span><span class="pu">' + (ok ? d.unit : 'PID ' + pid) + '</span></div>';
      }).join('');
    },
    renderValues: function () {
      var svc = HL.app.vehicle, el = this.el;
      MAIN.forEach(function (m) {
        var tile = U.$('[data-k=' + m.key + ']', el), e = svc.entry(m.key), v = e ? e.value : null;
        var meta = HL.VehicleService.META[m.key];
        U.setText(U.$('[data-v]', tile), v === null ? '--' : U.fmtNum(m.key === 'rpm' ? Math.round(v / 10) * 10 : v, meta.digits));
        U.$('[data-demo]', tile).style.display = e && e.demo ? '' : 'none';
        var lvl = svc.level(m.key, v);
        tile.classList.toggle('warn', lvl === 'warn'); tile.classList.toggle('danger', lvl === 'danger');
      });
      U.$$('[data-p]', el).forEach(function (row) {
        if (row.classList.contains('na')) return;
        var key = row.getAttribute('data-p'), v = svc.get(key), def = HL.pids.byKey(key).def;
        U.setText(U.$('[data-pv]', row), v === null ? '--' : U.fmtNum(v, def.digits));
      });
      var obd = svc.obd, st = obd.status === 'connected' && obd.getInfo().demo ? 'demo' : obd.status;
      var c = U.$('[data-conn]', el), html = HL.ui.statusPill(st);
      if (c.__h !== html) { c.innerHTML = html; c.__h = html; }
    },
    drawChart: function () {
      if (!this.el || !this.active) return;
      var m = HL.VehicleService.META[this.sel];
      HL.chart.drawHistory(U.$('[data-chart]', this.el), HL.app.vehicle.history(this.sel, this.seconds),
        { seconds: this.seconds, min: m.min, max: m.max, digits: m.digits, minSpan: this.sel === 'voltage' ? 0.5 : 2, warn: m.warn });
    },
    drawSparks: function () {
      var el = this.el;
      MAIN.forEach(function (m) {
        HL.gauges.sparkline(U.$('[data-k=' + m.key + '] [data-spark]', el), HL.app.vehicle.history(m.key, 60),
          { minSpan: m.key === 'voltage' ? 0.3 : 2 });
      });
    }
  };
  HL.modules = HL.modules || {};
  HL.modules.monitor = mon;
})(window.HL = window.HL || {});
