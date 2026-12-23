/* 가족 간 증여세 간편 계산 (브라우저·Node 공용)
 *
 * 2026-12-23 확인: 상속세 및 증여세법
 *  - 제53조 증여재산 공제(10년 합산), 제53조의2 혼인·출산 공제(2024-01-01 이후 증여분, 직계존속→자녀)
 *  - 제55조 과세최저한(과세표준 50만원 미만 부과 안 함), 제56조·제26조 세율
 *  - 제68조 신고기한(증여일이 속하는 달의 말일부터 3개월), 제69조 신고세액공제 3%
 * 2026-12-22 공포 법률 제22150호(2027-01-01 시행)는 위 공제·세율 조항을 바꾸지 않았다.
 * 반영하지 않는 것: 세대생략 할증(제57조), 기납부세액공제(제58조), 재산 평가.
 */
export const GIFT_TAX = {
  asOf: '2026-12-23',
  deduction: {
    'adult-child': 50000000,
    'minor-child': 20000000,
    spouse: 600000000,
    parent: 50000000,
    other: 10000000
  },
  childRelations: ['adult-child', 'minor-child'],
  marriageBirth: 100000000,
  marriageBirthFrom: '2024-01-01',
  minTaxBase: 500000,
  filingCredit: 0.03,
  // [과세표준 상한, 세율(%), 누진공제]
  brackets: [
    [100000000, 10, 0],
    [500000000, 20, 10000000],
    [1000000000, 30, 60000000],
    [3000000000, 40, 160000000],
    [Infinity, 50, 460000000]
  ]
};

export const RELATION_LABEL = {
  'adult-child': '성인 자녀',
  'minor-child': '미성년 자녀',
  spouse: '배우자',
  parent: '부모',
  other: '기타친족'
};

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** YYYY-MM-DD 가 실제 있는 날짜면 [년, 월, 일], 아니면 null */
function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return y >= 1900 && t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? [y, mo, d] : null;
}

/** 신고 마감일: 증여일이 속하는 달의 말일부터 3개월(= 증여월+3개월의 말일). 휴일 순연은 반영하지 않는다. */
export function filingDeadline(giftDate) {
  const p = parseDate(giftDate);
  if (!p) throw new Error('증여일을 올바르게 입력하세요.');
  const t = new Date(Date.UTC(p[0], p[1] + 3, 0));
  return { date: t.toISOString().slice(0, 10), weekday: WEEKDAYS[t.getUTCDay()] };
}

/** 과세표준(원) → 산출세액·세율. 50만원 미만은 0원 */
export function taxOnBase(taxBase) {
  if (taxBase < GIFT_TAX.minTaxBase) return { tax: 0, rate: 0 };
  const [, rate, progressive] = GIFT_TAX.brackets.find(([max]) => taxBase <= max);
  return { tax: Math.round((taxBase * rate) / 100 - progressive), rate };
}

export function validateGift({ relation, amount, prior = 0, giftDate }) {
  if (!Object.hasOwn(GIFT_TAX.deduction, relation)) return '받는 사람과의 관계를 골라 주세요.';
  if (!(Number.isFinite(amount) && amount > 0)) return '이번 증여 금액을 0보다 큰 금액으로 입력하세요.';
  if (!(Number.isFinite(prior) && prior >= 0)) return '지난 10년 증여 합계는 0 이상으로 입력하세요.';
  if (!parseDate(giftDate)) return '증여일을 올바르게 입력하세요.';
  return '';
}

/** @param {{relation:string, amount:number, prior?:number, marriageBirth?:boolean, giftDate:string}} p 금액은 원 단위 */
export function giftTax(p) {
  const err = validateGift(p);
  if (err) throw new Error(err);
  const { relation, amount, prior = 0, marriageBirth = false, giftDate } = p;
  const extraApplied = !!marriageBirth && GIFT_TAX.childRelations.includes(relation) && giftDate >= GIFT_TAX.marriageBirthFrom;
  const limit = GIFT_TAX.deduction[relation] + (extraApplied ? GIFT_TAX.marriageBirth : 0);
  const taxableValue = amount + prior;
  const deduction = Math.min(limit, taxableValue);
  const taxBase = Math.max(0, taxableValue - deduction);
  const { tax, rate } = taxOnBase(taxBase);
  const credit = Math.floor(tax * GIFT_TAX.filingCredit);
  return {
    limit, extraApplied, taxableValue, deduction, taxBase,
    remaining: Math.max(0, limit - deduction),
    tax, rate,
    rateLabel: rate ? `${rate}%` : '해당 없음',
    credit,
    taxAfterCredit: tax - credit,
    // 지난 증여가 이미 공제 한도를 넘었다면 그때 낸 세금을 빼야 하는데, 이 계산은 빼지 않는다.
    priorOverLimit: prior - limit >= GIFT_TAX.minTaxBase,
    deadline: filingDeadline(giftDate)
  };
}
