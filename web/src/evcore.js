/* 클릭 처리들이 같이 쓰는 작은 것 (events.js 에서 나눔) */
import { POP } from './pop.js';
import { narrow, S } from './state.js';
import { render, renderOverlay } from './redraw.js';
import { closeThread } from './convcore.js';
import { openConv, openDM } from './conv.js';
import { qsList } from './search.js';

/* PC 오른쪽 칸 (원제님 2026-12-08): 고정·멤버·설정·⋯ 메뉴를 페이지 이동 대신 대화 옆에 · 휴대폰·새 창은 예전 그대로 */
function sidePanelOk(k, id) {
  var v = S.view;
  if (narrow() || POP || !v || (v.k !== 'c' && v.k !== 'd')) return false;
  return !k || (v.k === k && v.id === id);
}
function sidePanel(x) {
  if (S.sp === x) return closeThread();
  closeThread(true);
  S.sp = x;
  render();
  return true;
}
function qsGo(i) {
  var x = qsList()[i];
  S.qs = null;
  renderOverlay();
  if (!x) return;
  S.tab = 'home';
  if (x.t === 'p') return openDM(x.id);
  openConv({ k: x.k, id: x.id });
}

/* 내 사이드바: 즐겨찾기 · 섹션 · 음소거 · 순서 */
function openSim(el) {
  S.sim = { k: el.getAttribute('data-sk'), g: el.getAttribute('data-g') };
  renderOverlay();
}

function isComp(id) {
  return id === 'ta' || id === 'tta' || id === 'tkc';
}

export { sidePanelOk, sidePanel, qsGo, openSim };
export { isComp };
