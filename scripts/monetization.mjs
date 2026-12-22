/**
 * 애드센스·제휴 슬롯 — data/monetization.json 의 플래그가 true 일 때만 HTML 을 만듭니다.
 * 꺼져 있으면 모든 함수가 빈 문자열을 돌려주므로 빈 박스·스크립트·ads.txt 가 전혀 생기지 않습니다.
 * 켰는데 값이 비었거나 형식이 틀리면 빌드를 실패시켜, 가짜 ID 나 고지 없는 제휴 링크가 배포되지 않게 합니다.
 */
import { readFileSync } from 'node:fs';

const ADSENSE_JS = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const fail = (msg) => {
  throw new Error(`monetization 설정 오류: ${msg}`);
};
// 0000…, 1234567890… 처럼 예시로 흔히 쓰는 값은 실제 ID 로 보지 않는다.
const looksFake = (digits) => /^(\d)\1+$/.test(digits) || '12345678901234567890'.startsWith(digits);
const isHttps = (u) => {
  try { return new URL(u).protocol === 'https:'; } catch { return false; }
};

function checkAdsense(a) {
  const id = a.publisherId || '';
  if (!/^ca-pub-\d{16}$/.test(id) || looksFake(id.slice(7))) fail('adsense.publisherId 는 실제 "ca-pub-" + 숫자 16자리여야 합니다');
  const slots = a.slots || {};
  for (const [k, v] of Object.entries(slots)) {
    if (!['middle', 'bottom'].includes(k)) fail(`adsense.slots.${k} 는 없는 위치입니다(middle·bottom)`);
    if (v && (!/^\d{10}$/.test(v) || looksFake(v))) fail(`adsense.slots.${k} 는 실제 광고 단위 ID(숫자 10자리)여야 합니다`);
  }
  if (a.privacyPolicyUrl && !isHttps(a.privacyPolicyUrl)) fail('adsense.privacyPolicyUrl 은 https 주소여야 합니다');
}

function checkAffiliate(f, ids) {
  if ((f.disclosure || '').trim().length < 10) fail('affiliate.disclosure(대가성 고지 문구)를 10자 이상 적어야 합니다');
  if (!Array.isArray(f.links) || !f.links.length) fail('affiliate.links 가 비어 있습니다');
  for (const l of f.links) {
    if (!l.label || !isHttps(l.url)) fail('affiliate.links 의 각 항목에는 label 과 https url 이 필요합니다');
    for (const c of l.calculators || []) if (!ids.includes(c)) fail(`affiliate.links.calculators 에 없는 계산기 id: ${c}`);
  }
}

/** path 가 null 이면 전부 끈 상태. */
export function loadMonetization(path, ids) {
  const cfg = path ? JSON.parse(readFileSync(path, 'utf8')) : {};
  for (const k of ['adsense', 'affiliate']) {
    if (cfg[k] && typeof cfg[k].enabled !== 'boolean') fail(`${k}.enabled 는 true 또는 false 여야 합니다`);
  }
  const ads = cfg.adsense?.enabled ? cfg.adsense : null;
  const aff = cfg.affiliate?.enabled ? cfg.affiliate : null;
  if (ads) checkAdsense(ads);
  if (aff) checkAffiliate(aff, ids);

  return {
    adsenseOn: !!ads,
    affiliateOn: !!aff,
    headScript: () => (ads ? `\n<script async src="${ADSENSE_JS}?client=${ads.publisherId}" crossorigin="anonymous"></script>` : ''),
    adSlot(position) {
      const slot = ads?.slots?.[position];
      if (!slot) return '';
      return `
  <aside class="ad-slot" data-ad-position="${position}" aria-label="광고">
    <p class="ad-label">광고</p>
    <ins class="adsbygoogle" data-ad-client="${ads.publisherId}" data-ad-slot="${slot}" data-ad-format="auto" data-full-width-responsive="true"></ins>
    <script>(window.adsbygoogle = window.adsbygoogle || []).push({});</script>
  </aside>`;
    },
    affiliateBox(calcId) {
      const links = (aff?.links || []).filter((l) => !l.calculators || l.calculators.includes(calcId));
      if (!links.length) return '';
      return `
  <aside class="block affiliate" aria-label="제휴 링크">
    <p class="disclosure">${esc(aff.disclosure)}</p>
    <ul class="links">
${links.map((l) => `      <li><a href="${esc(l.url)}" target="_blank" rel="sponsored nofollow noopener"><span>${esc(l.label)}${l.desc ? `<small>${esc(l.desc)}</small>` : ''}</span></a></li>`).join('\n')}
    </ul>
  </aside>`;
    },
    footerNotice() {
      if (!ads) return '';
      const link = ads.privacyPolicyUrl
        ? ` <a href="${esc(ads.privacyPolicyUrl)}" target="_blank" rel="noopener">개인정보처리방침</a>`
        : '';
      return `\n    <p class="foot-note">이 사이트는 Google 애드센스 광고를 게재할 수 있으며, Google 등 제3자 광고 사업자가 쿠키를 사용할 수 있습니다.${link}</p>`;
    },
    // ads.txt 는 호스트 루트에 있어야 인식된다(README 참고).
    adsTxt: () => (ads ? `google.com, ${ads.publisherId.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n` : '')
  };
}
