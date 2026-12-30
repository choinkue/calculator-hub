(function () {
  'use strict';
  var B = window.Benefit;
  var form = document.getElementById('form');
  var result = document.getElementById('result');
  var answers = {};
  var STATUS = { yes: '해당 가능', check: '확인 필요', no: '해당 없음' };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  var conditional = [];
  B.QUESTIONS.forEach(function (q, i) {
    var fs = el('fieldset', 'q');
    fs.appendChild(el('legend', '', (i + 1) + '. ' + q.title));
    if (q.hint) fs.appendChild(el('p', 'hint', q.hint));
    q.fields.forEach(function (f) {
      var box = el('div', 'field');
      if (f.label) box.appendChild(el('p', 'sub', f.label));
      var chips = el('div', 'chips');
      f.options.forEach(function (o) {
        var lab = el('label', 'chip');
        var input = el('input');
        input.type = 'radio';
        input.name = f.key;
        input.value = o[0];
        lab.appendChild(input);
        lab.appendChild(el('span', '', o[1]));
        chips.appendChild(lab);
      });
      box.appendChild(chips);
      fs.appendChild(box);
      if (f.showIf) { box.hidden = true; conditional.push([box, f]); }
    });
    form.insertBefore(fs, form.querySelector('.actions'));
  });

  function visibleKeys() {
    var keys = [];
    B.QUESTIONS.forEach(function (q) {
      q.fields.forEach(function (f) { if (!f.showIf || f.showIf(answers)) keys.push(f.key); });
    });
    return keys;
  }

  function update() {
    conditional.forEach(function (c) { c[0].hidden = !c[1].showIf(answers); });
    var keys = visibleKeys();
    var done = keys.filter(function (k) { return answers[k] !== undefined; }).length;
    document.getElementById('progress').textContent = done + ' / ' + keys.length + ' 응답';
    document.getElementById('submit').disabled = done < keys.length;
  }

  function card(item) {
    var a = el('article', 'card ' + item.status);
    var head = el('div', 'card-head');
    if (item.priority) head.appendChild(el('span', 'rank', '우선 ' + item.priority));
    head.appendChild(el('span', 'badge', STATUS[item.status]));
    head.appendChild(el('span', 'kind', item.kind));
    a.appendChild(head);
    a.appendChild(el('h3', '', item.title));
    if (item.amount) a.appendChild(el('p', 'amount', item.amount));
    a.appendChild(el('p', 'reason', item.reason));
    if (item.status === 'no') return a;
    var dl = el('dl');
    dl.appendChild(el('dt', '', '신청 시기'));
    dl.appendChild(el('dd', '', item.when));
    dl.appendChild(el('dt', '', '신청처'));
    dl.appendChild(el('dd', '', item.where));
    a.appendChild(dl);
    var ul = el('ul', 'checks');
    item.docs.forEach(function (d) {
      var li = el('li'), lab = el('label'), c = el('input');
      c.type = 'checkbox';
      lab.appendChild(c);
      lab.appendChild(el('span', '', d));
      li.appendChild(lab);
      ul.appendChild(li);
    });
    a.appendChild(ul);
    return a;
  }

  function render() {
    var items = B.diagnose(answers);
    var s = B.summary(items);
    document.getElementById('counts').textContent = '해당 가능 ' + s.yes + '건 · 확인 필요 ' + s.check + '건 · 해당 없음 ' + s.no + '건';
    document.getElementById('total').textContent = s.amount || '금액은 항목별로 확인';
    var list = document.getElementById('cards');
    var none = document.getElementById('cards-no');
    list.textContent = '';
    none.textContent = '';
    items.forEach(function (i) { (i.status === 'no' ? none : list).appendChild(card(i)); });
    result.hidden = false;
  }

  form.addEventListener('change', function (e) {
    answers[e.target.name] = e.target.value;
    result.hidden = true; // 답이 바뀌면 이전 결과를 숨김
    update();
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    render();
    result.scrollIntoView();
  });
  form.addEventListener('reset', function () {
    answers = {};
    result.hidden = true;
    update();
  });
  document.getElementById('print').addEventListener('click', function () { window.print(); });
  update();
})();
