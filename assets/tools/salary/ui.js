import { netSalary, validateSalary, severance, validateSeverance, retirementTaxEstimate, won, RATES_2026 } from '../lib/salary.js';

const $ = (s) => document.querySelector(s);
const radio = (n) => document.querySelector(`input[name=${n}]:checked`).value;
const num = (id) => Number($(id).value);
const n0 = (n) => Math.round(n).toLocaleString('ko-KR');

function manHint(v) {
  const eok = Math.floor(v / 10000), man = Math.round(v % 10000);
  return '= ' + (eok ? `${eok}억 ` : '') + (man ? `${man.toLocaleString('ko-KR')}만` : '') + '원';
}

function renderNet() {
  const unit = radio('unit');
  $('#amount-lbl').textContent = unit === 'annual' ? '연봉 (만원, 세금 떼기 전)' : '월급 (만원, 세금 떼기 전)';
  $('#amount-hint').textContent = manHint(num('#amount'));
  const p = { amount: Math.round(num('#amount') * 10000), unit, mealTaxFree: $('#meal').checked, family: num('#family'), children: num('#children') };
  const err = validateSalary(p);
  $('#err-net').textContent = err;
  $('#res-net').hidden = !!err;
  if (err) return;
  const r = netSalary(p);
  $('#o-net').textContent = won(r.net);
  $('#o-net-y').textContent = won(r.annual.net);
  $('#net-line').textContent = `세금 떼기 전 ${won(r.monthlyGross)}에서 ${won(r.deductions)}을 떼고, 매달 ${won(r.net)}을 받아요.`;
  const rows = [
    ['세전 월급 (떼기 전)', r.monthlyGross, ''],
    ['└ 비과세 식대 (세금 안 뗌)', r.meal, 'meal'],
    ['국민연금 (4.75%)', r.nps, 'nps'],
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
  $('#net-note').textContent = `과세 월급 ${won(r.taxable)} 기준 · 연 소득세 산출세액 ${won(r.detail.annualCalc)}, 과세표준 ${won(r.detail.taxBase)}. 국민연금 기준소득월액은 ${n0(RATES_2026.nps.floor)}~${n0(RATES_2026.nps.cap)}원 범위로 제한됩니다.`;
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
  if (err) return;
  const r = severance(p);
  $('#v-pay').textContent = won(r.pay);
  $('#v-days').textContent = `${n0(r.days)}일`;
  $('#v-avg').textContent = won(r.dailyAvg);
  $('#sev-line').textContent = `재직 ${n0(r.days)}일 기준 예상 퇴직금은 ${won(r.pay)}이에요.`;
  $('#v-elig').textContent = r.eligible
    ? `계속근로기간 1년 이상이라 법정 퇴직금 대상이에요. (퇴사 직전 3개월 ${r.periodDays}일 · 임금 총액 ${won(r.wage3)}) 주 15시간 미만 근로자는 대상에서 제외됩니다.`
    : '재직일수가 365일 미만이라 법정 퇴직금 지급 대상이 아니에요. 아래 금액은 참고용 환산값입니다(회사 규정에 따라 지급될 수도 있어요).';
  const t = retirementTaxEstimate(r.pay, r.serviceYears);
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

document.querySelectorAll('input[name=mode]').forEach((e) => e.addEventListener('change', mode));
$('#form-net').addEventListener('input', renderNet);
$('#form-sev').addEventListener('input', renderSev);
for (const f of ['#form-net', '#form-sev']) $(f).addEventListener('submit', (e) => e.preventDefault());
mode();
renderNet();
renderSev();
