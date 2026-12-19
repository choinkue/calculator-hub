#!/usr/bin/env node
/**
 * 정적 산출물 검증 (브라우저 불필요) — dist/ 의 SEO·GEO·정책 요건을 점검합니다.
 * 실행: npm run build && npm run test:static
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const site = JSON.parse(readFileSync(join(ROOT, 'data/site.json'), 'utf8'));
const calcs = JSON.parse(readFileSync(join(ROOT, 'data/calculators.json'), 'utf8'));
const SITE_URL = (process.env.SITE_URL || site.siteUrl).replace(/\/?$/, '/');
const read = (p) => readFileSync(join(DIST, p), 'utf8');

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${String(e.message).split('\n').join('\n      ')}`); }
}

const IDS = ['gold-tax', 'tax-saver', 'us-stock-tax', 'health-checkup', 'medical-cost', 'hira-price'];
const WIDGET_URLS = {
  'gold-tax': 'https://choinkue.github.io/gold-tax-widget/widget.html',
  'tax-saver': 'https://choinkue.github.io/tax-saver-widget/widget.html',
  'us-stock-tax': 'https://choinkue.github.io/us-stock-tax-widget/widget.html',
  'health-checkup': 'https://choinkue.github.io/health-checkup-widget/widget.html',
  'medical-cost': 'https://choinkue.github.io/medical-cost-widget/widget.html',
  'hira-price': 'https://choinkue.github.io/hira-price-widget/'
};
const pages = ['index.html', ...IDS.map((i) => `${i}/index.html`)];
const BANNED = /쿠팡|제휴|파트너스|대가성|affiliate|sponsored|rel="sponsored"|표시광고법|광고\s*수수료/i;

function ldBlocks(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}
const graph = (html) => ldBlocks(html).flatMap((b) => b['@graph'] || [b]);
const textOf = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim();

console.log('\n[데이터]');
test('계산기 6종, 위젯 URL이 요구 사양과 일치', () => {
  assert.deepEqual(calcs.map((c) => c.id), IDS);
  for (const c of calcs) assert.equal(c.widget.url, WIDGET_URLS[c.id], c.id);
});
test('카테고리 분포: 투자·절세 3 / 건강·의료비 3', () => {
  assert.equal(calcs.filter((c) => c.category === 'invest').length, 3);
  assert.equal(calcs.filter((c) => c.category === 'health').length, 3);
});
test('hira-price 는 준비중 상태, 나머지 5종은 live', () => {
  assert.equal(calcs.find((c) => c.id === 'hira-price').widget.status, 'preparing');
  assert.equal(calcs.filter((c) => c.widget.status === 'live').length, 5);
});
test('affiliates.json 등 제휴 설정이 존재하지 않음', () => {
  assert.equal(existsSync(join(ROOT, 'config')), false, 'config/ 디렉터리가 있으면 안 됨');
  assert.equal(existsSync(join(ROOT, 'data/affiliates.json')), false);
});

console.log('\n[robots.txt]');
const robots = read('robots.txt');
test('User-agent: * 와 Allow: / 포함, 빈 Disallow 외 차단 없음', () => {
  assert.match(robots, /User-agent: \*\nAllow: \//);
  const dis = robots.split('\n').filter((l) => /^Disallow:/i.test(l.trim()));
  assert.deepEqual(dis, [], `Disallow 발견: ${dis.join(', ')}`);
});
test('주요 검색·AI 크롤러를 명시적으로 허용', () => {
  for (const bot of ['Googlebot', 'Bingbot', 'Yeti', 'Daumoa', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'anthropic-ai', 'Google-Extended', 'PerplexityBot', 'Perplexity-User', 'CCBot', 'Applebot-Extended', 'Amazonbot', 'meta-externalagent', 'cohere-ai', 'Bytespider']) {
    assert.ok(robots.includes(`User-agent: ${bot}\n`), `${bot} 누락`);
  }
  // 각 User-agent 그룹은 Allow: / 로 끝나야 함
  for (const grp of robots.split(/\n\n+/).filter((g) => /^User-agent:/m.test(g))) {
    assert.match(grp, /\nAllow: \/\s*$/, `그룹에 Allow 없음:\n${grp}`);
  }
});
test('Sitemap 지시자가 절대 URL', () => {
  assert.ok(robots.includes(`Sitemap: ${SITE_URL}sitemap.xml`));
});

console.log('\n[sitemap.xml]');
const sitemap = read('sitemap.xml');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
test('XML 형식과 루트 urlset', () => {
  assert.match(sitemap, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  assert.match(sitemap, /<\/urlset>\s*$/);
});
test('허브 + live 계산기 5종 수록, 준비중(hira-price)은 제외', () => {
  assert.deepEqual(locs, [SITE_URL, ...IDS.filter((i) => i !== 'hira-price').map((i) => `${SITE_URL}${i}/`)]);
});
test('모든 loc 이 dist 안의 실제 파일로 대응', () => {
  for (const l of locs) {
    const rel = l.slice(SITE_URL.length);
    assert.ok(existsSync(join(DIST, rel, 'index.html')), `${l} → 파일 없음`);
  }
});
test('lastmod 가 YYYY-MM-DD', () => {
  for (const m of sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) assert.match(m[1], /^\d{4}-\d{2}-\d{2}$/);
});

console.log('\n[llms.txt / llms-full.txt]');
const llms = read('llms.txt');
const llmsFull = read('llms-full.txt');
test('llms.txt 구조: H1 + 요약(blockquote) + H2 섹션', () => {
  assert.match(llms, /^# 계산기 허브\n\n> .+/);
  for (const h of ['## 투자·절세 계산기', '## 건강·의료비 계산기', '## 블로그 출처', '## Optional']) assert.ok(llms.includes(h), h);
});
test('6종 계산기 각각의 이름·URL·요약·공식·질문 예시·블로그 출처 포함', () => {
  for (const c of calcs) {
    assert.ok(llms.includes(`### [${c.title}](${SITE_URL}${c.id}/)`), `${c.id} 제목/URL`);
    assert.ok(llms.includes(c.summary), `${c.id} 요약`);
    for (const f of c.formula) assert.ok(llms.includes(f), `${c.id} 공식`);
    for (const q of c.questions) assert.ok(llms.includes(q), `${c.id} 질문 예시`);
    assert.ok(llms.includes(c.cta.url), `${c.id} 블로그 출처`);
    assert.ok(llms.includes(`${SITE_URL}#${c.id}`), `${c.id} 허브 해시 URL`);
  }
  assert.ok(llms.includes('https://invest-join.tistory.com') && llms.includes('https://health-liver.tistory.com'));
});
test('hira-price 는 llms.txt 에 "공개 준비 중"으로 명시', () => {
  const sec = llms.split('### ').find((s) => s.includes('내과 비급여 시세 비교'));
  assert.match(sec, /상태: 공개 준비 중/);
});
test('llms-full.txt 에 모든 FAQ 질문·답변 포함', () => {
  for (const c of calcs) for (const f of c.faq) { assert.ok(llmsFull.includes(f.q), f.q); assert.ok(llmsFull.includes(f.a), f.a.slice(0, 20)); }
});
test('llms 파일의 링크는 허용된 호스트만', () => {
  const allowed = new Set(['choinkue.github.io', 'invest-join.tistory.com', 'health-liver.tistory.com']);
  for (const m of (llms + llmsFull).matchAll(/https?:\/\/([^/\s)]+)/g)) assert.ok(allowed.has(m[1]), `허용되지 않은 호스트: ${m[1]}`);
});

console.log('\n[HTML · 메타 · JSON-LD]');
for (const p of pages) {
  const html = read(p);
  const isHub = p === 'index.html';
  const id = isHub ? null : p.split('/')[0];
  const c = calcs.find((x) => x.id === id);
  test(`${p}: lang/viewport/title/description/canonical/OG`, () => {
    assert.match(html, /<html lang="ko"/);
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1/);
    assert.match(html, /<title>[^<]{10,}<\/title>/);
    assert.match(html, /<meta name="description" content="[^"]{40,}"/);
    const canon = isHub ? SITE_URL : `${SITE_URL}${id}/`;
    assert.ok(html.includes(`<link rel="canonical" href="${canon}">`), 'canonical');
    for (const k of ['og:title', 'og:description', 'og:url', 'og:image']) assert.ok(html.includes(`property="${k}"`), k);
    assert.ok(html.includes('name="twitter:card"'));
  });
  test(`${p}: h1 은 정확히 1개`, () => {
    assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
  });
  test(`${p}: robots meta (${isHub || c.widget.status === 'live' ? 'index' : 'noindex'})`, () => {
    const live = isHub || c.widget.status === 'live';
    assert.match(html, live ? /<meta name="robots" content="index,follow/ : /<meta name="robots" content="noindex,follow"/);
  });
  test(`${p}: JSON-LD 파싱 + WebApplication + FAQPage`, () => {
    const g = graph(html);
    const types = g.map((n) => n['@type']);
    assert.ok(types.includes('WebApplication'), 'WebApplication');
    assert.ok(types.includes('FAQPage'), 'FAQPage');
    const app = g.find((n) => n['@type'] === 'WebApplication');
    assert.equal(app.isAccessibleForFree, true);
    assert.ok(app.applicationCategory && app.operatingSystem && app.offers && app.name && app.url);
    if (!isHub) {
      assert.ok(types.includes('BreadcrumbList'));
      assert.equal(app.url, `${SITE_URL}${id}/`);
    } else {
      assert.ok(types.includes('WebSite') && types.includes('ItemList'));
      assert.equal(g.find((n) => n['@type'] === 'ItemList').numberOfItems, 6);
    }
  });
  test(`${p}: FAQPage 질문·답변이 화면에 보이는 FAQ 와 1:1 일치`, () => {
    const faq = graph(html).find((n) => n['@type'] === 'FAQPage');
    const scope = isHub ? html : html;
    const vis = [...scope.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>\s*<\/details>/g)].map((m) => [textOf(m[1]), textOf(m[2])]);
    if (isHub) {
      // 허브: 허브 FAQ 4개(JSON-LD)는 home-view 의 details 앞부분과 일치
      const hubVis = vis.slice(0, faq.mainEntity.length);
      assert.deepEqual(hubVis, faq.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]));
    } else {
      assert.deepEqual(vis, faq.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]));
      assert.equal(vis.length, c.faq.length);
    }
  });
  test(`${p}: 제휴·쿠팡·대가성 문구 / sponsored 링크 없음`, () => {
    assert.doesNotMatch(html, BANNED);
  });
}

test('허브 HTML 에 6개 패널·6개 카드·FAQ 아코디언이 정적으로 존재(JS 없이도 크롤 가능)', () => {
  const html = read('index.html');
  for (const id of IDS) {
    assert.ok(html.includes(`id="panel-${id}"`), `panel-${id}`);
    assert.ok(html.includes(`href="${id}/" data-route="#${id}" data-card="${id}"`), `card → 실제 페이지 링크 + data-route #${id}`);
  }
  const total = (html.match(/<details>/g) || []).length;
  assert.equal(total, 4 + calcs.reduce((n, c) => n + c.faq.length, 0));
});
test('각 패널에 YMYL 면책(role=note), CTA(블로그 내부 링크), FAQ, 계산 방식이 있음', () => {
  const html = read('index.html');
  for (const c of calcs) {
    const start = html.indexOf(`id="panel-${c.id}"`);
    const end = html.indexOf('</article>', start);
    const panel = html.slice(start, end);
    assert.ok(/class="block disclaimer (finance|health)" role="note"/.test(panel), `${c.id} 면책`);
    assert.ok(panel.includes(`class="btn btn-primary cta-main" href="${c.cta.url}"`), `${c.id} CTA`);
    assert.ok(panel.includes('class="block faq"') && panel.includes('class="block how"'), `${c.id} FAQ/공식`);
    assert.ok(panel.includes(c.category === 'health' ? '의료·건강 정보 안내' : '투자·세금 정보 안내'), `${c.id} 면책 종류`);
    assert.ok(panel.includes('119') === (c.category === 'health'), `${c.id} 응급 안내는 건강 계열에만`);
  }
});

console.log('\n[링크 무결성]');
test('외부 링크는 두 블로그·위젯 호스트만, 블로그 링크는 target=_blank + rel=noopener', () => {
  const allowed = new Set(['choinkue.github.io', 'invest-join.tistory.com', 'health-liver.tistory.com']);
  for (const p of pages) {
    const html = read(p);
    for (const m of html.matchAll(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>/g)) {
      const host = new URL(m[1]).host;
      assert.ok(allowed.has(host), `${p}: 허용되지 않은 외부 링크 ${m[1]}`);
      if (host.endsWith('tistory.com')) assert.ok(/target="_blank" rel="noopener"/.test(m[0]), `${p}: rel 누락 ${m[1]}`);
      assert.ok(!/nofollow|sponsored|ugc/.test(m[0]), `${p}: nofollow/sponsored 금지 ${m[1]}`);
    }
  }
});
test('각 계산기 CTA 블로그가 분류와 일치(투자→invest-join, 건강→health-liver)', () => {
  for (const c of calcs) {
    const want = c.category === 'health' ? 'health-liver.tistory.com' : 'invest-join.tistory.com';
    for (const u of [c.cta.url, ...c.cta.more.map((m) => m.url)]) assert.equal(new URL(u).host, want, `${c.id}: ${u}`);
  }
});
test('내부 상대 링크·자산이 모두 dist 에 존재', () => {
  for (const p of pages) {
    const html = read(p);
    const base = p === 'index.html' ? '' : '../';
    for (const m of html.matchAll(/(?:href|src)="((?:\.\.\/)?(?:assets|llms|sitemap|[a-z-]+\/)[^"#]*)"/g)) {
      const rel = m[1].replace(/^\.\.\//, '');
      if (/^https?:/.test(rel)) continue;
      const target = rel.endsWith('/') ? join(rel, 'index.html') : rel;
      assert.ok(existsSync(join(DIST, target)), `${p}: ${m[1]} 없음`);
    }
    void base;
  }
});
test('.nojekyll·404.html·og.png·favicon 존재', () => {
  for (const f of ['.nojekyll', '404.html', 'assets/og.png', 'assets/favicon.svg', 'assets/css/styles.css', 'assets/js/app.js']) assert.ok(existsSync(join(DIST, f)), f);
});

console.log('\n[배포 워크플로]');
test('.github/workflows/pages.yml: Pages 배포 구성', () => {
  const y = readFileSync(join(ROOT, '.github/workflows/pages.yml'), 'utf8');
  for (const k of ['actions/configure-pages', 'actions/upload-pages-artifact', 'actions/deploy-pages', 'pages: write', 'id-token: write', 'npm test', 'path: dist']) assert.ok(y.includes(k), k);
});

console.log(`\n정적 검증: ${passed} 통과, ${failures.length} 실패`);
if (failures.length) { console.log('실패: ' + failures.join(' | ')); process.exit(1); }
