/* ClimateAdapter — абстрактный интерфейс климат-контроля.
 *
 * Состояние (getState()):
 *   power, auto, ac, recirc, rearDefog:boolean; rearDefogLeft: сек;
 *   temp: 17.5..32.5 (17.5 = LO, 32.5 = HI, шаг 0.5); fan: 1..7;
 *   mode: 'face' | 'bilevel' | 'feet' | 'feetdef' | 'def';
 *   cabin: температура салона (°C|null)
 * Команды (возвращают Promise): setTemp, stepTemp, setFan, stepFan, setMode, toggle(key)
 *   key ∈ power | auto | ac | recirc | rearDefog | frontDefrost
 * События: 'state' (state)
 *
 * Harrier 1-го поколения — однозонный автоматический климат-контроль, поэтому температура одна.
 */
(function (HL) {
  'use strict';
  var T_MIN = 17.5, T_MAX = 32.5;
  var MODES = ['face', 'bilevel', 'feet', 'feetdef', 'def'];
  var MODE_NAMES = { face: 'Лицо', bilevel: 'Лицо + ноги', feet: 'Ноги', feetdef: 'Ноги + стекло', def: 'Лобовое стекло' };
  var REAR_DEFOG_SEC = 15 * 60; // штатный таймер Toyota

  function ClimateAdapter(id, name) { HL.Emitter.call(this); this.id = id; this.name = name; }
  HL.Emitter.mixin(ClimateAdapter);
  var NI = function (n) { return function () { return Promise.reject(new Error('ClimateAdapter.' + n + ' не реализован')); }; };
  ['setTemp', 'stepTemp', 'setFan', 'stepFan', 'setMode', 'toggle'].forEach(function (n) { ClimateAdapter.prototype[n] = NI(n); });
  ClimateAdapter.prototype.getState = function () { return null; };
  ClimateAdapter.prototype.getInfo = function () { return { id: this.id, name: this.name, demo: false }; };

  ClimateAdapter.formatTemp = function (t) {
    if (t === null || t === undefined) return '--';
    if (t <= T_MIN) return 'LO';
    if (t >= T_MAX) return 'HI';
    return t.toFixed(1).replace('.', ',');
  };
  ClimateAdapter.MODES = MODES;
  ClimateAdapter.MODE_NAMES = MODE_NAMES;
  ClimateAdapter.T_MIN = T_MIN; ClimateAdapter.T_MAX = T_MAX;
  /** Какие зоны обдува активны в режиме. */
  ClimateAdapter.zones = function (mode) {
    return { face: mode === 'face' || mode === 'bilevel',
             feet: mode === 'bilevel' || mode === 'feet' || mode === 'feetdef',
             glass: mode === 'feetdef' || mode === 'def' };
  };

  /* ---------------- DEMO: виртуальный климат ---------------- */
  var KEY = 'hl.demoClimate.v1';
  function DemoClimateAdapter() {
    ClimateAdapter.call(this, 'demo-climate', 'Виртуальный климат (DEMO)');
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    this.s = Object.assign({
      power: true, auto: true, ac: true, recirc: false, rearDefog: false, rearDefogLeft: 0,
      temp: 22.0, fan: 3, mode: 'face', cabin: 27.0, _prevMode: 'face'
    }, saved || {});
    this.s.rearDefog = false; this.s.rearDefogLeft = 0;
  }
  DemoClimateAdapter.prototype = Object.create(ClimateAdapter.prototype);
  DemoClimateAdapter.prototype.constructor = DemoClimateAdapter;
  DemoClimateAdapter.prototype.getInfo = function () { return { id: this.id, name: this.name, demo: true }; };
  DemoClimateAdapter.prototype.getState = function () { var c = Object.assign({}, this.s); delete c._prevMode; return c; };
  DemoClimateAdapter.prototype._changed = function () {
    try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch (e) {}
    this.emit('state', this.getState());
    return Promise.resolve(this.getState());
  };
  DemoClimateAdapter.prototype._on = function () { if (!this.s.power) this.s.power = true; };

  DemoClimateAdapter.prototype.setTemp = function (t) {
    this.s.temp = Math.round(HL.util.clamp(t, T_MIN, T_MAX) * 2) / 2;
    return this._changed();
  };
  DemoClimateAdapter.prototype.stepTemp = function (d) { return this.setTemp(this.s.temp + d * 0.5); };
  DemoClimateAdapter.prototype.setFan = function (n) {
    this._on(); this.s.auto = false;
    this.s.fan = HL.util.clamp(Math.round(n), 1, 7);
    return this._changed();
  };
  DemoClimateAdapter.prototype.stepFan = function (d) { return this.setFan(this.s.fan + d); };
  DemoClimateAdapter.prototype.setMode = function (m) {
    if (MODES.indexOf(m) < 0) return Promise.reject(new Error('Неизвестный режим ' + m));
    this._on(); this.s.auto = false;
    if (m === 'def' && this.s.mode !== 'def') { this.s._prevMode = this.s.mode; this.s.ac = true; this.s.recirc = false; }
    this.s.mode = m;
    return this._changed();
  };
  DemoClimateAdapter.prototype.toggle = function (key) {
    var s = this.s;
    switch (key) {
      case 'power': s.power = !s.power; break;
      case 'auto': if (!s.power || !s.auto) { s.power = true; s.auto = true; this._autoStep(true); } else { s.auto = false; } break;
      case 'ac': this._on(); s.ac = !s.ac; break;
      case 'recirc': s.recirc = !s.recirc; break;
      case 'rearDefog': s.rearDefog = !s.rearDefog; s.rearDefogLeft = s.rearDefog ? REAR_DEFOG_SEC : 0; break;
      case 'frontDefrost':
        if (s.mode === 'def' && s.power) { s.mode = s._prevMode && s._prevMode !== 'def' ? s._prevMode : 'face'; }
        else { this._on(); s._prevMode = s.mode; s.mode = 'def'; s.auto = false; s.ac = true; s.recirc = false; if (s.fan < 4) s.fan = 4; }
        break;
      default: return Promise.reject(new Error('Неизвестная функция ' + key));
    }
    return this._changed();
  };

  /** Логика AUTO: вентилятор и направление по разнице «салон ↔ уставка». */
  DemoClimateAdapter.prototype._autoStep = function (force) {
    var s = this.s; if (!s.auto || !s.power) return false;
    var target = s.temp <= T_MIN ? 16 : (s.temp >= T_MAX ? 32 : s.temp);
    var diff = s.cabin - target;
    var fan = HL.util.clamp(Math.round(1 + Math.abs(diff) * 0.9), 1, 7);
    var mode = diff > 1 ? 'face' : (diff < -3 ? 'feet' : 'bilevel');
    var out = HL.demoSim ? HL.demoSim.values().outside : 20;
    var ac = out > 3;
    var changed = force || fan !== s.fan || mode !== s.mode || ac !== s.ac;
    s.fan = fan; s.mode = mode; s.ac = ac;
    return changed;
  };
  /** Вызывается раз в секунду: моделирует салон, AUTO и таймер обогрева заднего стекла. */
  DemoClimateAdapter.prototype.tick = function (dt) {
    var s = this.s, sim = HL.demoSim ? HL.demoSim.values() : { outside: 20, coolant: 90 };
    var changed = false;
    if (s.power) {
      var target = s.temp <= T_MIN ? 16 : (s.temp >= T_MAX ? 32 : s.temp);
      // нагрев возможен только при прогретом двигателе
      if (target > s.cabin && sim.coolant < 45) target = s.cabin + (sim.coolant - 20) * 0.02;
      if (target < s.cabin && !s.ac) target = Math.max(target, sim.outside + 2);
      s.cabin += (target - s.cabin) * 0.004 * s.fan * dt;
    } else {
      s.cabin += (sim.outside + 4 - s.cabin) * 0.002 * dt;
    }
    if (this._autoStep(false)) changed = true;
    if (s.rearDefog) {
      s.rearDefogLeft = Math.max(0, s.rearDefogLeft - dt);
      if (s.rearDefogLeft <= 0) s.rearDefog = false;
      changed = true;
    }
    this.emit('tick', this.getState());
    if (changed) this._changed();
  };

  /* ---------------- Штатная система (будущее) ----------------
   * Возможный путь интеграции для Harrier 1-го поколения: шина AVC-LAN (в комплектациях с EMV
   * климат управлялся с сенсорного экрана) или эмуляция кнопок панели через отдельный модуль.
   * Требует проверки. Все команды сейчас отклоняются предохранителем. */
  function VehicleClimateAdapter() { ClimateAdapter.call(this, 'vehicle-climate', 'Штатный климат (AVC-LAN, не подключён)'); }
  VehicleClimateAdapter.prototype = Object.create(ClimateAdapter.prototype);
  VehicleClimateAdapter.prototype.constructor = VehicleClimateAdapter;
  ['setTemp', 'stepTemp', 'setFan', 'stepFan', 'setMode', 'toggle'].forEach(function (n) {
    VehicleClimateAdapter.prototype[n] = function () {
      return Promise.reject(new Error(HL.safety.checkControlCommand('климат').reason));
    };
  });

  /* ---------------- CAN-декодер через штатную панель (только чтение) ----------------
   * Android-служба ClimateReader читает всплывающую панель климата прошивки
   * (её рисует программа CAN-декодера) и передаёт сюда значения.
   * Управлять климатом с экрана нельзя: декодер принимает команды только от ручек панели,
   * а отправка команд в автомобиль заблокирована предохранителем. */
  var READ_ONLY_MSG = 'Климат управляется ручками на панели. Лаунчер только показывает значения с CAN-декодера.';
  function CanClimateAdapter() {
    ClimateAdapter.call(this, 'can-climate', 'CAN-декодер (только чтение)');
    this.readOnly = true;
    this.access = 'unknown';   // off | starting | on | unsupported
    this.s = { power: null, auto: null, ac: null, dual: null, recirc: null, rearDefog: null, maxDef: null, rearDefogLeft: 0,
               temp: null, tempL: null, tempR: null, fan: null, mode: null, cabin: null, updated: null, ok: false };
  }
  CanClimateAdapter.prototype = Object.create(ClimateAdapter.prototype);
  CanClimateAdapter.prototype.constructor = CanClimateAdapter;
  CanClimateAdapter.prototype.getState = function () { return Object.assign({}, this.s); };
  CanClimateAdapter.prototype.getInfo = function () { return { id: this.id, name: this.name, demo: false, readOnly: true }; };
  ['setTemp', 'stepTemp', 'setFan', 'stepFan', 'setMode', 'toggle'].forEach(function (n) {
    CanClimateAdapter.prototype[n] = function () { return Promise.reject(new Error(READ_ONLY_MSG)); };
  });
  CanClimateAdapter.READ_ONLY_MSG = READ_ONLY_MSG;
  /** Данные от ClimateReader: {ok, pkg, ts, tempL, tempR, auto, ac, dual, power, fan}. */
  CanClimateAdapter.prototype.feed = function (d) {
    if (!d || !d.ok) return;
    var s = this.s, num = function (v) { return typeof v === 'number' && isFinite(v) ? v : null; };
    var b = function (v) { return v === true ? true : (v === false ? false : null); };
    s.ok = true;
    s.tempL = num(d.tempL); s.tempR = num(d.tempR);
    if (s.tempR === null) s.tempR = s.tempL;
    s.temp = s.tempL;
    s.auto = b(d.auto); s.ac = b(d.ac); s.dual = b(d.dual); s.fan = num(d.fan);
    s.maxDef = b(d.max); s.rearDefog = b(d.rear); s.recirc = b(d.recirc);
    s.mode = MODES.indexOf(d.mode) >= 0 ? d.mode : null;
    // POWER: если прошивка отмечает кнопку — берём её; иначе климат работает, когда есть температура
    s.power = d.power === false ? false : s.temp !== null;
    s.updated = d.ts || Date.now();
    s.pkg = d.pkg || null;
    if (typeof d.outTemp === 'number' && HL.outside) HL.outside.fromCan(d.outTemp);
    this.emit('state', this.getState());
  };
  CanClimateAdapter.prototype.setAccess = function (a) {
    if (a === this.access) return;
    this.access = a;
    this.emit('access', a);
  };
  /** Опрос моста: включено ли чтение и последнее состояние (на случай, если событие пропущено). */
  CanClimateAdapter.prototype.refresh = function () {
    var b = window.AndroidBridge;
    if (!b || !b.climateAccess) { this.setAccess('unsupported'); return; }
    try { this.setAccess(b.climateAccess()); } catch (e) { this.setAccess('unsupported'); return; }
    try { var j = b.getClimate(); if (j) { var d = JSON.parse(j); if (!this.s.updated || d.ts > this.s.updated) this.feed(d); } } catch (e) {}
  };
  CanClimateAdapter.prototype.openAccess = function () {
    var b = window.AndroidBridge;
    return !!(b && b.openClimateAccess && b.openClimateAccess());
  };

  HL.ClimateAdapter = ClimateAdapter;
  HL.CanClimateAdapter = CanClimateAdapter;
  HL.DemoClimateAdapter = DemoClimateAdapter;
  HL.VehicleClimateAdapter = VehicleClimateAdapter;
})(window.HL = window.HL || {});
