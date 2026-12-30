#!/usr/bin/env node
/**
 * 계산기 허브 정적 빌드 — 4060 눈높이 「투자·세금·노후자금 실수령액 계산기」 13종
 *  data/*.json  →  dist/ (index.html, <id>/index.html, 안내 페이지, robots.txt, llms.txt, llms-full.txt, sitemap.xml, 404.html)
 *
 * - AI 크롤러는 JS를 실행하지 않는 경우가 많아, FAQ·공식·블로그 링크를 전부 정적 HTML로 렌더링합니다.
 * - SITE_URL 환경변수로 배포 주소를 바꿀 수 있습니다(기본: https://choinkue.github.io/calculator-hub/).
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadMonetization } from './monetization.mjs';
import { csp, FIELD } from './enable-analytics.mjs';
import { netSalary, won } from '../assets/tools/lib/salary.js';
import { compareAll } from '../assets/tools/lib/loan.js';
import { basicPension } from '../assets/tools/lib/basic-pension.js';
import { jeonseLoan, manwon } from '../assets/tools/lib/jeonse.js';
import { giftTax } from '../assets/tools/lib/gift-tax.js';
import { yearEndTax } from '../assets/tools/lib/year-end-tax.js';
import { severancePay } from '../assets/tools/lib/severance-pay.js';
import { unemploymentBenefit } from '../assets/tools/lib/unemployment-benefit.js';
import { continuedPremium } from '../assets/tools/lib/nhis-continued.js';
import { irpWithdraw } from '../assets/tools/lib/irp-withdraw.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// OUT_DIR·MONETIZATION_CONFIG 는 테스트용 재정의. --no-monetization 은 설정과 무관하게 광고·제휴를 끈 빌드(npm test 기준).
const DIST = resolve(ROOT, process.env.OUT_DIR || 'dist');
const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

const site = readJson('data/site.json');
const calcs = readJson('data/calculators.json');
const money = loadMonetization(
  process.argv.includes('--no-monetization') ? null : resolve(ROOT, process.env.MONETIZATION_CONFIG || 'data/monetization.json'),
  calcs.map((c) => c.id)
);

// --no-analytics 는 설정과 무관하게 분석을 끈 빌드(npm test 기준).
const analytics = process.argv.includes('--no-analytics')
  ? { enabled: false, provider: '', cloudflareToken: '', ga4MeasurementId: '' }
  : JSON.parse(readFileSync(resolve(ROOT, process.env.ANALYTICS_CONFIG || 'data/analytics.json'), 'utf8'));
if (typeof analytics.enabled !== 'boolean' || !['', 'cloudflare', 'ga4'].includes(analytics.provider)) throw new Error('analytics 설정 오류: enabled 는 true/false, provider 는 빈 값·cloudflare·ga4');
for (const [field, format] of Object.values(FIELD)) if (analytics[field] && !format.test(analytics[field])) throw new Error(`analytics 설정 오류: ${field} 형식이 올바르지 않습니다`);
const analyticsOn = createRequire(import.meta.url)('../assets/js/analytics.js').providers(analytics);

const SITE_URL = (process.env.SITE_URL || site.siteUrl).replace(/\/?$/, '/');
const LASTMOD = process.env.BUILD_DATE || site.asOf;

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonLd = (obj) =>
  `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

const byId = Object.fromEntries(calcs.map((c) => [c.id, c]));
const catLabel = Object.fromEntries(site.categories.map((c) => [c.id, c.label]));
// 직각(sharp) 계산기: data/calculators.json 의 sharp
const sharpCls = (c) => (c?.sharp ? ' sharp' : '');
const isLive = (c) => c.widget.status === 'live';
const pageUrl = (c) => `${SITE_URL}${c.id}/`;
const blogOf = (c) => site.blogs[c.blog];
// 자체 정적 자산(local) 도구는 허브(/)·독립 페이지(/<id>/)에서 상대 경로가 달라지므로 모드별로 계산한다.
const widgetSrc = (c, mode) => (c.widget.local ? (mode === 'page' ? '../' : '') + c.widget.path : c.widget.url);
const DISCLAIMER = { finance: '투자·세금 정보 안내' };
const disclaimerKind = () => 'finance';

// 허브 개편(2026-12-20)으로 내려간 기존 경로 — 링크가 깨지지 않도록 안내 페이지만 남긴다(noindex, 사이트맵·llms 제외).
const REMOVED_PAGES = ['health-checkup', 'medical-cost', 'hira-price', 'text-counter', 'image-tools'];

// 첫 화면 생활 예시 칩 — 누르면 계산기 패널을 열고 iframe 위젯에 예시 값을 postMessage 로 채웁니다.
const QUICK_EXAMPLES = [
  { calc: 'gift-tax', ex: 'gift-wedding', label: '결혼 자녀 증여' },
  { calc: 'basic-pension', ex: 'pension-couple', label: '부부 기초연금' },
  { calc: 'salary', ex: 'salary-5000', label: '연봉 5,000만' },
  { calc: 'loan', ex: 'loan-1eok', label: '1억 주택대출' }
];

// 계산기별 맞춤 아이콘(32×32 선 그림). 키는 data/calculators.json 의 icon 값입니다.
const ICONS = {
  // 연금저축·ISA: 저금통
  shield: '<path d="M6 17c0-5 4.500-8 10-8 2 0 3.800.4 5.200 1.2L26 8v5c1 1 1.700 2.2 2 3.500h2v5h-2.500c-.8 1.4-2 2.600-3.500 3.4V28h-4v-2.200h-6V28H10v-3.400C7.500 22.800 6 20 6 17z"/><path d="M13 13.500h6"/><circle cx="23" cy="16" r=".6"/><path d="M6 16c-2 0-3-1-3-3"/>',
  // 해외주식: 지구본과 상승선
  chart: '<circle cx="13" cy="19" r="9"/><path d="M4 19h18M13 10c-6 6-6 12 0 18 6-6 6-12 0-18"/><path d="M19 9l4 3 6-7M24 5h5v5"/>',
  // 금: 금괴 3개
  gold: '<path d="M11 8h10l3 8H8zM4 18h10l3 8H1zM18 18h10l3 8H15z"/><path d="M13 12h4"/>',
  // 증여세: 리본을 맨 선물 상자
  gift: '<path d="M4 11h24v6H4zM6 17v11h20V17M16 11v17"/><path d="M16 11c-2-6-9-7-9-3 0 2 3 3 9 3zM16 11c2-6 9-7 9-3 0 2-3 3-9 3z"/>',
  // 연봉: 급여명세서와 원화
  wallet: '<path d="M7 3h18v26l-3-2-3 2-3-2-3 2-3-2-3 2z"/><path d="M11 10l2.500 8 2.500-7 2.500 7 2.500-8M10 14h12"/><path d="M12 22h8"/>',
  // 대출: 달력과 % 
  bank: '<path d="M4 7h24v21H4zM4 13h24M10 3v7M22 3v7"/><circle cx="12" cy="18.500" r="2"/><circle cx="20" cy="23.500" r="2"/><path d="M21 17l-10 8"/>',
  // 기초연금: 지팡이를 든 어르신과 동전
  pension: '<circle cx="12" cy="7" r="4"/><path d="M5 29v-9c0-4 3-6.500 7-6.500s6 2.500 6.500 5.500l4 3M22 29v-7c0-2 3-2 3 0M9 29v-7h6v7"/><circle cx="25" cy="9" r="4"/><path d="M25 7v4"/>',
  // 연말정산: 영수증
  receipt: '<path d="M8 3h16v26l-4-2-4 2-4-2-4 2z"/><path d="M12 10h8M12 15h8M12 20h5"/>',
  // IRP: 동전 더미
  coins: '<ellipse cx="13" cy="9" rx="8" ry="4"/><path d="M5 9v12c0 2 4 4 8 4s8-2 8-4V9M5 15c0 2 4 4 8 4s8-2 8-4M24 16l4 4-4 4M28 20h-6"/>',
  // 퇴직금: 서류 가방
  briefcase: '<path d="M4 10h24v17H4zM11 10V6h10v4M4 17h24M14 17v3h4v-3"/>',
  // 실업급여: 우산
  umbrella: '<path d="M3 16C4 8 9 4 16 4s12 4 13 12zM16 16v9c0 4-6 4-6 0"/>',
  // 건강보험: 건강 카드
  health: '<path d="M4 7h24v19H4z"/><path d="M16 11v11M10.500 16.500h11"/>',
  // 전세: 집과 열쇠
  home: '<path d="M3 15L15 4l12 11"/><path d="M6 13v15h10"/><path d="M11 28v-7h5"/><circle cx="23" cy="20" r="3.500"/><path d="M23 23.500V30M23 27h3"/>'
};
const UI_ICONS = {
  arrow: '<path d="M6 16h20M18 8l8 8-8 8"/>',
  clock: '<circle cx="16" cy="16" r="12"/><path d="M16 9v7l5 3"/>',
  sum: '<path d="M24 9V5H8l9 11-9 11h16v-4"/>'
};
const svg = (paths, cls = 'ico', stroke = 2) =>
  `<svg class="${cls}" viewBox="0 0 32 32" width="24" height="24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
const icon = (name) => svg(ICONS[name] || ICONS.shield, 'ico', 1.8);

/* 카드의 "결과 미리보기" — 자체 계산기는 화면과 같은 계산 모듈로 빌드 때 계산하고,
 * 외부 위젯 3종은 data/calculators.json FAQ 에 이미 적힌 기준만 옮겨 적습니다. */
