/* 🖌 화면 다시 그리기 신호 (검수 2단계 2026-12-20)
   어느 파일이든 render·renderOverlay 는 여기서 가져와요. 진짜 그리는 일은 ui/render.js·ui/overlay.js 가 시작할 때 맡겨요.
   이 파일은 아무것도 가져오지 않아요 → 'state.js → 그리기 → 모든 화면 → state.js' 처럼 서로 물리지 않게 */
var F = null,
  O = null,
  IN = 0,
  T = 0;
/* 데이터가 와서 그리는 것은 모아서 한 번만 (검수 2026-12-29: 탭을 처음 열 때 구독마다 따로 그려 9~23번 겹쳐 그렸음)
   fromData(fn) 안에서 부른 render() 는 GAP 뒤에 한 번 · 그사이 버튼을 눌러 그리면 그걸로 끝 (버튼은 늘 바로 그려요) */
var GAP = 50;
function fromData(fn) {
  return function () {
    IN++;
    try {
      return fn.apply(this, arguments);
    } finally {
      IN--;
    }
  };
}
function setRenderer(f) {
  F = f;
}
function setOverlay(f) {
  O = f;
}
function render() {
  if (!F) return;
  if (IN) {
    if (!T) T = setTimeout(render, GAP);
    return;
  }
  clearTimeout(T);
  T = 0;
  return F();
}
/* 떠 있는 창(아래 메뉴·가운데 창)만 다시 */
function renderOverlay() {
  if (O) return O();
}
/* 메시지 목록·스레드·업무 댓글만 다시: 진짜 그리는 일은 ui/messages.js·ui/board.js 가 맡겨요 */
var P = {};
function setPart(k, f) {
  P[k] = f;
}
function renderMsgs() {
  if (P.msgs) return P.msgs();
}
function renderThread() {
  if (P.thread) return P.thread();
}
function renderCmts() {
  if (P.cmts) return P.cmts();
}
export { renderMsgs, renderThread, renderCmts, setPart, render, renderOverlay, fromData, setRenderer, setOverlay };
