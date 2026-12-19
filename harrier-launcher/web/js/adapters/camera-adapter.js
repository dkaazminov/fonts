/* CameraAdapter — абстрактный интерфейс видеоисточников + CameraHub (агрегатор).
 *
 * Интерфейс адаптера:
 *   listSources()             → [{ id, name, position:'front'|'rear'|'cabin', type:'demo'|'usb'|'ahd'|'ip' }]
 *   getStatus(sourceId)       → 'live' | 'demo' | 'no-signal' | 'disconnected' | 'unavailable'
 *   attach(sourceId, el)      → { detach() }  — выводит изображение в контейнер
 *   isRecording(sourceId)     → boolean
 *   listRecordings(sourceId)  → Promise<[{ id, name, start:Date, duration:сек, size:байт, url }]>
 * События: 'status'
 *
 * В DEMO MODE видеозапись НЕ имитируется: isRecording() = false, записей нет.
 */
(function (HL) {
  'use strict';

  function CameraAdapter(id, name) { HL.Emitter.call(this); this.id = id; this.name = name; }
  HL.Emitter.mixin(CameraAdapter);
  CameraAdapter.prototype.listSources = function () { return []; };
  CameraAdapter.prototype.getStatus = function () { return 'unavailable'; };
  CameraAdapter.prototype.attach = function (id, el) { drawPlaceholder(el, 'unavailable', 'Источник недоступен', ''); return { detach: function () { el.innerHTML = ''; } }; };
  CameraAdapter.prototype.isRecording = function () { return false; };
  CameraAdapter.prototype.listRecordings = function () { return Promise.resolve([]); };
  CameraAdapter.prototype.unavailableReason = function () { return ''; };

  /* ---------- Рисование кадров-заглушек на canvas (без видео, лёгкое для CPU) ---------- */
  function makeCanvas(el) {
    el.innerHTML = '';
    var c = document.createElement('canvas');
    c.className = 'cam-canvas';
    el.appendChild(c);
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var w = Math.max(el.clientWidth, 160), h = Math.max(el.clientHeight, 90);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    var ctx = c.getContext('2d'); ctx.scale(dpr, dpr);
    return { c: c, ctx: ctx, w: w, h: h };
  }
  function label(ctx, w, h, title, sub, color) {
    if (w < 320) sub = '';                       // в маленьком виджете — только заголовок
    var fs = Math.max(9, Math.min(w, h * 1.7) / 26);
    ctx.font = '600 ' + fs + 'px Roboto, Arial, sans-serif';
    var tw = Math.max(ctx.measureText(title).width, sub ? ctx.measureText(sub).width * 0.8 : 0) + fs * 2.4;
    var bh = sub ? fs * 3.6 : fs * 2.3;
    ctx.fillStyle = 'rgba(5,8,12,.78)';
    roundRect(ctx, (w - tw) / 2, (h - bh) / 2, tw, bh, fs * 0.5); ctx.fill();
    ctx.strokeStyle = color || 'rgba(255,255,255,.18)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e9eef3';
    ctx.fillText(title, w / 2, h / 2 - (sub ? fs * 0.6 : 0));
    if (sub) { ctx.font = '400 ' + (fs * 0.8) + 'px Roboto, Arial, sans-serif'; ctx.fillStyle = '#9aa6b2'; ctx.fillText(sub, w / 2, h / 2 + fs * 0.85); }
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function drawPlaceholder(el, kind, title, sub) {
    var k = makeCanvas(el), ctx = k.ctx, w = k.w, h = k.h;
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0d1116'); g.addColorStop(1, '#06080b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.04)';
    for (var x = 0; x < w; x += 24) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    label(ctx, w, h, title, sub, kind === 'no-signal' ? 'rgba(255,90,90,.5)' : null);
    return k;
  }
  /** Тестовый кадр: явно помечен DEMO, без таймкода и без признаков записи. */
  function drawTestPattern(el, position) {
    var k = makeCanvas(el), ctx = k.ctx, w = k.w, h = k.h;
    if (position === 'rear') {
      var g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#1a2129'); g.addColorStop(1, '#0b0f13');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // парковочные линии
      var lines = [['#3ddc97', 0.55], ['#f5c542', 0.72], ['#ff5a5a', 0.9]];
      ctx.lineWidth = Math.max(2, w / 180);
      lines.forEach(function (l) {
        var y = h * l[1], spread = (l[1] - 0.35) * w * 0.75;
        ctx.strokeStyle = l[0];
        ctx.beginPath(); ctx.moveTo(w / 2 - spread, y); ctx.lineTo(w / 2 - spread + w * 0.04, y); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w / 2 + spread, y); ctx.lineTo(w / 2 + spread - w * 0.04, y); ctx.stroke();
      });
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.beginPath(); ctx.moveTo(w * 0.36, h * 0.4); ctx.lineTo(w * 0.06, h); ctx.moveTo(w * 0.64, h * 0.4); ctx.lineTo(w * 0.94, h); ctx.stroke();
    } else {
      var bars = ['#b9b9b9', '#b8b33a', '#3aa9b5', '#3aa245', '#a33aa0', '#a8363a', '#3540a6'];
      var bw = w / bars.length;
      bars.forEach(function (c, i) { ctx.fillStyle = c; ctx.fillRect(i * bw, 0, bw + 1, h * 0.72); });
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, w, h * 0.72);
      var g2 = ctx.createLinearGradient(0, 0, w, 0);
      g2.addColorStop(0, '#000'); g2.addColorStop(1, '#fff');
      ctx.fillStyle = g2; ctx.globalAlpha = 0.55; ctx.fillRect(0, h * 0.72, w, h * 0.1); ctx.globalAlpha = 1;
      ctx.fillStyle = '#0a0d11'; ctx.fillRect(0, h * 0.82, w, h * 0.18);
    }
    label(ctx, w, h, 'ТЕСТОВЫЙ КАДР · DEMO', 'Видеосигнал не поступает · запись не ведётся');
    return k;
  }

  /* ---------------- DEMO ---------------- */
  function DemoCameraAdapter() {
    CameraAdapter.call(this, 'demo-cam', 'DEMO-камеры');
  }
  DemoCameraAdapter.prototype = Object.create(CameraAdapter.prototype);
  DemoCameraAdapter.prototype.constructor = DemoCameraAdapter;
  DemoCameraAdapter.prototype.listSources = function () {
    return [
      { id: 'demo-front', name: 'Передняя камера', position: 'front', type: 'demo' },
      { id: 'demo-rear', name: 'Задняя камера', position: 'rear', type: 'demo' }
    ];
  };
  DemoCameraAdapter.prototype.getStatus = function () {
    return HL.demoSim.state.cameraConnected ? 'demo' : 'no-signal';
  };
  DemoCameraAdapter.prototype.attach = function (id, el) {
    var self = this, src = this.listSources().filter(function (s) { return s.id === id; })[0] || this.listSources()[0];
    function draw() {
      if (!el.isConnected) return;
      if (self.getStatus(id) === 'demo') drawTestPattern(el, src.position);
      else drawPlaceholder(el, 'no-signal', 'НЕТ СИГНАЛА', src.name + ' · DEMO: камера отключена');
    }
    draw();
    var ro = window.ResizeObserver ? new ResizeObserver(function () { clearTimeout(ro._t); ro._t = setTimeout(draw, 120); }) : null;
    if (ro) ro.observe(el);
    var off = HL.demoSim.on('camera', draw);
    return { detach: function () { off(); if (ro) ro.disconnect(); el.innerHTML = ''; } };
  };
  DemoCameraAdapter.prototype.isRecording = function () { return false; };
  DemoCameraAdapter.prototype.listRecordings = function () { return Promise.resolve([]); };

  /* ---------------- USB (UVC) — через getUserMedia, только в аппаратном режиме ---------------- */
  function UvcCameraAdapter() { CameraAdapter.call(this, 'usb-uvc', 'USB-камеры (UVC)'); }
  UvcCameraAdapter.prototype = Object.create(CameraAdapter.prototype);
  UvcCameraAdapter.prototype.constructor = UvcCameraAdapter;
  UvcCameraAdapter.prototype.listSources = function () { return [{ id: 'usb-1', name: 'USB-камера', position: 'front', type: 'usb' }]; };
  UvcCameraAdapter.prototype.getStatus = function () { return HL.safety.hardwareAllowed() ? 'disconnected' : 'unavailable'; };
  UvcCameraAdapter.prototype.unavailableReason = function () { return 'Аппаратный режим заблокирован до проверки совместимости'; };
  UvcCameraAdapter.prototype.attach = function (id, el) {
    if (!HL.safety.hardwareAllowed() || !navigator.mediaDevices) {
      drawPlaceholder(el, 'unavailable', 'USB-КАМЕРА НЕДОСТУПНА', this.unavailableReason());
      return { detach: function () { el.innerHTML = ''; } };
    }
    var video = document.createElement('video'), stream = null;
    video.autoplay = true; video.muted = true; video.playsInline = true; video.className = 'cam-video';
    el.innerHTML = ''; el.appendChild(video);
    navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false })
      .then(function (s) { stream = s; video.srcObject = s; })
      .catch(function (e) { drawPlaceholder(el, 'no-signal', 'НЕТ СИГНАЛА', e.message); });
    return { detach: function () { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); el.innerHTML = ''; } };
  };

  /* ---------------- AHD / CVBS — через нативный модуль APK (камера магнитолы) ---------------- */
  function AhdCameraAdapter() { CameraAdapter.call(this, 'ahd', 'AHD-входы магнитолы'); }
  AhdCameraAdapter.prototype = Object.create(CameraAdapter.prototype);
  AhdCameraAdapter.prototype.constructor = AhdCameraAdapter;
  AhdCameraAdapter.prototype.listSources = function () { return [{ id: 'ahd-1', name: 'AHD-вход 1', position: 'rear', type: 'ahd' }]; };
  AhdCameraAdapter.prototype.unavailableReason = function () { return 'Требуется нативный модуль APK и проверка видеовхода магнитолы'; };
  AhdCameraAdapter.prototype.attach = function (id, el) {
    drawPlaceholder(el, 'unavailable', 'AHD-ВХОД НЕ ПОДКЛЮЧЁН', this.unavailableReason());
    return { detach: function () { el.innerHTML = ''; } };
  };

  /* ---------------- CameraHub ---------------- */
  function CameraHub() { HL.Emitter.call(this); this.adapters = []; }
  HL.Emitter.mixin(CameraHub);
  CameraHub.prototype.register = function (a) { this.adapters.push(a); var self = this; a.on('status', function () { self.emit('change'); }); };
  CameraHub.prototype.sources = function () {
    var out = [];
    this.adapters.forEach(function (a) { a.listSources().forEach(function (s) { out.push(Object.assign({ adapter: a }, s)); }); });
    return out;
  };
  CameraHub.prototype.find = function (id) { return this.sources().filter(function (s) { return s.id === id; })[0] || null; };
  CameraHub.prototype.status = function (id) { var s = this.find(id); return s ? s.adapter.getStatus(id) : 'unavailable'; };
  /** Источники, из которых сейчас можно показать картинку (для переключения камер). */
  CameraHub.prototype.usable = function () {
    var self = this;
    return this.sources().filter(function (s) { return self.status(s.id) !== 'unavailable'; });
  };
  CameraHub.prototype.attach = function (id, el) { var s = this.find(id); return (s ? s.adapter : new CameraAdapter()).attach(id, el); };
  CameraHub.prototype.isRecording = function (id) { var s = this.find(id); return s ? s.adapter.isRecording(id) : false; };
  CameraHub.prototype.listRecordings = function (id) { var s = this.find(id); return s ? s.adapter.listRecordings(id) : Promise.resolve([]); };
  /** Сводный статус для индикатора в статус-баре. */
  CameraHub.prototype.summary = function () {
    var st = this.status(HL.store.get('dvrSource'));
    return st;
  };

  HL.CameraAdapter = CameraAdapter;
  HL.DemoCameraAdapter = DemoCameraAdapter;
  HL.UvcCameraAdapter = UvcCameraAdapter;
  HL.AhdCameraAdapter = AhdCameraAdapter;
  HL.CameraHub = CameraHub;
  HL.camPlaceholder = drawPlaceholder;
})(window.HL = window.HL || {});
