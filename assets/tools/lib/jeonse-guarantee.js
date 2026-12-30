/* 전세보증금 반환보증 간이 계산 (브라우저·Node 공용) — 2026년 기준(현행)
 * HUG 전세보증금반환보증: 보증한도 = 주택가격 × 90% − 선순위채권, 보증금 수도권 7억·그 외 5억 이하,
 *   임차인 보증료율 연 0.097~0.211%(보증금·주택유형·부채비율별).
 * SGI 전세금보장신용보험: 요율 아파트 0.232%·기타 0.263%, 가입금액은 보증금의 아파트·오피스텔 100%·단독·다가구 80%·연립·다세대 70% 이내,
 *   선순위 설정액 ≤ 추정시가의 60%(아파트)·50%(그 외), 선순위+보증금 ≤ 추정시가, 보험기간 = 계약기간 + 30일.
 * 할인·할증·신청기한·권리관계 심사는 반영하지 않는다.
 */
export const GUARANTEE_2026 = {
  hug: { ltv: 0.9, cap: { capital: 700000000, other: 500000000 }, rate: [0.097, 0.211] },
  sgi: {
    rate: { apt: 0.232, other: 0.263 },
    cover: { apt: 1, officetel: 1, detached: 0.8, row: 0.7 },
    seniorMax: { apt: 0.6, other: 0.5 }
  }
};

export function validateGuarantee({ provider, region, housing, deposit, price, senior, months, rate }) {
  if (provider !== 'hug' && provider !== 'sgi') return '보증기관을 골라 주세요.';
  if (!Object.hasOwn(GUARANTEE_2026.hug.cap, region)) return '지역을 골라 주세요.';
  if (!Object.hasOwn(GUARANTEE_2026.sgi.cover, housing)) return '주택 유형을 골라 주세요.';
  if (!(Number.isFinite(deposit) && deposit > 0)) return '전세보증금을 0보다 큰 숫자로 입력하세요.';
  if (!(Number.isFinite(price) && price > 0)) return '주택가격을 0보다 큰 숫자로 입력하세요.';
  if (!(Number.isFinite(senior) && senior >= 0)) return '선순위채권은 0 이상의 숫자로 입력하세요.';
  if (!(Number.isInteger(months) && months >= 1 && months <= 60)) return '계약기간은 1~60개월 사이로 입력하세요.';
  if (rate != null && !(Number.isFinite(rate) && rate > 0 && rate <= 2)) return '보증료율은 0보다 크고 2% 이하로 입력하세요.';
  return '';
}

/** 금액은 원 단위, rate 는 % (비우면 공시 요율) */
export function jeonseGuarantee(p) {
  const err = validateGuarantee(p);
  if (err) throw new Error(err);
  const reasons = [];
  let limit, covered, rates, years;
  if (p.provider === 'hug') {
    const h = GUARANTEE_2026.hug;
    limit = Math.max(0, Math.floor(p.price * h.ltv + 1e-6) - p.senior);
    if (p.deposit > h.cap[p.region]) reasons.push(`보증금이 ${p.region === 'capital' ? '수도권 7억원' : '그 외 지역 5억원'} 기준을 넘어요.`);
    if (p.deposit > limit) reasons.push('보증금이 보증한도(주택가격 × 90% − 선순위채권)를 넘어요.');
    covered = p.deposit;
    rates = h.rate;
    years = p.months / 12;
  } else {
    const s = GUARANTEE_2026.sgi;
    const kind = p.housing === 'apt' ? 'apt' : 'other';
    limit = Math.max(0, p.price - p.senior);
    if (p.senior > p.price * s.seniorMax[kind] + 1e-6) reasons.push(`선순위채권이 주택가격의 ${s.seniorMax[kind] * 100}%를 넘어요.`);
    if (p.deposit > limit) reasons.push('선순위채권과 보증금의 합이 주택가격을 넘어요.');
    covered = Math.floor(p.deposit * s.cover[p.housing] + 1e-6);
    rates = [s.rate[kind], s.rate[kind]];
    years = p.months / 12 + 30 / 365;
  }
  if (p.rate != null) rates = [p.rate, p.rate];
  const eligible = reasons.length === 0;
  const fee = (r) => (eligible ? Math.floor((covered * r * years) / 100 + 1e-6) : 0);
  return { eligible, reasons, limit, covered: eligible ? covered : 0, debtRatio: (p.senior + p.deposit) / p.price, rates, feeMin: fee(rates[0]), feeMax: fee(rates[1]) };
}
