/* DEMO-панель: ручное управление виртуальным автомобилем для проверки интерфейса. */
(function (HL) {
  'use strict';
  var U = HL.util;
  var SLIDERS = [
    { key: 'speed', name: 'Скорость', unit: 'км/ч', min: 0, max: 200, step: 1 },
    { key: 'rpm', name: 'Обороты', unit: 'об/мин', min: 0, max: 7000, step: 50 },
    { key: 'coolant', name: 'Температура ОЖ', unit: '°C', min: -20, max: 125, step: 1 },
    { key: 'outside', name: 'Температура снаружи', unit: '°C', min: -40, max: 45, step: 1 },
    { key: 'voltage', name: 'Напряжение', unit: 'В', min: 10.5, max: 15.5, step: 0.1 }
  ];
  var SWITCHES = [
    ['engineOn', 'Двигатель работает'], ['autoDrive', 'Автоматическая поездка'], ['linkRpm', 'Обороты от скорости (АКПП)'],
    ['obdPlugged', 'OBD-адаптер на связи'], ['cameraConnected', 'Камера подключена']
  ];
  var DTC_SAMPLES = [['P0171', false], ['P0300', false], ['P0420', false], ['P0135', true], ['P0505', true]];

  var dp = {
    init: function (el) {
      var self = this;
      this.el = el;
      var sim = HL.demoSim;
      el.innerHTML =
        '<div class="dp-head"><span class="demo-badge" style="pointer-events:none">DEMO</span><h3 class="grow">Симуляция</h3>' +
          '<button class="btn icon" data-dp="close" aria-label="Закрыть">' + U.icon('close') + '</button></div>' +
        '<div class="dp-body">' +
          '<div class="dp-sec"><div class="panel-h">Сценарии</div><div class="presets">' +
            Object.keys(sim.PRESETS).map(function (k) { return '<button class="btn" data-preset="' + k + '">' + sim.PRESETS[k].name + '</button>'; }).join('') +
          '</div></div>' +
          '<div class="dp-sec"><div class="panel-h">Показатели (цель → факт)</div>' +
            SLIDERS.map(function (s) {
              return '<div class="dp-sl"><div class="dl"><span>' + s.name + '</span><span><b data-cur="' + s.key + '">--</b> ' + s.unit + '</span></div>' +
                '<input type="range" data-sl="' + s.key + '" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '"></div>';
            }).join('') + '</div>' +
          '<div class="dp-sec"><div class="panel-h">Состояние</div>' +
            SWITCHES.map(function (s) { return '<div class="dp-row"><span>' + s[1] + '</span>' + HL.ui.switchHtml(s[0], sim.state[s[0]]) + '</div>'; }).join('') + '</div>' +
          '<div class="dp-sec"><div class="panel-h">Ошибки двигателя (виртуальные)</div><div class="dtc-inject">' +
            DTC_SAMPLES.map(function (d) { return '<button class="btn sm" data-dtc="' + d[0] + '" data-pending="' + (d[1] ? 1 : 0) + '">+ ' + d[0] + (d[1] ? ' (pending)' : '') + '</button>'; }).join('') +
            '<button class="btn sm danger" data-dp="clearDtc">Очистить</button></div></div>' +
          '<div class="dp-sec"><div class="panel-h">Проверка интерфейса</div><div class="dtc-inject">' +
            '<button class="btn sm" data-dp="tour">Обход всех разделов</button>' +
            '<button class="btn sm" data-dp="preview">Адаптивность</button></div></div>' +
        '</div>';

      U.$$('[data-sl]', el).forEach(function (inp) {
        inp.addEventListener('input', function () {
          HL.ui.paintRange(inp);
          var k = inp.getAttribute('data-sl');
          if (k === 'rpm') sim.set('linkRpm', false);
          sim.set(k, +inp.value);
        });
      });
      U.on(el, '[data-sw]', function (e, b) { sim.set(b.getAttribute('data-sw'), !sim.state[b.getAttribute('data-sw')]); });
      U.on(el, '[data-preset]', function (e, b) { sim.applyPreset(b.getAttribute('data-preset')); HL.ui.toast('DEMO: ' + sim.PRESETS[b.getAttribute('data-preset')].name); });
      U.on(el, '[data-dtc]', function (e, b) { sim.injectDtc(b.getAttribute('data-dtc'), b.getAttribute('data-pending') === '1'); HL.ui.toast('DEMO: добавлена ошибка ' + b.getAttribute('data-dtc')); });
      U.on(el, '[data-dp]', function (e, b) {
        var a = b.getAttribute('data-dp');
        if (a === 'close') self.close();
        if (a === 'clearDtc') { sim.clearDtcs(); HL.ui.toast('DEMO: ошибки очищены'); }
        if (a === 'tour') { self.close(); self.tour(); }
        if (a === 'preview') window.open('preview.html', '_blank');
      });
      sim.on('change', function () { self.sync(); });
      sim.on('tick', function () { if (self.isOpen) self.syncCurrent(); });
      document.getElementById('dimmer').addEventListener('click', function () { self.close(); });
      this.sync();
    },
    sync: function () {
      var sim = HL.demoSim, el = this.el;
      U.$$('[data-sl]', el).forEach(function (inp) { inp.value = sim.state.targets[inp.getAttribute('data-sl')]; HL.ui.paintRange(inp); });
      U.$$('[data-sw]', el).forEach(function (b) { var on = !!sim.state[b.getAttribute('data-sw')]; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    },
    syncCurrent: function () {
      var v = HL.demoSim.values();
      U.$$('[data-cur]', this.el).forEach(function (b) {
        var k = b.getAttribute('data-cur');
        U.setText(b, U.fmtNum(k === 'rpm' ? Math.round(v[k] / 10) * 10 : v[k], k === 'voltage' ? 1 : 0));
      });
    },
    open: function () {
      this.isOpen = true; this.sync(); this.syncCurrent();
      this.el.classList.add('open'); this.el.setAttribute('aria-hidden', 'false');
      document.getElementById('dimmer').classList.add('show');
    },
    close: function () {
      if (!this.isOpen) return false;
      this.isOpen = false;
      this.el.classList.remove('open'); this.el.setAttribute('aria-hidden', 'true');
      document.getElementById('dimmer').classList.remove('show');
      return true;
    },
    toggle: function () { if (this.isOpen) this.close(); else this.open(); },
    /** Автоматический обход разделов — быстрая визуальная проверка, что всё открывается. */
    tour: function () {
      var order = ['dashboard', 'climate', 'dvr', 'monitor', 'diagnostics', 'settings', 'dashboard'], i = 0;
      HL.ui.toast('DEMO: обход разделов');
      (function step() {
        if (i >= order.length) { HL.ui.toast('Обход завершён', 'ok'); return; }
        HL.app.go(order[i++]); setTimeout(step, 1600);
      })();
    }
  };
  HL.modules = HL.modules || {};
  HL.modules.demoPanel = dp;
})(window.HL = window.HL || {});
