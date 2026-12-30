import { jeonseGuarantee, validateGuarantee } from '../lib/jeonse-guarantee.js';
import { won } from '../lib/salary.js';
import { manwon } from '../lib/jeonse.js';
import { simpleWidget, manwonOf, numberOf } from '../lib/simple-widget.js';

const $ = (s) => document.querySelector(s);

simpleWidget({
  id: 'jeonse-guarantee',
  examples: {
    'jg-hug': { provider: 'hug', region: 'capital', housing: 'apt', deposit: 30000, price: 40000, senior: 0, months: 24, rate: '' },
    'jg-sgi': { provider: 'sgi', region: 'capital', housing: 'apt', deposit: 80000, price: 110000, senior: 0, months: 24, rate: '' }
  },
  compute(v) {
    const p = {
      provider: v.provider, region: v.region, housing: v.housing, deposit: manwonOf(v.deposit), price: manwonOf(v.price),
      senior: manwonOf(v.senior), months: numberOf(v.months), rate: String(v.rate).trim() === '' ? null : numberOf(v.rate)
    };
    const error = validateGuarantee(p);
    if (error) return { error };
    const r = jeonseGuarantee(p);
    const fee = !r.eligible ? '가입 어려움' : r.feeMin === r.feeMax ? won(r.feeMin) : `${won(r.feeMin)} ~ ${won(r.feeMax)}`;
    const rate = r.rates[0] === r.rates[1] ? `연 ${r.rates[0]}%` : `연 ${r.rates[0]}~${r.rates[1]}%`;
    const big = p.provider === 'sgi' && p.housing !== 'apt' && p.deposit > 1e9 ? ' 아파트가 아닌 주택은 보증금 10억원 초과 시 가입이 제한될 수 있어요.' : '';
    const line = (r.eligible ? '입력한 조건은 기본 기준 안이에요. 최종 가입 여부는 심사로 정해져요.' : r.reasons.join(' ')) + big;
    $('#o-main').textContent = fee;
    $('#line').textContent = line;
    $('#o-limit').textContent = manwon(r.limit);
    $('#o-covered').textContent = manwon(r.covered);
    $('#o-ratio').textContent = `${(r.debtRatio * 100).toFixed(1)}%`;
    $('#o-rate').textContent = rate;
    return { input: p, value: r.feeMax, text: r.eligible ? `보증료 ${fee}` : '가입 어려움', label: `${p.provider.toUpperCase()} · 보증금 ${won(p.deposit)}`, summary: [`${p.provider.toUpperCase()} 전세보증 · 보증금 ${won(p.deposit)} · 주택가격 ${won(p.price)}`, `예상 보증료 ${fee} (${rate})`, line] };
  }
});
