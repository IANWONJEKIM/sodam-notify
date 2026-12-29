/* 🏷 BOARD 할인 (원제님 2026-12-29) — 할인 포함 매출 · 할인액 · 실 결제 · 할인율을 날짜별로
   할인은 결제 한 건에 적용돼서 함께 산 상품 중 어느 것의 할인인지 알 수 없어요 → 브랜드별·상품별은 만들지 않아요 (원제님 2026-12-29)
   네 가지는 늘 '할인 포함 − 할인액 = 실 결제' · 표를 더하면 위 숫자와 같아요 · 엑셀(xlsdisc.js)도 discRows 를 써요 */
import { pk, WD } from './util.js';
import { B, POS, agg, prevOf, prevSum, liveDay, tile, delta, card, won, pct, isWE } from './boardcore.js';
import { grossOf, datesIn } from '../../functions/boardrules.js';

var LIM = 50;
function row(k, g, s) {
  return { k: k, g: g, d: g - s, s: s, r: g > 0 ? (g - s) / g : null };
}
/* 줄 {k 날짜, g 할인 포함, d 할인액, s 실 결제, r 할인율} · 최근부터 */
function discRows(P) {
  return datesIn(P.f, P.t)
    .filter((d) => POS[d])
    .reverse()
    .map((d) => row(d, grossOf(POS[d]), POS[d].sales || 0));
}
function discHTML(P) {
  var T = agg(P.f, P.t),
    Q = prevOf(P),
    U = prevSum(P, Q),
    pay = U.gross == null || U.disc == null ? null : U.gross - U.disc,
    L = discRows(P),
    all = B.dkAll ? L : L.slice(0, LIM);
  var line = (n, x, cls) =>
    '<tr' +
    (cls ? ' class="' + cls + '"' : '') +
    '><th' +
    (!cls && isWE(x.k) ? ' class="we"' : '') +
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
      '날짜별 할인',
      '',
      '<div class="bdisc">' +
        (L.length
          ? '<div class="bdday" data-sk="bdiscday" tabindex="0" role="region" aria-label="날짜별 할인"><table class="fit"><thead><tr><th>날짜</th><th>할인 포함</th><th>할인액</th><th>실 결제</th><th>할인율</th></tr>' +
            line('합계', row('', T.gross, T.sales), 'tot') +
            '</thead><tbody>' +
            all
              .map((x) =>
                line(+x.k.slice(5, 7) + '/' + +x.k.slice(8) + '<small>' + WD[pk(x.k).getDay()] + '</small>', x),
              )
              .join('') +
            '</tbody></table></div>' +
            (L.length > LIM
              ? '<button class="btn sm ghost bmore" data-act="bdkall">' +
                (B.dkAll ? LIM + '줄만 보기' : '전체 ' + L.length + '줄 보기') +
                '</button>'
              : '')
          : '<p class="muted small">이 기간에는 판매 기록이 없어요.</p>') +
        '</div>',
    )
  );
}

export { discHTML, discRows };
