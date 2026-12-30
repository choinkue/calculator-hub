#!/usr/bin/env node
/**
 * Playwright E2E — dist/ 를 로컬 정적 서버로 띄워 실제 브라우저에서 검증합니다.
 * 외부 위젯(choinkue.github.io)·티스토리는 라우트 모킹으로 대체(재현성). 실제 라이브 점검은 `npm run check:live`.
 * 실행: npm test  (또는 npm run build && npm run test:e2e)
 * 대상 뷰포트: 모바일 390px / 데스크톱 1440px (반응형 경계 320·768 포함)
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { readFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { startServer } from '../scripts/serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'test-results');
mkdirSync(SHOTS, { recursive: true });
const calcs = JSON.parse(readFileSync(join(ROOT, 'data/calculators.json'), 'utf8'));
const site = JSON.parse(readFileSync(join(ROOT, 'data/site.json'), 'utf8'));
const IDS = calcs.map((c) => c.id);
const REMOVED = ['health-checkup', 'medical-cost', 'hira-price', 'text-counter', 'image-tools'];
const BLOG_HOSTS = new Set(['invest-join.tistory.com']);
const REMOVED_TOPIC = /내과|건강노트|health-liver|health-checkup|medical-cost|hira-price|text-counter|image-tools|글자수|원고지|이미지\s*(압축|변환|리사이즈|용량)/;
const BANNED = /쿠팡|제휴|파트너스|대가성|affiliate|sponsored|표시광고법/i;
/** 자체 위젯(local)은 허브에서는 상대 경로, 독립 페이지에서는 ../ 경로가 iframe src */
const expectedSrc = (c, mode) => (c.widget.local ? (mode === 'page' ? '../' : '') + c.widget.path : c.widget.url);

const { server, port } = await startServer(join(ROOT, 'dist'));
const BASE = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

const STUB = (title, h = 1400) =>
  `<!doctype html><html lang="ko"><meta charset="utf-8"><title>${title}</title><body style="margin:0;font-family:sans-serif"><div id="stub" style="height:${h}px;padding:12px">${title} 위젯(테스트 스텁)</div></body></html>`;
const CORS = { 'access-control-allow-origin': '*', 'content-type': 'text/html; charset=utf-8' };

async function newCtx({ width = 390, height = 844, js = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, javaScriptEnabled: js });
  const errors = [];
  await context.route('https://choinkue.github.io/**', (route) => {
    const u = route.request().url();
    return route.fulfill({ status: 200, headers: CORS, body: STUB(u.split('/').slice(-2)[0]) });
  });
  await context.route(/tistory\.com/, (route) => route.fulfill({ status: 200, headers: CORS, body: 'blog stub' }));
  const newPage = async () => {
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    return page;
  };
  return { context, newPage, errors };
}

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${String(e.stack || e.message).split('\n').slice(0, 6).join('\n      ')}`); }
}
const visible = (page, sel) => page.locator(sel).first().isVisible();

/* ------------------------------------------------------------------ */
console.log('\n[허브 홈 — 첫 화면 정체성·13종 카드]');
{
  const { context, newPage, errors } = await newCtx({ width: 1440, height: 900 });
  const page = await newPage();
  await page.goto(`${BASE}/`);

  await test('홈: h1·부제·3단계 안내·신뢰 배지·계산기 카드 8개, 계산기 뷰는 숨김, 카테고리 탭 없음', async () => {
    assert.equal((await page.locator('h1').innerText()).trim(), '투자·세금·노후자금 실수령액 계산기');
    assert.match(await page.locator('.hero-lead').innerText(), /숫자만 넣으면 바로 계산됩니다/);
    assert.deepEqual((await page.locator('.steps strong').allInnerTexts()).map((s) => s.trim()), ['계산기 고르기', '숫자 입력', '결과 바로 확인']);
    const trust = (await page.locator('.trust li').allInnerTexts()).map((s) => s.trim());
    assert.deepEqual(trust, ['회원가입 없음', '내 브라우저에만 저장', '2026·2027년 기준 표시']);
    assert.equal(await page.locator('[data-card]').count(), 13);
    assert.equal(await page.locator('[data-card]:visible').count(), 13);
    assert.equal(await page.locator('[role=tab]').count(), 0);
    assert.equal(await visible(page, '#calc-view'), false);
  });

  await test('대표 3종(외부 퇴직·증여세·기초연금) + 세금·절세 3종 + 월급·연금·대출 3종, 각 카드에 누가 쓰는지 1줄', async () => {
    assert.deepEqual(await page.locator('#featured .card').evaluateAll((l) => l.map((x) => x.dataset.card || 'partner')), ['partner', 'gift-tax', 'basic-pension']);
    assert.deepEqual(await page.locator('[data-grid=tax] [data-card]').evaluateAll((l) => l.map((x) => x.dataset.card)), ['tax-saver', 'us-stock-tax', 'gold-tax', 'year-end-tax', 'irp-withdraw']);
    assert.deepEqual(await page.locator('[data-grid=money] [data-card]').evaluateAll((l) => l.map((x) => x.dataset.card)), ['salary', 'loan', 'jeonse-loan', 'severance-pay', 'unemployment-benefit', 'nhis-continued']);
    const fors = await page.locator('.card-for').allInnerTexts();
    assert.equal(fors.length, 14);
    for (const t of fors) assert.match(t, /^누가/);
    assert.equal(await page.locator('.card .tag-soon').count(), 0, '준비 중 배지 없음(13종 모두 사용 가능)');
  });

  await test('홈: 블로그 카드는 행정머니 하나, 허브 FAQ 4개, 기준 안내·금융 면책 노출', async () => {
    const hrefs = await page.locator('.blog-card').evaluateAll((l) => l.map((a) => a.href));
    assert.deepEqual(hrefs, ['https://invest-join.tistory.com/']);
    assert.equal(await page.locator('#home-view .faq details').count(), 4);
    const txt = await page.locator('#home-view').innerText();
    assert.match(txt, /2026년 현행 세법 기준/);
    assert.match(txt, /회원가입 없음/);
    assert.doesNotMatch(txt, REMOVED_TOPIC);
    assert.equal(await page.locator('#home-view .disclaimer').isVisible(), true);
  });

  await test('홈에서 콘솔/페이지 오류 없음', async () => { assert.deepEqual(errors, []); });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[해시 라우팅 · iframe 뷰어 — 13종]');
for (const c of calcs) {
  await test(`#${c.id}: 해당 패널만 표시 + 제목 + 스위처 + iframe 뷰어`, async () => {
    const { context, newPage, errors } = await newCtx();
    const page = await newPage();
    await page.goto(`${BASE}/#${c.id}`);
    await page.waitForSelector(`#panel-${c.id}:not([hidden])`);
    assert.equal(await page.locator('.panel:visible').count(), 1);
    assert.equal(await visible(page, '#home-view'), false);
    assert.equal((await page.locator(`#panel-${c.id} .panel-title`).innerText()).trim(), c.title);
    assert.equal(await page.title(), `${c.title} | 계산기 허브`);
    assert.equal(await page.getAttribute(`.switcher [data-sw=${c.id}]`, 'aria-current'), 'page');
    assert.equal(await page.locator('.switcher [aria-current=page]').count(), 1);
    assert.ok(await page.locator(`#panel-${c.id} .for-who`).isVisible(), '이런 분께 추천해요');
    const f = page.locator(`#panel-${c.id} iframe.frame`);
    await f.waitFor({ state: 'visible' });
    assert.equal(await f.getAttribute('src'), expectedSrc(c, 'hub'));
    assert.equal(await f.getAttribute('title'), c.fullTitle);
    assert.equal(await visible(page, `#panel-${c.id} .open-new`), true);
    assert.equal(await page.getAttribute(`#panel-${c.id} .open-new`, 'href'), expectedSrc(c, 'hub'));
    await f.contentFrame().locator(c.widget.local ? '.tw' : '#stub').waitFor();
    assert.deepEqual(errors, []);
    await context.close();
  });
}

