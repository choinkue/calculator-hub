/* 건강보험 임의계속가입 보험료 — 2026년 기준.
 * 임의계속가입자는 퇴직 전 12개월 평균 보수월액 보험료의 50%(직장 다닐 때 본인부담 수준)를 최대 36개월 냅니다.
 * 장기요양보험료 = 건강보험료 × 13.14%. 보수 외 소득에 붙는 소득월액보험료는 넣지 않았습니다. */
export const RULES_2026 = { healthEmployee: 0.03595, ltcOfHealth: 0.1314, maxMonths: 36 };
const floor10 = (n) => Math.floor(n / 10) * 10;
const nonNeg = (v) => Number.isFinite(v) && v >= 0;

export function validate(p) {
  if (![p.premium, p.wage, p.regional].every(nonNeg)) return '금액은 0 이상으로 입력하세요.';
  if (p.premium <= 0 && p.wage <= 0) return '퇴직 전 건강보험료(또는 월 보수)를 입력하세요.';
  if (!(Number.isInteger(p.months) && p.months >= 1 && p.months <= RULES_2026.maxMonths)) return '이용 개월 수는 1~36개월로 입력하세요.';
  return '';
}

/** premium: 퇴직 전 월 건강보험료 본인부담(장기요양 제외, 원). 0이면 wage(월 보수, 원)로 추정. regional: 예상 지역보험료 총액(원, 선택). */
export function continuedPremium(p) {
  const err = validate(p);
  if (err) throw new Error(err);
  const estimated = p.premium <= 0;
  const health = floor10(estimated ? p.wage * RULES_2026.healthEmployee : p.premium);
  const ltc = floor10(health * RULES_2026.ltcOfHealth);
  const monthly = health + ltc;
  const saving = p.regional > 0 ? p.regional - monthly : null;
  return { estimated, health, ltc, monthly, months: p.months, total: monthly * p.months, saving, savingTotal: saving === null ? null : saving * p.months };
}
