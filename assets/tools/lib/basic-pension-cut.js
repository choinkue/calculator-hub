/* 기초연금 탈락선(수급 자격) 간이 판정 (브라우저·Node 공용) — 2026년 기준(현행)
 *  - 선정기준액(2026): 단독 월 247만원, 부부 월 395만2천원. 소득인정액이 이 금액 이하이면 대상.
 *  - 공무원·사립학교교직원·군인·별정우체국 직역연금 수급자와 배우자는 원칙적으로 제외(예외 있음).
 */
export const CUTLINE_2026 = { single: 2470000, couple: 3952000 };

export function validateCutline({ household, income }) {
  if (!Object.hasOwn(CUTLINE_2026, household)) return '단독가구인지 부부가구인지 골라 주세요.';
  if (!(Number.isFinite(income) && income >= 0)) return '월 소득인정액을 0 이상의 숫자로 입력하세요.';
  return '';
}

/** income 은 원 단위 월 소득인정액. margin: 양수=여유, 음수=초과 */
export function cutline(p) {
  const err = validateCutline(p);
  if (err) throw new Error(err);
  const threshold = CUTLINE_2026[p.household];
  const margin = threshold - p.income;
  const status = p.occupational ? 'occupational' : margin >= 0 ? 'pass' : 'fail';
  return { threshold, margin, status, ratio: p.income / threshold };
}
