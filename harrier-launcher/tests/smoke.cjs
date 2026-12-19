/* Автотесты браузерного прототипа (Playwright, Chromium).
 * Запуск: node tests/smoke.cjs        (скриншоты: --shots)
 * Проверяет логику адаптеров/декодеров и основные пользовательские сценарии в DEMO MODE. */
const path = require('path');
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { console.error('Нужен Playwright: npm i -D playwright && npx playwright install chromium'); process.exit(2); }

const URL = 'file://' + path.resolve(__dirname, '../web/index.html');
const SHOTS = process.argv.includes('--shots');
// манифест обновлений должен соответствовать файлам, иначе магнитола не получит правки
const updFresh = (() => { try {
  const want = require('../scripts/make-update.cjs').build(), have = JSON.parse(require('fs').readFileSync(path.resolve(__dirname, '../web/update.json'), 'utf8'));
  return want.id === have.id && want.apk.versionCode === have.apk.versionCode;
} catch (e) { return false; } })();
let passed = 0, failed = 0;
function ok(cond, name, extra) {
  if (cond) { passed++; console.log('  \u2713 ' + name); }
  else { failed++; console.log('  \u2717 ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
const wait = (p, ms) => p.waitForTimeout(ms);
const APP_ID = { climate: 'climate', dvr: 'dvr', monitor: 'monitor', diagnostics: 'diag', settings: 'settings' };
/** Навигация так же, как пальцем: «Домой» на системной панели или меню приложений. */
async function nav(page, s) {
  if (s === 'dashboard') { await page.click('#sysbar [data-sb=home]'); return; }
  await page.click('#sysbar [data-sb=apps]'); await wait(page, 300);
  await page.click(`#launcher [data-app=${APP_ID[s]}]`);
}

let window_meteo = '';
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 600 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL);
  await wait(page, 1500);

  console.log('\n[00] Старый WebView магнитолы');
  // по file:// браузер не даёт читать правила CSS — проверяем так же, как на магнитоле: страница по http
  const http = require('http'), fs = require('fs');
  const srv = http.createServer((q, r) => { try { r.end(fs.readFileSync(path.resolve(__dirname, '../web', '.' + q.url.split('?')[0]))); } catch (e) { r.statusCode = 404; r.end(); } });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const hp = await browser.newPage({ viewport: { width: 1024, height: 600 } });
  await hp.goto('http://127.0.0.1:' + srv.address().port + '/index.html'); await wait(hp, 800);
  const gapFix = await hp.evaluate(() => {
    const st = document.createElement('style'); st.textContent = '.tb-left { column-gap: 0 !important; gap: 0 !important; }'; document.head.appendChild(st);
    const t = document.querySelector('.tb-time').getBoundingClientRect(), d = document.querySelector('.tb-date').getBoundingClientRect();
    const before = d.left - t.right;
    window.__compat.polyfill();
    const t2 = document.querySelector('.tb-time').getBoundingClientRect(), d2 = document.querySelector('.tb-date').getBoundingClientRect();
    const after = d2.left - t2.right;
    st.remove(); document.getElementById('flex-gap-polyfill').remove();
    return { before, after };
  });
  ok(gapFix.before < 1 && gapFix.after > 10, 'Без flex gap отступы восстанавливаются', gapFix);
  await hp.close(); srv.close();
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.hero-car')).filter === 'none'), 'На фото машины нет тяжёлых фильтров');

  console.log('\n[0] Манифест обновлений');
  ok(updFresh, 'web/update.json актуален (иначе: npm run update-manifest)');

  console.log('\n[1] Декодеры OBD и справочник');
  const unit = await page.evaluate(() => {
    const P = HL.pids, r = {};
    r.rpm = P.decode('41 0C 1A F8').value;
    r.coolant = P.decode('41 05 7B').value;
    r.speedNoSpaces = P.decode('410D3C\r\r>').value;
    r.noData = P.decode('NO DATA').error;
    r.supported = P.parseSupported('41 00 BE 1F A8 13');
    r.dtc = P.parseDTCs('43 01 71 03 00 00 00');
    r.dtcMulti = P.parseDTCs('43 01 71 03 00 04 20\r43 C1 23 00 00 00 00');
    r.roundtrip = Object.keys(P.table).every(pid => {
      const d = P.table[pid]; const v = (d.min + d.max) / 2;
      const back = P.decode(P.encode(pid, v)).value;
      return Math.abs(back - v) <= (d.max - d.min) / 200 + 0.6;
    });
    r.supRoundtrip = JSON.stringify(P.parseSupported(P.encodeSupported(0, ['04', '05', '0C', '0D', '20']))) === JSON.stringify(['04', '05', '0C', '0D', '20']);
    r.dtcRoundtrip = JSON.stringify(P.parseDTCs(P.encodeDTCs(['P0171', 'P0420', 'U0100'], 0x43), 0x43));
    r.describe = HL.dtcDb.describe('P0171');
    r.describeUnknown = HL.dtcDb.describe('P1349');
    return r;
  });
  ok(unit.rpm === 1726, 'PID 0C: 41 0C 1A F8 = 1726 об/мин', unit.rpm);
  ok(unit.coolant === 83, 'PID 05: 41 05 7B = 83 °C', unit.coolant);
  ok(unit.speedNoSpaces === 60, 'Ответ без пробелов с приглашением >', unit.speedNoSpaces);
  ok(unit.noData === 'no-data', 'NO DATA распознаётся');
  ok(JSON.stringify(unit.supported) === JSON.stringify(['01','03','04','05','06','07','0C','0D','0E','0F','10','11','13','15','1C','1F','20']), 'Маска PID 0100', unit.supported);
  ok(JSON.stringify(unit.dtc) === '["P0171","P0300"]', 'Режим 03: P0171, P0300', unit.dtc);
  ok(JSON.stringify(unit.dtcMulti) === '["P0171","P0300","P0420","U0123"]', 'Режим 03: несколько кадров и U-коды', unit.dtcMulti);
  ok(unit.roundtrip, 'Кодирование ↔ декодирование всех PID');
  ok(unit.supRoundtrip, 'Кодирование ↔ разбор маски PID');
  ok(unit.dtcRoundtrip === '["P0171","P0420","U0100"]', 'Кодирование ↔ разбор DTC', unit.dtcRoundtrip);
  ok(/бедная/.test(unit.describe), 'Расшифровка P0171 на русском');
  ok(/Toyota/.test(unit.describeUnknown), 'Неизвестный P1xxx → код производителя');

  console.log('\n[2] Предохранитель и блокировка оборудования');
  const safety = await page.evaluate(async () => {
    const S = HL.safety, r = {};
    r.hw = S.hardwareAllowed();
    r.read = S.checkObdCommand('010C').ok;
    r.at = S.checkObdCommand('ATZ').ok && S.checkObdCommand('AT RV').ok;
    r.clear = S.checkObdCommand('04').ok;
    r.clearForced = S.checkObdCommand('04', { allowClearDtc: true }).ok;
    r.write = S.checkObdCommand('2E F1 90 00').ok;
    r.atBad = S.checkObdCommand('ATMA').ok;
    try { await new HL.ELM327Adapter(null).connect(); r.elm = 'connected'; } catch (e) { r.elm = e.message; }
    try { await new HL.ToyotaTDIAdapter().connect(); r.tdi = 'connected'; } catch (e) { r.tdi = 'rejected'; }
    try { await new HL.UnverifiedCANAdapter().connect(); r.can = 'connected'; } catch (e) { r.can = 'rejected'; }
    try { await new HL.VehicleClimateAdapter().toggle('ac'); r.vclimate = 'sent'; } catch (e) { r.vclimate = 'rejected'; }
    HL.store.set('demoMode', false); HL.store.set('hardwareMode', true);
    r.modes = [HL.store.get('demoMode'), HL.store.get('hardwareMode')];
    r.uvc = HL.app.cameras.status('usb-1');
    return r;
  });
  ok(safety.hw === false, 'Аппаратный режим заблокирован');
  ok(safety.read && safety.at, 'Чтение (01xx) и безопасные AT-команды разрешены');
  ok(!safety.clear && !safety.clearForced, 'Сброс ошибок (04) заблокирован даже с флагом');
  ok(!safety.write && !safety.atBad, 'Пишущие режимы и AT-команды вне списка заблокированы');
  ok(/заблокирован/.test(safety.elm), 'ELM327 не подключается', safety.elm);
  ok(safety.tdi === 'rejected' && safety.can === 'rejected', 'Toyota TDI и CAN не подключаются');
  ok(safety.vclimate === 'rejected', 'Команды штатному климату отклоняются');
  ok(safety.modes[0] === true && safety.modes[1] === false, 'Режимы нельзя переключить через store');
  ok(safety.uvc === 'unavailable', 'USB-камера недоступна без аппаратного режима');

  console.log('\n[3] Виртуальный климат');
  const cl = await page.evaluate(async () => {
    const c = HL.app.climate, r = {};
    await c.setTemp(40); r.hi = HL.ClimateAdapter.formatTemp(c.getState().temp);
    await c.setTemp(5); r.lo = HL.ClimateAdapter.formatTemp(c.getState().temp);
    await c.setTemp(22);
    await c.setFan(99); r.fanMax = c.getState().fan;
    await c.setFan(-3); r.fanMin = c.getState().fan;
    r.autoOffAfterFan = c.getState().auto === false;
    await c.toggle('frontDefrost'); const s = c.getState();
    r.def = s.mode === 'def' && s.ac && !s.recirc;
    await c.toggle('frontDefrost'); r.defBack = c.getState().mode !== 'def';
    await c.toggle('rearDefog'); r.rear = c.getState().rearDefogLeft === 900;
    await c.toggle('rearDefog');
    await c.toggle('power'); r.off = c.getState().power === false;
    await c.toggle('auto'); r.autoOn = c.getState().power && c.getState().auto;
    try { await c.setMode('bad'); r.badMode = 'ok'; } catch (e) { r.badMode = 'rejected'; }
    return r;
  });
  ok(cl.hi === 'HI' && cl.lo === 'LO', 'Границы температуры: LO / HI', cl);
  ok(cl.fanMax === 7 && cl.fanMin === 1, 'Вентилятор 1…7');
  ok(cl.autoOffAfterFan, 'Ручной вентилятор выключает AUTO');
  ok(cl.def && cl.defBack, 'Обдув стекла: A/C, свежий воздух, возврат режима');
  ok(cl.rear, 'Обогрев заднего стекла: таймер 15 мин');
  ok(cl.off && cl.autoOn, 'Выключение и включение через AUTO');
  ok(cl.badMode === 'rejected', 'Неизвестный режим отклоняется');

  console.log('\n[4] Навигация по разделам');
  for (const s of ['climate', 'dvr', 'monitor', 'diagnostics', 'settings', 'dashboard']) {
    await nav(page, s); await wait(page, 400);
    const active = await page.evaluate(() => document.querySelector('.screen.active').dataset.screen);
    ok(active === s, 'Раздел открывается: ' + s);
  }

  console.log('\n[5] DEMO: скорость, обороты, отметки DEMO');
  await page.evaluate(() => { HL.demoSim.set('speed', 90); HL.demoSim.set('rpm', 3000); });
  await wait(page, 12000);
  const dash = await page.evaluate(() => ({
    speed: +document.querySelector('[data-h=speed]').textContent,
    rpm: document.querySelector('[data-h=rpm]').textContent,
    demoTags: document.querySelector('[data-h=src]').textContent === 'DEMO' ? 3 : 0,
    badge: getComputedStyle(document.getElementById('demoBadge')).display !== 'none'
  }));
  ok(dash.speed === 90, 'Спидометр показывает заданную скорость', dash.speed);
  ok(/3\D?000/.test(dash.rpm), 'Тахометр показывает обороты', dash.rpm);
  ok(dash.demoTags >= 3 && dash.badge, 'Искусственные данные помечены DEMO');
  await page.evaluate(() => HL.demoSim.applyPreset('overheat'));
  await wait(page, 7000);
  ok(await page.evaluate(() => !!document.querySelector('.hero-alerts [data-alert=coolant]')), 'Перегрев: предупреждение на главном экране');
  ok(await page.evaluate(() => !document.querySelector('#dashSide [data-w=coolant], #dashSide [data-w=voltage]')), 'Температура ОЖ и АКБ не занимают главный экран по умолчанию');
  await page.evaluate(() => HL.demoSim.applyPreset('parking'));

  console.log('\n[6] Климат: кнопки интерфейса');
  await nav(page, 'climate'); await wait(page, 300);
  const before = await page.evaluate(() => HL.app.climate.getState());
  await page.click('#scr-climate [data-a=ac]');
  await page.click('#scr-climate [data-a=recirc]');
  await page.click('#scr-climate [data-wheel=temp] .tri.up');
  await page.click('#scr-climate [data-mode=feet]');
  await wait(page, 200);
  const after = await page.evaluate(() => ({ s: HL.app.climate.getState(), feetOn: document.querySelector('#scr-climate [data-mode=feet]').classList.contains('on'),
    air: document.querySelectorAll('#scr-climate .beam.on[data-z=feet]').length, faceAir: document.querySelectorAll('#scr-climate .beam.on[data-z=face]').length }));
  ok(after.s.ac !== before.ac, 'A/C переключается');
  ok(after.s.recirc !== before.recirc, 'Рециркуляция переключается');
  ok(after.s.temp === Math.min(32.5, before.temp + 0.5), 'Температура +0,5', [before.temp, after.s.temp]);
  ok(after.feetOn && after.air > 0 && after.faceAir === 0, 'Режим «Ноги»: подсвечены потоки к ногам');
  ok(await page.evaluate(() => document.querySelector('#sysbar [data-sbv=temp]').textContent.indexOf(HL.ClimateAdapter.formatTemp(HL.app.climate.getState().temp)) === 0), 'Системная панель синхронна с климатом');
  await page.click('#scr-climate [data-wheel=temp] [data-tv=up]'); await wait(page, 100);
  ok(await page.evaluate(() => HL.app.climate.getState().temp) === Math.min(32.5, after.s.temp + 0.5), 'Колесо температуры: тап по верхнему значению');
  await page.click('#scr-climate [data-c=track] [data-lvl="7"]'); await wait(page, 100);
  ok(await page.evaluate(() => HL.app.climate.getState().fan) === 7, 'Шкала вентилятора: тап по сегменту');

  console.log('\n[7] Видеорегистратор');
  await nav(page, 'dvr'); await wait(page, 500);
  const dvr = await page.evaluate(() => ({
    rec: document.querySelector('#scr-dvr [data-rec]').textContent,
    recs: document.querySelector('#scr-dvr [data-recs]').textContent,
    canvas: !!document.querySelector('#scr-dvr canvas'),
    recording: HL.app.cameras.isRecording('demo-front')
  }));
  ok(dvr.canvas, 'Изображение камеры на экране DVR');
  ok(/Нет записи/.test(dvr.rec) && !dvr.recording, 'В DEMO запись не имитируется');
  ok(/не имитируется/.test(dvr.recs), 'Список записей пуст с пояснением');
  await page.click('#scr-dvr [data-act=switch]'); await wait(page, 200);
  ok(await page.evaluate(() => HL.store.get('dvrSource')) === 'demo-rear', 'Переключение камеры');
  await page.click('#scr-dvr [data-act=full]'); await wait(page, 400);
  ok(await page.evaluate(() => document.getElementById('dvrFull').classList.contains('open')), 'Полноэкранный режим открывается');
  await page.keyboard.press('Escape'); await wait(page, 400);
  ok(await page.evaluate(() => !document.getElementById('dvrFull').classList.contains('open')), 'Esc / «Назад» закрывает полный экран');
  await page.evaluate(() => HL.demoSim.set('cameraConnected', false)); await wait(page, 200);
  ok(await page.evaluate(() => document.getElementById('indCam').classList.contains('err')), 'Отключение камеры видно в статус-баре');
  await page.evaluate(() => { HL.demoSim.set('cameraConnected', true); HL.store.set('dvrSource', 'demo-front'); });

  console.log('\n[8] Диагностика');
  await page.evaluate(() => { HL.demoSim.injectDtc('P0171'); HL.demoSim.injectDtc('P0135', true); });
  await nav(page, 'diagnostics'); await wait(page, 300);
  await page.click('[data-tab=dtc]'); await page.click('[data-do=readDtc]'); await wait(page, 300);
  const dtcText = await page.textContent('#scr-diagnostics [data-body]');
  ok(/P0171/.test(dtcText) && /P0135/.test(dtcText) && /горит/.test(dtcText), 'Чтение и отображение ошибок');
  await page.click('[data-do=clearDtc]'); await wait(page, 200);
  await page.click('#modal [data-r="1"]'); await wait(page, 300);
  ok(/Ошибок не найдено/.test(await page.textContent('#scr-diagnostics [data-body]')), 'DEMO-сброс ошибок с подтверждением');
  await page.click('[data-tab=params]'); await page.click('[data-do=readParams]'); await wait(page, 300);
  ok(/не поддерж|нет ответа/.test(await page.textContent('#scr-diagnostics [data-body]')), 'Чтение параметров: неподдерживаемые PID отмечены');
  await page.click('[data-tab=sensors]'); await page.click('[data-do=checkSensors]'); await wait(page, 3500);
  ok(/Доступно \d+ из \d+/.test(await page.textContent('#scr-diagnostics [data-body]')), 'Проверка датчиков завершается');
  await page.click('[data-tab=log]'); await wait(page, 200);
  ok((await page.$$eval('#scr-diagnostics .log > div', d => d.length)) > 5, 'Журнал диагностики заполняется');

  console.log('\n[9] Потеря и восстановление связи OBD');
  await nav(page, 'dashboard');
  await page.evaluate(() => HL.demoSim.set('obdPlugged', false)); await wait(page, 800);
  const lost = await page.evaluate(() => ({ st: HL.app.vehicle.obd.status, sp: document.querySelector('[data-h=speed]').textContent, alert: !!document.querySelector('[data-alert=obd]'), ind: document.getElementById('indObd').className }));
  ok(lost.st === 'error' && lost.sp === '--' && lost.alert && /err/.test(lost.ind), 'Нет связи: прочерки и индикатор', lost);
  await page.evaluate(() => HL.demoSim.set('obdPlugged', true)); await wait(page, 1500);
  ok(await page.evaluate(() => HL.app.vehicle.obd.status) === 'connected', 'Автоматическое переподключение');

  console.log('\n[10] Настройка расположения виджетов');
  await nav(page, 'dashboard'); await wait(page, 300);
  const order0 = await page.$$eval('#dashSide > .w', e => e.map(x => x.dataset.w));
  await page.click('[data-h=edit]'); await wait(page, 200);
  await page.click('#dashSide [data-w=music]', { position: { x: 20, y: 20 }, force: true });
  await page.click('#dashSide [data-w=nav]', { position: { x: 20, y: 20 }, force: true });
  await wait(page, 200);
  await page.click('#dashSide [data-w=dvr] [data-e=hide]', { force: true }); await wait(page, 200);
  await page.click('[data-add=clock]'); await wait(page, 200);
  await page.click('[data-e=done]');
  await page.reload(); await wait(page, 1500);
  const order1 = await page.$$eval('#dashSide > .w', e => e.map(x => x.dataset.w));
  ok(order1.indexOf('nav') < order1.indexOf('music') && order0.indexOf('music') < order0.indexOf('nav'), 'Обмен виджетов сохраняется после перезагрузки', order1);
  ok(order1.indexOf('dvr') < 0 && order1.indexOf('clock') > 0, 'Скрытие и добавление виджетов', order1);
  await page.evaluate(() => HL.store.set('layout', HL.store.defaults('layout')));

  console.log('\n[11] Настройки');
  await nav(page, 'settings'); await wait(page, 300);
  await page.click('[data-accent=amber]');
  ok(await page.evaluate(() => document.body.dataset.accent) === 'amber', 'Смена цвета подсветки');
  await page.click('#sysbar [data-sb=apps]'); await wait(page, 300);
  ok(await page.evaluate(() => document.getElementById('launcher').classList.contains('open')), 'Меню приложений открывается');
  await page.click('#sysbar [data-sb=back]'); await wait(page, 300);
  ok(await page.evaluate(() => !document.getElementById('launcher').classList.contains('open')), '«Назад» закрывает меню приложений');
  await page.evaluate(() => HL.store.reset()); await page.evaluate(() => HL.app.applyTheme());

  console.log('\n[12] Звуки нажатий');
  const snd = () => page.evaluate(() => ({ last: HL.sound.last, count: HL.sound.count }));
  await nav(page, 'dashboard'); await wait(page, 200);
  await page.click('#sysbar [data-sb=apps]'); await wait(page, 150);
  ok((await snd()).last === 'open', 'Открытие меню — звук перехода');
  await page.click('#sysbar [data-sb=back]'); await wait(page, 150);
  ok((await snd()).last === 'back', '«Назад» — свой звук');
  const acOn = await page.evaluate(() => HL.app.climate.getState().ac);
  await page.click('#sysbar [data-a=ac]'); await wait(page, 150);
  ok((await snd()).last === (acOn ? 'off' : 'on'), 'A/C — звук включения/выключения по состоянию', await snd());
  await page.click('#sysbar [data-a=ac]'); await wait(page, 150);
  ok((await snd()).last === (acOn ? 'on' : 'off'), 'Повторное нажатие A/C — обратный звук');
  await page.click('#sysbar .sb-temp [data-t="1"]'); await wait(page, 150);
  ok((await snd()).last === 'tick', 'Шаг температуры — короткий тик');
  await page.evaluate(() => HL.app.climate.setTemp(99)); await wait(page, 100);
  await page.click('#sysbar .sb-temp [data-t="1"]'); await wait(page, 150);
  ok((await snd()).last === 'error', 'Упор в предел HI — звук ошибки');
  await page.evaluate(() => HL.app.climate.setTemp(22));
  ok(await page.evaluate(() => !!HL.sound && HL.sound.play('tap') === true), 'Web Audio доступен, звук воспроизводится');
  await nav(page, 'settings'); await wait(page, 300);
  ok(await page.$('[data-sw=sound].on') !== null && await page.$('[data-seg=soundTheme]') !== null, 'В настройках есть звук, громкость и стиль');
  await page.click('[data-seg=soundTheme] [data-val=mech]'); await wait(page, 100);
  ok(await page.evaluate(() => HL.store.get('soundTheme')) === 'mech', 'Смена стиля звука');
  await page.click('[data-sw=sound]'); await wait(page, 100);
  const c0 = (await snd()).count;
  await page.click('#sysbar [data-sb=apps]'); await wait(page, 150);
  await page.click('#sysbar [data-sb=back]'); await wait(page, 150);
  ok((await snd()).count === c0, 'Выключенные звуки не играют');
  await page.evaluate(() => HL.store.reset());

  console.log('\n[13] Скорость по GPS (APK, мост Android подменён)');
  const gctx = await browser.newContext({ viewport: { width: 1024, height: 600 } });
  await gctx.addInitScript(() => {
    window.__gps = { started: 0, stopped: 0 }; window.__launched = [];
    window.AndroidBridge = {
      startGps() { window.__gps.started++; }, stopGps() { window.__gps.stopped++; },
      getPlatformInfo() { return '{"platform":"android"}'; }, saveText() { return true; },
      launchApp(kind, pkg) { window.__launched.push(pkg); return true; },
      launchComponent(pkg, cls) { window.__launched.push(pkg + '/' + cls); return true; },
      getApps() { return JSON.stringify([
        { pkg: 'ru.yandex.yandexnavi', cls: 'ru.yandex.yandexnavi.core.NavigatorActivity', label: 'Яндекс Навигатор' },
        { pkg: 'ru.yandex.music', cls: 'ru.yandex.music.main.MainScreenActivity', label: 'Яндекс Музыка' },
        { pkg: 'com.google.android.youtube', cls: 'com.google.android.youtube.app.honeycomb.Shell', label: 'YouTube' },
        { pkg: 'com.android.settings', cls: 'com.android.settings.Settings', label: 'Настройки Android' },
        { pkg: 'com.example.dvr', cls: 'com.example.dvr.Main', label: 'Регистратор' }].concat(window.__extraApps || [])); },
      keepScreenOn() {},
      getUpdateStatus() { return JSON.stringify({ status: 'idle', webId: 'abc123', ota: false, lastCheck: 0, apkAvailable: 0 }); },
      checkUpdates() { window.__checks = (window.__checks || 0) + 1; }, installUpdate() { window.__install = true; },
      shareText(subj, text) { window.__shared = text; return true; },
      climateAccess() { return window.__climAccess || 'off'; }, getClimate() { return window.__climJson || ''; },
      installApk(url, name) { (window.__inst = window.__inst || []).push(url); return true; },
      installStatus() { return JSON.stringify({ state: 'idle', pct: 0, allowed: window.__instAllowed !== false }); },
      openInstallPermission() { window.__instPerm = (window.__instPerm || 0) + 1; },
      climateDiag() { return JSON.stringify({ syu: { status: 'подключено · подписок: 134', codes: ['can.27 = [44]'], zeros: 120, changes: ['01:24:10  can.11: [0] → [1]'] }, running: true, found: false, learned: '', events: ['00:48:01 WINDOW_STATE_CHANGED com.example.canbus / AirActivity'], windows: ['окно тип 3 «» com.example.canbus — элементов: 0'] }); },
      getRoughLocation() { return '55.8,37.6'; },
      openClimateAccess() { window.__openedAcc = (window.__openedAcc || 0) + 1; return true; },
      getVolume() { return JSON.stringify({ cur: window.__vol === undefined ? 12 : window.__vol, max: 30 }); }, setVolume(v) { window.__vol = v; },
      getNet() { return window.__net || 'wifi'; },
      getNetInfo() { return window.__netInfo ? JSON.stringify(window.__netInfo) : ''; }, isNight() { return !!window.__night; },
      getHeadUnitInfo() { return JSON.stringify({ manufacturer: 'UNISOC', model: 'TEST-8141', release: '10', sdk: 29, display: 'test-fw',
        hardware: 'ums512', board: 'test', webview: 'com.android.webview 83.0',
        canPackages: [{ pkg: 'com.syu.canbus', label: 'Canbus', system: true }], canProps: ['[persist.sys.canbus]: [toyota]'] }); }
    };
  });
  const gp = await gctx.newPage();
  gp.on('pageerror', e => errors.push('gps: ' + e.message));
  await gp.goto(URL); await wait(gp, 1200);
  const heroSpeed = () => gp.evaluate(() => ({ v: document.querySelector('[data-h=speed]').textContent, src: document.querySelector('[data-h=src]').textContent,
    gpsCls: document.querySelector('[data-h=rpmbox]').classList.contains('gps') }));
  ok(await gp.evaluate(() => window.__gps.started) === 1, 'В APK GPS запускается при старте');
  let hs = await heroSpeed();
  ok(hs.v === '--' && /поиск/.test(hs.src) && hs.gpsCls, 'До сигнала: «--» и «поиск спутников», обороты скрыты', hs);
  await gp.evaluate(() => HL.gps._fix(50 / 3.6, 4, 9)); await wait(gp, 100);
  hs = await heroSpeed();
  ok(hs.v === '50' && hs.src === 'GPS · 9 спутн.', 'Скорость с GPS на главном экране', hs);
  await gp.evaluate(() => HL.gps._fix(0.3, 4, 9)); await gp.evaluate(() => HL.gps._fix(0.2, 4, 9)); await gp.evaluate(() => HL.gps._fix(0.1, 4, 9));
  await wait(gp, 100);
  ok((await heroSpeed()).v === '0', 'На стоянке дрожание GPS не показывается (0)');
  await wait(gp, 5200);
  hs = await heroSpeed();
  ok(hs.v === '--' && /поиск/.test(hs.src), 'Пропал сигнал — скорость не «замерзает»', hs);
  await gp.evaluate(() => HL.gps._status('denied')); await wait(gp, 100);
  ok(/нет разрешения/.test((await heroSpeed()).src), 'Нет разрешения — понятная подпись');

  console.log('\n[14] Рабочий режим APK: без DEMO, все приложения');
  await gp.evaluate(() => HL.gps._fix(30 / 3.6, 4, 8)); await wait(gp, 100);
  const demoOn = () => gp.evaluate(() => [...document.querySelectorAll('#topbar *, #sysbar *, .screen.active *')]
    .filter(e => e.offsetParent !== null && e.children.length === 0 && /DEMO/.test(e.textContent)).map(e => e.textContent.trim()));
  let visibleDemo = await demoOn();
  ok(visibleDemo.length === 0, 'На главном экране нет ни одной надписи DEMO', visibleDemo);
  for (const scr of ['settings', 'diagnostics']) {
    await gp.evaluate(s => HL.app.go(s), scr); await wait(gp, 300);
    visibleDemo = await demoOn();
    ok(visibleDemo.length === 0, 'Нет DEMO на экране ' + scr, visibleDemo);
  }
  await gp.evaluate(() => HL.app.go('dashboard')); await wait(gp, 200);
  ok(await gp.evaluate(() => HL.LIVE && !HL.store.get('demoMode')), 'Рабочий режим включается сам в APK');
  ok(await gp.evaluate(() => !document.querySelector('#sysbar [data-a], #sysbar [data-t]') &&
    ['navigation', 'phone', 'radio', 'music', 'video'].every(k => !!document.querySelector('#sysbar [data-launch=' + k + ']'))),
    'Нижняя панель как у Teyes: навигация, телефон, радио, музыка, видео; без кнопок управления климатом');
  ok(await gp.evaluate(() => [...document.querySelectorAll('#dashSide > .w')].map(w => w.dataset.w).join()) === 'favs,music,nav,phone,climcard', 'Главный экран-шоурум: избранное и карточки музыка, навигация, телефон, климат');
  const favLabels = await gp.evaluate(() => [...document.querySelectorAll('[data-w=favs] [data-fav] .app-l')].map(e => e.textContent));
  ok(favLabels.includes('Яндекс Навигатор') && favLabels.includes('YouTube') && !favLabels.includes('Регистратор'), 'Избранное заполнилось известными приложениями', favLabels);
  await gp.click('#sysbar [data-sb=apps]'); await wait(gp, 300);
  const own = await gp.$$eval('#launcher .apps.own [data-app]', e => e.map(x => x.dataset.app));
  ok(own.join() === 'diag,settings', 'В меню нет DEMO-разделов', own);
  const all = await gp.$$eval('#launcher [data-pkg] .app-l', e => e.map(x => x.textContent));
  ok(all.length === 5 && all[0] === 'Настройки Android' && all[4] === 'YouTube', 'В меню все приложения магнитолы по алфавиту', all);
  await gp.click('#launcher [data-pkg="com.example.dvr/com.example.dvr.Main"]'); await wait(gp, 200);
  ok(await gp.evaluate(() => window.__launched.pop() === 'com.example.dvr/com.example.dvr.Main' && !HL.modules.launcher.isOpen), 'Нажатие запускает приложение и закрывает меню');
  await gp.click('#sysbar [data-sb=apps]'); await wait(gp, 300);
  const dvrBtn = await gp.$('#launcher [data-pkg="com.example.dvr/com.example.dvr.Main"]');
  const bb = await dvrBtn.boundingBox();
  await gp.mouse.move(bb.x + bb.width / 2, bb.y + 20); await gp.mouse.down(); await wait(gp, 900); await gp.mouse.up(); await wait(gp, 200);
  ok(await gp.evaluate(() => HL.store.get('favApps').includes('com.example.dvr/com.example.dvr.Main') && window.__launched.length === 0), 'Удержание закрепляет приложение, не запуская его');
  await gp.click('#topbar [data-sb2=back]'); await wait(gp, 200);
  ok(await gp.evaluate(() => [...document.querySelectorAll('[data-w=favs] .app-l')].some(e => e.textContent === 'Регистратор')), 'Закреплённое появилось на главном экране');
  await gp.click('#sysbar [data-launch=music]'); await wait(gp, 300);
  ok(await gp.evaluate(() => HL.modules.launcher.isOpen && HL.modules.launcher.pick === 'music'), 'Музыка в первый раз — выбор приложения');
  const firstPick = await gp.$eval('#launcher [data-pkg] .app-l', e => e.textContent);
  ok(firstPick === 'Яндекс Музыка', 'Музыкальные приложения предлагаются первыми', firstPick);
  await gp.click('#launcher [data-pkg="ru.yandex.music/ru.yandex.music.main.MainScreenActivity"]'); await wait(gp, 200);
  ok(await gp.evaluate(() => HL.store.get('musicPackage') === 'ru.yandex.music' && window.__launched.pop() === 'ru.yandex.music/ru.yandex.music.main.MainScreenActivity'), 'Выбор запоминается и приложение сразу открывается');
  ok(await gp.$eval('[data-w=music] [data-sub]', e => e.textContent) === 'Яндекс Музыка', 'На плитке музыки — выбранное приложение');
  await gp.click('#sysbar [data-launch=music]'); await wait(gp, 200);
  ok(await gp.evaluate(() => !HL.modules.launcher.isOpen && window.__launched.pop() === 'ru.yandex.music'), 'Дальше музыка открывается сразу');
  await gp.evaluate(() => { HL.app.go('diagnostics'); HL.modules.diagnostics.open('unit'); }); await wait(gp, 300);
  const unitTxt = await gp.evaluate(() => document.querySelector('#scr-diagnostics [data-body]').textContent);
  await gp.click('[data-do=shareUnit]'); await wait(gp, 100);
  ok(await gp.evaluate(() => /TEST-8141/.test(window.__shared || '') && /com\.syu\.canbus/.test(window.__shared)), 'Отчёт отправляется через «Поделиться»');
  console.log('\n[15] Обновления по воздуху');
  await gp.evaluate(() => HL.app.go('settings')); await wait(gp, 300);
  ok(await gp.evaluate(() => /abc123/.test(document.querySelector('#scr-settings').textContent) && !!document.querySelector('[data-do=checkUpd]')), 'В настройках есть блок «Обновления»');
  await gp.click('[data-do=checkUpd]'); await wait(gp, 100);
  ok(await gp.evaluate(() => window.__checks === 1), 'Кнопка «Проверить» запускает проверку');
  await gp.evaluate(() => HL.app.onUpdateStatus({ status: 'apk', webId: 'abc123', apkAvailable: 7, lastCheck: Date.now() })); await wait(gp, 200);
  await gp.click('[data-do=installUpd]'); await wait(gp, 100);
  ok(await gp.evaluate(() => window.__install === true), 'Новая версия APK — кнопка «Установить»');
  await gp.evaluate(() => { window.__marker = 1; HL.app.onUpdateStatus({ status: 'updated', webId: 'def456', ota: true, apkAvailable: 0 }); }); await wait(gp, 2200);
  ok(await gp.evaluate(() => window.__marker === 1), 'Не на главном экране — интерфейс не перезапускается посреди дела');
  await gp.evaluate(() => HL.app.go('dashboard')); await wait(gp, 2500);
  ok(await gp.evaluate(() => window.__marker === undefined), 'На главном экране обновлённый интерфейс загружается сам');
  await gp.evaluate(() => { HL.app.go('diagnostics'); HL.modules.diagnostics.open('unit'); }); await wait(gp, 300);

  ok(/TEST-8141/.test(unitTxt) && /com\.syu\.canbus/.test(unitTxt) && /persist\.sys\.canbus/.test(unitTxt), 'Вкладка «Магнитола» показывает прошивку и CAN-приложения');

  console.log('\n[16] Климат с CAN-декодера (только чтение)');
  const clim = () => gp.evaluate(() => {
    const el = document.querySelector('#scr-climate');
    const setup = el.querySelector('[data-c=setup]');
    return { L: el.querySelector('[data-t=L]').textContent, 
      setupOpen: setup.classList.contains('open'), setup: setup.textContent,
      auto: el.querySelector('[data-k=auto]').className, ac: el.querySelector('[data-k=ac]').className, fan: el.querySelector('[data-c=fanbar]').className,
      zones: el.querySelectorAll('.clr-t').length,
      sb: document.querySelector('[data-sbv=temp]').textContent, sbHidden: document.querySelector('#sysbar').classList.contains('no-climate'),
      text: el.textContent };
  });
  ok(await gp.evaluate(() => HL.app.climate.readOnly === true && !document.querySelector('#sysbar [data-sb=climate]').closest('.live-hide')), 'В APK климат — с CAN, кнопка «Климат» на панели видна');
  await gp.evaluate(() => HL.app.go('climate')); await wait(gp, 300);
  let cs = await clim();
  ok(cs.setupOpen && /Включите климат/.test(cs.setup) && cs.sbHidden && /--/.test(cs.sb), 'Чтение выключено — подсказка, как включить; на панели «--»', cs);
  await gp.click('#scr-climate [data-do=access]'); await wait(gp, 100);
  ok(await gp.evaluate(() => window.__openedAcc === 1), 'Кнопка открывает «Спец. возможности»');
  await gp.evaluate(() => { window.__climAccess = 'starting'; HL.app.climate.refresh(); }); await wait(gp, 100);
  ok(await gp.evaluate(() => /Перезапустите службу/.test(document.querySelector('[data-c=setup]').textContent)), 'Служба включена, но не запущена — подсказка перезапустить');
  await gp.evaluate(() => { window.__climAccess = 'on'; HL.app.climate.refresh(); }); await wait(gp, 100);
  cs = await clim();
  ok(cs.setupOpen && /Покрутите/.test(cs.setup), 'Включено, данных ещё нет — «покрутите ручку»', cs);
  await gp.click('[data-c=setup] [data-do=diag]'); await wait(gp, 200);
  const dg = await gp.evaluate(() => ({ open: document.querySelector('[data-c=diag]').classList.contains('open'), t: document.querySelector('[data-c=diag] pre').textContent }));
  ok(dg.open && /canbus/.test(dg.t) && /ОКНА/.test(dg.t), 'Диагностика «Что видит служба» показывает события и окна', dg);
  ok(/CAN НАПРЯМУЮ/.test(dg.t) && /can\.27 = \[44\]/.test(dg.t), 'Диагностика: сырые коды CAN из com.syu.ms', dg);
  ok(/can\.11: \[0\] → \[1\]/.test(dg.t) && /ещё 120 кодов/.test(dg.t), 'Диагностика: журнал изменений CAN', dg);
  await gp.click('[data-do=diagClose]'); await wait(gp, 100);
  await gp.evaluate(() => HL.app.go('settings')); await wait(gp, 150);
  await gp.click('[data-do=climDiag]'); await wait(gp, 200);
  ok(await gp.evaluate(() => HL.app.current === 'climate' && document.querySelector('[data-c=diag]').classList.contains('open')), 'Настройки → «Что видит служба» открывает диагностику');
  await gp.click('[data-do=diagClose]'); await wait(gp, 100);
  await gp.evaluate(() => HL.app.onClimate({ ok: true, ts: Date.now(), tempL: 22.5, tempR: 23, auto: true, ac: false, dual: null, fan: null })); await wait(gp, 100);
  cs = await clim();
  ok(!cs.setupOpen && /22,5/.test(cs.L) && cs.zones === 1, 'Одна температура с CAN (Harrier — однозонный климат)', cs);
  ok(/\bon\b/.test(cs.auto) && !/\bon\b/.test(cs.ac) && /unknown/.test(cs.fan), 'AUTO горит, A/C выключен, неизвестное (вентилятор) не выдумывается', cs);
  ok(/22,5/.test(cs.sb) && !cs.sbHidden, 'Температура климата на нижней панели', cs);
  ok(!/DEMO/.test(cs.text) && !/только чтение|ручками/.test(cs.text), 'На экране климата нет DEMO и служебных надписей', cs.text);
  await gp.evaluate(() => HL.app.onClimate({ ok: true, ts: Date.now(), tempL: 22.5, tempR: 22.5, power: true, auto: false, ac: true, dual: false,
    max: false, rear: true, recirc: true, mode: 'bilevel', fan: 4 })); await wait(gp, 100);
  const full = await gp.evaluate(() => {
    const el = document.querySelector('#scr-climate');
    const on = k => el.querySelector('[data-k=' + k + ']').classList.contains('on');
    return { rear: on('rearDefog'), recirc: on('recirc'), max: on('maxDef'), auto: on('auto'),
      mode: (el.querySelector('[data-c=modes] .on') || {}).dataset?.m, dual: !!el.querySelector('[data-k=dual]'), fan: el.querySelectorAll('[data-c=fanbar] [data-lvl].on').length,
      beams: el.querySelectorAll('.beam.on').length };
  });
  ok(full.rear && full.recirc && !full.max && !full.auto && full.mode === 'bilevel' && full.fan === 4 && full.beams > 0 && !full.dual,
    'Вся информация с панели: обогрев заднего, рециркуляция, режим обдува, вентилятор 4/7', full);
  await gp.evaluate(() => HL.app.onClimate({ ok: true, ts: Date.now(), tempL: 22.5, power: true, recirc: false, mode: 'face', fan: 2 })); await wait(gp, 100);
  ok(await gp.evaluate(() => document.querySelector('#scr-climate [data-k=recirc] use').getAttribute('href') === '#i-fresh' &&
    /Улица/.test(document.querySelector('#scr-climate [data-k=recirc]').textContent)), 'Воздух с улицы — значок и подпись меняются');
  const ro = await gp.evaluate(() => HL.app.climate.stepTemp(1).then(() => 'sent', e => e.message));
  ok(/ручками/.test(ro), 'Команды климату не отправляются (только чтение)', ro);
  ok(await gp.evaluate(() => !document.querySelector('#scr-climate [data-w], #scr-climate .tri, #scr-climate [data-mode]')), 'На экране климата нет кнопок управления');
  await gp.evaluate(() => HL.app.go('dashboard')); await wait(gp, 100);
  await gp.evaluate(() => HL.app.onClimate({ ok: true, ts: Date.now(), tempL: 24, tempR: 24, auto: true, ac: true, dual: null, fan: null })); await wait(gp, 400);
  const isl = await gp.evaluate(() => { const e = document.querySelector('.cl-island'); return { open: e.classList.contains('open'), t: e.textContent }; });
  ok(isl.open && /24,0°/.test(isl.t), 'Крутят ручку — сверху появляется плашка климата', isl);
  await wait(gp, 3300);
  ok(await gp.evaluate(() => !document.querySelector('.cl-island').classList.contains('open')), 'Плашка сама прячется через 3 секунды');
  await gp.evaluate(() => { window.__climJson = JSON.stringify({ ok: true, ts: Date.now() + 1000, tempL: 17.5, tempR: 17.5, auto: false, ac: false }); HL.app.climate.refresh(); }); await wait(gp, 100);
  ok(await gp.evaluate(() => /LO/.test(document.querySelector('[data-sbv=temp]').textContent)), 'Пропущенное событие подхватывается опросом (LO)');
  await gp.evaluate(() => HL.app.go('settings')); await wait(gp, 200);
  ok(await gp.evaluate(() => /Климат с CAN-декодера/.test(document.querySelector('#scr-settings').textContent)), 'В настройках есть строка «Климат с CAN»');

  console.log('\n[17] Верхняя строка как у Teyes: домой, громкость, сеть, ночь');
  ok(await gp.evaluate(() => ['home', 'vol', 'back'].every(k => !!document.querySelector('#topbar [data-sb2=' + k + ']'))), 'Сверху: «Домой», громкость, «Назад»');
  await gp.click('#topbar [data-sb2=home]'); await wait(gp, 150);
  ok(await gp.evaluate(() => HL.app.current === 'dashboard'), '«Домой» ведёт на главный экран');
  await gp.click('#topbar [data-sb2=vol]'); await wait(gp, 300);
  ok(await gp.evaluate(() => document.querySelector('.vol-pop').classList.contains('open') && document.querySelector('[data-vp=val]').textContent === '12'), 'Громкость: шкала с текущим значением магнитолы');
  await gp.evaluate(() => { const r = document.querySelector('[data-vp=range]'); r.value = 20; r.dispatchEvent(new Event('input', { bubbles: true })); }); await wait(gp, 100);
  ok(await gp.evaluate(() => window.__vol === 20 && document.querySelector('[data-vol]').textContent === '20'), 'Ползунок меняет громкость магнитолы');
  await gp.click('[data-vp=mute]'); await wait(gp, 100);
  ok(await gp.evaluate(() => window.__vol === 0), 'Кнопка «Без звука»');
  await gp.evaluate(() => HL.app.onVolume({ cur: 7, max: 30 })); await wait(gp, 100);
  ok(await gp.evaluate(() => document.querySelector('[data-vp=val]').textContent === '7'), 'Громкость с руля отображается');
  ok(await gp.evaluate(() => !document.querySelector('[data-st=net]').classList.contains('hidden')), 'Значок сети в верхней строке');
  await gp.evaluate(() => { window.__netInfo = { type: 'wifi', wifi: { on: true, level: 2 }, cell: { sim: true, level: 3, gen: '4G' } }; HL.modules.statusbar.refresh(); }); await wait(gp, 100);
  const sg = await gp.evaluate(() => ({
    w: document.querySelectorAll('[data-st=wifi] .lit').length, c: document.querySelectorAll('[data-st=cell] .lit').length,
    gen: document.querySelector('[data-st=cell] [data-gen]').textContent, generic: document.querySelector('[data-st=net]').classList.contains('hidden') }));
  ok(sg.w === 2 && sg.c === 3 && sg.gen === '4G' && sg.generic, 'Wi-Fi и SIM с уровнем сигнала как в штатной строке', sg);
  await gp.evaluate(() => { window.__netInfo = null; HL.modules.statusbar.refresh(); });
  const op = () => gp.evaluate(() => +document.querySelector('#night').style.opacity);
  const dayOp = await op();
  await gp.evaluate(() => { window.__night = true; HL.modules.statusbar.refresh(); }); await wait(gp, 100);
  ok(Math.abs(await op() - dayOp) < 0.01, 'По умолчанию ночью лаунчер не затемняет — подсветку убавляет прошивка');
  await gp.evaluate(() => { window.__night = false; HL.modules.statusbar.refresh(); HL.store.set('nightBrightness', 55); }); await wait(gp, 100);
  ok(await gp.evaluate(() => document.querySelector('[data-st=night]').classList.contains('hidden')), 'Днём значка ночи нет');
  await gp.evaluate(() => { window.__night = true; HL.modules.statusbar.refresh(); }); await wait(gp, 100);
  const nightOp = await op();
  ok(nightOp > dayOp + 0.2 && await gp.evaluate(() => !document.querySelector('[data-st=night]').classList.contains('hidden')), 'Включили фары (ночной режим) — интерфейс темнее', { dayOp, nightOp });
  await gp.evaluate(() => HL.store.set('autoNight', false)); await wait(gp, 50);
  ok(Math.abs(await op() - dayOp) < 0.01, 'Без «следовать за фарами» яркость не меняется');
  await gp.evaluate(() => { HL.store.set('autoNight', true); window.__night = false; HL.modules.statusbar.refresh(); }); await wait(gp, 50);
  ok(Math.abs(await op() - dayOp) < 0.01, 'Выключили фары — обычная яркость');
  console.log('\n[18] Главный экран: скорость появляется в движении, сцена по фарам');
  await gp.evaluate(() => HL.app.go('dashboard')); await wait(gp, 100);
  const mv = () => gp.evaluate(() => document.querySelector('.home.show').classList.contains('moving'));
  await gp.evaluate(() => { HL.gps._fix(0, 4, 9); HL.gps._fix(0, 4, 9); HL.gps._fix(0, 4, 9); }); await wait(gp, 2800);
  ok(!(await mv()), 'Машина стоит — км/ч на экране нет');
  await gp.evaluate(() => { for (let i = 0; i < 6; i++) HL.gps._fix(40 / 3.6, 4, 9); }); await wait(gp, 100);
  ok(await mv(), 'Поехали — км/ч плавно появляется');
  await gp.evaluate(() => { for (let i = 0; i < 12; i++) HL.gps._fix(0, 4, 9); }); await wait(gp, 500);
  ok(await mv(), 'Короткая остановка — цифры не мигают');
  await wait(gp, 2600);
  ok(!(await mv()), 'Встали — через пару секунд км/ч исчезает');
  await gp.route('https://api.open-meteo.com/**', r => { window_meteo = r.request().url(); r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ current: { temperature_2m: -4.4 } }) }); });
  await gp.evaluate(() => { HL.outside.source = null; HL.outside.fetch(); }); await wait(gp, 400);
  const ot = await gp.evaluate(() => { const b = document.querySelector('[data-h=outside]'); return { hidden: b.classList.contains('hidden'), t: b.textContent }; });
  ok(!ot.hidden && /−4°/.test(ot.t) && /погода/.test(ot.t), 'Улица: погода по месту на главном экране', ot);
  ok(/latitude=55\.8&longitude=37\.6/.test(window_meteo || ''), 'В запрос погоды уходит только примерное место (0,1°)', window_meteo);
  await gp.evaluate(() => HL.app.onClimate({ ok: true, ts: Date.now() + 99999, tempL: 22, outTemp: 3 })); await wait(gp, 100);
  const oc = await gp.evaluate(() => document.querySelector('[data-h=outside]').textContent);
  ok(/\+3°/.test(oc) && !/погода/.test(oc), 'Улица со штатной панели приоритетнее погоды', oc);
  const lights = () => gp.evaluate(() => document.querySelector('.stage').classList.contains('lights-on'));
  await gp.evaluate(() => { window.__night = true; HL.modules.statusbar.refresh(); }); await wait(gp, 100);
  ok(await lights(), 'Фары включены — сцена с горящими фарами');
  await gp.evaluate(() => { window.__night = false; HL.modules.statusbar.refresh(); }); await wait(gp, 100);
  ok(!(await lights()), 'Фары выключены — обычная сцена');
  await gp.evaluate(() => { window.__launched = []; HL.store.set('phonePackage', ''); }); await gp.click('#sysbar [data-launch=phone]'); await wait(gp, 300);
  ok(await gp.evaluate(() => HL.modules.launcher.pick === 'phone'), 'Телефон не выбран — открывается выбор приложения');
  await gp.evaluate(() => HL.modules.launcher.close());
  ok(await gp.evaluate(() => !!document.querySelector('#sysbar [data-launch=carplay]')), 'В нижней панели есть кнопка CarPlay');
  await gp.evaluate(() => { window.__launched = []; HL.store.set('carplayPackage', ''); }); await gp.click('#sysbar [data-launch=carplay]'); await wait(gp, 300);
  ok(await gp.evaluate(() => !!document.querySelector('#modal.open') && /AutoKit/.test(document.querySelector('#modal').textContent) && window.__launched.length === 0), 'CarPlay не установлен — предлагает установить AutoKit');
  await gp.click('#modal [data-r="1"]'); await wait(gp, 200);
  ok(await gp.evaluate(() => !!window.__inst && /autokit\.apk$/.test(window.__inst[0])), 'Кнопка «Установить AutoKit» запускает загрузку');
  await gp.evaluate(() => HL.app.onInstall({ state: 'downloading', name: 'AutoKit', pct: 40, allowed: true })); await wait(gp, 50);
  await gp.evaluate(() => HL.app.onInstall({ state: 'installer', name: 'AutoKit', pct: 100, allowed: true }));
  await gp.evaluate(() => HL.app.go('settings')); await wait(gp, 200);
  ok(await gp.evaluate(() => !!document.querySelector('input[name=apkUrl]') && /Установка приложений/.test(document.querySelector('.set').textContent)), 'Настройки: раздел «Установка приложений»');
  await gp.fill('input[name=apkUrl]', 'ftp://bad'); await gp.click('[data-do=instUrl]'); await wait(gp, 100);
  ok(await gp.evaluate(() => window.__inst.length === 1), 'Ссылка не https — не качаем');
  await gp.fill('input[name=apkUrl]', 'https://github.com/x/y/releases/download/v1/app.apk'); await gp.click('[data-do=instUrl]'); await wait(gp, 100);
  ok(await gp.evaluate(() => window.__inst[1] === 'https://github.com/x/y/releases/download/v1/app.apk'), 'APK по ссылке с GitHub — загрузка');
  await gp.evaluate(() => { HL.installer.state = { state: 'idle' }; window.__instAllowed = false; HL.installer.installAutoKit(); }); await wait(gp, 100);
  await gp.click('#modal [data-r="1"]'); await wait(gp, 100);
  ok(await gp.evaluate(() => window.__instPerm === 1 && window.__inst.length === 2), 'Нет разрешения — открываем настройку Android, не качаем');
  await gp.evaluate(() => { window.__instAllowed = true; HL.app.go('dashboard'); }); await wait(gp, 100);
  await gp.evaluate(() => { window.__extraApps = [{ pkg: 'com.zjinnova.zlink', cls: 'com.zjinnova.zlink.Main', label: 'ZLink' }]; HL.apps.load(); });
  await gp.click('#sysbar [data-launch=carplay]'); await wait(gp, 300);
  ok(await gp.evaluate(() => window.__launched[0] === 'com.zjinnova.zlink/com.zjinnova.zlink.Main' && HL.store.get('carplayPackage') === 'com.zjinnova.zlink'), 'CarPlay: ZLink найден и запускается сразу');
  const bar = await gp.evaluate(() => { const r = document.querySelector('#sysbar').getBoundingClientRect(); return [...document.querySelectorAll('#sysbar .sb-live > *')].every(b => { const q = b.getBoundingClientRect(); return q.right <= r.right + 1 && q.left >= r.left - 1; }); });
  ok(bar, 'Все кнопки нижней панели помещаются на экране');
  await gctx.close();
  // в браузере без моста GPS недоступен — остаётся DEMO
  ok(await page.evaluate(() => HL.gps.status === 'unavailable' && !HL.gps.active()), 'В браузере скорость — DEMO');

  ok(errors.length === 0, 'Нет ошибок JavaScript в консоли', errors);

  if (SHOTS) {
    console.log('\n[14] Скриншоты');
    const out = path.resolve(__dirname, '../docs/screenshots');
    for (const [w, h] of [[1024, 600], [800, 480], [1280, 720]]) {
      const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w === 1024 ? 2 : 1 });
      await p.goto(URL); await wait(p, 1200);
      await p.evaluate(() => HL.demoSim.applyPreset('city'));
      await wait(p, 9000);
      const screens = w === 1024 ? ['dashboard', 'climate', 'dvr', 'monitor', 'diagnostics', 'settings'] : ['dashboard'];
      for (const s of screens) {
        await p.evaluate(s => HL.app.go(s), s); await wait(p, 700);
        await p.screenshot({ path: `${out}/${s}-${w}x${h}.png` });
      }
      if (w === 1024) {
        await p.evaluate(() => { HL.app.go('dashboard'); HL.modules.demoPanel.open(); }); await wait(p, 600);
        await p.screenshot({ path: `${out}/demo-panel-${w}x${h}.png` });
      }
      await p.close();
    }
    console.log('  сохранено в docs/screenshots');
  }

  await browser.close();
  console.log(`\nИтог: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
