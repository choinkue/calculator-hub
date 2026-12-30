/* 입력 폼 1개 + 결과 1개짜리 위젯의 공통 연결 — 즉시 계산·이 브라우저 저장·예시·복사·이전값 비교·완료 알림·높이 보고.
 * 입력 요소의 id 가 곧 상태 키입니다. */
import { loadSaved, saveState, clearSaved, showRestored, bindCopy, onExample, createCompare } from './friendly.js';
import { reportHeight } from './frame-height.js';
import { completeReporter } from './complete.js';

const $ = (s) => document.querySelector(s);
export const won = (n) => Math.round(n).toLocaleString('ko-KR') + '원';

export function setRows(rows) {
  const tb = $('#t-rows tbody');
  tb.textContent = '';
  for (const [a, b, sum] of rows) {
    const tr = document.createElement('tr');
    if (sum) tr.className = 'sum';
    for (const text of [a, b]) {
      const td = document.createElement('td');
      td.textContent = text;
      tr.appendChild(td);
    }
    tb.appendChild(tr);
  }
}
export function setText(values) {
  for (const [id, v] of Object.entries(values)) $('#' + id).textContent = v;
}

export function mountWidget({ id, examples = {}, params, validate, compute, render, summary }) {
  const form = $('#form');
  const fields = [...form.querySelectorAll('input[id], select[id]')];
  const read = () => Object.fromEntries(fields.map((e) => [e.id, e.type === 'checkbox' ? e.checked : e.value]));
  const apply = (state) => {
    for (const e of fields) {
      if (!Object.hasOwn(state, e.id)) continue;
      if (e.type === 'checkbox') e.checked = !!state[e.id];
      else e.value = String(state[e.id]);
    }
  };
  const defaults = read();
  const compare = createCompare(id, $('#cmp'), won);
  const complete = completeReporter(id);
  let last = null;

  const run = () => {
    const current = read();
    for (const b of document.querySelectorAll('.example-chip')) {
      const ex = examples[b.dataset.example] || {};
      const on = Object.keys(ex).every((k) => String(ex[k]) === String(current[k]));
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    const p = params(current);
    const err = validate(p);
    $('#err').textContent = err;
    $('#res').hidden = !!err;
    if (err) { last = null; complete(null); return; }
    complete(p);
    const r = compute(p);
    last = { p, r };
    compare.update(render(r, p));
  };
  const example = (name) => {
    if (!Object.hasOwn(examples, name)) return;
    apply({ ...defaults, ...examples[name] });
    compare.touch();
    run();
    saveState(id, read());
  };

  form.addEventListener('input', () => { compare.touch(); run(); saveState(id, read()); });
  form.addEventListener('change', () => { run(); saveState(id, read()); });
  form.addEventListener('submit', (e) => e.preventDefault());
  for (const b of document.querySelectorAll('.example-chip')) b.addEventListener('click', () => example(b.dataset.example));
  $('#reset').addEventListener('click', () => {
    complete.rebase();
    apply(defaults);
    clearSaved(id);
    compare.clear();
    $('#restored').hidden = true;
    run();
  });
  bindCopy('copy', 'copy-msg', () => (last ? summary(last.r, last.p) : ''));
  onExample(id, example);

  const saved = loadSaved(id);
  if (saved) apply(saved);
  run();
  if (saved) showRestored($('#restored'));
  reportHeight(`${id}-widget:height`, $('#app'));
}
