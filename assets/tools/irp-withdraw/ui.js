import { irpWithdraw, validate, REASONS } from '../lib/irp-withdraw.js';
import { mountWidget, setRows, setText, won } from '../lib/form-widget.js';

const man = (v) => Math.round(Number(v) * 10000);

mountWidget({
  id: 'irp-withdraw',
  examples: {
    house: { amount: 3000, reason: 'house', age: 40, untaxed: 0, retire: 0, retireTax: 0 },
    medical: { amount: 1000, reason: 'medical', age: 52, untaxed: 0, retire: 0, retireTax: 0 },
    retire: { amount: 5000, reason: 'house', age: 45, untaxed: 0, retire: 10000, retireTax: 500 }
  },
  params: (s) => ({ amount: man(s.amount), reason: s.reason, age: Number(s.age), untaxed: man(s.untaxed), retire: man(s.retire), retireTax: man(s.retireTax) }),
  validate,
  compute: irpWithdraw,
  render(r, p) {
    setText({
      'o-main': won(r.net),
      'o-line': `${won(p.amount)}을 빼면 세금 약 ${won(r.tax)}을 떼고 ${won(r.net)}을 받아요.`,
      'o-tax': won(r.tax),
      'o-rate': ((r.tax / p.amount) * 100).toFixed(1) + '%',
      'o-kind': r.low ? '저율(부득이한 사유)' : '일반'
    });
    setRows([
      ['세액공제 안 받은 돈(비과세)', won(r.fromUntaxed)],
      ['퇴직금에서 인출', won(r.fromRetire)],
      [r.low ? '└ 이연퇴직소득세의 70%' : '└ 이연퇴직소득세 100%', won(r.retireTax)],
      ['세액공제 받은 돈·운용수익', won(r.fromOther)],
      [r.low ? `└ 연금소득세 ${(r.rate * 100).toFixed(1)}%` : '└ 기타소득세 16.5%', won(r.otherTax)],
      ['세금 합계', won(r.tax), true],
      ['실수령액', won(r.net), true]
    ]);
    return { value: r.net, text: won(r.net), input: `${won(p.amount)} · ${REASONS[p.reason].label}` };
  },
  summary: (r, p) => `IRP ${won(p.amount)} 인출(${REASONS[p.reason].label}) → 세금 ${won(r.tax)}, 실수령 ${won(r.net)}\n2026년 기준 참고용 · 계산기 허브`
});
