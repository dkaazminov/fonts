/* Нижняя системная панель (как в Jetour T2 / BYD): назад, домой, температура,
 * быстрые кнопки климата, регистратор и меню приложений. Видна на всех экранах. */
(function (HL) {
  'use strict';
  var U = HL.util, CA;

  var bar = {
    init: function (el) {
      CA = HL.ClimateAdapter;
      this.el = el;
      // В рабочем режиме (APK) кнопки виртуального климата и регистратора скрыты:
      // управлять климатом с экрана нельзя, а камеры к лаунчеру пока не подключены.
      var lh = HL.LIVE ? ' live-hide' : '';
      // APK: как в заводском интерфейсе Teyes — крупные кнопки приложений, климат по центру.
      // «Домой» и «Назад» — в верхней строке.
      var L = function (kind, label) { return '<button class="sb-btn sb-big" data-launch="' + kind + '" aria-label="' + label + '">' + U.icon(HL.apps.KINDS[kind].icon) + '</button>'; };
      if (HL.LIVE) {
        el.classList.add('sb-live');
        el.innerHTML = L('navigation', 'Навигация') + L('carplay', 'CarPlay') + L('phone', 'Телефон') + L('radio', 'Радио') +
          '<button class="sb-clim" data-sb="climate" aria-label="Климат">' + U.icon('fan') +
            '<span class="sb-temp"><span class="num" data-sbv="temp">--</span></span></button>' +
          L('music', 'Музыка') + L('video', 'Видео') +
          '<button class="sb-btn sb-big" data-sb="apps" aria-label="Приложения">' + U.icon('apps') + '</button>';
      } else
      el.innerHTML =
        '<button class="sb-btn" data-sb="back" aria-label="Назад">' + U.icon('back') + '</button>' +
        '<button class="sb-btn" data-sb="home" aria-label="Главная">' + U.icon('home') + '</button>' +
        '<span class="sb-sep"></span>' +
        (HL.LIVE ? '<button class="sb-btn" data-launch="navigation" aria-label="Навигация">' + U.icon('nav') + '</button>' +
          '<button class="sb-btn" data-launch="music" aria-label="Музыка">' + U.icon('music') + '</button>' : '') +
        // В APK температура климата приходит с CAN-декодера (только чтение): стрелок нет.
        '<div class="sb-temp"><button class="' + lh + '" data-t="-1" aria-label="Холоднее">' + U.icon('left') + '</button>' +
          '<span class="num" data-sbv="temp">--</span>' +
          '<button class="' + lh + '" data-t="1" aria-label="Теплее">' + U.icon('right') + '</button></div>' +
        '<button class="sb-btn" data-sb="climate" aria-label="Климат">' + U.icon('fan') + '</button>' +
        '<button class="sb-btn' + lh + '" data-a="ac" aria-label="A/C">' + U.icon('snow') + '</button>' +
        '<button class="sb-btn' + lh + '" data-a="auto" aria-label="AUTO">' + U.icon('auto') + '</button>' +
        '<button class="sb-btn' + lh + '" data-a="frontDefrost" aria-label="Обдув лобового стекла">' + U.icon('defrost') + '</button>' +
        '<button class="sb-btn' + lh + '" data-a="rearDefog" aria-label="Обогрев заднего стекла">' + U.icon('rear') + '</button>' +
        '<button class="sb-btn' + lh + '" data-a="recirc" aria-label="Рециркуляция">' + U.icon('recirc') + '</button>' +
        '<span class="sb-grow"></span>' +
        '<button class="sb-btn' + lh + '" data-sb="dvr" aria-label="Регистратор">' + U.icon('cam') + '</button>' +
        '<button class="sb-btn" data-sb="apps" aria-label="Приложения">' + U.icon('apps') + '</button>';

      var c = HL.app.climate;
      U.on(el, '[data-a]', function (e, b) { HL.app.climateCmd(c.toggle(b.getAttribute('data-a'))); });
      U.on(el, '[data-sb]', function (e, b) {
        var a = b.getAttribute('data-sb');
        if (a === 'back') HL.app.onBack();
        else if (a === 'apps') HL.modules.launcher.toggle();
        else { HL.modules.launcher.close(); HL.app.go(a === 'home' ? 'dashboard' : a); }
      });
      U.$$('[data-t]', el).forEach(function (b) {  // стрелки температуры — только DEMO
        U.holdRepeat(b, function () { HL.app.climateCmd(c.stepTemp(+b.getAttribute('data-t'))); });
      });
      if (!HL.LIVE) U.$('[data-sbv=temp]', el).addEventListener('click', function () { HL.app.go('climate'); });
      c.on('state', this.render.bind(this));
      HL.bus.on('screen', this.markScreen.bind(this));
      this.render(c.getState());
    },
    render: function (s) {
      var el = this.el, t = CA.formatTemp(s.temp);
      var v = U.$('[data-sbv=temp]', el);
      var html = t + (t === 'LO' || t === 'HI' || t === '--' ? '' : '<small>°C</small>');
      if (v.__h !== html) { v.innerHTML = html; v.__h = html; }
      el.classList.toggle('off', !s.power);
      el.classList.toggle('no-climate', s.temp === null || s.temp === undefined);
      var on = { ac: s.power && s.ac, auto: s.power && s.auto, frontDefrost: s.power && s.mode === 'def', rearDefog: s.rearDefog, recirc: s.recirc };
      Object.keys(on).forEach(function (k) { U.toggleClass(U.$('[data-a=' + k + ']', el), 'on', on[k]); });
      U.toggleClass(U.$('[data-a=frontDefrost]', el), 'warm', on.frontDefrost);
      U.toggleClass(U.$('[data-a=rearDefog]', el), 'warm', s.rearDefog);
      U.toggleClass(U.$('[data-sb=climate]', el), 'on', s.power);
    },
    markScreen: function (name) {
      U.toggleClass(U.$('[data-sb=home]', this.el), 'cur', name === 'dashboard');
      U.toggleClass(U.$('[data-sb=climate]', this.el), 'cur', name === 'climate');
      U.toggleClass(U.$('[data-sb=dvr]', this.el), 'cur', name === 'dvr');
    }
  };
  HL.modules = HL.modules || {};
  HL.modules.sysbar = bar;
})(window.HL = window.HL || {});
