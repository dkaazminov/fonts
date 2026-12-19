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
      var set = U.$('.tb-set', right);
      set.classList.add('tb-btn');
      // как в штатной строке: SIM с полосками и 4G, Wi-Fi с дугами по уровню сигнала
      right.insertBefore(U.html('<span class="tb-st tb-sig hidden" data-st="cell" title="SIM"><i data-gen></i>' +
        '<svg viewBox="0 0 24 24"><rect x="3.5" y="15" width="3" height="5" rx=".8"/><rect x="8.5" y="11.5" width="3" height="8.5" rx=".8"/>' +
        '<rect x="13.5" y="8" width="3" height="12" rx=".8"/><rect x="18.5" y="4.5" width="3" height="15.5" rx=".8"/></svg></span>'), set);
      right.insertBefore(U.html('<span class="tb-st tb-sig hidden" data-st="wifi" title="Wi-Fi">' +
        '<svg viewBox="0 0 24 24"><circle cx="12" cy="19" r="1.6"/><path d="M8.6 15.5a4.8 4.8 0 0 1 6.8 0"/><path d="M5.4 12.3a9.3 9.3 0 0 1 13.2 0"/>' +
        '<path d="M2.3 9a13.8 13.8 0 0 1 19.4 0"/></svg></span>'), set);
      right.insertBefore(U.html('<span class="tb-st" data-st="net" title="Интернет">' + U.icon('wifi') + '</span>'), set);
      right.insertBefore(U.html('<span class="tb-st" data-st="gps" title="GPS">' + U.icon('pin') + '</span>'), set);
      right.insertBefore(U.html('<span class="tb-st" data-st="night" title="Ночной режим (фары)">' + U.icon('moon') + '</span>'), set);
      right.insertBefore(U.html('<button class="tb-btn" data-sb2="vol" aria-label="Громкость">' + U.icon('vol') + '<span class="tb-vol" data-vol></span></button>'), set);
      right.appendChild(U.html('<button class="tb-btn" data-sb2="back" aria-label="Назад">' + U.icon('back') + '</button>'));

      this.pop = U.html('<div class="vol-pop" aria-hidden="true">' +
        '<button class="vol-mute" data-vp="mute" aria-label="Без звука">' + U.icon('vol') + '</button>' +
        '<input type="range" min="0" max="36" value="10" data-vp="range" aria-label="Громкость">' +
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
        var v = self.vol || { cur: 0, max: 36 };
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
      var info = null;
      if (b && b.getNetInfo) { try { info = JSON.parse(b.getNetInfo() || 'null'); } catch (e) { info = null; } }
      this.renderSignal(info);
      var n = U.$('[data-st=net]', this.el);
      n.classList.toggle('hidden', net === 'unknown' || !!info);
      n.classList.toggle('off', net === 'none');
      U.$('use', n).setAttribute('href', net === 'cell' ? '#i-cell' : '#i-wifi');
      n.title = net === 'wifi' ? 'Wi-Fi' : net === 'cell' ? 'Мобильный интернет' : net === 'eth' ? 'Сеть' : 'Нет интернета';
      if (night !== null) HL.app.onNight(night);
      this.onVolume(this.readVol());
    },
    /** Уровни сигнала из системы: 0–4, горят столько полосок/дуг, сколько у штатной строки. */
    renderSignal: function (info) {
      var w = U.$('[data-st=wifi]', this.el), c = U.$('[data-st=cell]', this.el);
      function paint(el, sel, level) {
        U.$$(sel, el).forEach(function (x, i) { x.classList.toggle('lit', level !== null && i < level); });
      }
      var wi = info && info.wifi || {}, ci = info && info.cell || {};
      w.classList.toggle('hidden', !wi.on);
      if (wi.on) {
        var wl = typeof wi.level === 'number' ? wi.level : 4;
        paint(w, 'circle, path', wl === 0 ? 0 : wl);      // точка + 3 дуги = 4 деления
        w.title = 'Wi-Fi · сигнал ' + wl + ' из 4';
      }
      c.classList.toggle('hidden', !ci.sim);
      if (ci.sim) {
        var cl = typeof ci.level === 'number' ? ci.level : null;
        paint(c, 'rect', cl === null ? 4 : cl);
        c.classList.toggle('nodata', info.type !== 'cell');
        U.setText(U.$('[data-gen]', c), ci.gen || '');
        c.title = 'SIM' + (ci.gen ? ' · ' + ci.gen : '') + (cl !== null ? ' · сигнал ' + cl + ' из 4' : '');
      }
    },
    renderGps: function () {
      var g = HL.app.gps, el = U.$('[data-st=gps]', this.el);
      el.classList.toggle('hidden', !g.available());
      el.classList.toggle('off', g.status !== 'fix');
    },
    renderNight: function (on) { U.toggleClass(U.$('[data-st=night]', this.el), 'hidden', !on); }
  };
  HL.modules = HL.modules || {};
  HL.modules.statusbar = sb;
})(window.HL = window.HL || {});
