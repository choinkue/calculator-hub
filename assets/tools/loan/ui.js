import { compareAll, validate, won } from '../lib/loan.js';
import { loadSaved, saveState, clearSaved, showRestored, bindCopy, onExample, bindAmountTools, createCompare } from '../lib/friendly.js';
import { reportHeight } from '../lib/frame-height.js';
import { completeReporter } from '../lib/complete.js';

const $ = (s) => document.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const radio = (name) => document.querySelector(`input[name=${name}]:checked`).value;
const KEY = 'loan';
const complete = completeReporter('loan');

const DEFAULTS = { principal: 10000, rate: 4.5, term: 30, unit: 'years', method: 'equal' };
const EXAMPLES = {
  'loan-1eok': { principal: 10000, rate: 4.5, term: 30, unit: 'years', method: 'equal' },
  'loan-3eok': { principal: 30000, rate: 4, term: 20, unit: 'years', method: 'equal' },
  'loan-credit': { principal: 3000, rate: 6, term: 5, unit: 'years', method: 'equal' }
};
let lastResult = null;
const compare = createCompare('loan', document.querySelector('#cmp-prev'), won);

function read() {
  const unit = radio('unit');
  const t = Number($('#term').value);
  return {
    principal: Math.round(Number($('#principal').value) * 10000),
    annualRate: Number($('#rate').value),
    months: unit === 'years' ? Math.round(t * 12) : t,
    method: radio('method')
  };
}

function hint(principal) {
  const eok = Math.floor(principal / 1e8);
  const man = Math.round((principal % 1e8) / 1e4);
  $('#principal-hint').textContent = '= ' + (eok ? `${eok}억` : '') + (man ? `${man.toLocaleString('ko-KR')}만` : '') + '원';
}

function el(name, attrs, parent) {
  const n = document.createElementNS(NS, name);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}

function compareChart(list) {
  const W = 320, rowH = 48, H = rowH * list.length + 8;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': '상환 방식별 총 이자 비교 막대 그래프' });
  const max = Math.max(...list.map((s) => s.totalInterest), 1);
  list.forEach((s, i) => {
    const y = 4 + i * rowH;
    el('text', { x: 0, y: y + 15, 'font-size': 17, fill: '#0f2942', 'font-weight': 800 }, svg).textContent = s.label;
    const w = Math.max(4, ((W - 4) * s.totalInterest) / max);
    el('rect', { x: 0, y: y + 21, width: w, height: 16, rx: 4, fill: i === 0 ? '#1d4f91' : i === 1 ? '#118a6b' : '#d9480f' }, svg);
    const t = el('text', { x: Math.min(w + 6, W - 100), y: y + 36, 'font-size': 15, 'font-weight': 700, fill: w > W - 110 ? '#fff' : '#16233a' }, svg);
    t.textContent = won(s.totalInterest);
    // 긴 막대는 금액을 막대 안쪽 오른쪽 끝에 붙여 잘리지 않게 합니다.
    if (w > W - 110) { t.setAttribute('x', w - 6); t.setAttribute('text-anchor', 'end'); }
  });
  return svg;
}

function monthChart(s) {
  const W = 300, H = 140, pad = 4;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `${s.label} 월별 원금·이자 구성 그래프` });
  const n = s.rows.length;
  const max = Math.max(...s.rows.map((r) => r.payment), 1);
  const bw = (W - pad * 2) / n;
  s.rows.forEach((r, i) => {
    const x = pad + i * bw;
    const hp = ((H - 12) * r.principal) / max;
    const hi = ((H - 12) * r.interest) / max;
    el('rect', { x: x.toFixed(2), y: (H - 6 - hp).toFixed(2), width: Math.max(bw - (bw > 3 ? 1 : 0), 0.6).toFixed(2), height: hp.toFixed(2), fill: '#1d4f91' }, svg);
    el('rect', { x: x.toFixed(2), y: (H - 6 - hp - hi).toFixed(2), width: Math.max(bw - (bw > 3 ? 1 : 0), 0.6).toFixed(2), height: hi.toFixed(2), fill: '#d9480f' }, svg);
  });
  el('line', { x1: pad, x2: W - pad, y1: H - 6, y2: H - 6, stroke: '#9fb0c6', 'stroke-width': 1 }, svg);
  return svg;
}

