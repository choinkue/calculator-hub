// 실행: node standalone/delivery-margin/verify.mjs  (의존성 없음)
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import './js/core.js';

const C = globalThis.DeliveryMargin;
const DIR = dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const test = (name, fn) => {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
const base = { price: 18000, cost: 6000, pack: 700, delivery: 3000, discount: 0, ad: 0, commissionRate: 7.8, paymentRate: 3, vat: true };

console.log('[마진·손익분기]');
test('기본 예시: 수수료 2,138.4원, 순이익 6,161.6원, 마진 34.23%', () => {
  const r = C.calculate(base);
  near(r.fee, 2138.4); near(r.totalCost, 11838.4); near(r.profit, 6161.6); near(r.margin, 6161.6 / 180);
});
test('부가세 끄면 수수료 1,944원', () => near(C.calculate({ ...base, vat: false }).fee, 1944));
test('손익분기: 그 값은 적자가 아니고 1원 낮으면 적자', () => {
  for (const x of [base, { ...base, discount: 2000, ad: 450 }, { ...base, vat: false, commissionRate: 9.7 }]) {
    const p = C.breakEven(x);
    assert.ok(C.calculate({ ...x, price: p }).profit >= -1e-6);
    assert.ok(C.calculate({ ...x, price: p - 1 }).profit < 0);
  }
});
test('딱 떨어지는 손익분기는 올림 오차 없음 (9,000원·10% → 10,000원)', () => {
  assert.equal(C.breakEven({ cost: 9000, commissionRate: 10 }), 10000);
});
test('목표 마진율 역산: 20% 달성, 1원 낮으면 미달 (할인 포함)', () => {
  const x = { ...base, discount: 1500 };
  const p = C.priceForMargin(x, 20);
  assert.ok(C.calculate({ ...x, price: p }).margin >= 20 - 1e-9);
  assert.ok(C.calculate({ ...x, price: p - 1 }).margin < 20);
});
test('목표 0% = 손익분기, 음수·숫자 아님은 null', () => {
  assert.equal(C.priceForMargin(base, 0), C.breakEven(base));
  assert.equal(C.priceForMargin(base, -1), null);
  assert.equal(C.priceForMargin(base, 'x'), null);
});
test('도달 불가: 수수료율 + 목표 ≥ 100%, 수수료 100%', () => {
  assert.equal(C.priceForMargin({ cost: 1000, commissionRate: 10 }, 90), null);
  assert.ok(C.priceForMargin({ cost: 1000, commissionRate: 10 }, 89) > 0);
  assert.equal(C.breakEven({ cost: 1000, commissionRate: 100 }), null);
});
test('비용 0 → 손익분기 0원, 할인만 있으면 할인액', () => {
  assert.equal(C.breakEven({ commissionRate: 7.8 }), 0);
  assert.equal(C.breakEven({ discount: 2000, commissionRate: 7.8 }), 2000);
});
test('판매가 0 → 마진율 null, 적자는 음수', () => {
  const r = C.calculate({ ...base, price: 0 });
  assert.equal(r.margin, null); assert.equal(r.profit, -9700);
});
test('할인 = 판매가는 허용, 1원 초과는 오류', () => {
  assert.equal(C.calculate({ ...base, discount: 18000 }).fee, 0);
  assert.ok(C.calculate({ ...base, discount: 18001 }).error);
});
test('쉼표·음수·문자·초과값 정리', () => {
  assert.equal(C.num('18,000'), 18000);
  assert.equal(C.num(-1), 0); assert.equal(C.num('abc'), 0); assert.equal(C.num(''), 0);
  assert.equal(C.num(1e12), 1e9); assert.equal(C.num(Infinity), 0);
});

console.log('[CSV]');
const rows = [{ name: '김밥, "특"', price: 5000, cost: 1800, pack: 200 }, { name: '=SUM(A1)', price: 1, cost: 0, pack: 0 }];
test('저장 → 불러오기 왕복(쉼표·따옴표·수식 문자)', () => assert.deepEqual(C.parseCSV(C.toCSV(rows)), rows));
test('BOM, 수식 주입 방지', () => {
  const s = C.toCSV(rows);
  assert.ok(s.startsWith('\uFEFF메뉴명,'));
  assert.ok(s.includes("'=SUM(A1)"));
});
test('열 순서 변경·천 단위 쉼표·빈 칸·빈 줄', () => {
  assert.deepEqual(C.parseCSV('판매가,메뉴명,포장비,재료원가\n"4,500",라떼,,900\n\n'), [{ name: '라떼', price: 4500, cost: 900, pack: 0 }]);
});
test('잘못된 파일은 오류', () => {
  assert.throws(() => C.parseCSV(''), /열이 필요/);
  assert.throws(() => C.parseCSV('메뉴명,판매가\n'), /열이 필요/);
  const h = C.HEADER.join(',') + '\n';
  assert.throws(() => C.parseCSV(h), /메뉴가 없/);
  assert.throws(() => C.parseCSV(h + 'a,-1,0,0'), /2번째 줄 판매가/);
  assert.throws(() => C.parseCSV(h + 'a,abc,0,0'), /올바르지/);
  assert.throws(() => C.parseCSV(h + '"a,1,0,0'), /따옴표/);
  assert.throws(() => C.parseCSV(h + 'a,1,0,0\n'.repeat(C.MAX_ROWS + 1)), /행까지/);
});

console.log('[정적 검사]');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const files = walk(DIR).filter((f) => !f.endsWith('verify.mjs'));
const read = (f) => readFileSync(f, 'utf8');
const all = files.map((f) => [relative(DIR, f), read(f)]);
const html = read(join(DIR, 'index.html'));
const SELF = 'https://choinkue.github.io/calculator-hub/delivery-margin/';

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
  for (const [, ref] of html.matchAll(/(?:src|<link rel="stylesheet" href)="([^"]+)"/g)) read(join(DIR, ref));
});
test('금지어 0 (과장·단정 표현)', () => {
  const words = ['무조건', '절대', '보장', '대박', '최저가', '1위', '확실한', '완벽', '떼돈'];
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
  for (const q of g[1].mainEntity) assert.ok(html.includes(`<summary>${q.name}</summary><p>${q.acceptedAnswer.text}</p>`), q.name);
});
test('화면 기본 수수료율 = 코어 APPS.baemin', () => assert.ok(html.includes(`id="commissionRate" inputmode="decimal" autocomplete="off" value="${C.APPS.baemin.rate}"`)));
test('수익 슬롯 기본 숨김, 제휴 배열 비어 있음', () => {
  assert.match(html, /id="ad-slot"[^>]* hidden/);
  assert.match(html, /id="affiliate"[^>]* hidden/);
  const cfg = read(join(DIR, 'js/config.js'));
  assert.match(cfg, /adPlaceholder: false/);
  assert.match(cfg, /links: \[\]/);
});

console.log(`\n${pass} 통과, ${fail} 실패`);
process.exit(fail ? 1 : 0);
