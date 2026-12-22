#!/usr/bin/env node
/**
 * 광고·제휴 플래그 검증 — 임시 폴더에만 빌드합니다(dist/ 는 건드리지 않음). 아래 ID 는 테스트 전용 값입니다.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = mkdtempSync(join(tmpdir(), 'calc-money-'));
const ADS = { enabled: true, publisherId: 'ca-pub-9081726354453627', slots: { middle: '9081726354', bottom: '' } };
const AFF = { enabled: true, disclosure: '이 링크로 구매하면 운영자가 수수료를 받을 수 있습니다.', links: [{ label: '테스트 상품', url: 'https://example.com/p', calculators: ['loan'] }] };

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${String(e.message).split('\n').slice(0, 8).join('\n      ')}`); }
}

let n = 0;
function build(config) {
  const dir = join(TMP, `out${++n}`);
  const cfg = join(TMP, `cfg${n}.json`);
  writeFileSync(cfg, JSON.stringify(config));
  const env = { ...process.env, OUT_DIR: dir, MONETIZATION_CONFIG: cfg };
  execFileSync(process.execPath, [join(ROOT, 'scripts/build.mjs')], { env, stdio: 'pipe' });
  return { env, read: (p) => readFileSync(join(dir, p), 'utf8'), has: (p) => existsSync(join(dir, p)) };
}

console.log('\n[광고·제휴 config 플래그]');
test('저장소 기본값은 둘 다 꺼짐 + ID·링크 비어 있음', () => {
  const c = JSON.parse(readFileSync(join(ROOT, 'data/monetization.json'), 'utf8'));
  if (!c.adsense.enabled) assert.equal(c.adsense.publisherId, '');
  if (!c.affiliate.enabled) assert.deepEqual(c.affiliate.links, []);
});
test('꺼져 있으면 ID 를 적어 두어도 아무것도 출력하지 않음', () => {
  const b = build({ adsense: { ...ADS, enabled: false }, affiliate: { ...AFF, enabled: false } });
  for (const p of ['index.html', 'loan/index.html']) assert.doesNotMatch(b.read(p), /ca-pub|adsbygoogle|class="ad-slot|class="block affiliate|example\.com/);
  assert.ok(!b.has('ads.txt'));
});
test('켜면: 계산기 페이지에만 지정한 슬롯·제휴 박스, 허브에는 로더만, ads.txt 생성, SEO 점검 통과', () => {
  const b = build({ adsense: ADS, affiliate: AFF });
  const loan = b.read('loan/index.html');
  assert.equal((loan.match(/class="ad-slot"/g) || []).length, 1, 'ID 가 빈 bottom 슬롯은 출력하지 않음');
  assert.ok(loan.includes('data-ad-slot="9081726354"') && loan.includes('class="block affiliate"'));
  assert.ok(!b.read('salary/index.html').includes('class="block affiliate"'), '대상 계산기만');
  const hub = b.read('index.html');
  assert.ok(hub.includes('adsbygoogle.js?client=ca-pub-9081726354453627'));
  assert.ok(!hub.includes('class="ad-slot"') && !hub.includes('class="block affiliate"'));
  assert.doesNotMatch(b.read('404.html'), /adsbygoogle/);
  assert.equal(b.read('ads.txt'), 'google.com, pub-9081726354453627, DIRECT, f08c47fec0942fa0\n');
  execFileSync(process.execPath, [join(ROOT, 'tests/seo.test.mjs')], { env: b.env, stdio: 'pipe' });
});
test('켰는데 값이 비었거나 예시 값·고지 없음이면 빌드 실패', () => {
  for (const bad of [
    { adsense: { ...ADS, publisherId: '' } },
    { adsense: { ...ADS, publisherId: 'ca-pub-0000000000000000' } },
    { adsense: { ...ADS, publisherId: 'ca-pub-XXXXXXXXXXXXXXXX' } },
    { adsense: { ...ADS, slots: { middle: '1234567890' } } },
    { affiliate: { ...AFF, disclosure: '' } },
    { affiliate: { ...AFF, links: [] } },
    { affiliate: { ...AFF, links: [{ label: 'x', url: 'javascript:alert(1)' }] } },
    { adsense: { ...ADS, enabled: 'false' } }
  ]) assert.throws(() => build(bad), /monetization 설정 오류/, JSON.stringify(bad));
});

rmSync(TMP, { recursive: true, force: true });
console.log(`\n광고·제휴 플래그: ${passed} 통과, ${failures.length} 실패`);
if (failures.length) process.exit(1);