const PREVIEWS = (() => {
  const sal = netSalary({ amount: 40000000, unit: 'annual', mealTaxFree: true, family: 1, children: 0 });
  const [equal] = compareAll({ principal: 100000000, annualRate: 4.5, months: 360 });
  const pen = basicPension({ household: 'single', income: 1000000, tier: 'unknown' });
  const jeonse = jeonseLoan({ deposit: 3e8, region: 'capital' });
  const gift = giftTax({ relation: 'adult-child', amount: 5e7, giftDate: site.asOf });
  const year = yearEndTax({ salary: 4e7, family: 1, kids: 0, kids9: 0, credit: 1.5e7, debit: 0, saving: 6e6, irp: 0, rent: 0, rentOk: true, prepaid: null });
  const sev = severancePay({ start: '2021-01-01', end: '2025-12-31', m1: 3e6, m2: 3e6, m3: 3e6, bonus: 0, leave: 0, ordinary: 0, weekly15: true });
  const ub = unemploymentBenefit({ monthly: 3e6, hours: 8, age: 45, period: 'y5', disabled: false });
  const nhis = continuedPremium({ premium: 150000, wage: 0, months: 36, regional: 0 });
  const irp = irpWithdraw({ amount: 1e7, reason: 'house', age: 45, untaxed: 0, retire: 0, retireTax: 0 });
  return {
    'year-end-tax': { time: '약 1분', value: `총급여 4,000만원 → ${year.refund >= 0 ? '환급' : '납부'} ${won(Math.abs(year.refund))}`, cond: '1인·카드 1,500만·연금저축 600만(2026년 귀속)' },
    'irp-withdraw': { time: '약 30초', value: `1,000만원 인출 → 세금 ${won(irp.tax)}`, cond: '주택 구입 사유·전액 세액공제분' },
    'severance-pay': { time: '약 30초', value: `월 300만원 5년 → ${won(sev.pay)}`, cond: '상여·연차수당 없음' },
    'unemployment-benefit': { time: '약 30초', value: `월 300만원 → 총 ${won(ub.total)}`, cond: `45세·6년 가입·${ub.days}일(2026년)` },
    'nhis-continued': { time: '약 20초', value: `건보료 15만원 → 월 ${won(nhis.monthly)}`, cond: '장기요양 포함(2026년)' },
    'tax-saver': { time: '약 1분', value: '최대 148.5만원', cond: '900만원 납입·총급여 5,500만원 이하의 세액공제' },
    'us-stock-tax': { time: '약 1분', value: '250만원 공제 후 22%', cond: '해외주식 양도차익에서 손실·경비를 뺀 금액' },
    'gold-tax': { time: '약 1분', value: '비과세 vs 15.4%', cond: 'KRX 금현물 매매차익 vs 금 ETF(일반 계좌)' },
    'gift-tax': { time: '약 30초', value: `성인 자녀에게 5,000만 원 → 세금 ${won(gift.tax)}`, cond: '지난 10년 증여가 없을 때' },
    salary: { time: '약 30초', value: `연봉 4,000만원 → 월 ${won(sal.net)}`, cond: '1인 가구 실수령(추정)' },
    loan: { time: '약 30초', value: `월 ${won(equal.first)}`, cond: '1억원·연 4.5%·30년 원리금균등 첫 달' },
    'basic-pension': { time: '약 20초', value: `혼자 사는 어르신 → 월 최대 ${won(pen.pay)}`, cond: '소득인정액 100만원 · 2027년 개정안(의결 전)' },
    'jeonse-loan': { time: '약 20초', value: `보증금 3억 → 대출 ${manwon(jeonse.loan)}`, cond: '수도권 1주택자 참고 최대' }
  };
})();

