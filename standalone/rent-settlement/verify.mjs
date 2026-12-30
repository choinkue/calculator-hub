// 실행: node standalone/rent-settlement/verify.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import * as C from './calc.js';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const PAGE_FILES = ['index.html', 'style.css', 'app.js', 'calc.js'];
const html = read('index.html');

test('전환율 상한: 주택·상가, 낮은 비율 선택 경계', () => {
  assert.equal(C.conversionCap('house', 2.5), 4.5);
  assert.equal(C.conversionCap('house', 8), 10);
  assert.equal(C.conversionCap('house', 9), 10);
  assert.equal(C.conversionCap('shop', 2.5), 11.25);
  assert.equal(C.conversionCap('shop', 3), 12);
  assert.equal(C.conversionCap('house', NaN), null);
  assert.equal(C.conversionCap('etc', 2), null);
});

test('전세↔월세 환산', () => {
  assert.equal(C.depositToRent(3e8, 2e8, 4.5), 375000);
  assert.equal(C.depositToRent(1e8, 1e8, 4.5), 0);
  assert.equal(C.depositToRent(1e8, 2e8, 4.5), null);
  assert.equal(C.depositToRent(1000000, 0, 5), 4166); // 원 미만 버림
  assert.equal(C.rentToDeposit(2e8, 375000, 4.5), 3e8);
  assert.equal(C.rentToDeposit(2e8, 375000, 0), null);
});

test('월세 거래금액: ×100, 합계 5천만원 미만이면 ×70', () => {
  assert.equal(C.leaseBasis(2e7, 300000), 5e7);
  assert.equal(C.leaseBasis(2e7, 299999), 2e7 + 299999 * 70);
  assert.equal(C.leaseBasis(3e7, 0), 3e7);
});

test('주택 중개보수: 모든 구간 경계와 한도액', () => {
  const sale = (price) => C.brokerFee({ property: 'house', type: 'sale', price });
  const lease = (deposit) => C.brokerFee({ property: 'house', type: 'lease', deposit });
  const edges = (fn, list) => { for (const [amount, permille] of list) assert.equal(fn(amount).permille, permille, String(amount)); };
  edges(sale, [[49999999, 6], [5e7, 5], [199999999, 5], [2e8, 4], [899999999, 4], [9e8, 5], [1199999999, 5], [12e8, 6], [1499999999, 6], [15e8, 7]]);
  edges(lease, [[49999999, 5], [5e7, 4], [99999999, 4], [1e8, 3], [599999999, 3], [6e8, 4], [1199999999, 4], [12e8, 5], [1499999999, 5], [15e8, 6]]);
  assert.equal(sale(49999999).fee, 250000);
  assert.equal(sale(199999999).fee, 800000);
  assert.equal(lease(49999999).fee, 200000);
  assert.equal(lease(99999999).fee, 300000);
  assert.equal(lease(3e8).fee, 900000);
});

test('오피스텔·그 밖의 중개보수, 잘못된 입력', () => {
  assert.equal(C.brokerFee({ property: 'officetel', type: 'sale', price: 2e8 }).fee, 1000000);
  assert.equal(C.brokerFee({ property: 'officetel', type: 'lease', deposit: 1e7, monthly: 500000 }).fee, 240000);
  assert.equal(C.brokerFee({ property: 'other', type: 'sale', price: 1e8 }).fee, 900000);
  assert.equal(C.brokerFee({ property: 'house', type: 'sale', price: NaN }), null);
  assert.equal(C.brokerFee({ property: 'house', type: 'gift', price: 1 }), null);
});

test('일할 정산: 하루, 한 달, 월 경계, 윤년, 30일 기준', () => {
  const p = (from, to, extra = {}) => C.prorate({ from, to, rent: 620000, ...extra });
  assert.equal(p('2026-03-01', '2026-03-01').rent, 20000);
  assert.equal(p('2026-03-01', '2026-03-31').rent, 620000);
  assert.equal(p('2026-02-01', '2026-02-28', { basis: '30' }).rent, 620000);
  assert.equal(p('2026-03-01', '2026-03-30', { basis: '30' }).rent, 620000);
  assert.equal(p('2026-03-01', '2026-03-15', { basis: '30' }).rent, 310000);
  const two = p('2026-01-31', '2026-02-01', { fee: 62000 });
  assert.deepEqual(two.rows.map((r) => [r.month, r.days, r.rent, r.fee]), [['2026-01', 1, 20000, 2000], ['2026-02', 1, 22143, 2214]]);
  assert.equal(two.total, 46357);
  assert.equal(p('2028-02-01', '2028-02-29').days, 29);
  assert.equal(p('2026-03-02', '2026-03-01'), null);
  assert.equal(p('2026-02-30', '2026-03-01'), null);
});

