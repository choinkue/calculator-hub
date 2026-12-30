import { prepayFee, validatePrepay } from '../lib/prepay-fee.js';
import { won } from '../lib/salary.js';
import { simpleWidget, manwonOf, numberOf } from '../lib/simple-widget.js';

const $ = (s) => document.querySelector(s);

simpleWidget({
  id: 'prepay-fee',
  examples: {
    'prepay-1y': { balance: 20000, amount: 5000, elapsed: 12, years: '3', rate: 0.65 },
    'prepay-3y': { balance: 20000, amount: 5000, elapsed: 36, years: '3', rate: 0.65 }
  },
  compute(v) {
    const p = { balance: manwonOf(v.balance), amount: manwonOf(v.amount), elapsed: numberOf(v.elapsed), years: Number(v.years), rate: numberOf(v.rate) };
    const error = validatePrepay(p);
    if (error) return { error };
    const r = prepayFee(p);
    const line = r.exempt ? '적용기간이 지나 중도상환수수료가 면제돼요.' : `면제까지 ${r.remaining}개월 남았어요. 지금 갚으면 약 ${won(r.fee)}이에요.`;
    $('#o-main').textContent = won(r.fee);
    $('#line').textContent = line;
    $('#o-remaining').textContent = r.exempt ? '없음 (면제)' : `${r.remaining}개월`;
    $('#o-after6').textContent = won(r.after6);
    $('#o-after12').textContent = won(r.after12);
    $('#o-left').textContent = won(p.balance - p.amount);
    return { input: p, value: r.fee, text: `수수료 ${won(r.fee)}`, label: `상환 ${won(p.amount)} · ${p.elapsed}개월 경과`, summary: [`중도상환 ${won(p.amount)} · 수수료율 ${p.rate}% · ${p.elapsed}개월 경과`, line] };
  }
});
