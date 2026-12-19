/* Экран климат-контроля в стиле Jetour T2: верхний ряд переключателей,
 * «колёса» температуры и вентилятора по бокам, объёмная схема салона
 * со светящимися потоками воздуха, внизу — режимы обдува и шкала вентилятора.
 * Harrier 1-го поколения — однозонный климат, поэтому температура одна. */
(function (HL) {
  'use strict';
  var U = HL.util, CA;
  var MODE_ICON = { face: 'face', bilevel: 'bilevel', feet: 'feet', feetdef: 'feetdef', def: 'defrost' };

  /* ---------- схема салона (SVG, вид с заднего сиденья) ---------- */
  function cabinSvg(rhd) {
    var wx = rhd ? 548 : 252;                       // центр руля
    var beams = '';
    // поток на лицо: от дефлекторов к подголовникам
    [[130, 222, 205, 300], [322, 216, 235, 292], [478, 216, 565, 292], [670, 222, 595, 300]].forEach(function (b, i) {
      var dx = b[2] - b[0];
      beams += '<path class="beam" data-z="face" fill="url(#bmV)" d="M' + (b[0] - 22) + ' ' + b[1] + ' L' + (b[0] + 22) + ' ' + b[1] +
        ' L' + (b[2] + 46 + dx * .1) + ' ' + b[3] + ' L' + (b[2] - 46 + dx * .1) + ' ' + (b[3] + 8) + ' Z"/>' +
        '<path class="beam" data-z="face" stroke="url(#bmV)" stroke-width="2" fill="none" d="M' + b[0] + ' ' + b[1] + ' Q ' + (b[0] + dx * .4) + ' ' + (b[1] + 40) + ' ' + b[2] + ' ' + (b[3] + 4) + '"/>';
    });
    // поток в ноги: из-под панели вниз
    [[200, 250, 170, 400], [600, 250, 630, 400]].forEach(function (b) {
      beams += '<path class="beam" data-z="feet" fill="url(#bmV)" d="M' + (b[0] - 55) + ' ' + b[1] + ' L' + (b[0] + 55) + ' ' + b[1] +
        ' L' + (b[2] + 80) + ' ' + b[3] + ' L' + (b[2] - 80) + ' ' + b[3] + ' Z"/>';
    });
    // обдув стекла: от панели вверх по лобовому стеклу
    beams += '<path class="beam" data-z="glass" fill="url(#bmUp)" d="M150 152 Q400 130 650 152 L612 38 Q400 18 188 38 Z"/>';
    [220, 310, 400, 490, 580].forEach(function (x) {
      beams += '<path class="beam" data-z="glass" stroke="url(#bmUp)" stroke-width="2" fill="none" d="M' + x + ' 148 L' + (400 + (x - 400) * 1.08) + ' 40"/>';
    });

    return '<svg viewBox="0 0 800 420" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs>' +
      '<radialGradient id="cvBg" cx="50%" cy="50%" r="50%"><stop offset="0" style="stop-color:#11243a"/><stop offset=".55" style="stop-color:#060b12"/><stop offset=".92" style="stop-color:#000"/></radialGradient>' +
      '<linearGradient id="cvGlass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:#0d1824"/><stop offset="1" style="stop-color:#16273a"/></linearGradient>' +
      '<linearGradient id="cvDash" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:#3a4048"/><stop offset=".25" style="stop-color:#22262c"/><stop offset="1" style="stop-color:#111316"/></linearGradient>' +
      '<linearGradient id="cvSeat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:#2a2f36"/><stop offset="1" style="stop-color:#0c0e11"/></linearGradient>' +
      '<linearGradient id="cvCons" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:#1c2026"/><stop offset="1" style="stop-color:#08090b"/></linearGradient>' +
      '<linearGradient id="bmV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--beam);stop-opacity:.75"/><stop offset="1" style="stop-color:var(--beam);stop-opacity:0"/></linearGradient>' +
      '<linearGradient id="bmUp" x1="0" y1="1" x2="0" y2="0"><stop offset="0" style="stop-color:var(--beam);stop-opacity:.6"/><stop offset="1" style="stop-color:var(--beam);stop-opacity:0"/></linearGradient>' +
      '<radialGradient id="cvScr"><stop offset="0" style="stop-color:rgba(var(--accent-rgb),.35)"/><stop offset="1" style="stop-color:rgba(var(--accent-rgb),0)"/></radialGradient>' +
      '</defs>' +
      '<rect width="800" height="420" fill="url(#cvBg)"/>' +
      // лобовое стекло и стойки
      '<path d="M190 30 Q400 6 610 30 L700 152 Q400 132 100 152 Z" fill="url(#cvGlass)"/>' +
      '<path d="M250 40 L330 40 L230 140 L170 142 Z" fill="rgba(255,255,255,.025)"/>' +
      '<path d="M120 0 L190 30 L100 152 L40 175 L40 0 Z" fill="#000"/><path d="M680 0 L610 30 L700 152 L760 175 L760 0 Z" fill="#000"/>' +
      '<path d="M120 0 Q400 -10 680 0 L610 30 Q400 6 190 30 Z" fill="#000"/>' +
      // панель приборов
      '<path d="M60 160 Q400 128 740 160 L752 210 Q400 188 48 210 Z" fill="url(#cvDash)"/>' +
      '<path d="M60 160 Q400 128 740 160" stroke="rgba(255,255,255,.18)" stroke-width="1.5" fill="none"/>' +
      '<path d="M48 210 Q400 188 752 210 L742 252 Q400 236 58 252 Z" fill="#101215"/>' +
      '<path d="M48 210 Q400 188 752 210" stroke="rgba(var(--accent-rgb),.35)" stroke-width="1.2" fill="none"/>' +
      // козырёк щитка приборов
      '<path d="M' + (wx - 85) + ' 168 Q' + wx + ' 140 ' + (wx + 85) + ' 168 L' + (wx + 80) + ' 196 Q' + wx + ' 178 ' + (wx - 80) + ' 196 Z" fill="#191c20"/>' +
      // экран магнитолы
      '<ellipse cx="400" cy="178" rx="110" ry="46" fill="url(#cvScr)"/>' +
      '<rect x="344" y="146" width="112" height="62" rx="7" fill="#05070a" stroke="rgba(var(--accent-rgb),.55)" stroke-width="1.5"/>' +
      '<rect x="352" y="154" width="96" height="46" rx="4" fill="rgba(var(--accent-rgb),.08)"/>' +
      // дефлекторы
      [[95, 213, 70], [300, 208, 44], [456, 208, 44], [635, 213, 70]].map(function (v) {
        return '<rect x="' + v[0] + '" y="' + v[1] + '" width="' + v[2] + '" height="18" rx="6" fill="#040506" stroke="#3a4049" stroke-width="1.2"/>' +
          '<path d="M' + (v[0] + 6) + ' ' + (v[1] + 6) + ' h' + (v[2] - 12) + ' M' + (v[0] + 6) + ' ' + (v[1] + 12) + ' h' + (v[2] - 12) + '" stroke="#262a30" stroke-width="1.5"/>';
      }).join('') +
      // центральная консоль
      '<path d="M342 252 L458 252 L500 420 L300 420 Z" fill="url(#cvCons)"/>' +
      '<rect x="362" y="268" width="76" height="22" rx="5" fill="#0a0c0e" stroke="#2a2f35"/>' +
      '<rect x="391" y="318" width="18" height="40" rx="9" fill="#23272d"/><circle cx="400" cy="314" r="12" fill="#2d3239"/>' +
      beams +
      // руль
      '<g fill="none" stroke-linecap="round"><ellipse cx="' + wx + '" cy="292" rx="80" ry="70" stroke="#2c3138" stroke-width="15"/>' +
      '<ellipse cx="' + wx + '" cy="292" rx="80" ry="70" stroke="rgba(255,255,255,.07)" stroke-width="2"/>' +
      '<path d="M' + (wx - 74) + ' 300 Q' + wx + ' 280 ' + (wx + 74) + ' 300 M' + wx + ' 300 L' + wx + ' 358" stroke="#2c3138" stroke-width="13"/></g>' +
      '<ellipse cx="' + wx + '" cy="296" rx="26" ry="22" fill="#171a1e" stroke="#2f343b" stroke-width="2"/>' +
      // передние сиденья (спинки и подголовники)
      seat(rhd ? 190 : 610, rhd ? 1 : 0) + seat(rhd ? 610 : 190, rhd ? 0 : 1) +
      '</svg>';
  }
  function seat(cx, passenger) {
    return '<g>' +
      '<rect x="' + (cx - 46) + '" y="262" width="92" height="56" rx="24" fill="url(#cvSeat)"/>' +
      '<rect x="' + (cx - 10) + '" y="312" width="6" height="22" fill="#15181b"/><rect x="' + (cx + 4) + '" y="312" width="6" height="22" fill="#15181b"/>' +
      '<path d="M' + (cx - 100) + ' 420 L' + (cx - 92) + ' 352 Q' + (cx - 86) + ' 330 ' + (cx - 60) + ' 330 L' + (cx + 60) + ' 330 Q' + (cx + 86) + ' 330 ' + (cx + 92) + ' 352 L' + (cx + 100) + ' 420 Z" fill="url(#cvSeat)"/>' +
      '<path d="M' + (cx - 60) + ' 331 L' + (cx + 60) + ' 331" stroke="rgba(255,255,255,.08)" stroke-width="2"/>' +
      '</g>';
  }

  /* ---------- «колесо» значений: тап сверху/снизу или вертикальный свайп ---------- */
  function wheel(el, onStep) {
    var startY = null, acc = 0;
    el.addEventListener('pointerdown', function (e) { startY = e.clientY; acc = 0; });
    el.addEventListener('pointermove', function (e) {
      if (startY === null) return;
      var d = startY - e.clientY, step = 28;
      while (d - acc >= step) { acc += step; onStep(1); el.__dragged = true; }
      while (acc - d >= step) { acc -= step; onStep(-1); el.__dragged = true; }
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { el.addEventListener(ev, function () { startY = null; }); });
    el.addEventListener('click', function (e) {
      if (el.__dragged) { el.__dragged = false; return; }
      var s = e.target.closest('[data-w]');
      if (s) onStep(+s.getAttribute('data-w'));
    });
  }

  /* ---------- рабочий режим (APK): климат с CAN-декодера, только чтение ---------- */
  var live = {
    init: function (el) {
      var self = this, c = HL.app.climate;
      this.el = el; this.c = c;
      el.innerHTML =
        '<div class="clr">' +
          '<div class="clr-main">' +
            '<div class="clr-zone">' +
              '<span class="clr-lbl">Климат-контроль</span>' +
              '<span class="clr-t" data-t="L">--</span>' +
              '<div class="clr-chips">' +
                '<span class="clr-chip" data-k="power">' + U.icon('power') + '<span data-c="pw">Вкл</span></span>' +
                '<span class="clr-chip" data-k="auto"><b>AUTO</b></span>' +
                '<span class="clr-chip" data-k="ac">' + U.icon('snow') + 'A/C</span>' +
                '<span class="clr-chip warm" data-k="maxDef">' + U.icon('defrost') + 'MAX</span>' +
                '<span class="clr-chip warm" data-k="rearDefog">' + U.icon('rear') + 'Заднее</span>' +
                '<span class="clr-chip" data-k="recirc"><svg class="ico"><use href="#i-recirc"/></svg><span data-c="recirc">Салон</span></span>' +
              '</div>' +
            '</div>' +
            '<div class="cv clr-cv" data-c="visual"><div class="cv-svg"></div><div class="clr-glow"></div></div>' +
          '</div>' +
          '<div class="clr-bottom">' +
            '<div class="modes" data-c="modes">' + HL.ClimateAdapter.MODES.map(function (m) {
              return '<span data-m="' + m + '" title="' + HL.ClimateAdapter.MODE_NAMES[m] + '">' + U.icon(MODE_ICON[m]) + '</span>';
            }).join('') + '</div>' +
            '<span class="clr-mode" data-c="mode"></span>' +
            '<div class="fanbar" data-c="fanbar"><span class="fb-ico">' + U.icon('fan') + '</span>' +
              '<div class="fb-track">' + [1, 2, 3, 4, 5, 6, 7].map(function (i) { return '<i data-lvl="' + i + '"></i>'; }).join('') + '</div>' +
              '<span class="fb-val" data-c="fanv"></span></div>' +
          '</div>' +
          '<div class="clr-note" data-c="note"></div>' +
          '<div class="clr-setup" data-c="setup"></div>' +
          '<div class="clr-diag" data-c="diag"><div class="cd-h"><b>Что видит служба</b><span>покрутите ручку температуры</span>' +
            '<button class="btn sm" data-do="diagClose">Закрыть</button></div><pre></pre></div>' +
        '</div>';
      U.$('.cv-svg', el).innerHTML = cabinSvg(HL.store.get('steering') !== 'left');
      U.on(el, '[data-do]', function (e, b) {
        var a = b.getAttribute('data-do');
        if (a === 'access') { if (!c.openAccess()) HL.ui.toast('Не удалось открыть настройки. Откройте вручную: Настройки → Спец. возможности.', 'error'); }
        else if (a === 'update') HL.app.go('settings');
        else if (a === 'diag') self.toggleDiag(true);
        else if (a === 'diagClose') self.toggleDiag(false);
      });
      c.on('state', function (s) { self.render(s); });
      c.on('access', function () { self.render(c.getState()); });
      setInterval(function () { if (HL.app.current === 'climate') self.renderNote(c.getState()); }, 5000);
      this.render(c.getState());
    },
    show: function () { this.c.refresh(); },
    render: function (s) {
      var el = this.el, c = this.c;
      ['L'].forEach(function (z) {   // Harrier 1-го поколения — одна зона, одна температура
        var v = s['temp' + z], t = HL.ClimateAdapter.formatTemp(v), n = U.$('[data-t=' + z + ']', el);
        var html = t + (t === 'LO' || t === 'HI' || t === '--' ? '' : '<small>°C</small>');
        if (n.__h !== html) { n.innerHTML = html; n.__h = html; }
      });
      // показываем только то, что прошивка отдаёт; неизвестное (null) скрыто, а не выдумано
      // DUAL не показываем: у Harrier одна зона
      ['power', 'auto', 'ac', 'maxDef', 'rearDefog', 'recirc'].forEach(function (k) {
        var chip = U.$('[data-k=' + k + ']', el);
        chip.classList.toggle('on', s[k] === true);
        chip.classList.toggle('unknown', s[k] === null || s[k] === undefined);
      });
      U.$('[data-k=power]', el).classList.toggle('unknown', !s.ok);
      U.setText(U.$('[data-c=pw]', el), s.power === false ? 'Выкл' : 'Вкл');
      U.$('[data-k=recirc] use', el).setAttribute('href', s.recirc === false ? '#i-fresh' : '#i-recirc');
      U.setText(U.$('[data-c=recirc]', el), s.recirc === false ? 'Улица' : 'Салон');
      // два режима забора воздуха — оба «горят», меняются значок и подпись
      U.$('[data-k=recirc]', el).classList.toggle('on', s.recirc === true || s.recirc === false);
      // режим обдува и вентилятор
      U.$$('[data-c=modes] [data-m]', el).forEach(function (m) { m.classList.toggle('on', m.getAttribute('data-m') === s.mode); });
      U.$('[data-c=modes]', el).classList.toggle('unknown', !s.mode);
      U.setText(U.$('[data-c=mode]', el), s.mode ? HL.ClimateAdapter.MODE_NAMES[s.mode] : '');
      var fb = U.$('[data-c=fanbar]', el);
      fb.classList.toggle('unknown', s.fan === null);
      U.$$('[data-lvl]', fb).forEach(function (b, i) { b.classList.toggle('on', s.fan !== null && i < s.fan); });
      U.setText(U.$('[data-c=fanv]', el), s.fan === null ? '' : s.fan + '/7');
      U.$('.clr', el).classList.toggle('off', s.ok && s.power === false);
      var vis0 = U.$('[data-c=visual]', el), z = HL.ClimateAdapter.zones(s.mode || '');
      U.$$('.beam', vis0).forEach(function (p) { p.classList.toggle('on', !!s.mode && s.power !== false && z[p.getAttribute('data-z')]); });
      vis0.style.setProperty('--beam', s.temp > 24 ? '#ff8a3d' : (s.temp >= 21.5 ? '#9fd8ff' : '#4fb8ff'));
      // цвет подсветки салона по температуре (холодно — голубой, тепло — оранжевый)
      var t = s.temp, vis = U.$('[data-c=visual]', el);
      vis.style.setProperty('--clglow', t === null ? 'transparent' : (t > 24 ? 'rgba(255,138,61,.28)' : (t >= 21 ? 'rgba(159,216,255,.22)' : 'rgba(79,184,255,.3)')));
      U.$('.clr', el).classList.toggle('nodata', !s.ok);
      this.renderNote(s);
      this.renderSetup(s, c.access);
    },
    renderNote: function () {},   // без служебных надписей на экране
    /** «Что видит служба»: события и окна, которые видит ClimateReader. Обновляется раз в секунду. */
    toggleDiag: function (on) {
      var self = this, b = window.AndroidBridge, box = U.$('[data-c=diag]', this.el);
      clearInterval(this._diagT); this._diagT = null;
      box.classList.toggle('open', !!on);
      if (!on || !b || !b.climateDiag) { if (on) box.querySelector('pre').textContent = 'Нужна версия приложения 0.9.1: Настройки → Обновления.'; return; }
      function upd() {
        var d = {}; try { d = JSON.parse(b.climateDiag() || '{}'); } catch (e) { /* пусто */ }
        box.querySelector('pre').textContent =
          (d.syu ? 'CAN НАПРЯМУЮ (com.syu.ms): ' + d.syu.status +
            '\n\nИЗМЕНЕНИЯ — нажимайте по одной кнопке (новые сверху):\n' + ((d.syu.changes || []).join('\n') || '— пока ничего не менялось —') +
            '\n\nНЕНУЛЕВЫЕ ЗНАЧЕНИЯ' + (d.syu.zeros ? ' (ещё ' + d.syu.zeros + ' кодов = 0)' : '') + ':\n' +
            ((d.syu.codes || []).join('\n') || '— данных нет —') + '\n\n' : '') +
          'Служба: ' + (d.running ? 'работает' : 'НЕ запущена — выключите и включите её в «Спец. возможностях»') + ' · панель климата: ' + (d.found ? 'найдена (' + d.learned + ')' : 'не найдена') +
          '\n\nСОБЫТИЯ (новые сверху):\n' + ((d.events || []).join('\n') || '— нет —') +
          '\n\nОКНА НА ЭКРАНЕ:\n' + ((d.windows || []).join('\n') || '— нет —');
      }
      upd(); this._diagT = setInterval(function () { if (HL.app.current !== 'climate') self.toggleDiag(false); else upd(); }, 1000);
    },
    renderSetup: function (s, access) {
      var box = U.$('[data-c=setup]', this.el), html = '';
      if (access === 'unsupported') {
        html = '<h3>Нужна новая версия приложения</h3><p>Чтение климата с CAN появилось в версии 0.6.0. Установите её: Настройки → Обновления → «Установить».</p>' +
          '<button class="btn primary" data-do="update">Открыть обновления</button>';
      } else if (access === 'off') {
        html = '<h3>Включите климат с CAN</h3>' +
          '<ol><li>Нажмите «Открыть настройки».</li><li>Найдите <b>Harrier: климат с CAN</b> (иногда в разделе «Скачанные приложения» или «Службы»).</li><li>Включите и подтвердите.</li></ol>' +
          '<p class="muted">Только чтение: лаунчер видит цифры на штатной панели климата и ничего не нажимает.</p>' +
          '<button class="btn primary" data-do="access">Открыть настройки</button>';
      } else if (access === 'starting' && !s.ok) {
        // отмечена включённой, но Android её не запустил (часто после обновления приложения)
        html = '<h3>Перезапустите службу климата</h3>' +
          '<ol><li>Нажмите «Открыть настройки».</li><li>Выключите <b>Harrier: климат с CAN</b>.</li><li>Включите снова и нажмите ОК.</li></ol>' +
          '<p class="muted">Служба отмечена включённой, но Android её не запустил — так бывает после обновления приложения. Если не поможет — перезагрузите магнитолу.</p>' +
          '<button class="btn primary" data-do="access">Открыть настройки</button> <button class="btn" data-do="diag">Что видит служба</button>';
      } else if (!s.ok) {
        html = '<h3>Покрутите ручку температуры</h3><p>Появится штатная панель климата, и значения перейдут сюда. ' +
          'В настройках Canbus магнитолы всплывающее окно климата должно быть включено.</p>' +
          '<p class="muted">Панель появляется, а здесь пусто? Откройте «Что видит служба», покрутите ручку и сфотографируйте экран.</p>' +
          '<button class="btn" data-do="diag">Что видит служба</button>';
      }
      box.innerHTML = html;
      box.classList.toggle('open', !!html);
    }
  };

  var mod = {
    init: function (el) {
      if (HL.LIVE) { this.live = true; live.init(el); return; }
      CA = HL.ClimateAdapter;
      var self = this, c = HL.app.climate;
      this.el = el;
      el.innerHTML =
        '<div class="cl">' +
          '<div class="cl-top">' +
            '<button class="tbtn" data-a="power">' + U.icon('power') + 'Климат</button>' +
            '<button class="tbtn" data-a="auto"><b style="font-size:.8rem;letter-spacing:.04em">AUTO</b></button>' +
            '<button class="tbtn" data-a="ac">' + U.icon('snow') + 'A/C</button>' +
            '<button class="tbtn" data-a="recirc"><svg class="ico"><use href="#i-recirc"/></svg><span data-recirc>Рециркуляция</span></button>' +
            '<button class="tbtn" data-a="frontDefrost">' + U.icon('defrost') + 'Лобовое</button>' +
            '<button class="tbtn" data-a="rearDefog">' + U.icon('rear') + '<span data-rear>Заднее</span></button>' +
          '</div>' +
          '<div class="cl-main">' +
            '<div class="wheel" data-wheel="temp">' +
              '<button class="tri up" data-w="1" aria-label="Теплее"><i></i></button>' +
              '<span class="wv" data-w="1" data-tv="up"></span>' +
              '<span class="wv main" data-tv="cur"></span>' +
              '<span class="wv" data-w="-1" data-tv="dn"></span>' +
              '<button class="tri dn" data-w="-1" aria-label="Холоднее"><i></i></button>' +
              '<span class="wl" data-c="cabin"></span>' +
            '</div>' +
            '<div class="cv" data-c="visual"><div class="cv-svg"></div><div class="cv-note">Виртуальный климат · DEMO · команды в автомобиль не отправляются</div></div>' +
            '<div class="wheel" data-wheel="fan">' +
              '<button class="tri up" data-w="1" aria-label="Сильнее" style="opacity:.5"><i style="border-bottom-color:#c5c9cf"></i></button>' +
              '<span class="wv" data-w="1" data-fv="up"></span>' +
              '<span class="wv main" data-fv="cur"></span>' +
              '<span class="wv" data-w="-1" data-fv="dn"></span>' +
              '<button class="tri dn" data-w="-1" aria-label="Слабее" style="opacity:.5"><i style="border-top-color:#c5c9cf"></i></button>' +
              '<span class="wl" data-c="fanl">Вентилятор</span>' +
            '</div>' +
          '</div>' +
          '<div class="cl-bottom">' +
            '<div class="modes">' + CA.MODES.map(function (m) {
              return '<button data-mode="' + m + '" aria-label="' + CA.MODE_NAMES[m] + '">' + U.icon(MODE_ICON[m]) + '</button>';
            }).join('') + '</div>' +
            '<span class="muted" style="font-size:.74rem;min-width:7rem" data-c="mode"></span>' +
            '<div class="fanbar"><span class="fb-ico" data-c="fanico">' + U.icon('fan') + '</span>' +
              '<div class="fb-track" data-c="track">' + [1, 2, 3, 4, 5, 6, 7].map(function (i) { return '<i data-lvl="' + i + '"></i>'; }).join('') + '</div>' +
              '<span class="fb-val" data-c="fanv"></span></div>' +
          '</div>' +
        '</div>';
      this.drawVisual();
      U.on(el, '[data-a]', function (e, b) { HL.app.climateCmd(c.toggle(b.getAttribute('data-a'))); });
      U.on(el, '[data-mode]', function (e, b) { HL.app.climateCmd(c.setMode(b.getAttribute('data-mode'))); });
      wheel(U.$('[data-wheel=temp]', el), function (d) { HL.app.climateCmd(c.stepTemp(d)); });
      wheel(U.$('[data-wheel=fan]', el), function (d) { HL.app.climateCmd(c.stepFan(d)); });
      // шкала вентилятора: тап или протяжка пальцем
      var track = U.$('[data-c=track]', el);
      function fromX(x) {
        var r = track.getBoundingClientRect();
        HL.app.climateCmd(c.setFan(Math.ceil(U.clamp((x - r.left) / r.width, 0.01, 1) * 7)));
      }
      var dragging = false;
      track.addEventListener('pointerdown', function (e) { dragging = true; fromX(e.clientX); });
      track.addEventListener('pointermove', function (e) { if (dragging) fromX(e.clientX); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { track.addEventListener(ev, function () { dragging = false; }); });

      c.on('state', function (s) { self.render(s); });
      c.on('tick', function (s) { self.renderTick(s); });
      HL.store.on('change:steering', function () { self.drawVisual(); self.render(c.getState()); });
      this.render(c.getState());
    },
    show: function () { if (this.live) live.show(); },
    openDiag: function () { if (this.live) live.toggleDiag(true); },
    drawVisual: function () { U.$('.cv-svg', this.el).innerHTML = cabinSvg(HL.store.get('steering') !== 'left'); },
    render: function (s) {
      var el = this.el;
      U.toggleClass(U.$('.cl', el), 'off', !s.power);
      var on = { power: s.power, auto: s.power && s.auto, ac: s.power && s.ac, recirc: s.recirc,
                 frontDefrost: s.power && s.mode === 'def', rearDefog: s.rearDefog };
      Object.keys(on).forEach(function (k) { U.toggleClass(U.$('[data-a=' + k + ']', el), 'on', on[k]); });
      U.toggleClass(U.$('[data-a=frontDefrost]', el), 'warm', on.frontDefrost);
      U.toggleClass(U.$('[data-a=rearDefog]', el), 'warm', s.rearDefog);
      U.$('[data-a=recirc] use', el).setAttribute('href', s.recirc ? '#i-recirc' : '#i-fresh');
      U.setText(U.$('[data-recirc]', el), s.recirc ? 'Рециркуляция' : 'Свежий воздух');
      U.$$('[data-mode]', el).forEach(function (b) { b.classList.toggle('on', s.power && b.getAttribute('data-mode') === s.mode); });
      U.setText(U.$('[data-c=mode]', el), s.power ? CA.MODE_NAMES[s.mode] : 'Климат выключен');

      // колесо температуры
      var f = function (t) { var x = CA.formatTemp(t); return x; };
      var cur = f(s.temp);
      var main = U.$('[data-tv=cur]', el), html = cur + (cur === 'LO' || cur === 'HI' ? '' : '<small>°C</small>');
      if (main.__h !== html) { main.innerHTML = html; main.__h = html; }
      U.setText(U.$('[data-tv=up]', el), s.temp < CA.T_MAX ? f(s.temp + 0.5) : '');
      U.setText(U.$('[data-tv=dn]', el), s.temp > CA.T_MIN ? f(s.temp - 0.5) : '');
      // колесо вентилятора
      U.setText(U.$('[data-fv=cur]', el), s.power ? String(s.fan) : 'OFF');
      U.setText(U.$('[data-fv=up]', el), s.power && s.fan < 7 ? String(s.fan + 1) : '');
      U.setText(U.$('[data-fv=dn]', el), s.power && s.fan > 1 ? String(s.fan - 1) : '');
      U.setText(U.$('[data-c=fanl]', el), s.power && s.auto ? 'Вентилятор · AUTO' : 'Вентилятор');
      U.$$('[data-lvl]', el).forEach(function (b, i) { b.classList.toggle('on', s.power && i < s.fan); });
      U.setText(U.$('[data-c=fanv]', el), s.power ? s.fan + '/7' : '—');
      var ico = U.$('[data-c=fanico]', el);
      ico.classList.toggle('spin', s.power);
      ico.style.setProperty('--fan-dur', (2.2 - s.fan * 0.25).toFixed(2) + 's');

      // потоки воздуха: цвет по уставке (холодный — голубой, тёплый — оранжевый)
      var vis = U.$('[data-c=visual]', el), z = CA.zones(s.mode);
      vis.classList.toggle('off', !s.power);
      vis.style.setProperty('--beam', s.temp > 24 ? '#ff8a3d' : (s.temp >= 21.5 ? '#9fd8ff' : '#4fb8ff'));
      U.$$('.beam', vis).forEach(function (p) { p.classList.toggle('on', s.power && z[p.getAttribute('data-z')]); });
      this.renderTick(s);
    },
    renderTick: function (s) {
      U.setText(U.$('[data-c=cabin]', this.el), 'Салон ' + (s.cabin === null ? '--' : s.cabin.toFixed(1).replace('.', ',')) + '° · DEMO');
      var left = s.rearDefogLeft;
      U.setText(U.$('[data-rear]', this.el), s.rearDefog ? 'Заднее ' + Math.floor(left / 60) + ':' + U.pad(Math.floor(left % 60)) : 'Заднее');
    }
  };
  HL.modules = HL.modules || {};
  HL.modules.climate = mod;
})(window.HL = window.HL || {});
