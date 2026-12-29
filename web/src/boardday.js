/* 📅 BOARD 브랜드/상품 → 일별 성과표 (원제님 2026-12-29) — 가로 = 날짜, 세로 = 브랜드, 칸 = 그날 실 매출
   계산 functions/boardrules.js dayMatrix · 엑셀(xlsbrand.js)도 같은 표를 써요 */
import { esc, md, nn, pk, WD } from './util.js';
import { cache, B, POS, brandMap, UNK, dayProds, card, won, num, isWE } from './boardcore.js';
import { dayMatrix, datesIn } from '../../functions/boardrules.js';

/* 날짜 칸이 아주 많아지면 화면이 무거워져서 최근 것만 (합계는 늘 기간 전체 · 엑셀은 전부) */
var MAXD = 100;
var REST = '· 상품 정보 없음';
/* by = 'brand' | 'cat' */
function dayMat(P, by) {
  return cache('DM|' + by + '|' + P.f + '|' + P.t, function () {
    var BM = brandMap();
    return dayMatrix(
      datesIn(P.f, P.t),
      POS,
      dayProds,
      by === 'cat' ? (n, a) => a[2] || '미분류' : (n) => BM[nn(n)] || UNK,
      REST,
    );
  });
}
/* nz = 이 기간에 판매가 없는 브랜드 수 */
function dayHTML(P, nz) {
  var M = dayMat(P, 'brand'),
    ds = M.ds.slice(-MAXD),
    we = ds.map((d) => (isWE(d) ? ' class="we"' : ''));
  var td = (c, w) => '<td' + w + '>' + (c ? won(c[0]) : '') + '</td>';
  return card(
    '일별 성과표',
    md(P.f) + (P.f === P.t ? '' : ' ~ ' + md(P.t)) + ' · 브랜드별 매출(원)',
    M.rows.length
      ? '<div class="bdday" data-sk="bdday' +
          B.sd2 +
          '" tabindex="0" role="region" aria-label="브랜드별 일별 매출"><table><thead><tr><th>브랜드</th><th>합계</th>' +
          ds
            .map(
              (d, i) =>
                '<th' +
                we[i] +
                '>' +
                +d.slice(5, 7) +
                '/' +
                +d.slice(8) +
                '<small>' +
                WD[pk(d).getDay()] +
                '</small></th>',
            )
            .join('') +
          '</tr><tr class="tot"><th>합계</th><td>' +
          won(M.sum[0]) +
          '</td>' +
          ds.map((d, i) => td(M.tot[d], we[i])).join('') +
          '</tr></thead><tbody>' +
          M.rows
            .map(
              (r) =>
                '<tr><th>' +
                esc(r.k) +
                '</th><td><b>' +
                won(r.t[0]) +
                '</b></td>' +
                ds.map((d, i) => td(r.d[d], we[i])).join('') +
                '</tr>',
            )
            .join('') +
          '</tbody></table></div><p class="small muted">' +
          (M.ds.length > MAXD
            ? '날짜는 최근 ' + MAXD + '일까지 보여요. 합계는 기간 전체이고, 엑셀에는 모든 날짜가 들어가요. '
            : '') +
          '할인이 적용된 실 매출이라 날짜별 합계가 그날 매출과 같아요. 위 성과표의 판매가(정가 × 수량)와는 할인 금액만큼 달라요. 0 = 전액 할인 판매, 빈칸 = 판매 없음' +
          (nz ? ' · 판매가 없는 브랜드 ' + num(nz) + '곳 제외' : '') +
          '</p>'
      : '<p class="muted small">이 기간에는 판매 기록이 없어요.</p>',
  );
}

export { dayMat, dayHTML };
