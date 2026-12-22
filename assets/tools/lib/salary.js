/* 연봉 실수령액·퇴직금 계산 로직 (브라우저·Node 공용, 의존성 없음)
 *
 * 기준: 2027년 1월 급여(확인일 2026-12-22). 요율·한도는 아래 RATES_2027 한 곳에만 둔다.
 *  - 국민연금: 보험료율 10.0%(근로자 5.0%) — 국민연금법 부칙(2025.4.2. 법률 제20903호) 제4조,
 *    기준소득월액 하한 41만원·상한 659만원(2026.7.1.~2027.6.30. 적용, 보건복지부 고시)
 *  - 건강보험: 7.19%(근로자 50%), 월 보험료 상한 9,183,480원(2026년 고시값, 2027년 고시 확인 필요)
 *  - 장기요양: 건강보험료의 13.90%(소득 대비 0.9994%) — 근로자 50%
 *  - 고용보험(실업급여): 근로자 0.9% (보험료징수법 시행령 제12조, 실업급여 1.8%의 절반).
 *    1.0%(총 2.0%) 인상 시행령은 입법예고 단계라 확정 공포 후 반영한다
 *  - 근로소득세: 소득세법 시행령 별표2(근로소득 간이세액표) 산정 방식 — 근로소득공제·기본공제·연금보험료공제·
 *    특별소득공제 정액 산식·세율·근로소득세액공제를 차례로 적용해 연 세액을 만든 뒤 12로 나눔
 *  - 지방소득세: 소득세의 10%
 *  - 비과세 식대: 월 20만원(소득세법 시행령 제12조)
 *
 * 실제 원천징수는 국세청 간이세액표(급여 구간 중간값 기준 조견표)로 하므로 이 계산과 수천 원 차이가 날 수 있다.
 */
export const RATES_2027 = {
  asOf: '2026-12-22',
  nps: { rate: 0.1, employee: 0.05, floor: 410000, cap: 6590000 },
  health: { rate: 0.0719, capTotal: 9183480 },
  ltc: { ofHealth: 0.139 },
  ei: { employee: 0.009 },
  localTax: 0.1,
  mealTaxFree: 200000
};

const floor10 = (n) => Math.floor(n / 10) * 10;

/** 월 과세급여(비과세 제외)로 4대보험 근로자 부담분 계산 */
export function insurances(monthlyTaxable) {
  const w = Math.max(0, monthlyTaxable);
  const base = Math.min(RATES_2027.nps.cap, Math.max(RATES_2027.nps.floor, Math.floor(w / 1000) * 1000));
  const nps = w === 0 ? 0 : floor10(base * RATES_2027.nps.employee);
  const healthTotal = Math.min(RATES_2027.health.capTotal, floor10(w * RATES_2027.health.rate));
  const health = floor10(healthTotal / 2);
  const ltcTotal = floor10(healthTotal * RATES_2027.ltc.ofHealth);
  const ltc = floor10(ltcTotal / 2);
  const ei = floor10(w * RATES_2027.ei.employee);
  return { nps, health, ltc, ei, total: nps + health + ltc + ei };
}

/* ---------- 소득세 ---------- */
export function earnedIncomeDeduction(g) {
  let d;
  if (g <= 5e6) d = g * 0.7;
  else if (g <= 15e6) d = 3.5e6 + (g - 5e6) * 0.4;
  else if (g <= 45e6) d = 7.5e6 + (g - 15e6) * 0.15;
  else if (g <= 1e8) d = 12e6 + (g - 45e6) * 0.05;
  else d = 14.75e6 + (g - 1e8) * 0.02;
  return Math.min(d, 20e6);
}

/** 간이세액표 특별소득공제 정액 산식(공제대상자 1명/2명/3명 이상) */
export function specialDeduction(g, family) {
  const n = family >= 3 ? 3 : family;
  const base = { 1: 3.1e6, 2: 3.6e6, 3: 5e6 }[n];
  const pct1 = n === 3 ? 0.07 : 0.04; // 3천만원 이하·3천~4,500만원 구간 비율
  if (g <= 30e6) return base + g * pct1;
  if (g <= 45e6) return base + g * pct1 - (g - 30e6) * 0.05;
  const pct2 = { 1: 0.015, 2: 0.02, 3: 0.05 }[n];
  if (g <= 70e6) return base + g * pct2;
  const pct3 = { 1: 0.005, 2: 0.01, 3: 0.03 }[n];
  return base + g * pct3; // 1억 2천만원 초과 구간은 같은 산식을 연장 적용(근사)
}

