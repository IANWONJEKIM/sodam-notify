/* BOARD 엑셀 도구 (boardxls.js 에서 나눔) — ExcelJS 부르기 · 시트·칸·표 그리기
   xlsKit(EX, head) = 새 파일 하나와 그 파일에 그리는 도구들 · head = 시트 제목 아래 '기간 …' 한 줄 */
import { WD, pk } from './util.js';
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
/* 증감 비율 · 비교할 값이 없으면 null */
function dl(a, b) {
  return a == null || b == null || !b ? null : (a - b) / Math.abs(b);
}
/* 'YYYY-MM-DD' → 엑셀 날짜 (글자가 아니라 진짜 날짜라 정렬·피벗·날짜 필터가 돼요) */
function xd(d) {
  return new Date(d + 'T00:00:00Z');
}
var DF = 'yyyy-mm-dd';
function xlsKit(EX, head) {
  var wb = new EX.Workbook(),
    list = [];
  wb.creator = '소담상회 BOARD';
  wb.created = new Date();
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
    cell(ws, 2, 1, head, {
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
        h: h[1] && h[1] !== DF ? 'right' : 'left',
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
  /* 원본 표: 첫 줄이 머리글이고 병합·꾸밈이 없어요 → 그대로 복사하거나 피벗으로 (원제님 2026-12-29 '후가공')
     H = [[머리글, 너비, 숫자 서식]] · o.fix = 왼쪽에 고정할 칸 수 · o.last = 필터에서 뺄 마지막 합계 줄 */
  function raw(name, H, rows, o) {
    o = o || {};
    var ws = wb.addWorksheet(name, {
      views: [{ state: 'frozen', xSplit: o.fix || 0, ySplit: 1 }],
      properties: { tabColor: { argb: o.tab || XC.mut } },
    });
    ws.columns = H.map((h) => ({
      width: h[1] || 11,
      style: { font: { name: XF, size: 10 }, numFmt: h[2] || 'General' },
    }));
    ws.addRow(H.map((h) => h[0]));
    H.forEach(function (h, i) {
      var c = ws.getCell(1, i + 1);
      c.font = { name: XF, size: 9, bold: true, color: { argb: XC.mut } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XC.soft } };
      c.alignment = { vertical: 'middle', horizontal: h[2] && h[2] !== DF ? 'right' : 'left' };
      if (h[0] instanceof Date) c.numFmt = 'm/d';
    });
    if (rows.length) ws.addRows(rows);
    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, rows.length + 1 - (o.last ? 1 : 0)), column: H.length },
    };
    return ws;
  }
  /* 날짜 × 묶음 표 (M = dayMatrix) · x = 칸의 몇 번째 값(2 매출(할인 포함) · 1 수량) · 합계는 수식이라 값을 고쳐도 따라가요 */
  function grid(name, first, M, x) {
    var n = M.ds.length,
      L = (i) => colName(i),
      rd = (v) => Math.round(v),
      sum = (a, b, v) => ({ formula: 'SUM(' + a + ':' + b + ')', result: rd(v) }),
      rows = M.rows.map((r, i) =>
        [r.k, sum('C' + (i + 2), L(n + 2) + (i + 2), r.t[x])].concat(M.ds.map((d) => (r.d[d] ? rd(r.d[d][x]) : null))),
      ),
      e = rows.length + 1;
    if (rows.length)
      rows.push(
        ['합계', sum('B2', 'B' + e, M.sum[x])].concat(
          M.ds.map((d, i) => sum(L(i + 3) + '2', L(i + 3) + e, M.tot[d][x])),
        ),
      );
    var ws = raw(
      name,
      [
        [first, 28],
        ['합계', 13, XN.won],
      ].concat(M.ds.map((d) => [xd(d), 10, XN.won])),
      rows,
      {
        fix: 2,
        last: rows.length > 0,
        tab: XC.acc,
      },
    );
    if (rows.length)
      ws.getRow(e + 1).eachCell((c) => {
        c.font = { name: XF, size: 10, bold: true };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XC.accs } };
      });
    return ws;
  }
  /* 안내 시트에 적을 설명 */
  function note(name, txt) {
    list.push([name, txt]);
  }
  return { wb, mk, cell, band, tiles, sec, table, raw, grid, note, list };
}
function colName(n) {
  var s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
function wk(d) {
  return WD[pk(d).getDay()];
}

export { loadExcel, xlsKit, XC, XN, DF, dl, xd, wk };
