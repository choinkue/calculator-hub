#!/usr/bin/env node
/**
 * 분석 어댑터 단위 테스트 + 설정 스위치·개인정보 정적 검증. 임시 폴더에만 빌드합니다. 아래 ID 는 테스트 전용 값입니다.
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { apply } from '../scripts/enable-analytics.mjs';

const require = createRequire(import.meta.url);
const A = require('../assets/js/analytics.js');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = mkdtempSync(join(tmpdir(), 'calc-analytics-'));
const GA = 'G-TEST1234';
const CF = '0123456789abcdef0123456789abcdef';
const OFF = { enabled: false, provider: '', cloudflareToken: '', ga4MeasurementId: '' };
const calcs = JSON.parse(readFileSync(join(ROOT, 'data/calculators.json'), 'utf8'));
const PAGES = ['index.html', ...calcs.map((c) => `${c.id}/index.html`)];

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${String(e.message).split('\n').slice(0, 8).join('\n      ')}`); }
}

function fake(config, { search = '', now = 0, store = new Map(), brokenStorage = false } = {}) {
  const scripts = [];
  const win = {};
  const doc = { createElement: () => ({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }), head: { appendChild: (s) => scripts.push(s) } };
  const storage = {
    getItem: (k) => { if (brokenStorage) throw new Error('blocked'); return store.has(k) ? store.get(k) : null; },
    setItem: (k, v) => { if (brokenStorage) throw new Error('blocked'); store.set(k, v); }
  };
  const inst = A.create({ config, win, doc, search, now: () => now, storage });
  return { inst, win, scripts, store };
}

console.log('\n[분석 어댑터 — 단위]');
test('parseUtm: source 필수, 정리·소문자·64자 제한', () => {
  assert.deepEqual(A.parseUtm('?utm_source=YouTube&utm_medium=shorts&utm_campaign=short_40'), { source: 'youtube', medium: 'shorts', campaign: 'short_40' });
  assert.equal(A.parseUtm('?utm_medium=shorts'), null);
  assert.equal(A.parseUtm(''), null);
  assert.equal(A.parseUtm(`?utm_source=${'a'.repeat(100)}`).source.length, 64);
  assert.equal(A.parseUtm('?utm_source=%3Cscript%3E').source, 'script');
});
test('first/last touch·30분 세션, 직접 재방문은 last_touch 를 덮지 않음', () => {
  const min = 60000;
  const a = A.updateAttribution(null, { source: 'youtube', medium: 'shorts', campaign: 'c1' }, 0);
  assert.equal(a.visit_count, 1);
  const b = A.updateAttribution(a, null, 29 * min);
  assert.equal(b.visit_count, 1, '30분 안은 같은 방문');
  assert.equal(b.last_touch.source, 'youtube');
  const c = A.updateAttribution(b, null, 59 * min);
  assert.equal(c.visit_count, 2, '마지막 활동에서 30분이 지나면 새 방문');
  assert.equal(c.last_touch.source, 'youtube');
  const d = A.updateAttribution(c, { source: 'blog', medium: '', campaign: '' }, 60 * min);
  assert.equal(d.first_touch.source, 'youtube');
  assert.equal(d.last_touch.source, 'blog');
  assert.equal(d.first_seen, a.first_seen);
  assert.equal(A.updateAttribution(null, null, 0).first_touch.source, '(direct)');
});
test('provider 형식 검증·선택', () => {
  assert.deepEqual(A.providers(OFF), []);
  assert.deepEqual(A.providers({ ga4MeasurementId: GA, cloudflareToken: CF }), ['cloudflare', 'ga4']);
  assert.deepEqual(A.providers({ provider: 'ga4', ga4MeasurementId: GA, cloudflareToken: CF }), ['ga4']);
  assert.deepEqual(A.providers({ ga4MeasurementId: 'UA-1234-5', cloudflareToken: 'abc' }), []);
});
test('꺼짐: 저장 0·스크립트 0·gtag 없음', () => {
  const f = fake(OFF, { search: '?utm_source=youtube' });
  f.inst.track('calculator_complete', { calculator: 'loan' });
  assert.equal(f.inst.active, false);
  assert.equal(f.store.size, 0);
  assert.equal(f.scripts.length, 0);
  assert.equal(f.win.gtag, undefined);
  assert.equal(f.inst.attribution(), null);
});
test('enabled:true 만: 이 기기에 기록하고 외부 스크립트는 없음', () => {
  const f = fake({ ...OFF, enabled: true }, { search: '?utm_source=youtube' });
  assert.equal(f.inst.attribution().first_touch.source, 'youtube');
  assert.ok(f.store.has(A.KEY));
  assert.equal(f.scripts.length, 0);
});
test('track: 허용 목록의 이벤트·키·값 형식만 전달(금액·입력값·검색어 차단)', () => {
  const f = fake({ ...OFF, ga4MeasurementId: GA }, { search: '?utm_source=youtube' });
  const seen = [];
  f.inst.on((p) => seen.push(p));
  f.inst.track('page_secret', { calculator: 'loan' });
  f.inst.track('share', { calculator: 'loan', method: 'copy', amount: 50000000, value: '5000', birth: '1960-01-01', query: '대출' });
  f.inst.track('share', { calculator: '50000000', method: '1960-01-01' });
  assert.equal(seen.length, 2);
  const keys = ['first_source', 'first_medium', 'first_campaign', 'last_source', 'last_medium', 'last_campaign', 'visit_count'];
  assert.deepEqual(Object.keys(seen[0].params), [...keys, 'calculator', 'method']);
  assert.deepEqual(Object.keys(seen[1].params), keys);
  const sent = f.win.dataLayer.map((a) => [...a]);
  assert.deepEqual(sent.filter((a) => a[0] === 'event').map((a) => a[1]), ['share', 'share']);
  assert.deepEqual(sent.find((a) => a[0] === 'config')[2], { allow_google_signals: false, allow_ad_personalization_signals: false });
  assert.equal(f.scripts[0].src, `https://www.googletagmanager.com/gtag/js?id=${GA}`);
});
test('Cloudflare: beacon 만 싣고 커스텀 이벤트는 보내지 않음', () => {
  const f = fake({ ...OFF, cloudflareToken: CF });
  f.inst.track('partner_click');
  assert.equal(f.scripts[0].src, 'https://static.cloudflareinsights.com/beacon.min.js');
  assert.equal(f.scripts[0].attrs['data-cf-beacon'], JSON.stringify({ token: CF }));
  assert.equal(f.win.gtag, undefined);
});
test('저장소가 막혀 있거나 구독자가 오류를 내도 던지지 않음', () => {
  const f = fake({ ...OFF, enabled: true }, { brokenStorage: true });
  f.inst.on(() => { throw new Error('boom'); });
  assert.doesNotThrow(() => f.inst.track('recent_open', { calculator: 'loan' }));
});

console.log('\n[enable-analytics · 빌드 · CSP]');
let n = 0;
function build(config) {
  const dir = join(TMP, `out${++n}`);
  const cfg = join(TMP, `cfg${n}.json`);
  writeFileSync(cfg, JSON.stringify(config));
  execFileSync(process.execPath, [join(ROOT, 'scripts/build.mjs')], { env: { ...process.env, OUT_DIR: dir, ANALYTICS_CONFIG: cfg }, stdio: 'pipe' });
  return (p) => readFileSync(join(dir, p), 'utf8');
}
const cspOf = (html) => html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/)?.[1];

test('apply: 형식이 틀리면 거부, off 는 모두 비움', () => {
  assert.throws(() => apply(OFF, 'ga4', 'UA-1'));
  assert.throws(() => apply(OFF, 'cloudflare', 'short'));
  assert.throws(() => apply(OFF, 'toString', 'x'));
  assert.equal(apply({ ...OFF, provider: 'cloudflare' }, 'ga4', GA).provider, '');
  assert.deepEqual(apply(apply(apply(OFF, 'ga4', GA), 'cloudflare', CF), 'off'), OFF);
});
test('명령줄 실행: 지정한 설정 파일만 바꿈', () => {
  const file = join(TMP, 'cli.json');
  writeFileSync(file, JSON.stringify(OFF));
  const run = (...args) => execFileSync(process.execPath, [join(ROOT, 'scripts/enable-analytics.mjs'), ...args], { env: { ...process.env, ANALYTICS_CONFIG: file }, stdio: 'pipe' });
  run('ga4', GA);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).ga4MeasurementId, GA);
  assert.throws(() => run('ga4', 'bad'));
  run('off');
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), OFF);
});
test('기본(꺼짐): 허브+13종에 analytics.js·CSP, 분석 도메인 없음·connect-src none', () => {
  const read = build(OFF);
  for (const p of PAGES) {
    const html = read(p);
    assert.match(html, /<script src="(\.\.\/)?assets\/js\/analytics\.js" defer><\/script>/, p);
    const c = cspOf(html);
    assert.ok(c, `${p} CSP`);
    assert.match(c, /connect-src 'none'/);
    assert.match(c, /frame-src 'self' https:\/\/choinkue\.github\.io;/);
    assert.doesNotMatch(c, /google|cloudflare|unsafe/, p);
    assert.doesNotMatch(html, /G-[A-Z0-9]{8,}|방문 통계를 위해/, p);
  }
});
test('켜면: 그 서비스의 도메인만 CSP 에 추가하고 안내 문구 표시', () => {
  const ga = build({ ...OFF, ga4MeasurementId: GA })('loan/index.html');
  assert.match(cspOf(ga), /googletagmanager\.com/);
  assert.doesNotMatch(cspOf(ga), /cloudflare/);
  assert.match(ga, /방문 통계를 위해 Google Analytics/);
  const cf = build({ ...OFF, cloudflareToken: CF })('index.html');
  assert.match(cspOf(cf), /static\.cloudflareinsights\.com/);
  assert.doesNotMatch(cspOf(cf), /google/);
});
test('설정 값이 형식에 안 맞으면 빌드 실패', () => {
  assert.throws(() => build({ ...OFF, ga4MeasurementId: 'G-xx' }));
  assert.throws(() => build({ ...OFF, enabled: 'true' }));
});
test('소스에 측정 ID·토큰 하드코딩 0 (data/analytics.json 만 값을 가질 수 있음)', () => {
  const files = [];
  const walk = (d) => readdirSync(join(ROOT, d), { withFileTypes: true }).forEach((e) =>
    e.isDirectory() ? walk(`${d}/${e.name}`) : /\.(m?js|json|html|css)$/.test(e.name) && files.push(`${d}/${e.name}`));
  ['assets', 'scripts', 'data'].forEach(walk);
  for (const f of files.filter((x) => x !== 'data/analytics.json')) {
    // 사용법 안내의 자리표시자(G-XXXX…)는 제외
    assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8').replace(/G-X+\b/g, ''), /\bG-[A-Z0-9]{8,}\b|\b[0-9a-f]{32}\b/i, f);
  }
});
test('위젯은 완료 알림에 종류와 위젯 id 만 실음', () => {
  const lib = readFileSync(join(ROOT, 'assets/tools/lib/complete.js'), 'utf8');
  assert.equal((lib.match(/postMessage\(/g) || []).length, 1);
  assert.ok(lib.includes("postMessage({ type: 'calc-hub:complete', widget }, window.location.origin)"));
});

rmSync(TMP, { recursive: true, force: true });
console.log(`\n분석: ${passed} 통과, ${failures.length} 실패`);
if (failures.length) process.exit(1);
