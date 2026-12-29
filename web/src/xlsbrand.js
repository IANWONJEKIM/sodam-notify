/* BOARD 엑셀 — 브랜드/상품 · 고객 분석(방문·전환, 동선) 시트 (boardxls.js 에서 나눔) · K = xlskit.js 도구 · X = {P, T, Q, U} */
import { WD, nn } from './util.js';
import { invItems } from './invdb.js';
import { POS, SH, DTN, dtype, num, brandMap, brandData, priceMap, invZero } from './boardcore.js';
import { prodRows, totQ, div } from '../../functions/boardrules.js';
import { WMIN, dur } from '../../functions/walkrules.js';
import { dayMat } from './boardday.js';
import { visStat } from './boardbrand.js';
import { XN, DF, dl, xd, wk } from './xlskit.js';

/* 브랜드 — 판매 수량 기준 (하루 평균은 뺌) */
function brandSheet(K, X) {
  var Q = X.Q,
    M = dayMat(X.P, 'brand'),
    pay = {};
  M.rows.forEach((r) => (pay[r.k] = r.t[0]));
  K.note('브랜드', '판매 증가·감소 브랜드, 브랜드 성과표(판매 없는 브랜드 포함)');
  var wbd = K.mk('브랜드', [6, 28, 14, 12, 10, 10, 11, 14, 14]);
  K.band(wbd, '브랜드');
  var D = brandData(X.P),
    byQ = D.byQ;
  K.tiles(wbd, [
    {
      k: '판매된 브랜드',
      v: byQ.length,
      fmt: '#,##0"곳"',
      s: D.cmpOk ? Q.lbl + ' ' + D.prevN + '곳' : '비교할 이전 데이터 없음',
    },
    {
      k: '판매량 1위',
      v: byQ[0] ? byQ[0].k : '—',
      s: byQ[0] ? num(byQ[0].q) + '개 · ' + ((byQ[0].q / D.tq) * 100).toFixed(1) + '%' : '',
    },
    { k: '상위 10개 브랜드 비중', v: D.top10 / D.tq, fmt: '0%', s: '판매 수량 집중도' },
    {
      k: '새로 팔린 브랜드',
      v: D.cmpOk ? D.nw : '—',
      fmt: '#,##0"곳"',
      s: D.cmpOk ? Q.lbl + '엔 판매 없음' : '비교할 이전 데이터 없음',
    },
  ]);
  if (D.cmpOk) {
    var r2 = wbd.__r;
    K.sec(wbd, '판매 증가 브랜드', Q.lbl + ' 대비 · 수량', 1, 4);
    var e3 = K.table(
      wbd,
      [['#'], ['브랜드'], ['늘어난 수량', XN.cnt, 1], ['증감', XN.dlt]],
      D.up.map((x, i) => [i + 1, x.o.k, x.v, dl(x.o.q, x.o.q0)]),
      { keep: 1 },
    );
    wbd.__r = r2;
    K.sec(wbd, '판매 감소 브랜드', Q.lbl + ' 대비 · 수량', 5, 4);
    var e4 = K.table(
      wbd,
      [['#'], ['브랜드'], ['줄어든 수량', XN.cnt, 1], ['증감', XN.dlt]],
      D.dn.map((x, i) => [i + 1, x.o.k, -x.v, dl(x.o.q, x.o.q0)]),
      { c0: 5, keep: 1 },
    );
    wbd.__r = Math.max(e3, e4) + 2;
  }
  var L = D.all.slice().sort((a, b) => b.q - a.q || b.s - a.s || a.k.localeCompare(b.k, 'ko'));
  K.sec(
    wbd,
    '브랜드 성과표',
    '전체 ' + L.length + '곳 · 판매 수량 순 · 판매 없는 브랜드 포함 · 판매가 = 정가 × 수량 · 매출 = 할인이 적용된 금액',
  );
  K.table(
    wbd,
    [
      ['#'],
      ['브랜드 (상품 DB 제조사)'],
      ['카테고리'],
      ['판매 수량', XN.cnt, 1],
      ['수량 비중', XN.pct],
      ['증감', XN.dlt],
      ['판매 상품', XN.cnt],
      ['판매가', XN.won],
      ['매출', XN.won],
    ],
    L.map((o, i) => [
      i + 1,
      o.k + (o.zero ? ' · 판매 없음' : ''),
      o.cat || '',
      o.q,
      o.q / D.tq,
      o.q0 ? dl(o.q, o.q0) : null,
      o.np,
      Math.round(o.s),
      Math.round(pay[o.k] || 0),
    ]),
    { filter: 1, boldCol: 1 },
  );
  K.grid('브랜드 일별 매출', '브랜드', M, 0);
  K.note('브랜드 일별 매출', '가로 날짜 × 세로 브랜드 · 할인이 적용된 매출 (BOARD 일별 성과표)');
  K.grid('브랜드 일별 수량', '브랜드', M, 1);
  K.note('브랜드 일별 수량', '가로 날짜 × 세로 브랜드 · 판매 수량');
}
/* 상품 — 판매 없는 상품도 0개로 */
function prodSheet(K, X) {
  var T = X.T,
    BM = brandMap(),
    PM = priceMap(),
    INV = {},
    tq = totQ(T),
    seen = {},
    PR = prodRows(T);
  (invItems() || []).forEach((it) => (INV[it.nn || nn(it.n)] = it));
  PR.forEach((p) => (seen[nn(p.n)] = 1));
  invZero().forEach(function (it) {
    var k = it.nn || nn(it.n);
    if (seen[k]) return;
    seen[k] = 1;
    PR.push({ n: it.n, s: 0, q: 0, pay: 0, c: it.c || '', zero: 1 });
  });
  PR.sort((a, b) => b.q - a.q || b.s - a.s || a.n.localeCompare(b.n, 'ko'));
  var ws = K.mk('상품', [6, 40, 14, 20, 12, 10, 12, 14, 14, 12]),
    sumS = PR.reduce((a, p) => a + p.s, 0),
    sumS0 = prodRows(X.U).reduce((a, p) => a + p.s, 0);
  K.note('상품', '상품별 판매 수량·판매가·매출과 지금 재고 (판매 없는 상품 포함)');
  K.band(ws, '상품');
  K.tiles(ws, [
    { k: '판매 수량', v: tq, fmt: '#,##0"개"', d: dl(tq, totQ(X.U)) },
    { k: '판매된 상품', v: PR.filter((p) => p.q > 0).length, fmt: '#,##0"개"', s: '1개 이상 (전액 할인 포함)' },
    { k: '판매가 합계', v: Math.round(sumS), d: dl(sumS, sumS0), s: '정가 × 수량' },
    { k: '매출', v: T.sales, d: dl(T.sales, X.U.sales), s: '할인이 적용된 금액' },
  ]);
  K.sec(
    ws,
    '상품별 판매',
    '전체 ' + PR.length + '개 · 판매 수량 순 · 머리글의 ▼로 정렬·필터할 수 있어요 · 재고는 지금 기준',
  );
  K.table(
    ws,
    [
      ['#'],
      ['상품'],
      ['카테고리'],
      ['브랜드'],
      ['판매 수량', XN.cnt, 1],
      ['수량 비중', XN.pct],
      ['가격(한 개)', XN.won],
      ['판매가', XN.won],
      ['매출', XN.won],
      ['지금 재고', XN.cnt],
    ],
    PR.map(function (x, i) {
      var k = nn(x.n),
        it = INV[k];
      return [
        i + 1,
        x.n,
        x.c,
        BM[k] || '',
        x.q,
        tq ? x.q / tq : 0,
        x.q > 0 && x.s > 0 ? Math.round(x.s / x.q) : PM[k] || null,
        Math.round(x.s),
        Math.round(x.pay),
        !it ? '' : it.m ? +it.q || 0 : '관리 안 함',
      ];
    }),
    { filter: 1, mutCol: 2 },
  );
}
/* 방문·전환 */
function visitSheet(K, X) {
  var T = X.T,
    V = visStat(T),
    ws = K.mk('방문·전환', [13, 9, 14, 12, 12, 12, 14, 40]);
  K.note('방문·전환', '방문자, 구매율, 요일별 방문자, 행사·날씨가 있던 날');
  K.band(ws, '방문·전환');
  K.tiles(ws, [
    { k: '방문자', v: T.visDays ? T.vis : '—', fmt: '#,##0"명"', s: '방문 기록 ' + T.visDays + '일' },
    { k: '일평균 방문자', v: T.visD == null ? '—' : Math.round(T.visD), fmt: '#,##0"명"', d: dl(T.visD, X.U.visD) },
    {
      k: '구매율',
      v: T.conv == null ? '—' : T.conv,
      fmt: '0.00%',
      d: T.conv != null && X.U.conv != null ? (T.conv - X.U.conv) * 100 : null,
      df: XN.dlp,
    },
  ]);
  K.sec(ws, '요일별 일평균 방문자', '');
  K.table(
    ws,
    [
      ['요일'],
      ['날 수', XN.cnt],
      ['일평균 방문자', XN.cnt, 1],
      ['방문자 합계', XN.cnt],
      ['구매 합계', XN.cnt],
      ['구매율', '0.00%'],
    ],
    [1, 2, 3, 4, 5, 6, 0]
      .filter((w) => V.wv[w])
      .map((w) => [WD[w] + '요일', V.wv[w].n, V.wv[w].v / V.wv[w].n, V.wv[w].v, V.wv[w].o, div(V.wv[w].o, V.wv[w].v)]),
  );
  K.sec(ws, '행사·날씨가 있던 날', '평소 = 최근 4주 보통 날 중앙값');
  K.table(
    ws,
    [
      ['날짜', DF],
      ['요일'],
      ['매출', XN.won],
      ['평소 대비', XN.dlt],
      ['방문자', XN.cnt],
      ['평소 대비', XN.dlt],
      ['구매율', '0.00%'],
      ['비고'],
    ],
    V.ev.map(function (d) {
      var p = POS[d],
        v = SH[d].vis;
      return [
        xd(d),
        wk(d),
        p ? p.sales : null,
        p ? dl(p.sales, V.med) : null,
        v,
        v ? dl(v, V.vmed) : null,
        p && v ? p.orders / v : null,
        SH[d].note,
      ];
    }),
  );
  K.sec(ws, '일별 방문·전환', '방문자는 매장 전체(소담상회·소담이츠 공용) 입장 수');
  K.table(
    ws,
    [
      ['날짜', DF],
      ['요일'],
      ['구분'],
      ['방문자', XN.cnt, 1],
      ['구매 건수', XN.cnt],
      ['구매율', '0.00%'],
      ['매출', XN.won],
      ['비고'],
    ],
    T.days.map(function (d) {
      var p = POS[d],
        s = SH[d] || {};
      return [
        xd(d),
        wk(d),
        DTN[dtype(d)],
        s.vis || null,
        p ? p.orders : null,
        p && s.vis ? p.orders / s.vis : null,
        p ? p.sales : null,
        s.note || '',
      ];
    }),
    { filter: 1 },
  );
}
/* 동선 · W = walkSum(기간) */
function walkSheet(K, W) {
  var ws = K.mk('동선', [30, 8, 12, 12, 12, 14, 12, 26]);
  K.note('동선', '구역별 체류율·체류 시간, 주요 이동 경로');
  K.band(ws, '고객 동선');
  K.tiles(ws, [
    { k: '관찰', v: W.n, fmt: '#,##0"팀"', s: '고객 ' + W.ppl + '명 이상 · 추적 중단 ' + W.lost + '팀 제외' },
    { k: '체류 시간', v: W.ms == null ? '—' : dur(W.ms), s: '입장부터 퇴장까지 중앙값' },
    { k: '2층 방문', v: W.up == null ? '—' : W.up, fmt: '0%', s: W.fl['2F'] + '팀' },
    { k: '미구매 퇴장', v: W.empty == null ? '—' : W.empty, fmt: '0%', s: W.buy + W.none + '팀 중 ' + W.none + '팀' },
  ]);
  K.sec(
    ws,
    '구역별 체류',
    '체류율 = 그 층에 간 팀 중 멈춘 팀 · 시간은 중앙값' +
      (W.n < WMIN ? ' · 아직 ' + W.n + '팀이라 참고용' : '') +
      (W.has && W.left ? ' · 이전 기록 ' + W.has + '팀은 연결 전이라 제외(원본_동선엔 있어요)' : ''),
  );
  K.table(
    ws,
    [
      ['구역'],
      ['층'],
      ['체류 팀', '#,##0.0', 1],
      ['기준 팀', XN.cnt],
      ['체류율', XN.pct],
      ['체류 시간(초)', XN.cnt],
      ['체류 시간'],
      ['참고'],
    ],
    W.zs.map((z) => [
      z.n,
      z.fl,
      z.t,
      z.N,
      z.r,
      z.ms == null ? null : Math.round(z.ms / 1000),
      z.ms == null ? '' : dur(z.ms),
      [z.gone && '지금 지도에 없음', z.sp > 1 && z.sp + '곳으로 나눠 계산'].filter(Boolean).join(' · '),
    ]),
    { filter: 1 },
  );
  K.sec(ws, '주요 이동 경로', '두 팀 이상', 1, 6);
  K.table(
    ws,
    [['출발'], ['층'], ['팀', XN.cnt, 1], ['비율', XN.pct], ['도착 층'], ['도착']],
    W.paths.map((e) => [e.a ? e.a.n : '입장', e.a ? e.a.fl : '1F', e.n, W.n ? e.n / W.n : null, e.b.fl, e.b.n]),
  );
}

export { brandSheet, prodSheet, visitSheet, walkSheet };
