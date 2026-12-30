/* 진단 로직에서 모든 항목의 시기·준비물을 가져와 인쇄용 목록을 만듭니다(내용 이중 관리 방지). */
(function () {
  'use strict';
  var base = { age: 'a1', income: 'b2', household: 'one', kids: '1', housing: 'rent', rent: '50', assets: 'low', car: 'mini', job: 'moved', pension: '0' };
  // 항목마다 '해당' 쪽 안내가 나오는 조합을 모아 첫 번째 것을 사용
  var profiles = [{}, { job: 'quitForced', age: 'a4' }];
  var found = {};
  profiles.forEach(function (p) {
    var a = {};
    Object.keys(base).forEach(function (k) { a[k] = p[k] || base[k]; });
    window.Benefit.diagnose(a).forEach(function (i) {
      if (i.status !== 'no' && !found[i.id]) found[i.id] = i;
    });
  });
  var box = document.getElementById('items');
  function add(parent, tag, text, cls) {
    var n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    parent.appendChild(n);
    return n;
  }
  ['지원금', '절세', '보험료'].forEach(function (kind) {
    add(box, 'h3', kind);
    Object.keys(found).map(function (k) { return found[k]; })
      .filter(function (i) { return i.kind === kind; })
      .forEach(function (i) {
        var d = add(box, 'div', '', 'item');
        add(d, 'p', i.title, 'title');
        add(d, 'p', '시기: ' + i.when + ' / 신청처: ' + i.where, 'meta');
        var ul = add(d, 'ul', '', 'list docs');
        i.docs.forEach(function (doc) { add(ul, 'li', doc); });
        add(d, 'p', '메모 ', 'memo');
      });
  });
})();
