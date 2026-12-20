/* 🖌 화면 다시 그리기 신호 (검수 2단계 2026-12-20)
   어느 파일이든 render·renderOverlay 는 여기서 가져와요. 진짜 그리는 일은 ui/render.js·ui/overlay.js 가 시작할 때 맡겨요.
   이 파일은 아무것도 가져오지 않아요 → 'state.js → 그리기 → 모든 화면 → state.js' 처럼 서로 물리지 않게 */
var F = null,
  O = null;
function setRenderer(f) {
  F = f;
}
function setOverlay(f) {
  O = f;
}
function render() {
  if (F) return F();
}
/* 떠 있는 창(아래 메뉴·가운데 창)만 다시 */
function renderOverlay() {
  if (O) return O();
}
export { render, renderOverlay, setRenderer, setOverlay };
