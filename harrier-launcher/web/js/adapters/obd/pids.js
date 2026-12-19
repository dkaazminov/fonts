/* Таблица параметров OBD2 (SAE J1979, режим 01): декодеры ответов и кодировщики для DEMO.
 * Декодеры используются и реальным ELM327-адаптером, и DEMO-адаптером
 * (DEMO кодирует значения в «сырые» байты и пропускает их через тот же декодер). */
(function (HL) {
  'use strict';
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var byte = function (v) { return clamp(Math.round(v), 0, 255); };
  var word = function (v) { v = clamp(Math.round(v), 0, 65535); return [v >> 8, v & 255]; };

  // key — ключ в VehicleService; bytes — длина полезной нагрузки
  var PIDS = {
    '04': { key: 'load',     name: 'Нагрузка двигателя',          unit: '%',     bytes: 1, digits: 0, min: 0, max: 100,
            dec: function (a) { return a * 100 / 255; },            enc: function (v) { return [byte(v * 255 / 100)]; } },
    '05': { key: 'coolant',  name: 'Температура ОЖ',              unit: '°C',    bytes: 1, digits: 0, min: -40, max: 130,
            dec: function (a) { return a - 40; },                   enc: function (v) { return [byte(v + 40)]; } },
    '06': { key: 'stft1',    name: 'Краткоср. коррекция топлива, банк 1', unit: '%', bytes: 1, digits: 1, min: -25, max: 25,
            dec: function (a) { return (a - 128) * 100 / 128; },   enc: function (v) { return [byte(v * 128 / 100 + 128)]; } },
    '07': { key: 'ltft1',    name: 'Долгоср. коррекция топлива, банк 1',  unit: '%', bytes: 1, digits: 1, min: -25, max: 25,
            dec: function (a) { return (a - 128) * 100 / 128; },   enc: function (v) { return [byte(v * 128 / 100 + 128)]; } },
    '08': { key: 'stft2',    name: 'Краткоср. коррекция топлива, банк 2', unit: '%', bytes: 1, digits: 1, min: -25, max: 25,
            dec: function (a) { return (a - 128) * 100 / 128; },   enc: function (v) { return [byte(v * 128 / 100 + 128)]; } },
    '09': { key: 'ltft2',    name: 'Долгоср. коррекция топлива, банк 2',  unit: '%', bytes: 1, digits: 1, min: -25, max: 25,
            dec: function (a) { return (a - 128) * 100 / 128; },   enc: function (v) { return [byte(v * 128 / 100 + 128)]; } },
    '0B': { key: 'map',      name: 'Давление во впуске (MAP)',    unit: 'кПа',   bytes: 1, digits: 0, min: 0, max: 255,
            dec: function (a) { return a; },                        enc: function (v) { return [byte(v)]; } },
    '0C': { key: 'rpm',      name: 'Обороты двигателя',           unit: 'об/мин', bytes: 2, digits: 0, min: 0, max: 8000,
            dec: function (a, b) { return (a * 256 + b) / 4; },     enc: function (v) { return word(v * 4); } },
    '0D': { key: 'speed',    name: 'Скорость',                    unit: 'км/ч',  bytes: 1, digits: 0, min: 0, max: 255,
            dec: function (a) { return a; },                        enc: function (v) { return [byte(v)]; } },
    '0E': { key: 'timing',   name: 'Угол опережения зажигания',   unit: '°',     bytes: 1, digits: 1, min: -64, max: 63.5,
            dec: function (a) { return a / 2 - 64; },               enc: function (v) { return [byte((v + 64) * 2)]; } },
    '0F': { key: 'iat',      name: 'Температура воздуха на впуске', unit: '°C',  bytes: 1, digits: 0, min: -40, max: 215,
            dec: function (a) { return a - 40; },                   enc: function (v) { return [byte(v + 40)]; } },
    '10': { key: 'maf',      name: 'Массовый расход воздуха (MAF)', unit: 'г/с', bytes: 2, digits: 1, min: 0, max: 655,
            dec: function (a, b) { return (a * 256 + b) / 100; },   enc: function (v) { return word(v * 100); } },
    '11': { key: 'throttle', name: 'Положение дросселя',          unit: '%',     bytes: 1, digits: 0, min: 0, max: 100,
            dec: function (a) { return a * 100 / 255; },            enc: function (v) { return [byte(v * 255 / 100)]; } },
    '14': { key: 'o2s1',     name: 'Датчик O2, банк 1, датчик 1', unit: 'В',     bytes: 2, digits: 2, min: 0, max: 1.275,
            dec: function (a) { return a / 200; },                  enc: function (v) { return [byte(v * 200), 255]; } },
    '2F': { key: 'fuel',     name: 'Уровень топлива',             unit: '%',     bytes: 1, digits: 0, min: 0, max: 100,
            dec: function (a) { return a * 100 / 255; },            enc: function (v) { return [byte(v * 255 / 100)]; } },
    '42': { key: 'ecuVolt',  name: 'Напряжение блока управления', unit: 'В',     bytes: 2, digits: 1, min: 0, max: 65,
            dec: function (a, b) { return (a * 256 + b) / 1000; },  enc: function (v) { return word(v * 1000); } },
    '46': { key: 'ambient',  name: 'Температура окружающего воздуха', unit: '°C', bytes: 1, digits: 0, min: -40, max: 215,
            dec: function (a) { return a - 40; },                   enc: function (v) { return [byte(v + 40)]; } }
  };

  function hex2(n) { return (n < 16 ? '0' : '') + n.toString(16).toUpperCase(); }
  function toBytes(str) {
    var clean = String(str).replace(/[^0-9A-Fa-f]/g, '');
    var out = [];
    for (var i = 0; i + 1 < clean.length; i += 2) out.push(parseInt(clean.substr(i, 2), 16));
    return out;
  }

  var pids = {
    table: PIDS,
    byKey: function (key) {
      for (var p in PIDS) if (PIDS[p].key === key) return { pid: p, def: PIDS[p] };
      return null;
    },
    /** Разбор ответа режима 01, например "41 0C 1A F8" → {pid:'0C', key:'rpm', value:1726}. */
    decode: function (resp) {
      var lines = String(resp).split(/[\r\n>]+/);
      for (var i = 0; i < lines.length; i++) {
        var b = toBytes(lines[i]);
        if (b.length >= 3 && b[0] === 0x41) {
          var pid = hex2(b[1]);
          var def = PIDS[pid];
          if (!def) return { pid: pid, error: 'unknown-pid' };
          if (b.length < 2 + def.bytes) return { pid: pid, error: 'short-response' };
          return { pid: pid, key: def.key, value: def.dec(b[2], b[3]) };
        }
      }
      if (/NO DATA/i.test(resp)) return { error: 'no-data' };
      return { error: 'bad-response' };
    },
    /** Обратная операция для DEMO и тестов: значение → строка ответа ЭБУ. */
    encode: function (pid, value) {
      var def = PIDS[pid];
      var bytes = [0x41, parseInt(pid, 16)].concat(def.enc(value));
      return bytes.map(hex2).join(' ');
    },
    /** Разбор маски поддерживаемых PID: "41 00 BE 1F A8 13" → ['01','03','04',...]. */
    parseSupported: function (resp) {
      var b = toBytes(resp);
      if (b.length < 6 || b[0] !== 0x41) return [];
      var base = b[1], out = [];
      for (var i = 0; i < 32; i++) {
        var byteIdx = 2 + (i >> 3), bit = 7 - (i & 7);
        if (b[byteIdx] & (1 << bit)) out.push(hex2(base + i + 1));
      }
      return out;
    },
    encodeSupported: function (base, list) {
      var mask = [0, 0, 0, 0];
      list.forEach(function (p) {
        var n = parseInt(p, 16) - base - 1;
        if (n >= 0 && n < 32) mask[n >> 3] |= 1 << (7 - (n & 7));
      });
      return [0x41, base].concat(mask).map(hex2).join(' ');
    },
    /** Разбор ответа режима 03/07: "43 01 71 03 00 00 00" → ['P0171','P0300']. */
    parseDTCs: function (resp, modeByte) {
      modeByte = modeByte || 0x43;
      var codes = [];
      String(resp).split(/[\r\n>]+/).forEach(function (line) {
        var b = toBytes(line);
        if (!b.length || b[0] !== modeByte) return;
        for (var i = 1; i + 1 < b.length; i += 2) {
          var A = b[i], B = b[i + 1];
          if (A === 0 && B === 0) continue;
          var sys = 'PCBU'[A >> 6];
          var code = sys + ((A >> 4) & 3) + (A & 15).toString(16).toUpperCase() + hex2(B);
          if (codes.indexOf(code) < 0) codes.push(code);
        }
      });
      return codes;
    },
    encodeDTCs: function (codes, modeByte) {
      var bytes = [];
      codes.forEach(function (c) {
        var sys = 'PCBU'.indexOf(c[0]);
        var A = (sys << 6) | (parseInt(c[1], 16) << 4) | parseInt(c[2], 16);
        bytes.push(A, parseInt(c.substr(3, 2), 16));
      });
      if (!bytes.length) bytes = [0, 0, 0, 0, 0, 0];
      while (bytes.length % 6) bytes.push(0);
      var lines = [];
      for (var i = 0; i < bytes.length; i += 6) {
        lines.push([modeByte || 0x43].concat(bytes.slice(i, i + 6)).map(hex2).join(' '));
      }
      return lines.join('\r');
    },
    toBytes: toBytes
  };
  HL.pids = pids;
})(window.HL = window.HL || {});
