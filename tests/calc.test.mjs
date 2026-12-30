#!/usr/bin/env node
/** 신규 계산기 5종 코어 단위 테스트(대표·경계 입력). 기대값은 2026년 기준 산식을 손으로 계산한 값입니다. */
import assert from 'node:assert/strict';
import { yearEndTax, validate as vYear, cardDeduction, insuranceYear } from '../assets/tools/lib/year-end-tax.js';
import { severancePay, validate as vSev } from '../assets/tools/lib/severance-pay.js';
import { unemploymentBenefit, validate as vUb } from '../assets/tools/lib/unemployment-benefit.js';
import { continuedPremium, validate as vNhis } from '../assets/tools/lib/nhis-continued.js';
import { irpWithdraw, validate as vIrp, pensionRate } from '../assets/tools/lib/irp-withdraw.js';

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${String(e.message).split('\n').slice(0, 8).join('\n      ')}`); }
}
const Y = { salary: 40e6, family: 1, kids: 0, kids9: 0, credit: 15e6, debit: 0, saving: 0, irp: 0, rent: 0, rentOk: true, prepaid: 2e6 };

console.log('\n[연말정산]');
test('보험료: 총급여 4,000만원의 연간 국민연금·건강·장기요양·고용', () => {
  // 국민연금: 월 3,333,000 × 4.75% → 158,310 × 12. 고용: 월 30,000 × 12
  assert.deepEqual(insuranceYear(40e6), { nps: 1899720, health: 1437960, ltc: 188880, ei: 360000, other: 1986840 });
});
test('대표: 총급여 4,000만원 1인·카드 1,500만원 → 과세표준·결정세액·환급', () => {
  const r = yearEndTax(Y);
  // 근로소득공제 11,250,000 / 카드 (1,500만−1,000만)×15% = 750,000
  assert.equal(r.earnedDeduction, 11250000);
  assert.equal(r.card.amount, 750000);
  assert.equal(r.taxBase, 40e6 - 11250000 - 1.5e6 - 1899720 - 750000 - 1986840);
  assert.equal(r.standard, false);
  assert.equal(r.calc, Math.floor(r.taxBase * 0.15 - 1.26e6));
  assert.equal(r.tax, Math.floor((r.calc - r.credits.earned) / 10) * 10);
  assert.equal(r.refundNational, 2e6 - r.tax);
  assert.equal(r.refund, r.refundNational + r.refundLocal);
});
test('카드: 25% 문턱 이하는 0, 신용카드 먼저 채우고 체크는 30%, 한도와 자녀 상향', () => {
  assert.equal(cardDeduction({ salary: 40e6, credit: 10e6, debit: 0, kids: 0 }).amount, 0);
  assert.equal(cardDeduction({ salary: 40e6, credit: 8e6, debit: 4e6, kids: 0 }).amount, 600000);
  assert.equal(cardDeduction({ salary: 40e6, credit: 100e6, debit: 0, kids: 0 }).amount, 3e6);
  assert.equal(cardDeduction({ salary: 40e6, credit: 100e6, debit: 0, kids: 5 }).limit, 4e6);
  assert.equal(cardDeduction({ salary: 70000001, credit: 100e6, debit: 0, kids: 1 }).limit, 2.75e6);
});
test('연금계좌: 연금저축 600만·합산 900만 한도, 5,500만원 경계 15%/12%', () => {
  assert.equal(yearEndTax({ ...Y, saving: 10e6 }).credits.pension, 900000);
  assert.equal(yearEndTax({ ...Y, saving: 6e6, irp: 9e6 }).credits.pension, 1350000);
  assert.equal(yearEndTax({ ...Y, salary: 55e6, saving: 6e6 }).credits.pension, 900000);
  assert.equal(yearEndTax({ ...Y, salary: 55000001, saving: 6e6 }).credits.pension, 720000);
});
test('월세: 17%/15%/0 경계와 1,000만원 한도·요건 미충족', () => {
  const rent = (salary, extra = {}) => yearEndTax({ ...Y, salary, rent: 12e6, ...extra }).credits.rent;
  assert.equal(rent(55e6), 1700000);
  assert.equal(rent(80e6), 1500000);
  assert.equal(rent(80000001), 0);
  assert.equal(rent(55e6, { rentOk: false }), 0);
});
test('저소득: 결정세액은 음수가 되지 않고, 낸 세금 전액 환급(지방세 포함)', () => {
  const r = yearEndTax({ ...Y, salary: 10e6, credit: 0, prepaid: 100000 });
  assert.equal(r.tax, 0);
  assert.equal(r.refund, 110000);
});
test('prepaid 를 비우면 간이세액 추정, 0 이면 추가 납부', () => {
  assert.equal(yearEndTax({ ...Y, prepaid: null }).prepaidEstimated, true);
  assert.ok(yearEndTax({ ...Y, prepaid: 0 }).refund < 0);
});
test('잘못된 입력', () => {
  assert.ok(vYear({ ...Y, salary: 0 }));
  assert.ok(vYear({ ...Y, kids: 1 }));
  assert.ok(vYear({ ...Y, family: 3, kids: 1, kids9: 2 }));
  assert.ok(vYear({ ...Y, rent: -1 }));
  assert.throws(() => yearEndTax({ ...Y, salary: NaN }));
});

console.log('\n[퇴직금]');
const S = { start: '2021-01-01', end: '2025-12-31', m1: 3e6, m2: 3e6, m3: 3e6, bonus: 0, leave: 0, ordinary: 0, weekly15: true };
test('대표: 월 300만원 5년 → 900만 ÷ 92일 × 30 × 1,826 ÷ 365', () => {
  const r = severancePay(S);
  assert.equal(r.days, 1826);
  assert.equal(r.periodDays, 92);
  assert.equal(r.pay, Math.floor((9e6 / 92) * 30 * 1826 / 365));
});
test('월별 급여·상여·연차 반영', () => {
  const r = severancePay({ ...S, m1: 2e6, m2: 3e6, m3: 4e6, bonus: 4e6, leave: 1.2e6 });
  assert.equal(r.wage3, 9e6 + 1e6 + 300000);
});
test('통상임금이 더 크면 통상임금 적용', () => {
  const r = severancePay({ ...S, ordinary: 120000 });
  assert.equal(r.usedOrdinary, true);
  assert.equal(r.pay, Math.floor(120000 * 30 * 1826 / 365));
});
test('경계: 365일은 대상, 364일·주 15시간 미만은 0원', () => {
  assert.equal(severancePay({ ...S, start: '2025-01-01' }).eligible, true);
  const short = severancePay({ ...S, start: '2025-01-02' });
  assert.equal(short.pay, 0);
  assert.ok(short.reference > 0);
  assert.equal(severancePay({ ...S, weekly15: false }).pay, 0);
});
test('잘못된 입력', () => {
  assert.ok(vSev({ ...S, m1: 0, m2: 0, m3: 0 }));
  assert.ok(vSev({ ...S, end: '2020-01-01' }));
  assert.ok(vSev({ ...S, start: '2025-02-30' }));
  assert.ok(vSev({ ...S, bonus: -1 }));
});

console.log('\n[실업급여]');
const U = { monthly: 3e6, hours: 8, age: 45, period: 'y5', disabled: false };
test('월 300만원: 60% 가 하한보다 낮아 하한 66,048원, 210일', () => {
  const r = unemploymentBenefit(U);
  assert.equal(r.floor, 66048);
  assert.equal(r.daily, 66048);
  assert.equal(r.applied, 'floor');
  assert.equal(r.days, 210);
  assert.equal(r.total, 66048 * 210);
});
test('상한 68,100원, 중간 구간은 60%', () => {
  assert.equal(unemploymentBenefit({ ...U, monthly: 10e6 }).daily, 68100);
  const mid = unemploymentBenefit({ ...U, monthly: 3.4e6 });
  assert.equal(mid.daily, Math.floor((3.4e6 * 12) / 365 * 0.6));
  assert.equal(mid.applied, 'rate');
});
test('소정근로시간에 비례하는 하한(4시간 33,024원)', () => {
  assert.equal(unemploymentBenefit({ ...U, monthly: 1e6, hours: 4 }).daily, 33024);
});
test('일수 경계: 49세·50세·장애인·180일 미만', () => {
  const days = (o) => unemploymentBenefit({ ...U, ...o }).days;
  assert.equal(days({ age: 49, period: 'y10' }), 240);
  assert.equal(days({ age: 50, period: 'y10' }), 270);
  assert.equal(days({ age: 30, period: 'y0', disabled: true }), 120);
  assert.equal(days({ age: 30, period: 'y1', disabled: true }), 180);
  const no = unemploymentBenefit({ ...U, period: 'under180' });
  assert.deepEqual([no.eligible, no.days, no.total], [false, 0, 0]);
});
test('잘못된 입력', () => {
  for (const o of [{ monthly: 0 }, { hours: 9 }, { hours: 0 }, { age: 10 }, { period: 'x' }]) assert.ok(vUb({ ...U, ...o }), JSON.stringify(o));
});

console.log('\n[임의계속가입]');
const N = { premium: 150000, wage: 0, months: 36, regional: 0 };
test('건보료 15만원 → 장기요양 19,710원, 월 169,710원, 36개월', () => {
  const r = continuedPremium(N);
  assert.deepEqual([r.ltc, r.monthly, r.total, r.saving], [19710, 169710, 6109560, null]);
});
test('월 보수 400만원 추정 → 143,800원', () => {
  const r = continuedPremium({ ...N, premium: 0, wage: 4e6, months: 1 });
  assert.equal(r.health, 143800);
  assert.equal(r.estimated, true);
  assert.equal(r.total, r.monthly);
});
test('지역보험료 비교(양·음)', () => {
  assert.equal(continuedPremium({ ...N, regional: 250000 }).saving, 80290);
  assert.equal(continuedPremium({ ...N, regional: 100000 }).saving, -69710);
});
test('경계: 0·37개월, 입력 없음', () => {
  assert.ok(vNhis({ ...N, months: 0 }));
  assert.ok(vNhis({ ...N, months: 37 }));
  assert.ok(vNhis({ ...N, premium: 0 }));
  assert.ok(vNhis({ ...N, regional: -1 }));
});

console.log('\n[IRP 중도인출]');
const I = { amount: 10e6, reason: 'house', age: 45, untaxed: 0, retire: 0, retireTax: 0 };
test('주택 구입: 기타소득세 16.5%', () => {
  const r = irpWithdraw(I);
  assert.deepEqual([r.tax, r.net, r.low], [1650000, 8350000, false]);
});
test('요양: 나이별 연금소득세 5.5·4.4·3.3%', () => {
  assert.deepEqual([45, 69, 70, 79, 80].map(pensionRate), [0.055, 0.055, 0.044, 0.044, 0.033]);
  assert.equal(irpWithdraw({ ...I, reason: 'medical' }).tax, 550000);
});
test('인출 순서: 비과세 → 퇴직금 → 세액공제분', () => {
  const p = { ...I, amount: 100e6, untaxed: 10e6, retire: 60e6, retireTax: 3e6 };
  const r = irpWithdraw(p);
  assert.deepEqual([r.fromUntaxed, r.fromRetire, r.fromOther], [10e6, 60e6, 30e6]);
  assert.equal(r.tax, 3e6 + 4950000);
  const low = irpWithdraw({ ...p, reason: 'bankrupt' });
  assert.equal(low.retireTax, 2100000);
  assert.equal(low.otherTax, 1650000);
});
test('퇴직금 일부 인출은 세금 비례, 비과세분만이면 0원', () => {
  assert.equal(irpWithdraw({ ...I, retire: 40e6, retireTax: 2e6 }).tax, 500000);
  assert.equal(irpWithdraw({ ...I, untaxed: 20e6 }).tax, 0);
});
test('잘못된 입력', () => {
  for (const o of [{ amount: 0 }, { reason: 'toString' }, { age: 5 }, { untaxed: -1 }, { retire: 1, retireTax: 2 }]) assert.ok(vIrp({ ...I, ...o }), JSON.stringify(o));
});

console.log(`\n계산 코어: ${passed} 통과, ${failures.length} 실패`);
if (failures.length) process.exit(1);
