/* 1인 사업자·프리랜서·N잡러 세금 계산 코어 — 브라우저·Node 공용, 의존성 없음.
 * 일반 <script> 로 불러도(file:// 포함) 동작하도록 globalThis.FreelancerTax 에 담습니다.
 * 요율·한도는 RATES 한 곳에만 둡니다. */
(function (root) {
  'use strict';

  var RATES = {
    asOf: '2026-12-30',
    taxYear: 2026, // 소득세·부가세: 2026년 귀속
    insuranceYear: 2027, // 건강보험·국민연금: 2027년 요율
    withholding: { income: 0.03, localOfIncome: 0.1 },
    // 소득세법 제55조 [과세표준 상한, 세율, 누진공제]
    brackets: [
      [14e6, 0.06, 0], [50e6, 0.15, 1.26e6], [88e6, 0.24, 5.76e6], [150e6, 0.35, 15.44e6],
      [300e6, 0.38, 19.94e6], [500e6, 0.4, 25.94e6], [1e9, 0.42, 35.94e6], [Infinity, 0.45, 65.94e6]
    ],
    personalDeduction: 1500000,
    standardCredit: 70000,
    vat: { rate: 0.1, exemptBelow: 48e6, simpleLimit: 104e6, simplePurchaseCredit: 0.005 },
    // 부가가치세법 시행령 제111조 제2항 업종별 부가가치율
    industries: {
      retail: { label: '소매업·재생용 재료 수집판매업·음식점업', rate: 0.15 },
      manufacture: { label: '제조업·농림어업·소화물 전문 운송업', rate: 0.2 },
      lodging: { label: '숙박업', rate: 0.25 },
      construction: { label: '건설업·운수창고업·정보통신업', rate: 0.3 },
      professional: { label: '전문·과학·기술, 금융보험 관련, 사업지원·임대, 부동산 관련', rate: 0.4 },
      other: { label: '그 밖의 서비스업(인물·행사 영상 촬영 포함)', rate: 0.3 }
    },
    health: {
      rate: 0.0719, pointValue: 211.5,
      min: 20160, // 2026년 고시값(2027년 확인 필요)
      max: 4591740, // 2026년 고시값(2027년 확인 필요)
      ltcOfHealth: 0.9994 / 7.19,
      wageOtherIncomeThreshold: 20e6
    },
    nps: { rate: 0.1, floor: 410000, cap: 6590000 }
  };

  var floor = function (n) { return Math.floor(n + 1e-6); };
  var floor10 = function (n) { return Math.floor(n / 10 + 1e-6) * 10; };
  var nonNeg = function (v) { var n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

  function withholding(gross) {
    var g = floor(nonNeg(gross));
    var income = floor10(g * RATES.withholding.income);
    var local = floor10(income * RATES.withholding.localOfIncome);
    return { gross: g, income: income, local: local, total: income + local, net: g - income - local };
  }

  function taxFromBase(base) {
    for (var i = 0; i < RATES.brackets.length; i++) {
      var b = RATES.brackets[i];
      if (base <= b[0]) return Math.max(0, floor(base * b[1] - b[2]));
    }
    return 0;
  }

  function marginalRate(base) {
    if (base <= 0) return 0;
    return RATES.brackets.filter(function (b) { return base <= b[0]; })[0][1];
  }

  function earnedIncomeDeduction(g) {
    var d;
    if (g <= 5e6) d = g * 0.7;
    else if (g <= 15e6) d = 3.5e6 + (g - 5e6) * 0.4;
    else if (g <= 45e6) d = 7.5e6 + (g - 15e6) * 0.15;
    else if (g <= 1e8) d = 12e6 + (g - 45e6) * 0.05;
    else d = 14.75e6 + (g - 1e8) * 0.02;
    return Math.min(d, 20e6);
  }

  /* type: 'freelancer' | 'simple' | 'general' */
  function vat(p) {
    var sales = floor(nonNeg(p.revenue));
    var purchases = floor(nonNeg(p.purchases));
    if (p.type === 'simple') {
      var ind = RATES.industries[p.industry] || RATES.industries.other;
      var output = floor(sales * ind.rate * RATES.vat.rate);
      var credit = Math.min(output, floor(purchases * RATES.vat.simplePurchaseCredit));
      var exempt = sales < RATES.vat.exemptBelow;
      return { applies: true, output: output, credit: credit, exempt: exempt, payable: exempt ? 0 : output - credit,
        addedRate: ind.rate, overLimit: sales >= RATES.vat.simpleLimit };
    }
    if (p.type === 'general') {
      var out = floor(sales * RATES.vat.rate);
      var inp = floor(purchases * RATES.vat.rate);
      return { applies: true, output: out, credit: inp, exempt: false, payable: out - inp };
    }
    return { applies: false, output: 0, credit: 0, exempt: false, payable: 0 };
  }

  /* 건강보험·국민연금(월). bizIncome: 연 사업소득금액, hasJob: 직장가입자 여부 */
  function insurance(p) {
    var biz = nonNeg(p.bizIncome);
    var h = RATES.health;
    var ltcOf = function (health) { return floor10(health * h.ltcOfHealth); };
    if (p.hasJob) {
      var extraBase = Math.max(0, biz - h.wageOtherIncomeThreshold) / 12;
      var extra = Math.min(h.max, floor10(extraBase * h.rate));
      var extraLtc = ltcOf(extra);
      return { mode: 'employee', health: extra, ltc: extraLtc, pension: 0, monthly: extra + extraLtc };
    }
    var monthly = biz / 12;
    var incomePart = Math.max(h.min, floor10(monthly * h.rate));
    var propertyPart = floor10(nonNeg(p.propertyPoints) * h.pointValue);
    var health = Math.min(h.max, incomePart + propertyPart);
    var ltc = ltcOf(health);
    var pension = 0;
    if (biz > 0) {
      var base = Math.min(RATES.nps.cap, Math.max(RATES.nps.floor, Math.floor(monthly / 1000) * 1000));
      pension = floor10(base * RATES.nps.rate);
    }
    return { mode: 'regional', health: health, ltc: ltc, pension: pension, monthly: health + ltc + pension };
  }

  /* 연간 종합 계산. revenue: freelancer=지급액 합계, simple=공급대가(부가세 포함), general=공급가액(부가세 제외) */
  function calculate(p) {
    var revenue = floor(nonNeg(p.revenue));
    var expenses = floor(nonNeg(p.expenses));
    var wage = floor(nonNeg(p.wage));
    var hasJob = wage > 0;
    var persons = Math.min(20, Math.max(1, Math.floor(nonNeg(p.persons)) || 1));
    var v = vat(p);
    // 간이과세자는 매출에 부가세가 포함되므로 납부세액을 필요경비로 뺍니다.
    var vatExpense = p.type === 'simple' ? v.payable : 0;
    var bizIncome = Math.max(0, revenue - expenses - vatExpense);
    var ins = insurance({ bizIncome: bizIncome, hasJob: hasJob, propertyPoints: p.propertyPoints });

    var pensionDeduction = ins.pension * 12;
    var other = floor(nonNeg(p.deductions));
    var wageAmount = hasJob ? wage - earnedIncomeDeduction(wage) : 0;
    var personal = persons * RATES.personalDeduction;
    var baseWithout = hasJob ? Math.max(0, floor(wageAmount - personal - other)) : 0;
    var taxBase = Math.max(0, floor(wageAmount + bizIncome - personal - other - pensionDeduction));
    var incomeTax = hasJob
      ? Math.max(0, taxFromBase(taxBase) - taxFromBase(baseWithout))
      : Math.max(0, taxFromBase(taxBase) - RATES.standardCredit);
    incomeTax = floor10(incomeTax);
    var localTax = floor10(incomeTax * 0.1);

    // 연 합계를 한 번에 원천징수한 것으로 근사합니다.
    var withheld = p.type === 'freelancer' ? withholding(revenue) : null;
    var settlement = incomeTax + localTax - (withheld ? withheld.total : 0);
    var insuranceAnnual = ins.monthly * 12;
    var takeHome = revenue - expenses - vatExpense - incomeTax - localTax - insuranceAnnual;

    return {
      type: p.type, revenue: revenue, expenses: expenses, hasJob: hasJob, bizIncome: bizIncome,
      taxBase: taxBase, marginalRate: marginalRate(taxBase), incomeTax: incomeTax, localTax: localTax,
      withheld: withheld, settlement: settlement, vat: v, insurance: ins,
      insuranceAnnual: insuranceAnnual, takeHome: takeHome
    };
  }

  root.FreelancerTax = { RATES: RATES, withholding: withholding, taxFromBase: taxFromBase, vat: vat, insurance: insurance, calculate: calculate };
})(globalThis);
