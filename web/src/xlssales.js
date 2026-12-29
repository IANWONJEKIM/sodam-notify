/* BOARD 엑셀 — 개요 · 매출 · 카테고리 시트 (boardxls.js 에서 나눔) · K = xlskit.js 도구 · X = {P 기간, T 합계, Q 비교 기간, U 비교 합계}
   계산은 화면(boardcore.js·boardhome.js)과 같은 것을 그대로 써서 숫자가 같아요 */
import { WD } from './util.js';
import { POS, SH, WX, DTN, TODAY, agg, dtype, num, won, wkStart, invZero } from './boardcore.js';
import { grossOf, catRows, div, totS, totQ, wxCls } from '../../functions/boardrules.js';
import { compData } from './boardhome.js';
import { dayMat } from './boardday.js';
import { XC, XN, DF, dl, xd, wk } from './xlskit.js';

var REV_RATE = 0.1; /* 총 수익 = 매출의 10% (예전 대시보드와 같게) */
var P2 = '0.00%';
function wxTxt(d) {
  var w = WX && WX[d],
    c = wxCls(w);
  return w ? (w.lab || '') + (c === 'rain' ? ' (비 영향)' : c === 'cold' ? ' (추위 영향)' : '') : '';
}
/* 개요 */
function homeSheet(K, X) {
  var T = X.T,
    U = X.U,
    ws = K.mk('개요', [13, 9, 13, 13, 11, 11, 11, 14, 11, 40]);
  K.note('개요', '핵심 숫자, 일별 매출과 방문자, 평일·주말 비교, 매출 최고·최저일, 상품 구성');
  K.band(ws, '개요');
  K.tiles(ws, [
    { k: '매출', v: T.sales, d: dl(T.sales, U.sales) },
    { k: '구매 건수', v: T.orders, fmt: '#,##0"건"', d: dl(T.orders, U.orders) },
    {
      k: '방문자',
      v: T.visDays ? T.vis : '—',
      fmt: '#,##0"명"',
      d: dl(T.visD, U.visD),
      s: '기록이 없어요',
    },
    {
      k: '구매율',
      v: T.conv == null ? '—' : T.conv,
      fmt: P2,
      d: T.conv != null && U.conv != null ? (T.conv - U.conv) * 100 : null,
      df: XN.dlp,
    },
    { k: '영업일', v: T.posDays, fmt: '#,##0"일"', s: '매출 기록이 있는 날' },
  ]);
  K.sec(ws, '일별 매출과 방문자', '방문자는 매장 전체(소담상회·소담이츠 공용) · 구매율 = 소담상회 구매 건수 ÷ 방문자');
  K.table(
    ws,
    [
      ['날짜', DF],
      ['요일'],
      ['구분'],
      ['매출', XN.won, 1],
      ['구매 건수', XN.cnt],
      ['방문자', XN.cnt, 1],
      ['구매율', P2],
      ['날씨'],
      ['최고/최저'],
      ['비고'],
    ],
    T.days.map(function (d) {
      var p = POS[d],
        s = SH[d] || {},
        w = (WX && WX[d]) || {};
      return [
        xd(d),
        wk(d),
        DTN[dtype(d)],
        p ? p.sales : null,
        p ? p.orders : null,
        s.vis || null,
        p && s.vis ? p.orders / s.vis : null,
        wxTxt(d),
        w.tmax == null ? '' : Math.round(w.tmax) + '° / ' + Math.round(w.tmin) + '°',
        s.note || '',
      ];
    }),
    { filter: 1 },
  );
  var A = agg(X.P.f, X.P.t, 'wd'),
    W = agg(X.P.f, X.P.t, 'we');
  K.sec(ws, '평일 vs 주말·공휴일', '마감된 날 일평균 · 평일 ' + A.cDays + '일, 주말·공휴일 ' + W.cDays + '일', 1, 6);
  [
    ['일매출', (Z) => Z.daily, XN.won],
    ['일 구매', (Z) => Z.ordersD, '#,##0.0'],
    ['일 방문자', (Z) => Z.visD, '#,##0'],
    ['구매율', (Z) => Z.conv, P2],
  ].forEach(function (r, i) {
    if (!i)
      ['구분', '', '평일', '주말·공휴일', '주말÷평일'].forEach((t, j) =>
        K.cell(ws, ws.__r, j + 1, t, { sz: 9, b: true, col: XC.mut, fill: XC.soft, h: j > 1 ? 'right' : 'left' }),
      );
    ws.__r++;
    var a = r[1](A),
      b = r[1](W);
    K.cell(ws, ws.__r, 1, r[0], { b: true });
    K.cell(ws, ws.__r, 3, a == null ? '—' : a, { fmt: r[2], h: 'right' });
    K.cell(ws, ws.__r, 4, b == null ? '—' : b, { fmt: r[2], h: 'right' });
    K.cell(ws, ws.__r, 5, a && b != null ? b / a : '—', { fmt: '0.00"배"', h: 'right' });
  });
  ws.__r += 2;
  var S = T.days.filter((d) => POS[d] && POS[d].sales > 0 && d < TODAY()).sort((a, b) => POS[b].sales - POS[a].sales);
  K.sec(ws, '매출 최고·최저일', '마감된 날 기준');
  K.table(
    ws,
    [['날짜', DF], ['요일'], ['구분'], ['매출', XN.won], ['구매 건수', XN.cnt]],
    (S.length > 1
      ? [
          ['최고', S[0]],
          ['최저', S[S.length - 1]],
        ]
      : S.map((d) => ['최고', d])
    ).map((x) => [xd(x[1]), wk(x[1]), x[0], POS[x[1]].sales, POS[x[1]].orders]),
  );
  var C0 = compData(false),
    C1 = compData(true),
    on = {};
  C0.rows.forEach((r) => (on[r.c] = r));
  K.sec(ws, '상품 구성', '지금 재고 목록 기준 · 한 브랜드가 여러 카테고리에 있으면 카테고리마다 세요');
  K.table(
    ws,
    [
      ['카테고리'],
      [''],
      ['판매 중 브랜드', XN.cnt],
      ['판매 중 상품', XN.cnt],
      ['중단 상품', XN.cnt],
      ['전체 상품', XN.cnt],
    ],
    [['전체', '', C0.b, C0.n, C1.stop, C1.n]].concat(
      C1.rows.map((r) => [
        r.c,
        '',
        (on[r.c] || { b: 0 }).b,
        (on[r.c] || { n: 0 }).n,
        r.n - (on[r.c] || { n: 0 }).n,
        r.n,
      ]),
    ),
    { boldCol: 0 },
  );
}
/* 매출 분석 */
function salesSheet(K, X) {
  var T = X.T,
    U = X.U;
  K.note('매출 분석', '매출·할인·객단가, 일별 매출, 요일별, 요일 × 시간대, 시간대별, 할인·취소, 구매 금액대');
  var hk0 = Object.keys(T.hours)
      .filter((x) => x !== '?')
      .map(Number),
    nc = Math.max(10, hk0.length ? Math.max.apply(null, hk0) - Math.min.apply(null, hk0) + 2 : 10),
    cw = [20];
  for (var ci = 1; ci < nc; ci++) cw.push(ci < 10 ? 12 : 9);
  var ws = K.mk('매출 분석', cw);
  K.band(ws, '매출 분석');
  K.tiles(ws, [
    { k: '총 매출', v: T.sales, d: dl(T.sales, U.sales) },
    { k: '할인 포함 매출', v: T.gross, d: dl(T.gross, U.gross), s: '할인 전 금액 (매출 + 할인액)' },
    {
      k: '상품 판매가 합계',
      v: Math.round(totS(T)),
      s:
        Math.abs(totS(T) - T.gross) <= 2
          ? '= 할인 포함 매출 (상품 시트와 같음)'
          : '할인 포함과 ' + won(Math.round(Math.abs(totS(T) - T.gross))) + ' 차이 · 검산 확인',
    },
    {
      k: '총 수익 (매출의 ' + Math.round(REV_RATE * 100) + '%)',
      v: Math.floor(T.sales * REV_RATE),
      s: '소담상회 매출 기준',
    },
    { k: '객단가', v: Math.round(T.aov || 0), d: dl(T.aov, U.aov) },
    {
      k: '할인율',
      v: T.discRate || 0,
      fmt: '0.00%',
      d: T.discRate != null && U.discRate != null ? (T.discRate - U.discRate) * 100 : null,
      df: XN.dlp,
      inv: 1,
    },
  ]);
  var dd = T.days.filter((d) => POS[d]);
  K.sec(ws, '일별 매출', '구매 건수 · 객단가 · 판매 수량은 상품 시트와 같은 기준(전액 할인 포함)');
  K.table(
    ws,
    [
      ['날짜', DF],
      ['요일'],
      ['구분'],
      ['매출', XN.won, 1],
      ['할인 포함 매출', XN.won, 1],
      ['구매 건수', XN.cnt],
      ['객단가', XN.won],
      ['판매 수량', XN.cnt],
    ],
    dd.map(function (d) {
      var p = POS[d];
      return [
        xd(d),
        wk(d),
        DTN[dtype(d)],
        p.sales,
        grossOf(p),
        p.orders,
        p.orders ? Math.round(p.sales / p.orders) : 0,
        /* 상품 시트와 같은 수량 (0원·전액 할인 주문 포함 · 원제님 2026-12-10 검산) */
        Object.values(p.prods || {}).reduce((a, x) => a + (+x[1] || 0), 0),
      ];
    }),
  );
  var wdO = [1, 2, 3, 4, 5, 6, 0].filter((w) => T.wd[w]);
  K.sec(ws, '요일별 일평균 매출', '마감된 영업일 기준 (오늘 제외)');
  K.table(
    ws,
    [['요일'], ['영업일', XN.cnt], ['일평균 매출', XN.won, 1], ['일평균 구매', XN.cnt], ['객단가', XN.won]],
    wdO.map(function (w) {
      var W = T.wd[w];
      return [
        WD[w] + '요일',
        W.n,
        Math.round(W.sales / W.n),
        Math.round((W.orders / W.n) * 10) / 10,
        W.orders ? Math.round(W.sales / W.orders) : 0,
      ];
    }),
  );
  var hk = hk0.sort((a, b) => a - b);
  if (hk.length && wdO.length) {
    var hs = hk[0],
      nh = hk[hk.length - 1] - hs + 1;
    K.sec(ws, '요일 × 시간대 매출 지도', '그 요일 일평균 · 진할수록 매출이 커요', 1, Math.min(ws.__n, nh + 1));
    var r0 = ws.__r;
    K.cell(ws, r0, 1, '', { fill: XC.soft });
    for (var x = 0; x < nh; x++)
      K.cell(ws, r0, x + 2, hs + x + '시', { sz: 9, b: true, col: XC.mut, fill: XC.soft, h: 'center' });
    wdO.forEach(function (w, i) {
      K.cell(ws, r0 + 1 + i, 1, WD[w], { b: true, h: 'center', fill: XC.soft });
      for (var x2 = 0; x2 < nh; x2++) {
        var cc = T.hw[w + '|' + (hs + x2)];
        K.cell(ws, r0 + 1 + i, x2 + 2, cc ? Math.round(cc[0] / T.wd[w].n) : 0, {
          sz: 9,
          fmt: '#,##0;;""',
          h: 'center',
          bd: { top: { style: 'thin', color: { argb: XC.wh } }, left: { style: 'thin', color: { argb: XC.wh } } },
        });
      }
    });
    ws.addConditionalFormatting({
      ref: ws.getColumn(2).letter + (r0 + 1) + ':' + ws.getColumn(nh + 1).letter + (r0 + wdO.length),
      rules: [
        {
          type: 'colorScale',
          cfvo: [{ type: 'min' }, { type: 'max' }],
          color: [{ argb: 'FFF2F4F7' }, { argb: 'FF3B5FD0' }],
        },
      ],
    });
    ws.__r = r0 + wdO.length + 2;
  }
  K.sec(ws, '시간대별 매출', '기간 합계 · 오늘 포함', 1, 5);
  var hT = Object.values(T.hours).reduce((a, x) => a + x[0], 0);
  K.table(
    ws,
    [['시간대'], ['매출', XN.won, 1], ['비중', XN.pct], ['구매 건수', XN.cnt], ['객단가', XN.won]],
    Object.keys(T.hours)
      .sort((a, b) => (a === '?') - (b === '?') || a - b)
      .map((h) => {
        var x = T.hours[h];
        return [h === '?' ? '시간 모름' : h + '시', x[0], div(x[0], hT), x[1], x[1] ? Math.round(x[0] / x[1]) : 0];
      }),
  );
  K.sec(ws, '할인·취소', '', 1, 5);
  K.table(
    ws,
    [['구분'], ['금액', XN.won], ['건수', XN.cnt], ['비율', P2], ['수량', XN.cnt]],
    [
      ['할인', T.disc, null, T.discRate, null],
      ['취소', T.cancelAmt, T.cancelN, T.cancelRate, null],
      ['매출 아닌 출고(정가)', T.internal.v, T.internal.n, null, T.internal.q],
    ],
  );
  var dt = Object.keys(T.discT)
      .map((k) => [k, Math.round(T.discT[k]), T.disc ? T.discT[k] / T.disc : 0])
      .sort((a, b) => b[1] - a[1]),
    r1 = ws.__r;
  K.sec(ws, '할인 종류', '할인율 ' + ((T.discRate || 0) * 100).toFixed(2) + '% · 할인액 ' + won(T.disc) + '원', 1, 4);
  K.table(ws, [['할인'], ['할인액', XN.won, 1], ['비중', XN.pct]], dt, { keep: 1 });
  ws.__r = r1;
  var bk = ['1만 미만', '1~3만', '3~5만', '5~10만', '10~20만', '20만 이상'],
    bt = T.aovb.reduce((a, b) => a + b, 0);
  K.sec(ws, '구매 금액대', '구매 ' + T.orders + '건', 6, 4);
  var e2 = K.table(
    ws,
    [['금액대'], ['구매 건수', XN.cnt, 1], ['비중', XN.pct]],
    T.aovb.map((v, i) => [bk[i], v, bt ? v / bt : 0]),
    { c0: 6, keep: 1 },
  );
  ws.__r = Math.max(ws.__r, e2 + 2);
}
/* 월별·주별 (고른 기간 안에서) */
function termSheet(K, X) {
  var ws = K.mk('기간별 매출', [22, 9, 14, 14, 13, 11, 12, 11, 11]);
  K.note('기간별 매출', '월별·주별 매출, 할인, 구매 건수, 방문자, 구매율');
  K.band(ws, '기간별 매출');
  [
    ['월별', (d) => d.slice(0, 7)],
    ['주별 (월요일 시작)', wkStart],
  ].forEach(function (g) {
    var G = {};
    X.T.days.forEach((d) => (G[g[1](d)] = G[g[1](d)] || []).push(d));
    K.sec(ws, g[0], '선택한 기간에 들어 있는 날만 더해요');
    K.table(
      ws,
      [
        ['기간'],
        ['영업일', XN.cnt],
        ['매출', XN.won, 1],
        ['할인 포함 매출', XN.won],
        ['할인', XN.won],
        ['구매 건수', XN.cnt],
        ['객단가', XN.won],
        ['방문자', XN.cnt],
        ['구매율', P2],
      ],
      Object.keys(G)
        .sort()
        .map(function (k) {
          var o = { n: 0, s: 0, g: 0, d: 0, o: 0, v: 0, jv: 0, jo: 0 };
          G[k].forEach(function (d) {
            var p = POS[d],
              v = (SH[d] || {}).vis || 0;
            o.v += v;
            if (!p) return;
            o.n++;
            o.s += p.sales || 0;
            o.g += grossOf(p);
            o.d += p.disc || 0;
            o.o += p.orders || 0;
            if (v) {
              o.jv += v;
              o.jo += p.orders || 0;
            }
          });
          return [
            k.length === 7 ? k : G[k][0] + ' ~ ' + G[k][G[k].length - 1].slice(5),
            o.n,
            o.s,
            o.g,
            o.d,
            o.o,
            o.o ? Math.round(o.s / o.o) : null,
            o.v || null,
            div(o.jo, o.jv),
          ];
        }),
    );
  });
}
/* 카테고리 — 판매 수량 기준 · 판매가 = 정가 × 수량 (원제님 2026-12-08) */
function catSheet(K, X) {
  var T = X.T,
    C1 = catRows(T),
    C0 = catRows(X.U),
    tq = totQ(T),
    ts = totS(T),
    uq = totQ(X.U),
    pay = {},
    M = dayMat(X.P, 'cat');
  M.rows.forEach((r) => (pay[r.k] = r.t[0]));
  invZero().forEach((it) => it.c && !C1[it.c] && (C1[it.c] = { c: it.c, q: 0, s: 0 }));
  var L = Object.values(C1).sort((a, b) => b.q - a.q || b.s - a.s),
    ws = K.mk('카테고리', [6, 26, 13, 11, 11, 14, 14, 12]);
  K.note('카테고리', '카테고리별 판매 수량·판매가·매출과 증감');
  K.band(ws, '카테고리');
  K.tiles(ws, [
    { k: '판매 수량', v: tq, fmt: '#,##0"개"', d: dl(tq, uq) },
    {
      k: '판매량 1위 카테고리',
      v: tq ? L[0].c : '—',
      s: tq ? num(L[0].q) + '개 · ' + ((L[0].q / tq) * 100).toFixed(1) + '%' : '',
    },
    { k: '판매가 합계', v: Math.round(ts), d: dl(ts, totS(X.U)), s: '정가 × 수량' },
    { k: '매출', v: T.sales, d: dl(T.sales, X.U.sales), s: '할인이 적용된 금액' },
  ]);
  K.sec(
    ws,
    '카테고리',
    '판매 수량 순 · 증감은 ' + X.Q.lbl + ' 대비 · 판매가 = 정가 × 수량 · 매출 = 할인이 적용된 금액',
  );
  K.table(
    ws,
    [
      ['#'],
      ['카테고리'],
      ['판매 수량', XN.cnt, 1],
      ['수량 비중', XN.pct],
      ['증감', XN.dlt],
      ['판매가', XN.won],
      ['매출', XN.won],
      ['매출 비중', XN.pct],
    ],
    L.map((x, i) => [
      i + 1,
      x.c,
      x.q,
      tq ? x.q / tq : 0,
      dl(x.q, C0[x.c] ? C0[x.c].q : null),
      Math.round(x.s),
      Math.round(pay[x.c || '미분류'] || 0),
      T.sales ? (pay[x.c || '미분류'] || 0) / T.sales : 0,
    ]),
    { boldCol: 1, filter: 1 },
  );
  K.grid('카테고리 일별 매출', '카테고리', M, 0);
  K.note('카테고리 일별 매출', '가로 날짜 × 세로 카테고리 · 할인이 적용된 매출');
  K.grid('카테고리 일별 수량', '카테고리', M, 1);
  K.note('카테고리 일별 수량', '가로 날짜 × 세로 카테고리 · 판매 수량');
}

export { homeSheet, salesSheet, termSheet, catSheet };
