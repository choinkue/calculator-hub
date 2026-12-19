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

  await test('홈: h1·카드 6개·탭 3개(전체6/투자3/건강3), 계산기 뷰는 숨김', async () => {
    assert.match(await page.locator('h1').innerText(), /돈과 건강의 숫자/);
    assert.equal(await page.locator('#grid > li:visible').count(), 6);
    const tabs = await page.locator('[role=tab]').allInnerTexts();
    assert.deepEqual(tabs.map((t) => t.replace(/\s+/g, ' ').trim()), ['전체 6', '투자·절세 3', '건강·의료비 3']);
    assert.equal(await visible(page, '#calc-view'), false);
    assert.equal(await page.locator('[role=tab][aria-selected=true]').count(), 1);
  });

  await test('탭 전환: 투자·절세 3종 / 건강·의료비 3종 / 전체 6종 필터링', async () => {
    await page.click('#tab-invest');
    assert.deepEqual(await page.locator('#grid > li:visible').evaluateAll((l) => l.map((x) => x.dataset.cat)), ['invest', 'invest', 'invest']);
    assert.equal(await page.getAttribute('#tab-invest', 'aria-selected'), 'true');
    assert.equal(await page.getAttribute('#tab-all', 'aria-selected'), 'false');
    await page.click('#tab-health');
    assert.deepEqual(await page.locator('#grid > li:visible [data-card]').evaluateAll((l) => l.map((x) => x.dataset.card)), ['health-checkup', 'medical-cost', 'hira-price']);
    await page.click('#tab-all');
    assert.equal(await page.locator('#grid > li:visible').count(), 6);
  });

  await test('탭 키보드 조작: →/←/Home/End, roving tabindex', async () => {
    await page.focus('#tab-all');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-invest');
    assert.equal(await page.getAttribute('#tab-invest', 'aria-selected'), 'true');
    assert.equal(await page.getAttribute('#tab-all', 'tabindex'), '-1');
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-health');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-all');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-health');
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
      assert.equal(await f.getAttribute('src'), c.widget.url);
      assert.equal(await f.getAttribute('title'), c.fullTitle);
      assert.equal(await visible(page, `#panel-${c.id} .open-new`), true);
      assert.equal(await page.getAttribute(`#panel-${c.id} .open-new`, 'href'), c.widget.url);
      // 실제로 위젯 문서가 로드되었는지(모킹 스텁 도달)
      await f.contentFrame().locator('#stub').waitFor();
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
      assert.match(await disc.innerText(), c.category === 'health' ? /의학적 진단.*119/s : /투자·세무 자문이 아닙니다/);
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
        assert.equal(await f.getAttribute('src'), c.widget.url);
        await (await (await f.elementHandle()).contentFrame()).waitForSelector('#stub');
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
    assert.equal(await page.locator('#grid > li:visible').count(), 6);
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
  await test(`${width}px: 홈·계산기 6종 모두 가로 스크롤 없음, 텍스트 잘림 없음`, async () => {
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
await browser.close();
server.close();
console.log(`\nE2E: ${passed} 통과, ${failures.length} 실패  (대상 위젯 live ${LIVE.length}종 + 준비중 1종)`);
if (failures.length) { console.log('실패: ' + failures.join(' | ')); process.exit(1); }
