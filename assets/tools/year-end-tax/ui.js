import { yearEndTax, validate } from '../lib/year-end-tax.js';
import { mountWidget, setRows, setText, won } from '../lib/form-widget.js';

const man = (v) => Math.round(Number(v) * 10000);
const title = (r) => (r.refund >= 0 ? '환급' : '추가 납부');
const salaryText = (p) => `총급여 ${(p.salary / 10000).toLocaleString('ko-KR')}만원`;

mountWidget({
  id: 'year-end-tax',
  examples: {
    single: { salary: 4000, family: 1, kids: 0, kids9: 0, credit: 1500, rent: 0 },
    family: { salary: 6000, family: 3, kids: 1, kids9: 1, credit: 2000, debit: 500, saving: 400, rent: 0 },
    rent: { salary: 4000, family: 1, kids: 0, kids9: 0, credit: 1200, rent: 600 }
  },
  params: (s) => ({
    salary: man(s.salary), family: Number(s.family), kids: Number(s.kids), kids9: Number(s.kids9),
    credit: man(s.credit), debit: man(s.debit), saving: man(s.saving), irp: man(s.irp), rent: man(s.rent), rentOk: s.rentOk,
    prepaid: s.prepaid === '' ? null : man(s.prepaid)
  }),
  validate,
  compute: yearEndTax,
  render(r, p) {
    const abs = won(Math.abs(r.refund));
    setText({
      'o-label': `예상 ${title(r)}액 (지방소득세 포함)`,
      'o-main': abs,
      'o-line': `2026년 귀속 기준으로 약 ${abs}을 ${r.refund >= 0 ? '돌려받을' : '더 낼'} 것으로 보여요.${r.prepaidEstimated ? ' 이미 낸 소득세를 넣으면 더 정확해요.' : ''}`,
      'o-tax': won(r.tax + r.localTax),
      'o-prepaid': won(r.prepaid * 1.1),
      'o-card': won(r.card.amount)
    });
    setRows([
      ['근로소득공제', won(r.earnedDeduction)],
      ['인적공제(기본)', won(r.personal)],
      ['국민연금 보험료 공제', won(r.insurance.nps)],
      ['건강·장기요양·고용보험료 공제', r.standard ? '표준세액공제 선택' : won(r.insurance.other)],
      [`신용카드 등 공제 (한도 ${won(r.card.limit)})`, won(r.card.amount)],
      ['과세표준', won(r.taxBase)],
      ['산출세액', won(r.calc)],
      ['근로소득세액공제', won(r.credits.earned)],
      ['자녀세액공제', won(r.credits.child)],
      ['연금계좌 세액공제', won(r.credits.pension)],
      ['월세 세액공제', won(r.credits.rent)],
      ['표준세액공제', won(r.credits.standard)],
      ['결정세액(소득세)', won(r.tax), true],
      [r.prepaidEstimated ? '이미 낸 소득세(추정)' : '이미 낸 소득세', won(r.prepaid)],
      [`${title(r)} (지방소득세 포함)`, abs, true]
    ]);
    return { value: r.refund, text: `${title(r)} ${abs}`, input: salaryText(p) };
  },
  summary: (r, p) => `${salaryText(p)} → 예상 ${title(r)} ${won(Math.abs(r.refund))}\n2026년 귀속 기준 참고용 · 계산기 허브`
});
