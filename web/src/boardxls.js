/* BOARD 엑셀로 내보내기 (2026-12-10 정리: board.js 에서 떼어 냄 — 계산은 board.js 것을 그대로 써서 화면과 엑셀 숫자가 같아요)
   고른 기간의 매출 분석·상품·카테고리·브랜드 시트 (ExcelJS CDN) · 상회만 */
import {
  B,
  TODAY,
  won,
  num,
  POS /* 지금 매장 하루 기록 (board.js 가 바꾸면 여기서도 바로 · 모듈 내보내기는 살아 있는 값) */,
  dtype,
  DTN,
  agg,
  grossOf,
  period,
  prevOf,
  card,
  brandMap,
  prodRows,
  catRows,
  totS,
  totQ,
  invZero,
  brandData,
} from './board.js';
import { esc, toast, pad, pk, nn, md, WD, dk } from './util.js';
import { render } from './ui/render.js';
import { ic } from './ui/icons.js';
import { invItems } from './stock.js';
var XLS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js',
  xlsP = null;
function loadExcel() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (xlsP) return xlsP;
  xlsP = new Promise(function (res, rej) {
    var sc = document.createElement('script');
    sc.src = XLS_URL;
    sc.onload = () => (window.ExcelJS ? res(window.ExcelJS) : rej(new Error('exceljs')));
    sc.onerror = function () {
      xlsP = null;
      rej(new Error('exceljs'));
    };
    document.head.appendChild(sc);
  });
  return xlsP;
}
var REV_RATE = 0.1; /* 총 수익 = 매출의 10% (예전 대시보드와 같게) */
var XC = {
    acc: 'FF1E3A8A',
    accs: 'FFE9EEFB',
    ink: 'FF0F1420',
    mut: 'FF667085',
    line: 'FFE5E7EC',
    soft: 'FFF2F4F7',
    bar: 'FF8FA8F5',
    ok: 'FF22A06B',
    bad: 'FFE5484D',
    wh: 'FFFFFFFF',
    sub: 'FFC9D4F5',
  },
  XF = '맑은 고딕',
  XN = { won: '#,##0', pct: '0.0%', cnt: '#,##0', dlt: '▲ 0.0%;▼ 0.0%;0.0%', dlp: '▲ 0.00"%p";▼ 0.00"%p";0.00"%p"' };
