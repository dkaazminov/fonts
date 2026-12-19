/* Меню приложений (кнопка с сеткой на системной панели). */
(function (HL) {
  'use strict';
  var U = HL.util;
  var APPS = [
    { id: 'climate', name: 'Климат', icon: 'fan', cls: 'ico-climate', go: 'climate' },
    { id: 'dvr', name: 'Регистратор', icon: 'cam', cls: 'ico-dvr', go: 'dvr' },
    { id: 'monitor', name: 'Датчики', icon: 'gauge', cls: 'ico-mon', go: 'monitor' },
    { id: 'diag', name: 'Диагностика', icon: 'wrench', cls: 'ico-diag', go: 'diagnostics' },
    { id: 'music', name: 'Музыка', icon: 'music', cls: 'ico-music', launch: 'music' },
    { id: 'nav', name: 'Навигация', icon: 'nav', cls: 'ico-nav', launch: 'navigation' },
    { id: 'settings', name: 'Настройки', icon: 'settings', cls: 'ico-set', go: 'settings' },
    { id: 'demo', name: 'DEMO-панель', icon: 'sliders', cls: 'ico-demo', demo: true }
  ];
  var L = {
    init: function (el) {
      var self = this;
      this.el = el;
      el.innerHTML = '<div class="apps">' + APPS.map(function (a) {
        return '<button class="app" data-app="' + a.id + '"><span class="app-ico ' + a.cls + '">' + U.icon(a.icon) + '</span>' + a.name + '</button>';
      }).join('') + '</div>';
      U.on(el, '[data-app]', function (e, b) {
        var a = APPS.filter(function (x) { return x.id === b.getAttribute('data-app'); })[0];
        self.close();
        if (a.go) HL.app.go(a.go);
        if (a.launch) HL.platform.launch(a.launch);
        if (a.demo) HL.modules.demoPanel.open();
      });
      el.addEventListener('click', function (e) { if (e.target === el) self.close(); });
    },
    open: function () { this.isOpen = true; this.el.classList.add('open'); this.el.setAttribute('aria-hidden', 'false'); },
    close: function () {
      if (!this.isOpen) return false;
      this.isOpen = false; this.el.classList.remove('open'); this.el.setAttribute('aria-hidden', 'true');
      return true;
    },
    toggle: function () { if (this.isOpen) this.close(); else this.open(); }
  };
  HL.modules = HL.modules || {};
  HL.modules.launcher = L;
  HL.APPS = APPS;
})(window.HL = window.HL || {});
