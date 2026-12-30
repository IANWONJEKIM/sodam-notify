/* 📦 BOARD 브랜드/상품 → 상품 성과표 (원제님 2026-12-30) — 브랜드 성과표와 같은 모양으로 상품마다 한 줄
   순서 = 판매 수량 기준 · 매출 = 할인 포함(정가 × 수량) · 줄을 누르면 가격·재고 */
import { esc, nn, md } from './util.js';
import { div, prodRows, totQ } from '../../functions/boardrules.js';
import {
  B,
  UNK,
  agg,
  allProds,
  brandMap,
  cache,
  delta,
  foldCard,
  num,
  pct,
  sortRows,
  sortSel,
  wonS,
} from './boardcore.js';
import { ptblHTML } from './boardsales.js';

var STEP = 100,
  FIRST = 30;
/* 상품 줄 {n 이름, c 카테고리, br 브랜드, q 수량, s 매출, q0 비교 기간 수량(없으면 null), zero 판매 없음} · D = brandData */
function prodPerf(P, D) {
  return cache('PP|' + D.cmpOk + '|' + P.f + '|' + P.t + '|' + D.Q.f + '|' + D.Q.t, function () {
    var BM = brandMap(),
      old = {};
    if (D.cmpOk) prodRows(agg(D.Q.f, D.Q.t)).forEach((p) => (old[nn(p.n)] = (old[nn(p.n)] || 0) + p.q));
    return allProds(D.T).map((p) =>
      Object.assign({}, p, { br: BM[nn(p.n)] || UNK, q0: old[nn(p.n)] > 0 ? old[nn(p.n)] : null, zero: !(p.q > 0) }),
    );
  });
}
function body(P, D) {
  var all = prodPerf(P, D),
    tq = totQ(D.T) || 1,
    cats = {};
  all.forEach((p) => p.c && (cats[p.c] = 1));
  var L = sortRows(
      all.filter((p) => !B.ppc || p.c === B.ppc),
      B.pps,
      (p) => p.n,
    ),
    lim = B.ppn || FIRST;
  return (
    '<div class="bsel2"><select class="inp" id="b-ppc' +
    B.sd2 +
    '" aria-label="상품 카테고리"><option value="">전체 카테고리</option>' +
    Object.keys(cats)
      .sort()
      .map((c) => '<option' + (c === B.ppc ? ' selected' : '') + '>' + esc(c) + '</option>')
      .join('') +
    '</select>' +
    sortSel('b-pps', B.pps) +
    '</div><div class="brows bprows">' +
    L.slice(0, lim)
      .map(function (p, i) {
        var op = B.bpo === p.n;
        return (
          '<button class="brow tap' +
          (op ? ' open' : '') +
          (p.zero ? ' off' : '') +
          '" data-act="bpo" data-v="' +
          esc(p.n) +
          '" aria-expanded="' +
          op +
          '"><span class="rk">' +
          (i + 1) +
          '</span><span class="nm">' +
          esc(p.n) +
          (p.zero ? ' <span class="pill warn">판매 없음</span>' : '') +
          '</span><span class="muted small w">' +
          esc(p.br) +
          ' · ' +
          pct(div(p.q, tq), 1) +
          ' · 매출 ' +
          wonS(p.s) +
          '원</span><b>' +
          num(p.q) +
          '개</b><span class="dl">' +
          (p.q0 ? delta(p.q, p.q0, 1) : '<span class="bd flat">' + (D.cmpOk && !p.zero ? '새로' : '—') + '</span>') +
          '</span></button>' +
          (op
            ? '<div><p class="bpwho small muted">' +
              esc(p.br) +
              (p.c ? ' · ' + esc(p.c) : '') +
              '</p>' +
              ptblHTML([p], 1) +
              '</div>'
            : '')
        );
      })
      .join('') +
    '</div>' +
    (L.length > lim
      ? '<button class="btn sm ghost bmore" data-act="bppn" data-v="' +
        (lim < STEP ? STEP : lim + STEP) +
        '">더 보기 (' +
        num(lim) +
        ' / ' +
        num(L.length) +
        '개)</button>'
      : lim > FIRST && L.length > FIRST
        ? '<button class="btn sm ghost bmore" data-act="bppn" data-v="0">' + FIRST + '개만 보기</button>'
        : '') +
    '<p class="small muted">숫자는 판매 수량(전액 할인 포함), 매출 = 할인 포함(정가 × 수량). 줄을 누르면 가격과 지금 재고가 보여요. 상품 DB에 있지만 이 기간 판매가 없는 상품도 0개로 추가했어요.</p>'
  );
}
function prodCard(P, D) {
  return foldCard('prod', '상품 성과표', md(P.f) + ' ~ ' + md(P.t) + ' · 판매 수량', () => body(P, D));
}

export { prodCard };
