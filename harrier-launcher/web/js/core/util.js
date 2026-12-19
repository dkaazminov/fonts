/* Harrier Launcher — общие утилиты.
 * Все модули используют пространство имён window.HL (classic scripts),
 * чтобы проект работал из file:// и в Android WebView без сборщика. */
(function (HL) {
  'use strict';
  var U = {};

  U.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  /** Плавное приближение к цели с ограничением скорости изменения. */
  U.approach = function (cur, target, maxStep) {
    var d = target - cur;
    if (Math.abs(d) <= maxStep) return target;
    return cur + (d > 0 ? maxStep : -maxStep);
  };
  U.round = function (v, digits) { var p = Math.pow(10, digits || 0); return Math.round(v * p) / p; };
  U.pad = function (n) { return (n < 10 ? '0' : '') + n; };
  U.fmtNum = function (v, digits) {
    if (v === null || v === undefined || isNaN(v)) return '--';
    var s = (+v).toFixed(digits || 0);
    // разделитель разрядов — тонкий пробел
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009');
    return parts.join(',');
  };
  U.fmtTime = function (d) { return U.pad(d.getHours()) + ':' + U.pad(d.getMinutes()); };
  U.fmtTimeSec = function (d) { return U.fmtTime(d) + ':' + U.pad(d.getSeconds()); };
  var MONTHS = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
  var DAYS = ['вс','пн','вт','ср','чт','пт','сб'];
  /** «12 с назад», «3 мин назад», «2 ч назад». */
  U.fmtAgo = function (sec) {
    if (sec < 60) return sec + ' с назад';
    if (sec < 3600) return Math.floor(sec / 60) + ' мин назад';
    return Math.floor(sec / 3600) + ' ч назад';
  };
  U.fmtDate = function (d) { return DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; };

  U.$ = function (sel, root) { return (root || document).querySelector(sel); };
  U.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /** Простейший HTML-шаблонизатор: строка -> DocumentFragment/Element. */
  U.html = function (str) {
    var t = document.createElement('template');
    t.innerHTML = str.trim();
    return t.content.childNodes.length === 1 ? t.content.firstChild : t.content;
  };
  U.esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  U.icon = function (id, cls) { return '<svg class="ico ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + id + '"/></svg>'; };

  /** Обновляет textContent только при изменении (экономит перерисовки на слабом CPU). */
  U.setText = function (el, txt) { if (el && el.__t !== txt) { el.textContent = txt; el.__t = txt; } };
  U.toggleClass = function (el, cls, on) { if (el) el.classList[on ? 'add' : 'remove'](cls); };

  /** Делегирование событий нажатия. Используем 'click' — его генерируют и мышь, и тач. */
  U.on = function (root, sel, handler) {
    root.addEventListener('click', function (e) {
      var t = e.target.closest(sel);
      if (t && root.contains(t)) handler.call(t, e, t);
    });
  };

  /** Удержание кнопки = автоповтор (для +/- температуры, вентилятора). */
  U.holdRepeat = function (el, fn) {
    var timer = null, delay = null, fired = false;
    function stop() { clearTimeout(delay); clearInterval(timer); delay = timer = null; }
    el.addEventListener('pointerdown', function () {
      fired = false; stop();
      delay = setTimeout(function () { timer = setInterval(function () { fired = true; fn(); }, 130); }, 450);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { el.addEventListener(ev, stop); });
    el.addEventListener('click', function (e) { if (fired) { e.preventDefault(); return; } fn(); });
  };

  U.uid = function () { return Math.random().toString(36).slice(2, 9); };
  U.noise = function (t, seed) { // дешёвый гладкий шум без зависимостей
    seed = seed || 1;
    return (Math.sin(t * 0.9 * seed) + Math.sin(t * 2.3 + seed) * 0.5 + Math.sin(t * 5.1 + seed * 3) * 0.25) / 1.75;
  };

  HL.util = U;
})(window.HL = window.HL || {});
