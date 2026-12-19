/* Предохранитель для работы с реальным оборудованием.
 *
 * Правила этой версии:
 *  1. Аппаратный режим ВЫКЛЮЧЕН и не может быть включён из интерфейса или localStorage.
 *  2. Даже после разблокировки (будущая версия) управляющие команды (запись в ЭБУ,
 *     сброс ошибок, команды климату) разрешаются только из явного белого списка
 *     и только после отметки о проверенной совместимости конкретного устройства.
 */
(function (HL) {
  'use strict';
  var HARDWARE_UNLOCKED = false; // константа сборки: менять только после проверки совместимости

  // Режимы OBD2, которые только ЧИТАЮТ данные.
  var OBD_READ_ONLY_MODES = ['01', '02', '03', '06', '07', '09', '0A'];
  // AT-команды ELM327, не воздействующие на автомобиль (настройка самого адаптера).
  var ELM_SAFE_AT = /^AT(Z|E[01]|L[01]|S[01]|H[01]|SP[0-9A]|DPN?|RV|I|@1|ST[0-9A-F]{1,2}|AT[0-2])$/i;

  var safety = {
    hardwareAllowed: function () { return HARDWARE_UNLOCKED; },
    /** Проверка команды для ELM327. Возвращает {ok, reason}. */
    checkObdCommand: function (cmd, opts) {
      var c = String(cmd).replace(/\s+/g, '').toUpperCase();
      if (/^AT/.test(c)) {
        return ELM_SAFE_AT.test(c) ? { ok: true } : { ok: false, reason: 'AT-команда вне белого списка: ' + c };
      }
      var mode = c.slice(0, 2);
      if (OBD_READ_ONLY_MODES.indexOf(mode) >= 0) return { ok: true };
      if (mode === '04') {
        return (opts && opts.allowClearDtc && HARDWARE_UNLOCKED)
          ? { ok: true }
          : { ok: false, reason: 'Сброс ошибок (режим 04) заблокирован до проверки совместимости' };
      }
      return { ok: false, reason: 'Режим ' + mode + ' может изменять состояние ЭБУ и заблокирован' };
    },
    /** Любая управляющая команда в штатные системы автомобиля. */
    checkControlCommand: function (system) {
      return { ok: false, reason: 'Управляющие команды в систему «' + system + '» заблокированы до отдельной проверки совместимости' };
    }
  };
  HL.safety = safety;
})(window.HL = window.HL || {});
