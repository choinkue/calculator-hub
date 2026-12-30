import { childCredit, validateChild } from '../lib/child-tax-credit.js';
import { won } from '../lib/salary.js';
import { simpleWidget, numberOf } from '../lib/simple-widget.js';

const $ = (s) => document.querySelector(s);

simpleWidget({
  id: 'child-tax-credit',
  examples: {
    'child-2': { count: 2, first: '0', second: '0', third: 0 },
    'child-birth': { count: 1, first: '0', second: '1', third: 0 }
  },
  compute(v) {
    const p = { count: numberOf(v.count), first: Number(v.first), second: Number(v.second), third: numberOf(v.third) };
    const error = validateChild(p);
    if (error) return { error };
    const r = childCredit(p);
    const line = `2026년 귀속 연말정산에서 세금이 최대 ${won(r.total)} 줄어요.`;
    $('#o-main').textContent = won(r.total);
    $('#line').textContent = line;
    $('#o-base').textContent = won(r.base);
    $('#o-birth').textContent = won(r.birth);
    return { input: p, value: r.total, text: `공제 ${won(r.total)}`, label: `자녀 ${p.count}명 · 출산·입양 ${p.first + p.second + p.third}명`, summary: [`자녀 세액공제 ${won(r.base)} + 출산·입양 ${won(r.birth)}`, line] };
  }
});
