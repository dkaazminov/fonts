/* Постоянное хранилище настроек (localStorage) с безопасным фолбэком в память. */
(function (HL) {
  'use strict';
  var KEY = 'hl.settings.v2';
  var mem = {};
  var ls = null;
  try { ls = window.localStorage; ls.setItem('__t', '1'); ls.removeItem('__t'); } catch (e) { ls = null; }

  // Правая колонка главного экрана. Температура ОЖ и напряжение по умолчанию скрыты:
  // на главном экране они появляются только как предупреждения (перегрев, слабый АКБ).
  var DEFAULT_LAYOUT = [
    { id: 'dvr', visible: true },
    { id: 'music', visible: true },
    { id: 'nav', visible: true },
    { id: 'climate', visible: false },
    { id: 'clock', visible: false },
    { id: 'coolant', visible: false },
    { id: 'voltage', visible: false },
    { id: 'conn', visible: false }
  ];

  var DEFAULTS = {
    demoMode: true,            // в этой версии всегда true
    hardwareMode: false,       // заблокировано до проверки совместимости
    layout: DEFAULT_LAYOUT,
    accent: 'ice',             // ice | amber | teal | red
    brightness: 100,           // 30..100, затемнение оверлеем (дешевле CSS filter)
    reduceMotion: false,
    sound: true,               // звуки нажатий
    soundVolume: 60,           // 0..100
    soundTheme: 'soft',        // soft | digital | mech
    speedSource: 'gps',        // gps (в APK — приёмник магнитолы) | demo
    steering: 'right',         // правый руль — JDM Harrier
    engine: '1MZ-FE',          // 1MZ-FE (3.0 V6) | 5S-FE (2.2 I4)
    carImage: null,            // dataURL пользовательского фото
    musicPackage: '',          // пакет Android-приложения музыки (пусто = системный выбор)
    navPackage: '',            // пакет навигации
    dvrSource: 'demo-front'
  };

  function load() {
    var raw = null;
    try { raw = ls ? ls.getItem(KEY) : mem[KEY]; } catch (e) {}
    var data = {};
    if (raw) { try { data = JSON.parse(raw) || {}; } catch (e) { data = {}; } }
    var out = {};
    Object.keys(DEFAULTS).forEach(function (k) { out[k] = (k in data) ? data[k] : clone(DEFAULTS[k]); });
    out.layout = normalizeLayout(out.layout);
    out.demoMode = true;       // защита: аппаратный режим нельзя включить через localStorage
    out.hardwareMode = false;
    return out;
  }
  function clone(v) { return v === null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v)); }

  /** Добавляет новые виджеты и убирает неизвестные — чтобы старые настройки не ломали интерфейс. */
  function normalizeLayout(layout) {
    if (!Array.isArray(layout)) return clone(DEFAULT_LAYOUT);
    var known = DEFAULT_LAYOUT.map(function (w) { return w.id; });
    var seen = {};
    var out = layout.filter(function (w) {
      var ok = w && known.indexOf(w.id) >= 0 && !seen[w.id];
      if (ok) seen[w.id] = true;
      return ok;
    }).map(function (w) { return { id: w.id, visible: !!w.visible }; });
    DEFAULT_LAYOUT.forEach(function (w) { if (!seen[w.id]) out.push(clone(w)); });
    return out;
  }

  var state = load();
  var store = new HL.Emitter();
  store.get = function (k) { return state[k]; };
  store.set = function (k, v) {
    if (k === 'demoMode' || k === 'hardwareMode') { console.warn('[store] режим меняется только через safety'); return; }
    state[k] = v;
    persist();
    store.emit('change', { key: k, value: v });
    store.emit('change:' + k, v);
  };
  store.all = function () { return clone(state); };
  store.defaults = function (k) { return clone(DEFAULTS[k]); };
  store.reset = function () {
    try { if (ls) ls.removeItem(KEY); else delete mem[KEY]; } catch (e) {}
    state = load();
    store.emit('reset');
  };
  function persist() {
    var s = JSON.stringify(state);
    try { if (ls) ls.setItem(KEY, s); else mem[KEY] = s; }
    catch (e) { console.warn('[store] не удалось сохранить (вероятно, фото слишком большое)', e); }
  }
  store.normalizeLayout = normalizeLayout;
  HL.store = store;
})(window.HL = window.HL || {});
