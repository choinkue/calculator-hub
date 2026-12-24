#!/usr/bin/env node
/**
 * 분석 켜기/끄기: data/analytics.json 만 바꿉니다. CSP 는 빌드가 이 설정을 보고 만듭니다(아래 csp()).
 *   node scripts/enable-analytics.mjs ga4 G-XXXXXXXXXX
 *   node scripts/enable-analytics.mjs cloudflare <32자리 토큰>
 *   node scripts/enable-analytics.mjs off
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DOMAINS = {
  cloudflare: { script: ['https://static.cloudflareinsights.com'], connect: ['https://cloudflareinsights.com'], img: [] },
  ga4: {
    script: ['https://www.googletagmanager.com'],
    connect: ['https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com'],
    img: ['https://*.google-analytics.com', 'https://*.googletagmanager.com']
  }
};
export const FIELD = { cloudflare: ['cloudflareToken', /^[0-9a-f]{32}$/i], ga4: ['ga4MeasurementId', /^G-[A-Z0-9]{4,20}$/] };

/** kinds: 켜진 분석 서비스, inline: HTML 에 그대로 넣는 실행 스크립트 본문(해시로 허용) */
export function csp(kinds, inline = []) {
  const pick = (k) => kinds.flatMap((n) => DOMAINS[n][k]);
  const hashes = inline.map((s) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`);
  const connect = pick('connect');
  return [
    "default-src 'self'",
    ["script-src 'self'", ...hashes, ...pick('script')].join(' '),
    "style-src 'self'",
    ["img-src 'self' data:", ...pick('img')].join(' '),
    `connect-src ${connect.length ? connect.join(' ') : "'none'"}`,
    // 외부 위젯 3종 iframe (라이브에서는 같은 호스트, 로컬 점검에서는 교차 오리진)
    "frame-src 'self' https://choinkue.github.io",
    "object-src 'none'",
    "form-action 'none'",
    "base-uri 'none'"
  ].join('; ');
}

export function apply(config, kind, value) {
  if (kind === 'off') return { ...config, enabled: false, provider: '', cloudflareToken: '', ga4MeasurementId: '' };
  if (!Object.hasOwn(FIELD, kind) || !FIELD[kind][1].test(value || '')) throw new Error('값 형식이 올바르지 않습니다.');
  return { ...config, provider: '', [FIELD[kind][0]]: value };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = resolve(ROOT, process.env.ANALYTICS_CONFIG || 'data/analytics.json');
  try {
    const out = apply(JSON.parse(readFileSync(file, 'utf8')), process.argv[2], process.argv[3]);
    writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
    console.log('적용했습니다. git diff 로 확인한 뒤 올리세요(main 에 머지하면 배포 빌드에 반영됩니다).');
  } catch (e) {
    console.error(`${e.message}\n사용법: node scripts/enable-analytics.mjs ga4 G-XXXX | cloudflare 토큰 | off`);
    process.exit(1);
  }
}
