/* 탭 숫자 배지 (STOCK · VMD) — 확인해야 할 것만 가볍게 세요 (탭을 열지 않아도)
   STOCK = 발주 요청(대기, 발주 담당만) + 입고·검수(검수 전·완료 대기·이슈) + 작업(DP 정리 전)  ← 왼쪽 메뉴 숫자와 같은 기준
   VMD   = DP 요청 중 진열 대기
   전체 목록을 받지 않고 상태로 거른 문서만 구독해요 (읽기 비용) */
import { S, UN, isAdmin } from './state.js';
import { dcol } from './store.js';
import { render } from './ui/render.js';

var B = { req: 0, rcv: 0, work: 0, dp: 0 };
var T = null;
function soon() {
  clearTimeout(T);
  T = setTimeout(render, 150);
}
function orderer() {
  return isAdmin() || !!(S.me && (S.me.teams || []).indexOf('MD') >= 0);
}
function startBadges() {
  var CU = [],
    on = function (q, f) {
      CU.push(q.onSnapshot(f, function () {}));
    };
  if (orderer())
    /* 발주 담당이 할 일 = 아직 발주 안 된 요청 전부(확인 전·확인함) · 발주 목록의 '진행 중'과 같은 기준 */
    on(dcol('oreq').where('st', 'in', ['open', 'checked']), function (s) {
      B.req = s.size;
      soon();
    });
  on(dcol('po').where('st', 'in', ['open', 'checking', 'wait', 'issue']), function (s) {
    B.rcv = s.size;
    soon();
  });
  /* 입고 완료 중 DP 정리가 안 된 것 (최근 것만) */
  on(dcol('po').where('st', '==', 'done').orderBy('at', 'desc').limit(80), function (s) {
    B.work = s.docs.filter(function (d) {
      var t = d.data().tasks;
      return !(t && t.dp);
    }).length;
    soon();
  });
  on(dcol('dpreq').where('st', '==', 'open'), function (s) {
    B.dp = s.size;
    soon();
  });
  UN.push(function () {
    CU.forEach(function (f) {
      try {
        f();
      } catch {}
    });
    B = { req: 0, rcv: 0, work: 0, dp: 0 };
  });
}
function toolBadges() {
  return { stock: B.req + B.rcv + B.work, vmd: B.dp };
}
function badgeN() {
  return Object.assign({}, B);
}
export { startBadges, toolBadges, badgeN };
