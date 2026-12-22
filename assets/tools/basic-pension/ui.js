import { basicPension, validatePension, won } from '../lib/basic-pension.js';
import { reportHeight } from '../lib/frame-height.js';

const $ = (s) => document.querySelector(s);
const radio = (n) => document.querySelector(`input[name=${n}]:checked`).value;

function render() {
  const raw = $('#income').value.trim();
  const p = { household: radio('household'), income: raw === '' ? NaN : Math.round(Number(raw) * 10000), tier: radio('tier') };
  document.querySelectorAll('.presets button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === raw)));
  const err = validatePension(p);
  $('#err').textContent = err;
  $('#res').hidden = !!err;
  if (err) return;
  const r = basicPension(p);
  const who = p.household === 'couple' ? '부부 합산' : '혼자';
  const limit = won(r.threshold);
  if (!r.eligible) {
    $('#line').textContent = `받기 어려워요. 소득인정액이 선정기준액 ${limit}보다 ${won(r.over)} 많아요.`;
    $('#o-pay').textContent = '0원';
    $('#o-cur').textContent = '0원';
    $('#o-label').textContent = '매달 예상 수령액';
    $('#detail').textContent = '2027년 선정기준액이 새로 고시되면 결과가 달라질 수 있어요.';
    return;
  }
  const unsure = p.tier === 'unknown' && r.low !== r.pay;
  $('#line').textContent = `받을 가능성이 있어요. ${who} 매달 ${unsure ? '최대 ' : '약 '}${won(r.pay)}이에요.`;
  $('#o-label').textContent = `매달 ${unsure ? '최대 ' : ''}예상 수령액 (개정안)`;
  $('#o-pay').textContent = won(r.pay);
  $('#o-cur').textContent = won(r.currentPay);
  $('#detail').textContent = [
    unsure ? `소득 구간에 따라 ${won(r.low)}~${won(r.pay)}이에요.` : '',
    r.reduced ? `선정기준액(${limit})에 가까워 일부 줄어든 금액이에요.` : `선정기준액 ${limit} 이하예요.`
  ].filter(Boolean).join(' ');
}

$('#form').addEventListener('input', render);
$('#form').addEventListener('submit', (e) => e.preventDefault());
document.querySelectorAll('.presets button').forEach((b) => b.addEventListener('click', () => { $('#income').value = b.dataset.v; render(); }));
render();
reportHeight('basic-pension-widget:height', $('#app'));
