import { jeonseLoan, validateJeonse, manwon } from '../lib/jeonse.js';
import { loadSaved, saveState, clearSaved, showRestored, bindCopy, onExample, bindAmountTools, createCompare } from '../lib/friendly.js';
import { reportHeight } from '../lib/frame-height.js';
import { completeReporter } from '../lib/complete.js';

const $ = (s) => document.querySelector(s);
const radio = (n) => document.querySelector(`input[name=${n}]:checked`).value;
const pct = (x) => `${Math.round(x * 100)}%`;
const KEY = 'jeonse-loan';
const complete = completeReporter('jeonse-loan');
const DEFAULTS = { deposit: 30000, region: 'capital' };
const EXAMPLES = {
  'jeonse-3eok': { deposit: 30000, region: 'capital' },
  'jeonse-2eok': { deposit: 20000, region: 'other' }
};
let last = null;
const compare = createCompare('jeonse-loan', document.querySelector('#cmp-prev'), manwon);

function collect() { return { deposit: $('#deposit').value, region: radio('region') }; }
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
  const raw = $('#deposit').value.trim();
  const p = { deposit: Math.round(Number(raw) * 10000), region: radio('region') };
  document.querySelectorAll('.presets button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === raw)));
  syncExampleChips();
  const err = validateJeonse(p);
  $('#err').textContent = err;
  $('#res').hidden = !!err;
  $('#deposit-hint').textContent = err ? '' : `= ${manwon(p.deposit)}`;
  if (err) { last = null; complete(null); return; }
  complete(p);
  const r = jeonseLoan(p);
  last = { p, r };
  $('#line').textContent = `약 ${manwon(r.loan)}까지 빌리고, 내 돈 ${manwon(r.ownMoney)}이 필요해요.`;
  $('#o-loan').textContent = manwon(r.loan);
  $('#o-own').textContent = manwon(r.ownMoney);
  $('#o-g-label').textContent = `보증기관이 책임지는 금액 (${pct(r.ratio)})`;
  $('#o-g').textContent = manwon(r.guaranteed);
  $('#detail').textContent = `보증비율이 ${pct(r.prevRatio)}에서 ${pct(r.ratio)}로 낮아져, 보증 금액이 ${manwon(r.prevGuaranteed)}에서 ${manwon(r.guaranteed)}으로 줄어요. 보증이 안 되는 ${manwon(r.unguaranteed)}은 은행이 위험을 져서 금리나 심사가 더 까다로워질 수 있어요.${r.capped ? ' 1주택자 최대 2억원 가정이 적용됐어요.' : ''}`;

  $('#o-un').textContent = manwon(r.unguaranteed);
  const loanPct = p.deposit > 0 ? (r.loan / p.deposit) * 100 : 0;
  $('#bar-loan').style.width = loanPct.toFixed(1) + '%';
  $('#bar-own').style.width = (100 - loanPct).toFixed(1) + '%';
  $('#loan-pct').textContent = Math.round(loanPct) + '%';
  $('#own-pct').textContent = Math.round(100 - loanPct) + '%';
  $('#deposit-bar').setAttribute('aria-label', `전세보증금 ${manwon(p.deposit)} 중 대출 ${manwon(r.loan)}, 내 돈 ${manwon(r.ownMoney)}`);
  $('#f-deposit').textContent = manwon(p.deposit);
  $('#f-loan').textContent = '−' + manwon(r.loan);
  $('#f-own').textContent = manwon(r.ownMoney);
  compare.update({ value: r.loan, text: `대출 ${manwon(r.loan)}`, input: `보증금 ${manwon(p.deposit)} · ${p.region === 'capital' ? '수도권·규제지역' : '그 밖의 지역'}` });

  const gPct = r.ratio * 100;
  const uPct = 100 - gPct;
  $('#bar-guaranteed').style.width = gPct.toFixed(1) + '%';
  $('#bar-unguaranteed').style.width = uPct.toFixed(1) + '%';
  $('#guaranteed-pct').textContent = pct(r.ratio);
  $('#unguaranteed-pct').textContent = Math.round(uPct) + '%';
  $('#guarantee-bar').setAttribute('aria-label', `대출금 ${manwon(r.loan)} 중 보증기관 책임 ${pct(r.ratio)}, 은행 부담 ${Math.round(uPct)}%`);

  const maxG = Math.max(r.prevGuaranteed, r.guaranteed, 1);
  $('#bar-prev').style.width = Math.max(2, (r.prevGuaranteed / maxG) * 100).toFixed(1) + '%';
  $('#bar-new').style.width = Math.max(2, (r.guaranteed / maxG) * 100).toFixed(1) + '%';
  $('#bar-prev-val').textContent = manwon(r.prevGuaranteed);
  $('#bar-new-val').textContent = manwon(r.guaranteed);

  const regionNote = p.region === 'capital'
    ? '수도권·규제지역 1주택자는 2027년 1월부터 보증비율이 80%→70%로 낮아져요.'
    : '그 밖의 지역 1주택자는 2027년 1월부터 보증비율이 90%→80%로 낮아져요.';
  $('#action-jeonse').textContent = `${regionNote} 은행이 부담하는 금액이 커지니 대출 금리와 심사 조건을 거래 은행·보증기관(HF·HUG·SGI)에 미리 확인해 보세요.`;
}

function applyState(st) {
  if (!st) return;
  if (st.deposit !== undefined) $('#deposit').value = st.deposit;
  if (st.region) {
    const el = document.querySelector(`input[name=region][value="${st.region}"]`);
    if (el) el.checked = true;
  }
  const n = Number($('#deposit').value);
  if (Number.isFinite(n)) $('#deposit-slider').value = String(Math.max(0, Math.min(100000, n)));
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
  return [
    `전세보증금 ${manwon(p.deposit)} (${p.region === 'capital' ? '수도권·규제지역' : '그 밖의 지역'}) → 대출 참고 ${manwon(r.loan)}, 내 돈 ${manwon(r.ownMoney)}`,
    `보증비율 ${pct(r.ratio)} · 보증기관 책임 ${manwon(r.guaranteed)} · 은행 부담 ${manwon(r.unguaranteed)}`,
    '2027년 1월 시행 기준 참고용 · 계산기 허브'
  ].join('\n');
}

$('#form').addEventListener('input', () => {
  compare.touch();
  const n = Number($('#deposit').value);
  if (Number.isFinite(n)) $('#deposit-slider').value = String(Math.max(0, Math.min(100000, n)));
  render();
  save();
});
$('#form').addEventListener('submit', (e) => e.preventDefault());
document.querySelectorAll('.presets button').forEach((b) => b.addEventListener('click', () => {
  $('#deposit').value = b.dataset.v;
  $('#deposit').dispatchEvent(new Event('input', { bubbles: true }));
}));
document.querySelectorAll('.example-chip').forEach((b) => b.addEventListener('click', () => applyExample(b.dataset.example)));
bindAmountTools({ inputId: 'deposit', sliderId: 'deposit-slider', addSel: '.quick-btn[data-add]', resetSel: '.quick-btn[data-reset]', min: 0, max: 100000, step: 1000 });
$('#reset').addEventListener('click', reset);
bindCopy('copy-jeonse', 'copy-jeonse-msg', summary);
onExample('jeonse-loan', applyExample);

(function init() {
  const saved = loadSaved(KEY);
  if (saved) applyState(saved);
  render();
  if (saved) showRestored($('#restored'));
  reportHeight('jeonse-loan-widget:height', $('#app'));
})();