/* ---------- 공통 조각 ---------- */

// mode: 'hub' | 'page'. 링크의 href 는 항상 실제 페이지(크롤러·JS 없는 환경용)이고,
// 허브에서는 data-route 로 JS 가 해시 라우팅(#gold-tax)을 가로채 iframe 뷰어를 연다(점진적 향상).
const calcLink = (id, mode) => (mode === 'hub' ? `href="${id}/" data-route="#${id}"` : `href="../${id}/"`);

function extLink(url, label, cls = '') {
  return `<a${cls ? ` class="${cls}"` : ''} href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`;
}

function renderFaq(c) {
  return `<section class="block faq" aria-labelledby="faq-${c.id}">
  <h3 id="faq-${c.id}">자주 묻는 질문</h3>
  <div class="acc">
${c.faq
  .map(
    (f) => `    <details>
      <summary>${esc(f.q)}</summary>
      <p>${esc(f.a)}</p>
    </details>`
  )
  .join('\n')}
  </div>
</section>`;
}

function renderHow(c) {
  return `<section class="block how" aria-labelledby="how-${c.id}">
  <h3 id="how-${c.id}">계산 방식과 기준</h3>
  <p class="asof">기준: ${esc(c.asOf)}</p>
  <ul class="bullets">
${c.formula.map((f) => `    <li>${esc(f)}</li>`).join('\n')}
  </ul>
  <h4>이런 질문에 답해요</h4>
  <ul class="chips">
${c.questions.map((q) => `    <li>${esc(q)}</li>`).join('\n')}
  </ul>
</section>`;
}

function renderCta(c) {
  if (!c.cta) return '';
  const blog = blogOf(c);
  return `<section class="block cta" aria-labelledby="cta-${c.id}" data-blog="${c.blog}">
  <p class="eyebrow">${esc(c.cta.eyebrow)} · ${esc(blog.name)}</p>
  <h3 id="cta-${c.id}">${esc(c.cta.title)}</h3>
  <p>${esc(c.cta.desc)}</p>
  <p><a class="btn btn-primary cta-main" href="${esc(c.cta.url)}" target="_blank" rel="noopener">${esc(c.cta.label)} →</a></p>
  <p class="more-title">함께 읽기</p>
  <ul class="links">
${c.cta.more.map((m) => `    <li>${extLink(m.url, m.label)}</li>`).join('\n')}
    <li>${extLink(blog.url, `${blog.name} 홈 전체 글 보기`, 'home-link')}</li>
  </ul>
</section>`;
}

function renderDisclaimer(c) {
  const kind = disclaimerKind(c);
  const title = DISCLAIMER[kind];
  return `<aside class="block disclaimer ${kind}" role="note" aria-label="${title}">
  <h3>${title}</h3>
  <p>${esc(site.disclaimers[kind])}</p>
</aside>`;
}

/* 가족·지인에게 보내기 — app.js 가 navigator.share(Web Share API)를 먼저 쓰고,
 * 지원하지 않는 브라우저(PC 등)에서는 제목·핵심 설명·현재 주소를 클립보드로 복사합니다. */
const SHARE_LABEL = '가족·지인에게 보내기';
function renderShareBox(c) {
  const attrs = c ? ` data-share-title="${esc(c.title)}" data-share-text="${esc(c.summary)}"` : '';
  return `<div class="share-box panel-share">
  <p class="share-lead"><strong>이 계산기가 도움이 됐다면</strong> 가족·지인에게 문자·카카오톡으로 보내 주세요.</p>
  <button type="button" class="btn btn-outline share-btn" data-share${attrs}>${SHARE_LABEL}</button>
  <p class="share-msg" data-share-msg role="status" aria-live="polite"></p>
</div>`;
}

function renderRelated(c, mode) {
  return `<nav class="block related" aria-label="함께 쓰면 좋은 계산기">
  <h3>함께 쓰면 좋은 계산기</h3>
  <ul class="rel-list">
${c.related
  .map((id) => {
    const r = byId[id];
    return `    <li><a class="rel-card card-${r.category}" ${calcLink(id, mode)}><span class="card-ico">${icon(r.icon)}</span><span class="rel-body"><strong>${esc(r.title)}</strong><small>${esc(r.short)}</small><em>예) ${esc(PREVIEWS[id].value)}</em></span></a></li>`;
  })
  .join('\n')}
  </ul>
</nav>`;
}

/* 결과 바로 아래 · 허브 카드 아래의 ‘다음 계산’ 2개 (data/calculators.json 의 next) */
function renderNext(c, mode, cls) {
  return `<nav class="${cls}${sharpCls(c)}" aria-label="${esc(c.title)} 다음에 확인할 계산">
  <p class="next-title">이어서 확인해 보세요</p>
  <ul>
${c.next.map((n) => `    <li><a class="btn btn-outline next-link" ${calcLink(n.id, mode)}>${esc(n.label)}</a></li>`).join('\n')}
  </ul>
</nav>`;
}

