/* BOARD 엑셀 — 할인 시트 3장: 할인(위 숫자·날짜별) · 할인_브랜드 · 할인_상품 (원제님 2026-12-29) · 줄은 화면(boarddisc.js)과 같은 discRows */
import { discRows, discNote } from './boarddisc.js';
import { XN, DF, dl, xd, wk } from './xlskit.js';

var P2 = '0.00%';
var COL = [
  ['할인 포함 매출', XN.won, 1],
  ['할인액', XN.won],
  ['실 결제', XN.won],
  ['할인율', P2],
];
var nums = (r) => [Math.round(r.g), Math.round(r.g) - Math.round(r.s), Math.round(r.s), r.r];

function discSheet(K, X) {
  var T = X.T,
    U = X.U,
    sum = nums({ g: T.gross, s: T.sales, r: T.discRate }),
    ws = K.mk('할인', [14, 10, 15, 13, 15, 11, 12, 12]);
  K.note('할인', '할인 포함 매출·할인액·실 결제·할인율과 날짜별 할인');
  K.band(ws, '할인');
  K.tiles(ws, [
    { k: '할인 포함 매출', v: T.gross, d: dl(T.gross, U.gross) },
    { k: '할인액', v: T.disc, d: dl(T.disc, U.disc), inv: 1 },
    { k: '실 결제 금액', v: T.sales, d: dl(T.sales, U.sales) },
    {
      k: '할인율',
      v: T.discRate || 0,
      fmt: P2,
      d: T.discRate != null && U.discRate != null ? (T.discRate - U.discRate) * 100 : null,
      df: XN.dlp,
      inv: 1,
    },
  ]);
  K.sec(ws, '날짜별', '할인 포함 매출 − 할인액 = 실 결제');
  K.table(
    ws,
    [['날짜', DF], ['요일']].concat(COL),
    [['합계', ''].concat(sum)].concat(
      discRows(X.P, 'day')
        .reverse()
        .map((r) => [xd(r.k), wk(r.k)].concat(nums(r))),
    ),
  );
  ws = K.mk('할인_브랜드', [6, 28, 15, 13, 15, 11]);
  K.note('할인_브랜드', '브랜드별 할인 포함 매출·할인액·실 결제·할인율');
  K.band(ws, '브랜드별 할인');
  K.sec(ws, '브랜드별', '할인액 큰 순');
  K.table(
    ws,
    [['#'], ['브랜드']].concat(COL),
    [['', '합계'].concat(sum)].concat(discRows(X.P, 'brand').map((r, i) => [i + 1, r.k].concat(nums(r)))),
    { boldCol: 1 },
  );
  note(K, ws, X.P);
  ws = K.mk('할인_상품', [6, 40, 20, 15, 13, 15, 11]);
  K.note('할인_상품', '상품별 할인 포함 매출·할인액·실 결제·할인율');
  K.band(ws, '상품별 할인');
  K.sec(ws, '상품별', '할인액 큰 순');
  K.table(
    ws,
    [['#'], ['상품'], ['브랜드']].concat(COL),
    [['', '합계', ''].concat(sum)].concat(
      discRows(X.P, 'prod').map((r, i) => [i + 1, r.k, r.br || ''].concat(nums(r))),
    ),
    { boldCol: 1, mutCol: 2 },
  );
  note(K, ws, X.P);
}
function note(K, ws, P) {
  K.cell(ws, ws.__r, 1, discNote(P), { sz: 9, col: 'FF6B7280' });
}

export { discSheet };
