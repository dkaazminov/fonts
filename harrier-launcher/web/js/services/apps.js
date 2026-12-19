/* Установленные приложения Android (только в APK): список, иконки, запуск, избранное.
 * Список отдаёт MainActivity (AndroidBridge.getApps), иконки — по адресу /appicon/<пакет>/<активити>.png. */
(function (HL) {
  'use strict';

  // Известные приложения — для избранного по умолчанию (что найдётся на магнитоле)
  var POPULAR = [
    'ru.yandex.yandexnavi', 'ru.yandex.yandexmaps', 'ru.dublgis.dgismobile', 'com.google.android.apps.maps', 'com.waze',
    'ru.yandex.music', 'com.zvooq.openplay', 'com.uma.musicvk', 'com.spotify.music', 'com.google.android.youtube',
    'com.google.android.apps.youtube.music', 'com.android.chrome', 'com.android.settings'
  ];
  var NAV_HINT = /yandexnavi|yandexmaps|dgis|apps\.maps|waze|navitel|osmand|sygic|citymaps|maps\.me|here\.app|navigator/i;
  var NOT_APP = /av[-_ ]?in|avin|aux|radio|bluetooth|\.bt\b|dvr|camera|settings/i;
  var MUSIC_HINT = /music|zvooq|spotify|player|radio|audio|vkontakte|deezer/i;

  /** Кнопки быстрого запуска: какое приложение открывать и где хранится выбор. */
  var KINDS = {
    navigation: { key: 'navPackage', name: 'Навигация', gen: 'навигации', icon: 'nav', hint: NAV_HINT, strict: true },
    music: { key: 'musicPackage', name: 'Музыка', gen: 'музыки', icon: 'music', hint: MUSIC_HINT, strict: true },
    phone: { key: 'phonePackage', name: 'Телефон', gen: 'телефона', icon: 'phone', hint: /bt|bluetooth|phone|dial|call|contact|телефон/i },
    radio: { key: 'radioPackage', name: 'Радио', gen: 'радио', icon: 'radio', hint: /radio|\bfm\b|tuner|радио/i },
    // CarPlay / Android Auto: приложение прошивки или адаптера (ZLink, Carlink/AutoKit, TLink, EasyConnection…)
    carplay: { key: 'carplayPackage', name: 'CarPlay', gen: 'CarPlay', icon: 'carplay', auto: true,
      hint: /zlink|zjinnova|carlink|autokit|phonemirror|manstep|carplay|tlink|speedplay|easyconn|carbit|ecolink|smartlink|androidauto|projection|carplay|mirror/i },
    video: { key: 'videoPackage', name: 'Видео', gen: 'видео', icon: 'video', hint: /video|movie|vlc|mxtech|kinopoisk|ivi|okko|youtube|видео/i }
  };

  function Apps() {
    HL.Emitter.call(this);
    this.list = [];
    this.loaded = false;
  }
  Apps.prototype = Object.create(HL.Emitter.prototype);
  Apps.prototype.constructor = Apps;

  Apps.prototype.bridge = function () { var b = window.AndroidBridge; return b && b.getApps ? b : null; };
  Apps.prototype.available = function () { return !!this.bridge(); };

  /** Перечитать список (при каждом открытии меню — чтобы видеть новые и удалённые приложения). */
  Apps.prototype.load = function () {
    var b = this.bridge();
    if (!b) return this.list;
    var raw = [];
    try { raw = JSON.parse(b.getApps()) || []; } catch (e) { raw = []; }
    this.list = raw.map(function (a) { return { id: a.pkg + '/' + a.cls, pkg: a.pkg, cls: a.cls, label: a.label || a.pkg }; })
      .sort(function (x, y) { return x.label.localeCompare(y.label, 'ru', { sensitivity: 'base' }); });
    this.loaded = true;
    // AV-IN, радио и т. п. навигатором быть не могут — сбрасываем ошибочный выбор, спросим заново
    var nav = this.find(HL.store.get('navPackage'));
    if (nav && NOT_APP.test(nav.pkg + ' ' + nav.label)) HL.store.set('navPackage', '');
    this._ensureFavs();
    this.emit('change', this.list);
    return this.list;
  };
  Apps.prototype.all = function () { if (!this.loaded) this.load(); return this.list; };
  Apps.prototype.find = function (idOrPkg) {
    if (!idOrPkg) return null;
    var l = this.all();
    for (var i = 0; i < l.length; i++) if (l[i].id === idOrPkg) return l[i];
    for (i = 0; i < l.length; i++) if (l[i].pkg === idOrPkg) return l[i];
    return null;
  };
  Apps.prototype.iconUrl = function (a) {
    return '/appicon/' + encodeURIComponent(a.pkg) + '/' + encodeURIComponent(a.cls) + '.png';
  };
  /** Разметка иконки с запасной буквой, если картинка не загрузится. */
  Apps.prototype.iconHtml = function (a) {
    var letter = HL.util.esc((a.label || '?').trim().charAt(0).toUpperCase());
    return '<span class="app-ico real" data-letter="' + letter + '"><img src="' + this.iconUrl(a) + '" alt="" loading="lazy"></span>';
  };
  Apps.prototype.launch = function (a) {
    var b = this.bridge(); if (!b || !a) return false;
    var ok = false;
    try { ok = b.launchComponent ? b.launchComponent(a.pkg, a.cls) : b.launchApp('', a.pkg); } catch (e) { ok = false; }
    if (!ok) HL.ui.toast('Не удалось открыть «' + a.label + '»', 'error');
    return ok;
  };

  /* ---- избранное на главном экране ---- */
  Apps.prototype.favs = function () {
    var self = this;
    return (HL.store.get('favApps') || []).map(function (id) { return self.find(id); }).filter(Boolean);
  };
  Apps.prototype.isFav = function (a) { return (HL.store.get('favApps') || []).indexOf(a.id) >= 0; };
  Apps.prototype.toggleFav = function (a) {
    var f = (HL.store.get('favApps') || []).slice(), i = f.indexOf(a.id);
    if (i >= 0) f.splice(i, 1); else { if (f.length >= 6) f.shift(); f.push(a.id); }
    HL.store.set('favApps', f);
    return i < 0;
  };
  Apps.prototype._ensureFavs = function () {
    if (HL.store.get('favInit') || !this.list.length) return;
    var self = this, picked = [];
    POPULAR.forEach(function (p) { var a = self.find(p); if (a && picked.length < 6) picked.push(a.id); });
    HL.store.set('favApps', picked);
    HL.store.set('favInit', true);
  };

  /** Подсказка для выбора приложения музыки/навигации: подходящие — первыми. */
  Apps.prototype.suggest = function (kind) {
    var k = KINDS[kind] || KINDS.navigation, re = k.hint;
    var l = this.all().slice();
    var hit = function (a) { var t = a.pkg + ' ' + a.label; return re.test(t) && !(k.strict && NOT_APP.test(t)); };
    return l.filter(hit).concat(l.filter(function (a) { return !hit(a); }));
  };

  HL.apps = new Apps();
  HL.apps.KINDS = KINDS;
  /** Подходящее приложение для кнопки, найденное само (для CarPlay — без лишних вопросов). */
  Apps.prototype.autoPick = function (kind) {
    var k = KINDS[kind];
    if (!k || !k.hint) return null;
    var l = this.all().filter(function (a) { return k.hint.test(a.pkg + ' ' + a.label); });
    return l[0] || null;
  };
})(window.HL = window.HL || {});
