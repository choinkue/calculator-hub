/* 실업급여(구직급여) 모의계산 — 2026년 이직자 기준.
 * 1일 급여 = 평균임금 × 60% (상한 68,100원, 하한 = 2026년 최저임금 10,320원 × 80% × 1일 소정근로시간).
 * 소정급여일수는 고용보험법 별표1(이직일 현재 나이·피보험기간). */
export const RULES_2026 = { rate: 0.6, cap: 68100, minWage: 10320, floorRate: 0.8 };
export const PERIODS = ['under180', 'y0', 'y1', 'y3', 'y5', 'y10'];
const DAYS = {
  under50: { y0: 120, y1: 150, y3: 180, y5: 210, y10: 240 },
  over50: { y0: 120, y1: 180, y3: 210, y5: 240, y10: 270 }
};

export function validate(p) {
  if (!(Number.isFinite(p.monthly) && p.monthly > 0)) return '퇴직 전 3개월 평균 월급을 0보다 큰 금액으로 입력하세요.';
  if (!(Number.isInteger(p.hours) && p.hours >= 1 && p.hours <= 8)) return '1일 소정근로시간은 1~8시간으로 입력하세요(8시간 넘으면 8).';
  if (!(Number.isInteger(p.age) && p.age >= 15 && p.age <= 100)) return '퇴직일 기준 만 나이를 15~100세로 입력하세요.';
  if (!PERIODS.includes(p.period)) return '고용보험 가입기간을 골라 주세요.';
  return '';
}

export function unemploymentBenefit(p) {
  const err = validate(p);
  if (err) throw new Error(err);
  const R = RULES_2026;
  const avgDaily = (p.monthly * 12) / 365;
  const base = Math.floor(avgDaily * R.rate);
  const floor = Math.floor(R.minWage * R.floorRate * p.hours);
  const daily = Math.min(R.cap, Math.max(floor, base));
  const applied = daily === floor && base <= floor ? 'floor' : base >= R.cap ? 'cap' : 'rate';
  const eligible = p.period !== 'under180';
  const group = p.age >= 50 || p.disabled ? 'over50' : 'under50';
  const days = eligible ? DAYS[group][p.period] : 0;
  return { avgDaily, base, floor, cap: R.cap, daily, applied, eligible, group, days, total: daily * days, monthly30: daily * 30 };
}
