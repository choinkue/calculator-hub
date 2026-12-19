#!/usr/bin/env node
/**
 * 라이브 점검(네트워크 필요) — 배포 전후 수동 실행용. CI 기본 테스트에는 포함하지 않습니다(외부 사이트 장애로 흔들리지 않도록).
 *   npm run check:live                 위젯 6종 + 블로그 글 링크 전체
 *   npm run check:live -- --widgets-only
 *   npm run check:live -- --site       배포된 허브(robots/llms/sitemap)까지
 * 사내망·샌드박스처럼 HTTPS 프록시가 필요한 환경에서는 NODE_USE_ENV_PROXY=1 을 앞에 붙이세요(Node 22.21+).
 * 종료코드: live 위젯 또는 블로그 링크 실패 시 1 (hira-price 는 준비중이므로 404 여도 정상)
 */
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const calcs = JSON.parse(readFileSync(join(ROOT, 'data/calculators.json'), 'utf8'));
const site = JSON.parse(readFileSync(join(ROOT, 'data/site.json'), 'utf8'));
const args = new Set(process.argv.slice(2));

async function status(url, method = 'GET') {
  try {
    const r = await fetch(url, { method, redirect: 'follow', signal: AbortSignal.timeout(20000) });
    return { code: r.status, type: r.headers.get('content-type') || '' };
  } catch (e) {
    return { code: 0, type: String(e.cause?.code || e.message) };
  }
}

let bad = 0;
console.log('[위젯]');
for (const c of calcs) {
  const r = await status(c.widget.url);
  const ok = r.code === 200;
  if (c.widget.status === 'live') {
    console.log(`  ${ok ? '✓' : '✗'} ${c.id}  ${r.code}  ${c.widget.url}`);
    if (!ok) bad++;
  } else {
    console.log(`  ${ok ? '● 배포됨 → data/calculators.json 의 status 를 "live" 로 바꾸세요' : '○ 준비중(예상대로 ' + r.code + ')'}  ${c.id}  ${c.widget.url}`);
  }
}

if (!args.has('--widgets-only')) {
  console.log('\n[블로그 링크]');
  const urls = new Map();
  for (const c of calcs) for (const u of [c.cta.url, ...c.cta.more.map((m) => m.url)]) urls.set(u, c.id);
  for (const b of Object.values(site.blogs)) urls.set(b.url, 'home');
  for (const [u, id] of urls) {
    const r = await status(u);
    const ok = r.code === 200;
    console.log(`  ${ok ? '✓' : '✗'} ${r.code || 'ERR'}  ${u}  (${id})${ok ? '' : '  ' + r.type}`);
    if (!ok) bad++;
  }
}

if (args.has('--site')) {
  console.log('\n[배포된 허브]');
  for (const f of ['', 'robots.txt', 'llms.txt', 'llms-full.txt', 'sitemap.xml']) {
    const r = await status(site.siteUrl + f);
    console.log(`  ${r.code === 200 ? '✓' : '✗'} ${r.code}  ${site.siteUrl}${f}`);
    if (r.code !== 200) bad++;
  }
}

console.log(bad ? `\n실패 ${bad}건` : '\n모두 정상');
process.exit(bad ? 1 : 0);