export function taxFromBase(tb) {
  const t = [
    [14e6, 0.06, 0], [50e6, 0.15, 1.26e6], [88e6, 0.24, 5.76e6], [150e6, 0.35, 15.44e6],
    [300e6, 0.38, 19.94e6], [500e6, 0.4, 25.94e6], [1e9, 0.42, 35.94e6], [Infinity, 0.45, 65.94e6]
  ];
  for (const [lim, r, ded] of t) if (tb <= lim) return Math.max(0, tb * r - ded);
  return 0;
}

export function earnedIncomeTaxCredit(tax, g) {
  let credit = tax <= 1.3e6 ? tax * 0.55 : 715000 + (tax - 1.3e6) * 0.3;
  let cap;
  if (g <= 33e6) cap = 740000;
  else if (g <= 70e6) cap = Math.max(660000, 740000 - (g - 33e6) * 0.008);
  else if (g <= 120e6) cap = Math.max(500000, 660000 - (g - 70e6) * 0.5);
  else cap = Math.max(200000, 500000 - (g - 120e6) * 0.5);
  return Math.min(credit, cap);
}

/** 8세 이상 20세 이하 자녀 세액공제(소득세법 제59조의2): 1명 25만, 2명 55만, 3명 이상 55만+40만×(n−2) */
export function childCredit(n) {
  if (n <= 0) return 0;
  if (n === 1) return 250000;
  return 550000 + (n - 2) * 400000;
}

/** 월 소득세(간이세액표 방식). monthlyTaxable: 비과세 제외 월 급여, pension: 월 국민연금 본인부담액 */
export function monthlyIncomeTax({ monthlyTaxable, family = 1, children = 0, pension = 0 }) {
  const g = monthlyTaxable * 12;
  const taxBase = Math.max(0, g - earnedIncomeDeduction(g) - 1.5e6 * family - pension * 12 - specialDeduction(g, family));
  const calc = taxFromBase(taxBase);
  const credit = earnedIncomeTaxCredit(calc, g);
  const annual = Math.max(0, calc - credit - childCredit(children));
  return { annualGross: g, taxBase, annualCalc: calc, annualTax: annual, tax: floor10(annual / 12) };
}

export function validateSalary({ amount, family, children }) {
  if (!(Number.isFinite(amount) && amount > 0)) return '연봉 또는 월급을 0보다 큰 금액으로 입력하세요.';
  if (!(Number.isInteger(family) && family >= 1 && family <= 20)) return '공제대상 가족 수(본인 포함)는 1~20명 사이로 입력하세요.';
  if (!(Number.isInteger(children) && children >= 0 && children <= family - 1)) return '8~20세 자녀 수는 0명 이상, 가족 수(본인 제외) 이하로 입력하세요.';
  return '';
}

/**
 * @param {{amount:number, unit:'annual'|'monthly', mealTaxFree:boolean, family:number, children:number}} p amount 는 원 단위(세전)
 */
export function netSalary(p) {
  const err = validateSalary(p);
  if (err) throw new Error(err);
  const monthlyGross = Math.floor(p.unit === 'annual' ? p.amount / 12 : p.amount);
  const meal = p.mealTaxFree ? Math.min(RATES_2027.mealTaxFree, monthlyGross) : 0;
  const taxable = monthlyGross - meal;
  const ins = insurances(taxable);
  const it = monthlyIncomeTax({ monthlyTaxable: taxable, family: p.family, children: p.children, pension: ins.nps });
  const local = floor10(it.tax * RATES_2027.localTax);
  const deductions = ins.total + it.tax + local;
  const net = monthlyGross - deductions;
  return {
    monthlyGross, meal, taxable,
    nps: ins.nps, health: ins.health, ltc: ins.ltc, ei: ins.ei, insurance: ins.total,
    incomeTax: it.tax, localTax: local, deductions, net,
    annual: { gross: monthlyGross * 12, deductions: deductions * 12, net: net * 12 },
    detail: it
  };
}

