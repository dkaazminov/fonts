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
    /** Запуск внешнего приложения: kind = 'music' | 'navigation'. */
    launch: function (kind) {
      var key = kind === 'music' ? 'musicPackage' : 'navPackage';
      var pkg = HL.store.get(key);
      var apps = HL.apps;
      // приложение ещё не выбрано (или удалено) — предлагаем выбрать из установленных и сразу открываем
      if (apps && apps.available() && !(pkg && apps.find(pkg))) {
        HL.modules.launcher.openPicker(kind, function (a) { apps.launch(a); });
        return false;
      }
      if (bridge && bridge.launchApp) {
        var ok = false;
        try { ok = bridge.launchApp(kind, pkg || ''); } catch (e) { ok = false; }
        if (!ok) HL.ui.toast('Не найдено приложение: ' + (kind === 'music' ? 'музыка' : 'навигация') + '. Выберите его в настройках.', 'warn');
        return ok;
      }
      HL.ui.toast((kind === 'music' ? 'Музыка' : 'Навигация') + ': запуск приложений доступен в APK-версии', 'info');
      return false;
    },
    keepScreenOn: function (on) { if (bridge && bridge.keepScreenOn) bridge.keepScreenOn(!!on); }
  };
  HL.platform = platform;
})(window.HL = window.HL || {});
