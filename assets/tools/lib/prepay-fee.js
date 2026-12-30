/* 주택담보대출 중도상환수수료 간이 계산 (브라우저·Node 공용) — 2026년 기준(현행)
 *  - 「금융소비자 보호에 관한 법률」 제20조: 중도상환수수료는 원칙적 금지, 대출일부터 3년 이내 상환만 예외.
 *  - 수수료 = 상환금액 × 수수료율 × (남은 적용기간 ÷ 전체 적용기간). 개월 단위 근사(금융회사는 보통 일 단위).
 */
export const PREPAY = { maxYears: 3, sampleRate: 0.65 };

export function validatePrepay({ balance, amount, elapsed, years, rate }) {
  if (!(Number.isFinite(balance) && balance > 0)) return '대출 잔액을 0보다 큰 숫자로 입력하세요.';
  if (!(Number.isFinite(amount) && amount > 0)) return '갚을 금액을 0보다 큰 숫자로 입력하세요.';
  if (amount > balance) return '갚을 금액은 대출 잔액을 넘을 수 없어요.';
  if (!(Number.isInteger(elapsed) && elapsed >= 0)) return '대출 받은 뒤 지난 개월 수를 0 이상의 정수로 입력하세요.';
  if (!(Number.isInteger(years) && years >= 1 && years <= PREPAY.maxYears)) return '수수료 적용기간은 1~3년 중에서 고르세요.';
  if (!(Number.isFinite(rate) && rate >= 0 && rate <= 5)) return '수수료율은 0~5% 사이로 입력하세요.';
  return '';
}

/** 금액은 원 단위, rate 는 % */
export function prepayFee(p) {
  const err = validatePrepay(p);
  if (err) throw new Error(err);
  const total = p.years * 12;
  const remaining = Math.max(0, total - p.elapsed);
  const feeAt = (left) => Math.floor((p.amount * p.rate * Math.max(0, left)) / 100 / total + 1e-6);
  return { total, remaining, exempt: remaining === 0, fee: feeAt(remaining), after6: feeAt(remaining - 6), after12: feeAt(remaining - 12) };
}
