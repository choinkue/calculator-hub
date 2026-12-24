/* 공통 편의 기능 — 내 브라우저에만 저장(localStorage), 요약 복사, 생활 예시 적용
 *  - 서버로 보내는 것은 아무것도 없습니다.
 *  - 저장 키: calc-hub:v1:<위젯id>
 */
const PREFIX = 'calc-hub:v1:';

export function loadSaved(name) {
  try {
    const raw = localStorage.getItem(PREFIX + name);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? obj : null;
  } catch (e) {
    return null;
  }
}

export function saveState(name, state) {
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify(state));
  } catch (e) { /* 사생활 보호 모드 등에서는 저장만 건너뜁니다 */ }
}

export function clearSaved(name) {
  try {
    localStorage.removeItem(PREFIX + name);
  } catch (e) { /* ignore */ }
}

export function showRestored(el) {
  if (!el) return;
  el.hidden = false;
  if (typeof setTimeout === 'function') {
    setTimeout(() => { el.hidden = true; }, 7000);
  }
}

function fallbackCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (e) {
    return false;
  }
}

export function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

/* 버튼 바로 위에 잠깐 뜨는 알림. iframe 은 내용 높이만큼 길어서 화면 고정(fixed) 대신 버튼 기준으로 띄웁니다. */
function toast(anchor, text) {
  const old = document.querySelector('.toast');
  if (old) old.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('aria-hidden', 'true'); // 같은 안내를 role=status 문구가 읽어 줍니다
  t.textContent = text;
  document.body.appendChild(t);
  const r = anchor.getBoundingClientRect();
  t.style.top = Math.max(4, r.top + window.scrollY - t.offsetHeight - 8) + 'px';
  setTimeout(() => t.remove(), 2200);
}

/* '이전 계산값과 비교' — 지난번에 마지막으로 계산한 값을 기준으로 지금 값과의 차이를 보여 줍니다.
 * 사용자가 직접 입력한 뒤(touch)에만 저장해, 기본 예시 값이 "이전 값"이 되지 않게 합니다. */
export function createCompare(name, box, format) {
  const key = PREFIX + 'last:' + name;
  let base = loadSaved('last:' + name);
  let touched = false;
  const line = (label, snap, cls) => {
    const d = document.createElement('div');
    d.className = 'cmp-col ' + cls;
    for (const [tag, text] of [['span', label], ['b', snap.text], ['small', snap.input]]) {
      const n = document.createElement(tag);
      n.textContent = text;
      d.appendChild(n);
    }
    return d;
  };
  return {
    touch() { touched = true; },
    update(cur) {
      if (touched) saveState('last:' + name, cur);
      if (!box) return;
      if (!base || typeof base.value !== 'number') { box.hidden = true; return; }
      const diff = cur.value - base.value;
      box.textContent = '';
      const title = document.createElement('p');
      title.className = 'cmp-title';
      title.textContent = '이전 계산값과 비교';
      const cols = document.createElement('div');
      cols.className = 'cmp-cols';
      cols.append(line('지난번', base, 'was'), line('지금', cur, 'now'));
      const delta = document.createElement('p');
      delta.className = 'cmp-delta';
      delta.textContent = diff === 0 ? '지난번과 같은 금액이에요.' : `지난번보다 ${format(Math.abs(diff))} ${diff > 0 ? '늘었어요 ▲' : '줄었어요 ▼'}`;
      box.append(title, cols, delta);
      box.hidden = false;
    },
    clear() {
      base = null;
      touched = false;
      try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
      if (box) box.hidden = true;
    }
  };
}

export function flashCopied(btn, msgEl, ok) {
  if (msgEl) {
    msgEl.textContent = ok
      ? '요약을 복사했어요. 카톡·문자에 붙여 넣어 보세요.'
      : '복사가 잘 안 됐어요. 한 번 더 눌러 주세요.';
  }
  if (btn) {
    toast(btn, ok ? '요약이 복사됐어요' : '복사하지 못했어요');
    const orig = btn.dataset.label || btn.textContent;
    btn.dataset.label = orig;
    btn.textContent = ok ? '복사됐어요 ✓' : '다시 눌러 주세요';
    setTimeout(() => { btn.textContent = orig; }, 1800);
  }
}

export function bindCopy(btnId, msgId, buildText) {
  const btn = document.getElementById(btnId);
  const msg = document.getElementById(msgId);
  if (!btn) return;
  btn.addEventListener('click', () => {
    const text = buildText();
    if (!text) return;
    copyText(text).then((ok) => flashCopied(btn, msg, ok));
  });
}

/* 허브의 생활 예시 칩 → iframe 위젯으로 예시 적용 요청을 받습니다. */
export function onExample(widget, handler) {
  const allowed = [window.location.origin, 'https://choinkue.github.io'];
  window.addEventListener('message', (e) => {
    if (!allowed.includes(e.origin)) return;
    const d = e.data;
    if (d && d.type === 'calc-hub:example' && d.widget === widget) handler(d.example);
  });
}

/* 금액 입력 + 원터치 가감 칩(+100만/+500만/+1,000만/초기화) + 슬라이더를 연결 */
export function bindAmountTools({ inputId, sliderId, addSel, resetSel, min = 0, max = 1000000, step = 10 }) {
  const input = document.getElementById(inputId);
  const slider = sliderId ? document.getElementById(sliderId) : null;
  if (!input) return null;
  const clamp = (v) => Math.max(min, Math.min(max, v));
  const cur = () => {
    const n = Number(input.value);
    return Number.isFinite(n) ? n : 0;
  };
  const setVal = (v) => {
    input.value = String(clamp(Math.round(v * 100) / 100));
    if (slider) slider.value = String(clamp(cur()));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  if (slider) {
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(clamp(cur()));
    slider.addEventListener('input', () => setVal(Number(slider.value)));
  }
  if (addSel) {
    document.querySelectorAll(addSel).forEach((b) => {
      b.addEventListener('click', () => setVal(cur() + Number(b.dataset.add || 0)));
    });
  }
  if (resetSel) {
    document.querySelectorAll(resetSel).forEach((b) => {
      b.addEventListener('click', () => setVal(0));
    });
  }
  const sync = () => { if (slider) slider.value = String(clamp(cur())); };
  input.addEventListener('input', sync);
  return { setVal, clamp, sync };
}