function renderViewer(c, mode) {
  const live = isLive(c);
  const src = widgetSrc(c, mode);
  const frame = `<iframe class="frame" title="${esc(c.fullTitle)}" data-src="${esc(src)}"${
    mode === 'page' ? ` src="${esc(src)}"` : ''
  } loading="${mode === 'page' ? 'eager' : 'lazy'}" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
  return `<div class="viewer">
  <div class="frame-wrap" data-frame-wrap>
    ${live ? frame : ''}
    <noscript><p class="ns"><a href="${esc(src)}" target="_blank" rel="noopener">JavaScript가 꺼져 있어요. 계산기를 새 탭에서 여세요 →</a></p></noscript>
  </div>
  <p class="viewer-actions">
    <span class="stamp">기준: ${esc(c.asOf)}</span>
    <a class="open-new" href="${esc(src)}" target="_blank" rel="noopener"${live ? '' : ' hidden'}>새 탭에서 크게 열기 ↗</a>
  </p>
</div>`;
}

function renderPanel(c, mode) {
  const H = mode === 'page' ? 'h1' : 'h2';
  const blog = blogOf(c);
  return `<article class="panel${mode === 'page' ? ' is-page' : ''}${sharpCls(c)}" id="panel-${c.id}" data-calc="${c.id}" data-category="${c.category}" data-widget="${esc(widgetSrc(c, mode))}" data-status="${c.widget.status}" data-title="${esc(c.title)}"${mode === 'hub' ? ' hidden' : ''}>
  <header class="panel-head">
    <p class="crumb"><span class="tag tag-${c.category}">${esc(catLabel[c.category])}</span> <span class="by">${esc(blog.name)}</span></p>
    <div class="title-row card-${c.category}"><span class="card-ico">${icon(c.icon)}</span><${H} class="panel-title" tabindex="-1">${esc(c.title)}</${H}></div>
    <p class="for-who"><strong>이런 분께 추천해요</strong> ${esc(c.forWho)}</p>
  </header>
  ${renderViewer(c, mode)}
  ${renderNext(c, mode, 'next-steps')}
  ${renderRelated(c, mode)}
  <div class="about-more">
    <p class="plain">${esc(c.plain)}</p>
    <p class="lead">${esc(c.summary)}</p>
  </div>
  ${renderShareBox(c)}
  ${renderCta(c)}
  ${renderFaq(c)}${mode === 'page' ? money.adSlot('middle') : ''}
  ${renderHow(c)}${mode === 'page' ? money.affiliateBox(c.id) : ''}
  ${renderDisclaimer(c)}
${mode === 'page' ? money.adSlot('bottom') : ''}
</article>`;
}

function renderSwitcher(mode, currentId) {
  return `<nav class="switcher" aria-label="계산기 바로가기">
  ${mode === 'page' ? `<a class="sw-home" href="../">← 계산기 목록</a>` : `<a class="sw-home" href="./" data-route="#home">← 계산기 목록</a>`}
  <ul>
${calcs
  .map(
    (c) =>
      `    <li><a data-sw="${c.id}" ${calcLink(c.id, mode)}${c.id === currentId ? ' aria-current="page"' : ''}>${esc(c.title)}</a></li>`
  )
  .join('\n')}
  </ul>
</nav>`;
}

function renderHeader(mode) {
  const home = mode === 'hub' ? 'href="./" data-route="#home"' : mode === 'page' ? 'href="../"' : `href="${SITE_URL}"`;
  return `<header class="top">
  <div class="wrap top-in">
    <a class="brand" ${home}><span class="brand-mark" aria-hidden="true">${svg(UI_ICONS.sum, 'ico', 3)}</span><span>${esc(site.name)}</span></a>
    <div class="readmode js-only" role="group" aria-label="글자 크기와 대비 선택">
      <button type="button" data-read-set="base" aria-pressed="true">기본</button>
      <button type="button" data-read-set="large" aria-pressed="false">크게 보기</button>
      <button type="button" data-read-set="xl" aria-pressed="false">아주 크게<wbr>·고대비</button>
    </div>
    <nav class="top-links" aria-label="운영 블로그">
      ${extLink(site.blogs.invest.url, site.blogs.invest.name)}
    </nav>
  </div>
</header>`;
}

// 행정머니 실측 DB — 홈 푸터에만 싣는 본문 링크(dofollow). 앵커는 각 글의 <title> 그대로.
function renderResearch() {
  return `
    <p class="foot-note"><strong>${esc(site.research.label)}</strong></p>
    <p class="foot-links">
${site.research.links.map((l) => `      ${extLink(l.url, l.title)}`).join('\n')}
    </p>`;
}

// 외부 전송을 켠 빌드에만 나오는 안내.
const analyticsNotice = () =>
  analyticsOn.length
    ? `\n    <p class="foot-note">방문 통계를 위해 ${analyticsOn.map((k) => ({ ga4: 'Google Analytics(쿠키 사용)', cloudflare: 'Cloudflare Web Analytics' })[k]).join('·')}를 사용합니다. 입력한 숫자와 계산 결과는 보내지 않습니다.</p>`
    : '';

function renderFooter(mode) {
  const up = mode === 'hub' ? '' : '../';
  return `<footer class="foot">
  <div class="wrap">
    <p class="foot-note"><strong>안내</strong> ${esc(site.privacy)} 모든 계산 결과는 참고용이며 투자·세무 자문이 아닙니다. 자세한 면책 고지는 각 계산기 하단에서 확인하세요. 기준일: ${esc(site.asOfLabel)} (${esc(site.lawBasis)}).</p>${money.footerNotice()}${analyticsNotice()}
    <p class="foot-links">
      ${extLink(site.blogs.invest.url, `${site.blogs.invest.name} (투자·절세)`)}
      <span aria-hidden="true">·</span>
      <a href="${up}llms.txt">llms.txt</a>
      <span aria-hidden="true">·</span>
      <a href="${up}sitemap.xml">sitemap.xml</a>
    </p>${mode === 'hub' ? renderResearch() : ''}
    <aside class="foot-cross" aria-label="함께 쓰면 좋은 계산기">
      <a class="foot-cross-card" href="${esc(site.partner.url)}" target="_blank" rel="noopener noreferrer">
        <span class="foot-cross-kicker">${esc(site.partner.kicker)}</span>
        <strong>${esc(site.partner.title)}</strong>
        <span class="foot-cross-desc">${esc(site.partner.desc)}</span>
      </a>
    </aside>
  </div>
</footer>`;
}

/* ---------- JSON-LD ---------- */

const orgOf = (c) => ({ '@type': 'Organization', name: blogOf(c).name, url: blogOf(c).url });

function webAppLd(c) {
  return {
    '@type': 'WebApplication',
    '@id': `${pageUrl(c)}#app`,
    name: c.fullTitle,
    alternateName: c.title,
    url: pageUrl(c),
    description: c.summary,
    inLanguage: 'ko-KR',
    applicationCategory: c.appCategory || 'FinanceApplication',
    operatingSystem: 'Any (웹 브라우저)',
    browserRequirements: 'JavaScript 필요',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
    dateModified: LASTMOD,
    publisher: orgOf(c),
    ...(c.widget.local ? {} : { isBasedOn: c.widget.url }),
    featureList: c.inputs
  };
}

const faqLd = (items, id) => ({
  '@type': 'FAQPage',
  '@id': id,
  mainEntity: items.map((f) => ({
    '@type': 'Question',
    name: f.q,
    acceptedAnswer: { '@type': 'Answer', text: f.a }
  }))
});

