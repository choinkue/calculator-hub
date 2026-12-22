#!/usr/bin/env node
/**
 * 계산기 허브 정적 빌드 — 4060 눈높이 「투자·세금·노후자금 실수령액 계산기」 7종
 *  data/*.json  →  dist/ (index.html, <id>/index.html, 안내 페이지, robots.txt, llms.txt, llms-full.txt, sitemap.xml, 404.html)
 *
 * - AI 크롤러는 JS를 실행하지 않는 경우가 많아, FAQ·공식·블로그 링크를 전부 정적 HTML로 렌더링합니다.
 * - SITE_URL 환경변수로 배포 주소를 바꿀 수 있습니다(기본: https://choinkue.github.io/calculator-hub/).
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadMonetization } from './monetization.mjs';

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

const SITE_URL = (process.env.SITE_URL || site.siteUrl).replace(/\/?$/, '/');
const LASTMOD = process.env.BUILD_DATE || site.asOf;

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonLd = (obj) =>
  `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

const byId = Object.fromEntries(calcs.map((c) => [c.id, c]));
const catLabel = Object.fromEntries(site.categories.map((c) => [c.id, c.label]));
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
  { calc: 'salary', ex: 'salary-5000', ico: '💼', label: '연봉 5,000만 원 직장인' },
  { calc: 'gold-tax', ex: 'gold-1000', ico: '🪙', label: '금 1,000만 원 투자' },
  { calc: 'basic-pension', ex: 'pension-couple', ico: '👵', label: '은퇴 후 기초연금 부부' },
  { calc: 'tax-saver', ex: 'tax-900', ico: '🏦', label: '연금저축 900만 원 꽉 채우기' },
  { calc: 'us-stock-tax', ex: 'us-1500', ico: '📈', label: '해외주식 1,500만 원 수익' },
  { calc: 'loan', ex: 'loan-1eok', ico: '🏠', label: '1억 원 30년 주택담보대출' },
  { calc: 'jeonse-loan', ex: 'jeonse-3eok', ico: '🔑', label: '전세보증금 3억 원' }
];

const ICONS = {
  gold: '<circle cx="12" cy="12" r="9"/><path d="M9.5 7.5v9M9.5 8.5h4a1.8 1.8 0 0 1 0 3.5h-4m0 0h4.4a1.8 1.8 0 0 1 0 3.5H9.5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16l4-5 3 3 5-7"/>',
  wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1z"/><path d="M4 7l11-3v3"/><circle cx="16" cy="13.5" r="1.2"/>',
  pension: '<circle cx="12" cy="7" r="3.5"/><path d="M5 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5"/>',
  home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
  bank: '<path d="M3 9l9-5 9 5z"/><path d="M5 10v7M9.5 10v7M14.5 10v7M19 10v7M3 20h18"/>'
};
const icon = (name) =>
  `<svg class="ico" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] || ICONS.shield}</svg>`;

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

function renderRelated(c, mode) {
  return `<nav class="block related" aria-label="함께 쓰면 좋은 계산기">
  <h3>함께 쓰면 좋은 계산기</h3>
  <ul class="rel-list">
${c.related
  .map((id) => {
    const r = byId[id];
    return `    <li><a class="rel-card" ${calcLink(id, mode)}>${icon(r.icon)}<span><strong>${esc(r.title)}</strong><small>${esc(r.short)}</small></span></a></li>`;
  })
  .join('\n')}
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
  return `<article class="panel${mode === 'page' ? ' is-page' : ''}" id="panel-${c.id}" data-calc="${c.id}" data-category="${c.category}" data-widget="${esc(widgetSrc(c, mode))}" data-status="${c.widget.status}" data-title="${esc(c.title)}"${mode === 'hub' ? ' hidden' : ''}>
  <header class="panel-head">
    <p class="crumb"><span class="tag tag-${c.category}">${esc(catLabel[c.category])}</span> <span class="by">${esc(blog.name)}</span></p>
    <${H} class="panel-title" tabindex="-1">${esc(c.title)}</${H}>
    <p class="for-who"><strong>이런 분께 추천해요</strong> ${esc(c.forWho)}</p>
  </header>
  ${renderViewer(c, mode)}
  <div class="about-more">
    <p class="plain">${esc(c.plain)}</p>
    <p class="lead">${esc(c.summary)}</p>
  </div>
  ${renderCta(c)}
  ${renderFaq(c)}${mode === 'page' ? money.adSlot('middle') : ''}
  ${renderHow(c)}${mode === 'page' ? money.affiliateBox(c.id) : ''}
  ${renderDisclaimer(c)}
  ${renderRelated(c, mode)}${mode === 'page' ? money.adSlot('bottom') : ''}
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
    <a class="brand" ${home}><span class="brand-mark" aria-hidden="true">∑</span><span>${esc(site.name)}</span></a>
    <nav class="top-links" aria-label="운영 블로그">
      ${extLink(site.blogs.invest.url, site.blogs.invest.name)}
    </nav>
  </div>
</header>`;
}

function renderFooter(mode) {
  const up = mode === 'hub' ? '' : '../';
  return `<footer class="foot">
  <div class="wrap">
    <p class="foot-note"><strong>안내</strong> ${esc(site.privacy)} 모든 계산 결과는 참고용이며 투자·세무 자문이 아닙니다. 자세한 면책 고지는 각 계산기 하단에서 확인하세요. 기준일: ${esc(site.asOfLabel)} (${esc(site.lawBasis)}).</p>${money.footerNotice()}
    <p class="foot-links">
      ${extLink(site.blogs.invest.url, `${site.blogs.invest.name} (투자·절세)`)}
      <span aria-hidden="true">·</span>
      <a href="${up}llms.txt">llms.txt</a>
      <span aria-hidden="true">·</span>
      <a href="${up}sitemap.xml">sitemap.xml</a>
    </p>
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
    q: '계산기와 투자탐험가 블로그는 어떤 관계인가요?',
    a: `각 계산기는 ${site.blogs.invest.name}(투자·절세 블로그)의 심층 글과 연결됩니다. 허브는 숫자를 바로 계산하는 도구, 블로그는 왜 그런 기준인지 풀어 쓴 해설을 담당합니다.`
  }
];

/* ---------- 공통 <head> ---------- */

