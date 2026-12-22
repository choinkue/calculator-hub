#!/usr/bin/env node
/**
 * 배포 산출물(dist/) SEO·sitemap·깨진 링크·광고 슬롯 점검. 광고를 켠 빌드에서도 통과해야 합니다.
 * 실행: node tests/seo.test.mjs [--no-monetization]
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = resolve(ROOT, process.env.OUT_DIR || 'dist');
const readJson = (p) => JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'));
const site = readJson('data/site.json');
const calcs = readJson('data/calculators.json');
const money = process.argv.includes('--no-monetization') ? {} : readJson(process.env.MONETIZATION_CONFIG || 'data/monetization.json');
const SITE_URL = (process.env.SITE_URL || site.siteUrl).replace(/\/?$/, '/');

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${String(e.message).split('\n').join('\n      ')}`); }
}

const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const files = walk(DIST).map((f) => relative(DIST, f).split('\\').join('/'));
const htmls = files.filter((f) => f.endsWith('.html'));
const html = Object.fromEntries(htmls.map((f) => [f, readFileSync(join(DIST, f), 'utf8')]));
const urlOf = (f) => SITE_URL + f.replace(/(^|\/)index\.html$/, '$1');
const meta = (h, re) => h.match(re)?.[1];
const indexable = htmls.filter((f) => !/<meta name="robots" content="noindex/.test(html[f]));

console.log('\n[SEO — 색인 대상 페이지]');
test('색인 대상은 허브 + 계산기 페이지뿐', () => {
  assert.deepEqual([...indexable].sort(), ['index.html', ...calcs.map((c) => `${c.id}/index.html`)].sort());
});
for (const [label, re, max] of [
  ['title', /<title>([^<]*)<\/title>/, 45],
  ['meta description', /<meta name="description" content="([^"]*)"/, 110]
]) {
  test(`${label}: 페이지마다 고유, ${max}자 이하`, () => {
    const values = indexable.map((f) => meta(html[f], re));
    values.forEach((v, i) => assert.ok(v && v.length >= 10 && v.length <= max, `${indexable[i]}: ${v?.length}자 ${v}`));
    assert.equal(new Set(values).size, values.length, '중복 있음');
  });
}
test('canonical·og:url 은 자기 URL, OG/Twitter 는 title·description 과 일치, og:image 파일 존재', () => {
  for (const f of indexable) {
    const h = html[f];
    assert.equal((h.match(/rel="canonical"/g) || []).length, 1, f);
    assert.equal(meta(h, /<link rel="canonical" href="([^"]*)"/), urlOf(f), f);
    assert.equal(meta(h, /property="og:url" content="([^"]*)"/), urlOf(f), f);
    const title = meta(h, /<title>([^<]*)<\/title>/);
    const desc = meta(h, /<meta name="description" content="([^"]*)"/);
    for (const k of ['property="og:title"', 'name="twitter:title"']) assert.equal(meta(h, new RegExp(`${k} content="([^"]*)"`)), title, `${f} ${k}`);
    for (const k of ['property="og:description"', 'name="twitter:description"']) assert.equal(meta(h, new RegExp(`${k} content="([^"]*)"`)), desc, `${f} ${k}`);
    const img = meta(h, /property="og:image" content="([^"]*)"/);
    assert.ok(img.startsWith(SITE_URL) && files.includes(img.slice(SITE_URL.length)), `${f} og:image`);
  }
});

console.log('\n[sitemap.xml · robots.txt]');
test('sitemap 의 URL 집합 = 색인 대상 페이지의 canonical 집합', () => {
  const locs = [...readFileSync(join(DIST, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual([...locs].sort(), indexable.map(urlOf).sort());
});
test('robots.txt 는 전체 허용 + sitemap 절대 URL', () => {
  const r = readFileSync(join(DIST, 'robots.txt'), 'utf8');
  assert.match(r, /User-agent: \*\nAllow: \//);
  assert.doesNotMatch(r, /^Disallow:/m);
  assert.ok(r.includes(`Sitemap: ${SITE_URL}sitemap.xml`));
});

console.log('\n[깨진 링크 — 모든 HTML 의 href·src·data-widget]');
test('내부 링크·자산·앵커가 모두 존재', () => {
  const broken = [];
  let checked = 0;
  for (const f of htmls) {
    for (const m of html[f].matchAll(/\s(?:href|src|data-src|data-widget|data-route)="([^"]*)"/g)) {
      const u = new URL(m[1].replace(/&amp;/g, '&'), f === '404.html' ? SITE_URL : urlOf(f));
      if (!u.href.startsWith(SITE_URL)) continue;
      checked++;
      let p = decodeURIComponent(u.pathname.slice(new URL(SITE_URL).pathname.length));
      if (p === '' || p.endsWith('/')) p += 'index.html';
      if (!files.includes(p)) { broken.push(`${f}: ${m[1]}`); continue; }
      const hash = u.hash.slice(1);
      // #<계산기 id>·#home 은 허브의 해시 라우팅, 그 밖의 앵커는 대상 문서에 id 가 있어야 한다.
      const route = p === 'index.html' && (hash === 'home' || calcs.some((c) => c.id === hash));
      if (hash && !route && !html[p]?.includes(`id="${hash}"`)) broken.push(`${f}: ${m[1]} (앵커 없음)`);
    }
  }
  assert.ok(checked > 100, `검사한 링크 ${checked}`);
  assert.deepEqual(broken, []);
});

console.log('\n[내부링크 — 함께 많이 쓰는 계산기]');
test('계산기 페이지마다 자기 자신·중복 없이 4개, 모든 계산기가 1개 이상에서 링크됨', () => {
  const inbound = new Set();
  for (const c of calcs) {
    const h = html[`${c.id}/index.html`];
    const block = h.match(/<nav class="block related"[\s\S]*?<\/nav>/)?.[0];
    assert.ok(block?.includes('함께 많이 쓰는 계산기'), c.id);
    const ids = [...block.matchAll(/href="\.\.\/([a-z-]+)\/"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, 4, `${c.id}: ${ids}`);
    assert.ok(!ids.includes(c.id), c.id);
    ids.forEach((i) => inbound.add(i));
  }
  assert.equal(inbound.size, calcs.length);
});

console.log('\n[광고·제휴 슬롯]');
const all = htmls.map((f) => html[f]).join('\n');
if (!money.adsense?.enabled) {
  test('애드센스 꺼짐: 광고 코드·ID·빈 박스·ads.txt 0건', () => {
    assert.doesNotMatch(all, /adsbygoogle|googlesyndication|ca-pub-|class="ad-slot|data-ad-/);
    assert.ok(!existsSync(join(DIST, 'ads.txt')));
  });
} else {
  test('애드센스 켜짐: 설정한 게시자 ID 만 쓰고 ads.txt 생성', () => {
    const id = money.adsense.publisherId;
    assert.deepEqual([...new Set(all.match(/ca-pub-\d+/g))], [id]);
    assert.ok(readFileSync(join(DIST, 'ads.txt'), 'utf8').includes(id.slice(3)));
  });
}
if (!money.affiliate?.enabled) {
  test('제휴 꺼짐: 제휴 박스·sponsored 링크 0건', () => {
    assert.doesNotMatch(all, /class="block affiliate|rel="sponsored/);
  });
} else {
  test('제휴 켜짐: 모든 제휴 박스에 고지 문구, 링크는 rel=sponsored', () => {
    for (const box of all.match(/<aside class="block affiliate"[\s\S]*?<\/aside>/g) || []) {
      assert.ok(box.includes('class="disclosure"'));
      assert.equal((box.match(/<a /g) || []).length, (box.match(/rel="sponsored nofollow noopener"/g) || []).length);
    }
  });
}

console.log(`\nSEO 점검: ${passed} 통과, ${failures.length} 실패`);
if (failures.length) { console.log('실패: ' + failures.join(' | ')); process.exit(1); }