const catCount = (id) => calcs.filter((c) => c.category === id).length;
const titlesOf = (id) => calcs.filter((c) => c.category === id).map((c) => c.title).join(', ');
const HUB_FAQ = [
  {
    q: '계산기를 쓰려면 회원가입이나 결제가 필요한가요?',
    a: `필요 없습니다. ${calcs.length}종 모두 회원가입·결제 없이 무료로 바로 쓸 수 있고, 입력한 숫자는 내 브라우저 안에서만 계산되며 서버로 전송되지 않습니다. 최근 입력값은 이 브라우저에만 자동으로 기억해 두었다가 다음 방문 때 그대로 불러오고, ‘새로 입력’을 누르면 언제든 지울 수 있습니다.`
  },
  {
    q: '계산 결과는 얼마나 믿을 수 있나요?',
    a: `세율·공제 한도·보험료율을 ${site.asOfLabel} 기준 ${site.lawBasis}과 공공 자료로 확인해 반영했고, 각 계산기에 기준일과 계산 가정을 적어 두었습니다. 다만 법령 개정과 개인 상황에 따라 실제와 다를 수 있으니 참고용으로 쓰고 중요한 결정은 국세청 홈택스나 세무 전문가에게 확인하세요.`
  },
  {
    q: '어떤 계산기가 있나요?',
    a: `세금·절세 ${catCount('tax')}종(${titlesOf('tax')}), 월급·연금·대출 ${catCount('money')}종(${titlesOf('money')})이 있습니다.`
  },
  {
    q: '계산기와 행정머니 블로그는 어떤 관계인가요?',
    a: `각 계산기는 ${site.blogs.invest.name}(투자·절세 블로그)의 심층 글과 연결됩니다. 허브는 숫자를 바로 계산하는 도구, 블로그는 왜 그런 기준인지 풀어 쓴 해설을 담당합니다.`
  }
];

/* ---------- 공통 <head> ---------- */

// OG 이미지(assets/og.png)의 문구와 같은 설명 — 이미지 대체 텍스트.
const OG_ALT = '행정머니 계산기 허브 — 연봉·세금·연금·대출·증여세 간편 계산기 13종';
// 검색 콘솔 소유확인 메타 — data/site.json 의 verification 에 값을 넣은 경우에만 출력.
const VERIFY = { google: 'google-site-verification', naver: 'naver-site-verification' };
const verificationMeta = () =>
  Object.entries(VERIFY)
    .filter(([k]) => site.verification?.[k])
    .map(([k, name]) => `\n<meta name="${name}" content="${esc(site.verification[k])}">`)
    .join('');

// 보기 모드는 첫 화면이 깜빡이지 않게 <head> 에 그대로 넣습니다(안내·404 페이지 포함).
const READMODE_JS = readFileSync(join(ROOT, 'assets/js/readmode.js'), 'utf8').replace(/\r\n/g, '\n');
const JS_CLASS = "document.documentElement.className='js'";
// 계산기 화면(허브·개별 페이지)에만 CSP 와 분석 설정을 넣습니다.
// 애드센스는 도메인 허용 목록 방식의 CSP 를 지원하지 않아, 광고를 켠 빌드에는 CSP 를 넣지 않습니다.
const clientMeta = () =>
  (money.adsenseOn ? '' : `\n<meta http-equiv="Content-Security-Policy" content="${csp(analyticsOn, [JS_CLASS, READMODE_JS])}">`) +
  `\n<meta name="calc-hub-analytics" content="${esc(JSON.stringify(analytics))}">`;

function head({ title, description, canonical, base, extra = '', robots = 'index,follow,max-image-preview:large', client = false }) {
  const og = `${SITE_URL}assets/og.png`;
  return `<!doctype html>
<html lang="ko" class="no-js">
<head>
<meta charset="utf-8">${client ? clientMeta() : ''}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${robots}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="theme-color" content="#0f2942">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}${verificationMeta()}
<link rel="icon" href="${base}assets/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="website">
<meta property="og:locale" content="ko_KR">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical || SITE_URL)}">
<meta property="og:image" content="${esc(og)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(OG_ALT)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(og)}">
<meta name="twitter:image:alt" content="${esc(OG_ALT)}">
<link rel="stylesheet" href="${base}assets/css/styles.css">
${extra}
<script>${JS_CLASS}</script>
<script>${READMODE_JS}</script>
</head>`;
}

/* ---------- 허브(index.html) ---------- */

