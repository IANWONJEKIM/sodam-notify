/* 🧰 매장 도구 탭(OPS·VMD·BOARD·관리자)의 본문과 왼쪽 메뉴 (tabs.js·layout.js 에서 옮김)
   큰 화면 파일들은 여기서만 이어요 → 탭 줄(tabs.js)과 대화 화면(layout.js)은 도구 화면을 몰라도 돼요 */
import { adminSide, adminTabHTML } from '../admintab.js';
import { stockSide, stockHTML } from '../stock.js';
import { vmdSide, vmdHTML } from '../vmd.js';
import { boardSide, boardHTML } from '../board.js';
import { infoBtn, infoBox } from '../tabinfo.js';
import { narrow, S } from '../state.js';
import { botHTML } from './tabs.js';
import { ic } from './icons.js';

/* 매장 도구 탭(STOCK·VMD·BOARD) 왼쪽 메뉴: 홈·활동과 같은 자리 */
var TOOLN = { stock: 'OPS', vmd: 'VMD', board: 'BOARD', admin: '관리자' };
function toolList(t) {
  return t === 'stock' ? stockSide() : t === 'vmd' ? vmdSide() : t === 'admin' ? adminSide() : boardSide();
}
/* 휴대폰: 매장 도구 화면 맨 위의 칸 이동 칩 (메뉴 목록을 거치지 않고 바로 내용 · 플로우처럼) */
function toolChipsHTML(t) {
  var list = toolList(t);
  /* ⓘ 는 칩 줄 밖 오른쪽에 붙여 둬요 (칩을 옆으로 밀어도 늘 보이게) */
  return (
    '<div class="tchipwrap"><nav class="tchipbar" aria-label="' +
    TOOLN[t] +
    ' 메뉴">' +
    list +
    '</nav>' +
    infoBtn(t) +
    '</div>' +
    infoBox(t)
  );
}
function toolSideHTML(t) {
  var ws =
      '<div class="ws"><img src="sodam-192.png" alt=""><b>' +
      TOOLN[t] +
      '</b><span class="sp"></span>' +
      infoBtn(t) +
      '</div>' +
      infoBox(t),
    foot = narrow() ? botHTML() : '',
    list = toolList(t);
  return ws + '<div class="slist">' + list + '</div>' + foot;
}
/* 매장 도구 탭 (목록 없이 화면 전체를 써요) */
var TOOLS = {
  stock: ['OPS', ic('box'), '상품·발주·입고/검수·정산'],
  vmd: ['VMD', ic('layout'), '워크툴의 VMD(진열 기록·요청·효과 보기)를 옮겨 올 자리예요.'],
  board: ['BOARD', ic('chart'), '매출·KPI 성과'],
  admin: ['관리자', ic('shield'), '관리'],
};
function isTool(t) {
  return !!TOOLS[t || S.tab];
}
function toolHTML(t) {
  if (t === 'stock') return stockHTML();
  if (t === 'vmd') return vmdHTML();
  if (t === 'board') return boardHTML();
  if (t === 'admin') return adminTabHTML();
  var x = TOOLS[t];
  return (
    '<div class="top"><h2>' +
    x[1] +
    ' ' +
    x[0] +
    '</h2></div><div class="page"><div class="card"><h3>준비 중이에요</h3><p class="muted" style="margin:0">' +
    x[2] +
    '</p><p class="small muted" style="margin:0">지금은 쓰던 아티팩트를 그대로 써 주세요. 옮겨 오면 여기서 바로 열려요.</p></div></div>'
  );
}
export { toolSideHTML, toolChipsHTML, isTool, toolHTML };
