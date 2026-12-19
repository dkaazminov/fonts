/* DemoSim — виртуальный Toyota Harrier 1999 для DEMO MODE.
 * Все значения искусственные; интерфейс помечает их отметкой DEMO. */
(function (HL) {
  'use strict';
  var U = HL.util;

  // Параметры трансмиссии (4-ст. АКПП) и шин 215/70 R16
  var GEARS = [2.80, 1.53, 1.00, 0.71], FINAL = 3.93, TIRE_M = 2.24;
  var ENGINES = {
    '1MZ-FE': { idle: 700, red: 6000, max: 7000, name: '1MZ-FE 3.0 V6' },
    '5S-FE':  { idle: 750, red: 6000, max: 7000, name: '5S-FE 2.2 I4' }
  };
  // Сценарий автоматической поездки: [целевая скорость, длительность сек]
  var ROUTE = [[0, 6], [50, 14], [55, 10], [0, 10], [0, 4], [80, 16], [110, 18], [100, 12], [60, 10], [60, 8], [20, 8], [0, 8]];

  var sim = new HL.Emitter();
  sim.state = {
    engineOn: true, autoDrive: false, linkRpm: false,
    obdPlugged: true, cameraConnected: true,
    targets: { speed: 0, rpm: 720, coolant: 88, outside: -4, voltage: 14.1 },
    dtcs: { stored: [], pending: [] }
  };
  var v = { speed: 0, rpm: 720, coolant: 86, outside: -4, voltage: 14.1, load: 18, throttle: 14,
            iat: 6, maf: 3.2, timing: 10, stft1: 0, ltft1: 2.3, stft2: 0, ltft2: -1.6, o2s1: 0.45, gear: 1 };
  var t = 0, routeIdx = 0, routeT = 0, prevSpeed = 0;

  sim.engine = function () { return ENGINES[HL.store.get('engine')] || ENGINES['1MZ-FE']; };
  sim.values = function () { return v; };

  function rpmFromSpeed(speed) {
    var e = sim.engine();
    if (speed < 3) return e.idle;
    var wheelRpm = (speed / 3.6) / TIRE_M * 60;
    // выбираем передачу: самая высокая, где обороты >= 1350
    var g = 0;
    for (var i = GEARS.length - 1; i >= 0; i--) { if (wheelRpm * GEARS[i] * FINAL >= 1350) { g = i; break; } }
    v.gear = g + 1;
    return Math.max(e.idle, wheelRpm * GEARS[g] * FINAL);
  }

  sim.update = function (dt) {
    t += dt;
    var s = sim.state, tg = s.targets, e = sim.engine();
    var accel;
    if (s.autoDrive && s.engineOn) {
      routeT += dt;
      if (routeT > ROUTE[routeIdx][1]) { routeT = 0; routeIdx = (routeIdx + 1) % ROUTE.length; }
      var target = ROUTE[routeIdx][0];
      var rate = target > v.speed ? 2.6 : 4.5;
      v.speed = Math.max(0, U.approach(v.speed, target + (target ? U.noise(t * 0.3, 2) * 2 : 0), rate * dt));
      v.rpm = U.approach(v.rpm, rpmFromSpeed(v.speed) + (target > v.speed + 3 ? 450 : 0), 2200 * dt);
      tg.coolant = 89;
    } else if (s.engineOn) {
      v.speed = Math.max(0, U.approach(v.speed, tg.speed, 9 * dt));
      var rpmTarget = s.linkRpm ? rpmFromSpeed(v.speed) : Math.max(tg.rpm, 0);
      v.rpm = U.approach(v.rpm, rpmTarget, 2600 * dt);
    } else {
      v.speed = U.approach(v.speed, 0, 9 * dt);
      v.rpm = U.approach(v.rpm, 0, 3000 * dt);
    }
    v.rpm = U.clamp(v.rpm, 0, e.max);
    accel = (v.speed - prevSpeed) / Math.max(dt, 0.001); prevSpeed = v.speed;

    // температуры и напряжение
    var warm = s.autoDrive ? 0.25 : 2.5; // в ручном режиме быстрее, чтобы сценарии было видно сразу
    v.coolant = U.approach(v.coolant, tg.coolant, warm * dt);
    v.outside = U.approach(v.outside, tg.outside, 0.6 * dt);
    var vTarget = s.engineOn && v.rpm > 300 ? tg.voltage : Math.min(tg.voltage, 12.6);
    v.voltage = U.approach(v.voltage, vTarget, 0.4 * dt);

    // производные параметры двигателя
    var running = s.engineOn && v.rpm > 300;
    v.throttle = running ? U.clamp(11 + Math.max(0, accel) * 9 + v.speed * 0.12 + U.noise(t, 3), 0, 100) : 0;
    v.load = running ? U.clamp(14 + v.throttle * 0.55 + v.rpm / 400, 0, 100) : 0;
    v.maf = running ? Math.max(1.8, v.rpm * v.load / 4200) : 0;
    v.iat = v.outside + 6 + Math.max(0, 12 - v.speed * 0.1);
    v.timing = running ? U.clamp(8 + v.rpm / 260 - v.load * 0.12, -5, 45) : 0;
    v.stft1 = running ? U.noise(t * 3, 5) * 4 : 0;
    v.stft2 = running ? U.noise(t * 3, 7) * 4 : 0;
    v.o2s1 = running ? 0.45 + Math.sin(t * 6) * 0.38 : 0.05;
    sim.emit('tick', v);
  };

  /* ---------- управление из DEMO-панели ---------- */
  sim.set = function (key, value) {
    var s = sim.state;
    if (key in s.targets) { s.targets[key] = value; if (key === 'speed' || key === 'rpm') s.autoDrive = false; }
    else s[key] = value;
    if (key === 'cameraConnected') sim.emit('camera', value);
    if (key === 'obdPlugged') sim.emit('obd', value);
    if (key === 'engineOn' && !value) { s.autoDrive = false; s.targets.speed = 0; }
    if (key === 'autoDrive' && value) { s.engineOn = true; routeIdx = 0; routeT = 0; }
    sim.emit('change', key);
  };
  sim.PRESETS = {
    cold:     { name: 'Холодный пуск', engineOn: true,  speed: 0,   rpm: 1300, coolant: 60, outside: -18, voltage: 14.4, jump: { coolant: -15, outside: -18 } },
    parking:  { name: 'Холостой ход',  engineOn: true,  speed: 0,   rpm: 700,  coolant: 88, outside: -4,  voltage: 14.1 },
    city:     { name: 'Город',         engineOn: true,  speed: 48,  rpm: 1900, coolant: 89, outside: -4,  voltage: 14.0, linkRpm: true },
    highway:  { name: 'Трасса',        engineOn: true,  speed: 110, rpm: 2400, coolant: 90, outside: -4,  voltage: 14.0, linkRpm: true },
    overheat: { name: 'Перегрев',      engineOn: true,  speed: 15,  rpm: 1100, coolant: 117, outside: 32, voltage: 13.8 },
    lowbat:   { name: 'Слабый АКБ',    engineOn: false, speed: 0,   rpm: 0,    coolant: 40, outside: -4,  voltage: 11.7 }
  };
  sim.applyPreset = function (id) {
    var p = sim.PRESETS[id]; if (!p) return;
    var s = sim.state;
    s.autoDrive = false; s.engineOn = p.engineOn; s.linkRpm = !!p.linkRpm;
    ['speed', 'rpm', 'coolant', 'outside', 'voltage'].forEach(function (k) { s.targets[k] = p[k]; });
    if (p.jump) Object.keys(p.jump).forEach(function (k) { v[k] = p.jump[k]; });
    sim.emit('change', 'preset');
  };
  sim.injectDtc = function (code, pending) {
    var list = pending ? sim.state.dtcs.pending : sim.state.dtcs.stored;
    if (list.indexOf(code) < 0) list.push(code);
    sim.emit('change', 'dtc');
  };
  sim.clearDtcs = function () { sim.state.dtcs.stored = []; sim.state.dtcs.pending = []; sim.emit('change', 'dtc'); };
  sim.ENGINES = ENGINES;

  HL.demoSim = sim;
})(window.HL = window.HL || {});
