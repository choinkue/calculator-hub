#!/usr/bin/env node
/** OG 이미지(1200×630) 생성 → assets/og.png. 디자인을 바꿀 때만 실행: npm run og */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#0f2942;color:#fff;font-family:"Pretendard","Noto Sans CJK KR","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic","WenQuanYi Zen Hei",sans-serif;padding:64px 72px;display:flex;flex-direction:column;justify-content:space-between}
.k{font-size:28px;color:#9fc2e8;font-weight:700}
h1{font-size:76px;line-height:1.18;letter-spacing:-.02em;margin-top:18px;font-weight:800}
h1 b{color:#5eead4}
.g{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
.c{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);border-radius:18px;padding:18px 22px;font-size:26px;font-weight:700}
.c small{display:block;font-size:20px;color:#9fc2e8;font-weight:500;margin-top:4px}
</style>
<div><div class="k">투자탐험가 × 내과 건강노트</div><h1>돈과 건강의 숫자를<br><b>계산기 6종</b>으로 한 번에</h1></div>
<div class="g">
<div class="c">금현물·금ETF<small>세후 수익 비교</small></div>
<div class="c">연금저축·ISA<small>절세 계산기</small></div>
<div class="c">해외주식<small>양도세·손익통산</small></div>
<div class="c">건강검진<small>5대 수치 판독</small></div>
<div class="c">실손보험<small>의료비 공제</small></div>
<div class="c">내과 비급여<small>시세 비교</small></div>
</div>`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.screenshot({ path: resolve(ROOT, 'assets/og.png') });
await browser.close();
console.log('assets/og.png 생성');