test('해지 통지 3개월: 월말 보정', () => {
  assert.deepEqual(C.noticeEnd('2027-01-15'), { periodEnd: '2027-04-15', effective: '2027-04-16' });
  assert.deepEqual(C.noticeEnd('2026-11-30'), { periodEnd: '2027-02-28', effective: '2027-03-01' });
  assert.deepEqual(C.noticeEnd('2026-11-29'), { periodEnd: '2027-02-28', effective: '2027-03-01' });
  assert.deepEqual(C.noticeEnd('2027-02-28'), { periodEnd: '2027-05-31', effective: '2027-06-01' });
  assert.equal(C.noticeEnd(''), null);
});

test('지연이자: 기산일, 5%/12% 구간', () => {
  const i = (extra) => C.delayInterest({ deposit: 1e8, endDate: '2027-01-31', handoverDate: '2027-01-31', asOf: '2027-02-10', ...extra });
  assert.deepEqual(i(), { start: '2027-02-01', days5: 10, days12: 0, interest: 136986 });
  assert.equal(i({ asOf: '2027-01-31' }).interest, 0);
  assert.equal(i({ handoverDate: '2027-02-05' }).days5, 5);
  assert.deepEqual([i({ suitServedDate: '2027-02-05' }).days5, i({ suitServedDate: '2027-02-05' }).days12], [5, 5]);
  assert.equal(i({ suitServedDate: '2027-01-01' }).days12, 10);
  assert.equal(i({ suitServedDate: '2027-03-01' }).days12, 0);
  assert.equal(i({ endDate: '' }), null);
});

test('border-radius 는 0px 만', () => {
  const found = PAGE_FILES.flatMap((f) => [...read(f).matchAll(/border(?:-[a-z]+)*-radius\s*:\s*([^;}]+)/gi)].map((m) => m[1].trim()));
  assert.ok(found.length > 0);
  for (const v of found) assert.match(v, /^0(px)?( !important)?$/);
});

test('외부 리소스 URL 0 (canonical·og:url·JSON-LD 의 주소 표기는 제외)', () => {
  const stripped = html
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '')
    .replace(/<link rel="canonical"[^>]*>/, '')
    .replace(/<meta property="og:url"[^>]*>/, '');
  for (const text of [stripped, read('style.css'), read('app.js'), read('calc.js')]) {
    assert.doesNotMatch(text, /https?:\/\/|(?:src|href)\s*=\s*["']\/\/|@import|url\(/i);
  }
});

test('금지어 0', () => {
  // 저장소 tests/static.test.mjs 의 BANNED + 단정 표현
  const banned = /쿠팡|제휴|파트너스|대가성|affiliate|sponsored|표시광고법|광고\s*수수료|무조건|100%\s*보장|원금\s*보장/i;
  for (const f of [...PAGE_FILES, 'README.md']) assert.doesNotMatch(read(f), banned, f);
});

test('SEO: title·description·canonical·h1·OG·JSON-LD, FAQ 는 화면 문구와 동일', () => {
  for (const re of [/<title>[^<]+<\/title>/, /name="description" content="[^"]+"/, /rel="canonical" href="https:[^"]+"/, /property="og:title"/, /property="og:description"/]) assert.match(html, re);
  assert.equal(html.match(/<h1>/g).length, 1);
  const ld = JSON.parse(html.match(/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(ld.map((x) => x['@type']), ['WebApplication', 'FAQPage']);
  for (const q of ld[1].mainEntity) assert.ok(html.includes(`<summary>${q.name}</summary><p>${q.acceptedAnswer.text}</p>`), q.name);
  assert.ok(html.includes(C.AS_OF) && html.includes('법률 자문 아님'));
});

test('app.js 가 찾는 id 가 index.html 에 모두 있고 폴더에 예상 파일만 있음', () => {
  const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
  for (const m of read('app.js').matchAll(/(?:\$|num|show)\('([a-z][\w-]*)'/g)) assert.ok(ids.has(m[1]), m[1]);
  assert.deepEqual(readdirSync(new URL('.', import.meta.url)).sort(), [...PAGE_FILES, 'README.md', 'verify.mjs'].sort());
});
