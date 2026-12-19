/* CANAdapter — абстрактный интерфейс шины CAN (через CAN-декодер магнитолы или внешний модуль).
 *
 * Интерфейс:
 *   getCompatibility() → { status:'unverified'|'unsupported'|'verified', note }
 *   connect()/disconnect() → Promise
 *   subscribe(signalId, cb) → unsubscribe()
 *   (запись в шину интерфейсом не предусмотрена)
 *
 * ВАЖНО: по имеющимся данным, в Toyota Harrier 1-го поколения (1997–2003) штатной CAN-шины
 * нет — блоки связаны отдельной проводкой и мультиплексными линиями Toyota (BEAN / AVC-LAN
 * в комплектациях с EMV). Поэтому CAN используется ТОЛЬКО после подтверждения совместимости.
 */
(function (HL) {
  'use strict';
  function CANAdapter(id, name) { HL.Emitter.call(this); this.id = id; this.name = name; this.status = 'unavailable'; }
  HL.Emitter.mixin(CANAdapter);
  CANAdapter.prototype.getCompatibility = function () { return { status: 'unverified', note: '' }; };
  CANAdapter.prototype.connect = function () { return Promise.reject(new Error('CANAdapter.connect не реализован')); };
  CANAdapter.prototype.disconnect = function () { return Promise.resolve(); };
  CANAdapter.prototype.subscribe = function () { return function () {}; };

  function UnverifiedCANAdapter() { CANAdapter.call(this, 'can', 'CAN-шина'); }
  UnverifiedCANAdapter.prototype = Object.create(CANAdapter.prototype);
  UnverifiedCANAdapter.prototype.constructor = UnverifiedCANAdapter;
  UnverifiedCANAdapter.prototype.getCompatibility = function () {
    return { status: 'unverified',
      note: 'Совместимость не подтверждена. У Harrier 1999 штатная CAN-шина, вероятнее всего, отсутствует; ' +
            'модуль отключён. Возможные альтернативы — OBD (K-line), AVC-LAN, аналоговые датчики.' };
  };
  UnverifiedCANAdapter.prototype.connect = function () {
    return Promise.reject(new Error('CAN отключён: совместимость с автомобилем не подтверждена'));
  };

  HL.CANAdapter = CANAdapter;
  HL.UnverifiedCANAdapter = UnverifiedCANAdapter;
})(window.HL = window.HL || {});
