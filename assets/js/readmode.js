/* 보기 모드(기본 / 크게 / 아주 크게·고대비) — 허브와 자체 위젯이 함께 씁니다.
 * <head> 에서 먼저 실행해 화면이 깜빡이지 않게 하고, 같은 출처의 iframe 은 storage 이벤트로 바로 따라옵니다. */
(function () {
  'use strict';
  var KEY = 'calc-hub:v1:read-mode';
  var MODES = ['base', 'large', 'xl'];
  var root = document.documentElement;
  var current = 'base';

  function stored() {
    try {
      var v = localStorage.getItem(KEY);
      return MODES.indexOf(v) >= 0 ? v : 'base';
    } catch (e) {
      return current;
    }
  }
  function sync() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-read-set]'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-read-set') === current));
    });
  }
  function apply(mode) {
    current = mode;
    root.setAttribute('data-read', mode);
    sync();
  }

  apply(stored());
  document.addEventListener('DOMContentLoaded', sync);
  window.addEventListener('pageshow', function () { apply(stored()); });
  window.addEventListener('storage', function (e) {
    if (e.key === KEY || e.key === null) apply(stored());
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-read-set]');
    if (!b) return;
    var mode = b.getAttribute('data-read-set');
    try { localStorage.setItem(KEY, mode); } catch (err) { /* 저장 불가 환경에서는 이 화면에만 적용 */ }
    apply(mode);
  });
})();
