import { compareAll, validate, won } from '../lib/loan.js';

const $ = (s) => document.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const radio = (name) => document.querySelector(`input[name=${name}]:checked`).value;

function read() {
  const unit = radio('unit');
  const t = Number($('#term').value);
  return {
    principal: Math.round(Number($('#principal').value) * 10000),
    annualRate: Number($('#rate').value),
    months: unit === 'years' ? Math.round(t * 12) : t,
    method: radio('method')
  };
}

function hint(principal) {
  const eok = Math.floor(principal / 1e8);
  const man = Math.round((principal % 1e8) / 1e4);
  $('#principal-hint').textContent = '= ' + (eok ? `${eok}억` : '') + (man ? `${man.toLocaleString('ko-KR')}만` : '') + '원';
}

function el(name, attrs, parent) {
  const n = document.createElementNS(NS, name);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}

function compareChart(list) {
  const W = 320, rowH = 48, H = rowH * list.length + 8;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': '상환 방식별 총 이자 비교 막대 그래프' });
  const max = Math.max(...list.map((s) => s.totalInterest), 1);
  list.forEach((s, i) => {
    const y = 4 + i * rowH;
    el('text', { x: 0, y: y + 15, 'font-size': 17, fill: '#0f2942', 'font-weight': 800 }, svg).textContent = s.label;
    const w = Math.max(4, ((W - 4) * s.totalInterest) / max);
    el('rect', { x: 0, y: y + 21, width: w, height: 16, rx: 4, fill: i === 0 ? '#163a5f' : i === 1 ? '#0d6b54' : '#b45309' }, svg);
    const t = el('text', { x: Math.min(w + 6, W - 100), y: y + 36, 'font-size': 15, 'font-weight': 700, fill: w > W - 110 ? '#fff' : '#16233a' }, svg);
    t.textContent = won(s.totalInterest);
    if (w > W - 110) t.setAttribute('x', Math.max(4, w - 100));
  });
  return svg;
}

function monthChart(s) {
  const W = 300, H = 140, pad = 4;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `${s.label} 월별 원금·이자 구성 그래프` });
  const n = s.rows.length;
  const max = Math.max(...s.rows.map((r) => r.payment), 1);
  const bw = (W - pad * 2) / n;
  s.rows.forEach((r, i) => {
    const x = pad + i * bw;
    const hp = ((H - 12) * r.principal) / max;
    const hi = ((H - 12) * r.interest) / max;
    el('rect', { x: x.toFixed(2), y: (H - 6 - hp).toFixed(2), width: Math.max(bw - (bw > 3 ? 1 : 0), 0.6).toFixed(2), height: hp.toFixed(2), fill: '#163a5f' }, svg);
    el('rect', { x: x.toFixed(2), y: (H - 6 - hp - hi).toFixed(2), width: Math.max(bw - (bw > 3 ? 1 : 0), 0.6).toFixed(2), height: hi.toFixed(2), fill: '#c9971c' }, svg);
  });
  el('line', { x1: pad, x2: W - pad, y1: H - 6, y2: H - 6, stroke: '#9fb0c6', 'stroke-width': 1 }, svg);
  return svg;
}

function render() {
  const input = read();
  hint(input.principal);
  const err = validate(input);
  $('#err').textContent = err;
  $('#result').hidden = !!err;
  if (err) return;

  const list = compareAll(input);
  const minInt = Math.min(...list.map((s) => s.totalInterest));
  const tb = $('#cmp tbody');
  tb.innerHTML = '';
  for (const s of list) {
    const tr = document.createElement('tr');
    tr.dataset.method = s.method;
    if (s.totalInterest === minInt) tr.className = 'best';
    tr.innerHTML = `<th scope="row" style="text-align:left;font-weight:700">${s.label}</th><td data-k="first">${won(s.first)}</td><td data-k="last">${won(s.last)}</td><td data-k="interest">${won(s.totalInterest)}</td><td data-k="total">${won(s.totalPayment)}</td>`;
    tb.appendChild(tr);
  }
  const best = list.find((s) => s.totalInterest === minInt);
  const eq = list[0];
  $('#cmp-note').textContent = `총 이자가 가장 적은 방식은 ${best.label}(${won(best.totalInterest)})이고, 원리금균등과 비교해 ${won(eq.totalInterest - best.totalInterest)} 차이입니다. 초록 배경이 총 이자 최소 방식입니다.`;
  const sel = list.find((s) => s.method === input.method);
  $('#loan-line').textContent = `원금 ${won(input.principal)}을(를) 연 ${input.annualRate}%로 ${input.months}개월 갚으면, ${sel.label}은 첫 달 ${won(sel.first)}, 총 이자는 ${won(sel.totalInterest)}이에요.`;

  const cc = $('#chart-cmp');
  cc.innerHTML = '';
  cc.appendChild(compareChart(list));

  $('#sel-title').textContent = `${sel.label} 월별 원금·이자 (총 ${sel.rows.length}회)`;
  const cm = $('#chart-month');
  cm.innerHTML = '';
  cm.appendChild(monthChart(sel));

  const sb = $('#schedule tbody');
  const frag = document.createDocumentFragment();
  for (const r of sel.rows) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${r.n}회</td><td>${r.payment.toLocaleString('ko-KR')}</td><td>${r.principal.toLocaleString('ko-KR')}</td><td>${r.interest.toLocaleString('ko-KR')}</td><td>${r.balance.toLocaleString('ko-KR')}</td>`;
    frag.appendChild(tr);
  }
  const sum = document.createElement('tr');
  sum.className = 'sum';
  sum.innerHTML = `<td>합계</td><td>${sel.totalPayment.toLocaleString('ko-KR')}</td><td>${input.principal.toLocaleString('ko-KR')}</td><td>${sel.totalInterest.toLocaleString('ko-KR')}</td><td>-</td>`;
  frag.appendChild(sum);
  sb.innerHTML = '';
  sb.appendChild(frag);
}

$('#form').addEventListener('input', render);
$('#form').addEventListener('submit', (e) => e.preventDefault());
render();
