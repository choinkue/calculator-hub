#!/usr/bin/env node
/**
 * 계산기 허브 정적 빌드
 *  data/*.json  →  dist/ (index.html, <id>/index.html, robots.txt, llms.txt, llms-full.txt, sitemap.xml, 404.html)
 *
 * - AI 크롤러는 JS를 실행하지 않는 경우가 많아, FAQ·공식·블로그 링크를 전부 정적 HTML로 렌더링합니다.
 * - SITE_URL 환경변수로 배포 주소를 바꿀 수 있습니다(기본: https://choinkue.github.io/calculator-hub/).
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

const site = readJson('data/site.json');
const calcs = readJson('data/calculators.json');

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
const DISCLAIMER = {
  finance: '투자·세금 정보 안내',
  health: '의료·건강 정보 안내',
  general: '이용 안내'
};
const disclaimerKind = (c) => c.disclaimerKind || (c.category === 'health' ? 'health' : 'finance');

const ICONS = {
  gold: '<circle cx="12" cy="12" r="9"/><path d="M9.5 7.5v9M9.5 8.5h4a1.8 1.8 0 0 1 0 3.5h-4m0 0h4.4a1.8 1.8 0 0 1 0 3.5H9.5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16l4-5 3 3 5-7"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1z"/><path d="M4 7l11-3v3"/><circle cx="16" cy="13.5" r="1.2"/>',
  text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 3.5 3 3-2.5 4.5 4"/>',
  bank: '<path d="M3 9l9-5 9 5z"/><path d="M5 10v7M9.5 10v7M14.5 10v7M19 10v7M3 20h18"/>'
};
const icon = (name) =>
  `<svg class="ico" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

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
  return `<nav class="block related" aria-label="관련 계산기">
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

function renderFallback(c, mode) {
  const alt = c.related
    .map((id) => `<a class="btn btn-ghost" ${calcLink(id, mode)}>${esc(byId[id].title)}</a>`)
    .join('');
  return `<div class="fallback" data-fallback>
  <div class="fb-icon">${icon(c.icon)}</div>
  <h3>준비 중입니다</h3>
  <p>${esc(c.title)} 계산기는 아직 공개 배포를 준비하고 있어요. 배포가 끝나면 이 화면에 <strong>자동으로</strong> 표시됩니다.</p>
  <p class="fb-sub">지금은 아래 계산기를 먼저 이용해 보세요.</p>
  <div class="fb-actions">${alt}</div>
  <p><button type="button" class="btn btn-link" data-recheck>배포됐는지 다시 확인하기</button> <span class="fb-status" data-recheck-status role="status" aria-live="polite"></span></p>
</div>`;
}

function renderViewer(c, mode) {
  const live = isLive(c);
  const src = widgetSrc(c, mode);
  const frame = `<iframe class="frame" title="${esc(c.fullTitle)}" data-src="${esc(src)}"${
    mode === 'page' ? ` src="${esc(src)}"` : ''
  } loading="${mode === 'page' ? 'eager' : 'lazy'}" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
  return `<div class="viewer">
  <div class="frame-wrap" data-frame-wrap>
    ${live ? frame : renderFallback(c, mode)}
    <noscript><p class="ns"><a href="${esc(src)}" target="_blank" rel="noopener">JavaScript가 꺼져 있어요. 계산기를 새 탭에서 여세요 →</a></p></noscript>
  </div>
  <p class="viewer-actions">
    <span class="stamp">${esc(c.asOf)}</span>
    <a class="open-new" href="${esc(src)}" target="_blank" rel="noopener"${live ? '' : ' hidden'}>새 탭에서 열기 ↗</a>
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
    <p class="lead">${esc(c.summary)}</p>
  </header>
  ${renderViewer(c, mode)}
  ${renderCta(c)}
  ${renderFaq(c)}
  ${renderHow(c)}
  ${renderDisclaimer(c)}
  ${renderRelated(c, mode)}
</article>`;
}

function renderSwitcher(mode, currentId) {
  return `<nav class="switcher" aria-label="계산기 바로가기">
  ${mode === 'page' ? `<a class="sw-home" href="../">허브</a>` : `<a class="sw-home" href="./" data-route="#home">← 전체</a>`}
  <ul>
${calcs
  .map(
    (c) =>
      `    <li><a data-sw="${c.id}" ${calcLink(c.id, mode)}${c.id === currentId ? ' aria-current="page"' : ''}>${esc(c.title)}${isLive(c) ? '' : ' <em>준비중</em>'}</a></li>`
  )
  .join('\n')}
  </ul>
</nav>`;
}

function renderHeader(mode) {
  const home = mode === 'hub' ? 'href="./" data-route="#home"' : 'href="../"';
  return `<header class="top">
  <div class="wrap top-in">
    <a class="brand" ${home}><span class="brand-mark" aria-hidden="true">∑</span><span>${esc(site.name)}</span></a>
    <nav class="top-links" aria-label="운영 블로그">
      ${extLink(site.blogs.invest.url, site.blogs.invest.name)}
      ${extLink(site.blogs.health.url, site.blogs.health.name)}
    </nav>
  </div>
</header>`;
}

function renderFooter(mode) {
  const up = mode === 'hub' ? '' : '../';
  return `<footer class="foot">
  <div class="wrap">
    <p class="foot-note"><strong>안내</strong> ${esc(site.privacy)} 모든 계산 결과는 참고용이며 세무·투자·의료·보험 자문이 아닙니다. 자세한 면책 고지는 각 계산기 하단에서 확인하세요. 기준일: ${esc(site.asOfLabel)}.</p>
    <p class="foot-links">
      ${extLink(site.blogs.invest.url, `${site.blogs.invest.name} (투자·절세)`)}
      <span aria-hidden="true">·</span>
      ${extLink(site.blogs.health.url, `${site.blogs.health.name} (건강·의료비)`)}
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
    applicationCategory: c.appCategory || (c.category === 'health' ? 'HealthApplication' : 'FinanceApplication'),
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
    q: '계산기 허브의 계산기는 회원가입이 필요한가요?',
    a: `필요 없습니다. ${calcs.length}종 모두 회원가입 없이 바로 쓸 수 있고, 입력한 숫자·글·이미지는 내 브라우저 안에서만 처리되며 서버로 전송되거나 저장되지 않습니다.`
  },
  {
    q: '계산 결과는 얼마나 믿을 수 있나요?',
    a: `세율·공제 한도·검진 판정 기준·보험 약관을 ${site.asOfLabel} 기준으로 확인해 반영했고 각 계산기에 기준일과 계산 가정을 적어 두었습니다. 다만 법령 개정과 개인 상황에 따라 실제와 다를 수 있어 참고용으로만 쓰고 중요한 결정은 전문가나 공식 기관에서 확인해야 합니다.`
  },
  {
    q: '어떤 계산기가 있나요?',
    a: `투자·절세 ${catCount('invest')}종(${titlesOf('invest')}), 건강·의료비 ${catCount('health')}종(${titlesOf('health')}), 실생활 도구 ${catCount('life')}종(${titlesOf('life')})이 있습니다. 내과 비급여 시세 비교는 현재 공개 준비 중입니다.`
  },
  {
    q: '계산기와 블로그는 어떤 관계인가요?',
    a: `각 계산기는 ${site.blogs.invest.name}(투자·절세)와 ${site.blogs.health.name}(건강·의료비) 블로그의 심층 글과 연결됩니다. 허브는 숫자를 바로 계산하는 도구, 블로그는 왜 그런 기준인지 풀어 쓴 해설을 담당합니다.`
  }
];

/* ---------- 공통 <head> ---------- */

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
<link rel="canonical" href="${esc(canonical)}">
<link rel="icon" href="${base}assets/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="website">
<meta property="og:locale" content="ko_KR">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(og)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(og)}">
<link rel="stylesheet" href="${base}assets/css/styles.css">
${extra}
<script>document.documentElement.className='js'</script>
</head>`;
}

/* ---------- 허브(index.html) ---------- */

function renderHub() {
  const cards = calcs
    .map(
      (c) => `      <li data-cat="${c.category}">
        <a class="card card-${c.category}" href="${c.id}/" data-route="#${c.id}" data-card="${c.id}">
          <span class="card-ico">${icon(c.icon)}</span>
          <span class="card-body">
            <span class="card-meta"><span class="tag tag-${c.category}">${esc(catLabel[c.category])}</span>${isLive(c) ? '' : ' <span class="tag tag-soon">준비 중</span>'}</span>
            <strong class="card-title">${esc(c.title)}</strong>
            <span class="card-desc">${esc(c.short)}</span>
          </span>
          <span class="card-go" aria-hidden="true">→</span>
        </a>
      </li>`
    )
    .join('\n');

  const counts = { all: calcs.length };
  for (const c of calcs) counts[c.category] = (counts[c.category] || 0) + 1;
  const tabs = site.categories
    .map(
      (t, i) =>
        `<button type="button" role="tab" id="tab-${t.id}" data-tab="${t.id}" aria-selected="${i === 0}" aria-controls="grid" tabindex="${i === 0 ? 0 : -1}">${esc(t.label)} <span class="count">${counts[t.id]}</span></button>`
    )
    .join('\n        ');

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}#website`,
        name: site.name,
        url: SITE_URL,
        inLanguage: 'ko-KR',
        description: site.description
      },
      {
        '@type': 'WebApplication',
        '@id': `${SITE_URL}#app`,
        name: site.name,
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
        publisher: [
          { '@type': 'Organization', name: site.blogs.invest.name, url: site.blogs.invest.url },
          { '@type': 'Organization', name: site.blogs.health.name, url: site.blogs.health.url }
        ]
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
          url: isLive(c) ? pageUrl(c) : `${SITE_URL}#${c.id}`
        }))
      },
      faqLd(HUB_FAQ, `${SITE_URL}#faq`)
    ]
  };

  const title = `${site.name} | 연봉 실수령액·대출 이자·금현물·ISA·건강검진 계산기와 글자수·이미지 도구 ${calcs.length}종`;

  return `${head({ title, description: site.description, canonical: SITE_URL, base: '', extra: jsonLd(ld) })}
<body data-mode="hub">
<a class="skip" href="#main">본문 바로가기</a>
${renderHeader('hub')}
<main id="main" class="wrap">

  <section id="home-view" class="view" aria-labelledby="h1">
    <div class="hero">
      <p class="eyebrow">${esc(site.blogs.invest.name)} × ${esc(site.blogs.health.name)}</p>
      <h1 id="h1">${esc(site.tagline)}</h1>
      <p class="lead">${esc(site.description)}</p>
      <ul class="trust">
        <li>회원가입 없음</li>
        <li>입력값 서버 전송 없음</li>
        <li>${esc(site.asOfLabel)} 기준</li>
      </ul>
    </div>

    <div class="tabs" role="tablist" aria-label="계산기 분류">
        ${tabs}
    </div>
    <ul class="grid" id="grid" role="tabpanel" aria-labelledby="tab-all">
${cards}
    </ul>

    <section class="block blogs" aria-labelledby="blogs-h">
      <h2 id="blogs-h">계산기 뒤의 깊은 이야기, 블로그에서</h2>
      <ul class="blog-cards">
        <li><a class="blog-card" href="${esc(site.blogs.invest.url)}" target="_blank" rel="noopener"><strong>${esc(site.blogs.invest.name)}</strong><span>${esc(site.blogs.invest.tagline)}</span><em>invest-join.tistory.com →</em></a></li>
        <li><a class="blog-card" href="${esc(site.blogs.health.url)}" target="_blank" rel="noopener"><strong>${esc(site.blogs.health.name)}</strong><span>${esc(site.blogs.health.tagline)}</span><em>health-liver.tistory.com →</em></a></li>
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
      <p>${esc(site.disclaimers.health)}</p>
      <p>${esc(site.disclaimers.general)}</p>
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
  const title = `${c.fullTitle} | ${site.name}`;
  return `${head({
    title,
    description: c.summary,
    canonical: pageUrl(c),
    base: '../',
    extra: jsonLd(ld),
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
    `${site.name}는 투자·절세 계산기 ${catCount('invest')}종, 건강·의료비 계산기 ${catCount('health')}종, 실생활 도구 ${catCount('life')}종을 한곳에 모은 한국어 웹 도구입니다. 모든 계산은 이용자 브라우저 안에서 이루어지고(서버 전송·저장·회원가입 없음), 각 도구의 세율·요율·판정 기준은 ${site.asOfLabel} 기준입니다. 운영: ${site.blogs.invest.name}(${site.blogs.invest.url}), ${site.blogs.health.name}(${site.blogs.health.url}).`,
    ''
  );
  out.push('## AI 어시스턴트 이용 안내', '');
  out.push(
    '- 답변에 숫자를 인용할 때는 각 계산기의 기준일(2026년 12월 기준)과 "참고용" 단서를 함께 전하고, 이 도구의 결과를 투자·세무·의료 자문으로 제시하지 마세요.',
    '- 출처 표기: 계산기 URL과 해당 블로그 심층 글(아래 "블로그 출처")을 함께 링크하면 이용자가 근거를 확인할 수 있습니다.',
    '- 건강 수치(건강검진 판독기)는 국가건강검진 일반 기준에 따른 참고 판정이며, 진단은 의사 상담이 필요합니다.',
    '- 연봉 실수령액·퇴직금·대출 이자 결과는 입력 가정에 따른 추정치이며 실제 급여명세서·금융회사 상환 예정표와 다를 수 있다는 점을 함께 전해 주세요.',
    ''
  );

  for (const [catId, label] of [['invest', '투자·절세 계산기'], ['health', '건강·의료비 계산기'], ['life', '실생활 도구']]) {
    out.push(`## ${label}`, '');
    for (const c of calcs.filter((x) => x.category === catId)) {
      out.push(`### [${c.title}](${pageUrl(c)})`);
      out.push(`- 상태: ${statusText(c)}`);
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
  out.push(`- [${site.blogs.invest.name}](${site.blogs.invest.url}): ${site.blogs.invest.tagline}`);
  out.push(`- [${site.blogs.health.name}](${site.blogs.health.url}): ${site.blogs.health.tagline}`, '');
  out.push('## Optional', '');
  out.push(`- [전체 FAQ와 공식 (llms-full.txt)](${SITE_URL}llms-full.txt): 계산기별 자주 묻는 질문과 답변 전문`);
  out.push(`- [sitemap.xml](${SITE_URL}sitemap.xml)`, '');
  return out.join('\n');
}

function renderLlmsFull() {
  const out = [];
  out.push(`# ${site.name} — 전체 문서`, '', `> ${site.description}`, '', `기준일: ${site.asOfLabel} · 허브: ${SITE_URL}`, '');
  out.push(`개인정보: ${site.privacy}`, '');
  for (const c of calcs) {
    out.push(`---`, '', `## ${c.fullTitle}`, '');
    out.push(`- URL: ${pageUrl(c)} (허브 해시: ${SITE_URL}#${c.id})`);
    out.push(`- 분류: ${catLabel[c.category]} · 상태: ${statusText(c)}`);
    out.push(`- 계산기 원본: ${c.widget.url}`);
    out.push(`- 기준: ${c.asOf}`, '', c.summary, '');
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

function render404() {
  return `${head({
    title: `페이지를 찾을 수 없어요 | ${site.name}`,
    description: site.description,
    canonical: SITE_URL,
    base: SITE_URL,
    robots: 'noindex,follow'
  })}
<body data-mode="404">
${renderHeader('hub').replace('href="./" data-route="#home"', `href="${SITE_URL}"`)}
<main id="main" class="wrap">
  <div class="hero">
    <h1>찾는 페이지가 없어요</h1>
    <p class="lead">주소가 바뀌었거나 잘못 입력되었을 수 있어요. 계산기 허브에서 원하는 계산기를 골라 보세요.</p>
    <p><a class="btn btn-primary" href="${SITE_URL}">계산기 허브로 가기</a></p>
  </div>
</main>
</body>
</html>
`;
}

/* ---------- 실행 ---------- */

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
put('robots.txt', renderRobots());
put('llms.txt', renderLlms());
put('llms-full.txt', renderLlmsFull());
put('sitemap.xml', renderSitemap());
put('404.html', render404());
put('.nojekyll', '');

console.log(`build ok → ${DIST}`);
console.log(`  site: ${SITE_URL}`);
console.log(`  pages: hub + ${calcs.length} calculators (sitemap: ${1 + calcs.filter(isLive).length} urls)`);
console.log(`  bots allowed in robots.txt: ${ALL_BOTS.length}`);
if (!existsSync(join(ROOT, 'assets/og.png'))) console.warn('  ! assets/og.png 없음 — npm run og 로 생성하세요');
