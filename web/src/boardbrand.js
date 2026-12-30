/* 🏷 BOARD 브랜드·고객 분석 (board.js 에서 나눔) */
import { esc, nn, md, pk, WD } from './util.js';
import { div, grossOf, quant as q } from '../../functions/boardrules.js';
import { invItems } from './invdb.js';
import {
  B,
  num,
  wonS,
  card,
  foldCard,
  pct,
  tile,
  hbars,
  brandData,
  delta,
  sortRows,
  sortSel,
  seg,
  POS,
  agg,
  TODAY,
  won,
  SH,
  dtype,
  isWE,
  visTxt,
} from './boardcore.js';
import { ptblHTML, searchRes } from './boardsales.js';
import { on as featOn } from './feat.js';
import { walkBoard, walkPane } from './boardwalk.js';
import { dayHTML } from './boardday.js';
import { prodCard } from './boardprod.js';

function brandHTML(P) {
  if (!(invItems() || []).length) return '<p class="muted stempty">상품 DB에서 브랜드 정보를 불러오는 중…</p>';
  var D = brandData(P),
    Q = D.Q,
    cmpOk = D.cmpOk,
    byQ = D.byQ;
  /* 상품 찾기 (원제님 2026-12-16: 예전 상품·카테고리에서 옮김) — 결과는 브랜드 성과표와 같은 상품 표 */
  var h =
    card(
      '상품 찾기',
      '',
      '<input class="inp" id="b-psq' +
        B.sd2 +
        '" type="search" placeholder="브랜드·상품 이름" value="' +
        esc(B.psq) +
        '" autocomplete="off" enterkeyhint="search"><div id="b-pres' +
        B.sd2 +
        '">' +
        searchRes() +
        '</div>',
    ) +
    '<div class="btiles">' +
    tile(
      '판매된 브랜드',
      num(byQ.length),
      '곳',
      '<span class="bd flat">' + (cmpOk ? Q.lbl + ' ' + D.prevN + '곳' : '비교 없음') + '</span>',
      'main',
    ) +
    tile(
      '판매량 1위',
      byQ[0] ? esc(byQ[0].k) : '—',
      '',
      '<span class="bd flat">' + (byQ[0] ? num(byQ[0].q) + '개 · ' + pct(div(byQ[0].q, D.tq), 1) : '') + '</span>',
      'sm',
    ) +
    tile(
      '상위 10곳 비중',
      pct(div(D.top10, D.tq), 0),
      '',
      '<span class="bd flat">판매 수량 · 높을수록 소수 브랜드에 집중</span>',
    ) +
    tile(
      '새로 팔린 브랜드',
      cmpOk ? num(D.nw) : '—',
      cmpOk ? '곳' : '',
      '<span class="bd flat">' + (cmpOk ? Q.lbl + '엔 없음' : '비교 없음') + '</span>',
    ) +
    '</div>';
  var mv = (arr, c) =>
    arr.length
      ? hbars(
          arr.map((x) => ({
            n: x.o.k,
            v: Math.abs(x.v),
            c: c,
            lab: (x.v > 0 ? '+' : '−') + num(Math.abs(x.v)) + '개',
            sub: delta(x.o.q, x.o.q0, 1),
          })),
        )
      : '<p class="muted small">해당하는 브랜드가 없어요.</p>';
  if (cmpOk)
    h +=
      card('판매 증가 브랜드', Q.lbl + ' 대비 · 판매 수량', mv(D.up, '')) +
      card('판매 감소 브랜드', Q.lbl + ' 대비 · 판매 수량', mv(D.dn, 'neg'));
  return (
    h +
    foldCard('brand', '브랜드 성과표', md(P.f) + ' ~ ' + md(P.t) + ' · 판매 수량', () => brandTbl(D)) +
    dayHTML(P, D.nz) +
    prodCard(P, D)
  );
}
/* 브랜드 성과표 (D = brandData) */
function brandTbl(D) {
  var MP = D.MP,
    TL = D.all,
    cats = {};
  TL.forEach((o) => o.cat && (cats[o.cat] = 1));
  var F = sortRows(
      TL.filter((o) => !B.brc || o.cat === B.brc),
      B.brs,
      (o) => o.k,
    ),
    lim = B.brAll ? F.length : 30;
  return (
    '<div class="bsel2"><select class="inp" id="b-brc' +
    B.sd2 +
    '" aria-label="카테고리"><option value="">전체 카테고리</option>' +
    Object.keys(cats)
      .sort()
      .map((c) => '<option' + (c === B.brc ? ' selected' : '') + '>' + esc(c) + '</option>')
      .join('') +
    '</select>' +
    sortSel('b-brs', B.brs) +
    '</div>' +
    '<div class="brows">' +
    F.slice(0, lim)
      .map(function (o, i) {
        var op = B.bro === o.k,
          all = op ? o.ps.filter((p) => p.q > 0 || p.s > 0) : [],
          got = {};
        all.forEach((p) => (got[nn(p.n)] = 1));
        if (op) (MP[o.k] || []).forEach((n) => !got[nn(n)] && all.push({ n: n, s: 0, q: 0, zero: 1 }));
        return (
          '<button class="brow tap' +
          (op ? ' open' : '') +
          (o.zero ? ' off' : '') +
          '" data-act="bbro" data-v="' +
          esc(o.k) +
          '" aria-expanded="' +
          op +
          '"><span class="rk">' +
          (i + 1) +
          '</span><span class="nm">' +
          esc(o.k) +
          (o.zero ? ' <span class="pill warn">판매 없음</span>' : '') +
          '</span><span class="muted small w">' +
          esc(o.cat) +
          ' · ' +
          pct(div(o.q, D.tq), 1) +
          ' · 매출 ' +
          wonS(o.s) +
          '원</span><b>' +
          num(o.q) +
          '개</b><span class="dl">' +
          (o.q0 ? delta(o.q, o.q0, 1) : '<span class="bd flat">' + (D.cmpOk && !o.zero ? '새로' : '—') + '</span>') +
          '</span></button>' +
          (op ? ptblHTML(all, 50) : '')
        );
      })
      .join('') +
    '</div>' +
    (F.length > 30
      ? '<button class="btn sm ghost bmore" data-act="bbrall">' +
        (B.brAll ? '30곳만 보기' : '전체 ' + F.length + '곳 보기') +
        '</button>'
      : '') +
    '<p class="small muted">브랜드 = 상품 DB 제조사. 숫자는 판매 수량(전액 할인도 판매로 셈), 매출 = 할인 포함(정가 × 수량). 줄을 누르면 상품별 표(가격 = 한 개 정가 · 판매량 · 총판매액 · 지금 재고, 판매 없는 상품 포함)가 펼쳐져요. 상품 DB에 있지만 이 기간 판매가 없는 브랜드 ' +
    D.nz +
    '곳도 0개로 추가했어요. ‘판매량 낮은 순’으로 보면 맨 위에 모여요.</p>'
  );
}

