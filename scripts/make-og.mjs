#!/usr/bin/env node
/** OG 이미지(1200×630) 생성 → assets/og.png. 디자인을 바꿀 때만 실행: npm run og
 *  디자인: 사이트와 같은 핀테크 에디토리얼(미색 지면 #f4f1e8 · 먹색 네이비 #0f2942 · 주홍 #b83d09).
 *  알약형 배지 없음(모서리 4~8px 사각 계통만). 문구는 index.html 의 소개 문구와 맞춥니다.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{width:1200px;height:630px;background:#f4f1e8;color:#0f2942;font-family:"Pretendard","Noto Sans KR","Noto Sans CJK KR","Apple SD Gothic Neo","Malgun Gothic","WenQuanYi Zen Hei",sans-serif;display:flex;flex-direction:column;overflow:hidden}
.top{height:108px;background:#0f2942;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 72px;border-bottom:6px solid #ff8a50}
.brand{display:flex;align-items:center;gap:16px;font-size:36px;font-weight:800;letter-spacing:-.02em}
.brand svg{display:block}
.note{font-size:25px;color:#cfdbea;font-weight:600;letter-spacing:-.01em}
main{padding:56px 72px 48px;flex:1;display:flex;flex-direction:column}
h1{font-size:126px;line-height:1;font-weight:800;letter-spacing:-.045em;color:#0f2942}
.sub{margin-top:24px;font-size:47px;line-height:1.32;font-weight:700;color:#1b3a5c;letter-spacing:-.025em}
.sub b{color:#b83d09;font-weight:800}
.rule{height:2px;background:#b9b09b;margin-top:auto}
.foot{display:flex;justify-content:space-between;align-items:baseline;padding-top:20px}
.lab{font-size:27px;font-weight:700;color:#495568;letter-spacing:-.01em}
.list{font-size:31px;font-weight:800;color:#0f2942;letter-spacing:-.02em}
.list i{font-style:normal;color:#b83d09;margin:0 10px;font-weight:700}
</style>
<div class="top">
  <span class="brand"><svg width="52" height="52" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="8" fill="#fff"/><rect x="14" y="12" width="36" height="40" rx="4" fill="#0f2942"/><rect x="19" y="17" width="26" height="9" rx="2" fill="#7fe3c4"/><g fill="#f4f1e8"><rect x="19" y="31" width="6" height="5" rx="1"/><rect x="29" y="31" width="6" height="5" rx="1"/><rect x="39" y="31" width="6" height="5" rx="1"/><rect x="19" y="40" width="6" height="5" rx="1"/><rect x="29" y="40" width="6" height="5" rx="1"/></g><rect x="39" y="40" width="6" height="5" rx="1" fill="#ff8a50"/></svg>행정머니</span>
  <span class="note">회원가입 없이 무료로</span>
</div>
<main>
<h1>계산기 허브</h1>
<div class="sub">연봉·세금·연금·대출·증여세<br>간편 계산기 <b>13종</b></div>
<div class="rule"></div>
<div class="foot"><span class="lab">대표 계산기</span><span class="list">퇴직 건보료<i>·</i>증여세<i>·</i>기초연금</span></div>
</main>`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || process.env.CHROME_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: resolve(ROOT, 'assets/og.png') });
await browser.close();
console.log('assets/og.png 생성');
