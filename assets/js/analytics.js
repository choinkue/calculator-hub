/* 유입 분석. 설정이 꺼져 있으면 저장도 전송도 하지 않습니다.
 * 이 모듈의 실패가 계산·화면을 막지 않도록 모든 진입점을 try/catch로 감쌉니다.
 * 입력 숫자·계산 결과 금액·생년월일·검색어는 어떤 이벤트에도 싣지 않습니다.
 * 설정은 빌드가 <meta name="calc-hub-analytics"> 에 넣습니다(data/analytics.json). */
(function (root) {
  var KEY = 'calc-hub:v1:attribution';
  var SESSION_MS = 30 * 60 * 1000;
  var EVENTS = ['calculator_complete', 'calculator_view', 'share', 'example_chip_click', 'partner_click', 'recent_open'];
  // 이벤트에 덧붙일 수 있는 값. 숫자가 섞일 수 없는 형식만 허용합니다.
  var EXTRA = { calculator: /^[a-z]+(-[a-z]+)*$/, method: /^(native|copy)$/ };

  function clean(v) { return String(v || '').replace(/[^0-9A-Za-z가-힣_.\- ]/g, '').trim().slice(0, 64); }

  function parseUtm(search) {
    var p = new URLSearchParams(search || '');
    var source = clean(p.get('utm_source'));
    if (!source) return null;
    return { source: source.toLowerCase(), medium: clean(p.get('utm_medium')), campaign: clean(p.get('utm_campaign')) };
  }

  /* prev: 저장된 귀속 정보, utm: 이번 주소의 UTM(없으면 null), now: ms */
  function updateAttribution(prev, utm, now) {
    var iso = new Date(now).toISOString();
    var touch = utm ? { source: utm.source, medium: utm.medium, campaign: utm.campaign, at: iso }
      : { source: '(direct)', medium: '', campaign: '', at: iso };
    if (!prev || !prev.first_touch || !prev.last_touch || !(prev.visit_count > 0)) {
      return { first_touch: touch, last_touch: touch, visit_count: 1, first_seen: iso, last_seen: iso };
    }
    var newVisit = !(now - Date.parse(prev.last_seen) < SESSION_MS);
    return {
      first_touch: prev.first_touch,
      last_touch: utm ? touch : prev.last_touch, // 직접 재방문은 마지막 유입 경로를 덮지 않습니다
      visit_count: prev.visit_count + (newVisit ? 1 : 0),
      first_seen: prev.first_seen,
      last_seen: iso
    };
  }

  function providers(a) {
    a = a || {};
    var out = [], want = a.provider || '';
    if ((!want || want === 'cloudflare') && /^[0-9a-f]{32}$/i.test(a.cloudflareToken || '')) out.push('cloudflare');
    if ((!want || want === 'ga4') && /^G-[A-Z0-9]{4,20}$/.test(a.ga4MeasurementId || '')) out.push('ga4');
    return out;
  }

  function create(opts) {
    var a = (opts && opts.config) || {};
    var win = opts && opts.win, doc = opts && opts.doc;
    var listeners = [], send = providers(a), state = null;
    var active = a.enabled === true || send.length > 0;

    function addScript(src, attrs) {
      var s = doc.createElement('script');
      s.async = true; s.src = src;
      Object.keys(attrs || {}).forEach(function (k) { s.setAttribute(k, attrs[k]); });
      doc.head.appendChild(s);
    }

    function init() {
      if (!active) return;
      try {
        var store = opts.storage || win.localStorage;
        var prev = null;
        try { prev = JSON.parse(store.getItem(KEY)); } catch (e) { /* 손상된 값은 새로 만듭니다 */ }
        state = updateAttribution(prev, parseUtm(opts.search), opts.now ? opts.now() : Date.now());
        store.setItem(KEY, JSON.stringify(state));
      } catch (e) { /* 저장 불가 환경 */ }
      try {
        if (send.indexOf('cloudflare') >= 0) {
          addScript('https://static.cloudflareinsights.com/beacon.min.js',
            { 'data-cf-beacon': JSON.stringify({ token: a.cloudflareToken }) });
        }
        if (send.indexOf('ga4') >= 0) {
          win.dataLayer = win.dataLayer || [];
          win.gtag = function () { win.dataLayer.push(arguments); };
          win.gtag('js', new Date());
          win.gtag('config', a.ga4MeasurementId, { allow_google_signals: false, allow_ad_personalization_signals: false });
          addScript('https://www.googletagmanager.com/gtag/js?id=' + a.ga4MeasurementId);
        }
      } catch (e) { /* 외부 스크립트 실패는 무시 */ }
    }

    function params(extra) {
      var out = {};
      if (state) {
        var f = state.first_touch, l = state.last_touch;
        out = { first_source: f.source, first_medium: f.medium, first_campaign: f.campaign,
          last_source: l.source, last_medium: l.medium, last_campaign: l.campaign, visit_count: state.visit_count };
      }
      Object.keys(EXTRA).forEach(function (k) {
        if (extra && typeof extra[k] === 'string' && EXTRA[k].test(extra[k])) out[k] = extra[k];
      });
      return out;
    }

    function track(name, extra) {
      try {
        if (EVENTS.indexOf(name) < 0) return;
        var payload = { name: name, params: params(extra) };
        listeners.forEach(function (fn) { try { fn(payload); } catch (e) { /* 구독자 오류 격리 */ } });
        // Cloudflare Web Analytics는 커스텀 이벤트를 받지 않으므로 GA4에만 보냅니다.
        if (send.indexOf('ga4') >= 0 && win.gtag) win.gtag('event', name, payload.params);
      } catch (e) { /* 추적 실패는 화면에 영향을 주지 않습니다 */ }
    }

    init();
    return { track: track, on: function (fn) { listeners.push(fn); }, active: active, providers: send,
      attribution: function () { return state; } };
  }

  var api = { KEY: KEY, EVENTS: EVENTS, parseUtm: parseUtm, updateAttribution: updateAttribution, providers: providers, create: create };
  if (typeof module !== 'undefined') module.exports = api;
  if (root.document) {
    var instance;
    try {
      var meta = root.document.querySelector('meta[name="calc-hub-analytics"]');
      instance = create({ config: meta ? JSON.parse(meta.getAttribute('content')) : {}, win: root, doc: root.document, search: root.location.search });
    } catch (e) { instance = { track: function () {}, on: function () {}, active: false, providers: [], attribution: function () { return null; } }; }
    api.instance = instance;
  }
  root.CALC_HUB_ANALYTICS = api;
})(typeof window !== 'undefined' ? window : globalThis);
