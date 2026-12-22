/* 1주택자 전세대출 보증비율 간이 계산 (브라우저·Node 공용)
 *
 * 2026-12-22 확인: 금융위원회 2026-08-13 대책 — 2027-01-01부터 1주택자 전세대출 보증비율
 *  수도권·규제지역 80% → 70%, 그 밖의 지역 90% → 80%.
 * 보증비율은 "대출금 중 보증기관이 책임지는 몫"이며 전세보증금 대비 대출한도가 아니다.
 * 대출 가능액은 참고 가정(보증금의 80%, 최대 2억원)이며 보증기관·은행·소득에 따라 다르다.
 */
export const JEONSE_2027 = {
  asOf: '2026-12-22',
  effective: '2027-01-01',
  ratio: { capital: 0.7, other: 0.8 },
  prevRatio: { capital: 0.8, other: 0.9 },
  loanToDeposit: 0.8,
  loanCap: 200000000
};

export function validateJeonse({ deposit, region }) {
  if (!(Number.isFinite(deposit) && deposit > 0)) return '전세보증금을 0보다 큰 금액으로 입력하세요.';
  if (!JEONSE_2027.ratio[region]) return '집이 있는 지역을 골라 주세요.';
  return '';
}

/** @param {{deposit:number, region:'capital'|'other'}} p deposit 은 원 단위 */
export function jeonseLoan(p) {
  const err = validateJeonse(p);
  if (err) throw new Error(err);
  const byDeposit = Math.floor(p.deposit * JEONSE_2027.loanToDeposit);
  const loan = Math.min(byDeposit, JEONSE_2027.loanCap);
  const ratio = JEONSE_2027.ratio[p.region];
  const prevRatio = JEONSE_2027.prevRatio[p.region];
  const guaranteed = Math.round(loan * ratio);
  return {
    loan, capped: byDeposit > JEONSE_2027.loanCap, ratio, prevRatio,
    guaranteed, unguaranteed: loan - guaranteed,
    prevGuaranteed: Math.round(loan * prevRatio),
    ownMoney: p.deposit - loan
  };
}

/** 1억4,000만원 처럼 읽기 쉬운 표기 */
export function manwon(n) {
  const man = Math.round(n / 10000), eok = Math.floor(man / 10000), rest = man % 10000;
  if (!man) return '0원';
  return (eok ? `${eok}억` : '') + (eok && rest ? ' ' : '') + (rest ? `${rest.toLocaleString('ko-KR')}만` : '') + '원';
}
