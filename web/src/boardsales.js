/* 💰 BOARD 매출·상품 (board.js 에서 나눔) — 매출 분석 · 기간 비교 · 상품 표 · 찾기 */
import { esc, addD, WD, nn } from './util.js';
import {
  B,
  POS,
  num,
  TODAY,
  won,
  wonS,
  dmax,
  card,
  seg,
  firstDay,
  wkStart,
  groups,
  gLabel,
  cmpSum,
  delta,
  agg,
  liveDay,
  pct,
  prevOf,
  tile,
  hbars,
  prevSum,
  cache,
  priceMap,
  period,
  brandMap,
  invZero,
  STO,
  sortRows,
  sortSel,
} from './boardcore.js';
import { div, totS, prodRows, catRows, totQ } from '../../functions/boardrules.js';
import { hourCard } from './boardhome.js';
import { invItems } from './invdb.js';

function cmpHTML() {
  var lv = B.cmpv,
    U = { m: '월', w: '주', d: '일' }[lv],
    gs = groups(lv).slice(0, lv === 'd' ? 14 : 12),
    td = TODAY(),
    yd = addD(td, -1),
    first = firstDay();
  var cur = lv === 'm' ? td.slice(0, 7) : lv === 'w' ? wkStart(td) : td;
  var rows = gs.map(function (g, i) {
    var live = g.k === cur,
      A = cmpSum(g.ds),
      pg = gs[i + 1],
      P = null,
      note = '';
    if (lv === 'd') {
      pg = null;
      for (var j = i + 1; j < gs.length; j++)
        if (POS[gs[j].k] && POS[gs[j].k].sales > 0) {
          pg = gs[j];
          break;
        }
      if (live) pg = null;
    }
    if (pg && pg.ds[0] < first) pg = null;
    if (pg) {
      if (live && lv !== 'd') {
        var past = g.ds.filter((d) => d <= yd),
          n = past.length;
        A.cmp = cmpSum(past).s;
        P = n ? cmpSum(pg.ds.slice(0, n)).s : null;
        note = n ? '어제까지 ' + n + '일' : '';
      } else {
        A.cmp = A.s;
        var pc = cmpSum(pg.ds);
        P = lv === 'd' || pc.n >= A.n * 0.5 ? pc.s : null;
      }
    }
    return { g: g, live: live, A: A, P: P, note: note };
  });
  var ch = rows.slice().reverse(),
    mx = dmax(ch.map((r) => r.A.s)) || 1;
  return card(
    '기간별 매출',
    '',
    '<div class="bcbars">' +
      ch
        .map(
          (r) =>
            '<div class="cb' +
            (r.live ? ' live' : '') +
            '"><span class="v">' +
            (r.A.s ? wonS(r.A.s) : '') +
            '</span><i style="height:' +
            ((r.A.s / mx) * 100).toFixed(1) +
            '%"></i><span class="l">' +
            esc(gLabel(lv, r.g.k).replace(/\(.\)/, '')) +
            '</span></div>',
        )
        .join('') +
      '</div>' +
      '<div class="brows gx"><div class="brow bh"><span class="nm"></span><span class="w"></span><b>실 매출</b><span class="gr">할인 포함</span><span class="dl"></span></div>' +
      rows
        .map(
          (r) =>
            '<div class="brow' +
            (r.live ? ' now' : '') +
            '"><span class="nm">' +
            gLabel(lv, r.g.k) +
            (r.live ? ' <span class="muted small">진행 중' + (r.note ? ' · ' + r.note : '') + '</span>' : '') +
            '</span><span class="muted small w">' +
            (r.A.o ? num(r.A.o) + '건 · 객단가 ' + wonS(r.A.s / r.A.o) : '') +
            '</span><b>' +
            (r.A.n ? won(r.A.s) : '—') +
            '</b><span class="gr">' +
            (r.A.n ? won(r.A.g) : '') +
            '</span><span class="dl">' +
            (r.A.n && r.P != null ? delta(r.A.cmp, r.P, 1) : '') +
            '</span></div>',
        )
        .join('') +
      '</div><p class="small muted">할인 포함 = 할인 전 금액(실 매출 + 할인액) · 증감 = 실 매출의 직전 ' +
      U +
      ' 대비' +
      (lv === 'd' ? '(직전 영업일)' : ' · 진행 중인 기간은 어제까지를 직전 기간 같은 날수와 비교') +
      '</p>',
    seg('bcmpv', lv, [
      ['m', '월'],
      ['w', '주'],
      ['d', '일'],
    ]),
  );
}
function salesHTML(P) {
  var T = agg(P.f, P.t),
    Q = prevOf(P),
    U = prevSum(P, Q),
    h =
      '<div class="btiles">' +
      tile('매출', won(T.sales), '원', delta(T.sales, U.sales, 1), 'main') +
      /* 할인 포함 매출 = 할인 전 금액 (원제님 2026-12-05: 매출 칸을 반으로 나눠서) */
      tile('할인 포함 매출', won(T.gross), '원', delta(T.gross, U.gross, 1)) +
      tile('객단가', won(T.aov), '원', delta(T.aov, U.aov, 1)) +
      tile('할인율', pct(T.discRate, 2), '', delta(T.discRate, U.discRate, -1, true)) +
      '</div><p class="small muted">' +
      Q.lbl +
      (liveDay(P) ? ' 같은 시각까지와 비교 (어림) · 할인 포함 매출은 마감 뒤 비교</p>' : '과 비교</p>');
  if (P.f === P.t) h += hourCard(P.f);
  h += cmpHTML();
  var wdO = [1, 2, 3, 4, 5, 6, 0].filter((w) => T.wd[w]);
  if (P.f !== P.t)
    h += card(
      '요일별 일평균 매출',
      '마감된 날',
      hbars(
        wdO.map((w) => ({
          n: WD[w] + ' (' + T.wd[w].n + '일)',
          v: T.wd[w].sales / T.wd[w].n,
          lab: wonS(T.wd[w].sales / T.wd[w].n) + '원',
          sub: '객단가 ' + wonS(div(T.wd[w].sales, T.wd[w].orders)),
        })),
      ),
    );
  var hk = Object.keys(T.hours)
    .filter((x) => x !== '?')
    .map(Number)
    .sort((a, b) => a - b);
  if (hk.length && P.f !== P.t) {
    var hs = hk[0],
      he = hk[hk.length - 1],
      mx = 0,
      g = '<span></span>';
    wdO.forEach(function (w) {
      for (var x = hs; x <= he; x++) {
        var c = T.hw[w + '|' + x];
        if (c && c[0] / T.wd[w].n > mx) mx = c[0] / T.wd[w].n;
      }
    });
    for (var x = hs; x <= he; x++) g += '<span>' + x + '</span>';
    wdO.forEach(function (w) {
      g += '<span>' + WD[w] + '</span>';
      for (var x2 = hs; x2 <= he; x2++) {
        var c2 = T.hw[w + '|' + x2],
          v2 = c2 ? c2[0] / T.wd[w].n : 0,
          k = w + '|' + x2;
        g +=
          '<button class="hc' +
          (B.hsel === k ? ' on' : '') +
          '" data-act="bheat" data-v="' +
          k +
          '" aria-label="' +
          WD[w] +
          ' ' +
          x2 +
          '시" style="--a:' +
          (v2 && mx ? Math.round(12 + (88 * v2) / mx) : 0) +
          '%"></button>';
      }
    });
    var hp = B.hsel ? B.hsel.split('|') : null,
      hc = hp && T.wd[hp[0]] ? T.hw[B.hsel] : null;
    h += card(
      '요일 × 시간대',
      '진할수록 매출이 커요',
      '<div class="bheat" style="--hc:' +
        (he - hs + 1) +
        '">' +
        g +
        '</div><p class="bsel small">' +
        (hp && T.wd[hp[0]]
          ? '<b>' +
            WD[hp[0]] +
            '요일 ' +
            hp[1] +
            '시대</b> · 일평균 ' +
            won(hc ? hc[0] / T.wd[hp[0]].n : 0) +
            '원 · ' +
            (hc ? hc[1] : 0) +
            '건'
          : '칸을 누르면 값이 보여요') +
        '</p>',
    );
  }
  var bk = ['1만 미만', '1~3만', '3~5만', '5~10만', '10~20만', '20만 이상'],
    bt = T.aovb.reduce((a, b) => a + b, 0);
  h += card(
    '구매 금액대',
    '구매 ' + num(T.orders) + '건',
    bt
      ? hbars(T.aovb.map((v, i) => ({ n: bk[i], v: v, lab: num(v) + '건', sub: pct(div(v, bt), 0) })))
      : '<p class="muted small">이 기간 기록에는 금액대가 없어요.</p>',
  );
  h += card(
    '할인·취소',
    '',
    '<div class="brows"><div class="brow"><span class="nm">할인</span><span class="muted small w">할인 전 ' +
      wonS(T.gross) +
      '원 중</span><b>' +
      won(T.disc) +
      '원</b><span class="dl">' +
      pct(T.discRate, 2) +
      '</span></div>' +
      '<div class="brow"><span class="nm">취소</span><span class="muted small w">' +
      won(T.cancelAmt) +
      '원</span><b>' +
      num(T.cancelN) +
      '건</b><span class="dl">' +
      pct(T.cancelRate, 2) +
      '</span></div>' +
      (T.internal.n
        ? '<div class="brow"><span class="nm">매출 아닌 출고</span><span class="muted small w">소담이츠 재고이동·폐기 · 정가 ' +
          wonS(T.internal.v) +
          '원</span><b>' +
          num(T.internal.n) +
          '건</b><span class="dl">' +
          num(T.internal.q) +
          '개</span></div>'
        : '') +
      '</div>',
  );
  return h;
}
/* 지금 재고 (상품 이름 → 재고 목록 줄) · 브랜드 성과표 상품 표의 '재고' 칸 (원제님 2026-12-15) */
function stockMap() {
  return cache('SKM', function () {
    var M = {};
    (invItems() || []).forEach((it) => (M[it.nn || nn(it.n)] = it));
    return M;
  });
}
function stockCell(n) {
  var it = stockMap()[nn(n)];
  if (!it) return '<span class="muted">—</span>';
  if (!it.m) return '<span class="muted">관리 안 함</span>';
  var q = +it.q || 0;
  return q <= 0 ? '<b class="neg">' + num(q) + '개</b>' : num(q) + '개';
}
/* 상품 표 (상품명 · 가격(한 개 정가) · 판매량 · 총판매액 · 지금 재고) — 브랜드 성과표 펼침·상품 찾기가 같이 써요 */
function ptblHTML(all, max) {
  var PM = priceMap();
  return (
    '<div class="bptbl"><table><thead><tr><th>상품명</th><th>가격</th><th>판매량</th><th>총판매액</th><th>재고</th></tr></thead><tbody>' +
    all
      .slice(0, max)
      .map(function (p) {
        var u = p.q > 0 && p.s > 0 ? p.s / p.q : PM[nn(p.n)];
        return (
          '<tr' +
          (p.q ? '' : ' class="off"') +
          '><td>' +
          esc(p.n) +
          '</td><td>' +
          (u ? won(u) + '원' : '—') +
          '</td><td>' +
          (p.q ? '<b>' + num(p.q) + '개</b>' : '판매 없음') +
          '</td><td>' +
          (p.s ? won(p.s) + '원' : '—') +
          '</td><td>' +
          stockCell(p.n) +
          '</td></tr>'
        );
      })
      .join('') +
    '</tbody></table>' +
    (all.length > max ? '<p class="muted small">외 ' + (all.length - max) + '개</p>' : '') +
    '</div>'
  );
}
/* 상품 줄: q 수량 · s 판매가 · pay 결제 금액(참고) */