/* 상품 DB 브랜드 → 상품 이름들 (판매 없는 브랜드도 성과표에 0원으로) */
function xlsBook(EX, P, opt) {
  var wb = new EX.Workbook();
  wb.creator = '소담상회 BOARD';
  wb.created = new Date();
  var T = agg(P.f, P.t),
    Q = prevOf(P),
    U = agg(Q.f, Q.t),
    now = new Date(),
    stamp = dk(now) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes()),
    per = md(P.f) + ' ~ ' + md(P.t) + ' (' + P.lbl + ')',
    cmp = '비교: ' + Q.lbl + ' (' + md(Q.f) + ' ~ ' + md(Q.t) + ')';
  function mk(name, cols) {
    var ws = wb.addWorksheet(name, {
      views: [{ showGridLines: false }],
      properties: { tabColor: { argb: XC.acc } },
      pageSetup: {
        paperSize: 9,
        orientation: 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
      },
    });
    cols.forEach((w, i) => (ws.getColumn(i + 1).width = w));
    ws.__r = 1;
    ws.__n = cols.length;
    return ws;
  }
  function cell(ws, r, c, v, o) {
    o = o || {};
    var x = ws.getCell(r, c);
    if (v !== undefined) x.value = v;
    x.font = { name: XF, size: o.sz || 10, bold: !!o.b, color: { argb: o.col || XC.ink } };
    x.alignment = {
      vertical: 'middle',
      horizontal: o.h || (typeof v === 'number' ? 'right' : 'left'),
      wrapText: !!o.wrap,
      indent: o.ind || 0,
    };
    if (o.fmt) x.numFmt = o.fmt;
    if ((o.fmt === XN.dlt || o.fmt === XN.dlp) && typeof v === 'number' && v && !o.col)
      x.font.color = { argb: v > 0 !== !!o.inv ? XC.ok : XC.bad };
    if (o.fill) x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: o.fill } };
    if (o.bd) x.border = o.bd;
    return x;
  }
  function band(ws, title) {
    var n = ws.__n;
    ws.mergeCells(1, 1, 1, n);
    cell(ws, 1, 1, '소담상회 성과 리포트 · ' + title, { sz: 15, b: true, col: XC.wh, fill: XC.acc, ind: 1 });
    ws.getRow(1).height = 34;
    ws.mergeCells(2, 1, 2, n);
    cell(ws, 2, 1, '기간 ' + per + '   ·   ' + cmp + '   ·   만든 시각 ' + stamp, {
      sz: 9,
      col: XC.mut,
      fill: XC.accs,
      ind: 1,
    });
    ws.getRow(2).height = 20;
    ws.__r = 4;
  }
  function tiles(ws, L) {
    var r = ws.__r,
      c = 1;
    L.forEach(function (t, i) {
      var main = i === 0,
        f = main ? XC.acc : XC.soft,
        fc = main ? XC.wh : XC.ink;
      ws.mergeCells(r, c, r, c + 1);
      ws.mergeCells(r + 1, c, r + 1, c + 1);
      ws.mergeCells(r + 2, c, r + 2, c + 1);
      cell(ws, r, c, t.k, { sz: 9, b: true, col: main ? XC.sub : XC.mut, fill: f, ind: 1 });
      cell(ws, r + 1, c, t.v, { sz: 16, b: true, col: fc, fill: f, fmt: t.fmt || XN.won, h: 'left', ind: 1 });
      var d = cell(ws, r + 2, c, t.d == null ? t.s || '' : t.d, {
        sz: 9,
        col: main || t.d == null ? (main ? XC.sub : XC.mut) : undefined,
        fill: f,
        fmt: t.df || XN.dlt,
        h: 'left',
        ind: 1,
        inv: t.inv,
      });
      if (t.d != null && !main) d.font.bold = true;
      c += 2;
    });
    ws.getRow(r + 1).height = 26;
    ws.__r = r + 4;
  }
  function sec(ws, t, sub, c0, n) {
    var r = ws.__r;
    c0 = c0 || 1;
    n = n || ws.__n;
    ws.mergeCells(r, c0, r, c0 + n - 1);
    var x = cell(ws, r, c0, t, { sz: 11.5, b: true });
    x.border = { bottom: { style: 'medium', color: { argb: XC.acc } } };
    if (sub)
      x.value = {
        richText: [
          { text: t, font: { name: XF, size: 11.5, bold: true, color: { argb: XC.ink } } },
          { text: '   ' + sub, font: { name: XF, size: 9, color: { argb: XC.mut } } },
        ],
      };
    ws.getRow(r).height = 22;
    ws.__r = r + 1;
  }
  /* 표: H = [[머리글, 숫자 서식, 칸 안 막대]] */
  function table(ws, H, rows, o) {
    o = o || {};
    var r = ws.__r,
      c0 = o.c0 || 1,
      thin = { style: 'thin', color: { argb: XC.line } };
    H.forEach((h, j) =>
      cell(ws, r, c0 + j, h[0], {
        sz: 9,
        b: true,
        col: XC.mut,
        fill: XC.soft,
        h: h[1] ? 'right' : 'left',
        bd: { bottom: { style: 'thin', color: { argb: XC.ink } } },
      }),
    );
    ws.getRow(r).height = 20;
    rows.forEach((R, i) =>
      R.forEach((v, j) =>
        cell(ws, r + 1 + i, c0 + j, v == null ? '' : v, {
          fmt: H[j][1] || undefined,
          bd: { bottom: thin },
          b: o.boldCol === j,
          col: o.mutCol === j ? XC.mut : undefined,
        }),
      ),
    );
    if (rows.length)
      H.forEach(function (h, j) {
        if (!h[2]) return;
        var col = ws.getColumn(c0 + j).letter;
        ws.addConditionalFormatting({
          ref: col + (r + 1) + ':' + col + (r + rows.length),
          rules: [
            {
              type: 'dataBar',
              minLength: 0,
              maxLength: 100,
              gradient: false,
              cfvo: [{ type: 'num', value: 0 }, { type: 'max' }],
              color: { argb: XC.bar },
            },
          ],
        });
      });
    if (!rows.length) {
      ws.mergeCells(r + 1, c0, r + 1, c0 + H.length - 1);
      cell(ws, r + 1, c0, '해당하는 데이터가 없어요', { col: XC.mut });
    }
    if (o.filter && rows.length)
      ws.autoFilter = { from: { row: r, column: c0 }, to: { row: r + rows.length, column: c0 + H.length - 1 } };
    var end = r + 1 + Math.max(1, rows.length);
    if (!o.keep) ws.__r = end + 1;
    return end;
  }
  var dl = (a, b) => (a == null || b == null || !b ? null : (a - b) / Math.abs(b));
  /* 매출 분석 */
  if (opt.sales) {
    var hk0 = Object.keys(T.hours)
        .filter((x) => x !== '?')
        .map(Number),
      nc = Math.max(10, hk0.length ? Math.max.apply(null, hk0) - Math.min.apply(null, hk0) + 2 : 10),
      cw = [20];
    for (var ci = 1; ci < nc; ci++) cw.push(ci < 10 ? 12 : 9);
    var ws = mk('매출 분석', cw);
    band(ws, '매출 분석');
    tiles(ws, [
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
    sec(ws, '일별 매출', '구매 건수 · 객단가 · 판매 수량은 상품 시트와 같은 기준(전액 할인 포함)');
    table(
      ws,
      [
        ['날짜'],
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
          d,
          WD[pk(d).getDay()],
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
    sec(ws, '요일별 하루 평균 매출', '마감된 영업일 기준 (오늘 제외)');
    table(
      ws,
      [['요일'], ['영업일', XN.cnt], ['하루 평균 매출', XN.won, 1], ['하루 평균 구매', XN.cnt], ['객단가', XN.won]],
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
      sec(ws, '요일 × 시간대 매출 지도', '그 요일 하루 평균 · 진할수록 매출이 커요', 1, Math.min(ws.__n, nh + 1));
      var r0 = ws.__r;
      cell(ws, r0, 1, '', { fill: XC.soft });
      for (var x = 0; x < nh; x++)
        cell(ws, r0, x + 2, hs + x + '시', { sz: 9, b: true, col: XC.mut, fill: XC.soft, h: 'center' });
      wdO.forEach(function (w, i) {
        cell(ws, r0 + 1 + i, 1, WD[w], { b: true, h: 'center', fill: XC.soft });
        for (var x2 = 0; x2 < nh; x2++) {
          var cc = T.hw[w + '|' + (hs + x2)];
          cell(ws, r0 + 1 + i, x2 + 2, cc ? Math.round(cc[0] / T.wd[w].n) : 0, {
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
    var dt = Object.keys(T.discT)
        .map((k) => [k, Math.round(T.discT[k]), T.disc ? T.discT[k] / T.disc : 0])
        .sort((a, b) => b[1] - a[1]),
      r1 = ws.__r;
    sec(ws, '할인 종류', '할인율 ' + ((T.discRate || 0) * 100).toFixed(2) + '% · 할인액 ' + won(T.disc) + '원', 1, 4);
    table(ws, [['할인'], ['할인액', XN.won, 1], ['비중', XN.pct]], dt, { keep: 1 });
    ws.__r = r1;
    var bk = ['1만 미만', '1~3만', '3~5만', '5~10만', '10~20만', '20만 이상'],
      bt = T.aovb.reduce((a, b) => a + b, 0);
    sec(ws, '구매 금액대', '구매 ' + T.orders + '건', 6, 4);
    var e2 = table(
      ws,
      [['금액대'], ['구매 건수', XN.cnt, 1], ['비중', XN.pct]],
      T.aovb.map((v, i) => [bk[i], v, bt ? v / bt : 0]),
      { c0: 6, keep: 1 },
    );
    ws.__r = Math.max(ws.__r, e2 + 2);
  }
  var BM = brandMap();
  /* 상품·카테고리 — 판매 수량 기준 · 금액은 판매가(정가 × 수량, 정산처럼) (원제님 2026-12-08) */
  if (opt.prod) {
    var wp = mk('상품·카테고리', [6, 34, 14, 18, 12, 10, 14, 10]);
    band(wp, '상품·카테고리');
    var tq = totQ(T),
      uq = totQ(U),
      C1 = catRows(T),
      C0 = catRows(U),
      cats = Object.values(C1)
        .filter((x) => x.q > 0 || x.s > 0)
        .sort((a, b) => b.q - a.q || b.s - a.s),
      PR = prodRows(T),
      seen = {};
    PR.forEach((p) => (seen[nn(p.n)] = 1));
    invZero().forEach(function (it) {
      var k = it.nn || nn(it.n);
      if (seen[k]) return;
      seen[k] = 1;
      PR.push({ n: it.n, s: 0, q: 0, c: it.c || '', zero: 1 });
    });
    PR.sort((a, b) => b.q - a.q || b.s - a.s || a.n.localeCompare(b.n, 'ko'));
    var sumS = PR.reduce((a, p) => a + p.s, 0),
      sumS0 = prodRows(U).reduce((a, p) => a + p.s, 0);
    tiles(wp, [
      { k: '판매 수량', v: tq, fmt: '#,##0"개"', d: dl(tq, uq) },
      {
        k: '판매된 상품',
        v: PR.filter((p) => p.q > 0).length,
        fmt: '#,##0"개"',
        s: '1개 이상 (전액 할인 포함)',
      },
      {
        k: '판매량 1위 카테고리',
        v: cats[0] ? cats[0].c : '—',
        s: cats[0] ? num(cats[0].q) + '개 · ' + ((cats[0].q / (tq || 1)) * 100).toFixed(1) + '%' : '',
      },
      { k: '판매가 합계', v: Math.round(sumS), d: dl(sumS, sumS0), s: '정가 × 수량' },
    ]);
    sec(wp, '카테고리', '판매 수량 순 · 증감은 ' + Q.lbl + ' 대비 · 판매가 = 정가 × 수량');
    table(
      wp,
      [['#'], ['카테고리'], ['판매 수량', XN.cnt, 1], ['수량 비중', XN.pct], ['증감', XN.dlt], ['판매가', XN.won]],
      cats.map((x, i) => [i + 1, x.c, x.q, tq ? x.q / tq : 0, dl(x.q, C0[x.c] ? C0[x.c].q : null), Math.round(x.s)]),
      { boldCol: 1 },
    );
    sec(
      wp,
      '상품별 판매',
      '전체 ' + PR.length + '개 · 판매 수량 순 · 안 팔린 상품(0개) 포함 · 머리글의 ▼로 정렬·필터할 수 있어요',
    );
    table(
      wp,
      [['#'], ['상품'], ['카테고리'], ['브랜드'], ['판매 수량', XN.cnt, 1], ['수량 비중', XN.pct], ['판매가', XN.won]],
      PR.map((x, i) => [i + 1, x.n, x.c, BM[nn(x.n)] || '', x.q, tq ? x.q / tq : 0, Math.round(x.s)]),
      { filter: 1, mutCol: 2 },
    );
  }
  /* 브랜드 — 판매 수량 기준 (하루 평균은 뺌) */
  if (opt.brand && (invItems() || []).length) {
    var wbd = mk('브랜드', [6, 28, 14, 12, 10, 10, 11, 14]);
    band(wbd, '브랜드');
    var D = brandData(P),
      byQ = D.byQ;
    tiles(wbd, [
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
      { k: '상위 10개 브랜드 비중', v: D.top10 / D.tq, fmt: '0%', s: '판매 수량 쏠림 정도' },
      {
        k: '새로 팔린 브랜드',
        v: D.cmpOk ? D.nw : '—',
        fmt: '#,##0"곳"',
        s: D.cmpOk ? Q.lbl + '엔 판매 없음' : '비교할 이전 데이터 없음',
      },
    ]);
    if (D.cmpOk) {
      var r2 = wbd.__r;
      sec(wbd, '많이 오른 브랜드', Q.lbl + ' 대비 · 수량', 1, 4);
      var e3 = table(
        wbd,
        [['#'], ['브랜드'], ['늘어난 수량', XN.cnt, 1], ['증감', XN.dlt]],
        D.up.map((x, i) => [i + 1, x.o.k, x.v, dl(x.o.q, x.o.q0)]),
        { keep: 1 },
      );
      wbd.__r = r2;
      sec(wbd, '많이 떨어진 브랜드', Q.lbl + ' 대비 · 수량', 5, 4);
      var e4 = table(
        wbd,
        [['#'], ['브랜드'], ['줄어든 수량', XN.cnt, 1], ['증감', XN.dlt]],
        D.dn.map((x, i) => [i + 1, x.o.k, -x.v, dl(x.o.q, x.o.q0)]),
        { c0: 5, keep: 1 },
      );
      wbd.__r = Math.max(e3, e4) + 2;
    }
    var L = D.all.slice().sort((a, b) => b.q - a.q || b.s - a.s || a.k.localeCompare(b.k, 'ko'));
    sec(wbd, '브랜드 성과표', '전체 ' + L.length + '곳 · 판매 수량 순 · 판매 없는 브랜드 포함 · 판매가 = 정가 × 수량');
    table(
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
      ]),
      { filter: 1, boldCol: 1 },
    );
    var rows = [];
    D.sold
      .slice()
      .sort((a, b) => b.q - a.q || b.s - a.s)
      .forEach((o) => o.ps.forEach((p) => (p.q > 0 || p.s > 0) && rows.push([o.k, p.n, p.q, Math.round(p.s)])));
    sec(wbd, '브랜드별 상품', '브랜드 판매 수량 순 · 그 안에서 상품 수량 순', 1, 4);
    table(wbd, [['브랜드'], ['상품'], ['판매 수량', XN.cnt, 1], ['판매가', XN.won]], rows);
  }
  return wb;
}
function xlsName(P) {
  var f = (k) => k.slice(2).replace(/-/g, '');
  return '소담상회_성과리포트_' + f(P.f) + '-' + f(P.t) + '.xlsx';
}
/* 엑셀 기간: 위에서 고른 기간 또는 직접 정한 날짜 (원제님 2026-12-03) */
function xlsPeriod() {
  var P = period();
  if (!B.xcus) return P;
  var f = B.xf || P.f,
    t = B.xt || P.t;
  return { f: f, t: t, lbl: md(f) + ' ~ ' + md(t) };
}
function xlsExport(btn) {
  var o = B.xopt;
  if (!o.sales && !o.prod && !o.brand) return toast('넣을 시트를 하나 이상 골라 주세요');
  var P = xlsPeriod();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(P.f) || !/^\d{4}-\d{2}-\d{2}$/.test(P.t))
    return toast('시작일과 끝나는 날을 골라 주세요');
  if (P.f > P.t) return toast('시작일이 끝나는 날보다 늦어요');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '만드는 중…';
  }
  loadExcel()
    .then((EX) => xlsBook(EX, P, o).xlsx.writeBuffer())
    .then(
      function (buf) {
        var url = URL.createObjectURL(
            new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
          ),
          a = document.createElement('a');
        a.href = url;
        a.download = xlsName(P);
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        toast('엑셀을 내려받았어요');
        B.xo = false;
        render();
      },
      function () {
        if (btn) {
          btn.disabled = false;
          btn.textContent = '내려받기';
        }
        toast('엑셀을 만들지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요');
      },
    );
}
function xlsPanel(P) {
  if (!B.xo) return '';
  var o = B.xopt,
    X = xlsPeriod(),
    td = TODAY();
  return card(
    '엑셀로 내보내기',
    md(X.f) + ' ~ ' + md(X.t),
    /* 기간: 위에서 고른 기간 그대로 · 직접 정하기(시작일~끝나는 날) */
    '<div class="stf"><button class="chip" data-act="bxcus" data-v="" aria-pressed="' +
      !B.xcus +
      '">위 기간 (' +
      esc(P.lbl) +
      ')</button><button class="chip" data-act="bxcus" data-v="1" aria-pressed="' +
      !!B.xcus +
      '">직접 정하기</button></div>' +
      (B.xcus
        ? '<div class="row xrange"><input class="inp" type="date" id="bx-f" max="' +
          td +
          '" value="' +
          esc(X.f) +
          '" aria-label="시작일"><span>~</span><input class="inp" type="date" id="bx-t" max="' +
          td +
          '" value="' +
          esc(X.t) +
          '" aria-label="끝나는 날"></div>'
        : '') +
      '<div class="stf">' +
      [
        ['sales', '매출 분석'],
        ['prod', '상품·카테고리'],
        ['brand', '브랜드'],
      ]
        .map(
          (x) =>
            '<button class="chip" data-act="bxpick" data-v="' +
            x[0] +
            '" aria-pressed="' +
            !!o[x[0]] +
            '">' +
            (o[x[0]] ? '✓ ' : '') +
            x[1] +
            '</button>',
        )
        .join('') +
      '</div><p class="small muted">고른 것마다 시트 하나씩 들어가요. 그래프는 칸 안의 막대와 색 지도로 보여 줘요.</p>' +
      '<div class="obtns"><button class="btn" data-act="bxgo">' +
      ic('download') +
      ' 내려받기</button><button class="btn ghost" data-act="bxls">닫기</button></div>',
  );
}

/* ── 동작 ── */

export { xlsExport, xlsPanel };
