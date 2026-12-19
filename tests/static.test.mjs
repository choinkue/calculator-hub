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

const LIFE = ['salary', 'text-counter', 'image-tools', 'loan'];
const IDS = ['gold-tax', 'tax-saver', 'us-stock-tax', 'health-checkup', 'medical-cost', 'hira-price', ...LIFE];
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
test('계산기 10종, 기존 6종 위젯 URL은 그대로, 신규 4종은 이 저장소 정적 자산(local)', () => {
  assert.deepEqual(calcs.map((c) => c.id), IDS);
  for (const c of calcs) {
    if (LIFE.includes(c.id)) {
      assert.equal(c.widget.local, true, c.id);
      assert.equal(c.widget.path, `assets/tools/${c.id}/widget.html`);
      assert.equal(c.widget.url, `${SITE_URL}${c.widget.path}`);
      assert.ok(existsSync(join(ROOT, c.widget.path)), `${c.widget.path} 원본 없음`);
    } else assert.equal(c.widget.url, WIDGET_URLS[c.id], c.id);
  }
});
test('카테고리 분포: 투자·절세 3 / 건강·의료비 3 / 실생활 도구 4 (허브 필터 정의 포함)', () => {
  assert.equal(calcs.filter((c) => c.category === 'invest').length, 3);
  assert.equal(calcs.filter((c) => c.category === 'health').length, 3);
  assert.deepEqual(calcs.filter((c) => c.category === 'life').map((c) => c.id), LIFE);
  assert.deepEqual(site.categories.map((c) => c.label), ['전체', '투자·절세', '건강·의료비', '실생활 도구']);
});
test('hira-price 는 준비중 상태, 나머지 9종은 live', () => {
  assert.equal(calcs.find((c) => c.id === 'hira-price').widget.status, 'preparing');
  assert.equal(calcs.filter((c) => c.widget.status === 'live').length, 9);
});
test('신규 4종: 기준일(2026)·출처 문구, FAQ 5개 이상, 공식, 관련 계산기가 유효', () => {
  for (const id of LIFE) {
    const c = calcs.find((x) => x.id === id);
    assert.match(c.asOf, /2026년/, `${id} 기준일`);
    assert.ok(c.faq.length >= 5 && c.formula.length >= 4 && c.questions.length >= 4, id);
    for (const r of c.related) assert.ok(IDS.includes(r), `${id} related ${r}`);
  }
  assert.match(calcs.find((c) => c.id === 'salary').asOf, /9\.5%.*7\.19%.*13\.14%.*0\.9%/);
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
test('허브 + live 계산기 9종 수록, 준비중(hira-price)은 제외', () => {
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
  for (const h of ['## 투자·절세 계산기', '## 건강·의료비 계산기', '## 실생활 도구', '## 블로그 출처', '## Optional']) assert.ok(llms.includes(h), h);
});
test('10종 계산기 각각의 이름·URL·요약·공식·질문 예시·블로그 출처 포함', () => {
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
      assert.equal(g.find((n) => n['@type'] === 'ItemList').numberOfItems, calcs.length);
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

test('허브 HTML 에 10개 패널·10개 카드·FAQ 아코디언이 정적으로 존재(JS 없이도 크롤 가능)', () => {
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
    const kind = c.disclaimerKind || (c.category === 'health' ? 'health' : 'finance');
    assert.ok(panel.includes(`class="block disclaimer ${kind}" role="note"`), `${c.id} 면책`);
    assert.ok(panel.includes(`class="btn btn-primary cta-main" href="${c.cta.url}"`), `${c.id} CTA`);
    assert.ok(panel.includes('class="block faq"') && panel.includes('class="block how"'), `${c.id} FAQ/공식`);
    assert.ok(panel.includes({ health: '의료·건강 정보 안내', finance: '투자·세금 정보 안내', general: '이용 안내' }[kind]), `${c.id} 면책 종류`);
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
    const want = c.blog === 'health' ? 'health-liver.tistory.com' : 'invest-join.tistory.com';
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


/* ------------------------------------------------------------------ */
// 신규 4종 계산 로직(브라우저와 같은 ES 모듈)을 Node 에서 직접 검증. 기대값은 별도 Python 구현으로 독립 계산한 값.
const lib = (n) => import(`../assets/tools/lib/${n}.js`);
const [salaryLib, loanLib, textLib, imageLib] = await Promise.all([lib('salary'), lib('loan'), lib('text-counter'), lib('image-tools')]);

console.log('\n[신규 4종: 정적 산출물]');
test('독립 페이지·위젯·공통 CSS 가 dist 에 있고 위젯은 noindex, 외부 CDN 없음', () => {
  for (const id of LIFE) {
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
  for (const id of LIFE) {
    assert.ok(read(`${id}/index.html`).includes(`src="../assets/tools/${id}/widget.html"`), `${id} page`);
    assert.ok(read('index.html').includes(`data-widget="assets/tools/${id}/widget.html"`), `${id} hub`);
  }
});
test('허브 탭 4개(전체 10 / 투자·절세 3 / 건강·의료비 3 / 실생활 도구 4)와 life 카드 4장', () => {
  const html = read('index.html');
  const tabs = [...html.matchAll(/data-tab="([a-z]+)"[^>]*>([^<]+) <span class="count">(\d+)<\/span>/g)].map((m) => `${m[2]} ${m[3]}`);
  assert.deepEqual(tabs, ['전체 10', '투자·절세 3', '건강·의료비 3', '실생활 도구 4']);
  assert.equal((html.match(/<li data-cat="life">/g) || []).length, 4);
});
test('robots.txt·sitemap.xml·llms.txt·llms-full.txt 가 신규 4종 URL 을 포함', () => {
  for (const id of LIFE) {
    assert.ok(locs.includes(`${SITE_URL}${id}/`), `sitemap ${id}`);
    assert.ok(llms.includes(`${SITE_URL}${id}/`) && llmsFull.includes(`${SITE_URL}${id}/`), `llms ${id}`);
    const ld = graph(read(`${id}/index.html`)).find((n) => n['@type'] === 'WebApplication');
    assert.equal(ld.url, `${SITE_URL}${id}/`);
    assert.ok(!('isBasedOn' in ld));
  }
  assert.ok(robots.includes(`Sitemap: ${SITE_URL}sitemap.xml`));
});
test('신규 4종 페이지에 화면에 보이는 기준일·공식·FAQ 존재', () => {
  for (const c of calcs.filter((x) => LIFE.includes(x.id))) {
    const html = read(`${c.id}/index.html`);
    assert.ok(html.includes(`기준: ${c.asOf.replace(/&/g, '&amp;')}`) || html.includes('class="asof"'), `${c.id} 기준일`);
    assert.equal((html.match(/<details>/g) || []).length, c.faq.length);
    for (const f of c.formula) assert.ok(html.includes(f.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')), `${c.id} 공식`);
  }
});

console.log('\n[신규: 연봉 실수령액·퇴직금 계산 정확성]');
const S = (o) => salaryLib.netSalary({ unit: 'annual', mealTaxFree: true, family: 1, children: 0, ...o });
const pick = (r) => [r.monthlyGross, r.nps, r.health, r.ltc, r.ei, r.incomeTax, r.localTax, r.net];
test('연봉 4,000만원·1인·식대 20만원 → 월 실수령 2,944,853원', () => {
  assert.deepEqual(pick(S({ amount: 40000000 })), [3333333, 148810, 112640, 14800, 28190, 76400, 7640, 2944853]);
});
test('연봉 5,000만원·가족 3명·자녀 1명 → 월 실수령 3,686,916원', () => {
  assert.deepEqual(pick(S({ amount: 50000000, family: 3, children: 1 })), [4166666, 188380, 142600, 18730, 35690, 85780, 8570, 3686916]);
});
test('월급 300만원(월급 기준 입력) → 월 실수령 2,681,230원, 연 = 월×12', () => {
  const r = S({ amount: 3000000, unit: 'monthly' });
  assert.deepEqual(pick(r), [3000000, 133000, 100660, 13220, 25190, 42460, 4240, 2681230]);
  assert.equal(r.annual.net, 2681230 * 12);
});
test('연봉 1억원·가족 3명·자녀 2명(고소득 구간·세액공제 한도) → 월 실수령 6,771,283원', () => {
  assert.deepEqual(pick(S({ amount: 100000000, family: 3, children: 2 })), [8333333, 313020, 292390, 38420, 73190, 768210, 76820, 6771283]);
});
test('식대 비과세 해제 시 과세 월급이 커져 실수령액이 줄어듦, 공제 합계 = 항목 합', () => {
  const on = S({ amount: 3000000, unit: 'monthly' });
  const off = S({ amount: 3000000, unit: 'monthly', mealTaxFree: false });
  assert.equal(off.meal, 0);
  assert.ok(off.net < on.net);
  for (const r of [on, off]) assert.equal(r.deductions, r.nps + r.health + r.ltc + r.ei + r.incomeTax + r.localTax);
});
test('2026 요율 상수: 국민연금 4.75%·건강 7.19%·장기요양 13.14%·고용 0.9%·식대 20만원·기준소득월액 41만~659만원', () => {
  const R = salaryLib.RATES_2026;
  assert.equal(R.nps.employee, 0.0475); assert.equal(R.nps.rate, 0.095);
  assert.equal(R.health.rate, 0.0719); assert.equal(R.ltc.ofHealth, 0.1314);
  assert.equal(R.ei.employee, 0.009); assert.equal(R.mealTaxFree, 200000);
  assert.equal(R.nps.floor, 410000); assert.equal(R.nps.cap, 6590000);
  // 상한 적용: 월 1천만원도 국민연금은 659만원 기준
  assert.equal(salaryLib.insurances(10000000).nps, 6590000 * 0.0475 - (6590000 * 0.0475) % 10);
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

console.log('\n[신규: 대출 이자 계산 정확성]');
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

console.log('\n[신규: 글자수·바이트 계산 정확성]');
test('한글·영문·공백·줄바꿈·이모지: 글자수·단어·줄·UTF-8·EUC-KR·원고지', () => {
  const r = textLib.analyze('안녕하세요 Hello\n세상😀');
  assert.deepEqual(r, { withSpaces: 15, noSpaces: 13, words: 3, lines: 2, utf8: 32, euckr: 22, unsupported: 1, manuscript: 1 });
});
test('빈 문자열 0, 줄바꿈 \\r\\n 정규화와 2자 옵션, 한자·기호는 CP949 2바이트', () => {
  assert.deepEqual(textLib.analyze(''), { withSpaces: 0, noSpaces: 0, words: 0, lines: 0, utf8: 0, euckr: 0, unsupported: 0, manuscript: 0 });
  assert.equal(textLib.analyze('a\r\nb').withSpaces, 3);
  const two = textLib.analyze('a\r\nb', { newlineAs2: true });
  assert.equal(two.withSpaces, 4); assert.equal(two.utf8, 4); assert.equal(two.euckr, 4);
  const k = textLib.analyze('漢字①똠');
  assert.equal(k.euckr, 8); assert.equal(k.utf8, 3 + 3 + 3 + 3);
});
test('원고지 매수: 공백 포함 200자 = 1매, 201자 = 2매', () => {
  assert.equal(textLib.analyze('가'.repeat(200)).manuscript, 1);
  assert.equal(textLib.analyze('가'.repeat(201)).manuscript, 2);
  assert.equal(textLib.analyze('가'.repeat(450)).manuscript, 3);
});

console.log('\n[신규: 이미지 도구 로직]');
test('리사이즈: 비율 유지·확대 없음·0 은 제한 없음', () => {
  assert.deepEqual(imageLib.targetSize(4000, 3000, 1200, 0), { width: 1200, height: 900 });
  assert.deepEqual(imageLib.targetSize(4000, 3000, 1200, 600), { width: 800, height: 600 });
  assert.deepEqual(imageLib.targetSize(800, 600, 1200, 1200), { width: 800, height: 600 });
  assert.deepEqual(imageLib.targetSize(800, 600, 0, 0), { width: 800, height: 600 });
});
test('용량 표기·감소율·출력 파일명(중복 번호)', () => {
  assert.equal(imageLib.formatBytes(1536), '1.5 KB'); assert.equal(imageLib.formatBytes(2 * 1024 * 1024), '2.00 MB'); assert.equal(imageLib.formatBytes(10), '10 B');
  assert.equal(imageLib.reductionPercent(1000, 250), 75); assert.equal(imageLib.reductionPercent(1000, 1100), -10);
  const used = new Set();
  assert.equal(imageLib.outputName('a.PNG', 'webp', used), 'a-min.webp');
  assert.equal(imageLib.outputName('a.jpg', 'webp', used), 'a-min-2.webp');
});
test('ZIP 생성: 구조·CRC32·UTF-8 파일명·내용 왕복 검증', () => {
  assert.equal(imageLib.crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const files = [{ name: '사진-min.webp', data: Uint8Array.from([1, 2, 3, 4, 5]) }, { name: 'b-min.jpg', data: new TextEncoder().encode('hello zip') }];
  const z = imageLib.makeZip(files);
  const dv = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const eocd = z.length - 22;
  assert.equal(dv.getUint32(eocd, true), 0x06054b50);
  assert.equal(dv.getUint16(eocd + 10, true), 2);
  let off = dv.getUint32(eocd + 16, true);
  for (const f of files) {
    assert.equal(dv.getUint32(off, true), 0x02014b50);
    const crc = dv.getUint32(off + 16, true), size = dv.getUint32(off + 24, true), nlen = dv.getUint16(off + 28, true), lho = dv.getUint32(off + 42, true);
    assert.equal(new TextDecoder().decode(z.subarray(off + 46, off + 46 + nlen)), f.name);
    assert.equal(crc, imageLib.crc32(f.data)); assert.equal(size, f.data.length);
    assert.equal(dv.getUint32(lho, true), 0x04034b50);
    const dataStart = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
    assert.deepEqual([...z.subarray(dataStart, dataStart + size)], [...f.data]);
    off += 46 + nlen;
  }
});

console.log(`\n정적 검증: ${passed} 통과, ${failures.length} 실패`);
if (failures.length) { console.log('실패: ' + failures.join(' | ')); process.exit(1); }
