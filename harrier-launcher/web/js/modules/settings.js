/* Настройки лаунчера. */
(function (HL) {
  'use strict';
  /** Строка «Климат с CAN» (APK): включено ли чтение штатной панели климата. */
  function climRow() {
    var c = HL.app.climate, a = c && c.access, st = c ? c.getState() : {};
    var txt = a === 'unsupported' ? 'Нужна версия приложения 0.6.0 — см. «Обновления»'
      : a === 'off' ? 'Выключено — включите в «Спец. возможностях»'
      : st.ok ? 'Работает · только чтение' : 'Включено · ждём штатную панель климата';
    return '<div class="srow"><span class="sl">Климат с CAN-декодера<small data-clim>' + HL.util.esc(txt) + '</small></span>' +
      (a === 'off' ? '<button class="btn sm primary" data-do="climAccess">Включить</button>' : '') +
      '<button class="btn sm" data-go="climate">Открыть</button>' +
      '<button class="btn sm" data-do="climDiag">Что видит служба</button></div>';
  }
  var U = HL.util;
  var ACCENTS = [['ice', '#4cc9f0'], ['teal', '#2fd6b5'], ['amber', '#ffb547'], ['red', '#ff5d6c'], ['white', '#dfe8f1']];

  function seg(key, options) {
    var cur = HL.store.get(key);
    return '<div class="seg" data-seg="' + key + '">' + options.map(function (o) {
      return '<button data-val="' + o[0] + '"' + (cur === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>';
    }).join('') + '</div>';
  }

  var set = {
    init: function (el) {
      var self = this;
      this.el = el;
      this.render();
      if (HL.LIVE && HL.app.climate.readOnly) {
        HL.app.climate.on('access', function () { if (HL.app.current === 'settings') self.render(); });
      }
      U.on(el, '[data-sw]', function (e, b) {
        var k = b.getAttribute('data-sw');
        HL.store.set(k, !HL.store.get(k)); self.render();
        if (k === 'sound' && HL.store.get('sound')) HL.sound.play('on');
      });
      U.on(el, '[data-seg] [data-val]', function (e, b) {
        var k = b.parentNode.getAttribute('data-seg');
        HL.store.set(k, b.getAttribute('data-val')); self.render();
        if (k === 'soundTheme') HL.sound.play('on', { force: true });
      });
      U.on(el, '[data-accent]', function (e, b) { HL.store.set('accent', b.getAttribute('data-accent')); self.render(); });
      U.on(el, '[data-do]', function (e, b) { self.action(b.getAttribute('data-do'), b); });
      el.addEventListener('input', function (e) {
        if (e.target.name === 'brightness') { HL.ui.paintRange(e.target); HL.store.set('brightness', +e.target.value); }
        if (e.target.name === 'nightBrightness') { HL.ui.paintRange(e.target); HL.store.set('nightBrightness', +e.target.value); U.setText(U.$('[data-nb]', el), e.target.value + '%'); }
        if (e.target.name === 'soundVolume') { HL.ui.paintRange(e.target); HL.store.set('soundVolume', +e.target.value); U.setText(U.$('[data-vol]', el), e.target.value + '%'); HL.sound.play('tick'); }
      });
      el.addEventListener('change', function (e) {
        if (e.target.name === 'musicPackage' || e.target.name === 'navPackage') HL.store.set(e.target.name, e.target.value.trim());
        if (e.target.name === 'carFile' && e.target.files[0]) self.loadCarImage(e.target.files[0]);
      });
      HL.store.on('reset', function () { self.render(); });
      HL.app.gps.on('status', function () { if (HL.app.current === 'settings') self.render(); });
      HL.bus.on('update-status', function () { if (HL.app.current === 'settings') self.render(); });
      HL.bus.on('night', function () { if (HL.app.current === 'settings') self.render(); });
      // ход загрузки — только текст и кнопки, без перерисовки (не стирать введённую ссылку)
      HL.bus.on('install-status', function (st) {
        U.setText(U.$('[data-inst]', el), HL.installer.text(st));
        U.$$('[data-do=instAutokit],[data-do=instUrl]', el).forEach(function (b) { b.disabled = st.state === 'downloading'; });
      });
    },
    show: function () { this.render(); },
    render: function () {
      var s = HL.store.all(), info = HL.platform.info(), live = HL.LIVE;
      function appRow(kind, key, title) {
        var a = HL.apps.available() ? HL.apps.find(s[key]) : null;
        return '<div class="srow"><span class="sl">' + title + '<small>' + (a ? U.esc(a.label) : 'Не выбрано — спросим при первом нажатии') + '</small></span>' +
          '<button class="btn sm" data-do="pick" data-kind="' + kind + '">Выбрать</button></div>';
      }
      function instCard() {
        var st = HL.installer.status(), busy = HL.installer.busy();
        return '<div class="card"><div class="panel-h">Установка приложений</div>' +
          '<div class="srow"><span class="sl">AutoKit — CarPlay<small>Нужен USB-адаптер Carlinkit · официальный адрес Carlinkit</small></span>' +
            '<button class="btn sm primary" data-do="instAutokit"' + (busy ? ' disabled' : '') + '>Установить</button></div>' +
          '<div class="srow"><span class="sl">APK по ссылке<small>Прямая https-ссылка на .apk, например релиз с GitHub</small></span>' +
            '<input type="text" name="apkUrl" placeholder="https://github.com/…/app.apk" style="width:16rem">' +
            '<button class="btn sm" data-do="instUrl"' + (busy ? ' disabled' : '') + '>Установить</button></div>' +
          '<div class="srow"><span class="sl">Состояние<small data-inst>' + U.esc(HL.installer.text(st)) + '</small></span>' +
            (st.allowed === false ? '<button class="btn sm" data-do="instPerm">Разрешить</button>' : '') + '</div>' +
        '</div>';
      }
      function updCard() {
        var u = HL.app.update;
        if (!u) return '';
        var st = ({ idle: 'Проверка через несколько секунд после запуска', checking: 'Проверка…', downloading: 'Загрузка обновления…',
          uptodate: 'Установлена последняя версия', updated: 'Обновлено — интерфейс перезапустится на главном экране',
          apk: 'Доступна новая версия приложения', 'apk-downloading': 'Загрузка новой версии приложения…',
          error: 'Нет связи с сервером обновлений' })[u.status] || u.status;
        var when = u.lastCheck ? ' · проверено в ' + U.fmtTime(new Date(u.lastCheck)) : '';
        return '<div class="card"><div class="panel-h">Обновления</div>' +
          '<div class="srow"><span class="sl">Автообновление с GitHub<small>' + U.esc(st) + when + '</small></span>' +
            '<button class="btn sm" data-do="checkUpd"' + (u.status === 'checking' || u.status === 'downloading' ? ' disabled' : '') + '>Проверить</button></div>' +
          (u.apkAvailable ? '<div class="srow"><span class="sl">Новая версия приложения<small>Скачается и откроется установщик — нажмите «Установить»</small></span>' +
            '<button class="btn sm primary" data-do="installUpd">Установить</button></div>' : '') +
          '<div class="srow"><span class="sl">Версия интерфейса<small>' + U.esc(u.webId) + (u.ota ? ' · получена по воздуху' : ' · встроенная в APK') +
            (u.error && u.status === 'error' ? ' · ' + U.esc(u.error) : '') + '</small></span></div>' +
        '</div>';
      }
      this.el.innerHTML = '<div class="set">' +
        (live ? '' : '<div class="card"><div class="panel-h">Режим работы</div>' +
          '<div class="srow"><span class="sl">DEMO MODE<small>Все показатели, климат и камеры — виртуальные, помечены DEMO</small></span>' + HL.ui.switchHtml('demoMode', true, true) + '</div>' +
          '<div class="srow"><span class="sl">Аппаратный режим<small>Заблокирован до отдельной проверки совместимости оборудования</small></span>' + HL.ui.switchHtml('hardwareMode', false, true) + '</div>' +
          '<div class="srow"><span class="sl">DEMO-панель<small>Скорость, обороты, температуры, ошибки, сценарии</small></span><button class="btn sm primary" data-do="demo">Открыть</button></div>' +
        '</div>') +
        '<div class="card"><div class="panel-h">Рабочий стол</div>' +
          '<div class="srow"><span class="sl">Расположение виджетов<small>Или удерживайте любой виджет на главном экране</small></span><button class="btn sm" data-do="editLayout">' + U.icon('grid') + 'Настроить</button></div>' +
          '<div class="srow"><span class="sl">Сбросить расположение</span><button class="btn sm" data-do="resetLayout">Сбросить</button></div>' +
        '</div>' +
        '<div class="card"><div class="panel-h">Внешний вид</div>' +
          '<div class="srow"><span class="sl">Цвет подсветки</span><div class="swatches">' + ACCENTS.map(function (a) {
            return '<button class="swatch' + (s.accent === a[0] ? ' on' : '') + '" data-accent="' + a[0] + '" style="background:' + a[1] + '" aria-label="' + a[0] + '"></button>';
          }).join('') + '</div></div>' +
          '<div class="srow"><span class="sl">Яркость интерфейса<small>' + s.brightness + '%</small></span><input type="range" name="brightness" min="30" max="100" value="' + s.brightness + '" style="width:12rem"></div>' +
          (live ? '<div class="srow"><span class="sl">Ночью — при включённых фарах<small>' + (HL.app.night ? 'Сейчас ночь · ' : '') + 'Сигнал фар приходит с CAN-декодера в прошивку</small></span>' + HL.ui.switchHtml('autoNight', s.autoNight) + '</div>' +
            '<div class="srow' + (s.autoNight ? '' : ' dim') + '"><span class="sl">Яркость ночью<small data-nb>' + s.nightBrightness + '%</small></span><input type="range" name="nightBrightness" min="30" max="100" value="' + s.nightBrightness + '" style="width:12rem"' + (s.autoNight ? '' : ' disabled') + '></div>' : '') +
          '<div class="srow"><span class="sl">Упрощённая анимация<small>Для слабых процессоров</small></span>' + HL.ui.switchHtml('reduceMotion', s.reduceMotion) + '</div>' +
        '</div>' +
        '<div class="card"><div class="panel-h">Звук</div>' +
          '<div class="srow"><span class="sl">Звуки нажатий<small>Кнопки, переключатели, температура и вентилятор</small></span>' + HL.ui.switchHtml('sound', s.sound) + '</div>' +
          '<div class="srow' + (s.sound ? '' : ' dim') + '"><span class="sl">Громкость<small data-vol>' + s.soundVolume + '%</small></span><input type="range" name="soundVolume" min="5" max="100" value="' + s.soundVolume + '" style="width:12rem"' + (s.sound ? '' : ' disabled') + '></div>' +
          '<div class="srow' + (s.sound ? '' : ' dim') + '"><span class="sl">Стиль звука<small>Нажмите, чтобы послушать</small></span>' + seg('soundTheme', [['soft', 'Мягкий'], ['digital', 'Цифровой'], ['mech', 'Щелчок']]) + '</div>' +
        '</div>' +
        '<div class="card"><div class="panel-h">Автомобиль</div>' +
          '<div class="srow"><span class="sl">Двигатель<small>' + (live ? 'Подпись на главном экране' : 'Шкала тахометра и DEMO-профиль') + '</small></span>' + seg('engine', [['1MZ-FE', '3.0 V6'], ['5S-FE', '2.2 I4']]) + '</div>' +
          '<div class="srow"><span class="sl">Скорость на главном экране<small>' + U.esc(HL.app.gps.available() ? HL.Gps.statusText(HL.app.gps.status) : 'DEMO — в APK берётся с GPS магнитолы') + '</small></span></div>' +
          (live ? climRow() : '') +
          (live ? '' : '<div class="srow"><span class="sl">Расположение руля<small>Для схемы климата</small></span>' + seg('steering', [['right', 'Правый (JDM)'], ['left', 'Левый']]) + '</div>') +
          '<div class="srow"><span class="car-thumb" style="background-image:url(\'' + (s.carImage || 'assets/img/harrier-1999.webp') + '\')"></span>' +
            '<span class="sl">Фото автомобиля<small>' + (s.carImage ? 'Своё фото' : 'Toyota Harrier 1999') + '</small></span>' +
            '<label class="btn sm">Заменить<input type="file" name="carFile" accept="image/*" style="display:none"></label>' +
            (s.carImage ? '<button class="btn sm" data-do="resetCar">Сбросить</button>' : '') + '</div>' +
        '</div>' +
        (HL.apps.available() ?
        '<div class="card"><div class="panel-h">Приложения</div>' + appRow('music', 'musicPackage', 'Музыка') + appRow('navigation', 'navPackage', 'Навигация') +
          appRow('carplay', 'carplayPackage', 'CarPlay') + appRow('phone', 'phonePackage', 'Телефон') + appRow('radio', 'radioPackage', 'Радио') + appRow('video', 'videoPackage', 'Видео') +
          '<div class="srow"><span class="sl">Избранное на главном экране<small>Удерживайте приложение в меню, чтобы закрепить или открепить</small></span></div>' +
        '</div>' :
        '<div class="card"><div class="panel-h">Приложения (APK)</div>' +
          '<div class="srow"><span class="sl">Музыка<small>Имя пакета; пусто — системный выбор</small></span><input type="text" name="musicPackage" placeholder="com.example.player" value="' + U.esc(s.musicPackage) + '"></div>' +
          '<div class="srow"><span class="sl">Навигация<small>Имя пакета; пусто — системный выбор</small></span><input type="text" name="navPackage" placeholder="ru.yandex.yandexnavi" value="' + U.esc(s.navPackage) + '"></div>' +
        '</div>') +
        (live && HL.installer.available() ? instCard() : '') +
        updCard() +
        '<div class="card"><div class="panel-h">' + (live ? 'Данные' : 'Тестирование и данные') + '</div>' +
          (live ? '' : '<div class="srow"><span class="sl">Проверка адаптивности<small>800×480 · 1024×600 · 1280×720 · 1920×720</small></span><button class="btn sm" data-do="preview">Открыть</button></div>') +
          '<div class="srow"><span class="sl">Сбросить все настройки</span><button class="btn sm danger" data-do="resetAll">Сбросить</button></div>' +
          '<div class="srow"><span class="sl">Harrier Launcher ' + HL.VERSION + '<small>' + (live ? 'Рабочий режим' : 'DEMO') + ' · платформа: ' + U.esc(info.platform) + ' · работает без интернета</small></span></div>' +
        '</div>' +
      '</div>';
      U.$$('input[type=range]', this.el).forEach(HL.ui.paintRange);
    },
    action: function (a, b) {
      var self = this;
      if (a === 'checkUpd') HL.app.checkUpdates();
      if (a === 'climAccess') HL.app.climate.openAccess();
      if (a === 'climDiag') { HL.app.go('climate'); setTimeout(function () { HL.modules.climate.openDiag(); }, 60); }
      if (a === 'installUpd' && window.AndroidBridge.installUpdate) { window.AndroidBridge.installUpdate(); HL.ui.toast('Загрузка новой версии…', 'info'); }
      if (a === 'pick') HL.modules.launcher.openPicker(b.getAttribute('data-kind'), function () { self.render(); });
      if (a === 'instAutokit') HL.installer.installAutoKit();
      if (a === 'instUrl') {
        var inp = this.el.querySelector('input[name=apkUrl]'), url = inp ? inp.value.trim() : '';
        if (!/^https:\/\/\S+$/i.test(url)) HL.ui.toast('Вставьте прямую ссылку, начинающуюся с https://', 'warn');
        else HL.installer.install(url, decodeURIComponent(url.split('?')[0].split('/').pop() || 'приложение'));
      }
      if (a === 'instPerm') window.AndroidBridge.openInstallPermission();
      if (a === 'demo') HL.modules.demoPanel.open();
      if (a === 'editLayout') { HL.app.go('dashboard'); setTimeout(function () { HL.modules.dashboard.setEditing(true); }, 50); }
      if (a === 'resetLayout') { HL.store.set('layout', HL.store.defaults('layout')); HL.ui.toast('Расположение сброшено', 'ok'); }
      if (a === 'resetCar') { HL.store.set('carImage', null); this.render(); }
      if (a === 'preview') window.open('preview.html', '_blank');
      if (a === 'resetAll') {
        HL.ui.confirm({ title: 'Сбросить все настройки?', text: 'Раскладка, тема, фото и параметры вернутся к значениям по умолчанию.', ok: 'Сбросить', danger: true })
          .then(function (ok) { if (ok) { HL.store.reset(); HL.app.applyTheme(); self.render(); HL.ui.toast('Настройки сброшены', 'ok'); } });
      }
    },
    /** Уменьшает фото до 1280 px и сохраняет как JPEG dataURL (влезает в localStorage). */
    loadCarImage: function (file) {
      var self = this, reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var k = Math.min(1, 1280 / img.width), c = document.createElement('canvas');
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          HL.store.set('carImage', c.toDataURL('image/jpeg', 0.85));
          self.render(); HL.ui.toast('Фото автомобиля обновлено', 'ok');
        };
        img.onerror = function () { HL.ui.toast('Не удалось открыть изображение', 'error'); };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    }
  };
  HL.modules = HL.modules || {};
  HL.modules.settings = set;
})(window.HL = window.HL || {});
