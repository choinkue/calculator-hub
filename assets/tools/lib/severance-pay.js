/* 퇴직금 계산(근로자퇴직급여 보장법) — 최근 3개월 급여 + 상여·연차수당, 통상임금 비교.
 * 일수·퇴직소득세 산식은 salary.js 의 것을 그대로 씁니다. */
import { severance, validateSeverance, retirementTaxEstimate } from './salary.js';

const nonNeg = (v) => Number.isFinite(v) && v >= 0;

export function validate(p) {
  if (![p.m1, p.m2, p.m3].every(nonNeg) || p.m1 + p.m2 + p.m3 <= 0) return '최근 3개월 급여를 입력하세요(0 이상, 합계는 0보다 커야 해요).';
  if (![p.bonus, p.leave, p.ordinary].every(nonNeg)) return '상여금·연차수당·통상임금은 0 이상으로 입력하세요.';
  return validateSeverance({ monthlyPay: (p.m1 + p.m2 + p.m3) / 3, startDate: p.start, endDate: p.end });
}

/** 금액은 원 단위. ordinary = 1일 통상임금(모르면 0). weekly15 = 4주 평균 주 15시간 이상. */
export function severancePay(p) {
  const err = validate(p);
  if (err) throw new Error(err);
  const base = severance({ monthlyPay: (p.m1 + p.m2 + p.m3) / 3, annualBonus: p.bonus, annualLeavePay: p.leave, startDate: p.start, endDate: p.end });
  const usedOrdinary = p.ordinary > base.dailyAvg;
  const daily = usedOrdinary ? p.ordinary : base.dailyAvg;
  const amount = Math.floor((daily * 30 * base.days) / 365);
  const eligible = base.eligible && p.weekly15 !== false;
  const pay = eligible ? amount : 0;
  const tax = retirementTaxEstimate(pay, base.serviceYears);
  return { ...base, daily, usedOrdinary, eligible, reference: amount, pay, tax };
}
