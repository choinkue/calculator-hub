import { jeonseLoan, validateJeonse, manwon } from '../lib/jeonse.js';
import { reportHeight } from '../lib/frame-height.js';

const $ = (s) => document.querySelector(s);
const radio = (n) => document.querySelector(`input[name=${n}]:checked`).value;
const pct = (x) => `${Math.round(x * 100)}%`;

function render() {
  const raw = $('#deposit').value.trim();
  const p = { deposit: Math.round(Number(raw) * 10000), region: radio('region') };
  document.querySelectorAll('.presets button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === raw)));
  const err = validateJeonse(p);
  $('#err').textContent = err;
  $('#res').hidden = !!err;
  $('#deposit-hint').textContent = err ? '' : `= ${manwon(p.deposit)}`;
  if (err) return;
  const r = jeonseLoan(p);
  $('#line').textContent = `약 ${manwon(r.loan)}까지 빌리고, 내 돈 ${manwon(r.ownMoney)}이 필요해요.`;
  $('#o-loan').textContent = manwon(r.loan);
  $('#o-own').textContent = manwon(r.ownMoney);
  $('#o-g-label').textContent = `보증기관이 책임지는 금액 (${pct(r.ratio)})`;
  $('#o-g').textContent = manwon(r.guaranteed);
  $('#detail').textContent = `보증비율이 ${pct(r.prevRatio)}에서 ${pct(r.ratio)}로 낮아져, 보증 금액이 ${manwon(r.prevGuaranteed)}에서 ${manwon(r.guaranteed)}으로 줄어요. 보증이 안 되는 ${manwon(r.unguaranteed)}은 은행이 위험을 져서 금리나 심사가 더 까다로워질 수 있어요.${r.capped ? ' 1주택자 최대 2억원 가정이 적용됐어요.' : ''}`;
}

$('#form').addEventListener('input', render);
$('#form').addEventListener('submit', (e) => e.preventDefault());
document.querySelectorAll('.presets button').forEach((b) => b.addEventListener('click', () => { $('#deposit').value = b.dataset.v; render(); }));
render();
reportHeight('jeonse-loan-widget:height', $('#app'));
