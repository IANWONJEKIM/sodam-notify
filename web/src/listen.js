/* 🔌 실시간 구독 한 곳 (검수 5단계 2026-12-20, docs/audit-2026-12-20.md 6번)
   listen(열쇠, 쿼리, 받기, 오류, 옵션) = Firestore onSnapshot 을 켜고 열쇠로 기억 · 같은 열쇠로 다시 부르면 예전 구독을 먼저 꺼요
   unlisten(열쇠) · unlistenAll(앞글자) = 끄기 · 로그아웃·계정 바뀜(state.js off)이면 남은 구독을 전부 꺼요
   열쇠 = '기능:무엇' (예: 'cal:crew', 'conv:msgs', 'pp:okr') — 기능을 끌 땐 unlistenAll('cal:')
   받기 안에서 부른 render() 는 모아서 한 번만 그려요 (redraw.js fromData)
   redraw.js(아무것도 안 불러옴) 말고는 다른 모듈을 불러오지 않아요 (state.js 가 이걸 불러요) */
import { fromData } from './redraw.js';
var L = {};
function warn(k) {
  return function (e) {
    console.warn('구독 오류', k, (e && e.code) || e);
  };
}
export function listen(k, q, next, err, opt) {
  unlisten(k);
  next = fromData(next);
  err = fromData(err || warn(k));
  var un = opt ? q.onSnapshot(opt, next, err) : q.onSnapshot(next, err);
  L[k] = un;
  return un;
}
export function unlisten(k) {
  var f = L[k];
  if (!f) return;
  delete L[k];
  try {
    f();
  } catch {}
}
export function unlistenAll(pre) {
  Object.keys(L).forEach(function (k) {
    if (!pre || k.indexOf(pre) === 0) unlisten(k);
  });
}
export function listening(k) {
  return !!L[k];
}
/* 지금 켜진 구독 열쇠 (확인용) */
export function listenKeys() {
  return Object.keys(L).sort();
}
