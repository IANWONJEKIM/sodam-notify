/* 📅 BOARD 브랜드/상품 → 일별 성과표 (원제님 2026-12-29) — 가로 = 날짜, 세로 = 브랜드, 칸 = 그날 매출(할인 포함)
   계산 functions/boardrules.js dayMatrix · 엑셀(xlsbrand.js)도 같은 표를 써요 */
import { esc, md, nn, pk, WD } from './util.js';
import { cache, B, POS, brandMap, UNK, dayProds, card, won, num, isWE } from './boardcore.js';
import { dayMatrix, datesIn } from '../../functions/boardrules.js';

/* 날짜 칸이 아주 많아지면 화면이 무거워져서 최근 것만 (합계는 늘 기간 전체 · 엑셀은 전부) */
var MAXD = 100;
/* 상품 합계와 그날 매출의 차이 (예전 기록은 상품 가격을 추정해서) */
var REST = '· 기록 차이';
/* by = 'brand' | 'cat' | 'prod' */
function dayMat(P, by) {
  return cache('DM|' + by + '|' + P.f + '|' + P.t, function () {
    var BM = brandMap();
    return dayMatrix(
      datesIn(P.f, P.t),
      POS,
      dayProds,
      by === 'prod' ? (n) => n : by === 'cat' ? (n, a) => a[2] || '미분류' : (n) => BM[nn(n)] || UNK,
      REST,
    );
  });
}
/* nz = 이 기간에 판매가 없는 브랜드 수 */
function dayHTML(P, nz) {
  var M = dayMat(P, 'brand'),
    ds = M.ds.slice(-MAXD),
    we = ds.map((d) => (isWE(d) ? ' class="we"' : ''));
  var td = (c, w) => '<td' + w + '>' + (c ? won(c[2]) : '') + '</td>';
  return card(
    '일별 성과표',
    md(P.f) + (P.f === P.t ? '' : ' ~ ' + md(P.t)) + ' · 브랜드별 매출(할인 포함)',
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
          won(M.sum[2]) +
          '</td>' +
          ds.map((d, i) => td(M.tot[d], we[i])).join('') +
          '</tr></thead><tbody>' +
          M.rows
            .map(
              (r) =>
                '<tr><th>' +
                esc(r.k) +
                '</th><td><b>' +
                won(r.t[2]) +
                '</b></td>' +
                ds.map((d, i) => td(r.d[d], we[i])).join('') +
                '</tr>',
            )
            .join('') +
          '</tbody></table></div><p class="small muted">' +
          (M.ds.length > MAXD
            ? '날짜는 최근 ' + MAXD + '일까지 보여요. 합계는 기간 전체이고, 엑셀에는 모든 날짜가 들어가요. '
            : '') +
          '빈칸 = 판매 없음' +
          (nz ? ' · 판매가 없는 브랜드 ' + num(nz) + '곳 제외' : '') +
          gapTxt(P) +
          '</p>'
      : '<p class="muted small">이 기간에는 판매 기록이 없어요.</p>',
  );
}

/* 예전 기록 차이 안내 (있을 때만) */
function gapTxt(P, short) {
  var r = dayMat(P, 'brand').rows.filter((x) => x.k === REST)[0];
  if (!r) return '';
  var ds = Object.keys(r.d);
  return (
    (short ? ' ' : ' · ') +
    md(ds[0]) +
    (ds.length > 1 ? ' 등 ' + ds.length + '일' : '') +
    (short ? '은 상품 합계와 매출이 ' : '은 상품 가격을 추정한 예전 기록이라 상품 합계와 매출이 ') +
    won(Math.abs(r.t[2])) +
    '원 달라요. 차이는 ‘기록 차이’ 줄에 있어요.'
  );
}

export { REST, dayMat, dayHTML, gapTxt };
