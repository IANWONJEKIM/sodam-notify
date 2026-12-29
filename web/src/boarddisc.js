/* 🏷 BOARD 할인 (원제님 2026-12-29) — 할인 포함 매출 · 할인액 · 실 결제 · 할인율을 날짜별·브랜드별·상품별로
   네 가지는 늘 '할인 포함 − 할인액 = 실 결제' · 표를 더하면 위 숫자와 같아요 · 엑셀(xlsdisc.js)도 discRows 를 써요 */
import { esc, nn, pk, WD } from './util.js';
import {
  B,
  POS,
  agg,
  prevOf,
  prevSum,
  liveDay,
  tile,
  delta,
  card,
  seg,
  won,
  pct,
  brandMap,
  isWE,
} from './boardcore.js';
import { grossOf } from '../../functions/boardrules.js';
import { REST, dayMat, gapTxt } from './boardday.js';

var LIM = 50;
var BY = [
  ['day', '날짜별'],
  ['brand', '브랜드별'],
  ['prod', '상품별'],
];
function row(k, g, s, x) {
  return Object.assign({ k: k, g: g, d: g - s, s: s, r: g > 0 ? (g - s) / g : null }, x);
}
/* 줄 {k 이름, g 할인 포함, d 할인액, s 실 결제, r 할인율} · 날짜별 = 최근부터, 나머지 = 할인액 큰 순(기록 차이는 맨 아래) */
function discRows(P, by) {
  if (by === 'day')
    return dayMat(P, 'brand')
      .ds.slice()
      .reverse()
      .map((d) => row(d, grossOf(POS[d]), POS[d].sales || 0));
  var BM = by === 'prod' ? brandMap() : null;
  return dayMat(P, by)
    .rows.map((r) => row(r.k, r.t[2], r.t[0], BM && r.k !== REST ? { br: BM[nn(r.k)] || '' } : {}))
    .sort((a, b) => (a.k === REST) - (b.k === REST) || b.d - a.d || b.g - a.g);
}
/* 예전 기록이 들어 있는 기간인가 */
function hasOld(P) {
  return dayMat(P, 'brand').ds.some((d) => POS[d].old);
}
/* 상품·브랜드 숫자 안내 (화면·엑셀) */
function discNote(P) {
  return (
    '주문 전체에 적용된 할인은 상품 금액 비율로 나눠서, 브랜드별·상품별 할인액은 어림값일 수 있어요.' +
    (hasOld(P) ? ' 11/3까지의 예전 기록은 일부 상품 가격을 추정했어요.' + gapTxt(P, 1) : '')
  );
}
function discHTML(P) {
  var T = agg(P.f, P.t),
    Q = prevOf(P),
    U = prevSum(P, Q),
    pay = U.gross == null || U.disc == null ? null : U.gross - U.disc,
    by = B.dk,
    L = discRows(P, by),
    all = B.dkAll ? L : L.slice(0, LIM);
  var line = (n, x, cls) =>
    '<tr' +
    (cls ? ' class="' + cls + '"' : '') +
    '><th' +
    (by === 'day' && !cls && isWE(x.k) ? ' class="we"' : '') +
    '>' +
    n +
    '</th><td>' +
    won(x.g) +
    '</td><td>' +
    (x.d ? '<b>' + won(x.d) + '</b>' : '0') +
    '</td><td>' +
    won(x.s) +
    '</td><td>' +
    pct(x.r, 1) +
    '</td></tr>';
  return (
    '<div class="btiles">' +
    tile('할인 포함 매출', won(T.gross), '원', delta(T.gross, U.gross, 1), 'main') +
    tile('할인액', won(T.disc), '원', delta(T.disc, U.disc, -1)) +
    tile('실 결제 금액', won(T.sales), '원', delta(T.sales, pay, 1)) +
    tile('할인율', pct(T.discRate, 2), '', delta(T.discRate, U.discRate, -1, true)) +
    '</div><p class="small muted">할인 포함 매출 − 할인액 = 실 결제 금액 · ' +
    Q.lbl +
    (liveDay(P) ? ' 같은 시각까지와 비교 (어림) · 할인액과 실 결제는 마감 뒤 비교</p>' : '과 비교</p>') +
    card(
      '할인 상세',
      '',
      '<div class="bdisc">' +
        (L.length
          ? '<div class="bdday" data-sk="bdisc' +
            by +
            '" tabindex="0" role="region" aria-label="할인 상세"><table class="fit"><thead><tr><th>' +
            { day: '날짜', brand: '브랜드', prod: '상품' }[by] +
            '</th><th>할인 포함</th><th>할인액</th><th>실 결제</th><th>할인율</th></tr>' +
            line('합계', row('', T.gross, T.sales), 'tot') +
            '</thead><tbody>' +
            all
              .map((x) =>
                line(
                  by === 'day'
                    ? +x.k.slice(5, 7) + '/' + +x.k.slice(8) + '<small>' + WD[pk(x.k).getDay()] + '</small>'
                    : esc(x.k),
                  x,
                ),
              )
              .join('') +
            '</tbody></table></div>' +
            (L.length > LIM
              ? '<button class="btn sm ghost bmore" data-act="bdkall">' +
                (B.dkAll ? LIM + '줄만 보기' : '전체 ' + L.length + '줄 보기') +
                '</button>'
              : '')
          : '<p class="muted small">이 기간에는 판매 기록이 없어요.</p>') +
        (by === 'day' ? '' : '<p class="small muted">할인액 큰 순 · ' + discNote(P) + '</p>') +
        '</div>',
      seg('bdk', by, BY),
    )
  );
}

export { discHTML, discRows, discNote };
