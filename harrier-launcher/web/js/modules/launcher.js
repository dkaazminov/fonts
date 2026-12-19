/* Меню приложений (кнопка с сеткой на системной панели).
 * Сверху — разделы лаунчера, ниже — все приложения магнитолы (в APK).
 * Удержание приложения — закрепить на главном экране / открепить.
 * Режим выбора (pick) — для назначения приложения музыки или навигации. */
(function (HL) {
  'use strict';
  var U = HL.util;
  var APPS = [
    { id: 'climate', name: 'Климат', icon: 'fan', cls: 'ico-climate', go: 'climate', demoOnly: true },
    { id: 'dvr', name: 'Регистратор', icon: 'cam', cls: 'ico-dvr', go: 'dvr', demoOnly: true },
    { id: 'monitor', name: 'Датчики', icon: 'gauge', cls: 'ico-mon', go: 'monitor', demoOnly: true },
    { id: 'diag', name: 'Диагностика', icon: 'wrench', cls: 'ico-diag', go: 'diagnostics' },
    { id: 'music', name: 'Музыка', icon: 'music', cls: 'ico-music', launch: 'music', demoOnly: true },
    { id: 'nav', name: 'Навигация', icon: 'nav', cls: 'ico-nav', launch: 'navigation', demoOnly: true },
    { id: 'settings', name: 'Настройки', icon: 'settings', cls: 'ico-set', go: 'settings' },
    { id: 'demo', name: 'DEMO-панель', icon: 'sliders', cls: 'ico-demo', demo: true, demoOnly: true }
  ];
  var KIND = { music: 'музыки', navigation: 'навигации', phone: 'телефона', radio: 'радио', video: 'видео', carplay: 'CarPlay' };

  var L = {
    pick: null,
    init: function (el) {
      var self = this;
      this.el = el;
      var own = APPS.filter(function (a) { return !(HL.LIVE && a.demoOnly); });
      el.innerHTML = '<div class="apps-wrap">' +
        '<div class="apps-title" data-title></div>' +
        '<div class="apps own">' + own.map(function (a) {
          return '<button class="app" data-app="' + a.id + '"><span class="app-ico ' + a.cls + '">' + U.icon(a.icon) + '</span><span class="app-l">' + a.name + '</span></button>';
        }).join('') + '</div>' +
        '<div class="apps-sep" data-sep>Все приложения</div>' +
        '<div class="apps all" data-all></div></div>';

      U.on(el, '[data-app]', function (e, b) {
        var a = APPS.filter(function (x) { return x.id === b.getAttribute('data-app'); })[0];
        self.close();
        if (a.go) HL.app.go(a.go);
        if (a.launch) HL.platform.launch(a.launch);
        if (a.demo) HL.modules.demoPanel.open();
      });
      U.on(el, '[data-pkg]', function (e, b) {
        if (b.__long) { b.__long = false; return; }
        var a = HL.apps.find(b.getAttribute('data-pkg'));
        if (!a) return;
        if (self.pick) {
          var kind = self.pick;
          HL.store.set(HL.apps.KINDS[kind].key, a.pkg);
          self.close();
          HL.ui.toast('Для ' + KIND[kind] + ': ' + a.label, 'ok');
          if (self._afterPick) self._afterPick(a);
          return;
        }
        self.close();
        HL.apps.launch(a);
      });
      // удержание — закрепить на главном экране
      var timer = null;
      el.addEventListener('pointerdown', function (e) {
        var b = e.target.closest('[data-pkg]'); if (!b || self.pick) return;
        timer = setTimeout(function () {
          var a = HL.apps.find(b.getAttribute('data-pkg')); if (!a) return;
          b.__long = true;
          var added = HL.apps.toggleFav(a);
          HL.sound.play(added ? 'on' : 'off');
          HL.ui.toast(added ? '«' + a.label + '» на главном экране' : '«' + a.label + '» убрано с главного экрана', 'ok');
          self.renderAll();
        }, 650);
      });
      ['pointerup', 'pointercancel', 'pointermove'].forEach(function (ev) {
        el.addEventListener(ev, function (e) { if (ev !== 'pointermove' || Math.abs(e.movementY) > 3) clearTimeout(timer); });
      });
      // иконка не загрузилась — показываем первую букву
      el.addEventListener('error', function (e) {
        if (e.target.tagName === 'IMG' && e.target.parentNode) e.target.parentNode.classList.add('broken');
      }, true);
      el.addEventListener('click', function (e) { if (e.target === el || e.target.classList.contains('apps-wrap')) self.close(); });
    },

    renderAll: function () {
      var box = U.$('[data-all]', this.el);
      if (!HL.apps.available()) {
        box.innerHTML = '<p class="apps-note">Здесь будут все приложения магнитолы — навигатор, музыка, YouTube и другие. Список доступен в APK.</p>';
        return;
      }
      var list = this.pick ? HL.apps.suggest(this.pick) : HL.apps.all();
      box.innerHTML = list.length ? list.map(function (a) {
        return '<button class="app' + (HL.apps.isFav(a) ? ' fav' : '') + '" data-pkg="' + U.esc(a.id) + '">' + HL.apps.iconHtml(a) +
          '<span class="app-l">' + U.esc(a.label) + '</span></button>';
      }).join('') : '<p class="apps-note">Приложения не найдены</p>';
    },

    open: function () {
      this.pick = null; this._afterPick = null;
      if (HL.apps.available()) HL.apps.load();
      this._show('');
    },
    /** Выбор приложения для музыки или навигации. after(app) — что сделать после выбора. */
    openPicker: function (kind, after) {
      this.pick = kind; this._afterPick = after || null;
      if (HL.apps.available()) HL.apps.load();
      this._show('Выберите приложение для ' + KIND[kind]);
    },
    _show: function (title) {
      var el = this.el;
      U.setText(U.$('[data-title]', el), title);
      el.classList.toggle('picking', !!this.pick);
      this.renderAll();
      U.$('.apps-wrap', el).scrollTop = 0;
      this.isOpen = true; el.classList.add('open'); el.setAttribute('aria-hidden', 'false');
    },
    close: function () {
      if (!this.isOpen) return false;
      this.isOpen = false; this.pick = null; this.el.classList.remove('open'); this.el.setAttribute('aria-hidden', 'true');
      return true;
    },
    toggle: function () { if (this.isOpen) this.close(); else this.open(); }
  };
  HL.modules = HL.modules || {};
  HL.modules.launcher = L;
  HL.APPS = APPS;
})(window.HL = window.HL || {});
