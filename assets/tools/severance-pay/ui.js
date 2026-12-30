import { severancePay, validate } from '../lib/severance-pay.js';
import { mountWidget, setRows, setText, won } from '../lib/form-widget.js';

const man = (v) => Math.round(Number(v) * 10000);
const n = (v) => v.toLocaleString('ko-KR');

mountWidget({
  id: 'severance-pay',
  examples: {
    y5: { start: '2021-01-01', end: '2025-12-31', m1: 300, m2: 300, m3: 300, bonus: 0 },
    y10: { start: '2016-01-01', end: '2025-12-31', m1: 400, m2: 400, m3: 400, bonus: 800 }
  },
  params: (s) => ({
    start: s.start, end: s.end, m1: man(s.m1), m2: man(s.m2), m3: man(s.m3), bonus: man(s.bonus), leave: man(s.leave),
    ordinary: Number(s.ordinary), weekly15: s.weekly15
  }),
  validate,
  compute: severancePay,
  render(r) {
    setText({
      'o-main': won(r.pay),
      'o-line': r.eligible
        ? `재직 ${n(r.days)}일 기준 예상 퇴직금이에요.`
        : `법정 퇴직금 대상이 아니에요(1년 이상·주 15시간 이상 필요). 참고 환산값은 ${won(r.reference)}이에요.`,
      'o-days': `${n(r.days)}일`,
      'o-daily': won(r.daily),
      'o-net': won(r.tax.net)
    });
    setRows([
      [`3개월 임금 총액(상여·연차 3/12 포함, ${r.periodDays}일)`, won(r.wage3)],
      ['1일 평균임금', won(r.dailyAvg)],
      ['적용 임금', r.usedOrdinary ? '통상임금' : '평균임금'],
      ['퇴직금', won(r.pay), true],
      ['퇴직소득세(추정, 지방세 포함)', won(r.tax.tax + r.tax.localTax)],
      ['세후 수령(추정)', won(r.tax.net), true]
    ]);
    return { value: r.pay, text: won(r.pay), input: `재직 ${n(r.days)}일` };
  },
  summary: (r) => `재직 ${n(r.days)}일 → 예상 퇴직금 ${won(r.pay)} (세후 ${won(r.tax.net)})\n2026년 기준 참고용 · 계산기 허브`
});
