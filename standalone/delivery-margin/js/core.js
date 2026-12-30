// 배달 마진 계산 코어 (브라우저·Node 공용, DOM 없음)
(() => {
  const MAX = 1e9;
  const VAT = 1.1;

  // 수수료율 기본값은 자리표시(예시)입니다. 요금제·매출 구간마다 다르므로 정산서 값으로 바꿔 씁니다.
  const APPS = {
    baemin: { name: '배달의민족', rate: 7.8 },
    coupang: { name: '쿠팡이츠', rate: 7.8 },
    yogiyo: { name: '요기요', rate: 9.7 }
  };

  const num = (v) => {
    const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[,\s]/g, ''));
    return Number.isFinite(n) ? Math.min(Math.max(n, 0), MAX) : 0;
  };
  // 부동소수점 꼬리(예: 10000.000000001)가 1원 올림되지 않게 보정
  const ceil = (x) => Math.ceil(x - 1e-6);

  function parts(input = {}) {
    const i = {};
    for (const k of ['price', 'cost', 'pack', 'delivery', 'discount', 'ad']) i[k] = num(input[k]);
    const commissionRate = Math.min(num(input.commissionRate), 100);
    const paymentRate = Math.min(num(input.paymentRate), 100);
    const rate = ((commissionRate + paymentRate) / 100) * (input.vat ? VAT : 1);
    const fixed = i.cost + i.pack + i.delivery + i.ad; // 판매가와 무관한 1건당 비용
    return { ...i, rate, fixed };
  }

  // 순이익 = 0 이 되는 판매가. 수수료는 (판매가 − 할인)에 붙는다고 가정.
  function priceForMargin(input, targetPercent = 0) {
    const p = parts(input);
    const m = Number(targetPercent) / 100;
    if (!Number.isFinite(m) || m < 0) return null;
    const denom = 1 - p.rate - m;
    if (denom <= 1e-9) return null; // 수수료율 + 목표 마진율이 100% 이상이면 도달 불가
    const price = (p.fixed + p.discount * (1 - p.rate)) / denom;
    return Math.max(ceil(price), Math.ceil(p.discount));
  }
  const breakEven = (input) => priceForMargin(input, 0);

  function calculate(input) {
    const p = parts(input);
    if (p.discount > p.price) return { error: '할인·쿠폰 부담이 판매가보다 큽니다.', breakEven: breakEven(input) };
    const fee = (p.price - p.discount) * p.rate;
    const items = [
      ['재료 원가', p.cost], ['포장비', p.pack], ['배달앱 수수료', fee],
      ['배달비', p.delivery], ['할인·쿠폰', p.discount], ['광고비', p.ad]
    ].map(([label, value]) => ({ label, value }));
    const totalCost = items.reduce((s, x) => s + x.value, 0);
    const profit = p.price - totalCost;
    return {
      price: p.price, rate: p.rate, fee, items, totalCost, profit,
      margin: p.price > 0 ? (profit / p.price) * 100 : null,
      breakEven: breakEven(input)
    };
  }

  // ── CSV ────────────────────────────────────────────────
  const HEADER = ['메뉴명', '판매가', '재료원가', '포장비'];
  const MAX_ROWS = 500;

  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // 엑셀 수식 주입 방지
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const toCSV = (rows) =>
    '\uFEFF' + [HEADER, ...rows.map((r) => [r.name, r.price, r.cost, r.pack])].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';

  function splitCSV(text) {
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"' && field === '') quoted = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (quoted) throw new Error('따옴표가 닫히지 않은 칸이 있습니다.');
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((v) => v.trim() !== ''));
  }

  function parseCSV(text) {
    const [head, ...body] = splitCSV(String(text).replace(/^\uFEFF/, ''));
    const names = (head || []).map((h) => h.trim());
    const at = HEADER.map((h) => names.indexOf(h));
    const missing = HEADER.filter((_, i) => at[i] < 0);
    if (missing.length) throw new Error('첫 줄에 ' + missing.join('·') + ' 열이 필요합니다. 템플릿을 받아 쓰세요.');
    if (!body.length) throw new Error('불러올 메뉴가 없습니다.');
    if (body.length > MAX_ROWS) throw new Error('한 번에 ' + MAX_ROWS + '행까지 불러올 수 있습니다.');
    return body.map((r, line) => {
      const amount = (i) => {
        const raw = (r[at[i]] ?? '').replace(/[,\s원₩]/g, '');
        if (raw === '') return 0;
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0 || n > MAX) throw new Error((line + 2) + '번째 줄 ' + HEADER[i] + ' 값이 올바르지 않습니다.');
        return n;
      };
      const name = (r[at[0]] ?? '').trim().replace(/^'(?=[=+\-@])/, '').slice(0, 60);
      return { name, price: amount(1), cost: amount(2), pack: amount(3) };
    });
  }

  globalThis.DeliveryMargin = { APPS, num, calculate, breakEven, priceForMargin, toCSV, parseCSV, HEADER, MAX_ROWS };
})();
