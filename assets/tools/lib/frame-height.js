/* iframe 높이 postMessage — 외부 위젯 3종과 같은 계약: { type: '<id>-widget:height', height }
 * 허브(동일 오리진)는 app.js 가 직접 높이를 맞추고, 블로그처럼 다른 오리진에 임베드할 때 이 메시지를 씁니다. */
export function reportHeight(type, root) {
  if (window.parent === window) return;
  const send = () => window.parent.postMessage({ type, height: Math.max(1, Math.ceil(root.getBoundingClientRect().bottom + window.scrollY + 2)) }, '*');
  if (typeof ResizeObserver === 'function') new ResizeObserver(send).observe(root);
  window.addEventListener('resize', send);
  window.addEventListener('load', send);
  send();
}
