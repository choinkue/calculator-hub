#!/usr/bin/env node
/**
 * Playwright E2E — dist/ 를 로컬 정적 서버로 띄워 실제 브라우저에서 검증합니다.
 * 외부 위젯(choinkue.github.io)·티스토리는 라우트 모킹으로 대체(재현성). 실제 라이브 점검은 `npm run check:live`.
 * 실행: npm test  (또는 npm run build && npm run test:e2e)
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
const IDS = calcs.map((c) => c.id);
const LIVE = calcs.filter((c) => c.widget.status === 'live');
const LIFE = calcs.filter((c) => c.category === 'life');
/** 자체 정적 자산(local) 위젯은 허브에서는 상대 경로, 독립 페이지에서는 ../ 경로가 iframe src */
const expectedSrc = (c, mode) => (c.widget.local ? (mode === 'page' ? '../' : '') + c.widget.path : c.widget.url);
/** 외부 위젯은 모킹 스텁(#stub), 자체 위젯은 실제 문서(.tw)가 로드되길 기다린다 */
const waitFrameDoc = async (c, locator) => (await (await locator.elementHandle()).contentFrame()).waitForSelector(c.widget.local ? '.tw' : '#stub');
const BLOG_HOSTS = new Set(['invest-join.tistory.com', 'health-liver.tistory.com']);
const BANNED = /쿠팡|제휴|파트너스|대가성|affiliate|sponsored|표시광고법/i;

const { server, port } = await startServer(join(ROOT, 'dist'));
const BASE = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

const STUB = (title, h = 1400) =>
  `<!doctype html><html lang="ko"><meta charset="utf-8"><title>${title}</title><body style="margin:0;font-family:sans-serif"><div id="stub" style="height:${h}px;padding:12px">${title} 위젯(테스트 스텁)</div></body></html>`;
const CORS = { 'access-control-allow-origin': '*', 'content-type': 'text/html; charset=utf-8' };

/** 새 컨텍스트 + 외부 요청 모킹. hira 상태는 state.hira 로 바꿀 수 있음. */
async function newCtx({ width = 390, height = 800, js = true, state = { hira: 404 } } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, javaScriptEnabled: js });
  const errors = [];
  await context.route('https://choinkue.github.io/**', (route) => {
    const u = route.request().url();
    if (u.includes('hira-price-widget')) {
      return route.fulfill({ status: state.hira, headers: CORS, body: state.hira === 200 ? STUB('hira') : '<h1>404</h1>' });
    }
    return route.fulfill({ status: 200, headers: CORS, body: STUB(u.split('/').slice(-2)[0]) });
  });
  await context.route(/tistory\.com/, (route) => route.fulfill({ status: 200, headers: CORS, body: 'blog stub' }));
  const newPage = async () => {
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    return page;
  };
  return { context, newPage, errors, state };
}

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${String(e.stack || e.message).split('\n').slice(0, 6).join('\n      ')}`); }
}
const visible = (page, sel) => page.locator(sel).first().isVisible();

/* ------------------------------------------------------------------ */
console.log('\n[허브 홈 · 카테고리 탭]');
{
  const { context, newPage, errors } = await newCtx();
  const page = await newPage();
  await page.goto(`${BASE}/`);

  await test('홈: h1·카드 10개·탭 4개(전체10/투자3/건강3/실생활4), 계산기 뷰는 숨김', async () => {
    assert.match(await page.locator('h1').innerText(), /돈과 건강의 숫자/);
    assert.equal(await page.locator('#grid > li:visible').count(), 10);
    const tabs = await page.locator('[role=tab]').allInnerTexts();
    assert.deepEqual(tabs.map((t) => t.replace(/\s+/g, ' ').trim()), ['전체 10', '투자·절세 3', '건강·의료비 3', '실생활 도구 4']);
    assert.equal(await visible(page, '#calc-view'), false);
    assert.equal(await page.locator('[role=tab][aria-selected=true]').count(), 1);
  });

  await test('탭 전환: 투자·절세 3종 / 건강·의료비 3종 / 실생활 도구 4종 / 전체 10종 필터링', async () => {
    await page.click('#tab-invest');
    assert.deepEqual(await page.locator('#grid > li:visible').evaluateAll((l) => l.map((x) => x.dataset.cat)), ['invest', 'invest', 'invest']);
    assert.equal(await page.getAttribute('#tab-invest', 'aria-selected'), 'true');
    assert.equal(await page.getAttribute('#tab-all', 'aria-selected'), 'false');
    await page.click('#tab-health');
    assert.deepEqual(await page.locator('#grid > li:visible [data-card]').evaluateAll((l) => l.map((x) => x.dataset.card)), ['health-checkup', 'medical-cost', 'hira-price']);
    await page.click('#tab-life');
    assert.deepEqual(await page.locator('#grid > li:visible [data-card]').evaluateAll((l) => l.map((x) => x.dataset.card)), ['salary', 'text-counter', 'image-tools', 'loan']);
    assert.deepEqual(await page.locator('#grid > li:visible').evaluateAll((l) => l.map((x) => x.dataset.cat)), ['life', 'life', 'life', 'life']);
    assert.equal(await page.getAttribute('#tab-life', 'aria-selected'), 'true');
    assert.equal(await page.getAttribute('#grid', 'aria-labelledby'), 'tab-life');
    await page.click('#tab-all');
    assert.equal(await page.locator('#grid > li:visible').count(), 10);
  });

  await test('탭 키보드 조작: →/←/Home/End, roving tabindex', async () => {
    await page.focus('#tab-all');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-invest');
    assert.equal(await page.getAttribute('#tab-invest', 'aria-selected'), 'true');
    assert.equal(await page.getAttribute('#tab-all', 'tabindex'), '-1');
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-life');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-all');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-life');
    await page.keyboard.press('Home');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-all');
  });

  await test('카드 문구: 준비 중 배지는 hira-price 에만', async () => {
    const soon = await page.locator('.tag-soon').evaluateAll((l) => l.map((x) => x.closest('[data-card]').dataset.card));
    assert.deepEqual(soon, ['hira-price']);
  });

  await test('홈에 블로그 카드 2개(두 티스토리 블로그 홈 링크)와 허브 FAQ 4개', async () => {
    const hrefs = await page.locator('.blog-card').evaluateAll((l) => l.map((a) => a.href));
    assert.deepEqual(hrefs.sort(), ['https://health-liver.tistory.com/', 'https://invest-join.tistory.com/']);
    assert.equal(await page.locator('#home-view .faq details').count(), 4);
  });

  await test('홈에서 콘솔/페이지 오류 없음', async () => { assert.deepEqual(errors, []); });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[해시 라우팅 · iframe 뷰어]');
for (const c of calcs) {
  await test(`#${c.id}: 해당 패널만 표시 + 제목 + 스위처 + 뷰어(${c.widget.status === 'live' ? 'iframe' : '준비중 폴백'})`, async () => {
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
    if (c.widget.status === 'live') {
      const f = page.locator(`#panel-${c.id} iframe.frame`);
      await f.waitFor({ state: 'visible' });
      assert.equal(await f.getAttribute('src'), expectedSrc(c, 'hub'));
      assert.equal(await f.getAttribute('title'), c.fullTitle);
      assert.equal(await visible(page, `#panel-${c.id} .open-new`), true);
      assert.equal(await page.getAttribute(`#panel-${c.id} .open-new`, 'href'), expectedSrc(c, 'hub'));
      // 실제로 위젯 문서가 로드되었는지(외부: 모킹 스텁 도달, 자체: 실제 위젯 문서)
      await f.contentFrame().locator(c.widget.local ? '.tw' : '#stub').waitFor();
    } else {
      assert.equal(await page.locator(`#panel-${c.id} iframe`).count(), 0);
      assert.equal(await visible(page, `#panel-${c.id} [data-fallback]`), true);
      assert.match(await page.locator(`#panel-${c.id} [data-fallback]`).innerText(), /준비 중입니다/);
      assert.equal(await visible(page, `#panel-${c.id} .open-new`), false);
    }
    // 준비중 위젯의 가용성 확인(HEAD)이 404 를 받는 것은 정상 동작 — 그 외 오류만 실패로 본다
    assert.deepEqual(errors.filter((e) => !/status of 404/.test(e)), []);
    await context.close();
  });
}

