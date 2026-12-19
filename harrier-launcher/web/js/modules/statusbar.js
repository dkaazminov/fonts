/* Верхняя строка в APK — как в заводском интерфейсе Teyes:
 * слева «Домой», время и дата; справа температура снаружи, сеть, GPS,
 * громкость (своя шкала поверх экрана), настройки и «Назад». */
(function (HL) {
  'use strict';
  var U = HL.util;
  function bridge() { return window.AndroidBridge || null; }

  var sb = {
    init: function (top) {
      var self = this;
      this.el = top;
      var left = U.$('.tb-left', top), right = U.$('.tb-right', top);
      left.insertBefore(U.html('<button class="tb-btn tb-home" data-sb2="home" aria-label="Домой">' + U.icon('home') + '</button>'), left.firstChild);
      // по центру — крупные часы и дата, слева — приветствие (или название экрана)
      var center = U.html('<div class="tb-center"></div>'), title = U.$('#tbTitle');
      center.appendChild(U.$('.tb-time', left)); center.appendChild(U.$('.tb-date', left));
      top.insertBefore(center, right);
      var greet = U.html('<div class="tb-greet"><b data-greet></b><small data-greet-sub></small></div>');
      left.appendChild(greet);
      title.classList.add('hidden');
      HL.bus.on('screen', function () { self.renderGreet(); });
      setInterval(function () { self.renderGreet(); }, 60000);
      this.renderGreet();
      var set = U.$('.tb-set', right);
      set.classList.add('tb-btn');
      right.insertBefore(U.html('<span class="tb-st" data-st="net" title="Интернет">' + U.icon('wifi') + '</span>'), set);
      right.insertBefore(U.html('<span class="tb-st" data-st="gps" title="GPS">' + U.icon('pin') + '</span>'), set);
      right.insertBefore(U.html('<span class="tb-st" data-st="night" title="Ночной режим (фары)">' + U.icon('moon') + '</span>'), set);
      right.insertBefore(U.html('<button class="tb-btn" data-sb2="vol" aria-label="Громкость">' + U.icon('vol') + '<span class="tb-vol" data-vol></span></button>'), set);
      right.appendChild(U.html('<button class="tb-btn" data-sb2="back" aria-label="Назад">' + U.icon('back') + '</button>'));

      this.pop = U.html('<div class="vol-pop" aria-hidden="true">' +
        '<button class="vol-mute" data-vp="mute" aria-label="Без звука">' + U.icon('vol') + '</button>' +
        '<input type="range" min="0" max="30" value="10" data-vp="range" aria-label="Громкость">' +
        '<span class="vol-val num" data-vp="val">--</span></div>');
      U.$('#app').appendChild(this.pop);

      U.on(top, '[data-sb2]', function (e, b) {
        var a = b.getAttribute('data-sb2');
        if (a === 'home') { HL.ui.closeModal(); HL.modules.launcher.close(); HL.app.go('dashboard'); }
        else if (a === 'back') HL.app.onBack();
        else if (a === 'vol') self.toggleVol();
      });
      var range = U.$('[data-vp=range]', this.pop);
      range.addEventListener('input', function () { self.setVol(+range.value); self.keepOpen(); });
      U.$('[data-vp=mute]', this.pop).addEventListener('click', function () {
        var v = self.vol || { cur: 0, max: 30 };
        if (v.cur > 0) { self._before = v.cur; self.setVol(0); } else self.setVol(self._before || Math.round(v.max / 3));
        self.keepOpen();
      });
      document.addEventListener('pointerdown', function (e) {
        if (self.pop.classList.contains('open') && !e.target.closest('.vol-pop, [data-sb2=vol]')) self.closeVol();
      }, true);

      HL.app.gps.on('status', function () { self.renderGps(); });
      this.renderGps();
      this.renderNight(HL.app.night);
      this.refresh();
      setInterval(function () { if (!document.hidden) self.refresh(); }, 5000);
    },

    /* ---- громкость (медиа-поток магнитолы) ---- */
    readVol: function () {
      var b = bridge();
      if (!b || !b.getVolume) return null;
      try { return JSON.parse(b.getVolume()); } catch (e) { return null; }
    },
    setVol: function (v) {
      var b = bridge();
      if (!b || !b.setVolume) return;
      try { b.setVolume(v); } catch (e) {}
      this.onVolume(this.readVol());
    },
    onVolume: function (v) {
      if (!v) return;
      this.vol = v;
      var pct = v.max ? Math.round(v.cur / v.max * 100) : 0;
      U.setText(U.$('[data-vol]', this.el), String(v.cur));
      U.$('[data-sb2=vol] use', this.el).setAttribute('href', v.cur > 0 ? '#i-vol' : '#i-volmute');
      var range = U.$('[data-vp=range]', this.pop);
      range.max = v.max; if (document.activeElement !== range) range.value = v.cur;
      HL.ui.paintRange && HL.ui.paintRange(range);
      U.setText(U.$('[data-vp=val]', this.pop), String(v.cur));
      U.$('[data-vp=mute] use', this.pop).setAttribute('href', v.cur > 0 ? '#i-vol' : '#i-volmute');
      this.pop.style.setProperty('--pct', pct + '%');
    },
    /** Громкость изменили кнопками на руле / ручкой: показать шкалу на пару секунд. */
    onVolumeExternal: function (v) {
      this.onVolume(v);
      if (!this.pop.classList.contains('open')) { this.openVol(); }
      this.keepOpen();
    },
    toggleVol: function () { if (this.pop.classList.contains('open')) this.closeVol(); else { this.openVol(); this.keepOpen(); } },
    openVol: function () {
      if (!bridge() || !bridge().getVolume) { HL.ui.toast('Громкость: нужна версия приложения 0.7.0 — Настройки → Обновления', 'info'); return; }
      this.onVolume(this.readVol());
      this.pop.classList.add('open');
    },
    closeVol: function () { this.pop.classList.remove('open'); clearTimeout(this._vt); },
    keepOpen: function () { var self = this; clearTimeout(this._vt); this._vt = setTimeout(function () { self.closeVol(); }, 3500); },

    /* ---- состояние: сеть, GPS, ночной режим ---- */
    refresh: function () {
      var b = bridge(), net = 'unknown', night = null;
      if (b && b.getNet) { try { net = b.getNet(); } catch (e) {} }
      if (b && b.isNight) { try { night = !!b.isNight(); } catch (e) {} }
      var n = U.$('[data-st=net]', this.el);
      n.classList.toggle('hidden', net === 'unknown');
      n.classList.toggle('off', net === 'none');
      U.$('use', n).setAttribute('href', net === 'cell' ? '#i-cell' : '#i-wifi');
      n.title = net === 'wifi' ? 'Wi-Fi' : net === 'cell' ? 'Мобильный интернет' : net === 'eth' ? 'Сеть' : 'Нет интернета';
      if (night !== null) HL.app.onNight(night);
      this.onVolume(this.readVol());
    },
    renderGps: function () {
      var g = HL.app.gps, el = U.$('[data-st=gps]', this.el);
      el.classList.toggle('hidden', !g.available());
      el.classList.toggle('off', g.status !== 'fix');
    },
    renderGreet: function () {
      var cur = HL.app.current, t = U.$('#tbTitle').textContent, h = new Date().getHours();
      var g = h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
      var sub = HL.app.climate && HL.app.climate.getState().ok ? 'Harrier · климат ' + HL.ClimateAdapter.formatTemp(HL.app.climate.getState().temp) + '°' : 'Toyota Harrier';
      U.setText(U.$('[data-greet]', this.el), cur === 'dashboard' || !t ? g : t.charAt(0) + t.slice(1).toLowerCase());
      U.setText(U.$('[data-greet-sub]', this.el), cur === 'dashboard' || !t ? sub : 'Toyota Harrier');
    },
    renderNight: function (on) { U.toggleClass(U.$('[data-st=night]', this.el), 'hidden', !on); }
  };
  HL.modules = HL.modules || {};
  HL.modules.statusbar = sb;
})(window.HL = window.HL || {});
