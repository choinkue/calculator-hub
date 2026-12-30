#!/usr/bin/env node
/**
 * 정적 산출물 검증 (브라우저 불필요) — dist/ 의 SEO·GEO·정책·4060 개편 요건을 점검합니다.
 * 실행: npm run build && npm run test:static
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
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

const TAX = ['tax-saver', 'us-stock-tax', 'gold-tax', 'gift-tax', 'year-end-tax', 'irp-withdraw'];
const EXTERNAL = ['tax-saver', 'us-stock-tax', 'gold-tax'];
const MONEY = ['salary', 'loan', 'basic-pension', 'jeonse-loan', 'severance-pay', 'unemployment-benefit', 'nhis-continued'];
const IDS = [...TAX, ...MONEY];
const LOCAL = ['gift-tax', 'salary', 'loan', 'basic-pension', 'jeonse-loan', 'year-end-tax', 'severance-pay', 'unemployment-benefit', 'nhis-continued', 'irp-withdraw'];
const REMOVED = ['health-checkup', 'medical-cost', 'hira-price', 'text-counter', 'image-tools'];
const WIDGET_URLS = {
  'tax-saver': 'https://choinkue.github.io/tax-saver-widget/widget.html',
  'us-stock-tax': 'https://choinkue.github.io/us-stock-tax-widget/widget.html',
  'gold-tax': 'https://choinkue.github.io/gold-tax-widget/widget.html'
};
const pages = ['index.html', ...IDS.map((i) => `${i}/index.html`)];
const BANNED = /쿠팡|제휴|파트너스|대가성|affiliate|sponsored|rel="sponsored"|표시광고법|광고\s*수수료/i;
// 2026-12-20 개편으로 허브에서 완전히 분리한 주제(내과·건강 블로그 / 문서·이미지 도구) — 노출 0건이어야 한다.
const REMOVED_TOPIC = /내과|건강노트|health-liver|health-checkup|medical-cost|hira-price|text-counter|image-tools|글자수|원고지|이미지\s*(압축|변환|리사이즈|용량)|이미지 도구/;
const ALLOWED_HOSTS = new Set(['choinkue.github.io', 'www.youtube.com']);
const CHANNEL_URL = 'https://www.youtube.com/@moneylab4050';

function ldBlocks(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}
const graph = (html) => ldBlocks(html).flatMap((b) => b['@graph'] || [b]);
const textOf = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim();

console.log('\n[데이터]');
test('계산기 13종(세금·절세 6 + 월급·연금·대출 7), 외부 위젯 3종 URL 유지, 자체 위젯 10종은 이 저장소 정적 자산', () => {
  assert.deepEqual(calcs.map((c) => c.id), IDS);
  for (const c of calcs) {
    if (LOCAL.includes(c.id)) {
      assert.equal(c.widget.local, true, c.id);
      assert.equal(c.widget.path, `assets/tools/${c.id}/widget.html`);
      assert.equal(c.widget.url, `${SITE_URL}${c.widget.path}`);
      assert.ok(existsSync(join(ROOT, c.widget.path)), `${c.widget.path} 원본 없음`);
    } else assert.equal(c.widget.url, WIDGET_URLS[c.id], c.id);
  }
});
test('카테고리: 세금·절세 6 / 월급·연금·대출 7, 허브 분류 정의도 2개', () => {
  assert.deepEqual(calcs.filter((c) => c.category === 'tax').map((c) => c.id), TAX);
  assert.deepEqual(calcs.filter((c) => c.category === 'money').map((c) => c.id), MONEY);
  assert.deepEqual(site.categories.map((c) => c.label), ['세금·절세', '월급·연금·대출']);
  assert.deepEqual(Object.keys(site.blogs), ['invest']);
  assert.deepEqual(Object.keys(site.disclaimers), ['finance']);
});
test('13종 모두 live, 투자·세금(FinanceApplication)·금융 면책만 존재', () => {
  for (const c of calcs) {
    assert.equal(c.widget.status, 'live', c.id);
    assert.equal(c.blog, 'invest', c.id);
    assert.equal(c.appCategory, 'FinanceApplication', c.id);
    assert.equal(c.disclaimerKind, 'finance', c.id);
  }
});
test('13종 모두 4060 안내(추천 대상·쉬운 설명)와 기준일(2026·2027년)·FAQ 5개 이상·공식·질문·관련 계산기 보유', () => {
  for (const c of calcs) {
    assert.ok(c.forWho.length >= 8 && c.forWho.length <= 24, `${c.id} forWho`);
    assert.ok(c.plain.length >= 10, `${c.id} plain`);
    assert.match(c.asOf, /202[67]년/, `${c.id} 기준일`);
    assert.ok(c.faq.length >= 5 && c.formula.length >= 4 && c.questions.length >= 4, c.id);
    for (const r of c.related) assert.ok(IDS.includes(r), `${c.id} related ${r}`);
  }
  assert.match(calcs.find((c) => c.id === 'salary').asOf, /10%.*7\.19%.*13\.9%.*0\.9%/);
});
test('허브에서 분리한 주제(내과·글자수·이미지 도구)가 data/*.json 에 없음', () => {
  const raw = readFileSync(join(ROOT, 'data/calculators.json'), 'utf8') + readFileSync(join(ROOT, 'data/site.json'), 'utf8');
  assert.doesNotMatch(raw, REMOVED_TOPIC);
  assert.equal(site.blogs.health, undefined);
});
test('광고·제휴 설정은 data/monetization.json 한 곳뿐(이 검증은 끈 빌드 기준)', () => {
  assert.equal(existsSync(join(ROOT, 'config')), false, 'config/ 디렉터리가 있으면 안 됨');
  assert.equal(existsSync(join(ROOT, 'data/affiliates.json')), false);
});
test('분리한 도구 5종의 자체 위젯 자산(text-counter·image-tools)은 저장소·dist 에 없음', () => {
  for (const p of ['assets/tools/text-counter', 'assets/tools/image-tools', 'assets/tools/lib/text-counter.js', 'assets/tools/lib/image-tools.js', 'dist/assets/tools/text-counter', 'dist/assets/tools/image-tools']) {
    assert.equal(existsSync(join(ROOT, p)), false, p);
  }
});

console.log('\n[분리된 기존 경로 — 깨지지 않는 안내 페이지]');
for (const id of REMOVED) {
  test(`/${id}/: 안내 페이지만 존재(noindex·canonical 허브·홈 링크), 분리 주제 문구 없음`, () => {
    const html = read(`${id}/index.html`);
    assert.match(html, /<meta name="robots" content="noindex,follow">/);
    assert.ok(html.includes(`<link rel="canonical" href="${SITE_URL}">`));
    assert.match(html, /이 페이지는 더 이상 제공되지 않아요/);
    assert.ok(html.includes(`href="${SITE_URL}"`), '허브 홈 링크');
    assert.doesNotMatch(html, REMOVED_TOPIC);
    assert.equal(existsSync(join(DIST, `assets/tools/${id}`)), false, `dist 위젯 자산 잔존 ${id}`);
  });
}
test('404.html 도 새 정체성의 안내 페이지(찾는 페이지가 없어요 + 허브 링크)', () => {
  const html = read('404.html');
  assert.match(html, /찾는 페이지가 없어요/);
  assert.ok(html.includes(`href="${SITE_URL}"`));
  assert.doesNotMatch(html, REMOVED_TOPIC);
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
test('허브 + 계산기 13종만 수록, 분리한 5개 경로는 제외', () => {
  assert.deepEqual(locs, [SITE_URL, ...IDS.map((i) => `${SITE_URL}${i}/`)]);
  for (const id of REMOVED) assert.ok(!sitemap.includes(`${id}/`), id);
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
test('llms.txt 구조: H1 + 요약(blockquote) + H2 섹션(세금·절세 / 월급·대출 / 행정머니 채널 / Optional)', () => {
  assert.match(llms, /^# 계산기 허브\n\n> .+/);
  for (const h of ['## 세금·절세 계산기', '## 월급·연금·대출 계산기', '## 행정머니 채널', '## Optional']) assert.ok(llms.includes(h), h);
  assert.ok(!llms.includes('건강·의료비'));
});
test('13종 계산기 각각의 이름·URL·요약·추천 대상·공식·질문 예시·함께 쓰면 좋은 계산기 포함', () => {
  for (const c of calcs) {
    assert.ok(llms.includes(`### [${c.title}](${SITE_URL}${c.id}/)`), `${c.id} 제목/URL`);
    assert.ok(llms.includes(c.summary), `${c.id} 요약`);
    assert.ok(llms.includes(c.forWho), `${c.id} 추천 대상`);
    for (const f of c.formula) assert.ok(llms.includes(f), `${c.id} 공식`);
    for (const q of c.questions) assert.ok(llms.includes(q), `${c.id} 질문 예시`);
    for (const r of c.related) assert.ok(llms.includes(`(${SITE_URL}${r}/)`), `${c.id} 함께 쓰면 좋은 계산기 ${r}`);
    assert.ok(llms.includes(`${SITE_URL}#${c.id}`), `${c.id} 허브 해시 URL`);
  }
  assert.ok(llms.includes(CHANNEL_URL));
});
test('llms-full.txt 에 모든 FAQ 질문·답변 포함', () => {
  for (const c of calcs) for (const f of c.faq) { assert.ok(llmsFull.includes(f.q), f.q); assert.ok(llmsFull.includes(f.a), f.a.slice(0, 20)); }
});
test('llms 파일의 링크는 허용된 호스트만(위젯·행정머니)', () => {
  for (const m of (llms + llmsFull).matchAll(/https?:\/\/([^/\s)]+)/g)) assert.ok(ALLOWED_HOSTS.has(m[1]), `허용되지 않은 호스트: ${m[1]}`);
});
test('llms.txt·llms-full.txt·robots.txt·sitemap.xml·404 에 분리 주제 노출 0건', () => {
  for (const [name, body] of [['llms.txt', llms], ['llms-full.txt', llmsFull], ['robots.txt', robots], ['sitemap.xml', sitemap], ['404.html', read('404.html')]]) {
    assert.doesNotMatch(body, REMOVED_TOPIC, name);
    for (const id of REMOVED) assert.ok(!body.includes(id), `${name} 에 ${id}`);
  }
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
  test(`${p}: robots meta index,follow`, () => {
    assert.match(html, /<meta name="robots" content="index,follow,max-image-preview:large">/);
  });
  test(`${p}: JSON-LD 파싱 + WebApplication + FAQPage`, () => {
    const g = graph(html);
    const types = g.map((n) => n['@type']);
    assert.ok(types.includes('WebApplication'), 'WebApplication');
    assert.ok(types.includes('FAQPage'), 'FAQPage');
    const app = g.find((n) => n['@type'] === 'WebApplication');
    assert.equal(app.isAccessibleForFree, true);
    assert.equal(app.applicationCategory, 'FinanceApplication');
    assert.ok(app.applicationCategory && app.operatingSystem && app.offers && app.name && app.url);
    if (!isHub) {
      assert.ok(types.includes('BreadcrumbList'));
      assert.equal(app.url, `${SITE_URL}${id}/`);
    } else {
      assert.ok(types.includes('WebSite') && types.includes('ItemList'));
      assert.equal(g.find((n) => n['@type'] === 'ItemList').numberOfItems, calcs.length);
      const pubs = [].concat(app.publisher);
      assert.equal(pubs.length, 1);
      assert.equal(pubs[0].name, '행정머니');
    }
  });
  test(`${p}: FAQPage 질문·답변이 화면에 보이는 FAQ 와 1:1 일치`, () => {
    const faq = graph(html).find((n) => n['@type'] === 'FAQPage');
    const vis = [...html.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>\s*<\/details>/g)].map((m) => [textOf(m[1]), textOf(m[2])]);
    if (isHub) {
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
  test(`${p}: 분리 주제(내과·건강노트·글자수·이미지) 노출 0건`, () => {
    assert.doesNotMatch(html, REMOVED_TOPIC);
  });
}
test('허브 HTML 에 13개 패널·13개 카드·추천 대상·사용 3단계·FAQ 아코디언이 정적으로 존재(JS 없이도 크롤 가능)', () => {
  const html = read('index.html');
  for (const id of IDS) {
    assert.ok(html.includes(`id="panel-${id}"`), `panel-${id}`);
    assert.ok(html.includes(`href="${id}/" data-route="#${id}" data-card="${id}"`), `card → 실제 페이지 링크 + data-route #${id}`);
  }
  assert.equal((html.match(/<li data-cat="/g) || []).length, 13);
  for (const c of calcs) assert.ok(html.includes(`<b>누가</b> ${c.forWho.replace(/&/g, '&amp;')}`), `${c.id} 추천 대상`);
  for (const s of ['계산기 고르기', '숫자 입력', '결과 바로 확인']) assert.ok(html.includes(s), s);
  assert.equal((html.match(/<details>/g) || []).length, 4 + calcs.reduce((n, c) => n + c.faq.length, 0));
  assert.ok(!html.includes('data-tab='), '카테고리 탭 없음(단순한 13종 목록)');
});
test('허브 홈: 제목·부제·신뢰 배지·기준 안내가 있고 외부 링크는 행정머니 유튜브·퇴직 시뮬레이터뿐', () => {
  const html = read('index.html');
  for (const t of ['투자·세금·노후자금 실수령액 계산기', '숫자만 넣으면 바로 계산됩니다', '회원가입 없음', '내 브라우저에만 저장', '2026·2027년 기준 표시', site.lawBasis]) assert.ok(html.includes(t), t);
  const home = html.slice(html.indexOf('id="home-view"'), html.indexOf('id="calc-view"'));
  const external = [...home.matchAll(/href="(https:\/\/[^"]+)"/g)].map((m) => new URL(m[1])).filter((u) => !u.href.startsWith(SITE_URL));
  assert.ok(external.length >= 1);
  for (const u of external) assert.ok(u.host === 'www.youtube.com' || u.host === 'choinkue.github.io', u.href);
  assert.ok(external.some((u) => u.href === CHANNEL_URL), '유튜브 채널 링크');
  assert.doesNotMatch(home, /invest-join|tistory/i);
  assert.doesNotMatch(home, /health-liver|내과|건강노트/);
});
test('각 패널에 금융 면책(role=note), FAQ, 계산 방식, 쉬운 설명이 있음(구 블로그 CTA 없음)', () => {
  const html = read('index.html');
  for (const c of calcs) {
    const start = html.indexOf(`id="panel-${c.id}"`);
    const end = html.indexOf('</article>', start);
    const panel = html.slice(start, end);
    assert.ok(panel.includes('class="block disclaimer finance" role="note"'), `${c.id} 면책`);
    assert.ok(!panel.includes('class="block cta"'), `${c.id} 구 블로그 CTA 없음`);
    assert.doesNotMatch(panel, /tistory/i, `${c.id} 구 티스토리 링크 없음`);
    assert.ok(panel.includes('class="block faq"') && panel.includes('class="block how"'), `${c.id} FAQ/공식`);
    assert.ok(panel.includes('투자·세금 정보 안내'), `${c.id} 면책 종류`);
    assert.ok(panel.includes('이런 분께 추천해요'), `${c.id} 추천 대상`);
    assert.ok(panel.includes(c.plain.replace(/&/g, '&amp;')), `${c.id} 쉬운 설명`);
    assert.ok(!panel.includes('119'), `${c.id} 응급 안내 없음(의료 아님)`);
  }
});

test('허브 대표 3종: 빠른 예시 아래·많이 찾는 순서 위, 퇴직(외부 새 창)·증여세·기초연금 순서', () => {
  const html = read('index.html');
  const at = (s) => html.indexOf(s);
  assert.ok(at('class="quick-start"') < at('id="featured"') && at('id="featured"') < at('class="popular"') && at('class="popular"') < at('data-grid="tax"'));
  const block = html.slice(at('id="featured"'), at('id="recent"'));
  assert.ok(block.includes('<a class="card card-feat" href="https://choinkue.github.io/retire-sim-2027/" target="_blank" rel="noopener noreferrer" data-partner>'));
  assert.deepEqual([...block.matchAll(/data-card="([a-z-]+)"/g)].map((m) => m[1]), ['gift-tax', 'basic-pension']);
  assert.equal((block.match(/class="card-for"/g) || []).length, 3);
  assert.equal((block.match(/class="pv-v"/g) || []).length, 3);
});
test('옛 브랜드(투자탐험가·자칭 공식 계산기)가 dist 어디에도 없음', () => {
  for (const f of readdirSync(DIST, { recursive: true }).map(String).filter((x) => /\.(html|txt|js|json|xml|css)$/.test(x))) {
    assert.doesNotMatch(read(f), /투자탐험가|공식 계산기/, f);
  }
});
test('OG 이미지: alt 문구가 새 문구 하나로 통일(옛 문구·금지어 0건)이고 og.png 는 1200×630', () => {
  const ALT = '행정머니 계산기 허브 — 연봉·세금·연금·대출·증여세 간편 계산기 13종';
  const htmls = readdirSync(DIST, { recursive: true }).map(String).filter((f) => f.endsWith('.html'));
  let checked = 0;
  for (const f of htmls) {
    const h = read(f);
    if (!h.includes('property="og:image"')) continue; // iframe 위젯 등 OG 메타가 없는 조각
    checked++;
    for (const k of ['property="og:image:alt"', 'name="twitter:image:alt"']) {
      const m = h.match(new RegExp(`<meta ${k} content="([^"]*)"`));
      assert.ok(m, `${f} ${k}`);
      assert.equal(m[1], ALT, `${f} ${k}`);
      assert.doesNotMatch(m[1], /투자탐험가|공식|4060|1분|7종/, `${f} ${k}`);
    }
  }
  assert.ok(checked >= pages.length, `og:image 있는 HTML ${checked}개`);
  const png = readFileSync(join(DIST, 'assets/og.png'));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});

console.log('\n[referrer · postMessage 출처]');
test('dist 의 모든 HTML(허브·계산기·안내·404·위젯)에 referrer 메타가 1개씩', () => {
  const htmls = readdirSync(DIST, { recursive: true }).map(String).filter((f) => f.endsWith('.html'));
  assert.ok(htmls.length >= pages.length + REMOVED.length + 1 + LOCAL.length, `HTML ${htmls.length}개`);
  for (const f of htmls) {
    // 검색엔진 소유 확인 파일처럼 <head> 가 없는 파일은 제외
    const html = read(f);
    if (!html.includes('<head>')) continue;
    assert.equal((html.match(/<meta name="referrer" content="strict-origin-when-cross-origin">/g) || []).length, 1, f);
  }
});
test('postMessage 는 targetOrigin 에 * 를 쓰지 않고, 수신부는 origin 을 검사', () => {
  const src = (p) => readFileSync(join(ROOT, p), 'utf8');
  for (const f of ['assets/js/app.js', 'assets/tools/lib/complete.js', 'assets/tools/lib/frame-height.js', 'assets/tools/lib/friendly.js']) {
    assert.doesNotMatch(src(f), /['"]\*['"]/, f);
  }
  for (const f of ['assets/js/app.js', 'assets/tools/lib/friendly.js']) assert.match(src(f), /\be\.origin\b/, f);
});

console.log('\n[분석 · CSP · 추천]');
test('허브+13종 모두 analytics.js 를 app.js 앞에서 로드, CSP 존재, 분석 도메인·ID 없음', () => {
  for (const p of pages) {
    const html = read(p);
    assert.ok(html.indexOf('assets/js/analytics.js') > 0 && html.indexOf('assets/js/analytics.js') < html.indexOf('assets/js/app.js'), p);
    const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)?.[1];
    assert.ok(csp && /default-src 'self'/.test(csp) && /connect-src 'none'/.test(csp) && !/unsafe/.test(csp), `${p} CSP`);
    assert.doesNotMatch(html, /googletagmanager|cloudflareinsights|\bG-[A-Z0-9]{8,}\b/, p);
    assert.match(html, /<meta name="calc-hub-analytics" content="\{&quot;enabled&quot;:false,/, p);
  }
});
test('계산기마다 다음 계산 2개(자기 자신 아님), 많이 찾는 순서는 실제 id', () => {
  for (const c of calcs) {
    assert.equal(c.next.length, 2, c.id);
    for (const n of c.next) assert.ok(IDS.includes(n.id) && n.id !== c.id && n.label, `${c.id} next ${n.id}`);
  }
  assert.ok(site.popular.length && site.popular.every((id) => id === 'partner' || IDS.includes(id)));
});

console.log('\n[링크 무결성]');
test('외부 링크는 위젯·유튜브 채널·퇴직 시뮬레이터 호스트만, 새 창 링크는 target=_blank + rel=noopener', () => {
  for (const p of pages) {
    const html = read(p);
    for (const m of html.matchAll(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>/g)) {
      const host = new URL(m[1]).host;
      assert.ok(ALLOWED_HOSTS.has(host), `${p}: 허용되지 않은 외부 링크 ${m[1]}`);
      assert.ok(/target="_blank"/.test(m[0]) && /rel="noopener/.test(m[0]), `${p}: 새 창·rel 누락 ${m[1]}`);
      assert.ok(!/nofollow|sponsored|ugc/.test(m[0]), `${p}: nofollow/sponsored 금지 ${m[1]}`);
    }
  }
});
test('구 티스토리(행정머니 블로그) 링크·도메인 0건 — 구 외부 유입구 제거', () => {
  for (const c of calcs) {
    assert.equal(c.cta, undefined, `${c.id}: cta 잔존`);
    assert.equal(c.blog, 'invest', c.id);
  }
  assert.equal(site.research, undefined, 'site.research 잔존');
  assert.equal(site.blogs.invest.url, CHANNEL_URL);
  assert.equal(site.blogs.invest.handle, '@moneylab4050');
  for (const f of readdirSync(DIST, { recursive: true }).map(String).filter((x) => /\.(html|txt|js|json|xml|css)$/.test(x))) {
    assert.doesNotMatch(read(f), /invest-join\.tistory\.com|tistory\.com/i, f);
  }
  for (const f of ['data/calculators.json', 'data/site.json', 'scripts/build.mjs']) {
    assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), /invest-join\.tistory\.com/, f);
  }
});
test('내부 상대 링크·자산이 모두 dist 에 존재', () => {
  for (const p of pages) {
    const html = read(p);
    for (const m of html.matchAll(/(?:href|src)="((?:\.\.\/)?(?:assets|llms|sitemap|[a-z-]+\/)[^"#]*)"/g)) {
      const rel = m[1].replace(/^\.\.\//, '');
      if (/^https?:/.test(rel)) continue;
      const target = rel.endsWith('/') ? join(rel, 'index.html') : rel;
      assert.ok(existsSync(join(DIST, target)), `${p}: ${m[1]} 없음`);
    }
  }
});
test('.nojekyll·404.html·og.png·favicon 존재', () => {
  for (const f of ['.nojekyll', '404.html', 'assets/og.png', 'assets/favicon.svg', 'assets/css/styles.css', 'assets/js/app.js']) assert.ok(existsSync(join(DIST, f)), f);
});

console.log('\n[4060 눈높이 — 큰 글씨·큰 터치 영역·명확한 버튼]');
test('허브 CSS: 본문 18px 이상, 카드 제목 1.3rem 이상, 버튼·스위처·FAQ 48px 이상, 딥 네이비 #0f2942', () => {
  const css = read('assets/css/styles.css');
  assert.match(css, /body\s*\{[^}]*font-size:\s*18px/s);
  const px = (re, label) => { const m = css.match(re); assert.ok(m, label); return parseFloat(m[1]); };
  assert.ok(px(/\.card-title\s*\{[^}]*font-size:\s*([\d.]+)rem/s, 'card-title') >= 1.3);
  assert.ok(px(/\.btn\s*\{[^}]*min-height:\s*(\d+)px/s, 'btn') >= 48);
  assert.ok(px(/\.acc summary\s*\{[^}]*min-height:\s*(\d+)px/s, 'faq summary') >= 48);
  assert.ok(px(/\.switcher a\s*\{[^}]*min-height:\s*(\d+)px/s, 'switcher') >= 48);
  assert.ok(px(/\.top-links a\s*\{[^}]*min-height:\s*(\d+)px/s, 'top-links') >= 48);
  assert.ok(px(/\.card\s*\{[^}]*min-height:\s*(\d+)px/s, 'card') >= 200);
  assert.ok(css.includes('#0f2942'));
});
test('자체 위젯 CSS: 본문 18px, 입력·버튼 52px 이상, 결과 큰 글씨(hero 2rem 이상)', () => {
  const css = read('assets/tools/tool.css');
  assert.match(css, /body\.tool\s*\{[^}]*font-size:\s*18px/s);
  const px = (re, label) => { const m = css.match(re); assert.ok(m, label); return parseFloat(m[1]); };
  assert.ok(px(/input\[type=number\][^{]*\{[^}]*min-height:\s*(\d+)px/s, 'input') >= 52);
  assert.ok(px(/\.btn\s*\{[^}]*min-height:\s*(\d+)px/s, 'btn') >= 52);
  assert.ok(px(/\.seg span\s*\{[^}]*min-height:\s*(\d+)px/s, 'seg') >= 52);
  assert.ok(px(/\.stat\.hero dd\s*\{[^}]*font-size:\s*([\d.]+)rem/s, 'hero result') >= 2);
});
console.log('\n[가족·지인에게 보내기 공유 · 상호 이동]');
const PARTNER_URL = 'https://choinkue.github.io/retire-sim-2027/';
const SHARE_BUTTON = /<button type="button" class="btn btn-outline share-btn" data-share[^>]*>가족·지인에게 보내기<\/button>/;
test('모든 페이지(허브+계산기 13종)에 공유 버튼·피드백과 하단 상호 이동 카드가 정적으로 존재', () => {
  for (const p of pages) {
    const html = read(p);
    assert.match(html, SHARE_BUTTON, `${p} 공유 버튼`);
    assert.ok(html.includes('data-share-msg'), `${p} 공유 피드백`);
    assert.ok(html.includes(`<a class="foot-cross-card" href="${PARTNER_URL}" target="_blank" rel="noopener noreferrer">`), `${p} 상호 이동 카드`);
    assert.ok(html.includes('2027 퇴직 후 건강보험·국민연금 통합 계산기'), `${p} 상호 이동 제목`);
  }
  for (const p of ['index.html', ...REMOVED.map((i) => `${i}/index.html`), '404.html']) {
    const html = read(p);
    assert.ok(html.includes(`class="foot-cross-card" href="${PARTNER_URL}"`), `${p} 상호 이동 카드`);
  }
});
test('허브 홈·패널마다 공유 버튼이 1개씩, 패널 버튼에는 계산기 제목·핵심 설명이 실려 있음(외부 스크립트·키 없음)', () => {
  const html = read('index.html');
  const home = html.slice(html.indexOf('id="home-view"'), html.indexOf('id="calc-view"'));
  assert.equal((home.match(/ data-share(?=[\s>])/g) || []).length, 1, '허브 홈 공유 버튼 1개');
  assert.ok(home.includes('<section class="share-box home-share"'));
  assert.equal((html.match(/<div class="share-box panel-share">/g) || []).length, calcs.length);
  for (const c of calcs) {
    const start = html.indexOf(`id="panel-${c.id}"`);
    const panel = html.slice(start, html.indexOf('</article>', start));
    assert.ok(panel.includes(`data-share-title="${c.title}"`), `${c.id} 제목`);
    assert.ok(panel.includes(`data-share-text="${c.summary}"`), `${c.id} 핵심 설명`);
    assert.equal((panel.match(/<button type="button" class="btn btn-outline share-btn" data-share/g) || []).length, 1, `${c.id} 버튼 1개`);
    const page = read(`${c.id}/index.html`);
    assert.ok(page.includes(`data-share-title="${c.title}"`), `${c.id} 페이지 제목`);
    assert.ok(page.includes(`data-share-text="${c.summary}"`), `${c.id} 페이지 핵심 설명`);
    assert.equal((page.match(/<button type="button" class="btn btn-outline share-btn" data-share/g) || []).length, 1, `${c.id} 페이지 버튼 1개`);
  }
  for (const p of pages) {
    const html = read(p);
    assert.doesNotMatch(html, /kakao\.|kakaotalk|share\.kakao/i, `${p} 카카오 앱 키·스크립트 없음`);
    assert.doesNotMatch(html, /data-share[^>]*onclick=/, `${p} 인라인 핸들러 없음`);
  }
});
test('공유·상호 이동 스타일: 알약형(999px·50%) 없이 기존 모서리 토큰(--r 6px, --r-l 8px)만 쓴다', () => {
  const css = read('assets/css/styles.css');
  assert.doesNotMatch(css, /border-radius:\s*(?:999\d*px|50%)/);
  assert.match(css, /--r:\s*6px/);
  assert.match(css, /--r-l:\s*8px/);
  assert.match(css, /\.share-box\s*\{[^}]*border-radius:\s*var\(--r-l\)/);
  assert.match(css, /\.foot-cross-card\s*\{[^}]*border-radius:\s*var\(--r-l\)/);
  assert.match(css, /\.share-btn\s*\{[^}]*flex:\s*none/);
  assert.doesNotMatch(read('index.html'), /class="[^"]*\b(?:pill|rounded-full)\b/);
});

test('자체 위젯 2종에 쉬운 말 보조 설명·단계 번호·결과 요약 문장이 있음', () => {
  const sal = read('assets/tools/salary/widget.html');
  const loan = read('assets/tools/loan/widget.html');
  for (const s of ['1', '2', '결과를 확인하세요', '본인·배우자·부양가족', '자녀 세금 할인', 'IRP(개인형 퇴직연금)', 'result-line']) {
    assert.ok(sal.includes(s), `salary: ${s}`);
  }
  for (const s of ['대출 조건을 넣어 주세요', '결과를 확인하세요', '원리금균등', '매달 원금과 이자를 합쳐', '원금균등', '만기일시', 'result-line']) {
    assert.ok(loan.includes(s), `loan: ${s}`);
  }
});

console.log('\n[배포 워크플로]');
test('.github/workflows/pages.yml: Pages 배포 구성', () => {
  const y = readFileSync(join(ROOT, '.github/workflows/pages.yml'), 'utf8');
  for (const k of ['actions/configure-pages', 'actions/upload-pages-artifact', 'actions/deploy-pages', 'pages: write', 'id-token: write', 'npm test', 'path: dist']) assert.ok(y.includes(k), k);
});


/* ------------------------------------------------------------------ */
// 자체 위젯 2종(salary·loan) 계산 로직(브라우저와 같은 ES 모듈)을 Node 에서 직접 검증.
const lib = (n) => import(`../assets/tools/lib/${n}.js`);
const [salaryLib, loanLib] = await Promise.all([lib('salary'), lib('loan')]);

