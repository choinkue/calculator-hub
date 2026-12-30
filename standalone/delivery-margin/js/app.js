(() => {
  const C = globalThis.DeliveryMargin;
  const M = globalThis.DELIVERY_MARGIN_MONEY || {};
  const $ = (id) => document.getElementById(id);
  const won = (n) => Math.round(n).toLocaleString('ko-KR') + '원';
  const FIELDS = ['price', 'cost', 'pack', 'delivery', 'discount', 'ad', 'commissionRate', 'paymentRate'];
  const form = $('calc');
  const rows = [];
  const rates = Object.fromEntries(Object.entries(C.APPS).map(([k, a]) => [k, a.rate])); // 앱별 수정값 유지
  let app = 'baemin';

  const read = () => ({ ...Object.fromEntries(FIELDS.map((k) => [k, $(k).value])), vat: $('vat').checked });

  function render() {
    const input = read();
    const r = C.calculate(input);
    const target = $('target').value.trim();
    const goal = target === '' ? null : C.priceForMargin(input, C.num(target));
    $('error').hidden = !r.error;
    $('error').textContent = r.error || '';
    $('r-price').textContent = r.error ? '—' : won(r.price);
    $('r-cost').textContent = r.error ? '—' : won(r.totalCost);
    $('r-profit').textContent = r.error ? '—' : won(r.profit);
    $('r-margin').textContent = r.error || r.margin === null ? '—' : r.margin.toFixed(1) + '%';
    $('r-even').textContent = r.breakEven === null ? '계산 불가' : won(r.breakEven);
    $('r-goal').textContent = target === '' ? '목표를 입력하세요' : goal === null ? '도달 불가 (수수료율+목표가 100% 이상)' : won(goal);
    $('result').classList.toggle('loss', !r.error && r.profit < 0);
    $('verdict').textContent = r.error ? '' : r.profit < 0 ? '1건 팔 때마다 손해입니다.' : r.profit === 0 ? '남는 돈이 없습니다(손익분기).' : '1건당 남는 돈입니다.';

    const list = $('bars');
    list.textContent = '';
    if (r.error) return;
    // 막대 기준: 판매가. 적자면 총 비용을 기준으로 해 100%를 넘지 않게 한다.
    const scale = Math.max(r.price, r.totalCost, 1);
    for (const { label, value } of [...r.items, { label: '순이익', value: Math.max(r.profit, 0) }]) {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = label;
      const amount = document.createElement('b');
      amount.textContent = won(value);
      const bar = document.createElement('i');
      bar.style.width = (value / scale) * 100 + '%';
      if (label === '순이익') bar.className = 'gain';
      li.append(name, amount, bar);
      list.append(li);
    }
  }

  // ── 원가표 ─────────────────────────────────────────────
  const current = () => ({ name: $('name').value.trim(), price: C.num($('price').value), cost: C.num($('cost').value), pack: C.num($('pack').value) });

  function renderTable() {
    const body = $('rows');
    body.textContent = '';
    $('table').hidden = !rows.length;
    rows.forEach((row, i) => {
      const li = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = `${row.name || '(이름 없음)'} · 판매 ${won(row.price)} · 원가 ${won(row.cost)} · 포장 ${won(row.pack)}`;
      const load = document.createElement('button');
      load.type = 'button';
      load.textContent = '계산';
      load.addEventListener('click', () => {
        for (const k of ['name', 'price', 'cost', 'pack']) $(k).value = row[k];
        render();
        $('result').scrollIntoView({ block: 'start' });
      });
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '삭제';
      del.addEventListener('click', () => { rows.splice(i, 1); renderTable(); });
      li.append(text, load, del);
      body.append(li);
    });
  }

  function download(filename, data) {
    const url = URL.createObjectURL(new Blob([C.toCSV(data)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const say = (msg) => { $('csv-status').textContent = msg; };

  $('add').addEventListener('click', () => {
    if (rows.length >= C.MAX_ROWS) return say(C.MAX_ROWS + '행까지 담을 수 있습니다.');
    rows.push(current());
    renderTable();
    say('원가표에 담았습니다. 새로고침하면 사라지니 CSV로 저장하세요.');
  });
  $('save').addEventListener('click', () => download('배달원가표.csv', rows.length ? rows : [current()]));
  $('template').addEventListener('click', () => download('배달원가표_템플릿.csv', [{ name: '예시 아메리카노', price: 4500, cost: 700, pack: 250 }]));
  $('file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (file.size > 1e6) throw new Error('1MB 이하 CSV만 불러올 수 있습니다.');
      const buf = await file.arrayBuffer();
      let text;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
      catch { text = new TextDecoder('euc-kr').decode(buf); } // 한글 엑셀 기본 저장 형식
      const loaded = C.parseCSV(text);
      rows.splice(0, rows.length, ...loaded);
      renderTable();
      say(loaded.length + '개 메뉴를 불러왔습니다. ‘계산’을 누르세요.');
    } catch (err) {
      say('불러오지 못했습니다: ' + err.message);
    }
    e.target.value = '';
  });

  // ── 입력 이벤트 ────────────────────────────────────────
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', (e) => {
    if (e.target.name === 'app') {
      app = e.target.value;
      $('commissionRate').value = rates[app];
    } else if (e.target.id === 'commissionRate') rates[app] = e.target.value;
    render();
  });
  $('target').addEventListener('input', render); // 목표 칸은 form 밖에 있다
  // 브라우저가 이전 값을 복원해도 화면과 계산이 어긋나지 않게 맞춘다.
  window.addEventListener('pageshow', () => {
    app = form.elements.app.value;
    rates[app] = $('commissionRate').value;
    render();
  });

  // ── 수익 슬롯 ──────────────────────────────────────────
  if (M.adPlaceholder === true) $('ad-slot').hidden = false;
  const links = (M.links || []).filter((l) => l && l.label && /^https:\/\//.test(l.url));
  if (links.length && String(M.disclosure || '').length >= 10) {
    $('disclosure').textContent = M.disclosure;
    for (const l of links) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = l.url;
      a.textContent = l.label;
      a.rel = 'sponsored nofollow noopener';
      a.target = '_blank';
      li.append(a);
      if (l.desc) li.append(' — ' + l.desc);
      $('aff-list').append(li);
    }
    $('affiliate').hidden = false;
  }

  render();
  renderTable();
})();
