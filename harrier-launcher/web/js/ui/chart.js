/* История параметра на canvas: сетка, подписи, разрывы при отсутствии данных. */
(function (HL) {
  'use strict';
  function drawHistory(canvas, data, opts) {
    opts = opts || {};
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var css = getComputedStyle(document.body);
    var accent = css.getPropertyValue('--accent').trim() || '#4cc9f0';
    var padL = 38, padR = 8, padT = 8, padB = 18;
    var cw = w - padL - padR, ch = h - padT - padB;
    var now = Date.now(), win = (opts.seconds || 60) * 1000, t0 = now - win;
    var pts = data.filter(function (p) { return p.t >= t0; });
    var vals = pts.filter(function (p) { return p.v !== null; }).map(function (p) { return p.v; });
    var min = opts.min, max = opts.max;
    if (vals.length) {
      var dmin = Math.min.apply(null, vals), dmax = Math.max.apply(null, vals);
      var pad = Math.max((dmax - dmin) * 0.15, opts.minSpan || 1);
      min = Math.max(opts.min, dmin - pad); max = Math.min(opts.max, dmax + pad);
      if (max <= min) { max = min + 1; }
    }
    ctx.font = '10px Roboto, Arial, sans-serif';
    ctx.fillStyle = '#6b7783'; ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 1;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (var i = 0; i <= 4; i++) {
      var y = padT + ch * i / 4;
      ctx.beginPath(); ctx.moveTo(padL, Math.round(y) + .5); ctx.lineTo(w - padR, Math.round(y) + .5); ctx.stroke();
      var v = max - (max - min) * i / 4;
      var dg = (max - min) < 8 ? Math.max(1, opts.digits || 0) : (opts.digits || 0);
      ctx.fillText(v.toFixed(dg).replace('.', ','), padL - 6, y);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (var j = 0; j <= 4; j++) {
      var x = padL + cw * j / 4;
      var sec = Math.round((win / 1000) * (1 - j / 4));
      ctx.textAlign = j === 0 ? 'left' : (j === 4 ? 'right' : 'center');
      if (j === 0) x = padL; if (j === 4) x = w - padR;
      ctx.fillText(sec ? '−' + (sec >= 60 ? (sec / 60).toFixed(sec % 60 ? 1 : 0) + ' мин' : sec + ' с') : 'сейчас', x, h - padB + 5);
    }
    if (!vals.length) {
      ctx.fillStyle = '#56616d'; ctx.textBaseline = 'middle'; ctx.font = '12px Roboto, Arial, sans-serif';
      ctx.fillText('Нет данных за период', padL + cw / 2, padT + ch / 2);
      return;
    }
    function X(t) { return padL + (t - t0) / win * cw; }
    function Y(v) { return padT + ch - (v - min) / (max - min) * ch; }
    // заливка + линия по непрерывным сегментам
    var segs = [], cur = [];
    pts.forEach(function (p) { if (p.v === null) { if (cur.length) segs.push(cur); cur = []; } else cur.push(p); });
    if (cur.length) segs.push(cur);
    var grad = ctx.createLinearGradient(0, padT, 0, padT + ch);
    grad.addColorStop(0, 'rgba(' + (css.getPropertyValue('--accent-rgb').trim() || '76,201,240') + ',.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    segs.forEach(function (s) {
      if (s.length < 2) return;
      ctx.beginPath(); ctx.moveTo(X(s[0].t), Y(s[0].v));
      s.forEach(function (p) { ctx.lineTo(X(p.t), Y(p.v)); });
      ctx.lineTo(X(s[s.length - 1].t), padT + ch); ctx.lineTo(X(s[0].t), padT + ch); ctx.closePath();
      ctx.fillStyle = grad; ctx.fill();
      ctx.beginPath(); ctx.moveTo(X(s[0].t), Y(s[0].v));
      s.forEach(function (p) { ctx.lineTo(X(p.t), Y(p.v)); });
      ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
    });
    if (opts.warn !== undefined && opts.warn < max && opts.warn > min) {
      ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(245,185,66,.6)';
      ctx.beginPath(); ctx.moveTo(padL, Y(opts.warn)); ctx.lineTo(w - padR, Y(opts.warn)); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  HL.chart = { drawHistory: drawHistory };
})(window.HL = window.HL || {});
