import { cutline, validateCutline } from '../lib/basic-pension-cut.js';
import { won } from '../lib/salary.js';
import { simpleWidget, manwonOf } from '../lib/simple-widget.js';

const $ = (s) => document.querySelector(s);

simpleWidget({
  id: 'basic-pension-cut',
  examples: {
    'cut-single': { household: 'single', income: 200, occupational: false },
    'cut-couple': { household: 'couple', income: 420, occupational: false }
  },
  compute(v) {
    const p = { household: v.household, income: manwonOf(v.income), occupational: v.occupational };
    const error = validateCutline(p);
    if (error) return { error };
    const r = cutline(p);
    const verdict = { pass: '수급 가능 범위', fail: '탈락 (기준 초과)', occupational: '원칙적 제외' }[r.status];
    const line = r.status === 'occupational' ? '직역연금 수급자와 배우자는 원칙적으로 기초연금 대상이 아니에요.'
      : r.status === 'pass' ? `선정기준액까지 ${won(r.margin)} 남아 있어요.` : `선정기준액보다 ${won(-r.margin)} 많아요. 그만큼 낮아져야 대상이 돼요.`;
    const who = p.household === 'single' ? '단독' : '부부';
    $('#o-main').textContent = verdict;
    $('#line').textContent = line;
    $('#o-threshold').textContent = won(r.threshold);
    $('#o-income').textContent = won(p.income);
    $('#o-margin').textContent = r.margin >= 0 ? `${won(r.margin)} 여유` : `${won(-r.margin)} 초과`;
    return { input: p, value: p.income, text: verdict, label: `${who} · ${won(p.income)}`, summary: [`기초연금 ${who}가구 · 소득인정액 ${won(p.income)} → ${verdict}`, line] };
  }
});