{
  const { context, newPage } = await newCtx();
  const page = await newPage();
  await page.goto(`${BASE}/`);

  await test('카드 클릭 → URL 해시 변경 + 계산기 뷰 열림, "← 전체"로 홈 복귀', async () => {
    await page.click('[data-card=us-stock-tax]');
    await page.waitForSelector('#panel-us-stock-tax:not([hidden])');
    assert.equal(new URL(page.url()).hash, '#us-stock-tax');
    assert.equal(await visible(page, '#home-view'), false);
    await page.click('.sw-home');
    await page.waitForSelector('#home-view:not([hidden])');
    assert.equal(new URL(page.url()).hash, '#home');
    assert.equal(await page.locator('.panel:visible').count(), 0);
    assert.equal(await page.title(), (await page.locator('title').innerText()));
  });

  await test('스위처로 계산기 간 이동 + 브라우저 뒤로/앞으로 가기', async () => {
    await page.click('[data-card=gold-tax]');
    await page.waitForSelector('#panel-gold-tax:not([hidden])');
    await page.click('.switcher [data-sw=medical-cost]');
    await page.waitForSelector('#panel-medical-cost:not([hidden])');
    assert.equal(new URL(page.url()).hash, '#medical-cost');
    await page.goBack();
    await page.waitForSelector('#panel-gold-tax:not([hidden])');
    assert.equal(await visible(page, '#panel-medical-cost'), false);
    await page.goForward();
    await page.waitForSelector('#panel-medical-cost:not([hidden])');
  });

  await test('같은 계산기 링크 재클릭해도 정상 유지 / 관련 계산기 카드로 이동', async () => {
    await page.click('.switcher [data-sw=medical-cost]');
    assert.equal(await visible(page, '#panel-medical-cost'), true);
    await page.click('#panel-medical-cost .rel-card >> nth=0');
    await page.waitForSelector('#panel-health-checkup:not([hidden])');
  });

  await test('카드 링크의 href 는 실제 페이지(크롤러용), 새 탭/수정키 클릭은 가로채지 않음', async () => {
    await page.goto(`${BASE}/#home`);
    await page.waitForSelector('#home-view:not([hidden])');
    const hrefs = await page.locator('[data-card]').evaluateAll((l) => l.map((a) => new URL(a.href).pathname));
    assert.deepEqual(hrefs, IDS.map((i) => `/${i}/`));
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
    await page.click('[data-card=health-checkup]');
    await page.waitForSelector('#panel-health-checkup:not([hidden])');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'panel-title');
  });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[CTA · 정책: 순수 내부 링크]');
{
  const { context, newPage } = await newCtx();
  const page = await newPage();
  for (const c of calcs) {
    await test(`${c.id}: CTA 는 ${c.blog === 'health' ? '내과 건강노트' : '투자탐험가'} 링크만, 블로그 홈 링크 포함, 제휴 문구 없음`, async () => {
      await page.goto(`${BASE}/#${c.id}`);
      await page.waitForSelector(`#panel-${c.id}:not([hidden])`);
      const cta = page.locator(`#panel-${c.id} .cta`);
      assert.equal(await cta.isVisible(), true);
      const main = await cta.locator('.cta-main').getAttribute('href');
      assert.equal(main, c.cta.url);
      const wantHost = c.blog === 'health' ? 'health-liver.tistory.com' : 'invest-join.tistory.com';
      const hrefs = await cta.locator('a').evaluateAll((l) => l.map((a) => a.href));
      assert.ok(hrefs.length >= 3, 'CTA 링크가 3개 이상(주 CTA + 함께 읽기 + 블로그 홈)');
      for (const h of hrefs) assert.equal(new URL(h).host, wantHost, h);
      assert.ok(hrefs.some((h) => new URL(h).pathname === '/'), '블로그 홈 링크');
      for (const a of await cta.locator('a').all()) {
        assert.equal(await a.getAttribute('target'), '_blank');
        assert.equal(await a.getAttribute('rel'), 'noopener');
      }
      const text = await page.locator(`#panel-${c.id}`).innerText();
      assert.doesNotMatch(text, BANNED);
      assert.equal(await page.locator(`#panel-${c.id} [rel*=sponsored], #panel-${c.id} [rel*=nofollow]`).count(), 0);
    });
  }
  await test('페이지 전체에 허용되지 않은 외부 링크 없음(블로그 2곳 + 위젯만)', async () => {
    await page.goto(`${BASE}/`);
    const hosts = await page.locator('a[href^="http"]').evaluateAll((l) => [...new Set(l.map((a) => new URL(a.href).host))]);
    for (const h of hosts) assert.ok(BLOG_HOSTS.has(h) || h === 'choinkue.github.io', h);
  });
  await test('CTA 클릭 시 새 탭으로 블로그 이동(모킹)', async () => {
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
    await test(`${c.id}: FAQ ${c.faq.length}개 아코디언 열고 닫기, 면책·계산방식 노출`, async () => {
      await page.goto(`${BASE}/#${c.id}`);
      await page.waitForSelector(`#panel-${c.id}:not([hidden])`);
      const det = page.locator(`#panel-${c.id} .faq details`);
      assert.equal(await det.count(), c.faq.length);
      assert.equal(await det.evaluateAll((l) => l.filter((d) => d.open).length), 0, '처음엔 모두 닫힘');
      const first = det.nth(0);
      const answer = first.locator('p');
      assert.equal(await answer.isVisible(), false);
      await first.locator('summary').click();
      assert.equal(await first.evaluate((d) => d.open), true);
      assert.equal(await answer.isVisible(), true);
      assert.equal((await answer.innerText()).trim(), c.faq[0].a);
      await first.locator('summary').click();
      assert.equal(await first.evaluate((d) => d.open), false);
      // 키보드(Enter)로도 토글
      await det.nth(1).locator('summary').focus();
      await page.keyboard.press('Enter');
      assert.equal(await det.nth(1).evaluate((d) => d.open), true);
      // 면책·계산 방식
      const disc = page.locator(`#panel-${c.id} .disclaimer`);
      assert.equal(await disc.isVisible(), true);
      const kind = c.disclaimerKind || (c.category === 'health' ? 'health' : 'finance');
      assert.match(await disc.innerText(), { health: /의학적 진단.*119/s, finance: /투자·세무 자문이 아닙니다/, general: /서버로 전송되지 않습니다/ }[kind]);
      assert.equal(await page.locator(`#panel-${c.id} .how li`).count() >= c.formula.length + c.questions.length, true);
    });
  }
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[hira-price 폴백 → 자동 전환]');
{
  const state = { hira: 404 };
  const { context, newPage, errors } = await newCtx({ state });
  const page = await newPage();
  await test('Pages 미활성(404): 폴백 안내·대체 계산기 링크·재확인 버튼', async () => {
    await page.goto(`${BASE}/#hira-price`);
    await page.waitForSelector('#panel-hira-price [data-fallback]');
    const fb = page.locator('#panel-hira-price [data-fallback]');
    assert.match(await fb.innerText(), /준비 중입니다/);
    const alts = await fb.locator('a').allInnerTexts();
    assert.deepEqual(alts.sort(), ['건강검진 5대 수치 자가판독기', '실손보험·의료비 공제 계산기']);
    assert.equal(await page.locator('#panel-hira-price iframe').count(), 0);
    await fb.locator('a', { hasText: '실손보험' }).click();
    await page.waitForSelector('#panel-medical-cost:not([hidden])');
  });
  await test('"다시 확인" — 아직 404 면 안내 문구, 배포되면(200) iframe 으로 자동 전환', async () => {
    await page.goto(`${BASE}/#hira-price`);
    await page.reload();
    await page.waitForSelector('#panel-hira-price [data-recheck]');
    await page.click('#panel-hira-price [data-recheck]');
    await page.waitForFunction(() => /아직 준비 중/.test(document.querySelector('[data-recheck-status]').textContent));
    state.hira = 200;
    await page.click('#panel-hira-price [data-recheck]');
    const f = page.locator('#panel-hira-price iframe.frame');
    await f.waitFor({ state: 'visible' });
    assert.equal(await f.getAttribute('src'), 'https://choinkue.github.io/hira-price-widget/');
    assert.equal(await page.locator('#panel-hira-price [data-fallback]').count(), 0);
    assert.equal(await page.getAttribute('#panel-hira-price', 'data-status'), 'live');
    assert.equal(await visible(page, '#panel-hira-price .open-new'), true);
    assert.equal(await page.locator('[data-sw=hira-price] em').count(), 0);
    await f.contentFrame().locator('#stub').waitFor();
  });
  await test('이미 배포된 상태로 진입하면(200) 클릭 없이 자동으로 iframe 표시', async () => {
    const p2 = await newPage();
    await p2.goto(`${BASE}/#hira-price`);
    await p2.waitForSelector('#panel-hira-price iframe.frame');
    assert.equal(await p2.locator('#panel-hira-price [data-fallback]').count(), 0);
  });
  await test('폴백 흐름에서 콘솔/페이지 오류 없음(404 응답 로그 제외)', async () => {
    assert.deepEqual(errors.filter((e) => !/404|Failed to load resource/.test(e)), []);
  });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[iframe 높이 자동 맞춤]');
{
  const { context, newPage } = await newCtx({ width: 390 });
  await context.route(`${BASE}/__stub/tall.html`, (r) => r.fulfill({ status: 200, headers: CORS, body: STUB('tall', 1650) }));
  const page = await newPage();
  await page.addInitScript((b) => { window.CALC_HUB_OVERRIDES = { widgets: { 'gold-tax': `${b}/__stub/tall.html` } }; }, BASE);
  await test('동일 오리진 위젯: iframe 높이가 내용 높이(1650px)에 맞춰지고 내부 스크롤 없음', async () => {
    await page.goto(`${BASE}/#gold-tax`);
    const f = page.locator('#panel-gold-tax iframe.frame');
    await (await (await f.elementHandle()).contentFrame()).waitForSelector('#stub');
    await page.waitForFunction(() => Math.round(document.querySelector('#panel-gold-tax iframe').getBoundingClientRect().height) >= 1650);
    const h = await f.evaluate((e) => Math.round(e.getBoundingClientRect().height));
    assert.ok(h >= 1650 && h <= 1680, `높이 ${h}`);
    assert.equal(await f.getAttribute('scrolling'), 'no');
    assert.equal(await f.evaluate((e) => e.classList.contains('fixed')), false);
  });
  await test('위젯 내용 높이가 바뀌면(ResizeObserver) iframe 도 따라 변함', async () => {
    const f = page.locator('#panel-gold-tax iframe.frame');
    await (await f.elementHandle()).contentFrame().then((fr) => fr.evaluate(() => { document.getElementById('stub').style.height = '900px'; }));
    await page.waitForFunction(() => { const h = Math.round(document.querySelector('#panel-gold-tax iframe').getBoundingClientRect().height); return h >= 900 && h < 1000; });
  });
  await context.close();

  const c2 = await newCtx();
  const p2 = await c2.newPage();
  await test('교차 오리진 위젯(배포 전 로컬 환경): 고정 높이 + 내부 스크롤로 안전하게 폴백', async () => {
    await p2.goto(`${BASE}/#gold-tax`);
    await p2.waitForSelector('#panel-gold-tax iframe.fixed');
    const h = await p2.locator('#panel-gold-tax iframe').evaluate((e) => Math.round(e.getBoundingClientRect().height));
    assert.ok(h >= 1000, `고정 높이 ${h}`);
  });
  await c2.context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[독립 계산기 페이지 (SEO 랜딩)]');
{
  const { context, newPage, errors } = await newCtx();
  const page = await newPage();
  for (const c of calcs) {
    await test(`/${c.id}/: h1·정적 FAQ·면책·CTA·${c.widget.status === 'live' ? 'iframe' : '폴백+noindex'}`, async () => {
      await page.goto(`${BASE}/${c.id}/`);
      assert.equal((await page.locator('h1').innerText()).trim(), c.title);
      assert.equal(await page.locator('h1').count(), 1);
      assert.equal(await page.locator('.faq details').count(), c.faq.length);
      assert.equal(await page.locator('.faq details:visible').count(), c.faq.length, 'FAQ가 JS 없이도 보임');
      assert.equal(await page.locator('.disclaimer').isVisible(), true);
      assert.equal(await page.locator('.cta .cta-main').getAttribute('href'), c.cta.url);
      assert.equal(await page.getAttribute('link[rel=canonical]', 'href'), `https://choinkue.github.io/calculator-hub/${c.id}/`);
      assert.equal(await page.getAttribute(`.switcher [data-sw=${c.id}]`, 'aria-current'), 'page');
      if (c.widget.status === 'live') {
        const f = page.locator('iframe.frame');
        assert.equal(await f.getAttribute('src'), expectedSrc(c, 'page'));
        await waitFrameDoc(c, f);
      } else {
        assert.equal(await page.locator('iframe').count(), 0);
        assert.equal(await page.locator('[data-fallback]').isVisible(), true);
        assert.equal(await page.getAttribute('meta[name=robots]', 'content'), 'noindex,follow');
      }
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
  await test('독립 hira-price 페이지: 배포(200)되면 자동 전환', async () => {
    const st = { hira: 200 };
    const c3 = await newCtx({ state: st });
    const p = await c3.newPage();
    await p.goto(`${BASE}/hira-price/`);
    await p.waitForSelector('iframe.frame');
    assert.equal(await p.locator('[data-fallback]').count(), 0);
    await c3.context.close();
  });
  await test('404 페이지: 존재하지 않는 경로는 404.html, 허브 링크 제공', async () => {
    const res = await page.goto(`${BASE}/no-such-page/`);
    assert.equal(res.status(), 404);
    assert.match(await page.locator('h1').innerText(), /찾는 페이지가 없어요/);
  });
  await test('독립 페이지들에서 콘솔/페이지 오류 없음', async () => {
    assert.deepEqual(errors.filter((e) => !/404|Failed to load resource/.test(e)), []);
  });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[JavaScript 비활성 (크롤러·접근성 폴백)]');
{
  const { context, newPage } = await newCtx({ js: false });
  const page = await newPage();
  await test('JS 없이도 홈 콘텐츠·카드·FAQ 가 보이고 카드는 실제 페이지로 이동', async () => {
    await page.goto(`${BASE}/`);
    assert.equal(await page.locator('h1').isVisible(), true);
    assert.equal(await page.locator('#grid > li:visible').count(), 10);
    assert.equal(await visible(page, '[role=tablist]'), false, '탭은 JS 전용이라 숨김');
    assert.equal(await page.locator('#home-view .faq details:visible').count(), 4);
    await page.click('[data-card=health-checkup]');
    await page.waitForURL(`${BASE}/health-checkup/`);
    assert.equal(await page.locator('.faq details:visible').count(), calcs.find((c) => c.id === 'health-checkup').faq.length);
    assert.equal(await page.locator('noscript').count() > 0, true);
  });
  await context.close();
}

/* ------------------------------------------------------------------ */
console.log('\n[반응형 · 모바일 퍼스트 (320 / 375 / 768 / 1280)]');
for (const width of [320, 375, 768, 1280]) {
  await test(`${width}px: 홈·계산기 10종 모두 가로 스크롤 없음, 텍스트 잘림 없음`, async () => {
    const { context, newPage } = await newCtx({ width, height: 800 });
    const page = await newPage();
    for (const hash of ['', ...IDS.map((i) => `#${i}`)]) {
      await page.goto(`${BASE}/${hash}`);
      await page.waitForSelector(hash ? `#panel-${hash.slice(1)}:not([hidden])` : '#home-view:not([hidden])');
      await page.waitForTimeout(60);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));
      assert.ok(m.sw <= m.cw && m.bw <= m.cw, `${hash || '홈'}: scrollWidth ${m.sw} > clientWidth ${m.cw}`);
      // 보이는 요소가 뷰포트를 벗어나지 않는지 (스위처·탭처럼 의도된 가로 스크롤 컨테이너 내부 제외)
      const overflow = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const bad = [];
        for (const el of document.querySelectorAll('main *, header *, footer *')) {
          if (el.closest('.switcher ul, .tabs')) continue;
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

await test('레이아웃: 카드 열 수 1→2→3, 모바일 터치 타깃 ≥ 44px', async () => {
  const cols = {};
  for (const width of [320, 768, 1280]) {
    const { context, newPage } = await newCtx({ width });
    const page = await newPage();
    await page.goto(`${BASE}/`);
    cols[width] = await page.locator('#grid').evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
    if (width === 320) {
      for (const sel of ['[role=tab]', '[data-card]', '.top-links a', '.brand']) {
        for (const h of await page.locator(sel).evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height))) assert.ok(h >= 44, `${sel} 높이 ${h}`);
      }
      await page.goto(`${BASE}/#medical-cost`);
      for (const sel of ['.switcher a', '.faq summary', '.cta-main', '.links a']) {
        for (const h of await page.locator(`#calc-view ${sel}:visible`).evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height))) assert.ok(h >= 44, `${sel} 높이 ${h}`);
      }
    }
    await context.close();
  }
  assert.deepEqual(cols, { 320: 1, 768: 2, 1280: 3 });
});

await test('스크린샷 저장(육안 확인용): 모바일/데스크톱 홈·계산기·폴백', async () => {
  for (const [w, h, tag] of [[375, 812, 'mobile'], [1280, 900, 'desktop']]) {
    const { context, newPage } = await newCtx({ width: w, height: h });
    const page = await newPage();
    await page.goto(`${BASE}/`);
    await page.screenshot({ path: join(SHOTS, `${tag}-home.png`), fullPage: true });
    await page.goto(`${BASE}/#medical-cost`);
    await page.waitForSelector('#panel-medical-cost iframe');
    await page.screenshot({ path: join(SHOTS, `${tag}-medical-cost.png`), fullPage: true });
    await page.goto(`${BASE}/#hira-price`);
    await page.waitForSelector('#panel-hira-price [data-fallback]');
    await page.screenshot({ path: join(SHOTS, `${tag}-hira-fallback.png`), fullPage: true });
    await context.close();
  }
});

/* ------------------------------------------------------------------ */
// 신규 "실생활 도구" 4종 — 자체 정적 위젯(이 저장소 자산). 외부 모킹 없이 실제 위젯 문서를 로드한다.
const WIDGET = (id) => `${BASE}/${calcs.find((c) => c.id === id).widget.path}`;
const txt = async (page, sel) => (await page.locator(sel).innerText()).replace(/\s+/g, ' ').trim();

console.log('\n[실생활 도구 · 허브 연동 (카드→해시→iframe→입력→결과)]');
{
  const { context, newPage, errors } = await newCtx();
  const page = await newPage();
  await test('실생활 도구 탭 → 카드 클릭 → #salary 라우팅 → 자체 iframe 에서 입력하면 결과가 바뀜', async () => {
    await page.goto(`${BASE}/`);
    await page.click('#tab-life');
    await page.click('[data-card=salary]');
    await page.waitForSelector('#panel-salary:not([hidden])');
    assert.equal(new URL(page.url()).hash, '#salary');
    const fl = page.frameLocator('#panel-salary iframe.frame');
    await fl.locator('#o-net').waitFor();
    assert.equal((await fl.locator('#o-net').innerText()).trim(), '2,944,853원');
    await fl.locator('#amount').fill('5000');
    assert.equal((await fl.locator('#o-net').innerText()).trim(), '3,573,716원');
  });
  await test('자체 위젯은 동일 오리진이라 iframe 높이가 내용에 맞춰짐(고정 높이 폴백 아님)', async () => {
    for (const id of ['text-counter', 'loan']) {
      await page.goto(`${BASE}/#${id}`);
      const f = page.locator(`#panel-${id} iframe.frame`);
      await waitFrameDoc({ widget: { local: true } }, f);
      await page.waitForFunction((i) => document.querySelector(`#panel-${i} iframe`).getAttribute('scrolling') === 'no', id);
      assert.equal(await f.evaluate((e) => e.classList.contains('fixed')), false);
      const [h, ch] = await Promise.all([f.evaluate((e) => Math.round(e.getBoundingClientRect().height)), f.evaluate((e) => e.contentDocument.body.getBoundingClientRect().height)]);
      assert.ok(Math.abs(h - ch) < 40, `${id}: iframe ${h} vs 내용 ${ch}`);
    }
  });
  await test('독립 페이지 /salary/ 등 4종: h1·정적 FAQ·기준일·자체 iframe 이 동작', async () => {
    for (const c of LIFE) {
      await page.goto(`${BASE}/${c.id}/`);
      assert.equal((await page.locator('h1').innerText()).trim(), c.title);
      assert.equal(await page.locator('.faq details:visible').count(), c.faq.length);
      assert.match(await txt(page, '.how .asof'), /2026년/);
      const f = page.locator('iframe.frame');
      assert.equal(await f.getAttribute('src'), `../${c.widget.path}`);
      await f.contentFrame().locator('.tw').waitFor();
    }
  });
  await test('허브/독립 페이지 진입 시 위젯 로드 404·콘솔 오류 없음', async () => { assert.deepEqual(errors.filter((e) => !/404|Failed to load resource/.test(e)), []); });
  await context.close();
}

console.log('\n[연봉 실수령액·퇴직금 위젯]');
{
  const { context, newPage, errors } = await newCtx({ width: 390 });
  const page = await newPage();
  await page.goto(WIDGET('salary'));
  await test('연봉 4,000만원·1인 → 월 2,944,853원, 연 35,338,236원, 공제 표(4대보험·소득세·지방소득세)', async () => {
    assert.equal(await txt(page, '#o-net'), '2,944,853원');
    assert.equal(await txt(page, '#o-net-y'), '35,338,236원');
    const row = (k) => page.locator(`#t-net tr[data-k=${k}] [data-m]`).innerText();
    assert.equal(await row('nps'), '148,810'); assert.equal(await row('health'), '112,640'); assert.equal(await row('ltc'), '14,800');
    assert.equal(await row('ei'), '28,190'); assert.equal(await row('tax'), '76,400'); assert.equal(await row('local'), '7,640');
    assert.equal(await row('meal'), '200,000'); assert.equal(await row('sum'), '388,480'); assert.equal(await row('net'), '2,944,853');
    assert.equal(await page.locator('#t-net tr[data-k=net] [data-y]').innerText(), '35,338,236');
  });
  await test('월급 기준·부양가족·자녀·식대 토글이 결과에 반영됨 (월급 300만원 → 2,681,230원)', async () => {
    await page.check('input[name=unit][value=monthly]');
    await page.fill('#amount', '300');
    assert.equal(await txt(page, '#amount-lbl'), '월급 (만원, 세전)');
    assert.equal(await txt(page, '#o-net'), '2,681,230원');
    await page.uncheck('#meal');
    const noMeal = Number((await txt(page, '#o-net')).replace(/[^\d]/g, ''));
    assert.ok(noMeal < 2681230);
    await page.check('#meal');
    await page.fill('#family', '3'); await page.fill('#children', '1');
    const withKids = Number((await txt(page, '#o-net')).replace(/[^\d]/g, ''));
    assert.ok(withKids > 2681230, `부양가족·자녀 공제로 실수령 증가 ${withKids}`);
  });
  await test('연봉 1억·가족 3·자녀 2 → 6,771,283원 / 연봉 5,000만·가족 3·자녀 1 → 3,686,916원', async () => {
    await page.check('input[name=unit][value=annual]');
    await page.fill('#family', '3'); await page.fill('#children', '2'); await page.fill('#amount', '10000');
    assert.equal(await txt(page, '#o-net'), '6,771,283원');
    await page.fill('#children', '1'); await page.fill('#amount', '5000');
    assert.equal(await txt(page, '#o-net'), '3,686,916원');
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

console.log('\n[글자수·바이트·원고지 위젯]');
{
  const { context, newPage, errors } = await newCtx({ width: 390 });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  const page = await newPage();
  await page.goto(WIDGET('text-counter'));
  const stat = (k) => page.locator(`#s-${k}`).innerText();
  await test('초기 0, 입력하면 실시간으로 글자수·단어·줄·UTF-8·EUC-KR·원고지 갱신', async () => {
    assert.equal(await stat('with'), '0');
    await page.fill('#text', '안녕하세요 Hello\n세상😀');
    assert.deepEqual([await stat('with'), await stat('no'), await stat('words'), await stat('lines'), await stat('utf8'), await stat('euckr'), await stat('ms')], ['15', '13', '3', '2', '32', '22', '1']);
    assert.match(await txt(page, '#unsupported'), /1개/);
    await page.type('#text', '!');
    assert.equal(await stat('with'), '16');
  });
  await test('원고지: 공백 포함 200자 → 1매, 201자 → 2매, 450자 → 3매', async () => {
    await page.fill('#text', '가'.repeat(200)); assert.equal(await stat('ms'), '1');
    await page.fill('#text', '가'.repeat(201)); assert.equal(await stat('ms'), '2');
    await page.fill('#text', '가'.repeat(450)); assert.equal(await stat('ms'), '3');
    assert.equal(await stat('euckr'), '900'); assert.equal(await stat('utf8'), '1,350');
    assert.equal(await page.locator('#unsupported').isVisible(), false);
  });
  await test('줄바꿈 2자 옵션과 목표 글자수(남은/초과) 표시', async () => {
    await page.fill('#text', 'a\nb\nc');
    assert.equal(await stat('with'), '5');
    await page.check('#crlf');
    assert.equal(await stat('with'), '7'); assert.equal(await stat('utf8'), '7');
    await page.uncheck('#crlf');
    await page.click('[data-goal="500"]');
    assert.equal(await page.inputValue('#goal'), '500');
    assert.match(await txt(page, '#goal-msg'), /495자 남았어요/);
    await page.fill('#goal', '3');
    assert.match(await txt(page, '#goal-msg'), /2자 초과/);
    assert.equal(await page.locator('#bar').evaluate((e) => e.classList.contains('over')), true);
  });
  await test('복사 버튼은 클립보드에 텍스트를 넣고, 지우기 버튼은 모두 0 으로 되돌림', async () => {
    await page.fill('#text', '복사할 글입니다');
    await page.click('#copy');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '복사할 글입니다');
    assert.match(await txt(page, '#msg'), /복사했어요/);
    await page.click('#clear');
    assert.equal(await page.inputValue('#text'), '');
    assert.deepEqual([await stat('with'), await stat('no'), await stat('words'), await stat('lines'), await stat('utf8'), await stat('euckr'), await stat('ms')], ['0', '0', '0', '0', '0', '0', '0']);
  });
  await test('자소서·티스토리·공모전 안내 문구가 화면에 있음', async () => {
    const t = await txt(page, 'body');
    for (const k of ['자기소개서', '티스토리', '공모전', '200자 원고지']) assert.ok(t.includes(k), k);
  });
  await test('글자수 위젯에서 콘솔/페이지 오류 없음', async () => { assert.deepEqual(errors, []); });
  await context.close();
}

console.log('\n[이미지 압축·리사이즈·WebP 위젯]');
{
  const { context, newPage, errors } = await newCtx({ width: 390 });
  const page = await newPage();
  const externalReqs = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.host !== new URL(BASE).host && !/^(data|blob):/.test(r.url())) externalReqs.push(r.url()); });
  await page.goto(WIDGET('image-tools'));
  // 노이즈가 섞인 테스트 이미지를 브라우저 Canvas 로 만들어 파일로 주입(결정적 의사난수)
  const make = (w, h, type, q, name) => page.evaluate(async ([w, h, type, q, name]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); const img = g.createImageData(w, h);
    let s = 12345;
    for (let i = 0; i < img.data.length; i += 4) { s = (s * 1664525 + 1013904223) >>> 0; img.data[i] = (i / 4 % w) % 256 ^ (s >>> 24) & 63; img.data[i + 1] = (s >>> 16) & 255; img.data[i + 2] = (s >>> 8) & 255; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, type, q));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = ''; for (const b of buf) bin += String.fromCharCode(b);
    return { name, mimeType: type, b64: btoa(bin) };
  }, [w, h, type, q, name]);
  const toFile = (o) => ({ name: o.name, mimeType: o.mimeType, buffer: Buffer.from(o.b64, 'base64') });
  const jpg = toFile(await make(1000, 800, 'image/jpeg', 1, 'photo.jpg'));
  const png = toFile(await make(600, 400, 'image/png', undefined, 'shot.png'));
  const bytesOf = async (sel) => Number((await page.locator(sel).innerText()).match(/결과 ([\d.]+) (B|KB|MB)/).slice(1).reduce((n, v, i, a) => (i === 0 ? parseFloat(v) * { B: 1, KB: 1024, MB: 1048576 }[a[1]] : n), 0));

  await test('여러 장 선택 → WebP(0.8) 기본 변환, 원본 대비 용량·감소율·미리보기 표시', async () => {
    assert.equal(await visible(page, '#out'), false);
    await page.setInputFiles('#file', [jpg, png]);
    await page.waitForSelector('.item [data-k=cut]');
    await page.waitForFunction(() => document.querySelectorAll('.item [data-k=cut]').length === 2);
    assert.equal(await page.locator('.item').count(), 2);
    assert.equal(await txt(page, '#t-count'), '2');
    const first = page.locator('.item').first();
    assert.match(await first.innerText(), /원본 .*1000×800px/);
    assert.match(await first.innerText(), /결과 .*1000×800px/);
    assert.match(await first.locator('[data-k=cut]').innerText(), /^[−+]\d+(\.\d)?%$/);
    assert.equal(await first.locator('img').evaluate((i) => i.complete && i.naturalWidth > 0), true, '결과 미리보기 이미지');
    assert.match(await txt(page, '#t-cut'), /^[−+]\d+(\.\d)?%$/);
    assert.equal(await visible(page, '#zip'), true);
  });
  await test('WebP 결과는 원본 JPEG(품질 1.0)보다 작고 실제 image/webp 로 인코딩됨', async () => {
    const out = await bytesOf('.item >> nth=0 >> [data-k=out]');
    assert.ok(out < jpg.buffer.length, `webp ${out} < jpeg ${jpg.buffer.length}`);
    const type = await page.evaluate(async () => { const r = await fetch(document.querySelector('.item img').src); return (await r.blob()).type; });
    assert.equal(type, 'image/webp');
  });
  await test('품질 슬라이더(0.1~1.0): 낮출수록 용량 감소, PNG 선택 시 슬라이더 비활성', async () => {
    assert.equal(await page.getAttribute('#quality', 'min'), '0.1'); assert.equal(await page.getAttribute('#quality', 'max'), '1');
    const setQ = (v) => page.evaluate((v) => { const q = document.querySelector('#quality'); q.value = v; q.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    await page.check('input[name=fmt][value=jpeg]');
    await setQ('0.9'); await page.waitForTimeout(500);
    await page.waitForFunction(() => /−|\+/.test(document.querySelector('.item [data-k=cut]')?.textContent || ''));
    const hi = await bytesOf('.item >> nth=0 >> [data-k=out]');
    await setQ('0.2'); await page.waitForTimeout(700);
    assert.equal(await txt(page, '#q-val'), '0.20');
    await page.waitForFunction((hi) => { const m = document.querySelector('.item [data-k=out]').textContent.match(/결과 ([\d.]+) (B|KB|MB)/); return m && parseFloat(m[1]) * { B: 1, KB: 1024, MB: 1048576 }[m[2]] < hi; }, hi);
    const lo = await bytesOf('.item >> nth=0 >> [data-k=out]');
    assert.ok(lo < hi, `q0.2 ${lo} < q0.9 ${hi}`);
    await page.check('input[name=fmt][value=png]');
    assert.equal(await page.locator('#quality').isDisabled(), true);
    await page.check('input[name=fmt][value=jpeg]');
    assert.equal(await page.locator('#quality').isDisabled(), false);
  });
  await test('최대 너비/높이 리사이즈: 1000×800 → 너비 500 이면 500×400, 높이 300 이면 375×300, 확대 없음', async () => {
    await page.fill('#maxw', '500');
    await page.waitForFunction(() => /500×400px/.test(document.querySelector('.item [data-k=out]').textContent));
    await page.fill('#maxw', ''); await page.fill('#maxh', '300');
    await page.waitForFunction(() => /375×300px/.test(document.querySelector('.item [data-k=out]').textContent));
    await page.fill('#maxh', ''); await page.fill('#maxw', '5000');
    await page.waitForFunction(() => /1000×800px/.test(document.querySelector('.item [data-k=out]').textContent));
    await page.fill('#maxw', '500');
    await page.waitForFunction(() => /500×400px/.test(document.querySelector('.item [data-k=out]').textContent) && /400×267px|600×400px|500×333px/.test(document.querySelectorAll('.item [data-k=out]')[1].textContent));
  });
  await test('단일 다운로드: 파일명 photo-min.jpg, 일괄 다운로드: images-min.zip 에 2개 파일', async () => {
    const [d1] = await Promise.all([page.waitForEvent('download'), page.locator('.item >> nth=0 >> [data-dl]').click()]);
    assert.equal(d1.suggestedFilename(), 'photo-min.jpg');
    const p1 = await d1.path();
    const head = (await import('node:fs')).readFileSync(p1).subarray(0, 3);
    assert.deepEqual([...head], [0xff, 0xd8, 0xff], 'JPEG 시그니처');
    const [d2] = await Promise.all([page.waitForEvent('download'), page.click('#zip')]);
    assert.equal(d2.suggestedFilename(), 'images-min.zip');
    const z = (await import('node:fs')).readFileSync(await d2.path());
    assert.equal(z.readUInt32LE(0), 0x04034b50);
    assert.equal(z.readUInt16LE(z.length - 22 + 10), 2);
    const s = z.toString('latin1');
    assert.ok(s.includes('photo-min.jpg') && s.includes('shot-min.jpg'));
  });
  await test('드래그&드롭으로 이미지 추가, 이미지가 아닌 파일은 제외 안내, 삭제·모두 지우기', async () => {
    const before = await page.locator('.item').count();
    await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 64; c.getContext('2d').fillRect(0, 0, 64, 64);
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'dropped.png', { type: 'image/png' }));
      dt.items.add(new File(['x'], 'note.txt', { type: 'text/plain' }));
      document.querySelector('#drop').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForFunction((n) => document.querySelectorAll('.item').length === n + 1 && document.querySelectorAll('.item [data-k=cut]').length === n + 1, before);
    assert.match(await txt(page, '#err'), /이미지가 아닌 파일은 제외/);
    assert.match(await txt(page, '.item >> nth=2'), /dropped\.png/);
    await page.locator('.item >> nth=2 >> [data-rm]').click();
    assert.equal(await page.locator('.item').count(), before);
    await page.click('#clear');
    assert.equal(await page.locator('.item').count(), 0);
    assert.equal(await visible(page, '#out'), false);
  });
  await test('서버 업로드 없음: 변환 중 외부 네트워크 요청이 발생하지 않음, 외부 CDN 미사용', async () => {
    assert.deepEqual(externalReqs, []);
  });
  await test('이미지 위젯에서 콘솔/페이지 오류 없음', async () => { assert.deepEqual(errors, []); });
  await context.close();
}

console.log('\n[대출 이자·월 상환액 위젯]');
{
  const { context, newPage, errors } = await newCtx({ width: 390 });
  const page = await newPage();
  await page.goto(WIDGET('loan'));
  const cell = (m, k) => page.locator(`#cmp tr[data-method=${m}] [data-k=${k}]`).innerText();
  await test('1억원·4.5%·30년 → 3방식 비교표(월 상환액·총 이자·총 상환액·첫달/마지막달)', async () => {
    assert.equal(await page.locator('#cmp tbody tr').count(), 3);
    assert.deepEqual([await cell('equal', 'first'), await cell('equal', 'last'), await cell('equal', 'interest'), await cell('equal', 'total')], ['506,685원', '506,569원', '82,406,484원', '182,406,484원']);
    assert.deepEqual([await cell('principal', 'first'), await cell('principal', 'last'), await cell('principal', 'interest')], ['652,777원', '279,099원', '67,687,511원']);
    assert.deepEqual([await cell('bullet', 'first'), await cell('bullet', 'last'), await cell('bullet', 'interest'), await cell('bullet', 'total')], ['375,000원', '100,375,000원', '135,000,000원', '235,000,000원']);
    assert.equal(await page.locator('#cmp tr.best').getAttribute('data-method'), 'principal');
    assert.match(await txt(page, '#principal-hint'), /1억원/);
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

console.log('\n[실생활 도구 · 모바일 320px 레이아웃]');
for (const c of LIFE) {
  await test(`${c.id}: 320px 허브(iframe 포함)·독립 페이지·위젯 단독 모두 가로 스크롤 없음, 입력창·버튼 터치 타깃 ≥ 44px`, async () => {
    const { context, newPage } = await newCtx({ width: 320, height: 800 });
    const page = await newPage();
    const docFit = (frame) => frame.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    // 1) 위젯 단독 (320px), 대표 입력/펼침 상태 포함
    await page.goto(WIDGET(c.id));
    if (c.id === 'text-counter') await page.fill('#text', '긴 문장입니다 '.repeat(80) + 'https://example.com/' + 'a'.repeat(120));
    if (c.id === 'loan') { await page.locator('#sched-fold summary').click(); }
    if (c.id === 'salary') { const m = await docFit(page); assert.ok(m.sw <= m.cw); await page.check('input[name=mode][value=sev]'); }
    if (c.id === 'image-tools') {
      await page.setInputFiles('#file', { name: 'a-very-long-file-name-for-layout-check-1234567890.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64') });
      await page.waitForSelector('.item [data-k=cut]');
    }
    const m = await docFit(page);
    assert.ok(m.sw <= m.cw, `위젯 ${c.id}: scrollWidth ${m.sw} > ${m.cw}`);
    const small = await page.evaluate(() => [...document.querySelectorAll('input:not([type=radio]):not([type=checkbox]):not([type=file]), button, select, textarea, summary')].filter((e) => e.getBoundingClientRect().width > 0 && !e.disabled).map((e) => [e.id || e.textContent.trim().slice(0, 12), Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 44));
    assert.deepEqual(small, [], '44px 미만 터치 타깃');
    // 2) 허브 안의 iframe
    await page.goto(`${BASE}/#${c.id}`);
    const f = page.locator(`#panel-${c.id} iframe.frame`);
    const fr = await (await f.elementHandle()).contentFrame();
    await fr.waitForSelector('.tw');
    await page.waitForTimeout(150);
    const m2 = await docFit(fr);
    assert.ok(m2.sw <= m2.cw, `iframe ${c.id}: ${m2.sw} > ${m2.cw}`);
    const pm = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert.ok(pm.sw <= pm.cw, `허브 페이지 가로 스크롤 ${pm.sw} > ${pm.cw}`);
    // 3) 독립 페이지
    await page.goto(`${BASE}/${c.id}/`);
    await (await (await page.locator('iframe.frame').elementHandle()).contentFrame()).waitForSelector('.tw');
    const pm2 = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert.ok(pm2.sw <= pm2.cw, `독립 페이지 ${pm2.sw} > ${pm2.cw}`);
    await context.close();
  });
}

await test('스크린샷 저장(육안 확인용): 실생활 도구 4종 모바일(375)/데스크톱(1280)', async () => {
  for (const [w, h, tag] of [[375, 812, 'mobile'], [1280, 900, 'desktop']]) {
    const { context, newPage } = await newCtx({ width: w, height: h });
    const page = await newPage();
    await page.goto(`${BASE}/#life`);
    await page.click('#tab-life').catch(() => {});
    await page.screenshot({ path: join(SHOTS, `${tag}-life-home.png`), fullPage: true });
    for (const c of LIFE) {
      await page.goto(`${BASE}/#${c.id}`);
      await (await (await page.locator(`#panel-${c.id} iframe`).elementHandle()).contentFrame()).waitForSelector('.tw');
      await page.waitForTimeout(150);
      await page.screenshot({ path: join(SHOTS, `${tag}-${c.id}.png`), fullPage: true });
    }
    await context.close();
  }
});

/* ------------------------------------------------------------------ */
await browser.close();
server.close();
console.log(`\nE2E: ${passed} 통과, ${failures.length} 실패  (대상: 외부 위젯 live ${LIVE.length - LIFE.length}종 + 자체 위젯 ${LIFE.length}종 + 준비중 1종)`);
if (failures.length) { console.log('실패: ' + failures.join(' | ')); process.exit(1); }