function renderHub() {
  const featuredIds = site.featured.map((f) => f.id);
  const rest = calcs.filter((c) => !featuredIds.includes(c.id));
  const restCount = (id) => rest.filter((c) => c.category === id).length;
  const example = (value, note) =>
    `<span class="card-preview"><span class="pv-k">결과 예시</span><b class="pv-v">${esc(value)}</b><span class="pv-c">${esc(note)}</span></span>`;
  const forWho = (text) => `<span class="card-for"><b>누가</b> ${esc(text)}</span>`;
  const foot = (time, go) =>
    `<span class="card-foot"><span class="card-time">${svg(UI_ICONS.clock)}${esc(time)}</span><span class="card-go">${go} ${svg(UI_ICONS.arrow)}</span></span>`;

  const card = (c) => `      <li data-cat="${c.category}">
        <a class="card card-${c.category}${sharpCls(c)}" href="${c.id}/" data-route="#${c.id}" data-card="${c.id}">
          <span class="card-top"><span class="card-ico">${icon(c.icon)}</span><span class="card-head"><span class="tag tag-${c.category}">${esc(catLabel[c.category])}</span><strong class="card-title">${esc(c.title)}</strong></span></span>
          ${forWho(c.forWho)}
          ${example(PREVIEWS[c.id].value, PREVIEWS[c.id].cond)}
          ${foot(`입력 ${PREVIEWS[c.id].time}`, '바로 계산하기')}
        </a>
        ${renderNext(c, 'hub', 'card-next')}
      </li>`;

  const featuredCard = (f, i) => {
    const c = byId[f.id];
    const attrs = c
      ? `href="${c.id}/" data-route="#${c.id}" data-card="${c.id}"`
      : `href="${esc(site.partner.url)}" target="_blank" rel="noopener noreferrer" data-partner`;
    return `      <li${c ? ` data-cat="${c.category}"` : ''}>
        <a class="card card-feat${c ? ` card-${c.category}` : ''}" ${attrs}>
          <span class="card-top"><span class="card-ico">${icon(c ? c.icon : 'pension')}</span><span class="card-head"><span class="feat-no">대표 ${i + 1}</span><strong class="card-title">${esc(f.title)}</strong></span></span>
          ${forWho(c ? c.forWho : f.forWho)}
          ${example(c ? PREVIEWS[c.id].value : f.example, c ? PREVIEWS[c.id].cond : f.note)}
          ${foot(f.time, c ? '바로 계산하기' : '새 창에서 계산')}
        </a>${c ? `\n        ${renderNext(c, 'hub', 'card-next')}` : ''}
      </li>`;
  };

  const popularItem = (id, i) => {
    const no = `<span class="popular-no" aria-hidden="true">${i + 1}</span>`;
    if (id !== 'partner') return `        <li><a class="popular-item" href="${id}/" data-route="#${id}">${no}${esc(byId[id].title)}</a></li>`;
    const f = site.featured.find((x) => x.id === 'partner');
    return `        <li><a class="popular-item" href="${esc(site.partner.url)}" target="_blank" rel="noopener noreferrer" data-partner>${no}${esc(f.title)} ↗</a></li>`;
  };

  const sections = site.categories
    .map(
      (cat) => `    <section class="calc-group" data-group="${cat.id}" aria-labelledby="grp-${cat.id}">
      <div class="group-head">
        <h2 id="grp-${cat.id}">${esc(cat.heading)}</h2>
        <p>${esc(cat.desc)}</p>
      </div>
      <ul class="grid" data-grid="${cat.id}">
${rest.filter((c) => c.category === cat.id).map(card).join('\n')}
      </ul>
    </section>`
    )
    .join('\n');

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}#website`,
        name: site.name,
        alternateName: site.tagline,
        url: SITE_URL,
        inLanguage: 'ko-KR',
        description: site.description
      },
      {
        '@type': 'WebApplication',
        '@id': `${SITE_URL}#app`,
        name: `${site.name} — ${site.tagline}`,
        url: SITE_URL,
        description: site.description,
        inLanguage: 'ko-KR',
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'Any (웹 브라우저)',
        browserRequirements: 'JavaScript 필요',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
        dateModified: LASTMOD,
        featureList: calcs.map((c) => c.title),
        publisher: { '@type': 'Organization', name: site.blogs.invest.name, url: site.blogs.invest.url }
      },
      {
        '@type': 'ItemList',
        '@id': `${SITE_URL}#list`,
        name: '계산기 목록',
        numberOfItems: calcs.length,
        itemListElement: calcs.map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: c.title,
          url: pageUrl(c)
        }))
      },
      faqLd(HUB_FAQ, `${SITE_URL}#faq`)
    ]
  };

  const title = `${site.seoTitle} | ${site.name}`;

  return `${head({ title, description: site.seoDescription, canonical: SITE_URL, base: '', extra: jsonLd(ld) + money.headScript(), client: true })}
<body data-mode="hub">
<a class="skip" href="#main">본문 바로가기</a>
${renderHeader('hub')}
<main id="main" class="wrap">

  <section id="home-view" class="view" aria-labelledby="h1">
    <div class="hero-grid">
      <div class="hero">
        <p class="eyebrow">${esc(site.blogs.invest.name)} 무료 생활 계산기</p>
        <h1 id="h1">${esc(site.tagline)}</h1>
        <p class="lead hero-lead">${esc(site.lead)}</p>
        <ul class="trust">
${site.trust.map((t) => `          <li>${esc(t)}</li>`).join('\n')}
        </ul>
      </div>

      <section class="quick-start" aria-labelledby="qs-h">
        <div class="qs-head">
          <h2 id="qs-h">오늘 많이 찾는 계산</h2>
          <p class="qs-q">내 상황과 비슷한 예시를 누르면 숫자를 채워 바로 열어 드려요.</p>
        </div>
        <ul class="qs-chips">
${QUICK_EXAMPLES.map((e) => `          <li><a class="qs-chip" href="${e.calc}/" data-route="#${e.calc}" data-example="${e.ex}">${icon(byId[e.calc].icon)}<span>${esc(e.label)}</span>${svg(UI_ICONS.arrow, 'ico go')}</a></li>`).join('\n')}
        </ul>
        <p class="qs-note">편집자가 고른 예시예요. 열린 화면에서 숫자를 바꿀 수 있어요.</p>
      </section>
    </div>

    <section class="featured" id="featured" aria-labelledby="featured-h">
      <h2 id="featured-h">대표 계산기 ${site.featured.length}가지</h2>
      <ul class="feat-grid">
${site.featured.map(featuredCard).join('\n')}
      </ul>
    </section>

    <section class="recent" id="recent" aria-labelledby="recent-h" hidden>
      <div class="recent-head"><h2 id="recent-h">최근 사용한 계산기</h2><button type="button" class="recent-clear" id="recent-clear">기록 지우기</button></div>
      <ul class="recent-list" id="recent-list"></ul>
    </section>

    <section class="popular" aria-labelledby="popular-h">
      <h2 id="popular-h">많이 찾는 순서</h2>
      <p class="popular-note">편집자가 정한 순서예요(이용 통계가 아닙니다).</p>
      <ol class="popular-list">
${site.popular.map(popularItem).join('\n')}
      </ol>
    </section>

    <h2 class="rest-h">그 밖의 계산기 ${rest.length}종</h2>
    <div class="filter js-only" role="group" aria-label="계산기 분류">
      <button type="button" data-filter="all" aria-pressed="true">전체<em>${rest.length}</em></button>
${site.categories.map((cat) => `      <button type="button" data-filter="${cat.id}" aria-pressed="false">${esc(cat.label)}<em>${restCount(cat.id)}</em></button>`).join('\n')}
    </div>

${sections}

    <ol class="steps" aria-label="사용 방법">
${site.steps
  .map(
    (s) => `      <li><span class="step-no" aria-hidden="true">${esc(s.no)}</span><span class="step-txt"><strong>${esc(s.title)}</strong><span>${esc(s.desc)}</span></span></li>`
  )
  .join('\n')}
    </ol>

    <section class="block standards" aria-labelledby="std-h">
      <h2 id="std-h">믿고 쓸 수 있게, 기준을 밝혀 둡니다</h2>
      <ul class="std-grid">
        <li><strong>세금 기준</strong><span>${esc(site.lawBasis)} · ${esc(site.asOfLabel)} 확인</span></li>
        <li><strong>출처 확인</strong><span>국세청 홈택스·근로소득 간이세액표, 금융위원회·금융회사 공시 기준</span></li>
        <li><strong>내 정보 보호</strong><span>회원가입 없음 · 입력한 숫자는 브라우저 안에서만 계산, 서버 전송 없음(최근 입력값은 이 브라우저에만 자동 저장)</span></li>
      </ul>
    </section>

    <section class="share-box home-share" aria-label="가족·지인에게 보내기">
      <p class="share-lead"><strong>이 계산기 모음이 도움이 됐다면</strong> 가족·지인에게 문자·카카오톡으로 보내 주세요.</p>
      <button type="button" class="btn btn-outline share-btn" data-share>${SHARE_LABEL}</button>
      <p class="share-msg" data-share-msg role="status" aria-live="polite"></p>
    </section>

    <section class="block blogs" aria-labelledby="blogs-h">
      <h2 id="blogs-h">계산기 뒤의 깊은 이야기, 행정머니에서</h2>
      <ul class="blog-cards">
        <li><a class="blog-card" href="${esc(site.blogs.invest.url)}" target="_blank" rel="noopener"><strong>${esc(site.blogs.invest.name)}</strong><span>${esc(site.blogs.invest.tagline)}</span><em>invest-join.tistory.com →</em></a></li>
      </ul>
    </section>

    <section class="block faq" aria-labelledby="hub-faq-h">
      <h2 id="hub-faq-h">자주 묻는 질문</h2>
      <div class="acc">
${HUB_FAQ.map(
  (f) => `        <details>
          <summary>${esc(f.q)}</summary>
          <p>${esc(f.a)}</p>
        </details>`
).join('\n')}
      </div>
    </section>

    <aside class="block disclaimer finance" role="note" aria-label="이용 안내">
      <h2>이용 전 꼭 읽어주세요</h2>
      <p>${esc(site.disclaimers.finance)}</p>
    </aside>
  </section>

  <section id="calc-view" class="view" hidden>
    ${renderSwitcher('hub', null)}
${calcs.map((c) => renderPanel(c, 'hub')).join('\n')}
  </section>

</main>
${renderFooter('hub')}
<script src="assets/js/analytics.js" defer></script>
<script src="assets/js/app.js" defer></script>
</body>
</html>
`;
}

