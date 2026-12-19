/* Совместимость со старым WebView магнитол (Chrome 70–83).
 *
 * 1. Свойство gap у flex-контейнеров появилось только в Chrome 84. Если его нет, все отступы
 *    между элементами схлопываются (время налезает на дату и т. п.). Здесь это проверяется,
 *    и для каждого flex-правила с gap из таблицы стилей добавляется замена на margin.
 * 2. Отмечаем <html class="old-webview">, чтобы при необходимости упростить тяжёлые эффекты. */
(function () {
  'use strict';
  function flexGapSupported() {
    var d = document.createElement('div');
    d.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
    d.appendChild(document.createElement('div'));
    d.appendChild(document.createElement('div'));
    document.documentElement.appendChild(d);
    var ok = d.scrollHeight === 1;
    d.parentNode.removeChild(d);
    return ok;
  }

  function polyfill() {
    var out = [];
    for (var i = 0; i < document.styleSheets.length; i++) {
      var rules;
      try { rules = document.styleSheets[i].cssRules; } catch (e) { continue; }
      collect(rules, '', out);
    }
    if (!out.length) return;
    var st = document.createElement('style');
    st.id = 'flex-gap-polyfill';
    st.textContent = out.join('\n');
    document.head.appendChild(st);
  }

  function collect(rules, media, out) {
    for (var j = 0; j < rules.length; j++) {
      var r = rules[j];
      if (r.type === 4) { collect(r.cssRules, r.media.mediaText, out); continue; } // @media
      if (r.type !== 1 || !r.style) continue;
      var s = r.style, disp = s.display;
      if (disp !== 'flex' && disp !== 'inline-flex') continue;
      var col = s.columnGap || s.getPropertyValue('column-gap') || s.getPropertyValue('gap');
      var row = s.rowGap || s.getPropertyValue('row-gap') || col;
      col = (col || '').split(' ').pop(); row = (row || '').split(' ')[0];
      if (!col || col === 'normal' || col === '0px' || col === '0') continue;
      var vertical = /column/.test(s.flexDirection || '');
      var sel = r.selectorText.split(',').map(function (x) { return x.trim() + ' > * + *'; }).join(', ');
      var css = vertical ? sel + ' { margin-top: ' + row + '; }' : sel + ' { margin-left: ' + col + '; }';
      out.push(media ? '@media ' + media + ' { ' + css + ' }' : css);
    }
  }

  window.__compat = { polyfill: polyfill, flexGap: flexGapSupported };
  try {
    if (!flexGapSupported()) {
      document.documentElement.className += ' old-webview no-flexgap';
      polyfill();
    }
  } catch (e) { /* без полифила интерфейс всё равно работает */ }
})();