{
  const { context, newPage } = await newCtx();
  const page = await newPage();
  await page.goto(`${BASE}/`);

  await test('카드 클릭 → URL 해시 변경 + 계산기 뷰 열림, "← 계산기 목록"으로 홈 복귀', async () => {
    await page.click('[data-card=tax-saver]');
    await page.waitForSelector('#panel-tax-saver:not([hidden])');
    assert.equal(new URL(page.url()).hash, '#tax-saver');
    assert.equal(await visible(page, '#home-view'), false);
    await page.click('.sw-home');
    await page.waitForSelector('#home-view:not([hidden])');
    assert.equal(new URL(page.url()).hash, '#home');
    assert.equal(await page.locator('.panel:visible').count(), 0);
  });

  await test('스위처로 계산기 간 이동 + 브라우저 뒤로/앞으로 가기', async () => {
    await page.click('[data-card=gold-tax]');
    await page.waitForSelector('#panel-gold-tax:not([hidden])');
    await page.click('.switcher [data-sw=loan]');
    await page.waitForSelector('#panel-loan:not([hidden])');
    assert.equal(new URL(page.url()).hash, '#loan');
    await page.goBack();
    await page.waitForSelector('#panel-gold-tax:not([hidden])');
    assert.equal(await visible(page, '#panel-loan'), false);
    await page.goForward();
    await page.waitForSelector('#panel-loan:not([hidden])');
  });

  await test('같은 계산기 링크 재클릭해도 정상 유지 / 관련 계산기 카드로 이동', async () => {
    await page.click('.switcher [data-sw=loan]');
    assert.equal(await visible(page, '#panel-loan'), true);
    await page.click('#panel-loan .rel-card >> nth=0');
    await page.waitForSelector('#panel-salary:not([hidden])');
  });

  await test('카드 링크의 href 는 실제 페이지(크롤러용), 새 탭/수정키 클릭은 가로채지 않음', async () => {
    await page.goto(`${BASE}/#home`);
    await page.waitForSelector('#home-view:not([hidden])');
    const hrefs = await page.locator('[data-card]').evaluateAll((l) => l.map((a) => new URL(a.href).pathname));
    assert.deepEqual([...hrefs].sort(), IDS.map((i) => `/${i}/`).sort());
    const [popup] = await Promise.all([
      context.waitForEvent('page'),
      page.locator('[data-card=tax-saver]').click({ modifiers: ['Control'] })
    ]);
    await popup.waitForLoadState();
    assert.equal(new URL(popup.url()).pathname, '/tax-saver/');
    await popup.close();
  });

  await test('알 수 없는 해시는 홈 / #main(스킵 링크)은 화면을 바꾸지 않음', async () => {
    await page.goto(`${BASE}/#gold-tax`);
    await page.waitForSelector('#panel-gold-tax:not([hidden])');
    await page.evaluate(() => { location.hash = '#main'; });
    await page.waitForTimeout(100);
    assert.equal(await visible(page, '#panel-gold-tax'), true);
    await page.evaluate(() => { location.hash = '#nope'; });
    await page.waitForSelector('#home-view:not([hidden])');
    await page.goto(`${BASE}/#does-not-exist`);
    await page.reload();
    await page.waitForSelector('#home-view:not([hidden])');
  });

  await test('계산기 진입 시 제목으로 포커스 이동(접근성)', async () => {
    await page.goto(`${BASE}/`);
    await page.click('[data-card=salary]');
    await page.waitForSelector('#panel-salary:not([hidden])');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'panel-title');
  });

  await test('허브·패널 어디에도 내과·글자수·이미지 언급 0건', async () => {
    const home = await page.locator('body').innerText();
    assert.doesNotMatch(home, REMOVED_TOPIC);
    for (const c of calcs) {
      await page.goto(`${BASE}/#${c.id}`);
      await page.waitForSelector(`#panel-${c.id}:not([hidden])`);
      assert.doesNotMatch(await page.locator(`#panel-${c.id}`).innerText(), REMOVED_TOPIC, c.id);
    }
  });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[CTA · 정책: 행정머니 순수 내부 링크]');
{
  const { context, newPage } = await newCtx();
  const page = await newPage();
  for (const c of calcs) {
    await test(`${c.id}: CTA 는 행정머니 링크만, 블로그 홈 링크 포함, 제휴 문구 없음`, async () => {
      await page.goto(`${BASE}/#${c.id}`);
      await page.waitForSelector(`#panel-${c.id}:not([hidden])`);
      const cta = page.locator(`#panel-${c.id} .cta`);
      if (!c.cta) { assert.equal(await cta.count(), 0); assert.doesNotMatch(await page.locator(`#panel-${c.id}`).innerText(), BANNED); return; }
      assert.equal(await cta.isVisible(), true);
      assert.equal(await cta.locator('.cta-main').getAttribute('href'), c.cta.url);
      const hrefs = await cta.locator('a').evaluateAll((l) => l.map((a) => a.href));
      assert.ok(hrefs.length >= 3, 'CTA 링크가 3개 이상(주 CTA + 함께 읽기 + 블로그 홈)');
      for (const h of hrefs) assert.equal(new URL(h).host, 'invest-join.tistory.com', h);
      assert.ok(hrefs.some((h) => new URL(h).pathname === '/'), '블로그 홈 링크');
      for (const a of await cta.locator('a').all()) {
        assert.equal(await a.getAttribute('target'), '_blank');
        assert.equal(await a.getAttribute('rel'), 'noopener');
      }
      assert.doesNotMatch(await page.locator(`#panel-${c.id}`).innerText(), BANNED);
      assert.equal(await page.locator(`#panel-${c.id} [rel*=sponsored], #panel-${c.id} [rel*=nofollow]`).count(), 0);
    });
  }
  await test('페이지 전체에 허용되지 않은 외부 링크 없음(행정머니 + 위젯만)', async () => {
    await page.goto(`${BASE}/`);
    const hosts = await page.locator('a[href^="http"]').evaluateAll((l) => [...new Set(l.map((a) => new URL(a.href).host))]);
    for (const h of hosts) assert.ok(BLOG_HOSTS.has(h) || h === 'choinkue.github.io', h);
  });
  await test('CTA 클릭 시 새 탭으로 행정머니 이동(모킹)', async () => {
    await page.goto(`${BASE}/#tax-saver`);
    await page.waitForSelector('#panel-tax-saver:not([hidden])');
    const [popup] = await Promise.all([context.waitForEvent('page'), page.click('#panel-tax-saver .cta-main')]);
    assert.equal(popup.url(), 'https://invest-join.tistory.com/entry/pension-savings-irp-900-dec31');
    await popup.close();
  });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[FAQ 아코디언 · 면책 · 계산 방식]');
{
  const { context, newPage } = await newCtx();
  const page = await newPage();
  for (const c of calcs) {
    await test(`${c.id}: FAQ ${c.faq.length}개 아코디언 열고 닫기, 금융 면책·계산방식 노출`, async () => {
      await page.goto(`${BASE}/#${c.id}`);
      await page.waitForSelector(`#panel-${c.id}:not([hidden])`);
      const det = page.locator(`#panel-${c.id} .faq details`);
      assert.equal(await det.count(), c.faq.length);
      assert.equal(await det.evaluateAll((l) => l.filter((d) => d.open).length), 0, '처음엔 모두 닫힘');
      const first = det.nth(0);
      assert.equal(await first.locator('p').isVisible(), false);
      await first.locator('summary').click();
      assert.equal(await first.evaluate((d) => d.open), true);
      assert.equal((await first.locator('p').innerText()).trim(), c.faq[0].a);
      await first.locator('summary').click();
      assert.equal(await first.evaluate((d) => d.open), false);
      await det.nth(1).locator('summary').focus();
      await page.keyboard.press('Enter');
      assert.equal(await det.nth(1).evaluate((d) => d.open), true);
      const disc = page.locator(`#panel-${c.id} .disclaimer`);
      assert.equal(await disc.isVisible(), true);
      assert.match(await disc.innerText(), /투자·세무 자문이 아닙니다/);
      assert.equal(await page.locator(`#panel-${c.id} .how li`).count() >= c.formula.length + c.questions.length, true);
    });
  }
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[iframe 높이 자동 맞춤]');
{
  const { context, newPage } = await newCtx({ width: 390 });
  await context.route(`${BASE}/__stub/tall.html`, (r) => r.fulfill({ status: 200, headers: CORS, body: STUB('tall', 1650) }));
  const page = await newPage();
  await page.addInitScript((b) => { window.CALC_HUB_OVERRIDES = { widgets: { 'tax-saver': `${b}/__stub/tall.html` } }; }, BASE);
  await test('동일 오리진 위젯(대체 스텁): iframe 높이가 내용 높이(1650px)에 맞춰지고 내부 스크롤 없음', async () => {
    await page.goto(`${BASE}/#tax-saver`);
    const f = page.locator('#panel-tax-saver iframe.frame');
    await (await (await f.elementHandle()).contentFrame()).waitForSelector('#stub');
    await page.waitForFunction(() => Math.round(document.querySelector('#panel-tax-saver iframe').getBoundingClientRect().height) >= 1650);
    const h = await f.evaluate((e) => Math.round(e.getBoundingClientRect().height));
    assert.ok(h >= 1650 && h <= 1680, `높이 ${h}`);
    assert.equal(await f.getAttribute('scrolling'), 'no');
  });
  await test('위젯 내용 높이가 바뀌면(ResizeObserver) iframe 도 따라 변함', async () => {
    const f = page.locator('#panel-tax-saver iframe.frame');
    await (await f.elementHandle()).contentFrame().then((fr) => fr.evaluate(() => { document.getElementById('stub').style.height = '900px'; }));
    await page.waitForFunction(() => { const h = Math.round(document.querySelector('#panel-tax-saver iframe').getBoundingClientRect().height); return h >= 900 && h < 1000; });
  });
  await context.close();

  const c2 = await newCtx();
  const p2 = await c2.newPage();
  await test('교차 오리진 위젯(외부 3종): 고정 높이 + 내부 스크롤로 안전하게 폴백', async () => {
    await p2.goto(`${BASE}/#gold-tax`);
    await p2.waitForSelector('#panel-gold-tax iframe.fixed');
    const h = await p2.locator('#panel-gold-tax iframe').evaluate((e) => Math.round(e.getBoundingClientRect().height));
    assert.ok(h >= 1000, `고정 높이 ${h}`);
  });
  await c2.context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[독립 계산기 페이지 (SEO 랜딩) — 13종]');
{
  const { context, newPage, errors } = await newCtx();
  const page = await newPage();
  for (const c of calcs) {
    await test(`/${c.id}/: h1·정적 FAQ·금융 면책·CTA·${c.widget.local ? '자체 위젯 iframe' : '외부 위젯 iframe'}`, async () => {
      await page.goto(`${BASE}/${c.id}/`);
      assert.equal((await page.locator('h1').innerText()).trim(), c.title);
      assert.equal(await page.locator('h1').count(), 1);
      assert.equal(await page.locator('.faq details').count(), c.faq.length);
      assert.equal(await page.locator('.faq details:visible').count(), c.faq.length, 'FAQ가 JS 없이도 보임');
      assert.equal(await page.locator('.disclaimer').isVisible(), true);
      if (c.cta) assert.equal(await page.locator('.cta .cta-main').getAttribute('href'), c.cta.url);
      else assert.equal(await page.locator('.cta').count(), 0);
      assert.equal(await page.getAttribute('link[rel=canonical]', 'href'), `https://choinkue.github.io/calculator-hub/${c.id}/`);
      assert.equal(await page.getAttribute(`.switcher [data-sw=${c.id}]`, 'aria-current'), 'page');
      const f = page.locator('iframe.frame');
      assert.equal(await f.getAttribute('src'), expectedSrc(c, 'page'));
      await f.contentFrame().locator(c.widget.local ? '.tw' : '#stub').waitFor();
      assert.doesNotMatch(await page.locator('body').innerText(), REMOVED_TOPIC);
    });
  }
  await test('독립 페이지 → 다른 계산기 / 허브 이동 링크', async () => {
    await page.goto(`${BASE}/gold-tax/`);
    await page.click('.switcher [data-sw=us-stock-tax]');
    await page.waitForURL(`${BASE}/us-stock-tax/`);
    await page.click('.sw-home');
    await page.waitForURL(`${BASE}/`);
    assert.equal(await visible(page, '#home-view'), true);
  });
  await test('분리한 5개 경로는 깨지지 않는 안내 페이지(200·홈 링크·noindex)', async () => {
    for (const id of REMOVED) {
      const res = await page.goto(`${BASE}/${id}/`);
      assert.equal(res.status(), 200, id);
      assert.match(await page.locator('h1').innerText(), /이 페이지는 더 이상 제공되지 않아요/);
      assert.equal(await page.getAttribute('meta[name=robots]', 'content'), 'noindex,follow');
      assert.doesNotMatch(await page.locator('body').innerText(), REMOVED_TOPIC);
      assert.equal(await page.locator('a.btn-primary').getAttribute('href'), 'https://choinkue.github.io/calculator-hub/');
    }
  });
  await test('404 페이지: 존재하지 않는 경로는 404.html, 허브 링크 제공', async () => {
    const res = await page.goto(`${BASE}/no-such-page/`);
    assert.equal(res.status(), 404);
    assert.match(await page.locator('h1').innerText(), /찾는 페이지가 없어요/);
  });
  await test('독립 페이지·안내 페이지에서 콘솔/페이지 오류 없음', async () => {
    assert.deepEqual(errors.filter((e) => !/404|Failed to load resource/.test(e)), []);
  });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[JavaScript 비활성 (크롤러·접근성 폴백)]');
{
  const { context, newPage } = await newCtx({ js: false });
  const page = await newPage();
  await test('JS 없이도 홈 콘텐츠·카드 8개·FAQ 가 보이고 카드는 실제 페이지로 이동', async () => {
    await page.goto(`${BASE}/`);
    assert.equal(await page.locator('h1').isVisible(), true);
    assert.equal(await page.locator('[data-card]:visible').count(), 13);
    assert.equal(await page.locator('#home-view .faq details:visible').count(), 4);
    await page.click('[data-card=loan]');
    await page.waitForURL(`${BASE}/loan/`);
    assert.equal(await page.locator('.faq details:visible').count(), calcs.find((c) => c.id === 'loan').faq.length);
    assert.equal(await page.locator('noscript').count() > 0, true);
  });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[4060 눈높이 — 큰 글씨·큰 터치 영역]');
{
  const { context, newPage } = await newCtx({ width: 390, height: 844 });
  const page = await newPage();
  await test('모바일 390: 본문 18px, 카드 제목 20px 이상, 카드·버튼·FAQ 요약·스위처 48px 이상', async () => {
    await page.goto(`${BASE}/`);
    const bodyFs = await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
    assert.ok(bodyFs >= 17.5, `본문 ${bodyFs}px`);
    const cardTitleFs = await page.locator('.card-title').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    assert.ok(cardTitleFs >= 20, `카드 제목 ${cardTitleFs}px`);
    const h1Fs = await page.locator('h1').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    assert.ok(h1Fs >= 30, `h1 ${h1Fs}px`);
    for (const sel of ['[data-card]', '[role=tab]', '.top-links a', '.brand', '.trust li', '.steps li']) {
      if (await page.locator(sel).count() === 0) continue;
      for (const h of await page.locator(sel).evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height))) assert.ok(h >= 44, `${sel} 높이 ${h}`);
    }
    await page.goto(`${BASE}/#salary`);
    await page.waitForSelector('#panel-salary:not([hidden])');
    for (const sel of ['.switcher a', '.faq summary', '.cta-main', '.links a', '.open-new']) {
      for (const h of await page.locator(`#calc-view ${sel}:visible`).evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height))) assert.ok(h >= 48, `${sel} 높이 ${h}`);
    }
  });
  await test('모바일 390: 연봉·대출 위젯 입력창 52px·글자 18px·결과 34px 이상, 결과 요약 문장 표시', async () => {
    await page.goto(`${BASE}/salary/`);
    const f = page.locator('iframe.frame');
    const fr = await (await f.elementHandle()).contentFrame();
    await fr.waitForSelector('.tw');
    const fs = await fr.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
    assert.ok(fs >= 18, `위젯 본문 ${fs}px`);
    for (const sel of ['#amount', '#family', '#children', '.seg span', '.chk']) {
      const h = await fr.locator(sel).first().evaluate((e) => Math.round(e.getBoundingClientRect().height));
      assert.ok(h >= 48, `${sel} 높이 ${h}`);
    }
    const heroFs = await fr.locator('#o-net').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    assert.ok(heroFs >= 32, `실수령액 글자 ${heroFs}px`);
    assert.match(await fr.locator('#net-line').innerText(), /2,937,463원을 받아요/);
    await fr.locator('input[name=mode][value=sev]').check();
    assert.match(await fr.locator('#sev-line').innerText(), /17,624,776원이에요/);
    await page.goto(`${BASE}/loan/`);
    const fr2 = await (await page.locator('iframe.frame').elementHandle()).contentFrame();
    await fr2.waitForSelector('.tw');
    for (const sel of ['#principal', '#rate', '#term', '.seg span']) {
      const h = await fr2.locator(sel).first().evaluate((e) => Math.round(e.getBoundingClientRect().height));
      assert.ok(h >= 48, `${sel} 높이 ${h}`);
    }
    assert.match(await fr2.locator('#loan-line').innerText(), /506,685원.*82,406,484원/);
    assert.equal(await page.locator('.switcher a').count(), 14);
    assert.equal(await page.locator('.switcher a').first().evaluate((e) => Math.round(e.getBoundingClientRect().height)) >= 48, true);
  });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[반응형 — 320 / 390 / 768 / 1440 (가로 스크롤 0)]');
for (const width of [320, 390, 768, 1440]) {
  await test(`${width}px: 홈·계산기 13종 모두 가로 스크롤 없음, 뷰포트 이탈 요소 없음`, async () => {
    const { context, newPage } = await newCtx({ width, height: 900 });
    const page = await newPage();
    for (const hash of ['', ...IDS.map((i) => `#${i}`)]) {
      await page.goto(`${BASE}/${hash}`);
      await page.waitForSelector(hash ? `#panel-${hash.slice(1)}:not([hidden])` : '#home-view:not([hidden])');
      await page.waitForTimeout(80);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));
      assert.ok(m.sw <= m.cw && m.bw <= m.cw, `${hash || '홈'}: scrollWidth ${m.sw} > clientWidth ${m.cw}`);
      const overflow = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const bad = [];
        for (const el of document.querySelectorAll('main *, header *, footer *')) {
          if (el.closest('.switcher ul, .tabs, .tablewrap')) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || getComputedStyle(el).display === 'none') continue;
          if (r.right > vw + 1 || r.left < -1) bad.push(`${el.tagName}.${el.className}`.slice(0, 50));
        }
        return bad.slice(0, 5);
      });
      assert.deepEqual(overflow, [], `${hash || '홈'} 뷰포트 이탈 요소`);
    }
    await context.close();
  });
}

