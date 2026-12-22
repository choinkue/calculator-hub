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
body{width:1200px;height:630px;background:linear-gradient(135deg,#0f2942 0%,#163a5f 100%);color:#fff;font-family:"Pretendard","Noto Sans CJK KR","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic","WenQuanYi Zen Hei",sans-serif;padding:58px 68px;display:flex;flex-direction:column;justify-content:space-between}
.k{font-size:29px;color:#e3c26a;font-weight:800;letter-spacing:.01em}
h1{font-size:70px;line-height:1.2;letter-spacing:-.02em;margin-top:14px;font-weight:800}
h1 b{color:#7fe3c4}
.g{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.c{background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.22);border-radius:18px;padding:16px 20px;font-size:25px;font-weight:700}
.c small{display:block;font-size:19px;color:#b8cfe9;font-weight:500;margin-top:4px}
</style>
<div><div class="k">투자탐험가 공식 계산기</div><h1>투자·세금·노후자금<br><b>실수령액 계산기 7종</b></h1></div>
<div class="g">
<div class="c">연금저축·ISA<small>절세 계산기</small></div>
<div class="c">해외주식<small>양도세·손익통산</small></div>
<div class="c">금현물·금ETF<small>세후 수익 비교</small></div>
<div class="c">연봉 실수령액<small>·퇴직금 계산기</small></div>
<div class="c">대출 이자<small>월 상환액 계산기</small></div>
<div class="c">기초연금<small>예상 수령액 확인</small></div>
<div class="c">전세대출<small>보증비율 70% 계산</small></div>
<div class="c" style="background:rgba(201,151,28,.22);border-color:rgba(227,194,106,.55)">회원가입 없음<small>숫자만 넣으면 바로 계산</small></div>
</div>`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.screenshot({ path: resolve(ROOT, 'assets/og.png') });
await browser.close();
console.log('assets/og.png 생성');
