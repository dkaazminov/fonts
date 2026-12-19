/* Главный экран.
 * Слева — Harrier 1999, скорость, обороты, температура снаружи и предупреждения
 * (перегрев, слабый АКБ, нет связи) — только когда они нужны.
 * Справа — настраиваемая колонка виджетов: регистратор, музыка, навигация и др. */
(function (HL) {
  'use strict';
  var U = HL.util;

  var WIDGETS = {
    dvr:     { name: 'Регистратор', cls: 'wide tall' },
    music:   { name: 'Музыка' },
    nav:     { name: 'Навигация' },
    climate: { name: 'Климат', cls: 'wide' },
    clock:   { name: 'Часы' },
    coolant: { name: 'Температура двигателя' },
    voltage: { name: 'Напряжение АКБ' },
    conn:    { name: 'Подключения' },
    favs:    { name: 'Избранные приложения', cls: 'wide tall' }
  };
  // Виджеты без реального источника данных в рабочем режиме (APK) не предлагаются
  var LIVE_HIDDEN = ['dvr', 'climate', 'coolant', 'voltage', 'conn'];
  // APK: главный экран-«шоурум» — машина на сцене, снизу избранное и карточки
  var LIVE_CARDS = ['favs', 'music', 'nav', 'phone', 'climcard'];

  function valueTile(key, icon, title, sub) {
    var meta = HL.VehicleService.META[key];
    var el = U.html('<div class="w" data-w="' + key + '">' +
      '<div class="w-head">' + U.icon(icon) + '<span>' + title + '</span><span class="demo-tag" data-demo>DEMO</span></div>' +
      '<div class="w-val"><span class="num" data-v>--</span><span class="unit">' + meta.unit + '</span></div>' +
      '<div class="w-sub" data-sub></div></div>');
    return {
      el: el,
      update: function (svc) {
        var e = svc.entry(key), v = e ? e.value : null;
        U.setText(U.$('[data-v]', el), v === null ? '--' : U.fmtNum(v, meta.digits));
        var lvl = svc.level(key, v);
        el.classList.toggle('warn', lvl === 'warn'); el.classList.toggle('danger', lvl === 'danger');
        U.setText(U.$('[data-sub]', el), sub(v));
        U.$('[data-demo]', el).style.display = e && e.demo ? '' : 'none';
      }
    };
  }
  function appTile(id, icon, cls, title, sub, launch) {
    var el = U.html('<div class="w w-app" data-w="' + id + '" data-launch="' + launch + '">' +
      '<span class="app-ico ' + cls + '">' + U.icon(icon) + '</span>' +
      '<span class="app-name">' + title + '<small data-sub>' + sub + '</small></span></div>');
    var key = HL.apps.KINDS[launch].key;
    function render() {
      if (!HL.apps.available()) return;
      var a = HL.apps.find(HL.store.get(key));
      U.setText(U.$('[data-sub]', el), a ? a.label : 'Выбрать приложение');
      var ico = U.$('.app-ico', el), html = a ? HL.apps.iconHtml(a) : '<span class="app-ico ' + cls + '">' + U.icon(icon) + '</span>';
      if (ico.__h !== html) { var n = U.html(html); n.__h = html; ico.parentNode.replaceChild(n, ico); }
    }
    el.addEventListener('error', function (e) { if (e.target.tagName === 'IMG') e.target.parentNode.classList.add('broken'); }, true);
    var off = HL.store.on('change:' + key, render); render();
    return { el: el, update: function () {}, destroy: off };
  }

  var factories = {
    dvr: function () {
      var el = U.html('<div class="w w-dvr" data-w="dvr"><div class="cam-view" data-cam></div>' +
        '<div class="cam-overlay"><span class="pill" data-name>Камера</span><span class="grow"></span><span data-st></span></div>' +
        '<button class="cam-expand" aria-label="Во весь экран">' + U.icon('expand') + '</button></div>');
      var h = HL.modules.dvr.attachLive(U.$('[data-cam]', el), function (src, status) {
        U.setText(U.$('[data-name]', el), src ? src.name : 'Камера');
        U.$('[data-st]', el).innerHTML = HL.ui.statusPill(status);
      });
      el.addEventListener('click', function () { if (!dash.editing) HL.modules.dvr.openFull(); });
      return { el: el, update: function () {}, destroy: function () { h.detach(); } };
    },
    music: function () { return appTile('music', 'music', 'ico-music', 'Музыка', 'Открыть плеер', 'music'); },
    nav: function () { return appTile('nav', 'nav', 'ico-nav', HL.LIVE ? 'Куда едем?' : 'Навигация', 'Открыть карты', 'navigation'); },
    climate: function () {
      var c = HL.app.climate;
      var el = U.html('<div class="w w-climate" data-w="climate">' +
        '<div class="w-head">' + U.icon('fan') + '<span>Климат</span><span class="demo-tag">DEMO</span></div>' +
        '<div class="cl-row"><button class="rbtn" data-t="-1" aria-label="Холоднее">' + U.icon('minus') + '</button>' +
        '<span class="cl-temp" data-temp>--</span>' +
        '<button class="rbtn" data-t="1" aria-label="Теплее">' + U.icon('plus') + '</button></div>' +
        '<div class="cl-chips"><button class="chip" data-a="auto">AUTO</button><button class="chip" data-a="ac">A/C</button><button class="chip" data-a="power">ВКЛ</button></div></div>');
      U.$$('[data-t]', el).forEach(function (b) { U.holdRepeat(b, function () { HL.app.climateCmd(c.stepTemp(+b.getAttribute('data-t'))); }); });
      U.on(el, '[data-a]', function (e, b) { HL.app.climateCmd(c.toggle(b.getAttribute('data-a'))); });
      function render(s) {
        var t = HL.ClimateAdapter.formatTemp(s.temp);
        U.setText(U.$('[data-temp]', el), t + (t === 'LO' || t === 'HI' ? '' : '°'));
        el.classList.toggle('off', !s.power);
        U.toggleClass(U.$('[data-a=auto]', el), 'on', s.power && s.auto);
        U.toggleClass(U.$('[data-a=ac]', el), 'on', s.power && s.ac);
        U.toggleClass(U.$('[data-a=power]', el), 'on', s.power);
      }
      var off = c.on('state', render); render(c.getState());
      return { el: el, update: function () {}, destroy: off };
    },
    clock: function () {
      var el = U.html('<div class="w w-clock" data-w="clock"><div class="w-head">' + U.icon('clock') + '<span>Время</span></div>' +
        '<span class="num big" data-time>--:--</span><div class="w-sub" data-date></div></div>');
      return { el: el, update: function () {
        var d = new Date(); U.setText(U.$('[data-time]', el), U.fmtTime(d)); U.setText(U.$('[data-date]', el), U.fmtDate(d));
      } };
    },
    coolant: function () {
      return valueTile('coolant', 'coolant', 'Двигатель', function (v) {
        return v === null ? 'Нет данных OBD' : v >= 112 ? 'Перегрев' : v >= 105 ? 'Повышена' : v < 60 ? 'Прогрев' : 'Норма';
      });
    },
    voltage: function () {
      return valueTile('voltage', 'battery', 'Аккумулятор', function (v) {
        return v === null ? 'Нет данных' : v < 12 ? 'Низкое' : v > 14.9 ? 'Перезаряд' : v > 13.2 ? 'Зарядка' : 'Двигатель заглушен';
      });
    },
    favs: function () {
      var el = U.html('<div class="w w-favs" data-w="favs"><div class="favs" data-favs></div></div>');
      function render() {
        var box = U.$('[data-favs]', el);
        if (!HL.apps.available()) {
          box.innerHTML = '<p class="favs-note">Избранные приложения магнитолы — в APK</p>'; return;
        }
        var list = HL.apps.favs();
        box.innerHTML = list.map(function (a) {
          return '<button class="app" data-fav="' + U.esc(a.id) + '">' + HL.apps.iconHtml(a) + '<span class="app-l">' + U.esc(a.label) + '</span></button>';
        }).join('') + (list.length < 6 ? '<button class="app" data-allapps><span class="app-ico ico-more">' + U.icon('apps') + '</span><span class="app-l">Все приложения</span></button>' : '');
      }
      el.addEventListener('click', function (e) {
        if (dash.editing) return;
        var f = e.target.closest('[data-fav]');
        if (f) HL.apps.launch(HL.apps.find(f.getAttribute('data-fav')));
        else if (e.target.closest('[data-allapps]')) HL.modules.launcher.open();
      });
      el.addEventListener('error', function (e) { if (e.target.tagName === 'IMG') e.target.parentNode.classList.add('broken'); }, true);
      var offs = [HL.store.on('change:favApps', render), HL.apps.on('change', render)];
      render();
      return { el: el, update: function () {}, destroy: function () { offs.forEach(function (o) { o(); }); } };
    },
    phone: function () { return appTile('phone', 'phone', 'ico-phone', 'Телефон', 'Bluetooth', 'phone'); },
    /** APK: карточка климата с CAN-декодера (только показ). */
    climcard: function () {
      var c = HL.app.climate;
      var el = U.html('<div class="w w-app w-clim" data-w="climcard" data-go="climate">' +
        '<span class="app-ico ico-clim">' + U.icon('fan') + '</span>' +
        '<span class="app-name">Климат<small data-sub>Нет данных</small></span>' +
        '<span class="clim-t num" data-t>--</span></div>');
      function render(st) {
        var t = HL.ClimateAdapter.formatTemp(st.temp);
        U.setText(U.$('[data-t]', el), t === '--' ? '' : t + (t === 'LO' || t === 'HI' ? '' : '°'));
        var parts = [];
        if (st.auto === true) parts.push('AUTO');
        if (st.ac === true) parts.push('A/C');
        if (st.fan !== null && st.fan !== undefined) parts.push('вент. ' + st.fan);
        if (st.power === false) parts = ['Выключен'];
        U.setText(U.$('[data-sub]', el), !st.ok ? 'Нет данных с CAN' : (parts.length ? parts.join(' · ') : 'Ручками на панели'));
      }
      var off = c.on('state', render); render(c.getState());
      return { el: el, update: function () {}, destroy: off };
    },
    conn: function () {
      var el = U.html('<div class="w w-conn" data-w="conn"><div class="w-head">' + U.icon('link') + '<span>Подключения</span></div>' +
        '<div class="conn-list"><div class="conn-row">OBD<span data-c="obd"></span></div><div class="conn-row">Камера<span data-c="cam"></span></div></div></div>');
      return { el: el, update: function () {
        var o = HL.app.vehicle.obd;
        U.$('[data-c=obd]', el).innerHTML = HL.ui.statusPill(o.status === 'connected' && o.getInfo().demo ? 'demo' : o.status);
        U.$('[data-c=cam]', el).innerHTML = HL.ui.statusPill(HL.app.cameras.summary());
      } };
    }
  };

  var dash = {
    editing: false,
    init: function (el) {
      var self = this;
      this.el = el;
      this.instances = [];
      var eng = HL.demoSim.engine();
      el.innerHTML = HL.LIVE ?
        // APK: сцена с подсветкой, машина с отражением на полу, скорость слева сверху
        '<div class="home show">' +
          '<div class="stage"><div class="st-scene"></div><div class="st-scene st-lights"></div><div class="st-glow"></div><div class="st-ring"></div><div class="st-floor"></div>' +
            '<div class="hero-car" role="img" aria-label="Toyota Harrier 1999"></div>' +
            '<div class="st-refl hero-car-refl"></div><div class="st-fade"></div></div>' +
          '<div class="hero-speed"><span class="v" data-h="speed">0</span><span class="u">км/ч</span>' +
            '<i class="sh-line"></i>' +
            '<div class="rpm gps" data-h="rpmbox"><div class="rpm-bar"><b data-h="rpmbar"></b><s data-h="red"></s></div>' +
            '<div class="rpm-lbl"><span data-h="rpm">--</span><span data-h="src"></span></div></div></div>' +
          '<div class="sh-model"><b>HARRIER</b><span data-h="sub"></span>' +
            '<div class="hero-out"><span data-h="out">--</span>°<small>снаружи</small></div></div>' +
          '<div class="hero-alerts" data-h="alerts"></div>' +
          '<div class="sh-out hidden" data-h="outside"><b data-h="outv">--</b><span>улица<small data-h="outsrc"></small></span></div>' +
          '<button class="hidden" data-h="edit"></button>' +
          '<div class="side sh-cards" id="dashSide"></div>' +
        '</div>' :
        '<div class="home">' +
          '<div class="hero">' +
            '<div class="hero-mark">HARRIER</div>' +
            '<div class="hero-floor"></div>' +
            '<div class="hero-car" role="img" aria-label="Toyota Harrier 1999"></div>' +
            '<div class="hero-speed"><span class="v" data-h="speed">0</span><span class="u">км/ч</span>' +
              '<div class="rpm" data-h="rpmbox"><div class="rpm-bar"><b data-h="rpmbar"></b><s data-h="red"></s></div>' +
              '<div class="rpm-lbl"><span data-h="rpm">--</span><span data-h="src"></span></div></div></div>' +
            '<div class="hero-info"><div class="hero-model">HARRIER</div><div class="hero-sub" data-h="sub"></div>' +
              '<div class="hero-out"><span data-h="out">--</span>°<small>снаружи</small></div></div>' +
            '<div class="hero-alerts" data-h="alerts"></div>' +
            '<div class="hero-tools"><button class="pill" data-h="edit">' + U.icon('grid') + 'Виджеты</button></div>' +
          '</div>' +
          '<div class="side" id="dashSide"></div>' +
        '</div>';
      this.side = U.$('#dashSide', el);
      this.updateCar();
      this.updateEngine();
      U.$('[data-h=edit]', el).addEventListener('click', function () { self.setEditing(!self.editing); });
      U.$('[data-h=alerts]', el).addEventListener('click', function (e) {
        var a = e.target.closest('[data-alert]'); if (!a) return;
        var k = a.getAttribute('data-alert');
        if (k === 'obd') HL.app.go('diagnostics'); else { HL.modules.monitor.select(k); HL.app.go('monitor'); }
      });
      this.build();
      this.bindEdit();
      HL.app.vehicle.on('update', function () { if (self.active) self.update(); });
      HL.app.gps.on('update', function () { if (self.active) self.update(); });
      HL.store.on('change:layout', function () { self.build(); });
      HL.store.on('change:carImage', function () { self.updateCar(); });
      // фары включены (ночной режим магнитолы по сигналу с CAN) — сцена с горящими фарами
      if (HL.LIVE) {
        HL.bus.on('night', function (on) { self.setLights(on); }); this.setLights(HL.app.night);
        HL.bus.on('outside', function (o) { self.setOutside(o); }); this.setOutside(HL.outside.get());
      }
      HL.store.on('change:engine', function () { self.updateEngine(); });
      HL.store.on('reset', function () { self.build(); self.updateCar(); self.updateEngine(); });
    },
    show: function () { this.active = true; this.update(); },
    hide: function () { this.active = false; if (this.editing) this.setEditing(false); },

    updateCar: function () {
      var custom = HL.store.get('carImage');
      var car = U.$('.hero-car', this.el);
      car.style.backgroundImage = 'url("' + (custom || HL.CAR_IMAGE) + '")';
      // APK: штатная картинка — готовая студийная сцена целиком; своё фото — на нарисованной сцене
      var stage = U.$('.stage', this.el);
      if (stage) stage.classList.toggle('scene', !custom);
      var refl = U.$('.hero-car-refl', this.el);
      if (refl) { refl.style.backgroundImage = car.style.backgroundImage; refl.classList.toggle('hidden', !!custom); }
      // своё фото (с фоном) мягко растворяем по краям; штатное изображение уже без фона
      car.classList.toggle('photo', !!custom || !HL.CAR_IMAGE_TRANSPARENT);
    },
    /** Температура улицы: со штатной панели (CAN) или погода по месту (интернет). */
    setOutside: function (o) {
      var box = U.$('[data-h=outside]', this.el); if (!box) return;
      box.classList.toggle('hidden', !o);
      if (!o) return;
      U.setText(U.$('[data-h=outv]', box), HL.outside.fmt(o.value));
      U.setText(U.$('[data-h=outsrc]', box), o.source === 'can' ? '' : 'погода');
    },
    setLights: function (on) { var st = U.$('.stage', this.el); if (st) st.classList.toggle('lights-on', !!on); },
    /** APK: км/ч появляется, когда машина едет, и плавно прячется через 2,5 с после остановки. */
    setMoving: function (speed) {
      var self = this, home = U.$('.home.show', this.el);
      if (!home) return;
      var moving = speed !== null && speed >= 3;
      if (moving) { clearTimeout(this._stopT); this._stopT = null; home.classList.add('moving'); }
      else if (home.classList.contains('moving') && !this._stopT) {
        this._stopT = setTimeout(function () { self._stopT = null; home.classList.remove('moving'); }, 2500);
      }
    },
    updateEngine: function () {
      var eng = HL.demoSim.engine();
      U.setText(U.$('[data-h=sub]', this.el), 'TOYOTA · 1999 · ' + eng.name);
      U.$('[data-h=red]', this.el).style.width = ((eng.max - eng.red) / eng.max * 100) + '%';
    },

    build: function () {
      var self = this;
      this.instances.forEach(function (w) { if (w.destroy) w.destroy(); });
      this.instances = [];
      this.side.innerHTML = '';
      var layout = HL.LIVE ? LIVE_CARDS.map(function (id) { return { id: id, visible: true }; }) : HL.store.get('layout');
      layout.forEach(function (cfg) {
        if (!cfg.visible || !factories[cfg.id] || (HL.LIVE && LIVE_HIDDEN.indexOf(cfg.id) >= 0)) return;
        if (!WIDGETS[cfg.id]) WIDGETS[cfg.id] = { name: cfg.id };
        var inst = factories[cfg.id]();
        inst.id = cfg.id;
        (WIDGETS[cfg.id].cls || '').split(' ').forEach(function (c) { if (c) inst.el.classList.add(c); });
        inst.el.appendChild(U.html('<div class="w-edit"><button data-e="left" aria-label="Раньше">' + U.icon('left') + '</button>' +
          '<button data-e="hide" aria-label="Скрыть">' + U.icon('eyeoff') + '</button>' +
          '<button data-e="right" aria-label="Позже">' + U.icon('right') + '</button></div>'));
        if (!HL.LIVE) self.bindLongPress(inst.el);
        self.side.appendChild(inst.el);
        self.instances.push(inst);
      });
      this.side.classList.toggle('editing', this.editing);
      if (this.editing) this.renderEditBar();
      this.update();
    },

    update: function () {
      var svc = HL.app.vehicle, el = this.el, eng = HL.demoSim.engine();
      var sp = svc.entry('speed'), rp = svc.entry('rpm');
      var speed = sp ? sp.value : null, rpm = rp ? rp.value : null;
      var g = HL.app.gps, useGps = g.active(), src = sp && sp.value !== null ? (sp.demo ? 'DEMO' : 'OBD') : '';
      if (useGps) {
        // реальная скорость с GPS магнитолы; виртуальные обороты на реальной машине не показываем
        speed = g.speed;
        src = g.status === 'fix' ? 'GPS' + (g.sats ? ' · ' + g.sats + ' спутн.' : '') :
          ({ searching: 'GPS · поиск спутников', denied: 'GPS · нет разрешения', disabled: 'GPS · выключен в Android' })[g.status] || 'GPS';
      }
      U.$('[data-h=rpmbox]', el).classList.toggle('gps', useGps);
      U.$('[data-h=src]', el).classList.toggle('live', useGps && g.status === 'fix');
      U.setText(U.$('[data-h=speed]', el), speed === null ? '--' : String(Math.round(speed)));
      if (HL.LIVE) this.setMoving(speed);
      U.setText(U.$('[data-h=rpm]', el), rpm === null ? '-- об/мин' : U.fmtNum(Math.round(rpm / 10) * 10) + ' об/мин');
      U.$('[data-h=rpmbar]', el).style.width = (rpm === null ? 0 : U.clamp(rpm / eng.max, 0, 1) * 100).toFixed(1) + '%';
      U.$('[data-h=rpmbox]', el).classList.toggle('red', rpm !== null && rpm >= eng.red);
      U.setText(U.$('[data-h=src]', el), src);
      var out = svc.get('outside');
      U.setText(U.$('[data-h=out]', el), out === null ? '--' : String(Math.round(out)));
      U.$('.hero-out', el).classList.toggle('none', out === null);
      this.renderAlerts(svc);
      this.instances.forEach(function (w) { w.update(svc); });
    },

    /** Предупреждения вместо постоянных плиток: показываются, только когда что-то не так. */
    renderAlerts: function (svc) {
      var a = [], c = svc.get('coolant'), v = svc.get('voltage'), o = svc.obd;
      if (c !== null && c >= 112) a.push(['danger', 'coolant', 'Перегрев двигателя · ' + Math.round(c) + '°']);
      else if (c !== null && c >= 105) a.push(['warn', 'coolant', 'Температура двигателя ' + Math.round(c) + '°']);
      if (v !== null && v < 12.0) a.push(['warn', 'voltage', 'Низкое напряжение АКБ · ' + U.fmtNum(v, 1) + ' В']);
      if (v !== null && v > 14.9) a.push(['warn', 'voltage', 'Перезаряд АКБ · ' + U.fmtNum(v, 1) + ' В']);
      if (o.status === 'error') a.push(['warn', 'obd', 'Нет связи с OBD']);
      var html = a.map(function (x) {
        return '<span class="alert' + (x[0] === 'warn' ? ' warn' : '') + '" data-alert="' + x[1] + '">' + U.icon('warn') + x[2] + '</span>';
      }).join('');
      var box = U.$('[data-h=alerts]', this.el);
      if (box.__h !== html) { box.innerHTML = html; box.__h = html; }
    },

    /* ---------- настройка расположения ---------- */
    bindLongPress: function (el) {
      var self = this, timer = null;
      el.addEventListener('pointerdown', function () {
        if (self.editing) return;
        timer = setTimeout(function () { self.setEditing(true); HL.sound.play('on'); }, 700);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { el.addEventListener(ev, function () { clearTimeout(timer); }); });
    },
    setEditing: function (on) {
      this.editing = on; this.selected = null;
      this.side.classList.toggle('editing', on);
      U.$('.home', this.el).classList.toggle('editing', on);
      var bar = U.$('.edit-bar', this.el);
      if (bar) bar.parentNode.removeChild(bar);
      U.$$('.w.sel', this.side).forEach(function (w) { w.classList.remove('sel'); });
      if (on) this.renderEditBar();
    },
    renderEditBar: function () {
      var old = U.$('.edit-bar', this.el); if (old) old.parentNode.removeChild(old);
      var hidden = HL.store.get('layout').filter(function (w) { return !w.visible && !(HL.LIVE && LIVE_HIDDEN.indexOf(w.id) >= 0); });
      this.el.appendChild(U.html('<div class="edit-bar"><span class="hint">Нажмите на два виджета, чтобы поменять их местами</span><div class="edit-tray">' +
        hidden.map(function (w) { return '<button class="btn sm" data-add="' + w.id + '">' + U.icon('plus') + WIDGETS[w.id].name + '</button>'; }).join('') +
        '</div><button class="btn sm" data-e="reset">Сбросить</button><button class="btn sm primary" data-e="done">Готово</button></div>'));
    },
    bindEdit: function () {
      var self = this;
      this.el.addEventListener('click', function (e) {
        if (!self.editing) return;
        var add = e.target.closest('[data-add]');
        if (add) { self.mutate(function (l) { l.forEach(function (w) { if (w.id === add.getAttribute('data-add')) w.visible = true; }); }); return; }
        var act = e.target.closest('[data-e]'), wEl = e.target.closest('.side .w');
        if (act) {
          var a = act.getAttribute('data-e');
          if (a === 'done') { self.setEditing(false); return; }
          if (a === 'reset') { HL.store.set('layout', HL.store.defaults('layout')); return; }
          var id = wEl && wEl.getAttribute('data-w');
          if (!id) return;
          e.stopPropagation();
          if (a === 'hide') self.mutate(function (l) { l.forEach(function (w) { if (w.id === id) w.visible = false; }); });
          if (a === 'left' || a === 'right') self.move(id, a === 'left' ? -1 : 1);
          return;
        }
        if (wEl) {
          e.stopPropagation(); e.preventDefault();
          var wid = wEl.getAttribute('data-w');
          if (!self.selected) { self.selected = wid; wEl.classList.add('sel'); }
          else if (self.selected === wid) { self.selected = null; wEl.classList.remove('sel'); }
          else { self.swap(self.selected, wid); self.selected = null; }
        }
      }, true);
    },
    mutate: function (fn) {
      var l = HL.store.get('layout').map(function (w) { return { id: w.id, visible: w.visible }; });
      fn(l); HL.store.set('layout', l);
    },
    move: function (id, dir) {
      this.mutate(function (l) {
        var vis = l.filter(function (w) { return w.visible; });
        var i = vis.map(function (w) { return w.id; }).indexOf(id), j = i + dir;
        if (i < 0 || j < 0 || j >= vis.length) return;
        var a = l.indexOf(vis[i]), b = l.indexOf(vis[j]), t = l[a]; l[a] = l[b]; l[b] = t;
      });
    },
    swap: function (idA, idB) {
      this.mutate(function (l) {
        var ids = l.map(function (w) { return w.id; }), a = ids.indexOf(idA), b = ids.indexOf(idB), t = l[a];
        l[a] = l[b]; l[b] = t;
      });
    }
  };

  // Штатное изображение автомобиля (PNG с прозрачным фоном, если найдено; иначе прежнее фото)
  HL.CAR_IMAGE = 'assets/img/harrier-1999.webp';
  HL.CAR_IMAGE_TRANSPARENT = true;

  HL.modules = HL.modules || {};
  HL.modules.dashboard = dash;
  HL.dashboardWidgets = WIDGETS;
})(window.HL = window.HL || {});
