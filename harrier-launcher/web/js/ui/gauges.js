/* Мини-графики (sparkline) для экрана мониторинга. */
(function (HL) {
  'use strict';
  /** Мини-график на canvas. data: [{t, v}] */
  function sparkline(canvas, data, opts) {
    opts = opts || {};
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var pts = data.filter(function (p) { return p.v !== null; });
    if (pts.length < 2) return;
    var min = Infinity, max = -Infinity;
    pts.forEach(function (p) { if (p.v < min) min = p.v; if (p.v > max) max = p.v; });
    if (max - min < (opts.minSpan || 1)) { var mid = (max + min) / 2; min = mid - (opts.minSpan || 1) / 2; max = mid + (opts.minSpan || 1) / 2; }
    var t0 = data[0].t, t1 = data[data.length - 1].t, span = Math.max(1, t1 - t0);
    ctx.beginPath();
    var started = false;
    data.forEach(function (p) {
      if (p.v === null) { started = false; return; }
      var x = (p.t - t0) / span * w, y = h - 2 - (p.v - min) / (max - min) * (h - 4);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = opts.color || getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#4cc9f0';
    ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke();
  }

  HL.gauges = { sparkline: sparkline };
})(window.HL = window.HL || {});
