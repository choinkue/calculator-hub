import { netSalary, validateSalary, severance, validateSeverance, retirementTaxEstimate, won, RATES_2027 } from '../lib/salary.js';
import { loadSaved, saveState, clearSaved, showRestored, bindCopy, onExample, bindAmountTools, createCompare } from '../lib/friendly.js';
import { reportHeight } from '../lib/frame-height.js';
import { completeReporter } from '../lib/complete.js';

const $ = (s) => document.querySelector(s);
const radio = (n) => document.querySelector(`input[name=${n}]:checked`).value;
const num = (id) => Number($(id).value);
const n0 = (n) => Math.round(n).toLocaleString('ko-KR');
const KEY = 'salary';
const completeNet = completeReporter('salary');
const completeSev = completeReporter('salary');

const DEFAULTS = {
  mode: 'net', unit: 'annual', amount: 4000, family: 1, children: 0, meal: true,
  sPay: 300, sBonus: 0, sLeave: 0, sStart: '2020-01-01', sEnd: '2025-12-31'
};

const EXAMPLES = {
  'salary-5000': { mode: 'net', unit: 'annual', amount: 5000, family: 3, children: 1, meal: true },
  'salary-4000': { mode: 'net', unit: 'annual', amount: 4000, family: 1, children: 0, meal: true },
  'salary-monthly300': { mode: 'net', unit: 'monthly', amount: 300, family: 1, children: 0, meal: true },
  'sev-5y': { mode: 'sev', sPay: 300, sBonus: 0, sLeave: 0, sStart: '2020-01-01', sEnd: '2025-12-31' }
};

const cmpNet = createCompare('salary', $('#cmp-net'), won);
const cmpSev = createCompare('salary-sev', $('#cmp-sev'), won);
let lastNet = null;
let lastSev = null;
let restoredOnce = false;

function manHint(v) {
  const eok = Math.floor(v / 10000), man = Math.round(v % 10000);
  return '= ' + (eok ? `${eok}억 ` : '') + (man ? `${man.toLocaleString('ko-KR')}만` : '') + '원';
}

function readUnit() {
  return document.querySelector('input[name=unit]:checked').value;
}

function collect() {
  return {
    mode: radio('mode'),
    unit: readUnit(),
    amount: $('#amount').value,
    family: $('#family').value,
    children: $('#children').value,
    meal: $('#meal').checked,
    sPay: $('#s-pay').value,
    sBonus: $('#s-bonus').value,
    sLeave: $('#s-leave').value,
    sStart: $('#s-start').value,
    sEnd: $('#s-end').value
  };
}

function save() { saveState(KEY, collect()); }

function applyState(st) {
  if (!st) return;
  const setRadio = (name, val) => {
    const el = document.querySelector(`input[name=${name}][value="${val}"]`);
    if (el) el.checked = true;
  };
  if (st.mode === 'net' || st.mode === 'sev') setRadio('mode', st.mode);
  if (st.unit === 'annual' || st.unit === 'monthly') setRadio('unit', st.unit);
  const put = (id, v) => { if (v !== undefined && v !== null && v !== '') $(id).value = v; };
  put('#amount', st.amount);
  put('#family', st.family);
  put('#children', st.children);
  if (typeof st.meal === 'boolean') $('#meal').checked = st.meal;
  put('#s-pay', st.sPay);
  put('#s-bonus', st.sBonus);
  put('#s-leave', st.sLeave);
  put('#s-start', st.sStart);
  put('#s-end', st.sEnd);
}

