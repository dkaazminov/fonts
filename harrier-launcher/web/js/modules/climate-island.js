/* «Островок» климата: при изменении значений с CAN-декодера (крутят ручки)
 * лаунчер на 3 секунды показывает аккуратную плашку сверху по центру.
 * Только показ — тап открывает экран «Климат». */
(function (HL) {
  'use strict';
  var U = HL.util;
  var island = {
    init: function (root) {
      this.el = U.html('<div class="cl-island" role="status" aria-live="polite">' +
        U.icon('fan') + '<span class="ci-t" data-z="L">--</span>' +
        '<span class="ci-mid"><span class="ci-chip" data-k="auto">AUTO</span><span class="ci-chip" data-k="ac">A/C</span>' +
        '<span class="ci-chip warm" data-k="maxDef">MAX</span>' +
        '<span class="ci-mode" data-k="recirc"></span>' +
        '<span class="ci-mode" data-k="mode"></span>' +
        '<span class="ci-fan" data-k="fan"><span class="ci-bars"></span><b></b></span></span>' +
        '</div>');
      root.appendChild(this.el);
      this.el.addEventListener('click', function () { island.hide(); HL.app.go('climate'); });
      this.prev = null;
    },
    fmt: function (v) {
      var t = HL.ClimateAdapter.formatTemp(v);
      return t + (t === 'LO' || t === 'HI' || t === '--' ? '' : '°');
    },
    show: function (s) {
      if (!this.el || !s.ok) return;
      var key = [s.tempL, s.auto, s.ac, s.dual, s.maxDef, s.rearDefog, s.recirc, s.mode, s.fan, s.power].join('|');
      var first = this.prev === null;
      if (key === this.prev) return;
      this.prev = key;
      if (first || HL.app.current === 'climate') return;   // первое чтение не показываем
      var el = this.el;
      U.setText(U.$('[data-z=L]', el), this.fmt(s.tempL));
      ['auto', 'ac', 'maxDef'].forEach(function (k) {
        var c = U.$('[data-k=' + k + ']', el);
        c.classList.toggle('on', s[k] === true);
        c.classList.toggle('hidden', s[k] === null || s[k] === undefined);
      });
      var fan = U.$('[data-k=fan]', el);
      fan.classList.toggle('hidden', s.fan === null);
      U.setText(U.$('b', fan), s.fan === null ? '' : String(s.fan));
      var bars = U.$('.ci-bars', fan), bh = '';
      for (var i = 1; i <= 7; i++) bh += '<i class="' + (s.fan !== null && i <= s.fan ? 'on' : '') + '" style="height:' + (25 + i * 10) + '%"></i>';
      bars.innerHTML = bh;
      var md = U.$('[data-k=mode]', el);
      md.innerHTML = s.mode ? U.icon(({ face: 'face', bilevel: 'bilevel', feet: 'feet', feetdef: 'feetdef', def: 'defrost' })[s.mode]) : '';
      md.classList.toggle('hidden', !s.mode);
      var rc = U.$('[data-k=recirc]', el);   // воздух: из салона (рециркуляция) или с улицы
      rc.innerHTML = s.recirc === null || s.recirc === undefined ? '' : '<svg class="ico"><use href="#i-' + (s.recirc ? 'recirc' : 'fresh') + '"/></svg>';
      rc.title = s.recirc ? 'Рециркуляция' : 'Воздух с улицы';
      rc.classList.toggle('hidden', s.recirc === null || s.recirc === undefined);
      el.classList.toggle('off', s.power === false);
      el.classList.add('open');
      clearTimeout(this._t);
      this._t = setTimeout(function () { island.hide(); }, 3000);
    },
    hide: function () { if (this.el) this.el.classList.remove('open'); }
  };
  HL.modules = HL.modules || {};
  HL.modules.climateIsland = island;
})(window.HL = window.HL || {});
