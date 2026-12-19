/* Мост к Android-оболочке (APK). В браузере работает в режиме «нет моста». */
(function (HL) {
  'use strict';
  var bridge = window.AndroidBridge || null; // внедряется из MainActivity через addJavascriptInterface

  var platform = {
    isAndroid: function () { return !!bridge; },
    info: function () {
      if (bridge && bridge.getPlatformInfo) { try { return JSON.parse(bridge.getPlatformInfo()); } catch (e) {} }
      return { platform: 'browser', ua: navigator.userAgent };
    },
    /** Запуск внешнего приложения: kind = navigation | music | phone | radio | video (см. HL.apps.KINDS). */
    launch: function (kind) {
      var K = (HL.apps && HL.apps.KINDS || {})[kind] || { key: kind === 'music' ? 'musicPackage' : 'navPackage', name: kind };
      var key = K.key;
      var pkg = HL.store.get(key);
      var apps = HL.apps;
      // приложение ещё не выбрано (или удалено) — предлагаем выбрать из установленных и сразу открываем
      // CarPlay: если приложение одно и очевидное — запоминаем и открываем сразу
      if (K.auto && apps && apps.available() && !(pkg && apps.find(pkg))) {
        var found = apps.autoPick(kind);
        if (found) { HL.store.set(K.key, found.pkg); apps.launch(found); return true; }
        // нет CarPlay-приложения — предлагаем установить AutoKit (выбрать вручную можно в Настройках)
        HL.installer.offerCarPlay();
        return true;
      }
      if (apps && apps.available() && !(pkg && apps.find(pkg))) {
        HL.modules.launcher.openPicker(kind, function (a) { apps.launch(a); });
        return false;
      }
      if (bridge && bridge.launchApp) {
        var ok = false;
        try { ok = bridge.launchApp(kind, pkg || ''); } catch (e) { ok = false; }
        if (!ok) HL.ui.toast('Не найдено приложение: ' + K.name.toLowerCase() + '. Выберите его в настройках.', 'warn');
        return ok;
      }
      HL.ui.toast(K.name + ': запуск приложений доступен в APK-версии', 'info');
      return false;
    },
    keepScreenOn: function (on) { if (bridge && bridge.keepScreenOn) bridge.keepScreenOn(!!on); }
  };
  HL.platform = platform;
})(window.HL = window.HL || {});
