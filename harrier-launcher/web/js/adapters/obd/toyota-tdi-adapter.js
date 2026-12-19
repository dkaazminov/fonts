/* ToyotaTDIAdapter — место для интеграции с Toyota Diagnostic Interface.
 *
 * Контекст Harrier 1999 (MCU1x / SXU1x):
 *  • JDM-версии этого периода часто НЕ поддерживают стандартный OBD2 (SAE J1979):
 *    используется собственная диагностика Toyota (разъём DLC1 под капотом,
 *    чтение кодов миганием Check Engine при замыкании TE1–E1, либо K-line по протоколу Toyota).
 *  • Lexus RX300 (рынок США) того же поколения поддерживает OBD2 по ISO 9141-2.
 * Поэтому реализация требует проверки конкретного автомобиля: тип разъёма, протокол, ЭБУ.
 * До проверки адаптер помечен как недоступный и не выполняет никаких действий.
 */
(function (HL) {
  'use strict';
  function ToyotaTDIAdapter() {
    HL.OBDAdapter.call(this, 'toyota-tdi', 'Toyota Diagnostic Interface');
    this.status = 'unavailable';
  }
  ToyotaTDIAdapter.prototype = Object.create(HL.OBDAdapter.prototype);
  ToyotaTDIAdapter.prototype.constructor = ToyotaTDIAdapter;
  ToyotaTDIAdapter.prototype.getInfo = function () {
    return { id: this.id, name: this.name, transport: 'K-line / DLC1 / DLC3', protocol: 'Toyota (требует проверки)',
             demo: false, readOnly: true, note: 'Планируется: требуется проверка разъёма и протокола конкретного автомобиля' };
  };
  ToyotaTDIAdapter.prototype.connect = function () {
    return Promise.reject(new Error('Toyota TDI: интеграция планируется после проверки совместимости'));
  };
  ToyotaTDIAdapter.prototype.disconnect = function () { return Promise.resolve(); };
  HL.ToyotaTDIAdapter = ToyotaTDIAdapter;
})(window.HL = window.HL || {});
