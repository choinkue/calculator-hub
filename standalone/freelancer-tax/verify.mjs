// 실행: node standalone/freelancer-tax/verify.mjs  (의존성 없음)
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import './js/core.js';

const T = globalThis.FreelancerTax;
const DIR = dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const test = (name, fn) => {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
};
const base = { type: 'freelancer', revenue: 30e6, expenses: 10e6, persons: 1 };

console.log('[계산 코어]');
test('3.3%: 100만원 → 33,000원, 실수령 967,000원', () => {
  const w = T.withholding(1e6);
  assert.deepEqual([w.income, w.local, w.total, w.net], [30000, 3000, 33000, 967000]);
});
test('3.3%: 99만원 → 32,670원', () => assert.equal(T.withholding(990000).total, 32670));
test('3.3%: 10원 미만 절사', () => assert.deepEqual([T.withholding(123456).income, T.withholding(123456).local], [3700, 370]));
test('음수·문자 입력은 0', () => { assert.equal(T.withholding(-5).total, 0); assert.equal(T.withholding('abc').net, 0); });
test('세율 구간 경계', () => {
  assert.equal(T.taxFromBase(14e6), 840000);
  assert.equal(T.taxFromBase(50e6), 6240000);
  assert.equal(T.taxFromBase(88e6), 15360000);
  assert.equal(T.taxFromBase(150e6), 37060000);
});
test('간이 부가세: 6,000만 × 30% × 10% − 매입 500만 × 0.5%', () => {
  assert.equal(T.vat({ type: 'simple', revenue: 60e6, industry: 'other', purchases: 5e6 }).payable, 1775000);
});
test('간이 부가세: 4,800만 미만 면제, 4,800만은 과세', () => {
  assert.equal(T.vat({ type: 'simple', revenue: 47999999, industry: 'retail' }).payable, 0);
  assert.equal(T.vat({ type: 'simple', revenue: 48e6, industry: 'retail' }).payable, 720000);
});
test('간이 부가세: 공제가 세액을 넘어도 환급 없음, 1억400만 경고', () => {
  assert.equal(T.vat({ type: 'simple', revenue: 50e6, industry: 'retail', purchases: 9e8 }).payable, 0);
  assert.equal(T.vat({ type: 'simple', revenue: 104e6, industry: 'retail' }).overLimit, true);
});
test('일반 부가세: 매출세액 − 매입세액(환급 포함)', () => {
  assert.equal(T.vat({ type: 'general', revenue: 1e8, purchases: 4e7 }).payable, 6e6);
  assert.equal(T.vat({ type: 'general', revenue: 1e7, purchases: 3e7 }).payable, -2e6);
});
test('지역 보험: 월 소득 200만원', () => {
  const i = T.insurance({ bizIncome: 24e6 });
  assert.deepEqual([i.health, i.ltc, i.pension], [143800, 19980, 200000]);
});
test('지역 보험: 재산점수 반영, 하한·연금 상하한', () => {
  assert.equal(T.insurance({ bizIncome: 24e6, propertyPoints: 100 }).health, 143800 + 21150);
  assert.equal(T.insurance({ bizIncome: 0 }).health, 20160);
  assert.equal(T.insurance({ bizIncome: 0 }).pension, 0);
  assert.equal(T.insurance({ bizIncome: 1e6 }).pension, 41000);
  assert.equal(T.insurance({ bizIncome: 1e9 }).pension, 659000);
  assert.equal(T.insurance({ bizIncome: 1e10 }).health, 4591740);
});
test('직장인 부업: 2,000만원까지 추가 건보 0, 초과분만 부과', () => {
  assert.equal(T.insurance({ bizIncome: 20e6, hasJob: true }).monthly, 0);
  assert.equal(T.insurance({ bizIncome: 32e6, hasJob: true }).health, 71900);
});
test('프리랜서 종합: 3,000만 − 경비 1,000만 → 환급', () => {
  const r = T.calculate(base);
  assert.equal(r.bizIncome, 20e6);
  assert.equal(r.taxBase, 20e6 - 1.5e6 - r.insurance.pension * 12);
  assert.equal(r.incomeTax, 1145120); // 16,500,800 × 15% − 1,260,000 − 70,000
  assert.equal(r.withheld.total, 990000);
  assert.equal(r.settlement, r.incomeTax + r.localTax - 990000);
  assert.equal(r.takeHome, 30e6 - 10e6 - r.incomeTax - r.localTax - r.insuranceAnnual);
});
test('간이과세는 납부 부가세를 경비로, 일반과세 실수령은 부가세 제외', () => {
  const s = T.calculate({ ...base, type: 'simple', revenue: 60e6, industry: 'other' });
  assert.equal(s.bizIncome, 60e6 - 10e6 - s.vat.payable);
  assert.equal(T.calculate({ ...base, type: 'general' }).bizIncome, 20e6);
});
test('N잡러: 부업분 소득세만 산출', () => {
  const r = T.calculate({ ...base, wage: 50e6 });
  const wageBase = 50e6 - 12.25e6 - 1.5e6;
  assert.equal(r.incomeTax, T.taxFromBase(wageBase + 20e6) - T.taxFromBase(wageBase));
});
test('0 입력에도 NaN 없음', () => {
  const r = T.calculate({ type: 'freelancer' });
  assert.ok(Object.values(r).filter((v) => typeof v === 'number').every(Number.isFinite));
});

