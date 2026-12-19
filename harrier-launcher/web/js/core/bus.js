/* Минимальный EventEmitter + глобальная шина событий приложения. */
(function (HL) {
  'use strict';
  function Emitter() { this._h = {}; }
  Emitter.prototype.on = function (ev, fn) {
    (this._h[ev] = this._h[ev] || []).push(fn);
    var self = this;
    return function off() { self.off(ev, fn); };
  };
  Emitter.prototype.off = function (ev, fn) {
    var l = this._h[ev]; if (!l) return;
    var i = l.indexOf(fn); if (i >= 0) l.splice(i, 1);
  };
  Emitter.prototype.emit = function (ev, data) {
    var l = this._h[ev]; if (!l) return;
    l.slice().forEach(function (fn) {
      try { fn(data); } catch (e) { console.error('[bus]', ev, e); }
    });
  };
  /** Подмешивает Emitter в прототип класса-наследника. */
  Emitter.mixin = function (Ctor) {
    ['on', 'off', 'emit'].forEach(function (k) { Ctor.prototype[k] = Emitter.prototype[k]; });
  };
  HL.Emitter = Emitter;
  HL.bus = new Emitter();
})(window.HL = window.HL || {});
