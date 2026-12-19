/* Звуки интерфейса. Синтезируются Web Audio API на лету — без файлов, работает офлайн.
 *
 * Звуки: tap (обычное нажатие), on / off (включение / выключение функции), tick (шаг
 * температуры или вентилятора), open (переход на экран), back (назад), error (действие недоступно).
 * Три стиля: soft — мягкий «стеклянный», digital — короткий бип как у штатных систем,
 * mech — механический щелчок. */
(function (HL) {
  'use strict';
  var ctx = null, master = null, noiseBuf = null;
  var lastAt = {};
  var base = 0; // смещение по времени (для офлайн-рендера образцов)

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return null; }
    master = ctx.createGain();
    // мягкий лимитер, чтобы громкие сочетания не хрипели в динамиках магнитолы
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.ratio.value = 6;
    master.connect(comp); comp.connect(ctx.destination);
    var len = Math.floor(ctx.sampleRate * 0.25);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  /** Тон с огибающей. o: {f, f2, t (с), type, g, at (задержка, с)} */
  function tone(o) {
    var t0 = ctx.currentTime + base + (o.at || 0), dur = o.t;
    var osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.g || 0.3, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  /** Короткий шумовой щелчок через полосовой фильтр. */
  function click(o) {
    var t0 = ctx.currentTime + base + (o.at || 0);
    var src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf;
    bp.type = 'bandpass'; bp.frequency.value = o.f || 3000; bp.Q.value = o.q || 1.2;
    g.gain.setValueAtTime(o.g || 0.4, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.t || 0.018));
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + (o.t || 0.018) + 0.02);
  }

  var THEMES = {
    soft: {
      tap:   function () { tone({ f: 1320, f2: 1100, t: 0.07, g: 0.22 }); click({ f: 4200, t: 0.012, g: 0.12 }); },
      tick:  function () { tone({ f: 1900, t: 0.03, g: 0.12 }); },
      on:    function () { tone({ f: 880, t: 0.08, g: 0.2 }); tone({ f: 1320, t: 0.12, g: 0.2, at: 0.06 }); },
      off:   function () { tone({ f: 1320, t: 0.08, g: 0.18 }); tone({ f: 880, t: 0.12, g: 0.18, at: 0.06 }); },
      open:  function () { tone({ f: 620, f2: 940, t: 0.14, g: 0.16 }); click({ f: 2500, t: 0.05, q: 0.6, g: 0.05 }); },
      back:  function () { tone({ f: 940, f2: 620, t: 0.12, g: 0.16 }); },
      error: function () { tone({ f: 330, t: 0.09, type: 'triangle', g: 0.3 }); tone({ f: 330, t: 0.12, type: 'triangle', g: 0.3, at: 0.12 }); }
    },
    digital: {
      tap:   function () { tone({ f: 2000, t: 0.045, type: 'square', g: 0.14 }); },
      tick:  function () { tone({ f: 2600, t: 0.022, type: 'square', g: 0.10 }); },
      on:    function () { tone({ f: 1600, t: 0.05, type: 'square', g: 0.14 }); tone({ f: 2400, t: 0.06, type: 'square', g: 0.14, at: 0.065 }); },
      off:   function () { tone({ f: 2400, t: 0.05, type: 'square', g: 0.14 }); tone({ f: 1600, t: 0.06, type: 'square', g: 0.14, at: 0.065 }); },
      open:  function () { tone({ f: 1800, t: 0.06, type: 'square', g: 0.12 }); },
      back:  function () { tone({ f: 1400, t: 0.06, type: 'square', g: 0.12 }); },
      error: function () { tone({ f: 500, t: 0.14, type: 'square', g: 0.16 }); tone({ f: 500, t: 0.14, type: 'square', g: 0.16, at: 0.18 }); }
    },
    mech: {
      tap:   function () { click({ f: 2600, t: 0.016, g: 0.55 }); tone({ f: 180, t: 0.03, g: 0.18 }); },
      tick:  function () { click({ f: 3800, t: 0.009, g: 0.35 }); },
      on:    function () { click({ f: 2200, t: 0.02, g: 0.55 }); click({ f: 3400, t: 0.014, g: 0.4, at: 0.05 }); },
      off:   function () { click({ f: 3400, t: 0.014, g: 0.4 }); click({ f: 2200, t: 0.02, g: 0.55, at: 0.05 }); },
      open:  function () { click({ f: 1800, t: 0.06, q: 0.5, g: 0.25 }); },
      back:  function () { click({ f: 1500, t: 0.04, q: 0.7, g: 0.3 }); },
      error: function () { tone({ f: 140, t: 0.12, type: 'sawtooth', g: 0.12 }); click({ f: 900, t: 0.03, g: 0.4 }); }
    }
  };

  var sound = {
    THEMES: Object.keys(THEMES),
    last: null,        // имя последнего звука (для тестов)
    count: 0,
    play: function (name, opts) {
      var st = HL.store;
      if (!st.get('sound') && !(opts && opts.force)) return false;
      var now = performance.now();
      if (lastAt[name] && now - lastAt[name] < (name === 'tick' ? 35 : 60)) return false; // защита от «пулемёта»
      lastAt[name] = now;
      sound.last = name; sound.count++;
      if (!ensure()) return false;
      master.gain.value = Math.pow((st.get('soundVolume') || 0) / 100, 1.6) * 1.4;
      var theme = THEMES[(opts && opts.theme) || st.get('soundTheme')] || THEMES.soft;
      try { (theme[name] || theme.tap)(); } catch (e) { return false; }
      return true;
    },
    unlock: function () { if (HL.store.get('sound')) ensure(); },
    /** Офлайн-рендер всех звуков стиля подряд (для прослушивания вне машины). → Promise<Float32Array> */
    renderPreview: function (themeName, sampleRate) {
      sampleRate = sampleRate || 44100;
      var names = ['tap', 'tick', 'tick', 'tick', 'on', 'off', 'open', 'back', 'error'];
      var off = new OfflineAudioContext(1, Math.ceil(sampleRate * names.length * 0.45), sampleRate);
      var saved = [ctx, master, noiseBuf];
      ctx = off; master = off.createGain(); master.gain.value = 0.9; master.connect(off.destination);
      var len = Math.floor(sampleRate * 0.25); noiseBuf = off.createBuffer(1, len, sampleRate);
      var d = noiseBuf.getChannelData(0); for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      var th = THEMES[themeName] || THEMES.soft;
      names.forEach(function (n, k) { base = 0.15 + k * 0.45 - (n === 'tick' && k > 1 ? (k - 1) * 0.3 : 0); th[n](); });
      base = 0; ctx = saved[0]; master = saved[1]; noiseBuf = saved[2];
      return off.startRendering().then(function (b) { return b.getChannelData(0); });
    }
  };

  /* ---------- Автоматические звуки нажатий ----------
   * Один делегированный обработчик на весь документ: модули ничего не знают о звуке.
   * Климат озвучивается отдельно (HL.app.climateCmd) — по фактическому изменению состояния. */
  var SKIP = '[data-a], [data-mode], [data-wheel], .fb-track, .sb-temp button, input, [data-nosound]';
  var NAV = '[data-go], [data-app], [data-launch], [data-sb=home], [data-sb=apps], [data-sb=climate], [data-sb=dvr]';
  function onClick(e) {
    var t = e.target.closest && e.target.closest('button, [data-go], [data-app], [data-launch], .w, label.btn, .swatch, [data-tab]');
    if (!t || t.closest(SKIP)) return;
    if (t.disabled || t.getAttribute('aria-disabled') === 'true') { sound.play('error'); return; }
    if (t.matches('[data-sb=back]')) return sound.play('back');
    if (t.matches('.sw')) return sound.play(t.classList.contains('on') ? 'off' : 'on');
    if (t.matches(NAV)) return sound.play('open');
    sound.play('tap');
  }
  document.addEventListener('pointerdown', sound.unlock, true);
  document.addEventListener('click', onClick, true);
  // отключённые кнопки не генерируют click — ловим нажатие на них отдельно
  document.addEventListener('pointerup', function (e) {
    var t = e.target.closest && e.target.closest('button[disabled]');
    if (t && !t.closest(SKIP)) sound.play('error');
  }, true);

  HL.sound = sound;
})(window.HL = window.HL || {});