console.log('[정적 검사]');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const files = walk(DIR).filter((f) => !f.endsWith('verify.mjs'));
const read = (f) => readFileSync(f, 'utf8');
const all = files.map((f) => [relative(DIR, f), read(f)]);
const html = read(join(DIR, 'index.html'));
const SELF = 'https://choinkue.github.io/calculator-hub/freelancer-tax/';

test('border-radius 선언은 모두 0px', () => {
  const found = all.flatMap(([, s]) => [...s.matchAll(/border(?:-[a-z]+){0,2}-radius\s*:\s*([^;}"]+)/g)].map((m) => m[1].trim()));
  assert.ok(found.length > 0);
  assert.deepEqual(found.filter((v) => v !== '0px'), []);
});
test('외부 URL 0 (자기 canonical·og:url·JSON-LD 와 schema.org 어휘 제외)', () => {
  const bad = all.flatMap(([n, s]) =>
    (s.match(/(?:https?:)?\/\/[a-z0-9-]+\.[a-z]{2,}[^\s"'<>)]*/gi) || [])
      .filter((u) => u !== 'https://schema.org' && !u.startsWith(SELF)).map((u) => n + ': ' + u));
  assert.deepEqual(bad, []);
});
test('참조하는 자산은 모두 폴더 안에 있음', () => {
  for (const f of files.filter((f) => f.endsWith('.html'))) {
    for (const [, ref] of read(f).matchAll(/(?:src|<link rel="stylesheet" href)="([^"]+)"/g)) read(join(dirname(f), ref));
  }
});
test('금지어 0 (과장·단정 표현)', () => {
  const words = ['무조건', '절대', '보장', '탈세', '100% 환급', '전액 환급', '세금 0원', '최저가', '확실한', '완벽'];
  const bad = all.flatMap(([n, s]) => words.filter((w) => s.includes(w)).map((w) => n + ': ' + w));
  assert.deepEqual(bad, []);
});
test('SEO: title·description·canonical·h1 1개·OG', () => {
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]{50,160}">/);
  assert.ok(html.includes(`<link rel="canonical" href="${SELF}">`));
  assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
  for (const p of ['og:type', 'og:title', 'og:description', 'og:url']) assert.ok(html.includes(`property="${p}"`), p);
});
test('JSON-LD: WebApplication + FAQPage, FAQ 가 화면 문구와 일치', () => {
  const g = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
  assert.deepEqual(g.map((x) => x['@type']), ['WebApplication', 'FAQPage']);
  for (const q of g[1].mainEntity) {
    assert.ok(html.includes(`<summary>${q.name}</summary>`), q.name);
    assert.ok(html.includes(`<p>${q.acceptedAnswer.text}</p>`), q.name);
  }
});
test('면책·기준연도·숨김 광고 슬롯·빈 제휴 슬롯', () => {
  assert.ok(html.includes('간이 추정, 세무사 확인'));
  assert.ok(html.includes('계산 가정 · 기준연도'));
  assert.equal((html.match(/class="ad-slot"[^>]* hidden/g) || []).length, 2);
  assert.match(read(join(DIR, 'js/config.js')), /links: \[\]/);
});
test('가이드: A4 @page, 체크리스트, noindex', () => {
  const g = read(join(DIR, 'guide-print.html'));
  assert.match(read(join(DIR, 'css/print.css')), /@page\s*\{\s*size:\s*A4/);
  assert.ok(g.includes('class="check"') && g.includes('noindex'));
});

console.log(`\n${pass} 통과, ${fail} 실패`);
process.exit(fail ? 1 : 0);