/* 고객 분석: [방문·전환 | 동선] */
function custHTML(P) {
  return (
    (featOn('walk')
      ? seg('bcv', walkPane(B) ? 'walk' : '', [
          ['', '방문·전환'],
          ['walk', '동선'],
        ])
      : '') +
    '<div class="bcust">' +
    (walkPane(B) ? walkBoard(P, B) : trafficHTML(P)) +
    '</div>'
  );
}
/* 방문 숫자 (화면·엑셀이 같이 써요): wv 요일별 {n 날 수, v 방문자, o 구매} · 평소 = 최근 4주 보통 날 중앙값 · ev 비고가 있는 날 */
function visStat(T) {
  var wv = {};
  T.days.forEach(function (d) {
    if (!SH[d] || !SH[d].vis) return;
    var w = pk(d).getDay(),
      x = wv[w] || (wv[w] = { n: 0, v: 0, o: 0 });
    x.n++;
    x.v += SH[d].vis;
    if (POS[d]) x.o += POS[d].orders;
  });
  var norm = Object.keys(POS)
    .filter((d) => d < TODAY() && POS[d].sales > 0 && !(SH[d] && SH[d].note))
    .slice(-28);
  return {
    wv: wv,
    med: q(
      norm.map((d) => grossOf(POS[d])),
      0.5,
    ),
    vmed: q(
      norm.filter((d) => SH[d] && SH[d].vis).map((d) => SH[d].vis),
      0.5,
    ),
    ev: T.days.filter((d) => SH[d] && SH[d].note),
  };
}
/* 방문·전환 */
function trafficHTML(P) {
  var T = agg(P.f, P.t),
    h =
      '<div class="btiles">' +
      tile(
        '방문자',
        visTxt(T),
        T.visDays ? '명' : '',
        '<span class="bd flat">' + (T.visDays ? '일평균 ' + num(T.visD) + '명' : '아직 기록이 없어요') + '</span>',
        'main',
      ) +
      tile('구매율', pct(T.conv, 2), '', '<span class="bd flat">소담상회 구매 ÷ 방문자</span>') +
      '</div>';
  var X = visStat(T),
    wv = X.wv,
    med = X.med,
    vmed = X.vmed,
    ev = X.ev;
  h += card(
    '요일별 일평균 방문자',
    '',
    hbars(
      [1, 2, 3, 4, 5, 6, 0]
        .filter((w) => wv[w])
        .map((w) => ({
          n: WD[w] + ' (' + wv[w].n + '일)',
          v: wv[w].v / wv[w].n,
          lab: num(wv[w].v / wv[w].n) + '명',
          sub: '구매율 ' + pct(div(wv[w].o, wv[w].v)),
        })),
    ),
  );
  h += card(
    '행사·날씨가 있던 날',
    '평소(최근 4주 보통 날 중앙값) 대비',
    ev.length
      ? '<div class="brows">' +
          ev
            .map(
              (d) =>
                '<div class="brow"><span class="nm">' +
                md(d) +
                ' <span class="muted small">' +
                esc(SH[d].note) +
                '</span></span><span class="muted small w">방문 ' +
                num(SH[d].vis) +
                (vmed && SH[d].vis ? ' ' + delta(SH[d].vis, vmed, 1) : '') +
                '</span><b>' +
                (POS[d] ? won(grossOf(POS[d])) : '—') +
                '</b><span class="dl">' +
                (med && POS[d] ? delta(grossOf(POS[d]), med, 1) : '') +
                '</span></div>',
            )
            .join('') +
          '</div>'
      : '<p class="muted small">이 기간에는 비고가 적힌 날이 없어요.</p>',
  );
  h += card(
    '일별 방문·전환',
    '',
    '<div class="brows">' +
      T.days
        .slice()
        .reverse()
        .filter((d) => !B.dtf || dtype(d) === B.dtf)
        .map(function (d) {
          var s = SH[d] || {},
            p = POS[d];
          return (
            '<div class="brow' +
            (isWE(d) ? ' we' : '') +
            '"><span class="nm">' +
            md(d) +
            (s.note ? ' <span class="pill warn">비고</span>' : '') +
            '</span><span class="muted small w">방문 ' +
            num(s.vis) +
            ' · 구매 ' +
            (p ? num(p.orders) : '—') +
            '</span><b>' +
            (p && s.vis ? pct(div(p.orders, s.vis)) : '—') +
            '</b><span class="dl muted small">' +
            (p ? wonS(grossOf(p)) + '원' : '') +
            '</span></div>'
          );
        })
        .join('') +
      '</div><p class="small muted">방문자는 매장 전체(소담상회·소담이츠 공용) 입장 수예요. 구매율 = 소담상회 구매 건수 ÷ 방문자.</p>',
    seg('bdtf', B.dtf, [
      ['', '전체'],
      ['wd', '평일'],
      ['we', '주말'],
    ]),
  );
  return h;
}

export { brandHTML, custHTML, visStat };
