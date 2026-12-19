/* Установка приложений по ссылке (APK): AutoKit для CarPlay или любой APK, например релиз с GitHub.
   Качает и открывает системный установщик сама Android-часть (ApkInstaller.java):
   пользователь всегда сам подтверждает установку кнопкой «Установить». */
(function (HL) {
  'use strict';
  var inst = {
    /** Официальный адрес AutoKit из FAQ Carlinkit (производитель даёт его только по http). */
    AUTOKIT: { url: 'http://121.40.123.198:8080/autokit/autokit.apk', name: 'AutoKit' },
    state: { state: 'idle', pct: 0 },
    bridge: function () { var b = window.AndroidBridge; return b && b.installApk ? b : null; },
    available: function () { return !!this.bridge(); },
    status: function () {
      var b = this.bridge(); if (!b) return this.state;
      try { this.state = JSON.parse(b.installStatus() || '{}'); } catch (e) { /* пусто */ }
      return this.state;
    },
    busy: function () { return this.state.state === 'downloading'; },
    text: function (st) {
      st = st || this.state;
      if (st.state === 'downloading') return 'Загрузка «' + st.name + '»… ' + (st.pct ? st.pct + '%' : '');
      if (st.state === 'installer') return 'Скачано — нажмите «Установить» в окне Android';
      if (st.state === 'error') return 'Ошибка: ' + st.error;
      return st.allowed === false ? 'Нужно разрешение «Установка неизвестных приложений»' : 'Готово к установке';
    },
    /** → true, если загрузка началась. */
    install: function (url, name) {
      var b = this.bridge(), self = this;
      if (!b) { HL.ui.toast('Установщик появится после обновления приложения до 0.9.0: Настройки → Обновления', 'warn'); return false; }
      if (this.busy()) { HL.ui.toast('Уже идёт загрузка', 'info'); return false; }
      if (this.status().allowed === false) {
        HL.ui.confirm({ title: 'Разрешить установку приложений?', text: 'Android попросит разрешить Harrier Launcher устанавливать приложения. Включите переключатель, вернитесь «Назад» и нажмите «Установить» ещё раз.', ok: 'Открыть настройку' })
          .then(function (ok) { if (ok) b.openInstallPermission(); });
        return false;
      }
      var ok = false;
      try { ok = b.installApk(url, name || ''); } catch (e) { ok = false; }
      if (ok) { self.state = { state: 'downloading', name: name, pct: 0 }; HL.ui.toast('Загрузка «' + (name || 'приложения') + '»…', 'info'); }
      return ok;
    },
    installAutoKit: function () { return this.install(this.AUTOKIT.url, this.AUTOKIT.name); },
    /** Предложение, когда CarPlay-приложения нет на магнитоле. */
    offerCarPlay: function () {
      var self = this;
      return HL.ui.confirm({
        title: 'CarPlay не установлен',
        text: 'CarPlay на магнитоле работает через USB-адаптер Carlinkit (продаётся отдельно) и приложение AutoKit. ' +
          'Скачать и установить AutoKit с официального адреса Carlinkit? Без адаптера AutoKit CarPlay не покажет.',
        ok: 'Установить AutoKit', cancel: 'Не сейчас'
      }).then(function (ok) { if (ok) self.installAutoKit(); return ok; });
    },
    onStatus: function (st) {
      var prev = this.state; this.state = st;
      if (st.state === 'error' && prev.state !== 'error') HL.ui.toast('Установка: ' + st.error, 'error');
      if (st.state === 'installer' && prev.state !== 'installer') HL.ui.toast('Скачано. Нажмите «Установить» в окне Android', 'ok');
      HL.bus.emit('install-status', st);
    }
  };
  HL.installer = inst;
})(window.HL = window.HL || {});
