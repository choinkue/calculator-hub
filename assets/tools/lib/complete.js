/* 계산 완료 알림 — 부모 창에 { type: 'calc-hub:complete', widget } 만 보냅니다(입력값·금액 없음).
 * 처음 화면을 그릴 때의 값은 기준으로만 기억하고, 그 뒤 입력이 달라져 결과가 갱신되면
 * 입력이 잠시 멈춘 뒤 한 번 알립니다. 부모가 같은 오리진(허브·개별 페이지)일 때만 전달되며, 다른 오리진 임베드(블로그 등)에는 전달되지 않습니다. */
export function completeReporter(widget, delay = 1200) {
  let base = null;
  let timer = 0;
  const report = (input) => {
    clearTimeout(timer);
    if (input === null) return; // 입력 오류 — 대기 중인 알림 취소
    const sig = JSON.stringify(input);
    if (base === null) { base = sig; return; }
    if (sig === base) return;
    timer = setTimeout(() => {
      base = sig;
      if (window.parent !== window) window.parent.postMessage({ type: 'calc-hub:complete', widget }, window.location.origin);
    }, delay);
  };
  /* ‘새로 입력’처럼 결과가 아니라 초기화일 때: 다음 값을 새 기준으로 삼습니다. */
  report.rebase = () => { clearTimeout(timer); base = null; };
  return report;
}