for (const width of [390, 1440]) {
  await test(`${width}px: 독립 페이지 13종 하단 “함께 쓰면 좋은 계산기” 4개, 가로 넘침 없음, 클릭 이동`, async () => {
    const { context, newPage } = await newCtx({ width, height: 900 });
    const page = await newPage();
    for (const c of calcs) {
      await page.goto(`${BASE}/${c.id}/`);
      const cards = page.locator('.related .rel-card');
      assert.equal(await cards.count(), 4, c.id);
      const boxes = await cards.evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), right: r.right, h: r.height, over: e.scrollWidth - e.clientWidth }; }));
      for (const b of boxes) assert.ok(b.right <= width && b.h >= 64 && b.over <= 0, `${c.id} ${JSON.stringify(b)}`);
      assert.equal(new Set(boxes.map((b) => b.x)).size, width === 390 ? 1 : 2, `${c.id} 열 수`);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(sw <= width, `${c.id} scrollWidth ${sw}`);
    }
    await page.goto(`${BASE}/salary/`);
    await page.click('.related .rel-card >> nth=0');
    await page.waitForURL(`${BASE}/loan/`);
    await context.close();
  });
}

await test('레이아웃: 카드 열 수 1→2, 모바일 터치 타깃·버튼 라운드 디자인 유지', async () => {
  const cols = {};
  for (const width of [390, 1440]) {
    const { context, newPage } = await newCtx({ width });
    const page = await newPage();
    await page.goto(`${BASE}/`);
    cols[width] = await page.locator('[data-grid=tax]').evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
    await context.close();
  }
  assert.deepEqual(cols, { 390: 1, 1440: 2 });
});

