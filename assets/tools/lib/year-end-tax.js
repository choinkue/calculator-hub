/* 연말정산 환급·추가납부 간이 계산 (브라우저·Node 공용) — 2026년 귀속(2027년 초 정산) 현행 기준.
 * 반영: 근로소득공제·기본공제·국민연금/건강·장기요양·고용보험료 공제·신용카드 등 소득공제(자녀 한도 상향)·
 *       근로소득세액공제·자녀세액공제(9세 이상)·연금계좌 세액공제·월세 세액공제·표준세액공제(13만원)와의 유리한 쪽 선택.
 * 미반영: 의료비·교육비·기부금·보장성보험료·주택자금·추가공제(경로우대 등)·전통시장/대중교통/문화비 추가 한도. */
import { earnedIncomeDeduction, taxFromBase, earnedIncomeTaxCredit, childCredit, monthlyIncomeTax } from './salary.js';

export const RULES_2026 = {
  nps: [{ months: 6, floor: 400000, cap: 6370000 }, { months: 6, floor: 410000, cap: 6590000 }],
  npsRate: 0.0475, healthRate: 0.03595, ltcOfHealth: 0.1314, eiRate: 0.009,
  card: { threshold: 0.25, credit: 0.15, debit: 0.3, limitLow: 3e6, limitHigh: 2.5e6, childLow: 5e5, childHigh: 2.5e5, incomeLine: 7e7 },
  pension: { saving: 6e6, total: 9e6, incomeLine: 5.5e7, rateLow: 0.15, rateHigh: 0.12 },
  rent: { cap: 1e7, lineLow: 5.5e7, lineHigh: 8e7, rateLow: 0.17, rateHigh: 0.15 },
  standardCredit: 130000, personal: 1.5e6
};
const floor10 = (n) => Math.floor(n / 10) * 10;
const nonNeg = (v) => Number.isFinite(v) && v >= 0;

export function validate(p) {
  if (!(Number.isFinite(p.salary) && p.salary > 0)) return '총급여를 0보다 큰 금액으로 입력하세요.';
  if (!(Number.isInteger(p.family) && p.family >= 1 && p.family <= 20)) return '기본공제 대상 가족 수(본인 포함)는 1~20명으로 입력하세요.';
  if (!(Number.isInteger(p.kids) && p.kids >= 0 && p.kids <= p.family - 1)) return '20세 이하 자녀 수는 가족 수(본인 제외) 이하로 입력하세요.';
  if (!(Number.isInteger(p.kids9) && p.kids9 >= 0 && p.kids9 <= p.kids)) return '9세 이상 자녀 수는 20세 이하 자녀 수 이하로 입력하세요.';
  if (![p.credit, p.debit, p.saving, p.irp, p.rent].every(nonNeg)) return '지출·납입 금액은 0 이상으로 입력하세요.';
  if (p.prepaid !== null && !nonNeg(p.prepaid)) return '이미 낸 소득세는 0 이상으로 입력하거나 비워 두세요.';
  return '';
}

export function insuranceYear(salary) {
  const m = Math.floor(salary / 12 / 1000) * 1000;
  const nps = RULES_2026.nps.reduce((s, h) => s + floor10(Math.min(h.cap, Math.max(h.floor, m)) * RULES_2026.npsRate) * h.months, 0);
  const health = floor10((salary / 12) * RULES_2026.healthRate) * 12;
  const ltc = floor10((health / 12) * RULES_2026.ltcOfHealth) * 12;
  const ei = floor10((salary / 12) * RULES_2026.eiRate) * 12;
  return { nps, health, ltc, ei, other: health + ltc + ei };
}

export function cardDeduction({ salary, credit, debit, kids }) {
  const c = RULES_2026.card;
  const threshold = salary * c.threshold;
  const raw = credit >= threshold
    ? (credit - threshold) * c.credit + debit * c.debit
    : Math.max(0, credit + debit - threshold) * c.debit;
  const low = salary <= c.incomeLine;
  const limit = (low ? c.limitLow : c.limitHigh) + Math.min(kids, 2) * (low ? c.childLow : c.childHigh);
  return { amount: Math.floor(Math.min(raw, limit)), limit, threshold };
}

/** p: 금액은 원 단위(연간). prepaid 가 null 이면 간이세액표 방식으로 추정. */
export function yearEndTax(p) {
  const err = validate(p);
  if (err) throw new Error(err);
  const R = RULES_2026;
  const g = p.salary;
  const ins = insuranceYear(g);
  const card = cardDeduction(p);
  const eid = earnedIncomeDeduction(g);
  const personal = R.personal * p.family;
  const pensionBase = Math.min(Math.min(p.saving, R.pension.saving) + p.irp, R.pension.total);
  const pensionCredit = Math.floor(pensionBase * (g <= R.pension.incomeLine ? R.pension.rateLow : R.pension.rateHigh));
  const rentRate = !p.rentOk ? 0 : g <= R.rent.lineLow ? R.rent.rateLow : g <= R.rent.lineHigh ? R.rent.rateHigh : 0;
  const rentCredit = Math.floor(Math.min(p.rent, R.rent.cap) * rentRate);

  const run = (standard) => {
    const taxBase = Math.max(0, g - eid - personal - ins.nps - card.amount - (standard ? 0 : ins.other));
    const calc = Math.floor(taxFromBase(taxBase));
    const credits = {
      earned: Math.floor(earnedIncomeTaxCredit(calc, g)),
      child: childCredit(p.kids9),
      pension: pensionCredit,
      rent: standard ? 0 : rentCredit,
      standard: standard ? R.standardCredit : 0
    };
    const total = Object.values(credits).reduce((a, b) => a + b, 0);
    return { standard, taxBase, calc, credits, tax: floor10(Math.max(0, calc - total)) };
  };
  const a = run(false), b = run(true);
  const best = b.tax < a.tax ? b : a;

  const prepaidEstimated = p.prepaid === null;
  const prepaid = prepaidEstimated
    ? monthlyIncomeTax({ monthlyTaxable: g / 12, family: p.family, children: p.kids9, pension: ins.nps / 12 }).tax * 12
    : p.prepaid;
  const diff = prepaid - best.tax;
  const refundLocal = Math.sign(diff) * floor10(Math.abs(diff) * 0.1);
  return {
    ...best, insurance: ins, card, earnedDeduction: eid, personal,
    prepaid, prepaidEstimated, localTax: floor10(best.tax * 0.1),
    refundNational: diff, refundLocal, refund: diff + refundLocal
  };
}
