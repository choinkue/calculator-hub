/* 기초연금 예상 수령액 간이 계산 (브라우저·Node 공용)
 *
 * 2026-12-22 확인 상태 — 확정 전 값이 섞여 있으므로 화면에 반드시 함께 안내한다.
 *  - 38만원·35만9천원·34만9,700원 차등, 부부감액 10%(소득 하위 45% 이하): 2026-12-07 국회 보건복지위원회 통과안.
 *    본회의 의결·공포 전이며 시행 월도 미정.
 *  - 선정기준액: 2027년 고시 전 → 2026년 값(단독 247만원, 부부 395만2천원) 사용.
 *  - 현행: 기준연금액 월 34만9,700원, 부부감액 20%.
 * 국민연금 연계감액·직역연금 제외 등은 반영하지 않는다.
 */
export const PENSION_2027 = {
  asOf: '2026-12-22',
  base: 349700,
  threshold: { single: 2470000, couple: 3952000 },
  tiers: {
    low30: { amount: 380000, coupleCut: 0.1 },
    mid45: { amount: 359000, coupleCut: 0.1 },
    rest: { amount: 349700, coupleCut: 0.2 }
  },
  current: { amount: 349700, coupleCut: 0.2 }
};

export function validatePension({ household, income, tier }) {
  if (household !== 'single' && household !== 'couple') return '단독가구인지 부부가구인지 골라 주세요.';
  if (!(Number.isFinite(income) && income >= 0)) return '월 소득인정액을 0 이상의 숫자로 입력하세요.';
  if (tier !== 'unknown' && !PENSION_2027.tiers[tier]) return '소득 구간을 골라 주세요.';
  return '';
}

/** 소득역전방지 감액: 선정기준액과의 차액까지만 지급하되 최저액(단독 10%, 부부 20%)은 보장 */
function payOf({ amount, coupleCut }, household, headroom) {
  const full = Math.round(household === 'couple' ? amount * 2 * (1 - coupleCut) : amount);
  const floor = Math.round(PENSION_2027.base * (household === 'couple' ? 0.2 : 0.1));
  const pay = Math.min(full, Math.max(Math.floor(headroom / 10) * 10, floor));
  return { pay, full, reduced: pay < full };
}

/** @param {{household:'single'|'couple', income:number, tier:'unknown'|'low30'|'mid45'|'rest'}} p income 은 원 단위 월 소득인정액 */
export function basicPension(p) {
  const err = validatePension(p);
  if (err) throw new Error(err);
  const threshold = PENSION_2027.threshold[p.household];
  const headroom = threshold - p.income;
  if (headroom < 0) return { eligible: false, threshold, over: -headroom, pay: 0 };
  const top = payOf(PENSION_2027.tiers[p.tier === 'unknown' ? 'low30' : p.tier], p.household, headroom);
  return {
    eligible: true, threshold, ...top,
    low: p.tier === 'unknown' ? payOf(PENSION_2027.tiers.rest, p.household, headroom).pay : top.pay,
    currentPay: payOf(PENSION_2027.current, p.household, headroom).pay
  };
}

export const won = (n) => Math.round(n).toLocaleString('ko-KR') + '원';
