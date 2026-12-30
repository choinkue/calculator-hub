#!/usr/bin/env node
/** 2026 간편 계산기 5종 코어 단위 테스트 — 대표·경계 입력. 실행: node tests/calc5b.test.mjs */
import assert from 'node:assert/strict';
import { prepayFee } from '../assets/tools/lib/prepay-fee.js';
import { pensionCompare, normalPension, breakEvenAge, ageText } from '../assets/tools/lib/pension-compare.js';
import { cutline } from '../assets/tools/lib/basic-pension-cut.js';
import { childCredit } from '../assets/tools/lib/child-tax-credit.js';
import { jeonseGuarantee } from '../assets/tools/lib/jeonse-guarantee.js';

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${String(e.message).split('\n').join('\n      ')}`); }
}

console.log('\n[중도상환수수료]');
const P = (o) => prepayFee({ balance: 2e8, amount: 5e7, elapsed: 12, years: 3, rate: 0.65, ...o });
test('대표: 5,000만 · 0.65% · 1년 경과 → 남은 24/36', () => {
  const r = P();
  assert.equal(r.remaining, 24);
  assert.equal(r.fee, 216666);
  assert.equal(r.after12, 108333);
});
test('경계: 0개월 = 전액, 35개월 = 1/36, 36개월·그 이후 = 면제', () => {
  assert.equal(P({ elapsed: 0 }).fee, 325000);
  assert.equal(P({ elapsed: 35 }).fee, 9027);
  for (const elapsed of [36, 120]) assert.deepEqual([P({ elapsed }).exempt, P({ elapsed }).fee], [true, 0]);
});
test('적용기간 1년·요율 0%·전액 상환', () => {
  assert.equal(P({ years: 1 }).exempt, true);
  assert.equal(P({ rate: 0 }).fee, 0);
  assert.equal(P({ amount: 2e8 }).fee, 866666);
});
test('잘못된 입력은 Error', () => {
  for (const bad of [{ balance: 0 }, { amount: 0 }, { amount: 3e8 }, { elapsed: -1 }, { elapsed: 1.5 }, { years: 4 }, { rate: NaN }, { rate: 6 }]) assert.throws(() => P(bad), Error, JSON.stringify(bad));
});

console.log('\n[국민연금 비교]');
const N = (o) => pensionCompare({ startAge: 65, years: 20, income: 3000000, early: 5, defer: 5, ...o });
test('대표: 20년·평균 300만 → 1.29×(A+B)÷12, 조기 70%·연기 136%', () => {
  const r = N();
  assert.equal(r.base, 665800);
  assert.deepEqual([r.early.monthly, r.defer.monthly, r.early.startAge, r.defer.startAge], [466060, 905488, 60, 70]);
  assert.equal(r.all.length, 11);
});
test('경계: 10년 = 50%, 40년 = 200%, 소득 하한·상한 적용', () => {
  assert.equal(normalPension({ years: 10, income: 3000000 }).monthly, 332900);
  assert.equal(normalPension({ years: 40, income: 3000000 }).monthly, 1331600);
  assert.equal(normalPension({ years: 20, income: 1 }).b, 410000);
  assert.equal(normalPension({ years: 20, income: 1e8 }).b, 6590000);
});
test('손익분기: 5년 조기 76세 8개월, 5년 연기 83세 11개월', () => {
  assert.equal(ageText(breakEvenAge(65, -5)), '만 76세 8개월');
  assert.equal(ageText(breakEvenAge(65, 5)), '만 83세 11개월');
});
test('조회값을 넣으면 소득·가입기간 추정 대신 사용', () => {
  const r = N({ income: NaN, known: 1000000 });
  assert.deepEqual([r.base, r.early.monthly, r.defer.monthly], [1000000, 700000, 1360000]);
});
test('잘못된 입력은 Error', () => {
  for (const bad of [{ years: 9 }, { income: 0 }, { known: -1 }, { early: 0 }, { defer: 6 }, { startAge: 60 }]) assert.throws(() => N(bad), Error, JSON.stringify(bad));
});

console.log('\n[기초연금 탈락선]');
test('대표·경계: 기준액과 같으면 가능, 1원 넘으면 탈락(단독·부부)', () => {
  for (const [household, t] of [['single', 2470000], ['couple', 3952000]]) {
    assert.deepEqual([cutline({ household, income: t }).status, cutline({ household, income: t }).margin], ['pass', 0]);
    assert.deepEqual([cutline({ household, income: t + 1 }).status, cutline({ household, income: t + 1 }).margin], ['fail', -1]);
  }
  assert.equal(cutline({ household: 'single', income: 0 }).margin, 2470000);
});
test('직역연금 수급자는 원칙적 제외 · 잘못된 입력은 Error', () => {
  assert.equal(cutline({ household: 'single', income: 0, occupational: true }).status, 'occupational');
  for (const bad of [{ household: 'x', income: 1 }, { household: 'single', income: -1 }, { household: 'single', income: NaN }]) assert.throws(() => cutline(bad), Error);
});

console.log('\n[자녀 세액공제]');
const C = (o) => childCredit({ count: 0, first: 0, second: 0, third: 0, ...o });
test('자녀 수 경계: 0·1·2·3·4명', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((count) => C({ count }).base), [0, 250000, 550000, 950000, 1350000]);
});
test('출산·입양: 첫째 30 · 둘째 50 · 셋째 이상 70만원, 합산', () => {
  assert.equal(C({ first: 1 }).birth, 300000);
  assert.equal(C({ second: 1 }).birth, 500000);
  assert.equal(C({ third: 2 }).birth, 1400000);
  assert.equal(C({ count: 1, second: 1 }).total, 750000);
});
test('잘못된 입력은 Error', () => {
  for (const bad of [{ count: -1 }, { count: 1.5 }, { count: NaN }, { first: 2 }, { third: -1 }]) assert.throws(() => C(bad), Error, JSON.stringify(bad));
});

console.log('\n[전세보증보험]');
const J = (o) => jeonseGuarantee({ provider: 'hug', region: 'capital', housing: 'apt', deposit: 3e8, price: 4e8, senior: 0, months: 24, ...o });
test('HUG 대표: 한도 = 90%, 2년 보증료 범위', () => {
  const r = J();
  assert.deepEqual([r.eligible, r.limit, r.feeMin, r.feeMax], [true, 3.6e8, 582000, 1266000]);
});
test('HUG 경계: 한도·지역 상한과 같으면 가능, 넘으면 불가', () => {
  assert.equal(J({ deposit: 3.6e8 }).eligible, true);
  assert.equal(J({ deposit: 3.6e8 + 1 }).eligible, false);
  assert.equal(J({ deposit: 7e8, price: 1e9 }).eligible, true);
  assert.equal(J({ deposit: 7e8 + 1, price: 1e9 }).eligible, false);
  assert.equal(J({ region: 'other', deposit: 5e8 + 1, price: 1e9 }).eligible, false);
  assert.deepEqual([J({ senior: 5e8 }).limit, J({ senior: 5e8 }).feeMax], [0, 0]);
});
test('내 요율을 넣으면 한 금액', () => {
  const r = J({ rate: 0.1 });
  assert.deepEqual([r.feeMin, r.feeMax], [600000, 600000]);
});
test('SGI: 아파트 0.232% + 30일, 단독·연립 가입금액 비율, 선순위 60%·50% 경계', () => {
  const r = J({ provider: 'sgi' });
  assert.deepEqual([r.eligible, r.covered, r.limit, r.feeMin], [true, 3e8, 4e8, 1449205]);
  assert.equal(J({ provider: 'sgi', housing: 'detached' }).covered, 2.4e8);
  assert.equal(J({ provider: 'sgi', housing: 'row' }).covered, 2.1e8);
  assert.deepEqual(J({ provider: 'sgi', housing: 'row' }).rates, [0.263, 0.263]);
  assert.equal(J({ provider: 'sgi', deposit: 1e8, senior: 2.4e8 }).eligible, true);
  assert.equal(J({ provider: 'sgi', deposit: 1e8, senior: 2.4e8 + 1 }).eligible, false);
  assert.equal(J({ provider: 'sgi', housing: 'row', deposit: 1e8, senior: 2e8 + 1 }).eligible, false);
  assert.equal(J({ provider: 'sgi', deposit: 4e8 + 1 }).eligible, false);
});
test('잘못된 입력은 Error', () => {
  for (const bad of [{ provider: 'x' }, { deposit: 0 }, { price: NaN }, { senior: -1 }, { months: 0 }, { months: 61 }, { rate: 0 }]) assert.throws(() => J(bad), Error, JSON.stringify(bad));
});

console.log(`\n5종 코어: ${passed} 통과, ${failures.length} 실패`);
if (failures.length) { console.log('실패: ' + failures.join(' | ')); process.exit(1); }
