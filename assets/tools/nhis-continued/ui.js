import { continuedPremium, validate } from '../lib/nhis-continued.js';
import { mountWidget, setRows, setText, won } from '../lib/form-widget.js';

mountWidget({
  id: 'nhis-continued',
  examples: {
    p15: { premium: 150000, wage: 0, months: 36 },
    wage400: { premium: 0, wage: 400, months: 36 }
  },
  params: (s) => ({ premium: Number(s.premium), wage: Math.round(Number(s.wage) * 10000), months: Number(s.months), regional: Number(s.regional) }),
  validate,
  compute: continuedPremium,
  render(r) {
    const compare = r.saving === null ? ''
      : r.saving > 0 ? ` 지역가입보다 매달 ${won(r.saving)} 적어요.`
        : r.saving < 0 ? ` 지역가입이 매달 ${won(-r.saving)} 더 싸요.` : ' 지역가입과 같은 금액이에요.';
    setText({
      'o-main': won(r.monthly),
      'o-line': `${r.months}개월 동안 모두 ${won(r.total)}이에요.${compare}`,
      'o-total': won(r.total),
      'o-health': won(r.health),
      'o-ltc': won(r.ltc)
    });
    setRows([
      [r.estimated ? '건강보험료(월 보수 × 3.595% 추정)' : '건강보험료(퇴직 전 본인부담)', won(r.health)],
      ['장기요양보험료(건강보험료 × 13.14%)', won(r.ltc)],
      ['월 보험료', won(r.monthly), true],
      [`${r.months}개월 합계`, won(r.total), true],
      ...(r.saving === null ? [] : [['지역보험료와의 차이(기간 합계)', won(r.savingTotal)]])
    ]);
    return { value: r.monthly, text: `월 ${won(r.monthly)}`, input: `${r.months}개월` };
  },
  summary: (r) => `임의계속가입 월 ${won(r.monthly)} × ${r.months}개월 = ${won(r.total)}\n2026년 기준 참고용 · 계산기 허브`
});