function render() {
  const input = read();
  hint(input.principal);
  const err = validate(input);
  $('#err').textContent = err;
  $('#result').hidden = !!err;
  if (err) { lastResult = null; complete(null); return; }

  complete(input);
  const list = compareAll(input);
  const minInt = Math.min(...list.map((s) => s.totalInterest));
  const tb = $('#cmp tbody');
  tb.innerHTML = '';
  for (const s of list) {
    const tr = document.createElement('tr');
    tr.dataset.method = s.method;
    if (s.totalInterest === minInt) tr.className = 'best';
    tr.innerHTML = `<th scope="row" style="text-align:left;font-weight:700">${s.label}</th><td data-k="first">${won(s.first)}</td><td data-k="last">${won(s.last)}</td><td data-k="interest">${won(s.totalInterest)}</td><td data-k="total">${won(s.totalPayment)}</td>`;
    tb.appendChild(tr);
  }
  const best = list.find((s) => s.totalInterest === minInt);
  const eq = list[0];
  $('#cmp-note').textContent = `총 이자가 가장 적은 방식은 ${best.label}(${won(best.totalInterest)})이고, 원리금균등과 비교해 ${won(eq.totalInterest - best.totalInterest)} 차이입니다. 초록 배경이 총 이자 최소 방식입니다.`;
  const sel = list.find((s) => s.method === input.method);
  lastResult = { input, list, sel, best };
  $('#loan-line').textContent = `원금 ${won(input.principal)}을(를) 연 ${input.annualRate}%로 ${input.months}개월 갚으면, ${sel.label}은 첫 달 ${won(sel.first)}, 총 이자는 ${won(sel.totalInterest)}이에요.`;

  const firstRow = sel.rows[0];
  const prinPct = firstRow.payment > 0 ? Math.min(100, Math.max(0, (firstRow.principal / firstRow.payment) * 100)) : 0;
  const intPct = 100 - prinPct;
  $('#o-first-lbl').textContent = `${sel.label} 첫 달 상환액`;
  $('#o-first').textContent = won(sel.first);
  $('#o-interest').textContent = won(sel.totalInterest);
  $('#loan-ratio-principal').style.width = prinPct.toFixed(1) + '%';
  $('#loan-ratio-interest').style.width = Math.max(0.8, intPct).toFixed(1) + '%';
  $('#loan-ratio-principal-pct').textContent = prinPct.toFixed(1) + '%';
  $('#loan-ratio-interest-pct').textContent = intPct.toFixed(1) + '%';
  $('#loan-ratio-bar').setAttribute('aria-label', `첫 달 상환액 ${won(firstRow.payment)} 중 원금 ${prinPct.toFixed(1)}%, 이자 ${intPct.toFixed(1)}%`);

  $('#action-loan').textContent = `총 이자를 가장 줄이려면 ${best.label}(${won(best.totalInterest)})이에요. 첫 달 부담이 커도 괜찮으면 ${best.label}, 매달 같은 금액이 편하면 원리금균등을 고르세요.`;

  $('#o-total').textContent = won(sel.totalPayment);
  $('#o-share').textContent = ((sel.totalInterest / input.principal) * 100).toFixed(1) + '%';
  $('#f-principal').textContent = won(input.principal);
  $('#f-interest').textContent = '+' + won(sel.totalInterest);
  $('#f-total').textContent = won(sel.totalPayment);
  compare.update({ value: sel.first, text: `첫 달 ${won(sel.first)}`, input: `${won(input.principal)} · 연 ${input.annualRate}% · ${input.months}개월 · ${sel.label}` });

  const cc = $('#chart-cmp');
  cc.innerHTML = '';
  cc.appendChild(compareChart(list));

  $('#sel-title').textContent = `${sel.label} 월별 원금·이자 (총 ${sel.rows.length}회)`;
  const cm = $('#chart-month');
  cm.innerHTML = '';
  cm.appendChild(monthChart(sel));

  const sb = $('#schedule tbody');
  const frag = document.createDocumentFragment();
  for (const r of sel.rows) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${r.n}회</td><td>${r.payment.toLocaleString('ko-KR')}</td><td>${r.principal.toLocaleString('ko-KR')}</td><td>${r.interest.toLocaleString('ko-KR')}</td><td>${r.balance.toLocaleString('ko-KR')}</td>`;
    frag.appendChild(tr);
  }
  const sum = document.createElement('tr');
  sum.className = 'sum';
  sum.innerHTML = `<td>합계</td><td>${sel.totalPayment.toLocaleString('ko-KR')}</td><td>${input.principal.toLocaleString('ko-KR')}</td><td>${sel.totalInterest.toLocaleString('ko-KR')}</td><td>-</td>`;
  frag.appendChild(sum);
  sb.innerHTML = '';
  sb.appendChild(frag);
}

function collect() {
  return { principal: $('#principal').value, rate: $('#rate').value, term: $('#term').value, unit: radio('unit'), method: radio('method') };
}
function save() { saveState(KEY, collect()); }

function syncSliders() {
  const p = Number($('#principal').value), r = Number($('#rate').value);
  if (Number.isFinite(p)) $('#principal-slider').value = String(Math.max(0, Math.min(50000, p)));
  if (Number.isFinite(r)) $('#rate-slider').value = String(Math.max(0, Math.min(15, r)));
}

function syncExampleChips() {
  const cur = collect();
  document.querySelectorAll('.example-chip').forEach((b) => {
    const ex = EXAMPLES[b.dataset.example];
    const on = !!ex && Object.keys(ex).every((k) => String(ex[k]) === String(cur[k]));
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

function applyState(st) {
  if (!st) return;
  if (st.principal !== undefined) $('#principal').value = st.principal;
  if (st.rate !== undefined) $('#rate').value = st.rate;
  if (st.term !== undefined) $('#term').value = st.term;
  const setRadio = (name, val) => {
    const el = document.querySelector(`input[name=${name}][value="${val}"]`);
    if (el) el.checked = true;
  };
  if (st.unit) setRadio('unit', st.unit);
  if (st.method) setRadio('method', st.method);
  syncSliders();
}

function applyExample(id) {
  const ex = EXAMPLES[id];
  if (!ex) return;
  applyState(ex);
  compare.touch();
  save();
  syncExampleChips();
  render();
}

function reset() {
  complete.rebase();
  applyState(DEFAULTS);
  clearSaved(KEY);
  compare.clear();
  $('#restored').hidden = true;
  save();
  syncExampleChips();
  render();
}

function summary() {
  if (!lastResult) return '';
  const { input, sel, best } = lastResult;
  return [
    `대출 ${won(input.principal)} · 연 ${input.annualRate}% · ${input.months}개월`,
    `${sel.label}: 첫 달 ${won(sel.first)} · 총 이자 ${won(sel.totalInterest)} · 총 상환 ${won(sel.totalPayment)}`,
    `총 이자 최소: ${best.label} ${won(best.totalInterest)} · 참고용 계산기 허브`
  ].join('\n');
}

$('#form').addEventListener('input', () => { compare.touch(); render(); syncSliders(); syncExampleChips(); save(); });
$('#form').addEventListener('submit', (e) => e.preventDefault());
document.querySelectorAll('.example-chip').forEach((b) => b.addEventListener('click', () => applyExample(b.dataset.example)));
$('#term-minus').addEventListener('click', () => {
  const el = $('#term'); el.value = String(Math.max(1, (Number(el.value) || 1) - 1));
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
$('#term-plus').addEventListener('click', () => {
  const el = $('#term'); el.value = String(Math.min(600, (Number(el.value) || 0) + 1));
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
$('#rate-slider').addEventListener('input', () => {
  $('#rate').value = $('#rate-slider').value;
  $('#rate').dispatchEvent(new Event('input', { bubbles: true }));
});
bindAmountTools({
  inputId: 'principal', sliderId: 'principal-slider',
  addSel: '.quick-btn[data-add]', resetSel: '.quick-btn[data-reset]',
  min: 0, max: 50000, step: 100
});
$('#reset').addEventListener('click', reset);
bindCopy('copy-loan', 'copy-loan-msg', summary);
onExample('loan', applyExample);

(function init() {
  const saved = loadSaved(KEY);
  if (saved) { applyState(saved); }
  syncSliders();
  syncExampleChips();
  render();
  if (saved) showRestored($('#restored'));
  reportHeight('loan-widget:height', $('#app'));
})();
