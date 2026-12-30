// 계산 함수(브라우저·Node 공용). 수치의 근거는 README.md 의 표를 보세요.
export const AS_OF = '2026-12-30';

export const CONVERSION = {
  house: { fixedPct: 10, addPct: 2 },        // 주택임대차보호법 제7조의2, 시행령 제9조
  shop: { fixedPct: 12, multiplier: 4.5 },   // 상가건물 임대차보호법 제12조, 시행령 제5조
};

// [미만 금액, 상한요율(‰), 한도액] — 공인중개사법 시행규칙 별표 1
export const HOUSE_FEE = {
  sale: [[5e7, 6, 250000], [2e8, 5, 800000], [9e8, 4, null], [12e8, 5, null], [15e8, 6, null], [Infinity, 7, null]],
  lease: [[5e7, 5, 200000], [1e8, 4, 300000], [6e8, 3, null], [12e8, 4, null], [15e8, 5, null], [Infinity, 6, null]],
};
export const OFFICETEL_FEE = { sale: 5, lease: 4 }; // 별표 2
export const OTHER_FEE = 9;                          // 시행규칙 제20조제4항제2호
export const CIVIL_RATE = 5;                         // 민법 제379조
export const SUIT_RATE = 12;                         // 소송촉진법 제3조 법정이율 규정

const DAY = 86400000;
// 원 단위 절사(부동소수점 오차 보정)
const floorWon = (n) => Math.floor(n + 1e-6);
const isAmount = (n) => Number.isFinite(n) && n >= 0;

export function conversionCap(kind, baseRatePct) {
  const c = CONVERSION[kind];
  if (!c || !isAmount(baseRatePct)) return null;
  const linked = c.multiplier ? baseRatePct * c.multiplier : baseRatePct + c.addPct;
  return Math.round(Math.min(c.fixedPct, linked) * 1000) / 1000;
}

export function depositToRent(currentDeposit, newDeposit, ratePct) {
  if (![currentDeposit, newDeposit, ratePct].every(isAmount) || newDeposit > currentDeposit) return null;
  return floorWon(((currentDeposit - newDeposit) * ratePct) / 1200);
}

export function rentToDeposit(currentDeposit, monthly, ratePct) {
  if (![currentDeposit, monthly, ratePct].every(isAmount) || ratePct === 0) return null;
  return currentDeposit + floorWon((monthly * 1200) / ratePct);
}

export function leaseBasis(deposit, monthly = 0) {
  if (!isAmount(deposit) || !isAmount(monthly)) return null;
  const x100 = deposit + monthly * 100;
  return monthly > 0 && x100 < 5e7 ? deposit + monthly * 70 : x100;
}

export function brokerFee({ property, type, price, deposit, monthly = 0 }) {
  if (type !== 'sale' && type !== 'lease') return null;
  const basis = type === 'sale' ? price : leaseBasis(deposit, monthly);
  if (!isAmount(basis) || basis === 0) return null;
  let permille;
  let limit = null;
  if (property === 'house') [, permille, limit] = HOUSE_FEE[type].find(([below]) => basis < below);
  else if (property === 'officetel') permille = OFFICETEL_FEE[type];
  else if (property === 'other') permille = OTHER_FEE;
  else return null;
  const raw = floorWon((basis * permille) / 1000);
  return { basis, permille, limit, fee: limit === null ? raw : Math.min(raw, limit) };
}

// 'YYYY-MM-DD' → UTC 밀리초. 없는 날짜는 null.
export function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return new Date(t).toISOString().slice(0, 10) === s ? t : null;
}
const iso = (t) => new Date(t).toISOString().slice(0, 10);

// 월 단위(달력 월) 일할 계산. from·to 는 모두 거주일에 포함.
export function prorate({ from, to, rent, fee = 0, basis = 'actual' }) {
  const a = parseDate(from);
  const b = parseDate(to);
  if (a === null || b === null || a > b || !isAmount(rent) || !isAmount(fee)) return null;
  if (b - a > 366 * 5 * DAY) return null;
  const rows = [];
  for (let cur = a; cur <= b;) {
    const d = new Date(cur);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const monthEnd = Date.UTC(y, m + 1, 0);
    const monthDays = new Date(monthEnd).getUTCDate();
    const end = Math.min(monthEnd, b);
    const days = (end - cur) / DAY + 1;
    const divisor = basis === '30' ? 30 : monthDays;
    const ratio = days === monthDays ? 1 : Math.min(1, days / divisor);
    rows.push({ month: iso(cur).slice(0, 7), days, divisor, rent: Math.round(rent * ratio), fee: Math.round(fee * ratio) });
    cur = end + DAY;
  }
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  return { rows, days: sum('days'), rent: sum('rent'), fee: sum('fee'), total: sum('rent') + sum('fee') };
}

// 해지 통지 도달 후 3개월(민법 제157·160조: 초일 불산입, 역에 의한 계산)
export function noticeEnd(received, months = 3) {
  const r = parseDate(received);
  if (r === null) return null;
  const start = new Date(r + DAY);
  const y = start.getUTCFullYear();
  const m = start.getUTCMonth() + months;
  const day = start.getUTCDate();
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const end = day > lastDay ? Date.UTC(y, m, lastDay) : Date.UTC(y, m, day) - DAY;
  return { periodEnd: iso(end), effective: iso(end + DAY) };
}

// 지연이자. 종료일과 주택 인도(이행 제공)일 중 늦은 날의 다음 날부터 기산, 1년 = 365일 가정.
export function delayInterest({ deposit, endDate, handoverDate, asOf, suitServedDate = '' }) {
  const end = parseDate(endDate);
  const hand = parseDate(handoverDate);
  const until = parseDate(asOf);
  const served = suitServedDate ? parseDate(suitServedDate) : null;
  if (!isAmount(deposit) || end === null || hand === null || until === null) return null;
  if (suitServedDate && served === null) return null;
  const start = Math.max(end, hand) + DAY;
  const total = Math.max(0, (until - start) / DAY + 1);
  const days12 = served === null ? 0 : Math.max(0, (until - Math.max(served + DAY, start)) / DAY + 1);
  const days5 = total - days12;
  const interest = floorWon((deposit * (days5 * CIVIL_RATE + days12 * SUIT_RATE)) / 36500);
  return { start: iso(start), days5, days12, interest };
}
