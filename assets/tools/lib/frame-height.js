/* iframe 높이 postMessage — 외부 위젯 3종과 같은 계약: { type: '<id>-widget:height', height }
 * 허브(동일 오리진)는 app.js 가 직접 높이를 맞춥니다. 메시지는 같은 오리진 부모에게만 전달되며,
 * 다른 오리진 임베드(블로그 등)에서는 높이가 자동 조정되지 않습니다. */
export function reportHeight(type, root) {
  if (window.parent === window) return;
  const send = () => window.parent.postMessage({ type, height: Math.max(1, Math.ceil(root.getBoundingClientRect().bottom + window.scrollY + 2)) }, window.location.origin);
  if (typeof ResizeObserver === 'function') new ResizeObserver(send).observe(root);
  window.addEventListener('resize', send);
  window.addEventListener('load', send);
  send();
}