function syncExampleChips() {
  const cur = collect();
  document.querySelectorAll('.example-chip').forEach((b) => {
    const ex = EXAMPLES[b.dataset.example];
    if (!ex) return;
    const on = Object.keys(ex).every((k) => String(ex[k]) === String(cur[k]));
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

function renderNet() {
  const unit = readUnit();
  $('#amount-lbl').textContent = unit === 'annual' ? '연봉 (만원, 세금 떼기 전)' : '월급 (만원, 세금 떼기 전)';
  $('#amount-hint').textContent = manHint(num('#amount'));
  const p = { amount: Math.round(num('#amount') * 10000), unit, mealTaxFree: $('#meal').checked, family: num('#family'), children: num('#children') };
  const err = validateSalary(p);
  $('#err-net').textContent = err;
  $('#res-net').hidden = !!err;
  if (err) { lastNet = null; completeNet(null); return; }
  completeNet(p);
  const r = netSalary(p);
  lastNet = { p, r };
  $('#o-net').textContent = won(r.net);
  $('#o-net-y').textContent = won(r.annual.net);
  $('#net-line').textContent = `세금 떼기 전 ${won(r.monthlyGross)}에서 ${won(r.deductions)}을 떼고, 매달 ${won(r.net)}을 받아요.`;

  const share = (v) => (r.monthlyGross > 0 ? Math.min(100, Math.max(0, (v / r.monthlyGross) * 100)) : 0);
  const parts = { net: share(r.net), ins: share(r.insurance), tax: share(r.incomeTax + r.localTax) };
  for (const [k, v] of Object.entries(parts)) {
    $(`#net-ratio-${k}`).style.width = v.toFixed(1) + '%';
    $(`#net-ratio-${k}-pct`).textContent = v.toFixed(1) + '%';
  }
  $('#net-ratio-bar').setAttribute('aria-label', `세전 월급 ${won(r.monthlyGross)} 중 실수령 ${parts.net.toFixed(1)}%, 4대보험 ${parts.ins.toFixed(1)}%, 세금 ${parts.tax.toFixed(1)}%`);
  $('#o-ded').textContent = won(r.deductions);
  $('#o-rate').textContent = parts.net.toFixed(1) + '%';
  $('#bar-net').style.width = parts.net.toFixed(1) + '%';
  $('#bar-gross-val').textContent = won(r.monthlyGross);
  $('#bar-net-val').textContent = won(r.net);
  $('#f-gross').textContent = won(r.monthlyGross);
  $('#f-ins').textContent = '−' + won(r.insurance);
  $('#f-tax').textContent = '−' + won(r.incomeTax + r.localTax);
  $('#f-net').textContent = won(r.net);
  cmpNet.update({ value: r.net, text: `월 ${won(r.net)}`, input: `${unit === 'annual' ? '연봉' : '월급'} ${n0(p.amount / 10000)}만원 · 가족 ${p.family}명` });

  $('#action-net').textContent = !p.mealTaxFree
    ? '회사가 식대를 비과세로 처리하는지 확인해 보세요. 체크하면 월 20만원까지 세금을 덜 떼요. 남는 돈은 연금저축·IRP에 넣어 연말정산 환급을 늘릴 수 있어요.'
    : '식대 20만원은 비과세라 그대로 챙기고, 남는 돈이 있으면 연금저축·IRP에 넣어 연말정산 세액공제를 받아 보세요.';

  const rows = [
    ['세전 월급 (떼기 전)', r.monthlyGross, ''],
    ['└ 비과세 식대 (세금 안 뗌)', r.meal, 'meal'],
    ['국민연금 (5%)', r.nps, 'nps'],
    ['건강보험 (3.595%)', r.health, 'health'],
    ['장기요양보험', r.ltc, 'ltc'],
    ['고용보험 (0.9%)', r.ei, 'ei'],
    ['근로소득세 (간이세액)', r.incomeTax, 'tax'],
    ['지방소득세 (소득세의 10%)', r.localTax, 'local'],
    ['공제 합계 (떼는 돈 총액)', r.deductions, 'sum'],
    ['실수령액 (받는 돈)', r.net, 'net']
  ];
  const tb = $('#t-net tbody');
  tb.innerHTML = '';
  for (const [label, v, k] of rows) {
    const tr = document.createElement('tr');
    if (k === 'sum' || k === 'net') tr.className = 'sum';
    tr.dataset.k = k;
    tr.innerHTML = `<td>${label}</td><td data-m>${n0(v)}</td><td data-y>${n0(v * 12)}</td>`;
    tb.appendChild(tr);
  }
  $('#net-note').textContent = `과세 월급 ${won(r.taxable)} 기준 · 연 소득세 산출세액 ${won(r.detail.annualCalc)}, 과세표준 ${won(r.detail.taxBase)}. 국민연금 기준소득월액은 ${n0(RATES_2027.nps.floor)}~${n0(RATES_2027.nps.cap)}원 범위로 제한됩니다.`;
}

function renderSev() {
  const p = {
    monthlyPay: Math.round(num('#s-pay') * 10000),
    annualBonus: Math.round(num('#s-bonus') * 10000),
    annualLeavePay: Math.round(num('#s-leave') * 10000),
    startDate: $('#s-start').value,
    endDate: $('#s-end').value
  };
  const err = validateSeverance(p);
  $('#err-sev').textContent = err;
  $('#res-sev').hidden = !!err;
  if (err) { lastSev = null; completeSev(null); return; }
  completeSev(p);
  const r = severance(p);
  const t = retirementTaxEstimate(r.pay, r.serviceYears);
  lastSev = { p, r, t };
  $('#v-pay').textContent = won(r.pay);
  $('#v-days').textContent = `${n0(r.days)}일`;
  $('#v-avg').textContent = won(r.dailyAvg);
  $('#v-net').textContent = won(t.net);
  cmpSev.update({ value: r.pay, text: won(r.pay), input: `월 급여 ${n0(p.monthlyPay / 10000)}만원 · 재직 ${n0(r.days)}일` });
  $('#sev-line').textContent = `재직 ${n0(r.days)}일 기준 예상 퇴직금은 ${won(r.pay)}이에요.`;
  $('#v-elig').textContent = r.eligible
    ? `계속근로기간 1년 이상이라 법정 퇴직금 대상이에요. (퇴사 직전 3개월 ${r.periodDays}일 · 임금 총액 ${won(r.wage3)}) 주 15시간 미만 근로자는 대상에서 제외됩니다.`
    : '재직일수가 365일 미만이라 법정 퇴직금 지급 대상이 아니에요. 아래 금액은 참고용 환산값입니다(회사 규정에 따라 지급될 수도 있어요).';

  const taxPct = r.pay > 0 ? Math.min(100, Math.max(0, ((t.tax + t.localTax) / r.pay) * 100)) : 0;
  const netPct = 100 - taxPct;
  $('#sev-ratio-net').style.width = netPct.toFixed(1) + '%';
  $('#sev-ratio-tax').style.width = Math.max(0.8, taxPct).toFixed(1) + '%';
  $('#sev-ratio-net-pct').textContent = netPct.toFixed(1) + '%';
  $('#sev-ratio-tax-pct').textContent = taxPct.toFixed(1) + '%';
  $('#sev-ratio-bar').setAttribute('aria-label', `퇴직금 ${won(r.pay)} 중 세후 수령 ${netPct.toFixed(1)}%, 퇴직소득세 ${taxPct.toFixed(1)}%`);

  $('#action-sev').textContent = r.eligible
    ? '계속근로 1년 이상이면 법정 퇴직금 대상이에요. IRP로 옮기면 세금을 바로 내지 않고 연금으로 받을 때까지 미룰 수 있어요.'
    : '재직 1년 미만이면 법정 퇴직금 대상이 아니에요. 회사 규정에 따라 지급될 수 있으니 인사팀에 확인해 보세요.';

  const rows = [
    ['근속연수(올림)', `${t.years}년`],
    ['근속연수공제', won(t.serviceDeduction)],
    ['환산급여', won(t.converted)],
    ['환산급여공제', won(t.convertedDeduction)],
    ['퇴직소득 과세표준(환산)', won(t.taxBase)],
    ['퇴직소득세(추정)', won(t.tax)],
    ['지방소득세(10%)', won(t.localTax)],
    ['세후 수령액(추정)', won(t.net)]
  ];
  const tb = $('#t-sev tbody');
  tb.innerHTML = '';
  for (const [a, b] of rows) {
    const tr = document.createElement('tr');
    if (a.startsWith('세후')) tr.className = 'sum';
    tr.innerHTML = `<td>${a}</td><td>${b}</td>`;
    tb.appendChild(tr);
  }
}

function mode() {
  const m = radio('mode');
  $('#sec-net').hidden = m !== 'net';
  $('#sec-sev').hidden = m !== 'sev';
}

function renderAll() {
  syncExampleChips();
  renderNet();
  renderSev();
}

function applyExample(id) {
  const ex = EXAMPLES[id];
  if (!ex) return;
  applyState(ex);
  (ex.mode === 'sev' ? cmpSev : cmpNet).touch();
  mode();
  renderAll();
  save();
}

function resetNet() {
  completeNet.rebase();
  applyState({ unit: 'annual', amount: 4000, family: 1, children: 0, meal: true });
  clearSaved(KEY);
  cmpNet.clear();
  $('#restored-net').hidden = true;
  save();
  renderAll();
}

function resetSev() {
  completeSev.rebase();
  applyState({ sPay: 300, sBonus: 0, sLeave: 0, sStart: '2020-01-01', sEnd: '2025-12-31' });
  clearSaved(KEY);
  cmpSev.clear();
  $('#restored-sev').hidden = true;
  save();
  renderAll();
}

function summaryNet() {
  if (!lastNet) return '';
  const { p, r } = lastNet;
  const label = p.unit === 'annual' ? '연봉' : '월급';
  return [
    `${label} ${n0(p.amount / 10000)}만원 → 매달 실수령 ${won(r.net)} (1년 ${won(r.annual.net)})`,
    `세전 월급 ${won(r.monthlyGross)} − 공제 ${won(r.deductions)} (4대보험 ${won(r.insurance)}·소득세 ${won(r.incomeTax + r.localTax)})`,
    '2027년 요율 기준 참고용 · 계산기 허브'
  ].join('\n');
}

function summarySev() {
  if (!lastSev) return '';
  const { r, t } = lastSev;
  return [
    `월 급여 ${n0(lastSev.p.monthlyPay / 10000)}만원 · 재직 ${n0(r.days)}일 → 예상 퇴직금 ${won(r.pay)}`,
    `퇴직소득세 추정 ${won(t.tax + t.localTax)} → 세후 수령 ${won(t.net)}`,
    '2027년 기준 참고용 · 계산기 허브'
  ].join('\n');
}

/* 이벤트 연결 */
document.querySelectorAll('input[name=mode]').forEach((e) => e.addEventListener('change', () => { mode(); save(); syncExampleChips(); }));
$('#form-net').addEventListener('input', () => { cmpNet.touch(); renderNet(); syncExampleChips(); save(); });
$('#form-sev').addEventListener('input', () => { cmpSev.touch(); renderSev(); syncExampleChips(); save(); });
for (const f of ['#form-net', '#form-sev']) $(f).addEventListener('submit', (e) => e.preventDefault());

document.querySelectorAll('.example-chip').forEach((b) => b.addEventListener('click', () => applyExample(b.dataset.example)));
document.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
  const id = b.dataset.for;
  const el = document.getElementById(id);
  const min = Number(el.min || 0), max = Number(el.max || 99);
  const v = Number(el.value) || 0;
  el.value = String(Math.max(min, Math.min(max, v + Number(b.dataset.step))));
  el.dispatchEvent(new Event('input', { bubbles: true }));
}));
document.querySelectorAll('[data-add-for], [data-reset-for]').forEach((b) => b.addEventListener('click', () => {
  const el = document.getElementById(b.dataset.addFor || b.dataset.resetFor);
  if (b.dataset.resetFor) el.value = '0';
  else el.value = String((Number(el.value) || 0) + Number(b.dataset.add));
  el.dispatchEvent(new Event('input', { bubbles: true }));
}));

bindAmountTools({
  inputId: 'amount', sliderId: 'amount-slider',
  addSel: '.quick-btn[data-add]', resetSel: '.quick-btn[data-reset]',
  min: 0, max: 20000, step: 100
});

$('#reset-net').addEventListener('click', resetNet);
$('#reset-sev').addEventListener('click', resetSev);
bindCopy('copy-net', 'copy-net-msg', summaryNet);
bindCopy('copy-sev', 'copy-sev-msg', summarySev);
onExample('salary', applyExample);

/* 시작: 저장된 입력값 복원 → 없으면 기본값 */
(function init() {
  const saved = loadSaved(KEY);
  if (saved) {
    applyState(saved);
    restoredOnce = true;
  }
  mode();
  renderAll();
  if (restoredOnce) {
    const m = radio('mode');
    showRestored(m === 'sev' ? $('#restored-sev') : $('#restored-net'));
  }
  reportHeight('salary-widget:height', $('#app'));
})();
