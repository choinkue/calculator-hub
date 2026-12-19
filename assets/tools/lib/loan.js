/* 대출 이자·월 상환액 계산 로직 (브라우저·Node 공용, 의존성 없음)
 * 이자는 매월 "잔액 × 연금리 ÷ 12" 를 원 단위 절사(은행 관행), 원리금균등 월 상환액은 원 단위 반올림,
 * 마지막 회차는 잔액을 정확히 0원으로 맞춥니다(누적 오차 보정).
 */
export const METHODS = {
  equal: '원리금균등',
  principal: '원금균등',
  bullet: '만기일시'
};

export function validate({ principal, annualRate, months }) {
  if (!(Number.isFinite(principal) && principal > 0)) return '대출 원금은 0보다 커야 해요.';
  if (!(Number.isFinite(annualRate) && annualRate >= 0 && annualRate <= 100)) return '연 금리는 0~100% 사이로 입력하세요.';
  if (!(Number.isInteger(months) && months >= 1 && months <= 600)) return '대출 기간은 1개월~600개월(50년) 사이의 정수로 입력하세요.';
  return '';
}

export function buildSchedule({ principal, annualRate, months, method }) {
  const err = validate({ principal, annualRate, months });
  if (err) throw new Error(err);
  const r = annualRate / 100 / 12;
  const rows = [];
  let bal = principal;
  let pay = 0;
  if (method === 'equal') {
    pay = r === 0 ? Math.round(principal / months) : Math.round((principal * r) / (1 - Math.pow(1 + r, -months)));
  }
  const unit = Math.floor(principal / months);
  for (let n = 1; n <= months; n++) {
    const interest = Math.floor(bal * r);
    let prin;
    if (method === 'equal') prin = pay - interest;
    else if (method === 'principal') prin = unit;
    else prin = 0;
    if (n === months) prin = bal; // 마지막 회차: 잔여 원금 전액
    bal -= prin;
    rows.push({ n, payment: prin + interest, principal: prin, interest, balance: bal });
  }
  const totalInterest = rows.reduce((s, x) => s + x.interest, 0);
  return {
    method,
    label: METHODS[method],
    rows,
    totalInterest,
    totalPayment: principal + totalInterest,
    first: rows[0].payment,
    last: rows[rows.length - 1].payment
  };
}

export function compareAll(input) {
  return ['equal', 'principal', 'bullet'].map((method) => buildSchedule({ ...input, method }));
}

export const won = (n) => Math.round(n).toLocaleString('ko-KR') + '원';
