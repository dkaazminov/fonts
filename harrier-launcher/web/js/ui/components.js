/* Общие UI-компоненты: уведомления, модальные окна, слайдеры, переключатели. */
(function (HL) {
  'use strict';
  var U = HL.util;
  var ui = {};

  ui.toast = function (msg, kind) {
    if ((kind === 'error' || kind === 'warn') && HL.sound) HL.sound.play('error');
    var box = document.getElementById('toasts');
    var el = U.html('<div class="toast ' + (kind || '') + '">' + U.esc(msg) + '</div>');
    box.appendChild(el);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add('show'); }); });
    setTimeout(function () { el.classList.remove('show'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 300); }, 2800);
  };

  /** Модальное подтверждение. opts: {title, text, ok, cancel, danger} → Promise<boolean> */
  ui.confirm = function (opts) {
    var m = document.getElementById('modal');
    m.innerHTML = '<div class="mbox card"><h3>' + U.esc(opts.title) + '</h3><p>' + U.esc(opts.text || '') + '</p>' +
      '<div class="mact"><button class="btn" data-r="0">' + U.esc(opts.cancel || 'Отмена') + '</button>' +
      '<button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" data-r="1">' + U.esc(opts.ok || 'OK') + '</button></div></div>';
    m.classList.add('open'); m.setAttribute('aria-hidden', 'false');
    return new Promise(function (res) {
      function done(v) { m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); m.onclick = null; ui._modalClose = null; res(v); }
      ui._modalClose = function () { done(false); };
      m.onclick = function (e) {
        var b = e.target.closest('[data-r]');
        if (b) done(b.getAttribute('data-r') === '1');
        else if (e.target === m) done(false);
      };
    });
  };
  ui.closeModal = function () { if (ui._modalClose) { ui._modalClose(); return true; } return false; };

  /** Обновляет заливку трека range-слайдера. */
  ui.paintRange = function (input) {
    var p = (input.value - input.min) / (input.max - input.min) * 100;
    input.style.setProperty('--p', p + '%');
  };

  ui.switchHtml = function (key, on, disabled) {
    return '<button class="sw' + (on ? ' on' : '') + '" data-sw="' + key + '"' + (disabled ? ' disabled' : '') + ' role="switch" aria-checked="' + !!on + '"></button>';
  };

  ui.statusPill = function (status) {
    var map = {
      connected: ['ok', 'Подключено'], demo: ['demo', 'DEMO'], live: ['ok', 'Сигнал есть'],
      connecting: ['warn', 'Подключение…'], disconnected: ['off', 'Отключено'],
      error: ['err', 'Нет связи'], 'no-signal': ['err', 'Нет сигнала'], unavailable: ['off', 'Недоступно']
    };
    var m = map[status] || ['off', status];
    return '<span class="pill ' + m[0] + '"><i></i>' + m[1] + '</span>';
  };

  HL.ui = ui;
})(window.HL = window.HL || {});
