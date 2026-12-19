import { analyze } from '../lib/text-counter.js';

const $ = (s) => document.querySelector(s);
const fmt = (n) => n.toLocaleString('ko-KR');
const text = $('#text');

function render() {
  const r = analyze(text.value, { newlineAs2: $('#crlf').checked });
  $('#s-with').textContent = fmt(r.withSpaces);
  $('#s-no').textContent = fmt(r.noSpaces);
  $('#s-words').textContent = fmt(r.words);
  $('#s-lines').textContent = fmt(r.lines);
  $('#s-utf8').textContent = fmt(r.utf8);
  $('#s-euckr').textContent = fmt(r.euckr);
  $('#s-ms').textContent = fmt(r.manuscript);
  const u = $('#unsupported');
  u.hidden = r.unsupported === 0;
  if (r.unsupported) u.textContent = `EUC-KR(CP949)로 표현할 수 없는 문자(이모지·일부 특수문자)가 ${r.unsupported}개 있어요. 이런 문자는 구형 시스템에서 '?'(1바이트)로 바뀌거나 저장되지 않을 수 있어 1바이트로 계산했습니다.`;

  const goal = Number($('#goal').value);
  const bar = $('#bar');
  const msg = $('#goal-msg');
  if (goal > 0) {
    const pct = Math.min(100, Math.round((r.withSpaces / goal) * 100));
    bar.style.width = pct + '%';
    bar.classList.toggle('over', r.withSpaces > goal);
    $('#bar-wrap').setAttribute('aria-valuenow', String(pct));
    msg.textContent = r.withSpaces > goal
      ? `${fmt(r.withSpaces - goal)}자 초과했어요. (현재 ${fmt(r.withSpaces)} / ${fmt(goal)}자)`
      : `${fmt(goal - r.withSpaces)}자 남았어요. (현재 ${fmt(r.withSpaces)} / ${fmt(goal)}자)`;
  } else {
    bar.style.width = '0';
    bar.classList.remove('over');
    $('#bar-wrap').setAttribute('aria-valuenow', '0');
    msg.textContent = '제한 글자수를 입력하면 남은 글자수를 알려 드려요.';
  }
}

function flash(m) {
  const el = $('#msg');
  el.textContent = m;
  clearTimeout(flash.t);
  flash.t = setTimeout(() => { el.textContent = ''; }, 2000);
}

$('#copy').addEventListener('click', async () => {
  const v = text.value;
  if (!v) return flash('복사할 내용이 없어요.');
  try {
    await navigator.clipboard.writeText(v);
    flash('복사했어요!');
  } catch (e) {
    text.select();
    try { document.execCommand('copy'); flash('복사했어요!'); } catch (e2) { flash('복사에 실패했어요. 직접 선택해 복사하세요.'); }
  }
});
$('#clear').addEventListener('click', () => { text.value = ''; render(); text.focus(); flash('지웠어요.'); });
$('#presets').addEventListener('click', (e) => {
  const b = e.target.closest('[data-goal]');
  if (!b) return;
  $('#goal').value = b.dataset.goal;
  render();
});
text.addEventListener('input', render);
$('#goal').addEventListener('input', render);
$('#crlf').addEventListener('change', render);
render();