/* ---------- 독립 계산기 페이지 ---------- */

function renderPage(c) {
  const live = isLive(c);
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      webAppLd(c),
      faqLd(c.faq, `${pageUrl(c)}#faq`),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: site.name, item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: c.title, item: pageUrl(c) }
        ]
      }
    ]
  };
  const title = `${c.seoTitle} | ${site.name}`;
  return `${head({
    title,
    description: c.seoDescription,
    canonical: pageUrl(c),
    base: '../',
    extra: jsonLd(ld) + money.headScript(),
    client: true,
    robots: live ? 'index,follow,max-image-preview:large' : 'noindex,follow'
  })}
<body data-mode="page" data-calc="${c.id}"${c.sharp ? ' class="sharp"' : ''}>
<a class="skip" href="#main">본문 바로가기</a>
${renderHeader('page')}
<main id="main" class="wrap">
  <section class="view">
    ${renderSwitcher('page', c.id)}
    ${renderPanel(c, 'page')}
  </section>
</main>
${renderFooter('page')}
<script src="../assets/js/analytics.js" defer></script>
<script src="../assets/js/app.js" defer></script>
</body>
</html>
`;
}

/* ---------- 내려간 기존 페이지 안내 + 404 ---------- */

function renderNotice(title, lead, canonical = SITE_URL) {
  return `${head({
    title: `이용 안내 | ${site.name}`,
    description: site.description,
    canonical,
    base: SITE_URL,
    robots: 'noindex,follow'
  })}
<body data-mode="notice">
${renderHeader('notice')}
<main id="main" class="wrap">
  <div class="hero notice">
    <p class="eyebrow">${esc(site.name)}</p>
    <h1>${esc(title)}</h1>
    <p class="lead">${esc(lead)}</p>
    <p><a class="btn btn-primary" href="${SITE_URL}">계산기 허브로 가기</a></p>
  </div>
</main>
${renderFooter('notice')}
</body>
</html>
`;
}

/* ---------- robots / llms / sitemap ---------- */