/* ---------- 퇴직금 ---------- */
const parse = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
};
const DAY = 86400000;
const addMonthsUTC = (d, n) => {
  const r = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(d.getUTCDate(), last));
  return r;
};

export function validateSeverance({ monthlyPay, startDate, endDate }) {
  if (!(Number.isFinite(monthlyPay) && monthlyPay > 0)) return '월 급여를 0보다 큰 금액으로 입력하세요.';
  const s = parse(startDate), e = parse(endDate);
  if (!s || !e) return '입사일과 퇴사일을 날짜로 입력하세요.';
  if (e < s) return '퇴사일은 입사일 이후여야 해요.';
  return '';
}

/** 퇴직금(법정): 1일 평균임금 × 30일 × (재직일수 ÷ 365). 재직일수는 입사일·퇴사일을 모두 포함해 센다. */
export function severance({ monthlyPay, annualBonus = 0, annualLeavePay = 0, startDate, endDate }) {
  const err = validateSeverance({ monthlyPay, startDate, endDate });
  if (err) throw new Error(err);
  const s = parse(startDate), e = parse(endDate);
  const endExcl = new Date(e.getTime() + DAY);
  const days = Math.round((endExcl - s) / DAY); // 재직일수(양 끝 포함)
  const threeStart = addMonthsUTC(endExcl, -3);
  const periodDays = Math.round((endExcl - threeStart) / DAY); // 퇴사 직전 3개월 총일수
  const wage3 = monthlyPay * 3 + ((annualBonus || 0) * 3) / 12 + ((annualLeavePay || 0) * 3) / 12;
  const dailyAvg = wage3 / periodDays;
  const raw = (dailyAvg * 30 * days) / 365;
  // 근속연수: 만 년수 + 1년 미만 잔여가 있으면 1년으로 올림(퇴직소득세 산식용)
  let whole = endExcl.getUTCFullYear() - s.getUTCFullYear();
  if (addMonthsUTC(s, whole * 12) > endExcl) whole -= 1;
  const rest = endExcl > addMonthsUTC(s, whole * 12);
  const serviceYears = Math.max(1, whole + (rest ? 1 : 0));
  return {
    days, periodDays, wage3, dailyAvg,
    eligible: days >= 365,
    pay: Math.floor(raw),
    serviceYears
  };
}

/** 퇴직소득세 참고 추정(소득세법 제48조·제55조, 2023.1.1.~ 근속연수공제). 현금 수령 가정, 지방소득세 10% 별도. */
export function retirementTaxEstimate(pay, years) {
  const n = Math.max(1, Math.ceil(years));
  let svcDed;
  if (n <= 5) svcDed = 1e6 * n;
  else if (n <= 10) svcDed = 5e6 + 2e6 * (n - 5);
  else if (n <= 20) svcDed = 15e6 + 2.5e6 * (n - 10);
  else svcDed = 40e6 + 3e6 * (n - 20);
  const converted = Math.max(0, ((pay - svcDed) * 12) / n);
  let cd;
  if (converted <= 8e6) cd = converted;
  else if (converted <= 70e6) cd = 8e6 + (converted - 8e6) * 0.6;
  else if (converted <= 1e8) cd = 45.2e6 + (converted - 70e6) * 0.55;
  else if (converted <= 3e8) cd = 61.7e6 + (converted - 1e8) * 0.45;
  else cd = 151.7e6 + (converted - 3e8) * 0.35;
  const base = Math.max(0, converted - cd);
  const tax = Math.floor((taxFromBase(base) * n) / 12);
  const local = floor10(tax * 0.1);
  return { years: n, serviceDeduction: svcDed, converted, convertedDeduction: cd, taxBase: base, tax, localTax: local, net: pay - tax - local };
}

export const won = (n) => Math.round(n).toLocaleString('ko-KR') + '원';
