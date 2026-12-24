import { giftTax, validateGift, GIFT_TAX, RELATION_LABEL } from '../lib/gift-tax.js';
import { manwon } from '../lib/jeonse.js';
import { won } from '../lib/salary.js';
import { loadSaved, saveState, clearSaved, showRestored, bindCopy, onExample, bindAmountTools, createCompare } from '../lib/friendly.js';
import { reportHeight } from '../lib/frame-height.js';
import { completeReporter } from '../lib/complete.js';

const $ = (s) => document.querySelector(s);
const relation = () => $('input[name=relation]:checked').value;
const KEY = 'gift-tax';
const complete = completeReporter('gift-tax');
const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const DEFAULTS = { relation: 'adult-child', amount: 5000, prior: 0, marriage: false, credit: false };
const EXAMPLES = {
  'gift-5000': { relation: 'adult-child', amount: 5000, prior: 0, marriage: false },
  'gift-again': { relation: 'adult-child', amount: 5000, prior: 5000, marriage: false },
  'gift-wedding': { relation: 'adult-child', amount: 15000, prior: 0, marriage: true }
};
let last = null;
const compare = createCompare('gift-tax', $('#cmp-prev'), won);

function collect() {
  return { relation: relation(), amount: $('#amount').value, prior: $('#prior').value, marriage: $('#marriage').checked, credit: $('#credit').checked, date: $('#gift-date').value };
}
// 증여일이 오늘이면 저장하지 않아, 다음에 열었을 때 그날의 날짜가 기본값이 됩니다.
function save() {
  const st = collect();
  if (st.date === today()) delete st.date;
  saveState(KEY, st);
}

