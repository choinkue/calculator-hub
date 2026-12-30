/* IRP 중도인출 세금 — 2026년 현행 기준.
 * 인출 순서: ① 세액공제 받지 않은 납입액(비과세) → ② 이연퇴직소득(퇴직금) → ③ 세액공제 받은 납입액·운용수익.
 * 세법상 부득이한 사유(3개월 이상 요양·파산/개인회생·천재지변 등): ②는 이연퇴직소득세의 70%, ③은 연금소득세(나이별 5.5/4.4/3.3%).
 * 그 밖(무주택 주택구입·전세보증금 포함): ②는 이연퇴직소득세 100%, ③은 기타소득세 16.5%. 모두 지방소득세 포함. */
export const RULES_2026 = { otherRate: 0.165, retirementLow: 0.7 };
export const REASONS = {
  house: { label: '무주택자 주택 구입', low: false },
  deposit: { label: '무주택자 전세보증금·임차보증금', low: false },
  medical: { label: '6개월 이상 요양(질병·부상)', low: true },
  bankrupt: { label: '파산선고·개인회생', low: true },
  disaster: { label: '천재지변·재난', low: true },
  other: { label: '그 밖의 사유(IRP 전부 해지)', low: false }
};
export const pensionRate = (age) => (age >= 80 ? 0.033 : age >= 70 ? 0.044 : 0.055);
const floor10 = (n) => Math.floor(n / 10) * 10;
const nonNeg = (v) => Number.isFinite(v) && v >= 0;

export function validate(p) {
  if (!(Number.isFinite(p.amount) && p.amount > 0)) return '인출할 금액을 0보다 크게 입력하세요.';
  if (!Object.hasOwn(REASONS, p.reason)) return '인출 사유를 골라 주세요.';
  if (!(Number.isInteger(p.age) && p.age >= 15 && p.age <= 100)) return '만 나이를 15~100세로 입력하세요.';
  if (![p.untaxed, p.retire, p.retireTax].every(nonNeg)) return '계좌 내역 금액은 0 이상으로 입력하세요.';
  if (p.retireTax > p.retire) return '이연퇴직소득세는 퇴직금보다 클 수 없어요.';
  return '';
}

export function irpWithdraw(p) {
  const err = validate(p);
  if (err) throw new Error(err);
  const low = REASONS[p.reason].low;
  const fromUntaxed = Math.min(p.amount, p.untaxed);
  const fromRetire = Math.min(p.amount - fromUntaxed, p.retire);
  const fromOther = p.amount - fromUntaxed - fromRetire;
  const retireTax = p.retire > 0 ? floor10((p.retireTax * fromRetire) / p.retire * (low ? RULES_2026.retirementLow : 1)) : 0;
  const rate = low ? pensionRate(p.age) : RULES_2026.otherRate;
  const otherTax = floor10(fromOther * rate);
  const tax = retireTax + otherTax;
  return { low, rate, fromUntaxed, fromRetire, fromOther, retireTax, otherTax, tax, net: p.amount - tax };
}
