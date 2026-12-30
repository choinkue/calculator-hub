import * as C from './calc.js';

// 수익 슬롯 설정. 비어 있으면 화면에 아무것도 나오지 않습니다.
const SLOTS = {
  adHtmlReady: false,     // 광고 코드를 index.html 의 #ad-slot 에 넣은 뒤 true
  recommendedLinks: [],   // { label, url }
};

const $ = (id) => document.getElementById(id);
const num = (id) => {
  const v = $(id).value.replace(/[,\s]/g, '');
  return v === '' || !/^\d+(\.\d+)?$/.test(v) ? NaN : Number(v);
};
const won = (n) => `${n.toLocaleString('ko-KR')}원`;
const korean = (n) => {
  const eok = Math.floor(n / 1e8);
  const man = Math.floor((n % 1e8) / 1e4);
  return [eok && `${eok.toLocaleString('ko-KR')}억`, man && `${man.toLocaleString('ko-KR')}만`].filter(Boolean).join(' ');
};
const show = (id, html) => { $(id).innerHTML = html; };
const ask = (msg) => `<p class="note">${msg}</p>`;

function convert() {
  const kind = $('c-kind').value;
  const toRent = $('c-dir').value === 'toRent';
  $('c-new-box').hidden = !toRent;
  $('c-rent-box').hidden = toRent;
  const base = num('c-base');
  const cap = C.conversionCap(kind, base);
  const own = $('c-rate').value.trim() !== '';
  const rate = own ? num('c-rate') : cap;
  const formula = kind === 'house' ? '연 10%와 (기준금리 + 2%) 중 낮은 비율' : '연 12%와 (기준금리 × 4.5) 중 낮은 비율';
  $('c-cap').textContent = cap === null ? `상한: ${formula}. 기준금리를 넣으면 계산합니다.` : `법정 상한 연 ${cap}% (${formula})`;
  if (rate === null || Number.isNaN(rate)) return show('c-out', ask('기준금리나 적용 전환율을 입력하세요.'));
  const result = toRent
    ? C.depositToRent(num('c-deposit'), num('c-new'), rate)
    : C.rentToDeposit(num('c-deposit'), num('c-rent'), rate);
  if (result === null) return show('c-out', ask(toRent ? '현재 보증금과, 그보다 작거나 같은 바꾼 뒤 보증금을 입력하세요.' : '보증금·월세를 입력하세요. 전환율은 0보다 커야 합니다.'));
  const over = cap !== null && rate > cap ? '<p><b>입력한 전환율이 법정 상한보다 높습니다.</b></p>' : '';
  show('c-out', `${toRent ? '전환 후 월세' : '환산 전세보증금'}<strong>${won(result)}</strong><p class="note">적용 전환율 연 ${rate}%, 원 미만 버림</p>${over}`);
}

function broker() {
  const type = $('b-type').value;
  const property = $('b-prop').value;
  $('b-price-box').hidden = type !== 'sale';
  $('b-lease-box').hidden = type !== 'lease';
  const monthly = $('b-monthly').value.trim() === '' ? 0 : num('b-monthly');
  const r = C.brokerFee({ type, property, price: num('b-price'), deposit: num('b-deposit'), monthly });
  if (!r) return show('b-out', ask('거래 금액을 입력하세요.'));
  show('b-out', `중개보수 상한(한쪽 당사자, 부가가치세 별도)<strong>${won(r.fee)}</strong><p class="note">거래금액 ${won(r.basis)} × 상한요율 ${r.permille / 10}%${r.limit ? `, 한도액 ${won(r.limit)}` : ''}</p><p class="note">상한 안에서 중개사와 협의해 정합니다.</p>`);
}

function daily() {
  const fee = $('p-fee').value.trim() === '' ? 0 : num('p-fee');
  const r = C.prorate({ from: $('p-from').value, to: $('p-to').value, rent: num('p-rent'), fee, basis: $('p-basis').value });
  if (!r) return show('p-out', ask('기간(시작일 ≤ 퇴실일, 최대 5년)과 월세를 입력하세요.'));
  const rows = r.rows.map((x) => `<tr><td>${x.month}</td><td>${x.days}일</td><td>${won(x.rent)}</td><td>${won(x.fee)}</td></tr>`).join('');
  show('p-out', `정산 합계 (${r.days}일)<strong>${won(r.total)}</strong><table><thead><tr><th>월</th><th>거주</th><th>월세</th><th>관리비</th></tr></thead><tbody>${rows}</tbody></table>`);
}

function notice() {
  const r = C.noticeEnd($('n-date').value);
  if (!r) return show('n-out', ask('집주인이 해지 통지를 받은 날을 입력하세요.'));
  show('n-out', `해지 효력 발생일<strong>${r.effective}</strong><p class="note">3개월 기간의 마지막 날 ${r.periodEnd}. 말일이 토요일·공휴일이면 하루씩 뒤로 밀릴 수 있습니다(민법 제161조).</p>`);
}

function interest() {
  const r = C.delayInterest({ deposit: num('i-deposit'), endDate: $('i-end').value, handoverDate: $('i-hand').value, asOf: $('i-asof').value, suitServedDate: $('i-suit').value });
  if (!r) return show('i-out', ask('보증금, 종료일, 인도일, 계산 기준일을 입력하세요.'));
  show('i-out', `지연이자 추정액<strong>${won(r.interest)}</strong><p class="note">기산일 ${r.start} · 연 5% ${r.days5}일 + 연 12% ${r.days12}일 · 1년 365일 가정</p>`);
}

const groups = [['convert', convert], ['broker', broker], ['daily', daily], ['notice', notice], ['interest', interest]];
for (const [id, fn] of groups) {
  $(id).addEventListener('input', fn);
  fn();
}

for (const el of document.querySelectorAll('input[data-won]')) {
  const hint = document.createElement('span');
  hint.className = 'hint';
  el.after(hint);
  el.addEventListener('input', () => {
    const digits = el.value.replace(/\D/g, '').slice(0, 13);
    el.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
    const n = Number(digits);
    hint.textContent = n >= 10000 ? `${korean(n)}원` : '';
  });
}

const KEY = 'calc-hub:rent-settlement:v1:check';
const boxes = [...document.querySelectorAll('.check input')];
const count = () => { $('check-count').textContent = `${boxes.filter((b) => b.checked).length} / ${boxes.length} 완료`; };
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(boxes.filter((b) => b.checked).map((b) => b.id))); } catch { /* 저장 불가 환경 */ }
  count();
};
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
  for (const b of boxes) b.checked = Array.isArray(saved) && saved.includes(b.id);
} catch { /* 저장값 없음 */ }
for (const b of boxes) b.addEventListener('change', save);
$('check-reset').addEventListener('click', () => { for (const b of boxes) b.checked = false; save(); });
count();

$('ad-slot').hidden = !SLOTS.adHtmlReady;
if (SLOTS.recommendedLinks.length) {
  for (const { label, url } of SLOTS.recommendedLinks) {
    const a = document.createElement('a');
    a.textContent = label;
    a.href = url;
    a.rel = 'noopener';
    const li = document.createElement('li');
    li.append(a);
    $('link-list').append(li);
  }
  $('link-slot').hidden = false;
}