function syncMarriage() {
  const child = GIFT_TAX.childRelations.includes(relation());
  const box = $('#marriage');
  box.disabled = !child;
  if (!child) box.checked = false;
  $('#marriage-why').textContent = !child
    ? '자녀가 부모·조부모에게서 받을 때만 고를 수 있어요.'
    : box.checked && $('#gift-date').value && $('#gift-date').value < GIFT_TAX.marriageBirthFrom
      ? '2024년 1월 1일 전 증여에는 적용되지 않아 빼고 계산했어요.'
      : '혼인신고 전후 2년, 또는 자녀 출생일부터 2년 안에 받는 경우예요.';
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

const toWon = (raw) => (raw.trim() === '' ? NaN : Math.round(Number(raw) * 10000));
const width = (part, whole) => (whole > 0 ? (part / whole) * 100 : 0).toFixed(1) + '%';

function render() {
  syncMarriage();
  const raw = $('#amount').value.trim();
  const priorRaw = $('#prior').value.trim();
  const p = {
    relation: relation(), amount: toWon(raw), prior: priorRaw === '' ? 0 : toWon(priorRaw),
    marriageBirth: $('#marriage').checked, giftDate: $('#gift-date').value
  };
  // 브라우저가 숫자가 아닌 입력을 빈 값으로 돌려주는 경우를 0원으로 오해하지 않습니다.
  if ($('#prior').validity.badInput) p.prior = NaN;
  document.querySelectorAll('.presets button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === raw)));
  syncExampleChips();
  const err = validateGift(p);
  $('#err').textContent = err;
  $('#res').hidden = !!err;
  $('#amount-hint').textContent = p.amount > 0 ? `= ${manwon(p.amount)}` : '';
  $('#prior-hint').textContent = p.prior > 0 ? `= ${manwon(p.prior)}` : '';
  if (err) { last = null; complete(null); return; }
  complete({ ...p, credit: $('#credit').checked });
  const r = giftTax(p);
  const useCredit = $('#credit').checked;
  const shown = useCredit ? r.taxAfterCredit : r.tax;
  const deadline = `${r.deadline.date} (${r.deadline.weekday})`;
  const who = RELATION_LABEL[p.relation];
  last = { p, r, shown, useCredit };

  const taxLabel = useCredit ? '예상 증여세 (기한 내 신고)' : '예상 증여세';
  $('#o-tax-label').textContent = taxLabel;
  $('#o-tax').textContent = won(shown);
  $('#zero').hidden = shown !== 0;
  $('#line').textContent = shown === 0
    ? `${who}에게 ${manwon(p.amount)}을 주면 증여세 0원이에요.`
    : `${who}에게 ${manwon(p.amount)}을 주면 증여세는 약 ${won(shown)}이에요.`;
  $('#credit-note').textContent = `기한 내 신고하면 산출세액의 3%(${won(r.credit)})를 공제해 ${won(r.taxAfterCredit)}이에요.`;
  $('#prior-warn').hidden = !r.priorOverLimit;

  $('#o-deduction').textContent = manwon(r.deduction);
  $('#o-limit').textContent = manwon(r.limit);
  $('#o-remain').textContent = manwon(r.remaining);
  $('#o-value').textContent = manwon(r.taxableValue);
  $('#o-base').textContent = manwon(r.taxBase);
  $('#o-rate').textContent = r.rateLabel;
  $('#o-deadline').textContent = deadline;

  $('#bar-deduction').style.width = width(r.deduction, r.taxableValue);
  $('#bar-base').style.width = width(r.taxBase, r.taxableValue);
  $('#bar-base').hidden = r.taxBase === 0;
  const dPct = Math.round((r.deduction / r.taxableValue) * 100);
  $('#deduction-pct').textContent = `${dPct}%`;
  $('#base-pct').textContent = `${100 - dPct}%`;
  $('#value-bar').setAttribute('aria-label', `과세가액 ${manwon(r.taxableValue)} 중 공제 ${manwon(r.deduction)}, 과세표준 ${manwon(r.taxBase)}`);

  $('#penalty-card').hidden = r.tax === 0;
  const unfiled = r.tax + Math.round(r.tax * 0.2);
  $('#bar-filed').style.width = width(r.taxAfterCredit, unfiled);
  $('#bar-filed-val').textContent = won(r.taxAfterCredit);
  $('#bar-unfiled-val').textContent = won(unfiled);

  $('#f-value').textContent = manwon(r.taxableValue);
  $('#f-deduction').textContent = '−' + manwon(r.deduction);
  $('#f-base').textContent = manwon(r.taxBase);
  $('#f-tax-label').textContent = taxLabel;
  $('#f-tax').textContent = won(shown);
  compare.update({ value: shown, text: `증여세 ${won(shown)}`, input: `${who} · ${manwon(p.amount)}` });

  $('#action-gift').textContent = r.tax === 0
    ? `낼 세금이 없어도 ${deadline}까지 홈택스에 신고해 두면 나중에 자금 출처를 설명하기 좋아요. 송금 내역도 남겨 두세요.`
    : `${deadline}까지 홈택스에서 증여세를 신고·납부하세요. 송금 내역과 가족관계증명서를 챙기고, 금액이 크거나 부동산이면 세무사와 상담하세요.`;
}

function applyState(st) {
  if (!st) return;
  if (st.relation) {
    const el = $(`input[name=relation][value="${st.relation}"]`);
    if (el) el.checked = true;
  }
  if (st.amount !== undefined) $('#amount').value = st.amount;
  if (st.prior !== undefined) $('#prior').value = st.prior;
  if (st.marriage !== undefined) {
    $('#marriage').disabled = false;
    $('#marriage').checked = !!st.marriage;
  }
  if (st.credit !== undefined) $('#credit').checked = !!st.credit;
  if (st.date) $('#gift-date').value = st.date;
}

function applyExample(id) {
  const ex = EXAMPLES[id];
  if (!ex) return;
  applyState(ex);
  compare.touch();
  render();
  save();
}

function reset() {
  complete.rebase();
  applyState({ ...DEFAULTS, date: today() });
  clearSaved(KEY);
  compare.clear();
  $('#restored').hidden = true;
  render();
  save();
}

function summary() {
  if (!last) return '';
  const { p, r, shown, useCredit } = last;
  return [
    `${RELATION_LABEL[p.relation]}에게 ${manwon(p.amount)} 증여 (지난 10년 ${manwon(p.prior)}${r.extraApplied ? ', 혼인·출산 공제 적용' : ''}) → 예상 증여세 ${won(shown)}${useCredit ? ' (기한 내 신고)' : ''}`,
    `공제 ${manwon(r.deduction)} · 과세표준 ${manwon(r.taxBase)} · 신고 마감 ${r.deadline.date} (${r.deadline.weekday})`,
    '2026·2027년 기준 참고용 · 계산기 허브'
  ].join('\n');
}

$('#form').addEventListener('input', () => {
  compare.touch();
  render();
  save();
});
$('#form').addEventListener('submit', (e) => e.preventDefault());
document.querySelectorAll('.presets button').forEach((b) => b.addEventListener('click', () => {
  $('#amount').value = b.dataset.v;
  $('#amount').dispatchEvent(new Event('input', { bubbles: true }));
}));
document.querySelectorAll('.example-chip').forEach((b) => b.addEventListener('click', () => applyExample(b.dataset.example)));
bindAmountTools({ inputId: 'amount', addSel: '.quick-btn[data-add]', resetSel: '.quick-btn[data-reset]', min: 0, max: 10000000 });
$('#reset').addEventListener('click', reset);
bindCopy('copy-gift', 'copy-gift-msg', summary);
onExample('gift-tax', applyExample);

(function init() {
  $('#gift-date').value = today();
  const saved = loadSaved(KEY);
  if (saved) applyState(saved);
  render();
  if (saved) showRestored($('#restored'));
  reportHeight('gift-tax-widget:height', $('#app'));
})();
