/* Модуль видеорегистратора: живой вид, полноэкранный режим, источники, записи.
 * В DEMO MODE запись не имитируется: индикатор показывает «Нет записи», список записей пуст. */
(function (HL) {
  'use strict';
  var U = HL.util;

  var TYPE_NAMES = { demo: 'DEMO-источник', usb: 'USB (UVC)', ahd: 'AHD / CVBS', ip: 'IP / RTSP' };

  var dvr = {
    init: function (el) {
      var self = this;
      this.el = el;
      this.hub = HL.app.cameras;
      el.innerHTML =
        '<div class="dvr">' +
          '<div class="dvr-main">' +
            '<div class="card dvr-view"><div class="cam-view" data-cam></div>' +
              '<div class="cam-overlay"><span class="pill" data-name>Камера</span><span data-status></span><span class="grow"></span><span data-rec></span></div></div>' +
            '<div class="dvr-ctrl">' +
              '<button class="btn" data-act="switch">' + U.icon('swap') + 'Сменить камеру</button>' +
              '<button class="btn primary" data-act="full">' + U.icon('expand') + 'Во весь экран</button>' +
              '<button class="btn" data-act="refresh">' + U.icon('list') + 'Обновить записи</button>' +
            '</div>' +
          '</div>' +
          '<div class="dvr-side">' +
            '<div class="card"><h4>Источники видео</h4><div data-sources></div></div>' +
            '<div class="card" style="flex:1;display:flex;flex-direction:column;min-height:0"><h4>Записи</h4><div class="rec-list" data-recs></div></div>' +
          '</div>' +
        '</div>';
      U.on(el, '[data-act]', function (e, b) {
        var a = b.getAttribute('data-act');
        if (a === 'switch') self.switchCamera();
        if (a === 'full') self.openFull();
        if (a === 'refresh') self.loadRecordings();
      });
      U.on(el, '[data-src]', function (e, b) { if (!b.disabled) self.select(b.getAttribute('data-src')); });

      // полноэкранный слой
      var full = document.getElementById('dvrFull');
      full.innerHTML = '<div class="cam-view" data-cam></div>' +
        '<div class="cam-overlay"><span class="pill" data-name></span><span data-status></span><span class="grow"></span><span data-rec></span></div>' +
        '<button class="btn full-switch" data-full="switch">' + U.icon('swap') + 'Камера</button>' +
        '<button class="btn icon full-close" data-full="close" aria-label="Закрыть">' + U.icon('close') + '</button>';
      U.on(full, '[data-full]', function (e, b) {
        e.stopPropagation();
        if (b.getAttribute('data-full') === 'close') self.closeFull(); else self.switchCamera();
      });
      full.addEventListener('click', function (e) { if (e.target.closest('.cam-view')) self.closeFull(); });

      HL.store.on('change:dvrSource', function () { self.renderSources(); self.loadRecordings(); });
      HL.demoSim.on('camera', function () { self.renderSources(); });
    },
    show: function () {
      this.view = this.attachLive(U.$('.dvr-view [data-cam]', this.el), this.overlayUpdater(U.$('.dvr-view', this.el)));
      this.renderSources(); this.loadRecordings();
    },
    hide: function () { if (this.view) { this.view.detach(); this.view = null; } },

    current: function () {
      var src = this.hub.find(HL.store.get('dvrSource'));
      return src || this.hub.usable()[0] || null;
    },
    /** Подключает живое изображение текущей камеры к контейнеру и следит за сменой источника/статуса. */
    attachLive: function (container, onInfo) {
      var self = this, handle = null;
      function reattach() {
        if (handle) handle.detach();
        var src = self.current();
        handle = src ? self.hub.attach(src.id, container) : null;
        if (!src) HL.camPlaceholder(container, 'no-signal', 'НЕТ КАМЕР', 'Источники видео не найдены');
        info();
      }
      function info() { var src = self.current(); if (onInfo) onInfo(src, src ? self.hub.status(src.id) : 'unavailable'); }
      var off1 = HL.store.on('change:dvrSource', reattach);
      var off2 = HL.demoSim.on('camera', info);
      reattach();
      return { detach: function () { off1(); off2(); if (handle) handle.detach(); } };
    },
    overlayUpdater: function (root) {
      var self = this;
      return function (src, status) {
        U.setText(U.$('[data-name]', root), src ? src.name : 'Камера');
        U.$('[data-status]', root).innerHTML = HL.ui.statusPill(status);
        var rec = src && self.hub.isRecording(src.id);
        U.$('[data-rec]', root).innerHTML = rec ? '<span class="pill rec"><i></i>REC</span>'
          : '<span class="pill off"><i></i>Нет записи' + (status === 'demo' ? ' · DEMO' : '') + '</span>';
        HL.bus.emit('camera-status', status);
      };
    },
    select: function (id) { HL.store.set('dvrSource', id); },
    switchCamera: function () {
      var list = this.hub.usable();
      if (list.length < 2) { HL.ui.toast('Доступна только одна камера', 'warn'); return; }
      var cur = this.current(), i = list.map(function (s) { return s.id; }).indexOf(cur && cur.id);
      var next = list[(i + 1) % list.length];
      this.select(next.id);
      HL.ui.toast('Камера: ' + next.name);
    },
    renderSources: function () {
      var self = this, cur = this.current();
      var box = U.$('[data-sources]', this.el);
      box.innerHTML = this.hub.sources().map(function (s) {
        var st = self.hub.status(s.id), dis = st === 'unavailable';
        return '<button class="src-btn' + (cur && cur.id === s.id ? ' on' : '') + '" data-src="' + s.id + '"' + (dis ? ' disabled' : '') + '>' +
          U.icon(s.type === 'demo' ? 'cam' : (s.type === 'usb' ? 'link' : 'cam')) +
          '<span class="grow" title="' + U.esc(dis ? s.adapter.unavailableReason() : '') + '">' + U.esc(s.name) + '<small>' + TYPE_NAMES[s.type] + (dis ? ' · заблокировано' : '') + '</small></span>' +
          HL.ui.statusPill(st) + '</button>';
      }).join('');
    },
    loadRecordings: function () {
      var box = U.$('[data-recs]', this.el), cur = this.current();
      if (!cur) { box.innerHTML = '<div class="empty">Нет источника</div>'; return; }
      box.innerHTML = '<div class="empty">Чтение списка…</div>';
      this.hub.listRecordings(cur.id).then(function (recs) {
        if (!recs.length) {
          box.innerHTML = '<div class="empty">' + U.icon('cam') + 'Записи не найдены.' +
            (cur.type === 'demo' ? '<br>В DEMO MODE видеозапись не имитируется.' : '') + '</div>';
          return;
        }
        box.innerHTML = recs.map(function (r) {
          return '<div class="prow"><span class="pn">' + U.esc(r.name) + '</span><span class="pu">' + Math.round(r.duration / 60) + ' мин</span></div>';
        }).join('');
      });
    },
    openFull: function () {
      var full = document.getElementById('dvrFull');
      this.fullHandle = this.attachLive(U.$('[data-cam]', full), this.overlayUpdater(full));
      full.classList.add('open'); full.setAttribute('aria-hidden', 'false');
    },
    closeFull: function () {
      var full = document.getElementById('dvrFull');
      if (!full.classList.contains('open')) return false;
      full.classList.remove('open'); full.setAttribute('aria-hidden', 'true');
      var h = this.fullHandle; this.fullHandle = null;
      setTimeout(function () { if (h) h.detach(); }, 260);
      return true;
    }
  };
  HL.modules = HL.modules || {};
  HL.modules.dvr = dvr;
})(window.HL = window.HL || {});
