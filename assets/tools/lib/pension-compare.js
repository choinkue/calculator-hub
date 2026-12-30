/* 국민연금 조기·정상·연기 수령액 비교 (브라우저·Node 공용) — 2026년 기준(현행)
 *  - 기본연금액(연) = 1.29 × (A + B) × (1 + 0.05 × 20년 초과 가입연수)  [보건복지부, 2026년 소득대체율 43%]
 *  - 가입 10~20년은 50% + 10년 초과 1년당 5%.
 *  - 조기 1년당 6% 감액, 연기 1년당 7.2%(월 0.6%) 증액, 각 최대 5년.
 *  - 2025년 이전 가입기간의 더 높은 비례상수는 반영하지 않은 간이 추정. 물가상승·세금·부양가족연금 제외.
 */
export const NPS_2026 = { a: 3193511, min: 410000, max: 6590000, constant: 1.29, earlyPerYear: 0.06, deferPerYear: 0.072 };
export const START_AGES = [61, 62, 63, 64, 65];

export function validatePensionCompare({ startAge, years, income, early, defer, known }) {
  if (!START_AGES.includes(startAge)) return '출생연도를 골라 주세요.';
  if (!(Number.isFinite(years) && years >= 10 && years <= 50)) return '가입기간은 10~50년 사이로 입력하세요. 10년 미만이면 노령연금 대신 반환일시금 대상이에요.';
  const hasKnown = known !== undefined && known !== null;
  if (hasKnown && !(Number.isFinite(known) && known > 0)) return '조회한 예상연금액은 0보다 큰 숫자로 입력하세요.';
  if (!hasKnown && !(Number.isFinite(income) && income > 0)) return '월 평균소득을 0보다 큰 숫자로 입력하세요.';
  for (const k of [early, defer]) if (!(Number.isInteger(k) && k >= 1 && k <= 5)) return '앞당기거나 미루는 기간은 1~5년 중에서 고르세요.';
  return '';
}

export function normalPension({ years, income }) {
  const b = Math.min(NPS_2026.max, Math.max(NPS_2026.min, income));
  const factor = years < 20 ? 0.5 + 0.05 * (years - 10) : 1 + 0.05 * (years - 20);
  return { b, monthly: Math.floor((NPS_2026.constant * (NPS_2026.a + b) * factor) / 12 / 10) * 10 };
}

/** offset: 음수=조기, 0=정상, 양수=연기 (년) */
export const payRate = (offset) => 1 + offset * (offset < 0 ? NPS_2026.earlyPerYear : NPS_2026.deferPerYear);

/** 누적 수령액이 정상수령과 같아지는 나이(세). 조기는 이 나이를 넘으면 정상이, 연기는 연기가 유리 */
export function breakEvenAge(startAge, offset) {
  const per = offset < 0 ? NPS_2026.earlyPerYear : NPS_2026.deferPerYear;
  return startAge + payRate(offset) / per;
}

export function ageText(age) {
  const m = Math.round(age * 12);
  return `만 ${Math.floor(m / 12)}세${m % 12 ? ` ${m % 12}개월` : ''}`;
}

export function pensionCompare(p) {
  const err = validatePensionCompare(p);
  if (err) throw new Error(err);
  const est = p.known != null ? { b: null, monthly: Math.round(p.known) } : normalPension(p);
  const row = (offset) => ({
    offset,
    startAge: p.startAge + offset,
    monthly: Math.floor((est.monthly * Math.round(payRate(offset) * 1000)) / 1000),
    breakEven: offset === 0 ? null : breakEvenAge(p.startAge, offset)
  });
  return { base: est.monthly, b: est.b, early: row(-p.early), normal: row(0), defer: row(p.defer), all: [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map(row) };
}
