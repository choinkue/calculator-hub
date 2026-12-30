/* 2026 간편 계산기 5종 공통 배선 — 저장·복원, 생활 예시, 복사, 이전 값 비교, 완료·높이 알림 */
import { loadSaved, saveState, clearSaved, showRestored, bindCopy, onExample, createCompare } from './friendly.js';
import { reportHeight } from './frame-height.js';
import { completeReporter } from './complete.js';
import { won } from './salary.js';

const $ = (s) => document.querySelector(s);

/** 만원 입력칸 → 원. 빈 칸은 NaN */
export const manwonOf = (v) => (String(v).trim() === '' ? NaN : Math.round(Number(v) * 10000));
export const numberOf = (v) => (String(v).trim() === '' ? NaN : Number(v));

/** compute(values) → { error } 또는 { input, value, text, label, summary[] } (화면 표시는 compute 안에서) */
export function simpleWidget({ id, examples = {}, compute }) {
  const form = $('#form');
  const fields = [...form.querySelectorAll('input, select')];
  const collect = () => {
    const v = {};
    for (const f of fields) {
      if (f.type === 'radio') { if (f.checked) v[f.name] = f.value; }
      else v[f.id] = f.type === 'checkbox' ? f.checked : f.value;
    }
    return v;
  };
  const apply = (st) => {
    for (const f of fields) {
      const k = f.type === 'radio' ? f.name : f.id;
      if (!st || st[k] === undefined) continue;
      if (f.type === 'radio') f.checked = f.value === String(st[k]);
      else if (f.type === 'checkbox') f.checked = !!st[k];
      else f.value = st[k];
    }
  };
  const defaults = collect();
  const complete = completeReporter(id);
  const compare = createCompare(id, $('#cmp-prev'), won);
  let last = null;
  const render = () => {
    const values = collect();
    document.querySelectorAll('.example-chip').forEach((b) => {
      const ex = examples[b.dataset.example];
      const on = !!ex && Object.keys(ex).every((k) => String(ex[k]) === String(values[k]));
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const out = compute(values);
    $('#err').textContent = out.error || '';
    $('#result').hidden = !!out.error;
    if (out.error) { last = null; complete(null); return; }
    last = out;
    complete(out.input);
    compare.update({ value: out.value, text: out.text, input: out.label });
  };
  const save = () => saveState(id, collect());
  const example = (name) => {
    if (!Object.hasOwn(examples, name)) return;
    apply({ ...defaults, ...examples[name] });
    compare.touch();
    render();
    save();
  };
  form.addEventListener('input', () => { compare.touch(); render(); save(); });
  form.addEventListener('submit', (e) => e.preventDefault());
  document.querySelectorAll('.example-chip').forEach((b) => b.addEventListener('click', () => example(b.dataset.example)));
  $('#reset').addEventListener('click', () => {
    complete.rebase();
    apply(defaults);
    clearSaved(id);
    compare.clear();
    $('#restored').hidden = true;
    render();
    save();
  });
  bindCopy('copy-btn', 'copy-msg', () => (last ? [...last.summary, '2026년 기준(현행) 참고용 · 계산기 허브'].join('\n') : ''));
  onExample(id, example);
  const saved = loadSaved(id);
  if (saved) apply(saved);
  render();
  if (saved) showRestored($('#restored'));
  reportHeight(`${id}-widget:height`, $('#app'));
}
