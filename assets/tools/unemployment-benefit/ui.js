import { unemploymentBenefit, validate } from '../lib/unemployment-benefit.js';
import { mountWidget, setRows, setText, won } from '../lib/form-widget.js';

const APPLIED = { floor: '하한액 적용', cap: '상한액 적용', rate: '평균임금의 60%' };

mountWidget({
  id: 'unemployment-benefit',
  examples: {
    p45: { monthly: 300, hours: 8, age: 45, period: 'y5' },
    p55: { monthly: 400, hours: 8, age: 55, period: 'y10' },
    part: { monthly: 120, hours: 4, age: 35, period: 'y1' }
  },
  params: (s) => ({ monthly: Math.round(Number(s.monthly) * 10000), hours: Number(s.hours), age: Number(s.age), period: s.period, disabled: s.disabled }),
  validate,
  compute: unemploymentBenefit,
  render(r) {
    setText({
      'o-main': won(r.total),
      'o-line': r.eligible
        ? `하루 ${won(r.daily)}씩 ${r.days}일, 모두 ${won(r.total)}을 받을 수 있는 것으로 보여요.`
        : '피보험단위기간이 180일 미만이면 구직급여를 받을 수 없어요.',
      'o-daily': won(r.daily),
      'o-days': `${r.days}일`,
      'o-month': won(r.eligible ? r.monthly30 : 0)
    });
    setRows([
      ['1일 평균임금(월급×12÷365)', won(r.avgDaily)],
      ['평균임금의 60%', won(r.base)],
      ['하한액(2026년)', won(r.floor)],
      ['상한액(2026년)', won(r.cap)],
      ['1일 구직급여', `${won(r.daily)} (${APPLIED[r.applied]})`, true],
      ['소정급여일수', `${r.days}일`],
      ['총 수급액', won(r.total), true]
    ]);
    return { value: r.total, text: won(r.total), input: `1일 ${won(r.daily)} · ${r.days}일` };
  },
  summary: (r) => `실업급여 1일 ${won(r.daily)} × ${r.days}일 = ${won(r.total)}\n2026년 기준 참고용 · 계산기 허브`
});
