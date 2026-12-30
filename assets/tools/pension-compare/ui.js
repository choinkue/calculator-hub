import { pensionCompare, validatePensionCompare, ageText, payRate } from '../lib/pension-compare.js';
import { won } from '../lib/salary.js';
import { simpleWidget, manwonOf, numberOf } from '../lib/simple-widget.js';

const $ = (s) => document.querySelector(s);

simpleWidget({
  id: 'pension-compare',
  examples: {
    'np-20': { startAge: '65', years: 20, income: 300, known: '' },
    'np-30': { startAge: '65', years: 30, income: 450, known: '' }
  },
  compute(v) {
    const p = {
      startAge: Number(v.startAge), years: numberOf(v.years), income: manwonOf(v.income),
      known: String(v.known).trim() === '' ? null : manwonOf(v.known), early: Number(v.early), defer: Number(v.defer)
    };
    const error = validatePensionCompare(p);
    if (error) return { error };
    const r = pensionCompare(p);
    const line = `${p.early}년 당기면 월 ${won(r.early.monthly)}, ${p.defer}년 미루면 월 ${won(r.defer.monthly)}이에요.`;
    $('#o-main').textContent = won(r.normal.monthly);
    $('#line').textContent = line;
    for (const k of ['early', 'normal', 'defer']) $(`#o-${k}`).textContent = won(r[k].monthly);
    $('#o-be-early').textContent = ageText(r.early.breakEven);
    $('#o-be-defer').textContent = ageText(r.defer.breakEven);
    $('#rows').replaceChildren(...r.all.map((x) => {
      const tr = document.createElement('tr');
      if (x.offset === 0) tr.className = 'sum';
      for (const text of [`${x.startAge}세`, `${(payRate(x.offset) * 100).toFixed(1)}%`, won(x.monthly)]) tr.appendChild(document.createElement('td')).textContent = text;
      return tr;
    }));
    return { input: p, value: r.normal.monthly, text: `월 ${won(r.normal.monthly)}`, label: p.known ? '조회값 기준' : `${p.years}년 · 평균 ${won(p.income)}`, summary: [`국민연금 정상(${p.startAge}세) 월 ${won(r.normal.monthly)}`, line, `손익분기: 조기 ${ageText(r.early.breakEven)}, 연기 ${ageText(r.defer.breakEven)}`] };
  }
});