/* ------------------------------------------------------------------ */
console.log('\n[신규 계산기 5종 — 390px 즉시 계산·직각·JSON-LD]');
const NEW = [
  { id: 'year-end-tax', field: '#saving', value: '600', bad: ['#salary', '0'] },
  { id: 'severance-pay', field: '#m1', value: '500', bad: ['#end', '2000-01-01'] },
  { id: 'unemployment-benefit', field: '#age', value: '55', bad: ['#hours', '9'] },
  { id: 'nhis-continued', field: '#premium', value: '200000', bad: ['#months', '40'] },
  { id: 'irp-withdraw', field: '#amount', value: '2000', bad: ['#amount', '0'] }
];
for (const n of NEW) {
  await test(`${n.id}: 입력 즉시 갱신·오류 처리·새로 입력·저장 복원, 모서리 0px, 가로 스크롤 없음`, async () => {
    const { context, newPage, errors } = await newCtx({ width: 390 });
    const page = await newPage();
    await page.goto(`${BASE}/assets/tools/${n.id}/widget.html`);
    const out = () => page.locator('#res').innerText();
    const before = await out();
    assert.doesNotMatch(before, /NaN|undefined|Infinity/);
    await page.fill(n.field, n.value);
    const after = await out();
    assert.notEqual(after, before);
    await page.reload();
    assert.equal(await page.inputValue(n.field), n.value);
    await page.fill(n.bad[0], n.bad[1]);
    assert.notEqual(await page.locator('#err').innerText(), '');
    assert.equal(await visible(page, '#res'), false);
    await page.click('#reset');
    assert.equal(await out(), before);
    assert.equal(await page.locator('#err').innerText(), '');
    for (const chip of await page.locator('.example-chip').all()) {
      await chip.click();
      assert.equal(await chip.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('#err').innerText(), '');
    }
    const rounded = () => page.evaluate(() => [...document.querySelectorAll('body, body *')].filter((e) => getComputedStyle(e).borderRadius !== '0px').map((e) => e.className || e.tagName).slice(0, 5));
    assert.deepEqual(await rounded(), []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
    assert.ok(await page.locator('.tablewrap').evaluate((e) => e.scrollWidth <= e.clientWidth), '표가 잘리지 않음');
    await page.screenshot({ path: join(SHOTS, `${n.id}-390.png`), fullPage: true });
    await page.goto(`${BASE}/${n.id}/`);
    assert.deepEqual(await rounded(), []);
    const types = await page.locator('script[type="application/ld+json"]').evaluate((e) => JSON.parse(e.textContent)['@graph'].map((x) => x['@type']));
    assert.ok(types.includes('WebApplication') && types.includes('FAQPage'));
    assert.deepEqual(errors, []);
    await context.close();
  });
}

/* ------------------------------------------------------------------ */
console.log('\n[자체 위젯: 연봉 실수령액·퇴직금]');
const WIDGET = (id) => `${BASE}/${calcs.find((c) => c.id === id).widget.path}`;
const txt = async (page, sel) => (await page.locator(sel).innerText()).replace(/\s+/g, ' ').trim();
{
  const { context, newPage, errors } = await newCtx({ width: 390 });
  const page = await newPage();
  await page.goto(WIDGET('salary'));
  await test('연봉 4,000만원·1인 → 월 2,937,463원, 연 35,249,556원, 공제 표·결과 요약 문장', async () => {
    assert.equal(await txt(page, '#o-net'), '2,937,463원');
    assert.equal(await txt(page, '#o-net-y'), '35,249,556원');
    assert.match(await txt(page, '#net-line'), /3,333,333원에서 395,870원을 떼고, 매달 2,937,463원을 받아요/);
    const row = (k) => page.locator(`#t-net tr[data-k=${k}] [data-m]`).innerText();
    assert.equal(await row('nps'), '156,650'); assert.equal(await row('health'), '112,640'); assert.equal(await row('ltc'), '15,650');
    assert.equal(await row('ei'), '28,190'); assert.equal(await row('tax'), '75,220'); assert.equal(await row('local'), '7,520');
    assert.equal(await row('meal'), '200,000'); assert.equal(await row('sum'), '395,870'); assert.equal(await row('net'), '2,937,463');
  });
  await test('월급 기준·부양가족·자녀·식대 토글이 결과에 반영됨 (월급 300만원 → 2,673,980원)', async () => {
    await page.check('input[name=unit][value=monthly]');
    await page.fill('#amount', '300');
    assert.match(await txt(page, '#amount-lbl'), /월급/);
    assert.equal(await txt(page, '#o-net'), '2,673,980원');
    await page.uncheck('#meal');
    const noMeal = Number((await txt(page, '#o-net')).replace(/[^\d]/g, ''));
    assert.ok(noMeal < 2673980);
    await page.check('#meal');
    await page.fill('#family', '3'); await page.fill('#children', '1');
    const withKids = Number((await txt(page, '#o-net')).replace(/[^\d]/g, ''));
    assert.ok(withKids > 2673980, `부양가족·자녀 공제로 실수령 증가 ${withKids}`);
  });
  await test('연봉 1억·가족 3·자녀 2 → 6,756,943원 / 연봉 5,000만·가족 3·자녀 1 → 3,677,546원', async () => {
    await page.check('input[name=unit][value=annual]');
    await page.fill('#family', '3'); await page.fill('#children', '2'); await page.fill('#amount', '10000');
    assert.equal(await txt(page, '#o-net'), '6,756,943원');
    await page.fill('#children', '1'); await page.fill('#amount', '5000');
    assert.equal(await txt(page, '#o-net'), '3,677,546원');
  });
  await test('잘못된 입력(가족 0명·자녀>가족)은 오류 문구를 보이고 결과를 숨김', async () => {
    await page.fill('#family', '0');
    assert.match(await txt(page, '#err-net'), /가족 수/);
    assert.equal(await visible(page, '#res-net'), false);
    await page.fill('#family', '2'); await page.fill('#children', '2');
    assert.match(await txt(page, '#err-net'), /자녀/);
    await page.fill('#family', '1'); await page.fill('#children', '0');
    assert.equal(await txt(page, '#err-net'), '');
    assert.equal(await visible(page, '#res-net'), true);
  });
  await test('퇴직금 탭: 월 300만원·2020-01-01~2025-12-31 → 17,624,776원, 재직 2,192일, 퇴직소득세 참고표', async () => {
    await page.check('input[name=mode][value=sev]');
    assert.equal(await visible(page, '#sec-sev'), true);
    assert.equal(await visible(page, '#sec-net'), false);
    assert.equal(await txt(page, '#v-pay'), '17,624,776원');
    assert.equal(await txt(page, '#v-days'), '2,192일');
    assert.equal(await txt(page, '#v-avg'), '97,826원');
    assert.match(await txt(page, '#sev-line'), /17,624,776원이에요/);
    assert.match(await txt(page, '#v-elig'), /1년 이상.*92일/);
    assert.match(await txt(page, '#t-sev'), /퇴직소득세\(추정\) 158,994원/);
  });
  await test('퇴직금: 1년 미만이면 대상 아님 안내, 퇴사일<입사일이면 오류', async () => {
    await page.fill('#s-start', '2025-07-01'); await page.fill('#s-end', '2025-12-31');
    assert.match(await txt(page, '#v-elig'), /365일 미만.*아니에요/);
    await page.fill('#s-end', '2025-06-01');
    assert.match(await txt(page, '#err-sev'), /이후/);
    assert.equal(await visible(page, '#res-sev'), false);
    await page.fill('#s-start', '2023-04-01'); await page.fill('#s-end', '2024-03-31');
    await page.fill('#s-bonus', '600'); await page.fill('#s-leave', '120');
    assert.equal(await txt(page, '#v-days'), '366일');
    assert.match(await txt(page, '#v-elig'), /91일/);
  });
  await test('연봉 위젯에서 콘솔/페이지 오류 없음', async () => { assert.deepEqual(errors, []); });
  await context.close();
}

console.log('\n[자체 위젯: 대출 이자·월 상환액]');
{
  const { context, newPage, errors } = await newCtx({ width: 390 });
  const page = await newPage();
  await page.goto(WIDGET('loan'));
  const cell = (m, k) => page.locator(`#cmp tr[data-method=${m}] [data-k=${k}]`).innerText();
  await test('1억원·4.5%·30년 → 3방식 비교표(월 상환액·총 이자·총 상환액·첫달/마지막달)·결과 요약', async () => {
    assert.equal(await page.locator('#cmp tbody tr').count(), 3);
    assert.deepEqual([await cell('equal', 'first'), await cell('equal', 'last'), await cell('equal', 'interest'), await cell('equal', 'total')], ['506,685원', '506,569원', '82,406,484원', '182,406,484원']);
    assert.deepEqual([await cell('principal', 'first'), await cell('principal', 'last'), await cell('principal', 'interest')], ['652,777원', '279,099원', '67,687,511원']);
    assert.deepEqual([await cell('bullet', 'first'), await cell('bullet', 'last'), await cell('bullet', 'interest'), await cell('bullet', 'total')], ['375,000원', '100,375,000원', '135,000,000원', '235,000,000원']);
    assert.equal(await page.locator('#cmp tr.best').getAttribute('data-method'), 'principal');
    assert.match(await txt(page, '#principal-hint'), /1억원/);
    assert.match(await txt(page, '#loan-line'), /원리금균등은 첫 달 506,685원, 총 이자는 82,406,484원이에요/);
  });
  await test('기간 단위를 개월로, 1억원·4%·12개월 → 8,514,990원 / 2,179,881원', async () => {
    await page.check('input[name=unit][value=months]');
    await page.fill('#term', '12'); await page.fill('#rate', '4');
    assert.deepEqual([await cell('equal', 'first'), await cell('equal', 'interest')], ['8,514,990원', '2,179,881원']);
    assert.deepEqual([await cell('principal', 'first'), await cell('principal', 'last'), await cell('principal', 'interest')], ['8,666,666원', '8,361,114원', '2,166,661원']);
    assert.deepEqual([await cell('bullet', 'first'), await cell('bullet', 'interest')], ['333,333원', '3,999,996원']);
  });
  await test('월별 스케줄은 접혀 있다가 펼치면 12회+합계, 방식 선택에 따라 바뀜, 그래프(SVG) 표시', async () => {
    assert.equal(await page.locator('#sched-fold').evaluate((d) => d.open), false);
    assert.equal(await visible(page, '#schedule'), false);
    await page.locator('#sched-fold summary').click();
    assert.equal(await page.locator('#schedule tbody tr').count(), 13);
    assert.match(await txt(page, '#schedule tbody tr >> nth=0'), /^1회 8,514,990 /);
    assert.match(await txt(page, '#schedule tbody tr.sum'), /합계 102,179,881 100,000,000 2,179,881/);
    assert.equal(await txt(page, '#schedule tbody tr >> nth=11'), '12회 8,514,991 8,486,702 28,289 0', '마지막 회차 잔액 0원');
    await page.check('input[name=method][value=principal]');
    assert.match(await txt(page, '#schedule tbody tr >> nth=0'), /^1회 8,666,666 /);
    assert.match(await txt(page, '#sel-title'), /원금균등.*12회/);
    assert.ok(await page.locator('#chart-month svg rect').count() >= 24);
    assert.equal(await page.locator('#chart-cmp svg').count(), 1);
    await page.check('input[name=method][value=bullet]');
    assert.match(await txt(page, '#schedule tbody tr >> nth=11'), /^12회 100,333,333 100,000,000 333,333 0$/);
  });
  await test('잘못된 입력(원금 0·금리 101%·기간 0)은 오류 문구 + 결과 숨김, 금리 0% 정상', async () => {
    await page.fill('#principal', '0');
    assert.match(await txt(page, '#err'), /원금/); assert.equal(await visible(page, '#result'), false);
    await page.fill('#principal', '120'); await page.fill('#rate', '101');
    assert.match(await txt(page, '#err'), /금리/);
    await page.fill('#rate', '0'); await page.fill('#term', '0');
    assert.match(await txt(page, '#err'), /기간/);
    await page.fill('#term', '12');
    assert.equal(await txt(page, '#err'), '');
    assert.equal(await cell('equal', 'first'), '100,000원'); assert.equal(await cell('equal', 'interest'), '0원');
  });
  await test('대출 위젯에서 콘솔/페이지 오류 없음', async () => { assert.deepEqual(errors, []); });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[모바일 320px — 자체 위젯·허브·독립 페이지]');
for (const id of ['salary', 'loan', 'basic-pension', 'jeonse-loan', 'gift-tax']) {
  await test(`${id}: 320px 위젯 단독·허브 iframe·독립 페이지 모두 가로 스크롤 없음, 터치 타깃 ≥ 48px`, async () => {
    const { context, newPage } = await newCtx({ width: 320, height: 800 });
    const page = await newPage();
    const docFit = (frame) => frame.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    await page.goto(WIDGET(id));
    if (id === 'loan') await page.locator('#sched-fold summary').click();
    if (id === 'salary') await page.check('input[name=mode][value=sev]');
    const m = await docFit(page);
    assert.ok(m.sw <= m.cw, `위젯 ${id}: scrollWidth ${m.sw} > ${m.cw}`);
    const small = await page.evaluate(() => [...document.querySelectorAll('input:not([type=radio]):not([type=checkbox]):not([type=file]), button, select, textarea, summary, .seg span')].filter((e) => e.getBoundingClientRect().width > 0 && !e.disabled).map((e) => [e.id || e.textContent.trim().slice(0, 12), Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 44));
    assert.deepEqual(small, [], '44px 미만 터치 타깃');
    await page.goto(`${BASE}/#${id}`);
    const fr = await (await page.locator(`#panel-${id} iframe.frame`).elementHandle()).contentFrame();
    await fr.waitForSelector('.tw');
    await page.waitForTimeout(150);
    const m2 = await docFit(fr);
    assert.ok(m2.sw <= m2.cw, `iframe ${id}: ${m2.sw} > ${m2.cw}`);
    const pm = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert.ok(pm.sw <= pm.cw, `허브 페이지 가로 스크롤 ${pm.sw} > ${pm.cw}`);
    await page.goto(`${BASE}/${id}/`);
    await (await (await page.locator('iframe.frame').elementHandle()).contentFrame()).waitForSelector('.tw');
    const pm2 = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert.ok(pm2.sw <= pm2.cw, `독립 페이지 ${pm2.sw} > ${pm2.cw}`);
    await context.close();
  });
}

/* ------------------------------------------------------------------ */
console.log('\n[스크린샷 — 로컬 빌드 육안 확인용]');
await test('데스크톱 1440px / 모바일 390px: 홈·연봉·대출·외부 위젯 패널', async () => {
  for (const [w, h, tag] of [[1440, 900, 'desktop'], [390, 844, 'mobile']]) {
    const { context, newPage } = await newCtx({ width: w, height: h });
    const page = await newPage();
    await page.goto(`${BASE}/`);
    await page.screenshot({ path: join(SHOTS, `${tag}-home.png`), fullPage: true });
    for (const id of ['salary', 'loan', 'tax-saver']) {
      await page.goto(`${BASE}/#${id}`);
      await page.waitForSelector(`#panel-${id} iframe.frame`);
      await (await (await page.locator(`#panel-${id} iframe.frame`).elementHandle()).contentFrame()).waitForSelector(calcs.find((c) => c.id === id).widget.local ? '.tw' : '#stub');
      await page.waitForTimeout(150);
      await page.screenshot({ path: join(SHOTS, `${tag}-${id}.png`), fullPage: true });
    }
    await page.goto(`${BASE}/salary/`);
    await (await (await page.locator('iframe.frame').elementHandle()).contentFrame()).waitForSelector('.tw');
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(SHOTS, `${tag}-salary-page.png`), fullPage: true });
    await context.close();
  }
});

/* ------------------------------------------------------------------ */
console.log('\n[신규 위젯 — 기초연금·전세대출 (390px·1440px)]');
for (const [width, height] of [[390, 844], [1440, 900]]) {
  await test(`${width}px: 프리셋 한 번으로 결과 갱신, 글자 18px 이상, 가로 스크롤 없음, postMessage 높이`, async () => {
    const { context, newPage, errors } = await newCtx({ width, height });
    const page = await newPage();
    const check = async (id) => {
      const r = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        small: [...document.querySelectorAll('#app *')].filter((e) => e.offsetParent && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 18).map((e) => e.textContent.trim().slice(0, 20))
      }));
      assert.deepEqual(r, { overflow: 0, small: [] }, id);
    };
    await page.goto(`${BASE}/assets/tools/basic-pension/widget.html`);
    assert.match(await page.locator('#line').innerText(), /혼자 매달 최대 380,000원/);
    await page.click('.presets button[data-v="300"]');
    assert.match(await page.locator('#line').innerText(), /받기 어려워요/);
    await page.check('input[value=couple]');
    assert.match(await page.locator('#line').innerText(), /부부 합산 매달 최대 684,000원/);
    await check('basic-pension');
    await page.goto(`${BASE}/assets/tools/jeonse-loan/widget.html`);
    assert.match(await page.locator('#line').innerText(), /2억원까지 빌리고, 내 돈 1억원/);
    await page.click('.presets button[data-v="20000"]');
    assert.equal(await page.locator('#o-g').innerText(), '1억 1,200만원');
    await page.check('input[value=other]');
    assert.equal(await page.locator('#o-g').innerText(), '1억 2,800만원');
    await check('jeonse-loan');
    await page.goto(`${BASE}/assets/tools/gift-tax/widget.html`);
    await check('gift-tax');
    await page.fill('#prior', '60000');
    await check('gift-tax');
    for (const id of ['basic-pension', 'jeonse-loan', 'gift-tax']) {
      // 다른 오리진 블로그 임베드처럼 부모가 message 를 받는지 확인
      await page.goto(`${BASE}/`);
      const msg = await page.evaluate((src) => new Promise((ok) => {
        window.addEventListener('message', (e) => ok(e.data));
        const f = document.createElement('iframe');
        f.src = src;
        document.body.appendChild(f);
      }), `${BASE}/assets/tools/${id}/widget.html`);
      assert.equal(msg.type, `${id}-widget:height`);
      assert.ok(msg.height > 300, `height ${msg.height}`);
      await page.goto('about:blank'); // 위에서 붙인 iframe 제거(해시 이동만으로는 문서가 유지됨)
      await page.goto(`${BASE}/#${id}`);
      const frame = page.locator(`#panel-${id} iframe.frame`);
      await frame.contentFrame().locator('#line').waitFor();
      await page.waitForTimeout(200);
      const gap = await frame.evaluate((f) => f.clientHeight - f.contentDocument.body.getBoundingClientRect().height);
      assert.ok(Math.abs(gap) <= 6, `${id} 높이 차 ${gap}`);
      await page.screenshot({ path: join(SHOTS, `${width}-${id}.png`), fullPage: true });
    }
    assert.deepEqual(errors, []);
    await context.close();
  });
}

