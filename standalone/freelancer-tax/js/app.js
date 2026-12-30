(function () {
  'use strict';
  var T = globalThis.FreelancerTax;
  var form = document.getElementById('calc');
  var $ = function (id) { return document.getElementById(id); };
  var won = function (n) { return Math.round(n).toLocaleString('ko-KR') + '원'; };
  var num = function (id) { return Number($(id).value.replace(/[^\d]/g, '')) || 0; };

  var industry = $('industry');
  Object.keys(T.RATES.industries).forEach(function (k) {
    var i = T.RATES.industries[k];
    industry.add(new Option(i.label + ' (' + Math.round(i.rate * 100) + '%)', k));
  });
  industry.value = 'other';

  function rows(id, list) {
    var dl = $(id);
    dl.textContent = '';
    list.forEach(function (r) {
      var row = document.createElement('div');
      var dt = document.createElement('dt');
      var dd = document.createElement('dd');
      dt.textContent = r[0];
      dd.textContent = r[1];
      row.append(dt, dd);
      dl.append(row);
    });
  }

  var LABEL = {
    freelancer: ['연 지급받은 금액(세금 떼기 전)', '', ''],
    simple: ['연 매출(부가세 포함)', '세금계산서 등 매입액(부가세 포함)', '간이과세'],
    general: ['연 매출(공급가액, 부가세 제외)', '세금계산서 등 매입액(부가세 제외)', '일반과세']
  };

  function render() {
    var type = form.elements.type.value;
    $('revenue-label').textContent = LABEL[type][0];
    $('purchases-label').textContent = LABEL[type][1];
    $('f-purchases').hidden = type === 'freelancer';
    $('f-industry').hidden = type !== 'simple';
    $('f-payment').hidden = type !== 'freelancer';
    $('card-withholding').hidden = type !== 'freelancer';
    $('f-property').hidden = num('wage') > 0;

    var r = T.calculate({
      type: type, revenue: num('revenue'), expenses: num('expenses'), purchases: num('purchases'),
      industry: industry.value, wage: num('wage'), persons: num('persons'), deductions: num('deductions'),
      propertyPoints: num('property')
    });

    $('take-home').textContent = won(r.takeHome);
    $('take-home-note').textContent = '연 매출에서 경비·세금·' + (r.hasJob ? '추가 ' : '') + '보험료를 뺀 금액(월 ' + won(r.takeHome / 12) + ')' + (r.hasJob ? ' · 월급은 제외' : '');

    var w = T.withholding(num('payment'));
    $('net-payment').textContent = won(w.net);
    rows('r-withholding', [
      ['지급액', won(w.gross)], ['소득세 3%', won(w.income)], ['지방소득세 0.3%', won(w.local)], ['원천징수 합계', won(w.total)]
    ]);

    var income = [
      ['사업소득금액', won(r.bizIncome)], ['과세표준', won(r.taxBase)], ['적용 최고 세율 구간', Math.round(r.marginalRate * 100) + '%'],
      [r.hasJob ? '부업으로 늘어나는 소득세' : '종합소득세', won(r.incomeTax)], ['지방소득세', won(r.localTax)]
    ];
    if (r.withheld) {
      income.push(['이미 원천징수된 세금(연 합계)', won(r.withheld.total)]);
      income.push([r.settlement >= 0 ? '5월에 더 낼 예상액' : '5월에 돌려받을 예상액', won(Math.abs(r.settlement))]);
    }
    rows('r-income', income);

    var v = r.vat;
    var vatRows;
    if (!v.applies) vatRows = [['부가가치세', '해당 없음(면세 인적용역 가정)']];
    else {
      vatRows = [
        [type === 'simple' ? '매출 × 부가가치율 × 10%' : '매출세액', won(v.output)],
        [type === 'simple' ? '매입액 0.5% 공제' : '매입세액', won(v.credit)],
        [v.payable < 0 ? '환급 예상액' : '납부 예상액', won(Math.abs(v.payable))]
      ];
      if (v.exempt) vatRows.push(['안내', '연 4,800만원 미만 — 납부 면제(신고는 필요)']);
      if (v.overLimit) vatRows.push(['주의', '1억 400만원 이상 — 다음 해 7월부터 일반과세 전환 대상']);
    }
    rows('r-vat', vatRows);

    var i = r.insurance;
    rows('r-insurance', i.mode === 'regional'
      ? [['건강보험료(월)', won(i.health)], ['장기요양보험료(월)', won(i.ltc)], ['국민연금(월)', won(i.pension)], ['월 합계', won(i.monthly)], ['연 합계', won(r.insuranceAnnual)]]
      : [['추가 건강보험료(월)', won(i.health)], ['추가 장기요양(월)', won(i.ltc)], ['국민연금', '직장에서 납부(추가 없음)'], ['연 합계', won(r.insuranceAnnual)]]);
  }

  form.addEventListener('input', function (e) {
    var el = e.target;
    if (el.dataset.money !== undefined) {
      var digits = el.value.replace(/[^\d]/g, '').slice(0, 12);
      el.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
    }
    render();
  });
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  form.addEventListener('reset', function () { setTimeout(function () { industry.value = 'other'; render(); }, 0); });

  var aff = globalThis.FREELANCER_TAX_AFFILIATE || {};
  var links = (aff.links || []).filter(function (l) { return l.label && /^https:\/\//.test(l.url); });
  if (links.length && (aff.disclosure || '').trim().length >= 10) {
    $('affiliate-disclosure').textContent = aff.disclosure;
    links.forEach(function (l) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = l.url;
      a.target = '_blank';
      a.rel = 'sponsored nofollow noopener';
      a.textContent = l.desc ? l.label + ' — ' + l.desc : l.label;
      li.append(a);
      $('affiliate-links').append(li);
    });
    $('affiliate').hidden = false;
  }

  render();
})();