console.log('\n[자체 위젯: 정적 산출물]');
test('독립 페이지·위젯·공통 CSS 가 dist 에 있고 위젯은 noindex, 외부 CDN 없음', () => {
  for (const id of LOCAL) {
    const w = read(`assets/tools/${id}/widget.html`);
    assert.match(w, /<meta name="robots" content="noindex,follow">/);
    assert.ok(w.includes('<link rel="stylesheet" href="../tool.css">'));
    assert.doesNotMatch(w, /(?:src|href)="https?:\/\//, `${id} 위젯에 외부 리소스`);
    assert.ok(existsSync(join(DIST, `assets/tools/${id}/ui.js`)), `${id}/ui.js`);
    assert.ok(existsSync(join(DIST, `${id}/index.html`)));
    assert.doesNotMatch(read(`assets/tools/${id}/ui.js`), /https?:\/\/(?!www\.w3\.org\/2000\/svg)/, `${id} ui.js 외부 URL`);
  }
  assert.ok(existsSync(join(DIST, 'assets/tools/tool.css')));
});
test('독립 페이지의 iframe 은 ../assets/tools/<id>/widget.html, 허브 패널은 assets/tools/<id>/widget.html', () => {
  for (const id of LOCAL) {
    assert.ok(read(`${id}/index.html`).includes(`src="../assets/tools/${id}/widget.html"`), `${id} page`);
    assert.ok(read('index.html').includes(`data-widget="assets/tools/${id}/widget.html"`), `${id} hub`);
  }
});
test('외부 위젯 3종은 각 위젯 URL 을 그대로 iframe src 로 사용', () => {
  for (const id of EXTERNAL) {
    const c = calcs.find((x) => x.id === id);
    assert.ok(read('index.html').includes(`data-widget="${WIDGET_URLS[id]}"`), `${id} hub`);
    const w = read(`${id}/index.html`);
    assert.ok(w.includes(`src="${WIDGET_URLS[id]}"`), `${id} page src`);
    assert.ok(!w.includes('src="../assets/tools/'), `${id} page 는 자체 자산이 아님`);
    void c;
  }
});
test('계산기 13종 페이지에 화면에 보이는 기준일·공식·FAQ 존재', () => {
  for (const c of calcs) {
    const html = read(`${c.id}/index.html`);
    assert.ok(html.includes(`기준: ${c.asOf.replace(/&/g, '&amp;')}`), `${c.id} 기준일`);
    assert.equal((html.match(/<details>/g) || []).length, c.faq.length);
    for (const f of c.formula) assert.ok(html.includes(f.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')), `${c.id} 공식`);
  }
});

console.log('\n[연봉 실수령액·퇴직금 계산 정확성]');
const S = (o) => salaryLib.netSalary({ unit: 'annual', mealTaxFree: true, family: 1, children: 0, ...o });
const pick = (r) => [r.monthlyGross, r.nps, r.health, r.ltc, r.ei, r.incomeTax, r.localTax, r.net];
test('연봉 4,000만원·1인·식대 20만원 → 월 실수령 2,937,463원', () => {
  assert.deepEqual(pick(S({ amount: 40000000 })), [3333333, 156650, 112640, 15650, 28190, 75220, 7520, 2937463]);
});
test('연봉 5,000만원·가족 3명·자녀 1명 → 월 실수령 3,677,546원', () => {
  assert.deepEqual(pick(S({ amount: 50000000, family: 3, children: 1 })), [4166666, 198300, 142600, 19820, 35690, 84290, 8420, 3677546]);
});
test('월급 300만원(월급 기준 입력) → 월 실수령 2,673,980원, 연 = 월×12', () => {
  const r = S({ amount: 3000000, unit: 'monthly' });
  assert.deepEqual(pick(r), [3000000, 140000, 100660, 13990, 25190, 41990, 4190, 2673980]);
  assert.equal(r.annual.net, 2673980 * 12);
});
test('연봉 1억원·가족 3명·자녀 2명(고소득 구간·세액공제 한도) → 월 실수령 6,756,943원', () => {
  assert.deepEqual(pick(S({ amount: 100000000, family: 3, children: 2 })), [8333333, 329500, 292390, 40640, 73190, 764250, 76420, 6756943]);
});
test('식대 비과세 해제 시 과세 월급이 커져 실수령액이 줄어듦, 공제 합계 = 항목 합', () => {
  const on = S({ amount: 3000000, unit: 'monthly' });
  const off = S({ amount: 3000000, unit: 'monthly', mealTaxFree: false });
  assert.equal(off.meal, 0);
  assert.ok(off.net < on.net);
  for (const r of [on, off]) assert.equal(r.deductions, r.nps + r.health + r.ltc + r.ei + r.incomeTax + r.localTax);
});
test('2027 요율 상수: 국민연금 5%·건강 7.19%·장기요양 13.9%·고용 0.9%·식대 20만원·기준소득월액 41만~659만원', () => {
  const R = salaryLib.RATES_2027;
  assert.equal(R.nps.employee, 0.05); assert.equal(R.nps.rate, 0.1);
  assert.equal(R.health.rate, 0.0719); assert.equal(R.ltc.ofHealth, 0.139);
  assert.equal(R.ei.employee, 0.009); assert.equal(R.mealTaxFree, 200000);
  assert.equal(R.nps.floor, 410000); assert.equal(R.nps.cap, 6590000);
  assert.equal(salaryLib.insurances(10000000).nps, 329500);
});
test('소득세 보조 산식: 근로소득공제·세율·세액공제 한도·자녀세액공제', () => {
  assert.equal(salaryLib.earnedIncomeDeduction(36000000), 10650000);
  assert.equal(salaryLib.earnedIncomeDeduction(300000000), 18750000);
  assert.equal(salaryLib.earnedIncomeDeduction(500000000), 20000000, '한도 2,000만원');
  assert.equal(salaryLib.taxFromBase(14000000), 840000);
  assert.equal(salaryLib.taxFromBase(50000000), 6240000);
  assert.equal(salaryLib.earnedIncomeTaxCredit(2000000, 36000000), 716000, '세액공제 한도(총급여 3,600만원: 74만−24천)');
  assert.equal(salaryLib.earnedIncomeTaxCredit(1000000, 36000000), 550000);
  assert.deepEqual([0, 1, 2, 3].map(salaryLib.childCredit), [0, 250000, 550000, 950000]);
  assert.throws(() => salaryLib.netSalary({ amount: 1, unit: 'annual', mealTaxFree: true, family: 1, children: 2 }));
});
test('퇴직금: 월 300만원·2020-01-01~2025-12-31 → 재직 2,192일·3개월 92일·17,624,776원', () => {
  const r = salaryLib.severance({ monthlyPay: 3000000, startDate: '2020-01-01', endDate: '2025-12-31' });
  assert.equal(r.days, 2192); assert.equal(r.periodDays, 92); assert.equal(r.pay, 17624776); assert.equal(r.serviceYears, 6);
  assert.equal(r.eligible, true);
});
test('퇴직금: 상여금·연차수당 3/12 가산, 윤년 3개월 91일, 1년 미만은 대상 아님', () => {
  const a = salaryLib.severance({ monthlyPay: 3000000, annualBonus: 6000000, annualLeavePay: 1200000, startDate: '2023-04-01', endDate: '2024-03-31' });
  assert.equal(a.periodDays, 91); assert.equal(a.days, 366);
  assert.equal(a.wage3, 9000000 + 1500000 + 300000);
  assert.equal(a.pay, Math.floor(((9000000 + 1500000 + 300000) / 91) * 30 * 366 / 365));
  const b = salaryLib.severance({ monthlyPay: 3000000, startDate: '2025-07-01', endDate: '2025-12-31' });
  assert.equal(b.eligible, false); assert.equal(b.days, 184);
  assert.match(salaryLib.validateSeverance({ monthlyPay: 1, startDate: '2025-02-01', endDate: '2025-01-01' }), /이후/);
});
test('퇴직소득세 참고 추정: 퇴직금 17,624,776원·6년 → 158,994원(+지방세 15,890원)', () => {
  const t = salaryLib.retirementTaxEstimate(17624776, 6);
  assert.equal(t.serviceDeduction, 7000000); assert.equal(t.tax, 158994); assert.equal(t.localTax, 15890);
  assert.equal(salaryLib.retirementTaxEstimate(100000000, 10).serviceDeduction, 15000000);
});

console.log('\n[대출 이자 계산 정확성]');
test('1억원·연 4%·12개월: 원리금균등/원금균등/만기일시 월 상환액·총 이자', () => {
  const m = (method) => loanLib.buildSchedule({ principal: 100000000, annualRate: 4, months: 12, method });
  const e = m('equal'), p = m('principal'), b = m('bullet');
  assert.deepEqual([e.first, e.last, e.totalInterest], [8514990, 8514991, 2179881]);
  assert.deepEqual([p.first, p.last, p.totalInterest], [8666666, 8361114, 2166661]);
  assert.deepEqual([b.first, b.last, b.totalInterest], [333333, 100333333, 3999996]);
  for (const s of [e, p, b]) { assert.equal(s.rows.at(-1).balance, 0); assert.equal(s.totalPayment, 100000000 + s.totalInterest); }
});
test('1억원·연 4.5%·30년(360회): 월 506,685원·총 이자 82,406,484원 / 원금균등 67,687,511원 / 만기일시 135,000,000원', () => {
  const [e, p, b] = loanLib.compareAll({ principal: 100000000, annualRate: 4.5, months: 360 });
  assert.deepEqual([e.first, e.last, e.totalInterest], [506685, 506569, 82406484]);
  assert.deepEqual([p.first, p.last, p.totalInterest], [652777, 279099, 67687511]);
  assert.deepEqual([b.first, b.last, b.totalInterest], [375000, 100375000, 135000000]);
  assert.ok(p.totalInterest < e.totalInterest && e.totalInterest < b.totalInterest);
  assert.equal(e.rows.length, 360);
});
test('금리 0%·입력 검증', () => {
  const z = loanLib.buildSchedule({ principal: 1200000, annualRate: 0, months: 12, method: 'equal' });
  assert.equal(z.totalInterest, 0); assert.equal(z.first, 100000);
  assert.match(loanLib.validate({ principal: 0, annualRate: 4, months: 12 }), /원금/);
  assert.match(loanLib.validate({ principal: 1, annualRate: 4, months: 0 }), /기간/);
  assert.match(loanLib.validate({ principal: 1, annualRate: 101, months: 12 }), /금리/);
});

console.log('\n[신규 위젯: 기초연금·전세대출 계산]');
const [penLib, jeonseLib] = await Promise.all([lib('basic-pension'), lib('jeonse')]);
const P = (o) => penLib.basicPension({ household: 'single', income: 1000000, tier: 'unknown', ...o });
test('기초연금: 단독 최대 38만원(현행 34만9,700원), 부부 하위30% 68만4천원·45~70% 55만9,520원', () => {
  assert.deepEqual([P().pay, P().low, P().currentPay], [380000, 349700, 349700]);
  assert.deepEqual([P({ household: 'couple', tier: 'low30' }).pay, P({ household: 'couple', tier: 'rest' }).pay], [684000, 559520]);
});
test('기초연금: 선정기준액 초과는 0원, 기준에 가까우면 소득역전방지 감액(최저액 보장), 잘못된 입력 거부', () => {
  assert.equal(P({ income: 2470000 }).pay, 34970);
  assert.equal(P({ income: 2270000 }).pay, 200000);
  assert.equal(P({ income: 2470001 }).eligible, false);
  assert.equal(P({ household: 'couple', income: 3952000 }).pay, 69940);
  assert.throws(() => P({ income: -1 }));
  assert.throws(() => P({ income: NaN }));
});
test('전세대출: 보증금 3억 → 수도권 2억 대출·70% 보증, 지방 80%, 1억원은 80% 한도', () => {
  const a = jeonseLib.jeonseLoan({ deposit: 3e8, region: 'capital' });
  assert.deepEqual([a.loan, a.capped, a.guaranteed, a.unguaranteed, a.prevGuaranteed, a.ownMoney], [2e8, true, 14e7, 6e7, 16e7, 1e8]);
  const b = jeonseLib.jeonseLoan({ deposit: 1e8, region: 'other' });
  assert.deepEqual([b.loan, b.capped, b.guaranteed, b.ownMoney], [8e7, false, 64e6, 2e7]);
  assert.equal(jeonseLib.manwon(14e7), '1억 4,000만원');
  assert.throws(() => jeonseLib.jeonseLoan({ deposit: 0, region: 'capital' }));
});
test('신규 위젯은 확정 전 사항을 화면에 밝힘', () => {
  assert.match(read('assets/tools/basic-pension/widget.html'), /아직 확정 전/);
  assert.match(read('assets/tools/jeonse-loan/widget.html'), /70%는 대출 한도가 아니에요/);
});

test('홈 푸터 링크는 행정머니 유튜브 채널 + llms.txt·sitemap.xml 뿐(구 실측 DB 링크 제거)', () => {
  const home = read('index.html');
  const foot = home.slice(home.indexOf('<footer class="foot">'), home.indexOf('</footer>'));
  assert.ok(foot.includes(`<a href="${CHANNEL_URL}" target="_blank" rel="noopener">행정머니 유튜브</a>`));
  assert.match(foot, /href="llms\.txt"/);
  assert.match(foot, /href="sitemap\.xml"/);
  assert.doesNotMatch(foot, /tistory|실측 DB/i);
});

console.log('\n[증여세 계산]');
const giftLib = await lib('gift-tax');
const G = (o) => giftLib.giftTax({ relation: 'adult-child', amount: 50000000, giftDate: '2026-12-15', ...o });
test('증여세 필수 예시: 0원 / 기증여 합산 500만원(신고 후 485만원) / 혼인·출산 1억5,000만 0원', () => {
  const a = G();
  assert.deepEqual([a.deduction, a.taxBase, a.tax], [50000000, 0, 0]);
  const b = G({ prior: 50000000 });
  assert.deepEqual([b.taxableValue, b.deduction, b.taxBase, b.rateLabel, b.tax, b.credit, b.taxAfterCredit], [100000000, 50000000, 50000000, '10%', 5000000, 150000, 4850000]);
  const c = G({ amount: 150000000, marriageBirth: true });
  assert.deepEqual([c.limit, c.taxBase, c.tax], [150000000, 0, 0]);
});
test('증여세 관계별 공제 한도·남은 한도, 혼인·출산은 자녀 관계·2024년 이후만', () => {
  const limits = [['adult-child', 5e7], ['minor-child', 2e7], ['spouse', 6e8], ['parent', 5e7], ['other', 1e7]];
  for (const [relation, limit] of limits) assert.equal(G({ relation }).limit, limit, relation);
  assert.equal(G({ relation: 'minor-child', marriageBirth: true }).limit, 1.2e8);
  for (const relation of ['spouse', 'parent', 'other']) assert.equal(G({ relation, marriageBirth: true }).limit, G({ relation }).limit, relation);
  assert.equal(G({ marriageBirth: true, giftDate: '2023-12-31' }).limit, 5e7);
  assert.equal(G({ marriageBirth: true, giftDate: '2024-01-01' }).limit, 1.5e8);
  assert.equal(G({ amount: 3e7 }).remaining, 2e7);
  assert.equal(G({ prior: 5e7 }).remaining, 0);
  assert.equal(G({ prior: 5e7 }).priorOverLimit, false);
  assert.equal(G({ prior: 6e7 }).priorOverLimit, true);
});
test('증여세 세율 경계(1억·5억·10억·30억)와 누진공제', () => {
  const at = (base) => { const r = giftLib.taxOnBase(base); return [r.tax, r.rate]; };
  assert.deepEqual(at(1e8), [1e7, 10]);
  assert.deepEqual(at(1e8 + 10), [10000002, 20]);
  assert.deepEqual(at(5e8), [9e7, 20]);
  assert.deepEqual(at(5e8 + 10), [90000003, 30]);
  assert.deepEqual(at(1e9), [2.4e8, 30]);
  assert.deepEqual(at(1e9 + 10), [240000004, 40]);
  assert.deepEqual(at(3e9), [1.04e9, 40]);
  assert.deepEqual(at(3e9 + 10), [1040000005, 50]);
});
test('증여세 과세최저한: 과세표준 49만원 → 0원, 50만원 → 50,000원', () => {
  assert.equal(G({ amount: 50490000 }).tax, 0);
  assert.equal(G({ amount: 50500000 }).tax, 50000);
});
test('증여세 신고 마감일 = 증여월+3개월의 말일', () => {
  for (const [from, to] of [['2026-12-15', '2027-03-31'], ['2026-01-10', '2026-04-30'], ['2026-02-28', '2026-05-31'], ['2026-11-20', '2027-02-28'], ['2027-11-01', '2028-02-29']]) {
    assert.equal(giftLib.filingDeadline(from).date, to, from);
  }
  assert.equal(giftLib.filingDeadline('2026-12-15').weekday, '수');
});
test('증여세 잘못된 입력은 Error', () => {
  for (const bad of [{ amount: 0 }, { amount: -1 }, { amount: NaN }, { prior: -1 }, { prior: NaN }, { relation: 'friend' }, { relation: 'toString' }, { giftDate: '' }, { giftDate: '2026-02-30' }, { giftDate: '2026/12/15' }]) {
    assert.throws(() => G(bad), Error, JSON.stringify(bad));
  }
});

console.log(`\n정적 검증: ${passed} 통과, ${failures.length} 실패`);
if (failures.length) { console.log('실패: ' + failures.join(' | ')); process.exit(1); }