// 검색·AI 크롤러 전체 허용. 목록은 공개 문서 기준이며 새 봇은 '*' 규칙이 커버한다.
const BOTS = [
  ['검색 엔진', ['Googlebot', 'Bingbot', 'Yeti', 'Daumoa', 'DuckDuckBot', 'Applebot', 'YandexBot', 'Baiduspider']],
  ['OpenAI', ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User']],
  ['Anthropic', ['ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'anthropic-ai']],
  ['Google AI', ['Google-Extended', 'Google-CloudVertexBot', 'GoogleOther']],
  ['Perplexity', ['PerplexityBot', 'Perplexity-User']],
  ['기타 AI·검색', ['Applebot-Extended', 'Amazonbot', 'meta-externalagent', 'FacebookBot', 'CCBot', 'cohere-ai', 'cohere-training-data-crawler', 'DuckAssistBot', 'YouBot', 'MistralAI-User', 'Bytespider', 'PetalBot', 'Diffbot', 'ImagesiftBot', 'Timpibot']]
];
const ALL_BOTS = BOTS.flatMap(([, list]) => list);

function renderRobots() {
  const lines = [
    '# 계산기 허브 robots.txt',
    '# 모든 검색 엔진과 AI 크롤러(학습·검색·사용자 요청 에이전트)의 접근을 허용합니다.',
    '',
    'User-agent: *',
    'Allow: /',
    ''
  ];
  for (const [group, list] of BOTS) {
    lines.push(`# ${group}`);
    for (const b of list) lines.push(`User-agent: ${b}`);
    lines.push('Allow: /', '');
  }
  lines.push(`Sitemap: ${SITE_URL}sitemap.xml`, `# AI 요약 문서: ${SITE_URL}llms.txt`, `# 전체 FAQ·공식 문서: ${SITE_URL}llms-full.txt`, '');
  return lines.join('\n');
}

const statusText = (c) => (isLive(c) ? '이용 가능' : '공개 준비 중(오픈 시 자동 표시)');

function renderLlms() {
  const out = [];
  out.push(`# ${site.name}`, '');
  out.push(`> ${site.description}`, '');
  out.push(
    `${site.name}는 투자·세금·재무 계산기 ${calcs.length}종(세금·절세 ${catCount('tax')}종, 월급·연금·대출 ${catCount('money')}종)을 한곳에 모은 한국어 웹 도구입니다. 모든 계산은 이용자 브라우저 안에서 이루어지고(서버 전송·회원가입 없음, 최근 입력값은 브라우저에만 자동 저장), 각 도구의 세율·요율·기준은 ${site.asOfLabel} 기준(${site.lawBasis})입니다. 운영: ${site.blogs.invest.name}(${site.blogs.invest.url}).`,
    ''
  );
  out.push('## AI 어시스턴트 이용 안내', '');
  out.push(
    '- 답변에 숫자를 인용할 때는 각 계산기의 기준일(2026년 12월 기준)과 "참고용" 단서를 함께 전하고, 이 도구의 결과를 투자·세무 자문으로 제시하지 마세요.',
    '- 출처 표기: 계산기 URL과 해당 블로그 심층 글(아래 "블로그 출처")을 함께 링크하면 이용자가 근거를 확인할 수 있습니다.',
    '- 연봉 실수령액·퇴직금·대출 이자 결과는 입력 가정에 따른 추정치이며 실제 급여명세서·금융회사 상환 예정표와 다를 수 있다는 점을 함께 전해 주세요.',
    ''
  );

  for (const cat of site.categories) {
    out.push(`## ${cat.heading}`, '');
    for (const c of calcs.filter((x) => x.category === cat.id)) {
      out.push(`### [${c.title}](${pageUrl(c)})`);
      out.push(`- 상태: ${statusText(c)}`);
      out.push(`- 한 줄 설명: ${c.short}`);
      out.push(`- 추천 대상: ${c.forWho}`);
      out.push(`- 요약: ${c.summary}`);
      out.push(`- 입력: ${c.inputs.join(', ')}`);
      out.push(`- 기준일/근거: ${c.asOf}`);
      out.push('- 계산 방식·공식:');
      for (const f of c.formula) out.push(`  - ${f}`);
      out.push('- 질문 예시:');
      for (const q of c.questions) out.push(`  - ${q}`);
      out.push(`- 허브에서 열기: ${SITE_URL}#${c.id}`);
      if (c.cta) {
        out.push(`- 블로그 출처: [${c.cta.title}](${c.cta.url}) — ${blogOf(c).name}`);
        for (const m of c.cta.more) out.push(`  - [${m.label}](${m.url})`);
      }
      out.push('');
    }
  }

  out.push('## 블로그 출처', '');
  out.push(`- [${site.blogs.invest.name}](${site.blogs.invest.url}): ${site.blogs.invest.tagline}`, '');
  out.push('## Optional', '');
  out.push(`- [전체 FAQ와 공식 (llms-full.txt)](${SITE_URL}llms-full.txt): 계산기별 자주 묻는 질문과 답변 전문`);
  out.push(`- [sitemap.xml](${SITE_URL}sitemap.xml)`, '');
  return out.join('\n');
}

function renderLlmsFull() {
  const out = [];
  out.push(`# ${site.name} — 전체 문서`, '', `> ${site.description}`, '', `기준일: ${site.asOfLabel} (${site.lawBasis}) · 허브: ${SITE_URL}`, '');
  out.push(`개인정보: ${site.privacy}`, '');
  for (const c of calcs) {
    out.push(`---`, '', `## ${c.fullTitle}`, '');
    out.push(`- URL: ${pageUrl(c)} (허브 해시: ${SITE_URL}#${c.id})`);
    out.push(`- 분류: ${catLabel[c.category]} · 상태: ${statusText(c)}`);
    out.push(`- 계산기 원본: ${c.widget.url}`);
    out.push(`- 기준: ${c.asOf}`, '', c.summary, '');
    out.push(`- 추천 대상: ${c.forWho}`, '');
    out.push('### 계산 방식·공식', '');
    for (const f of c.formula) out.push(`- ${f}`);
    out.push('', '### 질문 예시', '');
    for (const q of c.questions) out.push(`- ${q}`);
    out.push('', '### 자주 묻는 질문', '');
    for (const f of c.faq) out.push(`**Q. ${f.q}**`, `A. ${f.a}`, '');
    if (c.cta) {
      out.push('### 관련 블로그 글', '');
      out.push(`- [${c.cta.title}](${c.cta.url})`);
      for (const m of c.cta.more) out.push(`- [${m.label}](${m.url})`);
      out.push('');
    }
    out.push('### 고지', '', site.disclaimers[disclaimerKind(c)], '');
  }
  return out.join('\n');
}

function renderSitemap() {
  const urls = [SITE_URL, ...calcs.filter(isLive).map(pageUrl)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u, i) => `  <url>
    <loc>${esc(u)}</loc>
    <lastmod>${LASTMOD}</lastmod>
    <changefreq>${i === 0 ? 'weekly' : 'monthly'}</changefreq>
    <priority>${i === 0 ? '1.0' : '0.8'}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;
}

/* ---------- 실행 ---------- */

// OUT_DIR 로 엉뚱한 폴더를 지우지 않도록, 비어 있거나 이전 빌드 산출물(.nojekyll)인 경우만 삭제한다.
if (DIST !== join(ROOT, 'dist') && existsSync(DIST) && readdirSync(DIST).length && !existsSync(join(DIST, '.nojekyll'))) {
  throw new Error(`OUT_DIR 가 빌드 산출물 폴더가 아닙니다: ${DIST}`);
}
rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
cpSync(join(ROOT, 'assets'), join(DIST, 'assets'), { recursive: true, filter: (src) => !src.endsWith('package.json') });

const put = (rel, body) => {
  const p = join(DIST, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, body);
};

put('index.html', renderHub());
for (const c of calcs) put(`${c.id}/index.html`, renderPage(c));
const notice = renderNotice('이 페이지는 더 이상 제공되지 않아요', '계산기 허브는 투자·세금·재무 계산기로 새롭게 정리했어요. 계산기 허브 홈에서 원하는 계산기를 골라 주세요.');
for (const id of REMOVED_PAGES) put(`${id}/index.html`, notice);
put('robots.txt', renderRobots());
put('llms.txt', renderLlms());
put('llms-full.txt', renderLlmsFull());
put('sitemap.xml', renderSitemap());
put('404.html', renderNotice('찾는 페이지가 없어요', '주소가 바뀌었거나 잘못 입력되었을 수 있어요. 계산기 허브 홈에서 원하는 계산기를 골라 주세요.', null));
put('.nojekyll', '');
const adsTxt = money.adsTxt();
if (adsTxt) put('ads.txt', adsTxt);

console.log(`build ok → ${DIST}`);
console.log(`  site: ${SITE_URL}`);
console.log(`  pages: hub + ${calcs.length} calculators + ${REMOVED_PAGES.length} notices (sitemap: ${1 + calcs.filter(isLive).length} urls)`);
console.log(`  monetization: adsense ${money.adsenseOn ? 'ON' : 'off'}, affiliate ${money.affiliateOn ? 'ON' : 'off'}`);
console.log(`  bots allowed in robots.txt: ${ALL_BOTS.length}`);
if (!existsSync(join(ROOT, 'assets/og.png'))) console.warn('  ! assets/og.png 없음 — npm run og 로 생성하세요');