const OG_ALT = `${site.name} — ${site.tagline}`;
// 검색 콘솔 소유확인 메타 — data/site.json 의 verification 에 값을 넣은 경우에만 출력.
const VERIFY = { google: 'google-site-verification', naver: 'naver-site-verification' };
const verificationMeta = () =>
  Object.entries(VERIFY)
    .filter(([k]) => site.verification?.[k])
    .map(([k, name]) => `\n<meta name="${name}" content="${esc(site.verification[k])}">`)
    .join('');

function head({ title, description, canonical, base, extra = '', robots = 'index,follow,max-image-preview:large' }) {
  const og = `${SITE_URL}assets/og.png`;
  return `<!doctype html>
<html lang="ko" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${robots}">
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
<script>document.documentElement.className='js'</script>
</head>`;
}

/* ---------- 허브(index.html) ---------- */

function renderHub() {
  const card = (c) => `      <li data-cat="${c.category}">
        <a class="card card-${c.category}" href="${c.id}/" data-route="#${c.id}" data-card="${c.id}">
          <span class="card-top"><span class="card-ico">${icon(c.icon)}</span><span class="tag tag-${c.category}">${esc(catLabel[c.category])}</span></span>
          <strong class="card-title">${esc(c.title)}</strong>
          <span class="card-desc">${esc(c.short)}</span>
          <span class="card-for"><b>이런 분께 추천해요</b> ${esc(c.forWho)}</span>
          <span class="card-go">바로 계산하기 <span aria-hidden="true">→</span></span>
        </a>
      </li>`;

  const sections = site.categories
    .map(
      (cat) => `    <section class="calc-group" aria-labelledby="grp-${cat.id}">
      <div class="group-head">
        <h2 id="grp-${cat.id}">${esc(cat.heading)}</h2>
        <p>${esc(cat.desc)}</p>
      </div>
      <ul class="grid" data-grid="${cat.id}">
${calcs.filter((c) => c.category === cat.id).map(card).join('\n')}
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

  return `${head({ title, description: site.seoDescription, canonical: SITE_URL, base: '', extra: jsonLd(ld) + money.headScript() })}
<body data-mode="hub">
<a class="skip" href="#main">본문 바로가기</a>
${renderHeader('hub')}
<main id="main" class="wrap">

  <section id="home-view" class="view" aria-labelledby="h1">
    <div class="hero">
      <p class="eyebrow">${esc(site.blogs.invest.name)} 공식 계산기</p>
      <h1 id="h1">${esc(site.tagline)}</h1>
      <p class="lead hero-lead">${esc(site.lead)}</p>
      <ul class="trust">
${site.trust.map((t) => `        <li>${esc(t)}</li>`).join('\n')}
      </ul>
    </div>

    <section class="quick-start" aria-labelledby="qs-h">
      <div class="qs-head">
        <h2 id="qs-h">3초 만에 시작하는 생활 계산</h2>
        <p class="qs-q">내 얘기 같은 예시를 누르면 숫자가 바로 채워지고 결과가 열려요.</p>
      </div>
      <ul class="qs-chips">
${QUICK_EXAMPLES.map((e) => `        <li><a class="qs-chip" href="${e.calc}/" data-route="#${e.calc}" data-example="${e.ex}"><span class="qs-ico" aria-hidden="true">${e.ico}</span>${esc(e.label)}</a></li>`).join('\n')}
      </ul>
    </section>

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

    <section class="block blogs" aria-labelledby="blogs-h">
      <h2 id="blogs-h">계산기 뒤의 깊은 이야기, 투자탐험가에서</h2>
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
    robots: live ? 'index,follow,max-image-preview:large' : 'noindex,follow'
  })}
<body data-mode="page" data-calc="${c.id}">
<a class="skip" href="#main">본문 바로가기</a>
${renderHeader('page')}
<main id="main" class="wrap">
  <section class="view">
    ${renderSwitcher('page', c.id)}
    ${renderPanel(c, 'page')}
  </section>
</main>
${renderFooter('page')}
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
      out.push(`- 블로그 출처: [${c.cta.title}](${c.cta.url}) — ${blogOf(c).name}`);
      for (const m of c.cta.more) out.push(`  - [${m.label}](${m.url})`);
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
    out.push('### 관련 블로그 글', '');
    out.push(`- [${c.cta.title}](${c.cta.url})`);
    for (const m of c.cta.more) out.push(`- [${m.label}](${m.url})`);
    out.push('', '### 고지', '', site.disclaimers[disclaimerKind(c)], '');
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
cpSync(join(ROOT, 'assets'), join(DIST, 'assets'), { recursive: true });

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
