/* Точка входа: создание адаптеров, сервисов, модулей и навигация. */
(function (HL) {
  'use strict';
  var U = HL.util;
  HL.VERSION = '0.9.3';
  var SCREENS = ['dashboard', 'climate', 'dvr', 'monitor', 'diagnostics', 'settings'];
  var TITLES = { dashboard: '', climate: 'КЛИМАТ', dvr: 'ВИДЕОРЕГИСТРАТОР', monitor: 'ДАТЧИКИ', diagnostics: 'ДИАГНОСТИКА', settings: 'НАСТРОЙКИ' };

  var app = {
    current: null,

    boot: function () {
      // ---- адаптеры (в этой версии активны только DEMO-реализации) ----
      var live = HL.LIVE;   // APK на магнитоле: никаких DEMO-данных
      document.body.classList.toggle('live', live);
      if (HL.apps.available()) HL.apps.load();
      if (window.AndroidBridge && window.AndroidBridge.getUpdateStatus) {
        try { this.update = JSON.parse(window.AndroidBridge.getUpdateStatus()); } catch (e) {}
      }
      var demoObd = new HL.DemoOBDAdapter(), elm = new HL.ELM327Adapter(null);
      this.obdAdapters = live ? [elm, new HL.ToyotaTDIAdapter()] : [demoObd, elm, new HL.ToyotaTDIAdapter()];
      this.can = new HL.UnverifiedCANAdapter();
      // APK: климат с CAN-декодера (только чтение); браузер: виртуальный климат DEMO
      this.climate = live ? new HL.CanClimateAdapter() : new HL.DemoClimateAdapter();
      this.cameras = new HL.CameraHub();
      this.cameras.register(new HL.DemoCameraAdapter());
      this.cameras.register(new HL.UvcCameraAdapter());
      this.cameras.register(new HL.AhdCameraAdapter());

      this.gps = HL.gps = new HL.Gps();
      this.vehicle = new HL.VehicleService();
      this.vehicle.setObdAdapter(live ? elm : demoObd);

      // ---- циклы симуляции (только DEMO) ----
      var sim = HL.demoSim, climate = this.climate, last = Date.now();
      if (!live) {
        setInterval(function () { var now = Date.now(); sim.update(Math.min(0.5, (now - last) / 1000)); last = now; }, 100);
        setInterval(function () { climate.tick(1); }, 1000);
      }

      // ---- модули (порядок важен: dvr до dashboard) ----
      var M = HL.modules;
      M.sysbar.init(U.$('#sysbar'));
      M.launcher.init(U.$('#launcher'));
      M.dvr.init(U.$('#scr-dvr'));
      M.climate.init(U.$('#scr-climate'));
      M.monitor.init(U.$('#scr-monitor'));
      M.diagnostics.init(U.$('#scr-diagnostics'));
      M.settings.init(U.$('#scr-settings'));
      M.dashboard.init(U.$('#scr-dashboard'));
      M.demoPanel.init(U.$('#demoPanel'));
      if (live) { M.climateIsland.init(U.$('#app')); M.statusbar.init(U.$('#topbar')); HL.outside.init(); }

      this.bindNav();
      this.bindIndicators();
      this.applyTheme();
      HL.store.on('change', function (e) { if (['accent', 'brightness', 'reduceMotion', 'nightBrightness', 'autoNight'].indexOf(e.key) >= 0) app.applyTheme(); });

      this.vehicle.start();
      HL.diagLog.add('info', 'Система', 'Harrier Launcher ' + HL.VERSION + (live ? ' запущен' : ' запущен в DEMO MODE'));
      if (!live) this.vehicle.connect().catch(function () {});
      // реальная скорость GPS — общий источник для всех экранов
      if (live) this.gps.on('update', function (g) { app.vehicle._set('speed', g.status === 'fix' ? g.speed : null, 'GPS'); });
      sim.on('obd', function (plugged) {
        var o = app.vehicle.obd;
        if (plugged && o.status !== 'connected' && o.status !== 'connecting') app.vehicle.connect().catch(function () {});
      });

      this.gps.start();
      if (live) {
        var cl = this.climate;
        cl.refresh();
        setInterval(function () { if (!document.hidden) cl.refresh(); }, 3000);
        document.addEventListener('visibilitychange', function () { if (!document.hidden) cl.refresh(); });
        cl.on('state', function (s) { HL.modules.climateIsland.show(s); });
      }

      this.tickClock(); setInterval(this.tickClock, 1000);
      this.go(this.screenFromHash() || 'dashboard', true);
      var root = U.$('#app');
      var reveal = function () { root.classList.remove('booting'); };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(reveal); else reveal();
      setTimeout(reveal, 800);
    },

    screenFromHash: function () {
      var h = (location.hash || '').replace(/^#\/?/, '');
      return SCREENS.indexOf(h) >= 0 ? h : null;
    },

    go: function (name, initial) {
      if (SCREENS.indexOf(name) < 0 || name === this.current) return;
      var prev = this.current;
      if (prev && HL.modules[prev].hide) HL.modules[prev].hide();
      this.current = name;
      U.$$('.screen').forEach(function (s) { s.classList.toggle('active', s.getAttribute('data-screen') === name); });
      U.setText(U.$('#tbTitle'), TITLES[name]);
      if (HL.modules[name].show) HL.modules[name].show();
      if (!initial && location.hash !== '#/' + name) history.replaceState(null, '', '#/' + name);
      HL.bus.emit('screen', name);
      if (name === 'dashboard') this._tryReload();
    },

    bindNav: function () {
      var self = this;
      document.addEventListener('click', function (e) {
        var g = e.target.closest('[data-go]');
        if (g) { HL.modules.launcher.close(); self.go(g.getAttribute('data-go')); return; }
        var l = e.target.closest('[data-launch]');
        if (l && !(HL.modules.dashboard.editing && l.closest('.side'))) HL.platform.launch(l.getAttribute('data-launch'));
      });
      U.$('#demoBadge').addEventListener('click', function () { HL.modules.demoPanel.toggle(); });
      window.addEventListener('hashchange', function () { var s = self.screenFromHash(); if (s) self.go(s); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' || e.key === 'Backspace' && e.target === document.body) self.onBack(); });
    },

    /** Кнопка «Назад» (Esc в браузере, системная кнопка в APK). Возвращает true, если обработано. */
    onBack: function () {
      if (HL.ui.closeModal()) return true;
      if (HL.modules.dvr.closeFull()) return true;
      if (HL.modules.demoPanel.close()) return true;
      if (HL.modules.launcher.close()) return true;
      if (HL.modules.dashboard.editing) { HL.modules.dashboard.setEditing(false); return true; }
      if (this.current !== 'dashboard') { this.go('dashboard'); return true; }
      return true; // лаунчер не закрывается кнопкой «Назад»
    },

    bindIndicators: function () {
      var obdEl = U.$('#indObd'), camEl = U.$('#indCam');
      function setInd(el, cls, title) {
        ['ok', 'demo', 'err', 'busy'].forEach(function (c) { el.classList.toggle(c, c === cls); });
        el.title = title;
      }
      function obd() {
        var o = app.vehicle.obd, s = o.status, demo = o.getInfo().demo;
        setInd(obdEl, s === 'connected' ? (demo ? 'demo' : 'ok') : s === 'connecting' ? 'busy' : s === 'error' ? 'err' : '',
          'OBD: ' + HL.VehicleService.statusText(s) + (demo ? ' (DEMO)' : ''));
      }
      function cam() {
        var s = app.cameras.summary();
        setInd(camEl, s === 'live' ? 'ok' : s === 'demo' ? 'demo' : (s === 'no-signal' || s === 'disconnected') ? 'err' : '', 'Камера: ' + s);
      }
      this.vehicle.on('status', obd);
      HL.demoSim.on('camera', cam);
      HL.store.on('change:dvrSource', cam);
      obd(); cam();
    },

    tickClock: function () {
      var d = new Date();
      U.setText(U.$('[data-bind="clock.time"]'), U.fmtTime(d));
      U.setText(U.$('[data-bind="clock.date"]'), U.fmtDate(d));
      var out = app.vehicle && app.vehicle.get('outside');
      U.setText(U.$('[data-bind="v.outside"]'), out === null || out === undefined ? '--' : String(Math.round(out)));
      U.toggleClass(U.$('.tb-out'), 'none', out === null || out === undefined);
    },

    applyTheme: function () {
      var s = HL.store;
      document.body.setAttribute('data-accent', s.get('accent'));
      document.body.classList.toggle('reduce-motion', !!s.get('reduceMotion'));
      var night = U.$('#night');
      if (!night) { night = document.createElement('div'); night.id = 'night'; U.$('#app').appendChild(night); }
      night.style.opacity = ((100 - this.brightness()) / 100 * 0.85).toFixed(2);
      document.body.classList.toggle('is-night', !!this.night);
    },
    /** Яркость интерфейса сейчас: при включённых фарах (ночной режим магнитолы) — ночная. */
    brightness: function () {
      var s = HL.store;
      return this.night && s.get('autoNight') ? Math.min(s.get('brightness'), s.get('nightBrightness')) : s.get('brightness');
    },
    night: false,
    /** MainActivity: прошивка включила/выключила ночной режим (по сигналу фар с CAN-декодера). */
    onNight: function (on) {
      on = !!on;
      if (on === app.night) return;
      app.night = on;
      app.applyTheme();
      if (HL.modules.statusbar && HL.modules.statusbar.el) HL.modules.statusbar.renderNight(on);
      HL.bus.emit('night', on);
    },
    /** MainActivity: громкость изменили кнопками руля или ручкой. */
    onVolume: function (v) { if (HL.modules.statusbar && HL.modules.statusbar.el) HL.modules.statusbar.onVolumeExternal(v); },

    /** Унифицированная обработка результата климат-команды (ошибки — в тост). */
    /* ---- обновления по воздуху (APK): MainActivity сообщает о каждом шаге ---- */
    update: null,
    onUpdateStatus: function (st) {
      var prev = app.update; app.update = st;
      HL.bus.emit('update-status', st);
      if (st.status === 'updated' && (!prev || prev.status !== 'updated')) {
        HL.ui.toast('Лаунчер обновлён — перезапуск интерфейса', 'ok');
        app._reloadPending = true;
        app._tryReload();
      }
      if (st.apkAvailable && (!prev || prev.apkAvailable !== st.apkAvailable)) {
        HL.ui.toast('Есть новая версия приложения: Настройки → Обновления', 'info');
      }
      if (st.status === 'error' && prev && prev.status === 'checking' && app._manualCheck) HL.ui.toast('Обновление: ' + st.error, 'error');
      if (st.status === 'uptodate' && app._manualCheck) HL.ui.toast('Установлена последняя версия', 'ok');
      if (st.status !== 'checking' && st.status !== 'downloading') app._manualCheck = false;
    },
    /** Перезагружаем интерфейс только на главном экране, когда ничего не открыто. */
    _tryReload: function () {
      if (!app._reloadPending) return;
      var busy = app.current !== 'dashboard' || HL.modules.launcher.isOpen || HL.modules.dashboard.editing || document.querySelector('#modal.open');
      if (busy) return;
      app._reloadPending = false;
      setTimeout(function () { location.reload(); }, 1500);
    },
    /** Android-служба ClimateReader: новые значения со штатной панели климата. */
    /** ApkInstaller: ход загрузки и установки приложения по ссылке. */
    onInstall: function (st) { HL.installer.onStatus(st); },
    onClimate: function (d) { if (app.climate && app.climate.feed) app.climate.feed(d); },
    checkUpdates: function () {
      if (!window.AndroidBridge || !window.AndroidBridge.checkUpdates) return;
      app._manualCheck = true; window.AndroidBridge.checkUpdates();
    },

    /** Все команды климата от пользователя проходят здесь; звук — по фактическому изменению. */
    climateCmd: function (p) {
      if (!p || !p.then) return;
      var pre = app._climatePre || app.climate.getState();
      p.then(function (s) {
        app._climatePre = s;
        if (!s || !pre) return;
        var keys = ['power', 'auto', 'ac', 'recirc', 'rearDefog'], name = null;
        if ((s.mode === 'def') !== (pre.mode === 'def')) name = s.mode === 'def' ? 'on' : 'off';
        for (var i = 0; i < keys.length && !name; i++) if (!!s[keys[i]] !== !!pre[keys[i]]) name = s[keys[i]] ? 'on' : 'off';
        if (!name && s.mode !== pre.mode) name = 'tap';
        if (!name && (s.temp !== pre.temp || s.fan !== pre.fan)) name = 'tick';
        if (!name) name = 'error'; // упёрлись в предел (LO/HI, 1/7)
        HL.sound.play(name);
      }, function (e) { HL.sound.play('error'); HL.ui.toast(e.message, 'error'); });
    }
  };

  // снимок климата до нажатия — чтобы понять, что именно изменила команда
  document.addEventListener('pointerdown', function () { if (app.climate) app._climatePre = app.climate.getState(); }, true);

  HL.app = app;
  // Хук для Android-оболочки: MainActivity вызывает HL.app.onBack()
  window.addEventListener('DOMContentLoaded', function () {
    try { app.boot(); } catch (e) { console.error(e); document.body.insertAdjacentHTML('beforeend', '<pre style="color:#f66;position:fixed;bottom:0;left:0;z-index:99">' + e.stack + '</pre>'); }
  });
})(window.HL = window.HL || {});
