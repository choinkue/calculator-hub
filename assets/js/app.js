/* 계산기 허브 클라이언트 스크립트 — 의존성 없음
 *  - 허브: 카테고리 탭, 해시 라우팅(#gold-tax …), iframe 지연 로드
 *  - 공통: iframe 높이 자동 맞춤(동일 오리진일 때), 준비중 위젯 자동 감지·전환
 * 모든 콘텐츠(FAQ·공식·블로그 링크)는 빌드 시 정적 HTML로 이미 들어 있으므로 JS가 꺼져도 읽을 수 있습니다.
 */
(function () {
  'use strict';

  var body = document.body;
  var mode = body.getAttribute('data-mode');
  if (mode !== 'hub' && mode !== 'page') return;

  // 테스트·로컬 점검용 오버라이드: window.CALC_HUB_OVERRIDES = { widgets: { 'gold-tax': '/stub.html' } }
  var OVR = (window.CALC_HUB_OVERRIDES && window.CALC_HUB_OVERRIDES.widgets) || {};
  var panels = {};
  Array.prototype.forEach.call(document.querySelectorAll('.panel'), function (p) {
    panels[p.getAttribute('data-calc')] = p;
  });

  function widgetUrl(panel) {
    return OVR[panel.getAttribute('data-calc')] || panel.getAttribute('data-widget');
  }

  /* ---------- iframe 높이 맞춤 ---------- */
  function fit(iframe) {
    try {
      var d = iframe.contentDocument;
      if (!d || !d.body) return false;
      var h = Math.ceil(d.body.getBoundingClientRect().height + (parseFloat(getComputedStyle(d.body).marginTop) || 0) + (parseFloat(getComputedStyle(d.body).marginBottom) || 0));
      if (h < 200) return false;
      if (Math.abs(h - (parseFloat(iframe.style.height) || 0)) > 1) iframe.style.height = h + 'px';
      return true;
    } catch (e) {
      return false; // 교차 오리진 — 고정 높이 + iframe 내부 스크롤로 폴백
    }
  }

  function bindFrame(iframe) {
    if (iframe.getAttribute('data-bound')) return;
    iframe.setAttribute('data-bound', '1');
    var observed = false;
    function onLoad() {
      if (fit(iframe)) {
        iframe.classList.remove('fixed');
        iframe.setAttribute('scrolling', 'no');
        if (!observed && typeof ResizeObserver === 'function') {
          observed = true;
          var ro = new ResizeObserver(function () { fit(iframe); });
          ro.observe(iframe.contentDocument.body);
          ro.observe(iframe.contentDocument.documentElement);
        }
      } else {
        iframe.classList.add('fixed');
      }
    }
    iframe.addEventListener('load', onLoad);
    try {
      var href = iframe.contentWindow && iframe.contentWindow.location.href;
      if (href && href !== 'about:blank' && iframe.contentDocument.readyState === 'complete') onLoad();
    } catch (e) { /* 교차 오리진 */ }
  }

  function mountFrame(panel) {
    var iframe = panel.querySelector('iframe.frame');
    if (!iframe) return;
    var url = widgetUrl(panel);
    bindFrame(iframe);
    if (iframe.getAttribute('src') !== url) iframe.setAttribute('src', url);
  }

  /* ---------- 준비중 위젯 감지 ---------- */
  function probe(url) {
    if (typeof fetch !== 'function') return Promise.resolve(false);
    return fetch(url, { method: 'HEAD', cache: 'no-store' })
      .then(function (r) {
        return r.ok && /html/i.test(r.headers.get('content-type') || '');
      })
      .catch(function () { return false; });
  }

  function goLive(panel) {
    var wrap = panel.querySelector('[data-frame-wrap]');
    var fb = wrap && wrap.querySelector('[data-fallback]');
    if (!fb) return;
    var iframe = document.createElement('iframe');
    iframe.className = 'frame';
    iframe.title = panel.getAttribute('data-title');
    iframe.setAttribute('loading', 'eager');
    iframe.setAttribute('data-src', widgetUrl(panel));
    wrap.replaceChild(iframe, fb);
    panel.setAttribute('data-status', 'live');
    var open = panel.querySelector('.open-new');
    if (open) open.hidden = false;
    var id = panel.getAttribute('data-calc');
    Array.prototype.forEach.call(document.querySelectorAll('[data-sw="' + id + '"] em, [data-card="' + id + '"] .tag-soon'), function (n) { n.remove(); });
    mountFrame(panel);
  }

  var probing = {};
  function checkPreparing(panel, manual) {
    var id = panel.getAttribute('data-calc');
    if (panel.getAttribute('data-status') === 'live' || probing[id]) return;
    var status = panel.querySelector('[data-recheck-status]');
    if (manual && status) status.textContent = '확인 중…';
    probing[id] = true;
    probe(widgetUrl(panel)).then(function (ok) {
      probing[id] = false;
      if (ok) {
        goLive(panel);
      } else if (manual && status) {
        status.textContent = '아직 준비 중이에요. 조금 뒤에 다시 확인해 주세요.';
      } else if (status) {
        status.textContent = '';
      }
    });
  }

  function activatePanel(panel) {
    if (panel.getAttribute('data-status') === 'live') mountFrame(panel);
    else checkPreparing(panel, false);
  }

  // 재확인 버튼(이벤트 위임)
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-recheck]');
    if (!btn) return;
    var panel = btn.closest('.panel');
    if (panel) checkPreparing(panel, true);
  });

  /* ---------- 독립 페이지 ---------- */
  if (mode === 'page') {
    var only = document.querySelector('.panel');
    if (only) activatePanel(only);
    return;
  }

  /* ---------- 허브 ---------- */
  var homeView = document.getElementById('home-view');
  var calcView = document.getElementById('calc-view');
  var HOME_TITLE = document.title;
  var tabs = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));
  var items = Array.prototype.slice.call(document.querySelectorAll('#grid > li'));
  var switcherLinks = Array.prototype.slice.call(document.querySelectorAll('.switcher [data-sw]'));

  function setTab(cat, focus) {
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-tab') === cat;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.setAttribute('tabindex', on ? '0' : '-1');
      if (on && focus) t.focus();
    });
    items.forEach(function (li) {
      li.hidden = !(cat === 'all' || li.getAttribute('data-cat') === cat);
    });
    var grid = document.getElementById('grid');
    var active = tabs.filter(function (t) { return t.getAttribute('aria-selected') === 'true'; })[0];
    if (grid && active) grid.setAttribute('aria-labelledby', active.id);
  }

  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { setTab(t.getAttribute('data-tab')); });
    t.addEventListener('keydown', function (e) {
      var n = -1;
      if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = tabs.length - 1;
      if (n < 0) return;
      e.preventDefault();
      setTab(tabs[n].getAttribute('data-tab'), true);
    });
  });

  function showHome() {
    Object.keys(panels).forEach(function (k) { panels[k].hidden = true; });
    calcView.hidden = true;
    homeView.hidden = false;
    document.title = HOME_TITLE;
  }

  function showCalc(id, userNav) {
    var panel = panels[id];
    Object.keys(panels).forEach(function (k) { panels[k].hidden = k !== id; });
    homeView.hidden = true;
    calcView.hidden = false;
    switcherLinks.forEach(function (a) {
      if (a.getAttribute('data-sw') === id) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    var current = switcherLinks.filter(function (a) { return a.getAttribute('data-sw') === id; })[0];
    if (current && current.scrollIntoView) {
      var list = current.closest('ul');
      if (list) list.scrollLeft = Math.max(0, current.offsetLeft - 40);
    }
    document.title = panel.getAttribute('data-title') + ' | 계산기 허브';
    activatePanel(panel);
    if (userNav) {
      window.scrollTo(0, 0);
      var h = panel.querySelector('.panel-title');
      if (h) h.focus({ preventScroll: true });
    }
  }

  var first = true;
  function route() {
    var id = '';
    try { id = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e) { id = ''; }
    if (id === 'main') return; // '본문 바로가기' 스킵 링크는 화면 전환이 아님
    if (Object.prototype.hasOwnProperty.call(panels, id)) showCalc(id, !first);
    else showHome();
    first = false;
  }

  // 점진적 향상: href 는 실제 페이지(크롤러·JS 없는 환경), 클릭은 해시 라우팅으로 처리
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-route]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    var target = a.getAttribute('data-route');
    if (location.hash === target) route();
    else location.hash = target;
  });

  window.addEventListener('hashchange', route);
  setTab('all');
  route();
})();
