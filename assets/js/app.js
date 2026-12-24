/* 계산기 허브 클라이언트 스크립트 — 의존성 없음
 *  - 허브: 해시 라우팅(#gold-tax …), iframe 지연 로드
 *  - 공통: iframe 높이 자동 맞춤(동일 오리진일 때)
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

  /* 분석 모듈이 없거나 실패해도 화면은 그대로 동작합니다. 이벤트에는 계산기 id·공유 방식만 싣습니다. */
  function track(name, extra) {
    try { window.CALC_HUB_ANALYTICS.instance.track(name, extra); } catch (e) { /* ignore */ }
  }
  function has(id) { return Object.prototype.hasOwnProperty.call(panels, id); }
  // 외부 위젯은 안에서 계산 완료를 알 수 없어, 열린 것만 셉니다.
  function trackView(id) {
    if (/^https?:/.test(panels[id].getAttribute('data-widget'))) track('calculator_view', { calculator: id });
  }
  // postMessage 를 주고받는 출처: 이 사이트와 외부 위젯 호스트뿐입니다.
  var ALLOWED_ORIGINS = [window.location.origin, 'https://choinkue.github.io'];

  // 자체 위젯의 계산 완료 알림 — 허용 출처이면서 해당 패널의 iframe 이 보낸 것만 받습니다.
  window.addEventListener('message', function (e) {
    if (ALLOWED_ORIGINS.indexOf(e.origin) === -1) return;
    var d = e.data;
    if (!d || d.type !== 'calc-hub:complete' || !has(d.widget)) return;
    var f = panels[d.widget].querySelector('iframe.frame');
    if (f && e.source === f.contentWindow) track('calculator_complete', { calculator: d.widget });
  });
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('.foot-cross-card, [data-partner]')) track('partner_click');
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

  /* ---------- 생활 예시 칩 → iframe 위젯으로 예시 전달 ---------- */
  var pendingExamples = {};

  function postExample(iframe, id, ex) {
    try {
      var origin = new URL(iframe.getAttribute('src'), window.location.href).origin;
      if (ALLOWED_ORIGINS.indexOf(origin) === -1) return;
      iframe.contentWindow.postMessage({ type: 'calc-hub:example', widget: id, example: ex }, origin);
    } catch (e) { /* 예시 전달 실패는 무시 — 위젯은 기본값으로 동작합니다 */ }
  }

  function sendExample(panel) {
    var id = panel.getAttribute('data-calc');
    var ex = pendingExamples[id];
    if (!ex) return;
    var iframe = panel.querySelector('iframe.frame');
    if (!iframe || !iframe.contentWindow) return;
    postExample(iframe, id, ex);
    delete pendingExamples[id];
  }

  function bindFrame(iframe, panel) {
    if (iframe.getAttribute('data-bound')) return;
    iframe.setAttribute('data-bound', '1');
    var observed = false;
    function onLoad() {
      sendExample(panel);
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
    bindFrame(iframe, panel);
    if (iframe.getAttribute('src') !== url) {
      iframe.setAttribute('src', url);
    } else {
      // 이미 열려 있던 계산기면 바로 예시를 채웁니다(위젯 리스너 등록을 기다려 한 번 더 보냄).
      var id = panel.getAttribute('data-calc');
      var ex = pendingExamples[id];
      if (ex) {
        postExample(iframe, id, ex);
        delete pendingExamples[id];
        setTimeout(function () { postExample(iframe, id, ex); }, 250);
      }
    }
  }

  function activatePanel(panel) {
    mountFrame(panel);
  }

  /* ---------- 최근 본 계산기 기록(이 브라우저에만) ---------- */
  var RECENT_KEY = 'calc-hub:v1:recent';
  var LAST_PREFIX = 'calc-hub:v1:last:';

  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
  }
  var RECENT_MAX = 5;
  // 예전 형식(id 문자열 목록)도 그대로 읽습니다.
  function recentList() {
    var v = readJson(RECENT_KEY);
    if (!Array.isArray(v)) return [];
    return v.map(function (x) { return typeof x === 'string' ? { id: x } : x; })
      .filter(function (x) { return x && typeof x.id === 'string'; });
  }
  function ago(at) {
    if (typeof at !== 'number') return '';
    var min = Math.floor((Date.now() - at) / 60000);
    if (min < 1) return '방금 전';
    if (min < 60) return min + '분 전';
    if (min < 1440) return Math.floor(min / 60) + '시간 전';
    return Math.floor(min / 1440) + '일 전';
  }
  function remember(id) {
    var list = recentList().filter(function (x) { return x.id !== id; });
    list.unshift({ id: id, at: Date.now() });
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX))); } catch (e) { /* 저장 생략 */ }
  }

  /* ---------- 가족·지인에게 보내기 (허브·계산기 공통) ----------
   * navigator.share(Web Share API)를 먼저 쓰고, 지원하지 않는 브라우저(PC 등)에서는
   * 제목·핵심 설명·현재 페이지 주소를 클립보드로 복사한 뒤 짧은 피드백을 보여 줍니다. */
  function shareUrl(btn) {
    var canonical = document.querySelector('link[rel="canonical"]');
    var base = (canonical ? canonical.href : location.href).replace(/#.*$/, '');
    if (mode === 'hub') {
      var id = '';
      try { id = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e) { id = ''; }
      if (Object.prototype.hasOwnProperty.call(panels, id)) return base + '#' + id;
    }
    return base;
  }
  function shareData(btn) {
    var title = btn.getAttribute('data-share-title') || document.title;
    var meta = document.querySelector('meta[name="description"]');
    var desc = btn.getAttribute('data-share-text') || (meta && meta.getAttribute('content')) || '';
    return { title: title, text: desc, url: shareUrl(btn) };
  }
  function trackShare(btn, method) {
    var panel = btn.closest && btn.closest('.panel');
    track('share', panel ? { calculator: panel.getAttribute('data-calc'), method: method } : { method: method });
  }
  function shareSay(btn, text) {
    var box = btn.closest ? btn.closest('.share-box') : null;
    var msg = box && box.querySelector('[data-share-msg]');
    if (msg) msg.textContent = text;
  }
  function copyForShare(btn, full) {
    var done = function () { trackShare(btn, 'copy'); shareSay(btn, '요약과 주소를 복사했습니다. 메신저에 붙여넣으세요.'); };
    var fail = function () {
      var ta = document.createElement('textarea');
      ta.value = full;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      if (ok) done(); else shareSay(btn, '자동 복사가 안 됩니다. 주소창의 주소를 직접 복사해 주세요.');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(full).then(done, fail);
    else fail();
  }
  function share(btn) {
    var d = shareData(btn);
    var full = d.title + '\n' + d.text + '\n' + d.url;
    if (typeof navigator.share !== 'function') { copyForShare(btn, full); return; }
    var pending;
    try { pending = navigator.share({ title: d.title, text: d.text, url: d.url }); }
    catch (e) { copyForShare(btn, full); return; }
    if (!pending || typeof pending.then !== 'function') { copyForShare(btn, full); return; }
    pending.then(
      function () { trackShare(btn, 'native'); shareSay(btn, '가족·지인에게 보낼 내용을 공유했습니다.'); },
      function (err) {
        if (err && err.name === 'AbortError') return; // 사용자가 공유창을 닫음
        copyForShare(btn, full);
      }
    );
  }
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-share]');
    if (!btn) return;
    e.preventDefault();
    share(btn);
  });

  /* ---------- 독립 페이지 ---------- */
  if (mode === 'page') {
    var only = document.querySelector('.panel');
    if (only) {
      activatePanel(only);
      remember(only.getAttribute('data-calc'));
      trackView(only.getAttribute('data-calc'));
      // 바로가기 줄에서 지금 보는 계산기가 화면 밖이면 보이도록 옆으로 옮깁니다.
      var cur = document.querySelector('.switcher [aria-current="page"]');
      var list = cur && cur.closest('ul');
      if (list) list.scrollLeft = Math.max(0, cur.getBoundingClientRect().left - list.getBoundingClientRect().left - 8);
    }
    return;
  }

  /* ---------- 허브 ---------- */
  var homeView = document.getElementById('home-view');
  var calcView = document.getElementById('calc-view');
  if (!homeView || !calcView) return;
  var HOME_TITLE = document.title;
  var switcherLinks = Array.prototype.slice.call(document.querySelectorAll('.switcher [data-sw]'));

  var recentBox = document.getElementById('recent');
  var recentUl = document.getElementById('recent-list');

  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  // 제목·아이콘은 이미 있는 카드에서 가져오고, 저장값은 textContent 로만 넣습니다.
  function renderRecent() {
    if (!recentBox || !recentUl) return;
    recentUl.textContent = '';
    recentList().slice(0, RECENT_MAX).forEach(function (item) {
      if (!has(item.id)) return;
      var card = document.querySelector('[data-card="' + item.id + '"]');
      if (!card) return;
      var a = el('a', '', 'recent-item');
      a.setAttribute('href', item.id + '/');
      a.setAttribute('data-route', '#' + item.id);
      a.setAttribute('data-recent', item.id);
      a.appendChild(card.querySelector('.card-ico .ico').cloneNode(true));
      var body = el('span', '', 'recent-body');
      body.appendChild(el('strong', card.querySelector('.card-title').textContent));
      var when = ago(item.at);
      if (when) body.appendChild(el('em', when, 'recent-when'));
      // 외부 위젯은 입력값을 되살릴 수 있다고 약속할 수 없어 ‘다시 열기’로 안내합니다.
      var local = !/^https?:/.test(panels[item.id].getAttribute('data-widget'));
      var saved = readJson('calc-hub:v1:' + item.id);
      var last = readJson(LAST_PREFIX + item.id + (saved && saved.mode === 'sev' ? '-sev' : ''));
      if (last && typeof last.text === 'string') {
        body.appendChild(el('b', last.text));
        body.appendChild(el('small', String(last.input || '')));
      }
      body.appendChild(el('span', local ? '이어서 계산' : '다시 열기', 'recent-go'));
      a.appendChild(body);
      var li = el('li');
      li.appendChild(a);
      recentUl.appendChild(li);
    });
    recentBox.hidden = !recentUl.children.length;
  }

  var clearBtn = document.getElementById('recent-clear');
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      try {
        recentList().forEach(function (x) {
          localStorage.removeItem(LAST_PREFIX + x.id);
          localStorage.removeItem(LAST_PREFIX + x.id + '-sev');
        });
        localStorage.removeItem(RECENT_KEY);
      } catch (e) { /* ignore */ }
      renderRecent();
    });
  }

  var filterButtons = Array.prototype.slice.call(document.querySelectorAll('[data-filter]'));
  filterButtons.forEach(function (b) {
    b.addEventListener('click', function () {
      var f = b.getAttribute('data-filter');
      filterButtons.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      Array.prototype.forEach.call(document.querySelectorAll('[data-group]'), function (g) {
        g.hidden = f !== 'all' && g.getAttribute('data-group') !== f;
      });
    });
  });

  var shown = '';
  function showHome() {
    shown = '';
    Object.keys(panels).forEach(function (k) { panels[k].hidden = true; });
    calcView.hidden = true;
    homeView.hidden = false;
    document.title = HOME_TITLE;
    renderRecent();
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
    remember(id);
    if (shown !== id) { shown = id; trackView(id); }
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
    if (!a || a.defaultPrevented || e.button !== 0) return;
    if (a.hasAttribute('data-example')) track('example_chip_click', { calculator: a.getAttribute('data-route').replace(/^#/, '') });
    if (a.hasAttribute('data-recent')) track('recent_open', { calculator: a.getAttribute('data-recent') });
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    var target = a.getAttribute('data-route');
    var ex = a.getAttribute('data-example');
    if (ex && target) pendingExamples[target.replace(/^#/, '')] = ex;
    if (location.hash === target) route();
    else location.hash = target;
  });

  window.addEventListener('hashchange', route);
  route();
})();
