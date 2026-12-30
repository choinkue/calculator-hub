// 실행: node verify.mjs  (의존성 없음)
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const read = (p) => readFileSync(join(dir, p), 'utf8');
const g = {};
new Function('globalThis', 'window', read('js/logic.js'))(g, undefined);
const B = g.Benefit ?? globalThis.Benefit;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('PASS', name); }
  catch (e) { fail++; console.log('FAIL', name, '\n    ', e.message); }
}
const base = { age: 'a3', income: 'b3', household: 'single', kids: '0', housing: 'own', assets: 'low', car: 'none', job: 'stay', pension: '0' };
const run = (o) => Object.fromEntries(B.diagnose({ ...base, ...o }).map((i) => [i.id, i]));
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.05, `${a} != ${b}`);

test('근로장려금 산식: 구간 경계', () => {
  near(B.eitc('single', 200), 82.5); near(B.eitc('single', 400), 165); near(B.eitc('single', 2200), 0);
  near(B.eitc('one', 700), 285); near(B.eitc('one', 2300), 142.5);
  near(B.eitc('two', 1700), 330); near(B.eitc('two', 4400), 0);
});
test('자녀장려금 산식', () => {
  near(B.childCredit('one', 2000, 2), 200); near(B.childCredit('two', 4750, 1), 75); near(B.childCredit('one', 7000, 1), 0);
});
test('단독·저소득: 근로장려금 해당 가능, 자녀장려금 해당 없음', () => {
  const r = run({ income: 'b2' });
  assert.equal(r.eitc.status, 'yes'); assert.equal(r.childgrant.status, 'no'); assert.ok(r.eitc.max > 0);
});
test('소득 구간이 기준에 걸치면 확인 필요, 넘으면 해당 없음', () => {
  assert.equal(run({ household: 'two', income: 'b3', spouse: 'b2' }).eitc.status, 'check'); // 합산 3,600~5,400
  assert.equal(run({ household: 'two', income: 'b3', spouse: 'b3' }).eitc.status, 'no'); // 합산 4,400~
});
test('재산: 2.4억 이상 제외, 1.7억~2.4억 절반, 모름은 확인', () => {
  assert.equal(run({ income: 'b2', assets: 'high' }).eitc.status, 'no');
  near(run({ income: 'b2', assets: 'mid' }).eitc.max, run({ income: 'b2' }).eitc.max / 2);
  assert.equal(run({ income: 'b2', assets: 'unknown' }).eitc.status, 'check');
});
test('월세: 공제율 구간·연 1,000만 한도·8천만 이상 제외', () => {
  near(run({ housing: 'rent', rent: '50' }).rent.max, 600 * 0.187);
  near(run({ housing: 'rent', rent: '90', income: 'b6' }).rent.max, 1000 * 0.165);
  assert.equal(run({ housing: 'rent', rent: '50', income: 'b8' }).rent.status, 'no');
  assert.equal(run({ housing: 'jeonse' }).rent.status, 'no');
});
test('연금계좌: 900만 한도, 최저 구간은 확인 필요', () => {
  near(run({}).pension.max, 148.5);
  near(run({ income: 'b6' }).pension.max, 118.8);
  assert.match(run({ pension: '900' }).pension.reason, /채웠습니다/);
  assert.equal(run({ income: 'b1' }).pension.status, 'check');
});
test('자동차세 연납 1월 공제액', () => {
  near(B.carSaving('c1600') * 10000, 1598 * 140 * 1.3 * 334 / 365 * 0.05);
  assert.equal(run({ car: 'c2000' }).cartax.status, 'yes');
  assert.equal(run({}).cartax.status, 'no');
  assert.equal(run({ car: 'mini' }).minifuel.status, 'check');
});
test('퇴직: 비자발은 실업급여 확인 필요, 자진은 해당 없음', () => {
  const f = run({ job: 'quitForced' }), s = run({ job: 'quitSelf' });
  assert.equal(f.unemploy.status, 'check'); assert.equal(s.unemploy.status, 'no');
  assert.equal(f.retireirp.status, 'yes'); assert.equal(s.health.status, 'check');
  assert.equal(run({ job: 'moved' }).merge.status, 'yes');
});
test('청년·중장년 분기', () => {
  assert.equal(run({ age: 'a1', housing: 'rent', rent: '50', income: 'b1' }).youthrent.status, 'check');
  assert.equal(run({ age: 'a3', housing: 'rent', rent: '50', income: 'b1' }).youthrent.status, 'no');
  assert.equal(run({ age: 'a4', job: 'quitForced' }).midcareer.status, 'check');
  assert.equal(run({ age: 'a1', job: 'quitForced' }).midcareer.status, 'no');
});
test('모든 응답 조합: 정렬·필수 안내·금액 문구', () => {
  const fields = B.QUESTIONS.flatMap((q) => q.fields);
  const order = { yes: 0, check: 1, no: 2 };
  let seed = 1;
  const pick = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let t = 0; t < 1500; t++) {
    const a = {};
    for (const f of fields) a[f.key] = f.options[pick(f.options.length)][0];
    const items = B.diagnose(a);
    let prev = 0;
    for (const i of items) {
      assert.ok(order[i.status] >= prev, '정렬'); prev = order[i.status];
      if (i.status !== 'no') assert.ok(i.when && i.where && i.docs.length, i.id + ' 시기·신청처·준비물');
      const text = [i.amount, i.reason, B.summary(items).amount].join(' ');
      assert.doesNotMatch(text, /NaN|undefined|Infinity|(?<![\d,.])0\s*(만)?원/);
    }
  }
});

const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p); else files.push(relative(dir, p));
  }
})(dir);
const bad = (re, list = files) => list.filter((f) => re.test(read(f)));

test('border-radius 는 0px 만 사용', () => {
  for (const f of files.filter((f) => /\.(css|html|js)$/.test(f))) {
    for (const m of read(f).matchAll(/border(-[a-z]+)*-radius\s*:\s*([^;}"']+)/gi)) {
      assert.match(m[2].trim(), /^0(px)?(\s*!important)?$/, f + ': ' + m[0]);
    }
  }
  for (const f of ['css/app.css', 'css/print.css']) assert.match(read(f), /\*::after \{[^}]*border-radius: 0px !important/);
});
test('외부 URL 0', () => {
  assert.deepEqual(bad(new RegExp('https?:' + '//|(src|href)=["\']//|url\\(\\s*["\']?//|@imp' + 'ort', 'i')), []);
});
test('금지어 0', () => {
  const words = new RegExp(['무' + '료', '평생\\s*무', '공' + '짜', '(?<![\\d,.])0\\s*(만)?' + '원'].join('|'));
  assert.deepEqual(bad(words), []);
});
test('기준연도 라벨·정직 고지', () => {
  for (const f of ['index.html', 'checklist/print.html', 'README.md']) assert.ok(read(f).includes(B.LABEL), f);
  assert.match(read('README.md'), /최종 자격은 기관 확인/);
});
test('인쇄: A4 지정·버튼 숨김', () => {
  const css = read('css/print.css');
  assert.match(css, /@page\s*\{\s*size:\s*A4/);
  assert.match(css, /@media print[\s\S]*\.menu, button \{ display: none/);
});

console.log(`\n${pass} passed, ${fail} failed (파일 ${files.length}개 검사)`);
process.exit(fail ? 1 : 0);
