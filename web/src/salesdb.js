/* 매출 하루 기록(sales/{날짜}) 을 앱에서 한 곳에서만 불러와요 (2026-12-10 정리)
   BOARD·OPS·VMD·PEOPLE·상품 이름 연결이 같이 써요 → 같은 숫자를 탭마다 따로 읽지 않아요 (원제님: 숫자 엉킴 막기)
   - needSales(from, cb): 그 날부터 필요해요 · 여러 곳이 부르면 가장 이른 날부터 구독 하나만 · 바뀌면 cb 를 불러요
   - salesDays(): {날짜: 하루 기록} (같은 객체가 계속 바뀌어요 · 계정을 바꾸면 새 객체)
   - 옛 이름 매출 합치기는 stock.js fixProds 한 가지로만 (BOARD·OPS·VMD 같음) */
import { firebase } from './firebase.js';
import { UN } from './state.js';
import { dcol } from './store.js';
import { listen, unlisten, listening } from './listen.js';

var D = {},
  FROM = null,
  VER = 0,
  READY = false,
  L = [];

function sub() {
  if (!listening('sales')) UN.push(stopSales);
  var q = dcol('sales');
  if (FROM) q = q.where(firebase.firestore.FieldPath.documentId(), '>=', FROM);
  READY = false;
  listen(
    'sales',
    q,
    function (s) {
      s.docChanges().forEach(function (c) {
        if (c.type === 'removed') delete D[c.doc.id];
        else D[c.doc.id] = c.doc.data();
      });
      READY = true;
      VER++;
      L.slice().forEach(function (f) {
        try {
          f();
        } catch (e) {
          console.error(e);
        }
      });
    },
    function () {},
  );
}
/* from '' = 처음부터 전부 (BOARD) */
function needSales(from, cb) {
  from = from || '';
  if (cb && L.indexOf(cb) < 0) L.push(cb);
  if (FROM !== null && FROM <= from) return;
  FROM = from;
  sub();
}
function stopSales() {
  unlisten('sales');
  D = {};
  FROM = null;
  READY = false;
  VER++;
  L = [];
}
function salesDays() {
  return D;
}
/* 그 날부터 다 받았는지 (구독이 더 이른 날부터면 받은 것) */
function salesReady(from) {
  return READY && FROM !== null && FROM <= (from || '');
}
function salesVer() {
  return VER;
}
export { needSales, salesDays, salesReady, salesVer };
