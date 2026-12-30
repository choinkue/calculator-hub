/* 판별·간이 계산 로직. 브라우저(전역 Benefit)와 verify.mjs 가 함께 씁니다. 금액 단위: 만원 */
(function (root) {
  'use strict';

  var LABEL = '2026년 기준 · 2027 정책은 확정 후 갱신';

  // 총급여 구간 [이상, 미만) 만원
  var BANDS = {
    b1: [0, 1400], b2: [1400, 2200], b3: [2200, 3200], b4: [3200, 4400],
    b5: [4400, 5500], b6: [5500, 7000], b7: [7000, 8000], b8: [8000, 15000]
  };
  var BAND_OPTIONS = [
    ['b1', '1,400만원 미만'], ['b2', '1,400~2,200만원'], ['b3', '2,200~3,200만원'],
    ['b4', '3,200~4,400만원'], ['b5', '4,400~5,500만원'], ['b6', '5,500~7,000만원'],
    ['b7', '7,000~8,000만원'], ['b8', '8,000만원 이상']
  ];

  var QUESTIONS = [
    { id: 'age', title: '연령대', fields: [{ key: 'age', options: [['a1', '19~34세'], ['a2', '35~39세'], ['a3', '40~49세'], ['a4', '50~59세'], ['a5', '60세 이상']] }] },
    { id: 'income', title: '본인의 올해 총급여(세전, 비과세 제외)', fields: [{ key: 'income', options: BAND_OPTIONS }] },
    { id: 'household', title: '가구 형태', hint: '홑벌이: 배우자(총급여 300만원 미만)·18세 미만 자녀·70세 이상 부모를 부양. 맞벌이: 부부 각각 300만원 이상.', fields: [
      { key: 'household', options: [['single', '단독'], ['one', '홑벌이'], ['two', '맞벌이']] },
      { key: 'spouse', label: '배우자 총급여', options: BAND_OPTIONS, showIf: function (a) { return a.household === 'two'; } }
    ] },
    { id: 'kids', title: '18세 미만 부양자녀', fields: [{ key: 'kids', options: [['0', '없음'], ['1', '1명'], ['2', '2명'], ['3', '3명 이상']] }] },
    { id: 'housing', title: '주거 형태', fields: [
      { key: 'housing', options: [['rent', '월세(무주택 세대)'], ['jeonse', '전세(무주택 세대)'], ['own', '자가'], ['family', '부모님 집 등']] },
      { key: 'rent', label: '월세액(월)', options: [['30', '30만원'], ['50', '50만원'], ['70', '70만원'], ['90', '90만원 이상']], showIf: function (a) { return a.housing === 'rent'; } }
    ] },
    { id: 'assets', title: '가구원 재산 합계', hint: '집·전세보증금·자동차·예금 등. 빚은 빼지 않습니다.', fields: [{ key: 'assets', options: [['low', '1.7억 미만'], ['mid', '1.7억~2.4억'], ['high', '2.4억 이상'], ['unknown', '잘 모름']] }] },
    { id: 'car', title: '본인 명의 차량', fields: [{ key: 'car', options: [['none', '없음'], ['mini', '경차'], ['c1600', '1,600cc급'], ['c2000', '2,000cc급'], ['c3000', '3,000cc급'], ['ev', '전기차']] }] },
    { id: 'job', title: '올해 직장 변동', fields: [{ key: 'job', options: [['stay', '변동 없음'], ['moved', '이직함'], ['quitForced', '퇴직(권고사직·계약만료 등)'], ['quitSelf', '퇴직(자진)']] }] },
    { id: 'pension', title: '올해 연금저축·IRP 납입액', fields: [{ key: 'pension', options: [['0', '없음'], ['300', '약 300만원'], ['600', '약 600만원'], ['900', '900만원 이상']] }] }
  ];

  function won(man) {
    man = Math.round(man);
    if (man >= 10000) {
      var rest = man % 10000;
      return Math.floor(man / 10000) + '억' + (rest ? ' ' + rest.toLocaleString('ko-KR') + '만' : '') + '원';
    }
    return man.toLocaleString('ko-KR') + '만원';
  }
  // 하한이 없으면 '최대 N', 0 이면 금액을 표시하지 않음
  function range(min, max) {
    if (Math.round(max) <= 0) return '';
    if (Math.round(min) <= 0) return '최대 ' + won(max);
    if (Math.round(min) === Math.round(max)) return '약 ' + won(max);
    return '약 ' + won(min) + ' ~ ' + won(max);
  }

  // 근로장려금 (조세특례제한법 제100조의5 산식)
  var EITC = { single: [2200, 165, 400, 900], one: [3200, 285, 700, 1400], two: [4400, 330, 800, 1700] };
  function eitc(household, pay) {
    var p = EITC[household], cap = p[0], max = p[1], up = p[2], flat = p[3];
    if (pay >= cap) return 0;
    if (pay < up) return pay * max / up;
    if (pay < flat) return max;
    return max - (pay - flat) * max / (cap - flat);
  }
  // 자녀장려금 (같은 법 제100조의29 산식)
  function childCredit(household, pay, kids) {
    if (pay >= 7000) return 0;
    var start = household === 'two' ? 2500 : 2100;
    var per = pay < start ? 100 : 100 - (pay - start) * 50 / (7000 - start);
    return per * kids;
  }
  // 총급여 구간을 1만원 단위로 훑어 최소·최대와 소득요건 충족 여부를 구함
  function scan(lo, hi, cap, fn) {
    var min = Infinity, max = 0, inside = 0, total = 0;
    for (var x = lo; x < hi; x++) {
      total++;
      if (x >= cap) continue;
      inside++;
      var v = fn(x);
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return { min: inside ? min : 0, max: max, fit: inside === 0 ? 'no' : inside === total ? 'all' : 'part' };
  }

  var CAR_CC = { mini: [998, 80], c1600: [1598, 140], c2000: [1999, 200], c3000: [2999, 200] };
  // 1월 연납 공제액(만원): 연세액 × 334/365 × 5% (지방교육세 30% 포함, 차령 경감 전)
  function carSaving(car) {
    var annual = car === 'ev' ? 130000 : CAR_CC[car][0] * CAR_CC[car][1] * 1.3;
    return annual * 334 / 365 * 0.05 / 10000;
  }

  function diagnose(a) {
    var out = [];
    var pay = BANDS[a.income];
    var sp = a.household === 'two' ? BANDS[a.spouse] : [0, 0];
    var lo = pay[0] + sp[0], hi = pay[1] + sp[1];
    var kids = Number(a.kids);
    var young = a.age === 'a1';
    var homeless = a.housing === 'rent' || a.housing === 'jeonse';
    var quit = a.job === 'quitForced' || a.job === 'quitSelf';
    var noTax = a.income === 'b1'; // 낼 세금이 거의 없을 수 있는 구간

    function add(id, title, kind, status, reason, o) {
      o = o || {};
      var min = status === 'no' ? 0 : (o.min || 0), max = status === 'no' ? 0 : (o.max || 0);
      out.push({ id: id, title: title, kind: kind, status: status, reason: reason,
        min: min, max: max, amount: status === 'no' ? '' : (o.amount || range(min, max)),
        when: o.when || '', docs: o.docs || [], where: o.where || '' });
    }

    // 근로·자녀장려금
    var half = a.assets === 'mid';
    function grant(id, title, cap, fn, pre) {
      var s = scan(lo, hi, cap, fn);
      var st = 'yes', why = '입력한 가구·소득·재산이 주요 요건 안에 있습니다.';
      if (pre) { st = 'no'; why = pre; }
      else if (a.assets === 'high') { st = 'no'; why = '가구원 재산 합계 2.4억원 이상은 대상이 아닙니다.'; }
      else if (s.fit === 'no') { st = 'no'; why = '총소득 기준(' + won(cap) + ' 미만)을 넘습니다.'; }
      else if (s.fit === 'part') { st = 'check'; why = '선택한 소득 구간이 기준(' + won(cap) + ')에 걸쳐 있습니다.'; }
      else if (a.assets === 'unknown') { st = 'check'; why = '재산 합계 2.4억원 미만인지 확인이 필요합니다.'; }
      else if (half) { why = '재산 1.7억원 이상이라 산정액의 50%로 계산했습니다.'; }
      var k = half ? 0.5 : 1;
      add(id, title, '지원금', st, why, { min: s.min * k, max: s.max * k,
        when: '2026년 소득분 정기신청 2027년 5월(지나면 6개월 내 기한 후 신청, 95% 지급)',
        docs: ['소득 확인 자료', '가구원·재산 확인 자료', '본인 명의 계좌'], where: '홈택스·손택스' });
    }
    var cap = EITC[a.household][0];
    grant('eitc', '근로장려금', cap, function (x) { return eitc(a.household, x); });
    grant('childgrant', '자녀장려금', 7000, function (x) { return childCredit(a.household, x, kids); },
      kids === 0 ? '18세 미만 부양자녀가 없습니다.' : a.household === 'single' ? '단독가구는 대상이 아닙니다. 자녀가 있으면 홑벌이를 선택하세요.' : '');

    // 연금저축·IRP
    var paid = Number(a.pension);
    var rates = pay[1] <= 5500 ? [0.165, 0.165] : [0.132, 0.132];
    var room = Math.max(0, 900 - paid);
    var pensionDocs = ['연금납입확인서(연말정산 간소화)', '연금저축·IRP 계좌'];
    add('pension', '연금저축·IRP 세액공제', '절세', noTax ? 'check' : 'yes',
      noTax ? '낼 세금이 적으면 공제 효과가 거의 없을 수 있습니다.'
        : paid === 0 ? '납입하면 세액공제를 받을 수 있습니다(연금저축 600만, IRP 합산 900만원).'
        : room > 0 ? '납입분은 연말정산에 반영하고, 남은 한도 ' + won(room) + '을 채울 수 있습니다.' : '합산 한도 900만원을 채웠습니다. 연말정산 반영만 확인하세요.',
      { min: paid * rates[0], max: 900 * rates[1],
        amount: (paid ? '납입분 약 ' + won(paid * rates[0]) : '') + (paid && room ? ' · ' : '') + (room ? '추가 납입 시 최대 ' + won(room * rates[0]) : ''),
        when: '해당 연도 12월 31일 납입분까지 → 다음 해 1~2월 연말정산', docs: pensionDocs, where: '금융회사·홈택스' });

    // 월세
    var rentDocs = ['임대차계약서 사본', '주민등록등본(전입신고 확인)', '월세 이체 증빙'];
    var rentWhen = '다음 해 1~2월 연말정산(놓쳤다면 5년 안에 경정청구)';
    if (a.housing !== 'rent') add('rent', '월세 세액공제', '절세', 'no', '무주택 월세 거주자 대상입니다.');
    else if (pay[0] >= 8000) add('rent', '월세 세액공제', '절세', 'no', '총급여 8,000만원 이하 대상입니다.');
    else {
      var yearly = Math.min(Number(a.rent) * 12, 1000);
      var rr = pay[1] <= 5500 ? 0.187 : 0.165;
      add('rent', '월세 세액공제', '절세', noTax ? 'check' : 'yes',
        '무주택 세대주, 국민주택규모(85㎡) 이하 또는 기준시가 4억원 이하, 전입신고가 조건입니다.' + (noTax ? ' 낼 세금이 적으면 효과가 작습니다.' : ''),
        { max: yearly * rr, min: yearly * rr, when: rentWhen, docs: rentDocs, where: '회사 연말정산·홈택스' });
    }

    // 청약저축
    var chungOk = homeless && pay[0] < 7000;
    add('subscription', '주택청약종합저축 소득공제', '절세', chungOk ? 'check' : 'no',
      chungOk ? '무주택 세대주(또는 배우자)이고 청약통장에 납입 중인지 확인하세요. 연 300만원 납입분의 40%를 소득에서 뺍니다.' : '총급여 7,000만원 이하 무주택 세대 대상입니다.',
      { max: 20, amount: '세금 감소 최대 약 20만원', when: '다음 해 1~2월 연말정산', docs: ['무주택 확인서(은행 제출)', '납입증명서'], where: '가입 은행' });

    // 자녀세액공제
    add('childtax', '자녀세액공제', '절세', kids ? 'check' : 'no',
      kids ? '대상 나이는 18세 기준과 다릅니다(2026년 귀속은 9세 이상 안내, 연도별 경과조치). 대상 자녀 수를 확인하세요. 자녀장려금을 받으면 겹치는 금액은 차감됩니다.' : '자녀가 없습니다.',
      { max: kids >= 3 ? 95 : kids === 2 ? 55 : 25, when: '다음 해 1~2월 연말정산', docs: ['가족관계증명서'], where: '회사 연말정산' });

    // 중소기업 취업 감면
    var sme = young || a.age === 'a5';
    add('sme', '중소기업 취업자 소득세 감면', '절세', sme ? 'check' : 'no',
      sme ? '중소기업에 2026년 12월 31일까지 취업한 경우입니다(연장 여부 확인). 청년 90%·60세 이상 70%, 연 200만원 한도.' : '청년·60세 이상 중심입니다. 장애인·경력단절 근로자는 별도로 확인하세요.',
      { max: 200, when: '회사에 감면신청서 제출(지난 기간은 경정청구)', docs: ['감면신청서', '병역 확인 서류(해당자)'], where: '회사·세무서' });

    // 자동차
    if (a.car === 'none') add('cartax', '자동차세 1월 연납', '절세', 'no', '본인 명의 차량이 없습니다.');
    else {
      var s = carSaving(a.car);
      add('cartax', '자동차세 1월 연납', '절세', 'yes', '1월에 1년 치를 내면 2~12월분의 5%가 공제됩니다. 차령 3년 이상이면 세액과 공제액이 줄어듭니다.',
        { min: s, max: s, amount: '약 ' + (Math.round(s * 100) * 100).toLocaleString('ko-KR') + '원 (차령 경감 전)',
          when: '1월 16일~31일(말일이 휴일이면 다음 영업일)', docs: ['차량번호', '납부 수단'], where: '위택스(서울은 이택스)·시군구청' });
    }
    if (a.car === 'mini') add('minifuel', '경차 유류세 환급', '지원금', 'check', '1세대 1경차 등 요건이 있습니다. 2027년 연장 여부를 확인하세요.',
      { max: 30, when: '연중(전용 카드 발급 후 주유)', docs: ['자동차등록증', '신분증'], where: '지정 카드사' });

    // 청년
    var yr = young && a.housing === 'rent' && pay[0] < 2200;
    add('youthrent', '청년월세 지원', '지원금', yr ? 'check' : 'no',
      yr ? '청년가구 중위소득 60% 이하, 원가구 소득·재산 요건을 확인해야 합니다. 월 최대 20만원, 최장 24개월.' : '19~34세 저소득 무주택 월세 거주자 대상입니다.',
      { max: 480, when: '모집 공고 기간 확인', docs: ['임대차계약서', '월세 이체 내역', '가족관계증명서', '소득·재산 확인 서류'], where: '복지로·주민센터' });
    var yf = young && pay[0] < 7500;
    add('youthsave', '청년미래적금', '지원금', yf ? 'check' : 'no',
      yf ? '가구 중위소득 200% 이하 등 요건과 2027년 모집 일정을 확인하세요. 정부기여금은 유형별로 다릅니다.' : '19~34세 소득 요건 대상 상품입니다.',
      { max: 216, amount: '3년 정부기여금 최대 약 108만~216만원', when: '모집 기간 공고 확인', docs: ['신분증', '소득 확인 증명'], where: '취급 은행' });

    // 퇴직·이직
    add('merge', '이직자 연말정산 합산', '절세', a.job === 'moved' ? 'yes' : 'no',
      a.job === 'moved' ? '전 직장 소득을 합산해야 가산세를 피하고 공제를 받습니다.' : '올해 이직한 경우에 해당합니다.',
      { when: '현 직장 연말정산 전(놓치면 다음 해 5월 종합소득세 신고)', docs: ['전 직장 근로소득 원천징수영수증'], where: '전 직장·홈택스' });
    add('midyear', '중도퇴사 공제 다시 챙기기', '절세', quit ? 'yes' : 'no',
      quit ? '퇴사 때 정산은 기본공제 위주라 빠진 공제가 있을 수 있습니다.' : '중도 퇴사자에게 해당합니다.',
      { when: '다음 해 5월 종합소득세 신고(재취업했다면 새 직장에서 합산)', docs: ['원천징수영수증', '공제 증빙'], where: '홈택스' });
    var ui = a.job === 'quitForced' ? 'check' : 'no';
    add('unemploy', '실업급여(구직급여)', '지원금', ui,
      ui === 'check' ? '이직 전 18개월 중 고용보험 180일 이상, 재취업 활동 등이 필요합니다.' : a.job === 'quitSelf' ? '자진 퇴사는 원칙적으로 제외됩니다. 정당한 사유(임금체불·통근 곤란 등)가 있으면 고용센터에 확인하세요.' : '퇴직자 대상입니다.',
      { min: 6.6048 * 120, max: 6.81 * 270, when: '퇴직 후 바로(받을 수 있는 기간은 퇴직 다음 날부터 12개월)', docs: ['이직확인서(회사 처리)', '신분증', '구직등록'], where: '고용24·고용센터' });
    add('nces', '국민취업지원제도', '지원금', quit ? 'check' : 'no',
      quit ? '가구 소득·재산 요건에 따라 Ⅰ·Ⅱ유형이 나뉩니다. 실업급여 수급 중에는 참여할 수 없습니다.' : '구직 중인 사람 대상입니다.',
      { max: 360, amount: 'Ⅰ유형 구직촉진수당 월 60만원 × 6개월', when: '상시 신청', docs: ['신분증', '가구원 정보 동의', '구직등록'], where: '고용24·고용센터' });
    add('retireirp', '퇴직금 IRP 이전(퇴직소득세 감면)', '절세', quit ? 'yes' : 'no',
      quit ? 'IRP로 받아 연금으로 나눠 받으면 퇴직소득세가 줄어듭니다.' : '퇴직하는 경우에 해당합니다.',
      { when: '퇴직금 지급 때(이미 받았다면 60일 안에 입금)', docs: ['IRP 계좌', '퇴직소득 원천징수영수증'], where: '금융회사' });
    add('health', '건강보험 임의계속가입', '보험료', quit ? 'check' : 'no',
      quit ? '지역보험료가 직장 때보다 많으면 최대 36개월 직장 수준으로 낼 수 있습니다.' : '퇴직자 대상입니다.',
      { when: '첫 지역보험료 납부기한에서 2개월 안', docs: ['신분증', '임의계속가입 신청서'], where: '국민건강보험공단' });
    var credit = a.job === 'quitForced' && a.age !== 'a5';
    add('pensioncredit', '국민연금 실업크레딧', '보험료', credit ? 'check' : 'no',
      credit ? '구직급여 수급자는 연금보험료의 75%를 지원받을 수 있습니다(최대 12개월, 소득·재산 제한).' : '60세 미만 구직급여 수급자 대상입니다.',
      { when: '실업급여 신청 때 함께', docs: ['신청서'], where: '고용센터·국민연금공단' });
    var mid = quit && (a.age === 'a3' || a.age === 'a4' || a.age === 'a5');
    add('midcareer', '중장년 경력지원제', '지원금', mid ? 'check' : 'no',
      mid ? '나이·자격·훈련 이수 요건이 공고마다 다릅니다. 참여수당 월 최대 150만원.' : '중장년 구직자 대상입니다.',
      { amount: '참여수당 월 최대 150만원', when: '모집 공고 확인', docs: ['자격증·훈련 수료증', '구직등록'], where: '고용24·중장년내일센터' });
    var edu = quit || a.job === 'moved' || a.age === 'a3' || a.age === 'a4';
    add('learncard', '국민내일배움카드', '지원금', edu ? 'check' : 'no',
      edu ? '재직자도 신청할 수 있으나 나이·소득 등 제외 요건이 있습니다. 훈련비를 5년간 300만~500만원 지원(자부담 있음).' : '직업훈련이 필요하면 별도로 확인하세요.',
      { max: 500, amount: '훈련비 5년 300만~500만원', when: '상시 신청', docs: ['신분증', '신청서'], where: '고용24' });

    var order = { yes: 0, check: 1, no: 2 };
    out.sort(function (x, y) { return order[x.status] - order[y.status] || y.max - x.max; });
    var n = 0;
    out.forEach(function (i) { i.priority = i.status === 'no' ? null : ++n; });
    return out;
  }

  // '해당 가능' 항목의 단순 합산(만원). 연금계좌는 이미 낸 분 ~ 한도까지
  function summary(items) {
    var s = { yes: 0, check: 0, no: 0, min: 0, max: 0 };
    items.forEach(function (i) {
      s[i.status]++;
      if (i.status === 'yes') { s.min += i.min; s.max += i.max; }
    });
    s.amount = range(s.min, s.max);
    return s;
  }

  root.Benefit = { LABEL: LABEL, QUESTIONS: QUESTIONS, diagnose: diagnose, summary: summary,
    eitc: eitc, childCredit: childCredit, carSaving: carSaving, range: range };
})(typeof window !== 'undefined' ? window : globalThis);