/* 카테고리 줄 (상품에서 모아요 · 수량·판매가) */

/* 상품 판매가 합계 = 할인 포함 매출 (0원 주문 포함, 하루 요약 pv 4 · 검산 · 원제님 2026-12-10) */

function sumLine(T) {
  var s = Math.round(totS(T)),
    x = s - Math.round(T.gross);
  return (
    '<p class="small muted">판매가 합계 ' +
    won(s) +
    '원' +
    (Math.abs(x) <= 2
      ? ' = 할인 포함 매출 (전액 할인 주문 포함)'
      : ' · 할인 포함 매출 ' + won(T.gross) + '원과 ' + won(Math.abs(x)) + '원 차이 (BOARD 검산에서 날짜별로 확인)') +
    '</p>'
  );
}
function searchRes() {
  var P = period(),
    T = agg(P.f, P.t),
    toks = B.psq.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!toks.length)
    return '<p class="small muted">브랜드·상품 이름 일부를 넣으면 선택한 기간의 상품별 판매량·총판매액과 지금 재고가 나와요.</p>';
  var BM = brandMap(),
    hit = (x) =>
      toks.every(
        (t) =>
          String(x || '')
            .toLowerCase()
            .indexOf(t) >= 0,
      );
  var seen = {},
    L = prodRows(T).filter((p) => hit(p.n + ' ' + (BM[nn(p.n)] || '')));
  L.forEach((p) => (seen[nn(p.n)] = 1));
  invZero().forEach(function (it) {
    var k = it.nn || nn(it.n);
    if (seen[k] || !hit(it.n + ' ' + (it.br || ''))) return;
    seen[k] = 1;
    L.push({ n: it.n, s: 0, q: 0, c: it.c || '', zero: 1 });
  });
  L.sort((a, b) => b.q - a.q || b.s - a.s || a.n.localeCompare(b.n, 'ko'));
  if (!L.length) return '<p class="small muted">일치하는 브랜드·상품이 없어요. 이름 일부만 넣어 보세요.</p>';
  var sold = L.filter((p) => !p.zero).length;
  return (
    '<p class="small"><b>' +
    L.length +
    '개</b> 중 ' +
    sold +
    '개 판매 · ' +
    num(L.reduce((a, x) => a + x.q, 0)) +
    '개 · 총판매액 ' +
    won(L.reduce((a, x) => a + x.s, 0)) +
    '원</p>' +
    ptblHTML(L, 60) +
    (L.length > 60 ? '<p class="small muted">이름을 더 넣어 좁혀 주세요.</p>' : '')
  );
}
function prodHTML(P) {
  var T = agg(P.f, P.t),
    Q = prevOf(P),
    U = agg(Q.f, Q.t),
    h = '';
  /* 카테고리만 (원제님 2026-12-16: 상품 찾기는 브랜드/상품으로) · 안 팔린 카테고리(상품 DB)도 0으로 */
  var inv = invZero(),
    cats = catRows(T),
    C0 = catRows(U),
    tq = totQ(T) || 1;
  Object.values(cats).forEach((x) => (x.pq = !liveDay(P) && C0[x.c] ? C0[x.c].q : null));
  inv.forEach((it) => it.c && !cats[it.c] && (cats[it.c] = { c: it.c, s: 0, q: 0, pq: C0[it.c] ? C0[it.c].q : null }));
  Object.values(cats).forEach((x) => (x.zero = !(x.q > 0)));
  var CL = sortRows(Object.values(cats), B.prs, (x) => x.c);
  h += card(
    '카테고리',
    '판매 수량' + (liveDay(P) ? ' · 영업 중이라 증감은 마감 뒤에' : ' · 증감은 ' + Q.lbl + ' 대비'),
    '<div class="brows">' +
      CL.map(
        (x) =>
          '<div class="brow' +
          (x.zero ? ' off' : '') +
          '"><span class="nm">' +
          esc(x.c) +
          '</span><span class="muted small w">' +
          pct(div(x.q, tq), 1) +
          ' · <span class="wpc">판매가 </span>' +
          wonS(x.s) +
          '원</span><b>' +
          num(x.q) +
          '개</b><span class="dl">' +
          (liveDay(P) ? '' : delta(x.q, x.pq, 1)) +
          '</span></div>',
      ).join('') +
      '</div>' +
      (STO === 'sang' ? sumLine(T) : ''),
    sortSel('b-prs', B.prs),
  );
  return h;
}

export { salesHTML, prodHTML, ptblHTML, searchRes };
