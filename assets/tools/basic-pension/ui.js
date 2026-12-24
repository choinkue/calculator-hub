import { basicPension, validatePension, won } from '../lib/basic-pension.js';
import { loadSaved, saveState, clearSaved, showRestored, bindCopy, onExample, bindAmountTools, createCompare } from '../lib/friendly.js';
import { reportHeight } from '../lib/frame-height.js';
import { completeReporter } from '../lib/complete.js';

const $ = (s) => document.querySelector(s);
const radio = (n) => document.querySelector(`input[name=${n}]:checked`).value;
const n0 = (n) => Math.round(n).toLocaleString('ko-KR');
const KEY = 'basic-pension';
const complete = completeReporter('basic-pension');
const DEFAULTS = { household: 'single', income: 100, tier: 'unknown' };
const EXAMPLES = {
  'pension-single': { household: 'single', income: 100, tier: 'unknown' },
  'pension-couple': { household: 'couple', income: 100, tier: 'unknown' }
};
let last = null;
const compare = createCompare('basic-pension', document.querySelector('#cmp-prev'), won);

function collect() {
  return { household: radio('household'), income: $('#income').value, tier: radio('tier') };
}
function save() { saveState(KEY, collect()); }

function syncExampleChips() {
  const cur = collect();
  document.querySelectorAll('.example-chip').forEach((b) => {
    const ex = EXAMPLES[b.dataset.example];
    const on = !!ex && Object.keys(ex).every((k) => String(ex[k]) === String(cur[k]));
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

function render() {
  const raw = $('#income').value.trim();
  const p = { household: radio('household'), income: raw === '' ? NaN : Math.round(Number(raw) * 10000), tier: radio('tier') };
  document.querySelectorAll('.presets button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === raw)));
  syncExampleChips();
  const err = validatePension(p);
  $('#err').textContent = err;
  $('#res').hidden = !!err;
  if (err) { last = null; complete(null); return; }
  complete(p);
  const r = basicPension(p);
  last = { p, r };
  const who = p.household === 'couple' ? '부부 합산' : '혼자';
  const limit = won(r.threshold);

  /* 소득인정액 위치 막대 */
  const ratio = Math.max(0, Math.min(100, (p.income / r.threshold) * 100));
  $('#bar-income').style.width = Math.max(2, ratio).toFixed(1) + '%';
  $('#income-bar').setAttribute('aria-label', `선정기준액 ${limit} 대비 소득인정액 ${ratio.toFixed(0)}%`);
  $('#income-val').textContent = n0(p.income) + '원';
  $('#limit-val').textContent = limit;

  const pay = r.eligible ? r.pay : 0;
  $('#o-year').textContent = won(pay * 12);
  $('#o-limit').textContent = limit;
  $('#f-check').textContent = r.eligible ? '기준 이하' : '기준 초과';
  $('#f-pay').textContent = `월 ${won(pay)}`;
  compare.update({ value: pay, text: `월 ${won(pay)}`, input: `${who} · 소득인정액 ${n0(p.income)}원` });

  if (!r.eligible) {
    $('#line').textContent = `받기 어려워요. 소득인정액이 선정기준액 ${limit}보다 ${won(r.over)} 많아요.`;
    $('#o-pay').textContent = '0원';
    $('#o-cur').textContent = '0원';
    $('#o-label').textContent = '매달 예상 수령액';
    $('#detail').textContent = '2027년 선정기준액이 새로 고시되면 결과가 달라질 수 있어요.';
    $('#bar-new').style.width = '0%';
    $('#bar-cur').style.width = '0%';
    $('#bar-new-val').textContent = '0원';
    $('#bar-cur-val').textContent = '0원';
    $('#action-pension').textContent = '소득인정액에 반영되는 재산·소득 공제가 있는지 복지로 모의계산이나 국민연금공단(1355)에서 확인해 보세요. 2027년 선정기준액이 고시되면 결과가 달라질 수 있어요.';
    return;
  }

  const unsure = p.tier === 'unknown' && r.low !== r.pay;
  $('#line').textContent = `받을 가능성이 있어요. ${who} 매달 ${unsure ? '최대 ' : '약 '}${won(r.pay)}이에요.`;
  $('#o-label').textContent = `매달 ${unsure ? '최대 ' : ''}예상 수령액 (개정안)`;
  $('#o-pay').textContent = won(r.pay);
  $('#o-cur').textContent = won(r.currentPay);
  $('#detail').textContent = [
    unsure ? `소득 구간에 따라 ${won(r.low)}~${won(r.pay)}이에요.` : '',
    r.reduced ? `선정기준액(${limit})에 가까워 일부 줄어든 금액이에요.` : `선정기준액 ${limit} 이하예요.`
  ].filter(Boolean).join(' ');

  const maxPay = Math.max(r.pay, r.currentPay, 1);
  $('#bar-new').style.width = Math.max(2, (r.pay / maxPay) * 100).toFixed(1) + '%';
  $('#bar-cur').style.width = Math.max(2, (r.currentPay / maxPay) * 100).toFixed(1) + '%';
  $('#bar-new-val').textContent = won(r.pay);
  $('#bar-cur-val').textContent = won(r.currentPay);

  $('#action-pension').textContent = '만 65세 생일 1달 전부터 주소지 읍·면·동 주민센터나 복지로에서 신청할 수 있어요. 정확한 소득인정액은 국민연금공단(1355)에서 확인해 보세요.';
}

function applyState(st) {
  if (!st) return;
  const setRadio = (name, val) => {
    const el = document.querySelector(`input[name=${name}][value="${val}"]`);
    if (el) el.checked = true;
  };
  if (st.household) setRadio('household', st.household);
  if (st.tier) setRadio('tier', st.tier);
  if (st.income !== undefined) $('#income').value = st.income;
  const n = Number($('#income').value);
  if (Number.isFinite(n)) $('#income-slider').value = String(Math.max(0, Math.min(400, n)));
}

function applyExample(id) {
  const ex = EXAMPLES[id];
  if (!ex) return;
  applyState(ex);
  compare.touch();
  save();
  render();
}

function reset() {
  complete.rebase();
  applyState(DEFAULTS);
  clearSaved(KEY);
  compare.clear();
  $('#restored').hidden = true;
  save();
  render();
}

function summary() {
  if (!last) return '';
  const { p, r } = last;
  const who = p.household === 'couple' ? '부부 합산' : '혼자';
  const limit = won(r.threshold);
  if (!r.eligible) {
    return [
      `기초연금 대상 아님: 소득인정액이 선정기준액 ${limit}보다 ${won(r.over)} 많아요`,
      `월 소득인정액 ${n0(p.income)}원 · 선정기준액 ${limit}`,
      '2027년 개정안 기준 참고용 · 계산기 허브'
    ].join('\n');
  }
  const unsure = p.tier === 'unknown' && r.low !== r.pay;
  return [
    `기초연금 예상(개정안): ${who} 매달 ${unsure ? '최대 ' : ''}${won(r.pay)} (현행 ${won(r.currentPay)})`,
    `월 소득인정액 ${n0(p.income)}원 · 선정기준액 ${limit}`,
    '2027년 개정안 기준(국회 본회의 전) · 참고용 계산기 허브'
  ].join('\n');
}

$('#form').addEventListener('input', () => {
  compare.touch();
  const n = Number($('#income').value);
  if (Number.isFinite(n)) $('#income-slider').value = String(Math.max(0, Math.min(400, n)));
  render();
  save();
});
$('#form').addEventListener('submit', (e) => e.preventDefault());
document.querySelectorAll('.presets button').forEach((b) => b.addEventListener('click', () => {
  $('#income').value = b.dataset.v;
  $('#income').dispatchEvent(new Event('input', { bubbles: true }));
}));
document.querySelectorAll('.example-chip').forEach((b) => b.addEventListener('click', () => applyExample(b.dataset.example)));
bindAmountTools({ inputId: 'income', sliderId: 'income-slider', addSel: '.quick-btn[data-add]', resetSel: '.quick-btn[data-reset]', min: 0, max: 400, step: 10 });
$('#reset').addEventListener('click', reset);
bindCopy('copy-pension', 'copy-pension-msg', summary);
onExample('basic-pension', applyExample);

(function init() {
  const saved = loadSaved(KEY);
  if (saved) applyState(saved);
  render();
  if (saved) showRestored($('#restored'));
  reportHeight('basic-pension-widget:height', $('#app'));
})();