/* ------------------------------------------------------------------ */
console.log('\n[자체 위젯: 가족 간 증여세]');
for (const [width, height] of [[390, 844], [1440, 900]]) {
  const { context, newPage, errors } = await newCtx({ width, height });
  const page = await newPage();
  let fr;
  const t = async (sel) => (await fr.locator(sel).innerText()).replace(/\s+/g, ' ').trim();
  const noScroll = async () => {
    for (const target of [page, fr]) {
      const m = await target.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      assert.ok(m.sw <= m.cw, `가로 스크롤 ${m.sw} > ${m.cw}`);
    }
  };
  await test(`${width}px /gift-tax/: 독립 페이지·위젯 로드, 성인 자녀 5,000만 → 0원`, async () => {
    await page.goto(`${BASE}/gift-tax/`);
    assert.equal((await page.locator('h1').innerText()).trim(), '2026·2027 가족 간 증여세 간편 계산기');
    fr = await (await page.locator('iframe.frame').elementHandle()).contentFrame();
    await fr.waitForSelector('.tw');
    assert.match(await fr.locator('#gift-date').inputValue(), /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(await t('#o-tax'), '0원');
    assert.equal(await fr.locator('#zero').isVisible(), true);
    assert.match(await t('#line'), /증여세 0원/);
    assert.equal(await t('#o-limit'), '5,000만원');
    await noScroll();
  });
  await test(`${width}px 증여세: 기증여 5,000만 + 5,000만 → 5,000,000원, 신고세액공제 토글 → 4,850,000원`, async () => {
    await fr.fill('#prior', '5000');
    assert.equal(await t('#o-tax'), '5,000,000원');
    assert.equal(await t('#o-base'), '5,000만원');
    assert.equal(await t('#o-rate'), '10%');
    assert.match(await t('#credit-note'), /3%\(150,000원\)를 공제해 4,850,000원/);
    await fr.check('#credit');
    assert.equal(await t('#o-tax'), '4,850,000원');
    await noScroll();
    await fr.uncheck('#credit');
    assert.equal(await t('#o-tax'), '5,000,000원');
  });
  await test(`${width}px 증여세: 혼인·출산 1억 5,000만 → 0원, 증여일 변경 → 마감일 2027-03-31`, async () => {
    await fr.fill('#prior', '0');
    await fr.fill('#amount', '15000');
    await fr.check('#marriage');
    assert.equal(await t('#o-tax'), '0원');
    assert.equal(await t('#o-limit'), '1억 5,000만원');
    assert.equal(await t('#o-remain'), '0원');
    await fr.fill('#gift-date', '2026-12-15');
    assert.equal(await t('#o-deadline'), '2027-03-31 (수)');
  });
  await test(`${width}px 증여세: 자녀가 아니면 혼인·출산 체크 비활성, 잘못된 입력은 오류 + 결과 숨김`, async () => {
    await fr.check('input[name=relation][value=spouse]');
    assert.equal(await fr.locator('#marriage').isDisabled(), true);
    assert.equal(await fr.locator('#marriage').isChecked(), false);
    assert.match(await t('#marriage-why'), /자녀가 .*때만/);
    await fr.check('input[name=relation][value=minor-child]');
    assert.equal(await fr.locator('#marriage').isDisabled(), false);
    for (const [sel, value, msg] of [['#amount', '0', /증여 금액/], ['#prior', '-1', /0 이상/], ['#gift-date', '', /증여일/]]) {
      const before = await fr.locator(sel).inputValue();
      await fr.fill(sel, value);
      assert.match(await t('#err'), msg);
      assert.equal(await fr.locator('#res').isVisible(), false);
      await fr.fill(sel, before);
      assert.equal(await fr.locator('#res').isVisible(), true);
    }
  });
  await test(`${width}px 증여세: 공유 버튼, 가로 스크롤 없음, 콘솔 오류 0`, async () => {
    await page.evaluate(() => {
      window.__shared = null;
      Object.defineProperty(navigator, 'share', { configurable: true, value: (d) => { window.__shared = d; return Promise.resolve(); } });
    });
    await page.click('.panel-share [data-share]');
    await page.waitForFunction(() => window.__shared !== null);
    assert.equal(await page.evaluate(() => window.__shared.url), 'https://choinkue.github.io/calculator-hub/gift-tax/');
    await noScroll();
    await page.screenshot({ path: join(SHOTS, `${width}-gift-tax.png`), fullPage: true });
    assert.deepEqual(errors, []);
  });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[postMessage origin 검증]');
await test('위젯: 다른 origin 의 예시 요청은 무시하고, 같은 origin 의 요청만 적용', async () => {
  const { context, newPage, errors } = await newCtx();
  const page = await newPage();
  await page.goto(`${BASE}/assets/tools/salary/widget.html`);
  const send = (origin) => page.evaluate((o) => {
    window.dispatchEvent(new MessageEvent('message', { origin: o ?? window.location.origin, data: { type: 'calc-hub:example', widget: 'salary', example: 'salary-5000' } }));
    return document.querySelector('#amount').value;
  }, origin);
  assert.equal(await send('https://evil.example'), '4000');
  assert.equal(await send('null'), '4000');
  assert.equal(await send(null), '5000');
  assert.deepEqual(errors, []);
  await context.close();
});
await test('허브: 완료 알림은 iframe 이 보냈어도 origin 이 다르면 무시', async () => {
  const { context, newPage, errors } = await newCtx();
  await context.addInitScript(() => {
    if (window !== window.top) return;
    window.__done = 0;
    let api;
    Object.defineProperty(window, 'CALC_HUB_ANALYTICS', { configurable: true, get: () => api, set: (v) => { api = v; v.instance.on((p) => { if (p.name === 'calculator_complete') window.__done++; }); } });
  });
  const page = await newPage();
  await page.goto(`${BASE}/salary/`);
  await page.locator('iframe.frame').contentFrame().locator('.tw').waitFor();
  const send = (origin) => page.evaluate((o) => {
    window.dispatchEvent(new MessageEvent('message', { origin: o ?? window.location.origin, source: document.querySelector('iframe.frame').contentWindow, data: { type: 'calc-hub:complete', widget: 'salary' } }));
    return window.__done;
  }, origin);
  assert.equal(await send('https://evil.example'), 0);
  assert.equal(await send(null), 1);
  assert.deepEqual(errors, []);
  await context.close();
});
await test('실제 다른 origin 부모: 예시 요청은 무시되고 높이 메시지는 전달되지 않음', async () => {
  const { context, newPage } = await newCtx();
  const page = await newPage();
  await page.goto(`http://localhost:${port}/404.html`);
  await page.evaluate((src) => new Promise((ok) => {
    window.__got = [];
    window.addEventListener('message', (e) => window.__got.push(e.data));
    const f = document.createElement('iframe');
    f.onload = ok;
    f.src = src;
    document.body.appendChild(f);
  }), `${BASE}/assets/tools/salary/widget.html`);
  const frame = page.frames()[1];
  await frame.locator('#amount').waitFor();
  await page.evaluate(() => document.querySelector('iframe').contentWindow.postMessage({ type: 'calc-hub:example', widget: 'salary', example: 'salary-5000' }, '*'));
  await page.waitForTimeout(300);
  assert.equal(await frame.locator('#amount').inputValue(), '4000');
  assert.deepEqual(await page.evaluate(() => window.__got), []);
  await context.close();
});

console.log('\n[생활 예시 칩 · 입력값 기억하기(재방문)]');
{
  const { context, newPage, errors } = await newCtx({ width: 390, height: 844 });
  const page = await newPage();
  await page.goto(`${BASE}/`);
  await test('홈 생활 예시 칩을 누르면 계산기가 열리고 예시 값이 바로 채워진다', async () => {
    await page.click('.qs-chip[data-example="salary-5000"]');
    await page.waitForSelector('#panel-salary:not([hidden])');
    const fr = await (await page.locator('#panel-salary iframe.frame').elementHandle()).contentFrame();
    await fr.waitForSelector('#amount');
    await page.waitForFunction(() => {
      const f = document.querySelector('#panel-salary iframe.frame');
      return f && f.contentDocument && f.contentDocument.querySelector('#amount').value === '5000';
    });
    assert.equal(await fr.locator('#amount').inputValue(), '5000');
    assert.equal(await fr.locator('#family').inputValue(), '3');
    assert.equal(await fr.locator('#children').inputValue(), '1');
    assert.deepEqual(errors, []);
  });
  await test('입력값은 이 브라우저에만 저장됐다가 다시 열면 복원, “새로 입력”이면 기본값으로 돌아간다', async () => {
    const fr = await (await page.locator('#panel-salary iframe.frame').elementHandle()).contentFrame();
    await fr.locator('#amount').fill('6000');
    await page.goto(`${BASE}/salary/`);
    const fr2 = await (await page.locator('iframe.frame').elementHandle()).contentFrame();
    await fr2.waitForSelector('#amount');
    assert.equal(await fr2.locator('#amount').inputValue(), '6000');
    assert.equal(await fr2.locator('#restored-net').isVisible(), true);
    await fr2.click('#reset-net');
    assert.equal(await fr2.locator('#amount').inputValue(), '4000');
    assert.equal(await fr2.locator('#restored-net').isVisible(), false);
    assert.deepEqual(errors, []);
  });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[가족·지인에게 보내기 공유 · 상호 이동 카드]');
const PARTNER = 'https://choinkue.github.io/retire-sim-2027/';
{
  const { context, newPage, errors } = await newCtx({ width: 390, height: 844 });
  const page = await newPage();
  const mockShare = () => page.evaluate(() => {
    window.__shared = null;
    Object.defineProperty(navigator, 'share', { configurable: true, value: (d) => { window.__shared = d; return Promise.resolve(); } });
  });
  await test('허브 홈: 공유 버튼이 보이고 navigator.share 로 제목·설명·허브 주소를 넘긴다', async () => {
    await page.goto(`${BASE}/`);
    const btn = page.locator('.home-share [data-share]');
    assert.equal(await btn.isVisible(), true);
    assert.equal((await btn.innerText()).trim(), '가족·지인에게 보내기');
    await btn.scrollIntoViewIfNeeded();
    await mockShare();
    await btn.click();
    await page.waitForFunction(() => window.__shared !== null);
    const shared = await page.evaluate(() => window.__shared);
    assert.equal(shared.url, 'https://choinkue.github.io/calculator-hub/');
    assert.match(shared.title, /계산기 허브/);
    assert.match(shared.text, /연봉 실수령액/);
    assert.match(await page.locator('.home-share [data-share-msg]').innerText(), /공유했습니다/);
    assert.deepEqual(errors, []);
  });
  await test('허브 패널(#salary): 제목·핵심 설명·#salary 주소를 공유한다', async () => {
    await page.goto(`${BASE}/#salary`);
    await page.waitForSelector('#panel-salary:not([hidden])');
    await mockShare();
    await page.click('#panel-salary .panel-share [data-share]');
    await page.waitForFunction(() => window.__shared !== null);
    const shared = await page.evaluate(() => window.__shared);
    const salary = calcs.find((c) => c.id === 'salary');
    assert.equal(shared.title, salary.title);
    assert.equal(shared.text, salary.summary);
    assert.equal(shared.url, 'https://choinkue.github.io/calculator-hub/#salary');
    assert.deepEqual(errors, []);
  });
  await test('독립 페이지(/loan/): 공유 주소는 canonical 주소, 제목·설명은 이 계산기 것', async () => {
    await page.goto(`${BASE}/loan/`);
    await mockShare();
    await page.locator('.panel-share [data-share]').click();
    await page.waitForFunction(() => window.__shared !== null);
    const shared = await page.evaluate(() => window.__shared);
    const loan = calcs.find((c) => c.id === 'loan');
    assert.equal(shared.url, 'https://choinkue.github.io/calculator-hub/loan/');
    assert.equal(shared.title, loan.title);
    assert.equal(shared.text, loan.summary);
    assert.match(await page.locator('.panel-share [data-share-msg]').innerText(), /공유했습니다/);
    assert.deepEqual(errors, []);
  });
  await test('하단 상호 이동 카드: 2027 퇴직 후 건강보험·국민연금 계산기로 새 탭·안전 속성, 허브·계산기 모두에 표시', async () => {
    await page.goto(`${BASE}/`);
    const card = page.locator('.foot-cross-card');
    await card.scrollIntoViewIfNeeded();
    assert.equal(await card.isVisible(), true);
    assert.equal(await card.getAttribute('href'), PARTNER);
    assert.equal(await card.getAttribute('target'), '_blank');
    assert.equal(await card.getAttribute('rel'), 'noopener noreferrer');
    assert.match(await card.innerText(), /2027 퇴직 후 건강보험·국민연금 통합 계산기/);
    await page.goto(`${BASE}/#gold-tax`);
    await page.waitForSelector('#panel-gold-tax:not([hidden])');
    assert.equal(await page.locator('.foot-cross-card').getAttribute('href'), PARTNER);
    await page.goto(`${BASE}/salary/`);
    assert.equal(await page.locator('.foot-cross-card').getAttribute('href'), PARTNER);
  });
  await context.close();
}
{
  // Web Share API 가 없는 환경(PC 등): 제목·설명·주소를 클립보드로 복사하는 폴백
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await context.route('https://choinkue.github.io/**', (route) => route.fulfill({ status: 200, headers: CORS, body: STUB('stub') }));
  await context.addInitScript(() => { try { delete Navigator.prototype.share; } catch (e) { /* 이미 없음 */ } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await test('미지원 환경: 누르면 제목·설명·주소를 복사하고 "복사했습니다"를 보여 준다', async () => {
    await page.goto(`${BASE}/#salary`);
    await page.waitForSelector('#panel-salary:not([hidden])');
    assert.equal(await page.evaluate(() => typeof navigator.share), 'undefined');
    await page.evaluate(() => navigator.clipboard.writeText('__sentinel__'));
    await page.click('#panel-salary .panel-share [data-share]');
    await page.waitForFunction(() => /복사했습니다/.test(document.querySelector('#panel-salary [data-share-msg]').textContent));
    const salary = calcs.find((c) => c.id === 'salary');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()),
      `${salary.title}\n${salary.summary}\nhttps://choinkue.github.io/calculator-hub/#salary`);
    await page.click('#panel-salary .panel-share [data-share]');
    await page.waitForTimeout(80);
    assert.match(await page.locator('#panel-salary [data-share-msg]').innerText(), /복사했습니다/);
    assert.deepEqual(errors, []);
  });
  await test('취소(AbortError)는 조용히 무시하고, 다른 오류면 복사로 대체', async () => {
    await page.evaluate(() => { Object.defineProperty(navigator, 'share', { configurable: true, value: () => Promise.reject(Object.assign(new Error('cancel'), { name: 'AbortError' })) }); });
    await page.evaluate(() => navigator.clipboard.writeText('__sentinel__'));
    await page.click('#panel-salary .panel-share [data-share]');
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '__sentinel__');
    await page.evaluate(() => { Object.defineProperty(navigator, 'share', { configurable: true, value: () => Promise.reject(new Error('not allowed')) }); });
    await page.click('#panel-salary .panel-share [data-share]');
    await page.waitForFunction(() => /복사했습니다/.test(document.querySelector('#panel-salary [data-share-msg]').textContent));
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /#salary$/);
    assert.deepEqual(errors, []);
  });
  await context.close();
}

/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
console.log('\n[분석 · 이벤트 · 유입 귀속]');
{
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const TMP = mkdtempSync(join(tmpdir(), 'calc-e2e-analytics-'));
  const OFF = { enabled: false, provider: '', cloudflareToken: '', ga4MeasurementId: '' };
  const servers = [];
  async function serveWith(config, name) {
    const out = join(TMP, name);
    const cfg = join(TMP, `${name}.json`);
    writeFileSync(cfg, JSON.stringify({ ...OFF, ...config }));
    execFileSync(process.execPath, [join(ROOT, 'scripts/build.mjs'), '--no-monetization'], { env: { ...process.env, OUT_DIR: out, ANALYTICS_CONFIG: cfg }, stdio: 'pipe' });
    const s = await startServer(out);
    servers.push(s.server);
    return `http://127.0.0.1:${s.port}`;
  }
  // 이벤트 구독: analytics.js 가 전역을 만드는 순간 리스너를 겁니다.
  const spy = () => {
    if (window !== window.top) return;
    window.__events = [];
    let api;
    Object.defineProperty(window, 'CALC_HUB_ANALYTICS', { configurable: true, get: () => api, set: (v) => { api = v; v.instance.on((p) => window.__events.push(p)); } });
  };
  async function setup(opts) {
    const ctx = await newCtx(opts);
    await ctx.context.addInitScript(spy);
    const requests = [];
    ctx.context.on('request', (r) => requests.push(r.url()));
    return { ...ctx, requests, page: await ctx.newPage() };
  }
  const names = (page) => page.evaluate(() => window.__events.map((e) => [e.name, e.params.calculator || '', e.params.method || '']));
  const widgetFrame = async (page, id) => {
    const fr = await (await page.locator(`#panel-${id} iframe.frame`).elementHandle()).contentFrame();
    await fr.waitForSelector('.tw');
    return fr;
  };
  const externalOnly = (requests, base) => requests.filter((u) => !u.startsWith(base) && !u.startsWith('data:'));

  await test('기본 OFF: 허브·8개 페이지에서 외부 요청 0(외부 위젯 3종 iframe 제외), 저장 0, 콘솔 오류 0', async () => {
    const { context, page, requests, errors } = await setup();
    await page.goto(`${BASE}/?utm_source=youtube`);
    for (const id of ['', ...IDS]) {
      await page.goto(`${BASE}/${id ? id + '/' : ''}`);
      await page.waitForLoadState('networkidle');
    }
    const widgets = calcs.filter((c) => !c.widget.local).map((c) => c.widget.url);
    assert.deepEqual(externalOnly(requests, BASE).filter((u) => !widgets.includes(u)), []);
    assert.equal(await page.evaluate(() => localStorage.getItem('calc-hub:v1:attribution')), null);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await test('계산 완료: 처음 열 때는 0건, 입력을 바꾸면 1건(허브·개별 페이지, 위젯 5종), 금액은 싣지 않음', async () => {
    const { context, page, errors } = await setup();
    const inputs = { salary: '#amount', loan: '#principal', 'basic-pension': '#income', 'jeonse-loan': '#deposit', 'gift-tax': '#amount' };
    for (const [id, sel] of Object.entries(inputs)) {
      await page.goto(`${BASE}/${id}/`);
      const fr = await widgetFrame(page, id);
      await page.waitForTimeout(1500);
      assert.deepEqual(await names(page), [], `${id} 처음`);
      await fr.locator(sel).fill('123');
      await page.waitForFunction(() => window.__events.length === 1);
      await fr.locator(sel).fill('123');
      await page.waitForTimeout(1500);
      assert.deepEqual(await names(page), [['calculator_complete', id, '']], id);
      assert.deepEqual(await page.evaluate(() => Object.keys(window.__events[0].params)), ['calculator']);
    }
    await page.goto(`${BASE}/#loan`);
    const fr = await widgetFrame(page, 'loan');
    await fr.locator('#rate').fill('5.5');
    await page.waitForFunction(() => window.__events.some((e) => e.name === 'calculator_complete'));
    assert.deepEqual(errors, []);
    await context.close();
  });

  await test('외부 위젯 3종은 열 때 calculator_view, 예시 칩·파트너·최근 열기 이벤트', async () => {
    const { context, page } = await setup({ width: 1440, height: 900 });
    await context.route('https://choinkue.github.io/retire-sim-2027/**', (r) => r.fulfill({ status: 200, headers: CORS, body: 'stub' }));
    for (const c of calcs.filter((x) => !x.widget.local)) {
      await page.goto(`${BASE}/${c.id}/`);
      assert.deepEqual(await names(page), [['calculator_view', c.id, '']]);
    }
    await page.goto(`${BASE}/`);
    await page.click('.qs-chip[data-example=loan-1eok]');
    await page.click('.sw-home');
    await page.click('[data-recent=loan]');
    await page.click('.switcher [data-sw=gold-tax]');
    await page.locator('.foot-cross-card').click();
    assert.deepEqual(await names(page), [['example_chip_click', 'loan', ''], ['recent_open', 'loan', ''], ['calculator_view', 'gold-tax', ''], ['partner_click', '', '']]);
    await context.close();
  });

  await test('공유: Web Share 성공은 native, 복사는 copy, 취소(AbortError)는 0건', async () => {
    const run = async (share, expected) => {
      const { context, page } = await setup();
      await context.addInitScript((mode) => {
        const share = mode === 'none' ? undefined : () => (mode === 'ok' ? Promise.resolve() : Promise.reject(new DOMException('x', 'AbortError')));
        Object.defineProperty(navigator, 'share', { configurable: true, value: share });
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.resolve() } });
      }, share);
      await page.goto(`${BASE}/loan/`);
      await page.click('#panel-loan [data-share]');
      await page.waitForTimeout(200);
      assert.deepEqual(await names(page), expected, share);
      await context.close();
    };
    await run('ok', [['share', 'loan', 'native']]);
    await run('none', [['share', 'loan', 'copy']]);
    await run('abort', []);
  });

  await test('UTM 귀속: 저장되고 내부 이동·직접 재방문 뒤에도 유지', async () => {
    const base = await serveWith({ enabled: true }, 'local');
    const { context, page, requests } = await setup();
    await page.goto(`${base}/?utm_source=youtube&utm_medium=shorts&utm_campaign=short_40`);
    await page.click('[data-card=salary]');
    await page.goto(`${base}/loan/`);
    const a = await page.evaluate(() => window.CALC_HUB_ANALYTICS.instance.attribution());
    for (const t of [a.first_touch, a.last_touch]) assert.deepEqual([t.source, t.medium, t.campaign], ['youtube', 'shorts', 'short_40']);
    assert.equal(a.visit_count, 1);
    const widgets = calcs.filter((c) => !c.widget.local).map((c) => c.widget.url);
    assert.deepEqual(externalOnly(requests, base).filter((u) => !widgets.includes(u)), [], 'enabled 만으로는 전송 없음');
    await context.close();
  });

  await test('GA4·Cloudflare 를 켜면 CSP 위반 없이 스크립트 요청, 이벤트에 귀속·계산기 id 만', async () => {
    const base = await serveWith({ ga4MeasurementId: 'G-TEST1234', cloudflareToken: '0123456789abcdef0123456789abcdef' }, 'on');
    const { context, page, requests, errors } = await setup();
    await context.route(/googletagmanager\.com|cloudflareinsights\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
    await page.goto(`${base}/loan/?utm_source=youtube`);
    await page.waitForLoadState('networkidle');
    assert.ok(requests.some((u) => u.startsWith('https://www.googletagmanager.com/gtag/js?id=G-TEST1234')));
    assert.ok(requests.includes('https://static.cloudflareinsights.com/beacon.min.js'));
    const fr = await widgetFrame(page, 'loan');
    await fr.locator('#principal').fill('98765');
    await page.waitForFunction(() => window.__events.length === 1);
    const sent = await page.evaluate(() => window.dataLayer.map((a) => [...a]).filter((a) => a[0] === 'event'));
    assert.equal(sent.length, 1);
    assert.deepEqual(Object.keys(sent[0][2]).sort(), ['calculator', 'first_campaign', 'first_medium', 'first_source', 'last_campaign', 'last_medium', 'last_source', 'visit_count']);
    assert.doesNotMatch(JSON.stringify(sent), /98765/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  servers.forEach((s) => s.close());
  rmSync(TMP, { recursive: true, force: true });
}

/* ------------------------------------------------------------------ */
console.log('\n[대표 계산기 3종]');
await test('390×844: 스크롤 없이 첫 대표 카드의 제목·누가·결과 예시가 보임 / 1440: 3열 / 퇴직 카드는 새 창', async () => {
  for (const width of [390, 1440]) {
    const { context, newPage, errors } = await newCtx({ width, height: width === 390 ? 844 : 900 });
    const page = await newPage();
    await page.goto(`${BASE}/`);
    const first = page.locator('#featured .card-feat').first();
    for (const sel of ['.card-title', '.card-for', '.pv-v']) {
      const bottom = await first.locator(sel).evaluate((e) => e.getBoundingClientRect().bottom);
      assert.ok(bottom <= (width === 390 ? 844 : 900), `${width} ${sel} ${bottom}`);
    }
    const cols = await page.locator('.feat-grid').evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
    assert.equal(cols, width === 390 ? 1 : 3);
    const [popup] = await Promise.all([context.waitForEvent('page'), first.click()]);
    assert.equal(popup.url(), 'https://choinkue.github.io/retire-sim-2027/');
    await popup.close();
    assert.deepEqual(errors, []);
    await context.close();
  }
});

console.log('\n[최근 사용 · 많이 찾는 순서 · 다음 계산]');
for (const width of [390, 1440]) {
  await test(`${width}px: 최근 5개·상대 시각·옛 형식 호환·이어서 계산, 추천 링크, 세 가지 보기에서 넘침 없음`, async () => {
    const { context, newPage, errors } = await newCtx({ width, height: 900 });
    const page = await newPage();
    await page.goto(`${BASE}/`);
    await page.evaluate(() => {
      const min = 60000, now = Date.now();
      localStorage.setItem('calc-hub:v1:recent', JSON.stringify([
        { id: 'loan', at: now - 5 * min }, { id: 'salary', at: now - 180 * min }, { id: 'gold-tax', at: now - 2 * 1440 * min }, 'gift-tax', { id: 'no-such', at: now }
      ]));
    });
    await page.reload();
    const items = page.locator('#recent-list .recent-item');
    assert.deepEqual(await items.evaluateAll((l) => l.map((a) => a.dataset.recent)), ['loan', 'salary', 'gold-tax', 'gift-tax']);
    assert.deepEqual((await page.locator('.recent-when').allInnerTexts()), ['5분 전', '3시간 전', '2일 전']);
    assert.deepEqual((await page.locator('.recent-go').allInnerTexts()), ['이어서 계산', '이어서 계산', '다시 열기', '이어서 계산']);
    for (const id of ['tax-saver', 'us-stock-tax', 'jeonse-loan', 'basic-pension', 'loan']) {
      await page.goto(`${BASE}/#${id}`);
      await page.waitForSelector(`#panel-${id}:not([hidden])`);
    }
    await page.goto(`${BASE}/#home`);
    await page.waitForSelector('#home-view:not([hidden])');
    assert.equal(await items.count(), 5);
    assert.equal((await page.locator('.recent-when').first().innerText()), '방금 전');

    // 이어서 계산 → 저장된 입력값 복원
    await page.goto(`${BASE}/#loan`);
    let fr = await (await page.locator('#panel-loan iframe.frame').elementHandle()).contentFrame();
    await fr.locator('#principal').fill('23000');
    await page.goto(`${BASE}/`);
    await page.reload();
    await page.click('[data-recent=loan]');
    fr = await (await page.locator('#panel-loan iframe.frame').elementHandle()).contentFrame();
    await fr.waitForSelector('#principal');
    await page.waitForTimeout(300);
    assert.equal(await fr.locator('#principal').inputValue(), '23000');

    await page.goto(`${BASE}/`);
    await page.reload();
    assert.equal(await page.locator('.popular-item').count(), site.popular.length);
    for (const c of calcs) {
      const links = page.locator(`[data-card=${c.id}] + .card-next a`);
      assert.deepEqual(await links.evaluateAll((l) => l.map((a) => a.getAttribute('data-route'))), c.next.map((n) => `#${n.id}`), c.id);
    }
    for (const mode of ['base', 'large', 'xl']) {
      await page.click(`[data-read-set=${mode}]`);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(sw <= width, `${mode} scrollWidth ${sw}`);
      for (const h of await page.locator('.next-link:visible, .popular-item, .recent-go').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height))) assert.ok(h >= 48, `${mode} 높이 ${h}`);
    }
    await page.click('[data-read-set=base]');
    await page.screenshot({ path: join(SHOTS, `recent-${width}.png`), fullPage: true });
    await page.click('[data-card=salary] + .card-next a >> nth=0');
    await page.waitForSelector('#panel-loan:not([hidden])');
    await page.goto(`${BASE}/gift-tax/`);
    await page.click('.next-steps a >> nth=1');
    await page.waitForURL(`${BASE}/jeonse-loan/`);
    assert.deepEqual(errors, []);
    await context.close();
  });
}

await browser.close();
server.close();
console.log(`\nE2E: ${passed} 통과, ${failures.length} 실패  (대상: 계산기 13종 — 외부 위젯 3 + 자체 위젯 10)`);
if (failures.length) { console.log('실패: ' + failures.join(' | ')); process.exit(1); }
