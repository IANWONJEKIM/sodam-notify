/* 📊 BOARD (2026-12-01) — 예전 '성과 대시보드'를 앱 안으로. 직원 모두 봐요(원제님 결정)
   - 매출 = sales/{날짜} (서버가 실시간 매출 시트에서 5분마다 · 9/30~11/3은 예전 대시보드 기록, old:true)
   - 방문자·비고 = tables/visit (방문자 DB 시트) · 날씨 = tables/weather (날씨 시트) — 서버가 30분마다
   - 브랜드 = 상품 DB 제조사 (STOCK 재고 목록의 br, 상품 이름으로 맞춤)
   - kpi/{YYYY-MM} {t{지표:값}(직접 입력), auto(keep|grow|chal|adv), lvSrc(rule|manual), why, at, fin{at, dt{날짜:[매출,건수,구매율]}, lvl}} 관리자만 씀
     · 자동 목표 = 목표 달 직전 3개월(+작년 같은 달) 평균 × 수준(유지 1 · 성장 1.1 · 도전 1.2 · 모험 1.5)
     · 자동 수준 = 지난달 하루 목표 매출 달성일 70%↑ 한 단계 올림 · 50~70% 그대로 · 50%↓ 내림 (관리자가 그 달 처음 열 때 정해 저장)
     · 하루 목표 매출 = 월 목표 × (그 요일 평소 매출 ÷ 그 달 영업일 평소 매출 합) × 날씨 보정(12월부터)
     · 지난달은 관리자가 열 때 하루 목표를 fin.dt 에 고정 (규칙이 바뀌어도 기록은 그대로)
   - board/cfg {closed[요일], hol[날짜]} 정기 휴무·임시 공휴일 (관리자) */
import { S, UN, isAdmin, narrow } from './state.js';
import { needSales, salesDays, salesReady } from './salesdb.js';
import { esc, toast, errMsg, pk, addD, nn, md, n0, WD, dk } from './util.js';
import { dref, dcol } from './store.js';
import { render } from './ui/render.js';
import { ic } from './ui/icons.js';
import { invItems, invVer, fixProds, nameBrand, startStock, isStop } from './stock.js';
import { ppPage, ckDue, startPeople } from './peopletab.js';
import { xlsExport, xlsPanel } from './boardxls.js';
import { dayTarget, FROZE, freezeKPI, kmon, kpiSetHTML, kpiViewHTML, saveKPI } from './boardkpi.js';

var B = {
  xopt: { sales: 1, prod: 1, brand: 1 },
  v: 'home',
  store: 'sang' /* 매출·상품·카테고리: 소담상회 sang · 소담이츠 eats · 통합 all (원제님 2026-12-05) */,
  pre: '28',
  dtf: '',
  cmpv: 'm',
  achv: 'm',
  psq: '',
  brs: 'qd',
  prs: 'qd',
  brc: '',
};
var ON = false,
  CU = [];
/* POS = 지금 그리는 매장의 하루 매출 (평소엔 상회 SANG · 매출·상품 화면에서 이츠·통합을 고르면 그리는 동안만 바꿔 끼움) */
var SANG = {},
  EATS = {},
  POS = SANG,
  STO = 'sang',
  SH = {},
  WX = null,
  KPI = {},
  SET = { closed: [1], hol: [] },
  LD = { pos: false, kpi: false, cfg: false, sh: false, eats: false };
var VER = 0,
  RC = {},
  RCV = -1;
var KR_HOLI = {};
[
  /* 2025 (매출 기록이 2025-09-30부터 있어서 KPI 표본·요일 비중에 필요) */
  '2025-01-01',
  '2025-01-27',
  '2025-01-28',
  '2025-01-29',
  '2025-01-30',
  '2025-03-01',
  '2025-03-03',
  '2025-05-05',
  '2025-05-06',
  '2025-06-03',
  '2025-06-06',
  '2025-08-15',
  '2025-10-03',
  '2025-10-05',
  '2025-10-06',
  '2025-10-07',
  '2025-10-08',
  '2025-10-09',
  '2025-12-25',
  '2026-01-01',
  '2026-02-16',
  '2026-02-17',
  '2026-02-18',
  '2026-03-01',
  '2026-03-02',
  '2026-05-05',
  '2026-05-24',
  '2026-05-25',
  '2026-06-03',
  '2026-06-06',
  '2026-08-15',
  '2026-08-17',
  '2026-09-24',
  '2026-09-25',
  '2026-09-26',
  '2026-10-03',
  '2026-10-05',
  '2026-10-09',
  '2026-12-25',
  '2027-01-01',
  '2027-02-06',
  '2027-02-07',
  '2027-02-08',
  '2027-02-09',
  '2027-03-01',
  '2027-05-01',
  '2027-05-03',
  '2027-05-05',
  '2027-05-13',
  '2027-06-06',
  '2027-07-17',
  '2027-07-19',
  '2027-08-15',
  '2027-08-16',
  '2027-09-14',
  '2027-09-15',
  '2027-09-16',
  '2027-10-03',
  '2027-10-04',
  '2027-10-09',
  '2027-10-11',
  '2027-12-25',
  '2027-12-27',
].forEach((d) => (KR_HOLI[d] = 1));

/* ── 작은 도구 ── */
function dDiff(a, b) {
  return Math.round((pk(b) - pk(a)) / 864e5);
}
function TODAY() {
  return dk(new Date());
}
function won(n) {
  return n == null || !isFinite(n) ? '—' : Math.round(n).toLocaleString('ko-KR');
}
function wonS(n) {
  if (n == null || !isFinite(n)) return '—';
  var a = Math.abs(n);
  if (a >= 1e8) return (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + '억';
  if (a >= 1e4) return (n / 1e4).toFixed(a >= 1e6 ? 0 : 1).replace(/\.0$/, '') + '만';
  return Math.round(n).toLocaleString('ko-KR');
}
function pct(n, dg) {
  return n == null || !isFinite(n) ? '—' : (n * 100).toFixed(dg == null ? 1 : dg) + '%';
}
function num(n, dg) {
  return n == null || !isFinite(n)
    ? '—'
    : (+n).toLocaleString('ko-KR', { maximumFractionDigits: dg || 0, minimumFractionDigits: dg || 0 });
}
function div(a, b) {
  return b ? a / b : null;
}
function q(arr, p) {
  if (!arr.length) return null;
  var a = arr.slice().sort((x, y) => x - y),
    i = (a.length - 1) * p,
    lo = Math.floor(i),
    hi = Math.ceil(i);
  return a[lo] + (a[hi] - a[lo]) * (i - lo);
}
function mean(a) {
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
}
function dmax(a) {
  var m = 0;
  a.forEach((v) => v > m && (m = v));
  return m;
}
function noop() {}
function soon() {
  VER++;
  if (S.tab === 'board') render();
}
function cache(k, f) {
  if (RCV !== VER) {
    RC = {};
    RCV = VER;
  }
  k = STO + '|' + invVer() + '|' + k; /* 매장마다 따로 · 재고·이름 바뀜이 오면 다시 */
  if (!(k in RC)) RC[k] = f();
  return RC[k];
}

/* ── 데이터 ── */
function loadTable(k) {
  return dref('tables/' + k)
    .get()
    .then(function (m) {
      var x = m.data();
      if (!x || !x.chunks) return { cols: [], rows: [] };
      var jobs = [];
      for (var i = 0; i < x.chunks; i++) jobs.push(dref('tables/' + k + '/rows/' + i).get());
      return Promise.all(jobs).then(function (L) {
        var rows = [];
        L.forEach((d) => (rows = rows.concat(JSON.parse((d.data() || {}).j || '[]'))));
        return { cols: x.cols || [], rows: rows };
      });
    });
}
function nOrNull(v) {
  if (v === '' || v == null) return null;
  var x = parseFloat(String(v).replace(/[,\s]/g, ''));
  return isFinite(x) ? x : null;
}
/* 방문자 DB: A 날짜 · C 방문자 · D 구매건수 · E 매출(소담상회) · J 매출(소담이츠) · N 비고 */
function setVisit(t) {
  SH = {};
  t.rows.forEach(function (r) {
    var d = String(r[0] || '').trim();
    if (!/^\d{4}-\d\d-\d\d$/.test(d)) return;
    var vis = n0(r[2]),
      buy = n0(r[3]),
      off = n0(r[4]),
      onl = n0(r[9]),
      note = String(r[13] || '')
        .replace(/^[\s\-–·]+/, '')
        .trim();
    if (!vis && !buy && !off && !onl && !note) return;
    SH[d] = { vis: vis || null, buy: buy || null, sales: off + onl || null, note: note };
  });
}
function setWeather(t) {
  var H = t.cols.map((c) => String(c || '').trim()),
    ix = (n) => H.indexOf(n),
    iD = ix('날짜');
  WX = {};
  if (iD < 0) return;
  var C = {
    lab: ix('날씨'),
    tmax: ix('최고기온'),
    tmin: ix('최저기온'),
    fmax: ix('체감최고'),
    bmm: ix('영업중 강수량(mm)'),
    bh: ix('영업중 비온시간(h)'),
    pp: ix('강수확률(%)'),
    kind: ix('구분'),
  };
  t.rows.forEach(function (r) {
    var d = String(r[iD] || '');
    if (!/^\d{4}-\d\d-\d\d$/.test(d)) return;
    var o = {};
    Object.keys(C).forEach(function (k) {
      var v = C[k] < 0 ? '' : r[C[k]];
      o[k] = k === 'lab' || k === 'kind' ? String(v || '') : nOrNull(v);
    });
    WX[d] = o;
  });
}
function onSales() {
  SANG = salesDays(); /* 계정을 바꾸면 새 객체 */
  if (STO === 'sang') POS = SANG;
  LD.pos = true;
  soon();
  freezeKPI();
}
function startBoard() {
  if (ON) return;
  ON = true;
  startStock();
  UN.push(function () {
    CU.forEach(function (f) {
      try {
        f();
      } catch {}
    });
    CU = [];
    ON = false;
    SANG = {};
    EATS = {};
    POS = SANG;
    STO = 'sang';
    KPI = {};
    LD = { pos: false, kpi: false, cfg: false, sh: false, eats: false };
    Object.keys(FROZE).forEach((k) => delete FROZE[k]); /* boardkpi.js 칸이라 비우기만 */
  });
  /* 상회 하루 매출 = 앱 공용 매출(salesdb) · 처음엔 최근 14달만, '전체'·검산 등 더 필요한 화면에서 더 받아요 (검수 A4) */
  SANG = salesDays();
  POS = SANG;
  needSales(salesFrom(), onSales);
  if (salesReady(salesFrom())) setTimeout(onSales);
  /* 소담이츠 하루 매출 = 토스플레이스 API (서버가 pos/eats/days 에 상회와 같은 모양으로) */
  CU.push(
    dcol('pos/eats/days').onSnapshot(function (s) {
      s.docChanges().forEach(function (c) {
        if (c.type === 'removed') delete EATS[c.doc.id];
        else EATS[c.doc.id] = c.doc.data();
      });
      LD.eats = true;
      soon();
    }, noop),
  );
  CU.push(
    dcol('kpi').onSnapshot(function (s) {
      KPI = {};
      s.forEach((d) => (KPI[d.id] = d.data()));
      LD.kpi = true;
      soon();
      freezeKPI();
    }, noop),
  );
  CU.push(
    dref('board/cfg').onSnapshot(function (d) {
      var x = d.data() || {};
      SET = { closed: x.closed || [1], hol: x.hol || [] };
      LD.cfg = true;
      soon();
    }, noop),
  );
  Promise.all([loadTable('visit'), loadTable('weather')]).then(
    function (r) {
      setVisit(r[0]);
      setWeather(r[1]);
      LD.sh = true;
      soon();
      freezeKPI();
    },
    function () {
      LD.sh = true;
      WX = {};
      soon();
    },
  );
}

/* ── 평일 / 주말·공휴일 ── */
function isHol(d) {
  return !!KR_HOLI[d] || (SET.hol || []).indexOf(d) >= 0;
}
function isWE(d) {
  var w = pk(d).getDay();
  return w === 0 || w === 6 || isHol(d);
}
function dtype(d) {
  return isWE(d) ? 'we' : 'wd';
}
var DTN = { wd: '평일', we: '주말·공휴일' };
function bkt(d) {
  var w = pk(d).getDay();
  return w >= 1 && w <= 5 && isHol(d) ? 'H' : String(w);
}
function closedSet() {
  var s = {};
  (SET.closed || []).forEach((w) => (s[w] = 1));
  return s;
}
function datesIn(f, t) {
  var out = [],
    k = f;
  while (k <= t) {
    out.push(k);
    k = addD(k, 1);
  }
  return out;
}
function mEnd(mon) {
  return dk(new Date(+mon.slice(0, 4), +mon.slice(5), 0));
}
function openDays(mon) {
  var cl = closedSet();
  return datesIn(mon + '-01', mEnd(mon)).filter((k) => !cl[pk(k).getDay()]);
}

/* ── 날씨: 비(영업시간 1mm·3시간 이상) > 추위(체감최고 2° 이하) > 보통 · 하루 목표 보정은 12월부터 ── */
var WX_FROM = '2026-12',
  WX_RAIN_MM = 1,
  WX_RAIN_H = 3,
  WX_COLD = 2,
  WX_K = 3,
  WX_MINN = 5;
function wxCls(d) {
  var w = WX && WX[d];
  if (!w || w.bmm == null) return null;
  if (w.bmm >= WX_RAIN_MM || (w.bh != null && w.bh >= WX_RAIN_H)) return 'rain';
  if (w.fmax != null && w.fmax <= WX_COLD) return 'cold';
  return 'ok';
}
var WXI = { rain: '☔', cold: '🥶', ok: '' };
function wxFactors(mon) {
  return cache('W|' + mon, function () {
    var d0 = mon + '-01',
      w0 = monBack(d0, 14),
      G = { WD: { ok: [], rain: [], cold: [], all: 0 }, WE: { ok: [], rain: [], cold: [], all: 0 } };
    Object.keys(POS)
      .sort()
      .forEach(function (d) {
        /* 최근 14달만 (불러온 양에 따라 목표가 바뀌지 않게, 검수 A4) */
        if (d >= d0 || d < w0 || !(POS[d].sales > 0)) return;
        var c = wxCls(d);
        if (!c) return;
        var g = dtype(d) === 'we' ? 'WE' : 'WD';
        G[g][c].push(POS[d].sales);
        G[g].all++;
      });
    var out = { g: {}, n: 0 };
    ['WD', 'WE'].forEach(function (g) {
      var b = q(G[g].ok, 0.5);
      G[g].r = {};
      ['rain', 'cold'].forEach((c) => (G[g].r[c] = b ? G[g][c].map((v) => v / b) : []));
    });
    ['WD', 'WE'].forEach(function (g) {
      var o = { f: { ok: 1 }, p: {} },
        tot = G[g].all;
      ['rain', 'cold'].forEach(function (c) {
        var own = G[g].r[c],
          pool = G.WD.r[c].concat(G.WE.r[c]),
          arr = own.length >= WX_MINN ? own : pool.length >= 3 ? pool : null;
        var f = arr ? (arr.length * q(arr, 0.5) + WX_K) / (arr.length + WX_K) : 1;
        o.f[c] = Math.max(0.5, Math.min(1, f));
      });
      ['ok', 'rain', 'cold'].forEach((c) => (o.p[c] = tot ? G[g][c].length / tot : c === 'ok' ? 1 : 0));
      o.E = o.p.ok + o.p.rain * o.f.rain + o.p.cold * o.f.cold || 1;
      o.n = tot;
      out.g[g] = o;
      out.n += tot;
    });
    return out;
  });
}
function wxMul(d) {
  if (d.slice(0, 7) < WX_FROM) return 1;
  var c = wxCls(d);
  if (!c) return 1;
  var o = wxFactors(d.slice(0, 7)).g[dtype(d) === 'we' ? 'WE' : 'WD'];
  if (!o || !o.n) return 1;
  return o.f[c] / o.E;
}
function wxTag(d) {
  var w = WX && WX[d],
    c = wxCls(d);
  if (!w) return '';
  var lab = c === 'ok' && /비|뇌우/.test(w.lab || '') ? '약한 비' : w.lab || '',
    t =
      (c && c !== 'ok' ? WXI[c] + ' ' : '') +
      lab +
      (w.tmax != null ? ' ' + Math.round(w.tmax) + '°/' + Math.round(w.tmin) + '°' : '');
  return '<span class="pill' + (c === 'rain' || c === 'cold' ? ' warn' : '') + '">' + esc(t) + '</span>';
}

/* KPI 화면에 보여 줄 날씨 보정값 */
function wxNote(mon) {
  if (mon < WX_FROM) return '<p class="small muted">날씨 보정은 ' + +WX_FROM.slice(5) + '월 목표부터 적용돼요.</p>';
  if (!WX) return '';
  var g = wxFactors(mon).g,
    pc = (v) => (v >= 1 ? '보정 없음' : '−' + Math.round((1 - v) * 100) + '%');
  return (
    '<p class="small"><b>날씨 보정 (' +
    +mon.slice(5) +
    '월 고정)</b> 비 오는 날 평일 ' +
    pc(g.WD.f.rain) +
    ' · 주말 ' +
    pc(g.WE.f.rain) +
    ' / 추운 날 평일 ' +
    pc(g.WD.f.cold) +
    ' · 주말 ' +
    pc(g.WE.f.cold) +
    '</p><p class="small muted">비 = 영업시간(11~20시) 강수 1mm 이상 또는 3시간 이상, 추위 = 체감 최고기온 2° 이하. 그 달 전까지 기록에서 이런 날 매출이 보통 날보다 얼마나 낮았는지(중앙값)로 정하고, 표본이 적으면 100% 쪽으로 당겨요. 그만큼 보통 날 목표가 조금 높아져서 월 목표는 그대로예요. 예보가 있는 날은 예보로 미리 적용돼요.</p>'
  );
}

/* ── 집계 ── */
function addMap(a, b) {
  for (var k in b) {
    if (Array.isArray(b[k])) {
      var x = a[k] || (a[k] = b[k].map((v) => (typeof v === 'number' ? 0 : v)));
      b[k].forEach((v, i) => typeof v === 'number' && (x[i] += v));
    } else a[k] = (a[k] || 0) + b[k];
  }
}
/* 통합 = 상회 + 이츠를 날마다 더함 (VER 이 바뀔 때만 다시) */
var ALL = {},
  ALLV = -1;
function mergeDay(a, b) {
  if (!a || !b) return a || b;
  var o = { d: a.d || b.d, hours: {}, cats: {}, prods: {}, discT: {}, internal: { n: 0, q: 0, v: 0 } };
  ['sales', 'disc', 'orders', 'qty', 'cancelN', 'cancelAmt', 'multi'].forEach(
    (k) => (o[k] = (a[k] || 0) + (b[k] || 0)),
  );
  o.gross = grossOf(a) + grossOf(b);
  [a, b].forEach(function (p) {
    ['hours', 'cats', 'discT'].forEach((k) => addMap(o[k], p[k] || {}));
    addMap(o.prods, normProds(p.prods || {}));
    ['n', 'q', 'v'].forEach((k) => (o.internal[k] += (p.internal || {})[k] || 0));
  });
  o.size = [0, 1, 2, 3, 4].map((i) => ((a.size || [])[i] || 0) + ((b.size || [])[i] || 0));
  o.aovb = [0, 1, 2, 3, 4, 5].map((i) => ((a.aovb || [])[i] || 0) + ((b.aovb || [])[i] || 0));
  o.maxOrder = Math.max(a.maxOrder || 0, b.maxOrder || 0);
  return o;
}
function allDays() {
  if (ALLV === VER) return ALL;
  ALL = {};
  Object.keys(SANG)
    .concat(Object.keys(EATS))
    .forEach((d) => d in ALL || (ALL[d] = mergeDay(SANG[d], EATS[d])));
  ALLV = VER;
  return ALL;
}
var STORES = [
  ['sang', '소담상회'],
  ['eats', '소담이츠'],
  ['all', '통합'],
];
var STORE_V = ['sales', 'prod'];
/* 지금 화면이 쓰는 매장 (매출·상품·카테고리만 고를 수 있어요, 나머지는 늘 상회) */
function storeOf() {
  return STORE_V.indexOf(B.v) >= 0 ? B.store : 'sang';
}
function withStore(k, f) {
  var p0 = POS,
    s0 = STO;
  POS = k === 'eats' ? EATS : k === 'all' ? allDays() : SANG;
  STO = k;
  try {
    return f();
  } finally {
    POS = p0;
    STO = s0;
  }
}
function agg(f, t, only) {
  return cache('A|' + f + '|' + t + '|' + (only || ''), function () {
    var T = {
        sales: 0,
        gross: 0,
        disc: 0,
        orders: 0,
        qty: 0,
        cancelN: 0,
        cancelAmt: 0,
        multi: 0,
        hours: {},
        cats: {},
        prods: {},
        discT: {},
        internal: { n: 0, q: 0, v: 0 },
        size: [0, 0, 0, 0, 0],
        aovb: [0, 0, 0, 0, 0, 0],
        posDays: 0,
        vis: 0,
        visDays: 0,
        cDays: 0,
        cSales: 0,
        cOrders: 0,
        jVis: 0,
        jSales: 0,
        jOrders: 0,
        days: [],
        wd: {},
        hw: {},
      },
      td = TODAY();
    datesIn(f, t).forEach(function (d) {
      if (only && dtype(d) !== only) return;
      var p = POS[d],
        s = SH[d],
        w = pk(d).getDay();
      if (p) {
        T.posDays++;
        ['sales', 'disc', 'orders', 'qty', 'cancelN', 'cancelAmt', 'multi'].forEach((k) => (T[k] += p[k] || 0));
        T.gross += grossOf(p);
        addMap(T.hours, p.hours || {});
        addMap(T.cats, p.cats || {});
        addMap(T.prods, normProds(fixProds(p.prods || {}))); /* 옛 이름 매출은 지금 이름으로 (stock.js nameMap) */
        addMap(T.discT, p.discT || {});
        ['n', 'q', 'v'].forEach((k) => (T.internal[k] += (p.internal || {})[k] || 0));
        (p.size || []).forEach((v, i) => (T.size[i] += v));
        (p.aovb || []).forEach((v, i) => (T.aovb[i] += v));
        /* 하루 평균에는 마감된 날만 (오늘은 영업 중) */
        if (d < td) {
          T.cDays++;
          T.cSales += p.sales;
          T.cOrders += p.orders;
          var W = T.wd[w] || (T.wd[w] = { n: 0, sales: 0, orders: 0 });
          W.n++;
          W.sales += p.sales;
          W.orders += p.orders;
          Object.keys(p.hours || {}).forEach(function (h) {
            var c = T.hw[w + '|' + h] || (T.hw[w + '|' + h] = [0, 0]);
            c[0] += p.hours[h][0];
            c[1] += p.hours[h][1];
          });
        }
      }
      if (s) {
        if (s.vis) {
          T.vis += s.vis;
          T.visDays++;
        }
        if (p && s.vis) {
          T.jVis += s.vis;
          T.jSales += p.sales;
          T.jOrders += p.orders;
        }
      }
      if (p || s) T.days.push(d);
    });
    T.aov = div(T.sales, T.orders);
    T.daily = div(T.cSales, T.cDays);
    T.conv = div(T.jOrders, T.jVis);
    T.visD = div(T.vis, T.visDays);
    T.discRate = div(T.disc, T.gross);
    T.cancelRate = div(T.cancelN, T.orders + T.cancelN);
    T.ordersD = div(T.cOrders, T.cDays);
    return T;
  });
}
/* 이 화면에 필요한 가장 이른 날 (검수 A4, 원제님 2026-12-11)
   기본 = 14달 전 1일 (KPI 자동 목표: 직전 3달 + 작년 같은 달 · 지난달 고정) · '전체'·검산 = 처음부터('') */
function monBack(ym1, n) {
  var d = pk(ym1);
  d.setMonth(d.getMonth() - n);
  return dk(d);
}
function salesFrom() {
  var td = TODAY(),
    need = monBack(td.slice(0, 8) + '01', 14);
  if (B.v === 'chk' || B.pre === 'all' || (B.v === 'kpi' && B.kpre === 'all')) return '';
  var P = period(),
    Q = prevOf(P),
    K = B.v === 'kpi' ? monBack(periodOf(B.kpre || 'month', B.kcf, B.kct).f.slice(0, 8) + '01', 13) : need;
  return [need, P.f, Q.f, K].sort()[0];
}
function firstDay() {
  return Object.keys(POS)
    .filter((d) => POS[d].sales > 0)
    .sort()[0];
}
/* 기간 (원제님 2026-12-04: 오늘·어제·기간 선택 더함) */
var PRE = [
  ['today', '오늘'],
  ['yday', '어제'],
  ['month', '이번 달'],
  ['last', '지난 달'],
  ['7', '최근 7일'],
  ['28', '최근 4주'],
  ['all', '전체'],
  ['cus', '기간 선택'],
];
/* 할인 포함 매출(할인 전 금액, 원제님 2026-12-04 보고용) · 예전 기록에 gross 가 없으면 매출 + 할인액 */
function grossOf(p) {
  return p.gross || (p.sales || 0) + (p.disc || 0);
}
function period() {
  return periodOf(B.pre, B.cf, B.ct);
}
function periodOf(pre, cf, ct) {
  var td = TODAY(),
    f,
    t,
    lbl;
  if (pre === 'today') {
    f = t = td;
    lbl = '오늘';
  } else if (pre === 'yday') {
    f = t = addD(td, -1);
    lbl = '어제';
  } else if (pre === 'cus') {
    f = cf || td.slice(0, 8) + '01';
    t = ct || td;
    if (t > td) t = td;
    if (f > t) f = t;
    lbl = md(f) + ' ~ ' + md(t);
  } else if (pre === 'last') {
    var d = pk(td.slice(0, 8) + '01');
    d.setDate(0);
    t = dk(d);
    f = t.slice(0, 8) + '01';
    lbl = '지난 달';
  } else if (pre === '7') {
    t = td;
    f = addD(t, -6);
    lbl = '최근 7일';
  } else if (pre === '28') {
    t = td;
    f = addD(t, -27);
    lbl = '최근 4주';
  } else if (pre === 'all') {
    f = firstDay() || td;
    t = td;
    lbl = '전체';
  } else {
    f = td.slice(0, 8) + '01';
    t = td;
    lbl = '이번 달';
  }
  return { f: f, t: t, lbl: lbl };
}
function prevOf(P) {
  if (B.pre === 'month') {
    var d = pk(P.f);
    d.setMonth(d.getMonth() - 1);
    var f = dk(d),
      t = addD(f, dDiff(P.f, P.t)),
      lp = addD(P.f, -1);
    return { f: f, t: t > lp ? lp : t, lbl: '지난 달 같은 기간' };
  }
  if (B.pre === 'last') {
    var d2 = pk(P.f);
    d2.setMonth(d2.getMonth() - 1);
    return { f: dk(d2), t: addD(P.f, -1), lbl: '그 전 달' };
  }
  var n = dDiff(P.f, P.t) + 1;
  return { f: addD(P.f, -n), t: addD(P.f, -1), lbl: n === 1 ? '전날' : '직전 ' + n + '일' };
}

/* ── 그리기 도구 ── */
function delta(cur, prev, dir, isPct) {
  if (cur == null || prev == null || !isFinite(cur) || !isFinite(prev) || (!isPct && !prev))
    return '<span class="bd flat">비교 없음</span>';
  var ch = isPct ? cur - prev : (cur - prev) / Math.abs(prev),
    good = dir * ch > 0,
    txt = isPct
      ? (ch >= 0 ? '+' : '') + (ch * 100).toFixed(2) + '%p'
      : (ch >= 0 ? '+' : '') + (ch * 100).toFixed(1) + '%';
  return (
    '<span class="bd ' +
    (Math.abs(ch) < 1e-9 ? 'flat' : good ? 'up' : 'down') +
    '">' +
    (ch > 0 ? '▲' : ch < 0 ? '▼' : '') +
    txt +
    '</span>'
  );
}
function tile(k, v, unit, d, cls) {
  return (
    '<div class="btile' +
    (cls ? ' ' + cls : '') +
    '"><span class="k">' +
    k +
    '</span><span class="v">' +
    v +
    (unit ? '<small>' + unit + '</small>' : '') +
    '</span>' +
    (d || '') +
    '</div>'
  );
}
function card(title, sub, body, extra) {
  return (
    '<section class="bcard"><div class="bhd"><h3>' +
    title +
    (sub ? ' <small>' + sub + '</small>' : '') +
    '</h3>' +
    (extra || '') +
    '</div>' +
    body +
    '</section>'
  );
}
function hbars(items, opt) {
  opt = opt || {};
  if (!items.length) return '<p class="muted small">' + (opt.empty || '데이터가 없어요.') + '</p>';
  var mx = dmax(items.map((x) => Math.abs(x.v)));
  return (
    '<div class="bhb">' +
    items
      .map(
        (x) =>
          '<div class="hb"><span class="n">' +
          esc(x.n) +
          '</span><span class="tr"><i class="' +
          (x.c || '') +
          '" style="width:' +
          (mx ? (Math.max(0, Math.abs(x.v)) / mx) * 100 : 0) +
          '%"></i></span><span class="vv">' +
          x.lab +
          (x.sub ? ' <small>' + x.sub + '</small>' : '') +
          '</span></div>',
      )
      .join('') +
    '</div>'
  );
}
function seg(act, cur, list) {
  return (
    '<div class="stf">' +
    list
      .map(
        (x) =>
          '<button class="chip" data-act="' +
          act +
          '" data-v="' +
          x[0] +
          '" aria-pressed="' +
          (cur === x[0]) +
          '">' +
          x[1] +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}
function niceMax(v) {
  if (!v) return 1;
  var e = Math.pow(10, Math.floor(Math.log10(v))),
    f = v / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
}
/* 일별 막대(매출) + 목표 눈금 + 방문자 선 · 막대를 누르면 아래 줄에 그날 값 */
function dailyChart(days) {
  var W = narrow() ? 360 : 720,
    H = narrow() ? 200 : 230,
    m = { l: 40, r: 34, t: 10, b: 24 },
    iw = W - m.l - m.r,
    ih = H - m.t - m.b;
  var rows = days.map(function (d) {
    var p = POS[d],
      s = SH[d];
    return {
      d: d,
      so: p ? p.sales : null,
      vis: (s && s.vis) || null,
      note: (s && s.note) || '',
      tg: null /* 숫자 화면엔 목표를 안 그려요 (원제님 2026-12-08: 목표는 KPI 메뉴에서만) */,
    };
  });
  var mx = niceMax(Math.max(dmax(rows.map((r) => r.so || 0)), dmax(rows.map((r) => r.tg || 0)))),
    vmx = niceMax(dmax(rows.map((r) => r.vis || 0))),
    bw = iw / Math.max(1, rows.length),
    g = '';
  for (var i = 0; i <= 4; i++) {
    var y = m.t + ih - (ih * i) / 4;
    g +=
      '<line class="gl" x1="' +
      m.l +
      '" x2="' +
      (W - m.r) +
      '" y1="' +
      y +
      '" y2="' +
      y +
      '"/><text class="ax" x="' +
      (m.l - 4) +
      '" y="' +
      (y + 3) +
      '" text-anchor="end">' +
      wonS((mx * i) / 4) +
      '</text>' +
      (vmx > 1
        ? '<text class="ax" x="' + (W - m.r + 4) + '" y="' + (y + 3) + '">' + num((vmx * i) / 4) + '</text>'
        : '');
  }
  var step = Math.ceil(rows.length / (narrow() ? 6 : 12));
  rows.forEach(function (r, i) {
    var x = m.l + i * bw,
      pw = Math.max(1, bw * 0.72),
      px = x + (bw - pw) / 2,
      sel = B.sel === r.d;
    if (isWE(r.d)) g += '<rect x="' + x + '" y="' + m.t + '" width="' + bw + '" height="' + ih + '" class="we"/>';
    if (sel) g += '<rect x="' + x + '" y="' + m.t + '" width="' + bw + '" height="' + ih + '" class="sel"/>';
    if (r.so != null) {
      var h1 = (ih * Math.max(0, r.so)) / mx;
      g +=
        '<rect x="' +
        px +
        '" y="' +
        (m.t + ih - h1) +
        '" width="' +
        pw +
        '" height="' +
        h1 +
        '" rx="1.5" class="bar' +
        (r.tg && r.so < r.tg && r.d < TODAY() ? ' miss' : '') +
        '"/>';
    }
    if (r.tg && r.tg <= mx) {
      var ty = m.t + ih - (ih * r.tg) / mx;
      g += '<line x1="' + (px - 1) + '" x2="' + (px + pw + 1) + '" y1="' + ty + '" y2="' + ty + '" class="tg"/>';
    }
    if (r.note) g += '<circle cx="' + (x + bw / 2) + '" cy="' + (m.t + ih + 5) + '" r="2.5" class="nt"/>';
    if (i % step === 0)
      g +=
        '<text class="ax' +
        (isWE(r.d) ? ' we' : '') +
        '" x="' +
        (x + bw / 2) +
        '" y="' +
        (H - 4) +
        '" text-anchor="middle">' +
        +r.d.slice(5, 7) +
        '/' +
        +r.d.slice(8) +
        '</text>';
    g +=
      '<rect data-act="bdaysel" data-v="' +
      r.d +
      '" x="' +
      x +
      '" y="' +
      m.t +
      '" width="' +
      bw +
      '" height="' +
      (ih + 12) +
      '" fill="transparent"/>';
  });
  if (vmx > 1) {
    var path = '',
      on = false;
    rows.forEach(function (r, i) {
      if (!r.vis) return (on = false);
      path += (on ? 'L' : 'M') + (m.l + i * bw + bw / 2).toFixed(1) + ' ' + (m.t + ih - (ih * r.vis) / vmx).toFixed(1);
      on = true;
    });
    g += '<path d="' + path + '" class="vis"/>';
  }
  var sr = rows.filter((r) => r.d === B.sel)[0],
    info = sr
      ? '<b>' +
        md(sr.d) +
        '</b> · 매출 ' +
        (sr.so != null ? won(sr.so) + '원' : '—') +
        (sr.tg ? ' · 목표 ' + won(sr.tg) + '원' + (sr.so != null ? ' (' + pct(sr.so / sr.tg, 0) + ')' : '') : '') +
        (sr.vis ? ' · 방문 ' + num(sr.vis) + '명' : '') +
        (WX && WX[sr.d] ? ' ' + wxTag(sr.d) : '') +
        (sr.note ? ' · ' + esc(sr.note) : '')
      : '막대를 누르면 그날 값이 보여요';
  return (
    '<div class="bchart"><svg viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" role="img" aria-label="일별 매출">' +
    g +
    '</svg></div>' +
    '<div class="blegend"><span><i class="lb"></i>매출</span><span><i class="lv"></i>방문자(오른쪽)</span><span><i class="lw"></i>주말·공휴일</span><span><i class="ln"></i>비고</span></div>' +
    '<p class="bsel small">' +
    info +
    '</p>'
  );
}

/* ── 화면 ── */
var MENU = [
  ['home', 'home', '개요'],
  ['sales', 'chart', '매출'],
  ['prod', 'box', '상품·카테고리'],
  ['brand', 'layout', '브랜드'],
  ['traffic', 'users', '방문·전환'],
  ['kpi', 'check', 'KPI'],
  ['okr', 'doc', 'OKR'] /* PEOPLE 탭의 OKR 을 BOARD 로 (원제님 2026-12-08) */,
  ['chk', 'check', '검산'] /* 관리자만 (원제님 2026-12-10) */,
];
function menuL() {
  return MENU.filter((m) => m[0] !== 'chk' || isAdmin());
}
function boardSide() {
  startBoard();
  startPeople();
  var on = S.tpane !== 'list' || !narrow();
  return menuL()
    .map(
      (m) =>
        '<button class="si' +
        (on && B.v === m[0] ? ' on' : '') +
        '" data-act="bsub" data-v="' +
        m[0] +
        '"><span class="hash">' +
        ic(m[1]) +
        '</span><span class="nm">' +
        m[2] +
        '</span>' +
        (m[0] === 'okr' && ckDue() ? '<span class="cnt">' + ckDue() + '</span>' : '') +
        '</button>',
    )
    .join('');
}
/* 알림(#people)에서: BOARD → OKR */
function boardGo(v) {
  B.v = v;
  S.tab = 'board';
  S.tpane = 'conv';
}
function top(title, extra) {
  return (
    '<div class="top">' +
    (narrow() ? '<button class="back" data-act="tback" aria-label="BOARD 메뉴">' + ic('back') + '</button>' : '') +
    '<h2>' +
    title +
    '</h2>' +
    (STORE_V.indexOf(B.v) >= 0
      ? '<div class="bstore" role="group" aria-label="매장">' +
        STORES.map(
          (x) =>
            '<button class="chip" data-act="bstore" data-v="' +
            x[0] +
            '" aria-pressed="' +
            (B.store === x[0]) +
            '">' +
            x[1] +
            '</button>',
        ).join('') +
        '</div>'
      : '') +
    '<span class="sp"></span>' +
    (extra || '') +
    '</div>'
  );
}
function boardHTML() {
  startBoard();
  needSales(salesFrom(), onSales);
  if (B.v === 'settle') B.v = 'home'; /* 정산은 OPS 로 옮겼어요 (2026-12-08) */
  if (B.v === 'ach') B.v = 'kpi'; /* 달성 기록은 KPI 안으로 (2026-12-08) */
  if (B.v === 'okr') {
    var r = ppPage('board');
    return top(r.t, r.btn) + r.h;
  }
  if (B.v === 'chk' && !isAdmin()) B.v = 'home';
  var title = (MENU.filter((m) => m[0] === B.v)[0] || MENU[0])[2],
    sto = storeOf(),
    body = withStore(sto, function () {
      return boardBody(sto);
    });
  /* 엑셀은 소담상회만 (내보내기 칸은 상회 기록으로 만들어요) */
  var xb =
    LD.pos && B.v !== 'kpi' && B.v !== 'ach' && B.v !== 'chk' && sto === 'sang'
      ? '<button class="btn sm' +
        (B.xo ? '' : ' ghost') +
        '" data-act="bxls" aria-expanded="' +
        !!B.xo +
        '">' +
        ic('download') +
        ' 엑셀</button>'
      : '';
  if (B.v === 'kpi' && isAdmin())
    xb = B.kset
      ? '<button class="btn sm ghost" data-act="bkset">' + ic('back') + ' KPI</button>'
      : '<button class="btn sm ghost" data-act="bkset">KPI 설정</button>';
  if (B.v === 'kpi' && B.kset) title = 'KPI 설정';
  return top(title, xb) + '<div class="stwrap"><div class="stmain ord bmain">' + body + '</div></div>';
}
function boardBody(sto) {
  var body;
  if (!LD.pos || !LD.cfg || (sto !== 'sang' && !LD.eats) || !salesReady(salesFrom()))
    body = '<p class="muted stempty">매출을 불러오는 중…</p>';
  else if (!Object.keys(POS).length)
    body =
      '<p class="muted stempty">아직 매출 기록이 없어요. ' +
      (isAdmin() ? '관리자 탭 → 데이터 연동에서 매출을 연결해 주세요.' : '관리자가 매출을 연결하면 보여요.') +
      '</p>';
  else {
    var P = period(),
      pbar =
        '<div class="bpbar">' +
        seg('bpre', B.pre, PRE) +
        (B.pre === 'cus'
          ? '<div class="row xrange"><input class="inp" type="date" id="bp-f" max="' +
            TODAY() +
            '" value="' +
            esc(P.f) +
            '" aria-label="시작일"><span>~</span><input class="inp" type="date" id="bp-t" max="' +
            TODAY() +
            '" value="' +
            esc(P.t) +
            '" aria-label="끝나는 날"></div>'
          : '<span class="small muted">' + (P.f === P.t ? md(P.f) : md(P.f) + ' ~ ' + md(P.t)) + '</span>') +
        '</div>' +
        (sto === 'sang' ? xlsPanel(P) : '');
    body =
      B.v === 'sales'
        ? pbar + salesHTML(P)
        : B.v === 'prod'
          ? pbar + prodHTML(P)
          : B.v === 'brand'
            ? pbar + brandHTML(P)
            : B.v === 'traffic'
              ? pbar + trafficHTML(P)
              : B.v === 'chk'
                ? chkHTML()
                : B.v === 'kpi'
                  ? B.kset && isAdmin()
                    ? kpiSetHTML()
                    : kpiViewHTML()
                  : homeHTML(P, pbar);
  }
  return body;
}

/* 🧮 검산 (원제님 2026-12-10 · 관리자): 소담상회 하루 기록마다 '판매가 합계 = 할인 포함 매출' 인지 스스로 맞춰 봐요
   할인 포함 매출엔 0원(전액 할인) 주문 정가도 들어가요(하루 요약 pv 4) · xl = 그래도 남는 정상 차이(보통 0, 서버 parseSales)
   + 기록이 아예 없는 영업일(정기 휴무·임시 휴무 빼고) */
function chkHTML() {
  var td = TODAY(),
    ds = Object.keys(SANG)
      .filter((d) => d <= td)
      .sort(),
    bad = [],
    tot = { g: 0, s: 0, x: 0, ok: 0 };
  ds.forEach(function (d) {
    var p = SANG[d] || {},
      pr = p.prods || {},
      np = normProds(pr),
      s = 0,
      est = 0;
    Object.keys(np).forEach(function (n) {
      s += np[n][3];
      if (!(pr[n] && pr[n].length > 3 && pr[n][3] != null)) est++;
    });
    var g = p.gross != null ? +p.gross || 0 : (+p.sales || 0) + (+p.disc || 0),
      x = +p.xl || 0,
      df = Math.round(s - g - x);
    tot.g += g;
    tot.s += s;
    tot.x += x;
    if (Math.abs(df) <= 2) return void tot.ok++;
    var ls = p.lpSrc || {},
      why = p.old
        ? '예전 기록' +
          (ls.est || est ? ' · 지금 가격으로 추정 ' + (ls.est || est) + '개' : '') +
          (ls.none ? ' · 가격 모름 ' + ls.none + '개' : '')
        : est
          ? '판매가 없는 상품 ' + est + '개 (다시 계산 기다리는 중일 수 있어요)'
          : (+p.pv || 0) < 4
            ? '아직 새 방식으로 다시 계산 전 (서버가 몇 분 안에 해요)'
            : '확인이 필요해요';
    bad.push({ d: d, g: g, s: s, x: x, df: df, why: why });
  });
  /* 기록 없는 영업일: 첫 기록 ~ 어제 */
  var cl = closedSet(),
    miss = ds.length
      ? datesIn(ds[0], addD(td, -1)).filter((d) => !SANG[d] && !cl[pk(d).getDay()] && (SET.hol || []).indexOf(d) < 0)
      : [];
  var row = (a, b, c, d, cls) =>
    '<div class="bchk' +
    (cls ? ' ' + cls : '') +
    '"><span class="nm">' +
    a +
    '</span><span>' +
    b +
    '</span><span>' +
    c +
    '</span><span class="why">' +
    d +
    '</span></div>';
  var left = Math.round(tot.s - tot.g - tot.x);
  return (
    '<div class="btiles">' +
    tile('맞는 날', num(tot.ok), '일', '', 'main') +
    tile('차이 있는 날', num(bad.length), '일', '', bad.length ? 'warn' : '') +
    tile('기록 없는 영업일', num(miss.length), '일', '', miss.length ? 'warn' : '') +
    '</div>' +
    card(
      '전체 기간 합계',
      '소담상회 · ' + (ds.length ? md(ds[0]) + ' ~ ' + md(ds[ds.length - 1]) : ''),
      '<div class="brows">' +
        [
          ['할인 포함 매출 (전액 할인 주문 포함)', tot.g],
          ...(Math.round(tot.x)
            ? [
                ['+ 판매·0원 아닌 주문의 정가', tot.x],
                ['= 맞아야 할 판매가 합계', tot.g + tot.x],
              ]
            : []),
          ['상품 판매가 합계 (엑셀 상품 시트)', tot.s],
          ['남은 차이', left],
        ]
          .map(
            (r) =>
              '<div class="brow"><span class="nm">' +
              r[0] +
              '</span><b' +
              (r[0] === '남은 차이' && Math.abs(r[1]) > 2 ? ' class="down"' : '') +
              '>' +
              won(r[1]) +
              '원</b></div>',
          )
          .join('') +
        '</div><p class="small muted">0원(전액 할인) 주문도 정가는 할인 포함 매출에, 같은 금액은 할인에 들어가요(포스 리포트처럼). 남은 차이가 0원이면 두 숫자가 맞아요.</p>',
    ) +
    card(
      '차이 있는 날',
      bad.length ? bad.length + '일 · 판매가 − 맞아야 할 값' : '',
      bad.length
        ? row('', '차이', '할인 포함', '이유', 'hd') +
            bad.map((x) => row(md(x.d), (x.df > 0 ? '+' : '') + won(x.df), wonS(x.g), esc(x.why))).join('')
        : '<p class="small muted">모든 날이 맞아요.</p>',
    ) +
    card(
      '기록 없는 영업일',
      '정기 휴무·임시 휴무 빼고',
      miss.length
        ? '<div class="chips">' +
            miss.map((d) => '<span class="chip">' + md(d) + '</span>').join('') +
            '</div><p class="small muted">그날 매출이 정말 없었는지, 가져오기가 빠졌는지 확인해 주세요. 휴무였다면 KPI 설정 → 임시 공휴일에 넣으면 여기서 빠져요.</p>'
        : '<p class="small muted">빠진 날이 없어요.</p>',
    )
  );
}

/* 개요 */
function dayVals(d) {
  var p = POS[d],
    s = SH[d] || {};
  if (!p) return null;
  return { sales: p.sales, orders: p.orders, conv: s.vis ? div(p.orders, s.vis) : null };
}
function wdAvg(w, before) {
  var b0 = monBack(before.slice(0, 8) + '01', 14) /* 최근 14달만 (검수 A4) */,
    ds = Object.keys(POS).filter(
      (d) => d < before && d >= b0 && pk(d).getDay() === w && POS[d].sales > 0 && !(SH[d] && SH[d].note),
    ),
    A = { n: ds.length, sales: 0, orders: 0, vis: 0, vo: 0 };
  ds.forEach(function (d) {
    var p = POS[d],
      s = SH[d];
    A.sales += p.sales;
    A.orders += p.orders;
    if (s && s.vis) {
      A.vis += s.vis;
      A.vo += p.orders;
    }
  });
  if (!A.n) return null;
  return { n: A.n, sales: A.sales / A.n, orders: A.orders / A.n, conv: div(A.vo, A.vis) };
}
var DK = [
  { k: 'sales', nm: '매출', u: '원' },
  { k: 'orders', nm: '구매 건수', u: '건', dg: 1 },
  { k: 'conv', nm: '구매율', pctv: true },
];
function dfmt(x, v) {
  if (v == null || !isFinite(v)) return '—';
  if (x.pctv) return pct(v, 2);
  if (x.u === '원') return wonS(v);
  return num(v, x.k === 'orders' && v % 1 ? 1 : 0);
}
function todayHTML(withT) {
  var td = TODAY(),
    d = B.sd || td,
    w = pk(d).getDay(),
    lw = addD(d, -7),
    L = dayVals(lw),
    A = wdAvg(w, d),
    V = d > td ? null : dayVals(d),
    closed = closedSet()[w],
    first = Object.keys(POS).sort()[0] || td;
  var dl = d === td ? '오늘' : d === addD(td, -1) ? '어제' : d === addD(td, 1) ? '내일' : '';
  var cell = function (x, v, tg) {
    if (v == null) return '<span class="muted">—</span>';
    return (
      '<b>' +
      dfmt(x, v) +
      '</b>' +
      (tg
        ? '<em class="' +
          (v >= tg ? 'up' : 'down') +
          '">' +
          (v >= tg ? '목표 이상' : Math.floor((v / tg) * 100) + '%') +
          '</em>'
        : '')
    );
  };
  var rows = DK.map(function (x) {
    var tg = withT ? dayTarget(d, x.k) : null;
    return (
      '<div class="bts' +
      (withT ? '' : ' not') +
      '"><span class="nm">' +
      x.nm +
      '</span>' +
      (withT
        ? '<span class="tk">' + (tg == null ? '<span class="muted">—</span>' : '<b>' + dfmt(x, tg) + '</b>') + '</span>'
        : '') +
      '<span>' +
      cell(x, V ? V[x.k] : null, tg) +
      '</span><span>' +
      cell(x, L ? L[x.k] : null, tg) +
      '</span><span>' +
      cell(x, A ? A[x.k] : null, tg) +
      '</span></div>'
    );
  }).join('');
  return card(
    (dl ? dl + ' ' : '') + md(d),
    (isWE(d) ? '주말·공휴일' : '평일') +
      (closed ? ' · 정기 휴무' : '') +
      (d === td && POS[d] ? ' · 실시간' : '') +
      /* 날씨는 날짜 줄 오른쪽에 (카드를 얇게 · 원제님 2026-12-04) */
      (WX && WX[d] && !closed ? ' <span class="bwx">' + wxTag(d) + '</span>' : ''),
    '<div class="btstrip"><div class="bts hd' +
      (withT ? '' : ' not') +
      '"><span></span>' +
      (withT ? '<span class="tk">목표</span>' : '') +
      '<span>실적</span><span>지난주 ' +
      WD[w] +
      '</span><span>' +
      WD[w] +
      ' 평균</span></div>' +
      rows +
      '</div>' +
      (L && SH[lw] && SH[lw].note ? '<p class="small muted">지난주 비고: ' + esc(SH[lw].note) + '</p>' : ''),
    '<span class="bnav"><button class="btn sm ghost" data-act="bsd" data-v="-1" aria-label="전날"' +
      (d <= first ? ' disabled' : '') +
      '>‹</button>' +
      (d === td ? '' : '<button class="btn sm ghost" data-act="bsd" data-v="0">오늘</button>') +
      '<button class="btn sm ghost" data-act="bsd" data-v="1" aria-label="다음 날"' +
      (d >= addD(td, 30) ? ' disabled' : '') +
      '>›</button></span>',
  );
}
function homeHTML(P, pbar) {
  var T = agg(P.f, P.t),
    Q = prevOf(P),
    U = agg(Q.f, Q.t);
  var h =
    todayHTML(false) +
    pbar +
    '<div class="btiles">' +
    tile('매출', wonS(T.sales), '원', delta(T.sales, U.sales, 1), 'main') +
    tile('구매 건수', num(T.orders), '건', delta(T.orders, U.orders, 1)) +
    tile('방문자', num(T.vis), '명', delta(T.visD, U.visD, 1)) +
    tile('구매율', pct(T.conv, 2), '', delta(T.conv, U.conv, 1, true)) +
    '</div><p class="small muted">' +
    Q.lbl +
    '(' +
    md(Q.f) +
    ' ~ ' +
    md(Q.t) +
    ')과 비교 · 방문자는 하루 평균으로 비교</p>';
  var cd = datesIn(P.f, P.t).filter((d) => (POS[d] || (SH[d] && SH[d].vis)) && (!B.dtf || dtype(d) === B.dtf));
  h += card(
    '일별 매출과 방문자',
    '',
    cd.length ? dailyChart(cd) : '<p class="muted small">이 기간에 데이터가 없어요.</p>',
    seg('bdtf', B.dtf, [
      ['', '전체'],
      ['wd', '평일'],
      ['we', '주말'],
    ]),
  );
  h += splitHTML(P);
  var best = null,
    worst = null;
  T.days.forEach(function (d) {
    var p = POS[d];
    if (!p || !(p.sales > 0) || d >= TODAY()) return;
    if (!best || p.sales > POS[best].sales) best = d;
    if (!worst || p.sales < POS[worst].sales) worst = d;
  });
  if (best)
    h += card(
      '매출 최고·최저일',
      '',
      '<div class="brows">' +
        [
          ['최고', best],
          ['최저', worst],
        ]
          .map(
            (x) =>
              '<div class="brow"><span class="pill">' +
              x[0] +
              '</span><span class="nm">' +
              md(x[1]) +
              (SH[x[1]] && SH[x[1]].note ? ' <span class="muted small">' + esc(SH[x[1]].note) + '</span>' : '') +
              '</span><b>' +
              won(POS[x[1]].sales) +
              '원</b></div>',
          )
          .join('') +
        '</div>',
    );
  h += compHTML();
  return h;
}
/* 상품 구성 (원제님 2026-12-10): 지금 재고 목록 기준 카테고리별 브랜드 수·상품 수 · 판매 중단 제외
   한 브랜드가 여러 카테고리에 있으면 카테고리마다 한 번씩 세요 (그래서 카테고리 합 ≥ 전체) */
function compHTML() {
  var A0 = invItems() || [],
    L = B.cmpAll ? A0 : A0.filter((it) => !isStop(it)),
    nStop = A0.length - A0.filter((it) => !isStop(it)).length;
  if (!A0.length) return '';
  var C = {},
    allB = {};
  L.forEach(function (it) {
    var c = it.c || '카테고리 없음',
      o = C[c] || (C[c] = { n: 0, b: {} });
    o.n++;
    if (it.br) {
      o.b[it.br] = 1;
      allB[it.br] = 1;
    }
  });
  var rows = Object.keys(C)
    .map((c) => ({ c: c, n: C[c].n, b: Object.keys(C[c].b).length }))
    .sort((a, b) => b.n - a.n || a.c.localeCompare(b.c, 'ko'));
  var row = (nm, br, n, cls) =>
    '<div class="bcmp' +
    (cls ? ' ' + cls : '') +
    '"><span class="nm">' +
    nm +
    '</span><span>' +
    br +
    '</span><span>' +
    n +
    '</span></div>';
  return card(
    '상품 구성',
    '지금 재고 목록' + (B.cmpAll ? ' · 판매 중단 ' + num(nStop) + '개 포함' : ' · 판매 중단 ' + num(nStop) + '개 제외'),
    row('', '브랜드', '상품', 'hd') +
      row('<b>전체</b>', '<b>' + num(Object.keys(allB).length) + '</b>곳', '<b>' + num(L.length) + '</b>개', 'tot') +
      rows.map((r) => row(esc(r.c), num(r.b) + '곳', num(r.n) + '개')).join('') +
      '<p class="small muted">한 브랜드가 여러 카테고리에 있으면 카테고리마다 세요.</p>',
    seg('bcmpall', B.cmpAll ? '1' : '', [
      ['', '판매 중'],
      ['1', '중단 포함'],
    ]),
  );
}
function splitHTML(P) {
  var A = agg(P.f, P.t, 'wd'),
    Bw = agg(P.f, P.t, 'we'),
    Qp = prevOf(P),
    A2 = agg(Qp.f, Qp.t, 'wd'),
    B2 = agg(Qp.f, Qp.t, 'we');
  var R = [
    ['하루 매출', (T) => T.daily, '원'],
    ['하루 구매', (T) => T.ordersD, '건'],
    ['하루 방문자', (T) => T.visD, '명'],
    ['구매율', (T) => T.conv, '%'],
  ];
  var f = (v, u) =>
    v == null || !isFinite(v) ? '—' : u === '%' ? pct(v, 2) : u === '원' ? wonS(v) : num(v, u === '건' ? 1 : 0);
  return card(
    '평일 vs 주말·공휴일',
    '하루 평균',
    '<div class="bgrid4"><span></span><span class="hd">평일 <small>' +
      A.cDays +
      '일</small></span><span class="hd">주말·공휴일 <small>' +
      Bw.cDays +
      '일</small></span><span class="hd">주말÷평일</span>' +
      R.map(function (r) {
        var a = r[1](A),
          b = r[1](Bw);
        return (
          '<span class="nm">' +
          r[0] +
          '</span><span><b>' +
          f(a, r[2]) +
          '</b> ' +
          delta(a, r[1](A2), 1, r[2] === '%') +
          '</span><span><b>' +
          f(b, r[2]) +
          '</b> ' +
          delta(b, r[1](B2), 1, r[2] === '%') +
          '</span><span>' +
          (a && b != null ? (b / a).toFixed(2) + '배' : '—') +
          '</span>'
        );
      }).join('') +
      '</div>',
  );
}

/* 매출 */
function wkStart(d) {
  var x = pk(d),
    w = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - w);
  return dk(x);
}
function groups(lv) {
  var td = TODAY(),
    f = firstDay();
  if (!f) return [];
  var G = {},
    order = [];
  datesIn(f, td).forEach(function (d) {
    var k = lv === 'm' ? d.slice(0, 7) : lv === 'w' ? wkStart(d) : d;
    if (!G[k]) {
      G[k] = [];
      order.push(k);
    }
    G[k].push(d);
  });
  return order.reverse().map((k) => ({ k: k, ds: G[k] }));
}
function gLabel(lv, k) {
  if (lv === 'm') return k.slice(2, 4) + '.' + +k.slice(5) + '월';
  if (lv === 'w') return +k.slice(5, 7) + '/' + +k.slice(8) + '~';
  return md(k);
}
function cmpSum(ds) {
  var o = { s: 0, g: 0, o: 0, n: 0 };
  ds.forEach(function (d) {
    var p = POS[d];
    if (p && p.sales > 0) {
      o.s += p.sales;
      o.g += grossOf(p);
      o.o += p.orders || 0;
      o.n++;
    }
  });
  return o;
}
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
    U = agg(Q.f, Q.t),
    h =
      '<div class="btiles">' +
      tile('매출', won(T.sales), '원', delta(T.sales, U.sales, 1), 'main') +
      /* 할인 포함 매출 = 할인 전 금액 (원제님 2026-12-05: 매출 칸을 반으로 나눠서) */
      tile('할인 포함 매출', won(T.gross), '원', delta(T.gross, U.gross, 1)) +
      tile('객단가', won(T.aov), '원', delta(T.aov, U.aov, 1)) +
      tile('할인율', pct(T.discRate, 2), '', delta(T.discRate, U.discRate, -1, true)) +
      '</div><p class="small muted">' +
      Q.lbl +
      '과 비교</p>';
  h += cmpHTML();
  var wdO = [1, 2, 3, 4, 5, 6, 0].filter((w) => T.wd[w]);
  h += card(
    '요일별 하루 평균 매출',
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
  if (hk.length) {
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
            '시대</b> · 하루 평균 ' +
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

/* 상품·카테고리 */
function brandMap() {
  return cache('BM|' + (invItems() || []).length, function () {
    /* 재고 목록에 없는 이름(삭제·판매 종료 상품)은 상품 DB 시트를 이름으로 한 번 더 (원제님 2026-12-08) */
    var M = Object.assign({}, nameBrand());
    (invItems() || []).forEach((it) => it.br && (M[it.nn || nn(it.n)] = it.br));
    return M;
  });
}
/* 상품·카테고리·브랜드는 '몇 개 팔렸나'가 기준 (원제님 2026-12-08: 전액 할인도 판매)
   금액은 결제 금액 대신 판매가 = 정가 × 수량 (정산처럼) · 서버가 남긴 prods[n][3],
   그 값이 없는 예전 기록(9/30~11/3 등)은 지금 재고 판매가 × 수량 */
function priceMap() {
  return cache('PM', function () {
    var M = {};
    (invItems() || []).forEach((it) => +it.p > 0 && (M[it.nn || nn(it.n)] = +it.p));
    return M;
  });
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
function normProds(p) {
  var M = priceMap(),
    o = {};
  for (var n in p) {
    var a = p[n],
      q = +a[1] || 0;
    o[n] = [+a[0] || 0, q, a[2] || '', a[3] != null ? +a[3] || 0 : (M[nn(n)] || 0) * q];
  }
  return o;
}
/* 상품 줄: q 수량 · s 판매가 · pay 결제 금액(참고) */
function prodRows(T) {
  return Object.keys(T.prods)
    .map((n) => ({ n: n, s: T.prods[n][3], q: T.prods[n][1], pay: T.prods[n][0], c: T.prods[n][2] || '' }))
    .filter((p) => p.q > 0 || p.s > 0);
}
/* 카테고리 줄 (상품에서 모아요 · 수량·판매가) */
function catRows(T) {
  var C = {};
  Object.keys(T.prods).forEach(function (n) {
    var p = T.prods[n],
      k = p[2] || '미분류',
      o = C[k] || (C[k] = { c: k, q: 0, s: 0 });
    o.q += p[1];
    o.s += p[3];
  });
  return C;
}
/* 상품 판매가 합계 = 할인 포함 매출 (0원 주문 포함, 하루 요약 pv 4 · 검산 · 원제님 2026-12-10) */
function totS(T) {
  return Object.keys(T.prods).reduce((a, n) => a + (T.prods[n][3] || 0), 0);
}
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
function totQ(T) {
  return Object.keys(T.prods).reduce((a, n) => a + (T.prods[n][1] || 0), 0);
}
/* 안 팔린 상품을 0으로 채울 목록 = 소담상회 재고 목록 (이츠만 볼 땐 빼요 · 이츠 상품 목록이 따로 없어서) */
function invZero() {
  /* BOARD = 숫자 히스토리라 판매 중단 상품도 그대로 (원제님 2026-12-10: OPS·VMD 는 지금 매장 현황, BOARD 는 전부) */
  return STO === 'eats' ? [] : invItems() || [];
}
function searchRes() {
  var P = period(),
    T = agg(P.f, P.t),
    toks = B.psq.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!toks.length)
    return '<p class="small muted">브랜드·상품 이름 일부를 넣으면 고른 기간의 판매 수량과 매출이 나와요.</p>';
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
  if (!L.length) return '<p class="small muted">찾는 브랜드·상품이 없어요. 이름 일부만 넣어 보세요.</p>';
  var sold = L.filter((p) => !p.zero).length;
  return (
    '<p class="small"><b>' +
    L.length +
    '개</b> 중 ' +
    sold +
    '개 판매 · ' +
    num(L.reduce((a, x) => a + x.q, 0)) +
    '개 · 판매가 ' +
    won(L.reduce((a, x) => a + x.s, 0)) +
    '원</p><div class="brows">' +
    L.slice(0, 60)
      .map(
        (p) =>
          '<div class="brow' +
          (p.zero ? ' off' : '') +
          '"><span class="nm">' +
          esc(p.n) +
          '</span><span class="muted small w">' +
          esc(BM[nn(p.n)] || p.c) +
          '</span><b>' +
          num(p.q) +
          '개</b><span class="dl">' +
          wonS(p.s) +
          '원</span></div>',
      )
      .join('') +
    '</div>' +
    (L.length > 60 ? '<p class="small muted">' + L.length + '개 중 60개만 보여요. 이름을 더 넣어 좁혀 주세요.</p>' : '')
  );
}
function prodHTML(P) {
  var T = agg(P.f, P.t),
    Q = prevOf(P),
    U = agg(Q.f, Q.t),
    h = card(
      '상품 찾기',
      '',
      '<input class="inp" id="b-psq" type="search" placeholder="브랜드·상품 이름" value="' +
        esc(B.psq) +
        '" autocomplete="off" enterkeyhint="search"><div id="b-pres">' +
        searchRes() +
        '</div>',
    );
  /* 카테고리·상품: 안 팔린 것(상품 DB)도 0으로 넣어서 낮은 순으로 볼 수 있게 */
  var inv = invZero(),
    cats = catRows(T),
    C0 = catRows(U),
    tq = totQ(T) || 1;
  Object.values(cats).forEach((x) => (x.pq = C0[x.c] ? C0[x.c].q : null));
  inv.forEach((it) => it.c && !cats[it.c] && (cats[it.c] = { c: it.c, s: 0, q: 0, pq: C0[it.c] ? C0[it.c].q : null }));
  Object.values(cats).forEach((x) => (x.zero = !(x.q > 0)));
  var CL = sortRows(Object.values(cats), B.prs, (x) => x.c);
  h += card(
    '카테고리',
    '판매 수량 · 증감은 ' + Q.lbl + ' 대비',
    '<div class="brows">' +
      CL.map(
        (x) =>
          '<div class="brow' +
          (x.zero ? ' off' : '') +
          '"><span class="nm">' +
          esc(x.c) +
          '</span><span class="muted small w">' +
          pct(div(x.q, tq), 1) +
          ' · 판매가 ' +
          wonS(x.s) +
          '원</span><b>' +
          num(x.q) +
          '개</b><span class="dl">' +
          delta(x.q, x.pq, 1) +
          '</span></div>',
      ).join('') +
      '</div>' +
      (STO === 'sang' ? sumLine(T) : ''),
    sortSel('b-prs', B.prs),
  );
  var BM = brandMap(),
    seen = {},
    PL = prodRows(T);
  PL.forEach((p) => (seen[nn(p.n)] = 1));
  inv.forEach(function (it) {
    var k = it.nn || nn(it.n);
    if (seen[k]) return;
    seen[k] = 1;
    PL.push({ n: it.n, s: 0, q: 0, c: it.c || '', zero: 1 });
  });
  PL = sortRows(PL, B.prs, (p) => p.n);
  var lim = B.prAll ? PL.length : 30;
  h += card(
    '상품',
    PL.length + '개 · 판매 수량 · 오른쪽은 판매가(정가 × 수량)' + (inv.length ? ' · 안 팔린 상품 포함' : ''),
    '<div class="brows">' +
      PL.slice(0, lim)
        .map(
          (p, i) =>
            '<div class="brow' +
            (p.zero ? ' off' : '') +
            '"><span class="rk">' +
            (i + 1) +
            '</span><span class="nm">' +
            esc(p.n) +
            '</span><span class="muted small w">' +
            esc(BM[nn(p.n)] || p.c) +
            '</span><b>' +
            num(p.q) +
            '개</b><span class="dl">' +
            wonS(p.s) +
            '원</span></div>',
        )
        .join('') +
      '</div>' +
      (PL.length > 30
        ? '<button class="btn sm ghost bmore" data-act="bprall">' +
          (B.prAll ? '30개만 보기' : '전체 ' + PL.length + '개 보기') +
          '</button>'
        : ''),
    sortSel('b-prs2', B.prs),
  );
  return h;
}

/* 정렬(원제님 2026-12-01): 매출 높은·낮은 순, 판매량(수량) 높은·낮은 순 — 브랜드·카테고리·상품 공통 */
var BSORT = [
  ['qd', '판매량 높은 순'],
  ['qa', '판매량 낮은 순'],
  ['sd', '판매가 높은 순'],
  ['sa', '판매가 낮은 순'],
];
function sortRows(L, k, name) {
  return L.sort(function (a, b) {
    var r =
      k === 'sa'
        ? a.s - b.s || a.q - b.q
        : k === 'qd'
          ? b.q - a.q || b.s - a.s
          : k === 'qa'
            ? a.q - b.q || a.s - b.s
            : b.s - a.s || b.q - a.q;
    return r || String(name(a)).localeCompare(String(name(b)), 'ko');
  });
}
function sortSel(id, cur) {
  return (
    '<select class="inp" id="' +
    id +
    '" aria-label="정렬">' +
    BSORT.map(
      (x) => '<option value="' + x[0] + '"' + (cur === x[0] ? ' selected' : '') + '>' + x[1] + '</option>',
    ).join('') +
    '</select>'
  );
}

/* 브랜드 — 판매 수량 기준 (원제님 2026-12-08: 전액 할인도 판매 · 금액은 판매가 = 정가 × 수량 · 하루 평균은 뺌) */
var UNK = '· 상품 DB에 없음';
function brAgg(T) {
  var BM = brandMap(),
    Bx = {};
  Object.keys(T.prods).forEach(function (n) {
    var p = T.prods[n],
      k = BM[nn(n)] || UNK,
      o = Bx[k] || (Bx[k] = { k: k, s: 0, q: 0, np: 0, cats: {}, ps: [] });
    o.s += p[3];
    o.q += p[1];
    if (p[1] > 0) o.np++;
    o.cats[p[2]] = (o.cats[p[2]] || 0) + p[1];
    o.ps.push({ n: n, s: p[3], q: p[1] });
  });
  Object.keys(Bx).forEach(function (k) {
    var o = Bx[k];
    o.cat = Object.keys(o.cats).sort((a, b) => o.cats[b] - o.cats[a])[0] || '';
    o.ps.sort((a, b) => b.q - a.q || b.s - a.s);
  });
  return Bx;
}
/* 브랜드 화면·엑셀이 같이 쓰는 계산: L 팔린 브랜드(+안 팔린 브랜드 0개), 위 숫자, 오른·떨어진 브랜드 */
function brandData(P) {
  var T = agg(P.f, P.t),
    Q = prevOf(P),
    U = agg(Q.f, Q.t),
    first = firstDay() || P.f,
    cmpOk = Q.f >= first,
    Bx = brAgg(T),
    PB = cmpOk ? brAgg(U) : {},
    MP = brProds(),
    IC = {};
  (invItems() || []).forEach((it) => it.br && !IC[it.br] && it.c && (IC[it.br] = it.c));
  var sold = Object.keys(Bx)
      .map((k) => Object.assign({}, Bx[k], { q0: PB[k] && PB[k].q > 0 ? PB[k].q : null }))
      .filter((o) => o.q > 0),
    named = sold.filter((o) => o.k !== UNK),
    byQ = named.slice().sort((a, b) => b.q - a.q || b.s - a.s),
    tq = sold.reduce((a, o) => a + o.q, 0) || 1,
    zero = Object.keys(MP)
      .filter((m) => !Bx[m] || !(Bx[m].q > 0))
      .map((m) => ({
        k: m,
        s: 0,
        q: 0,
        np: 0,
        cat: (Bx[m] && Bx[m].cat) || IC[m] || '',
        ps: [],
        q0: PB[m] && PB[m].q > 0 ? PB[m].q : null,
        zero: 1,
      })),
    ch = named.filter((o) => o.q0).map((o) => ({ o: o, v: o.q - o.q0 }));
  return {
    T: T,
    Q: Q,
    cmpOk: cmpOk,
    MP: MP,
    sold: sold,
    all: sold.concat(zero),
    nz: zero.length,
    byQ: byQ,
    tq: tq,
    top10: byQ.slice(0, 10).reduce((a, o) => a + o.q, 0),
    prevN: Object.keys(PB).filter((k) => PB[k].q > 0 && k !== UNK).length,
    nw: named.filter((o) => !o.q0).length,
    up: ch
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v)
      .slice(0, 5),
    dn: ch
      .filter((x) => x.v < 0)
      .sort((a, b) => a.v - b.v)
      .slice(0, 5),
  };
}
function brandHTML(P) {
  if (!(invItems() || []).length) return '<p class="muted stempty">상품 DB에서 브랜드 정보를 불러오는 중…</p>';
  var D = brandData(P),
    Q = D.Q,
    cmpOk = D.cmpOk,
    byQ = D.byQ;
  var h =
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
      '<span class="bd flat">판매 수량 · 높을수록 몇 곳에 몰림</span>',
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
      card('많이 오른 브랜드', Q.lbl + ' 대비 · 판매 수량', mv(D.up, '')) +
      card('많이 떨어진 브랜드', Q.lbl + ' 대비 · 판매 수량', mv(D.dn, 'neg'));
  var MP = D.MP,
    PM = priceMap(),
    TL = D.all,
    cats = {};
  TL.forEach((o) => o.cat && (cats[o.cat] = 1));
  var F = sortRows(
      TL.filter((o) => !B.brc || o.cat === B.brc),
      B.brs,
      (o) => o.k,
    ),
    lim = B.brAll ? F.length : 30;
  h += card(
    '브랜드 성과표',
    md(P.f) + ' ~ ' + md(P.t) + ' · 판매 수량',
    '<div class="bsel2"><select class="inp" id="b-brc" aria-label="카테고리"><option value="">전체 카테고리</option>' +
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
            '"><span class="rk">' +
            (i + 1) +
            '</span><span class="nm">' +
            esc(o.k) +
            (o.zero ? ' <span class="pill warn">판매 없음</span>' : '') +
            '</span><span class="muted small w">' +
            esc(o.cat) +
            ' · ' +
            pct(div(o.q, D.tq), 1) +
            ' · 판매가 ' +
            wonS(o.s) +
            '원</span><b>' +
            num(o.q) +
            '개</b><span class="dl">' +
            (o.q0 ? delta(o.q, o.q0, 1) : '<span class="bd flat">' + (cmpOk && !o.zero ? '새로' : '—') + '</span>') +
            '</span></button>' +
            (op
              ? '<div class="bptbl"><table><thead><tr><th>상품명</th><th>가격</th><th>판매량</th><th>총판매액</th><th>재고</th></tr></thead><tbody>' +
                all
                  .slice(0, 50)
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
                (all.length > 50 ? '<p class="muted small">외 ' + (all.length - 50) + '개</p>' : '') +
                '</div>'
              : '')
          );
        })
        .join('') +
      '</div>' +
      (F.length > 30
        ? '<button class="btn sm ghost bmore" data-act="bbrall">' +
          (B.brAll ? '30곳만 보기' : '전체 ' + F.length + '곳 보기') +
          '</button>'
        : '') +
      '<p class="small muted">브랜드 = 상품 DB 제조사. 숫자는 판매 수량(전액 할인도 판매로 셈), 판매가 = 정가 × 수량(정산처럼). 줄을 누르면 상품별 표(가격 = 한 개 정가 · 판매량 · 총판매액 · 지금 재고, 안 팔린 상품 포함)가 펼쳐져요. 상품 DB에 있지만 이 기간 판매가 없는 브랜드 ' +
      D.nz +
      '곳도 0개로 넣었어요. ‘판매량 낮은 순’으로 보면 맨 위에 모여요.</p>',
  );
  return h;
}

/* 방문·전환 */
function trafficHTML(P) {
  var T = agg(P.f, P.t),
    h =
      '<div class="btiles">' +
      tile('방문자', num(T.vis), '명', '<span class="bd flat">하루 평균 ' + num(T.visD) + '명</span>', 'main') +
      tile('구매율', pct(T.conv, 2), '', '<span class="bd flat">소담상회 구매 ÷ 방문자</span>') +
      '</div>';
  var rows = T.days.filter((d) => SH[d] && SH[d].vis),
    wv = {};
  rows.forEach(function (d) {
    var w = pk(d).getDay(),
      x = wv[w] || (wv[w] = { n: 0, v: 0, o: 0 });
    x.n++;
    x.v += SH[d].vis;
    if (POS[d]) x.o += POS[d].orders;
  });
  h += card(
    '요일별 하루 평균 방문자',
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
  var norm = Object.keys(POS)
      .filter((d) => d < TODAY() && POS[d].sales > 0 && !(SH[d] && SH[d].note))
      .slice(-28),
    med = q(
      norm.map((d) => POS[d].sales),
      0.5,
    ),
    vmed = q(
      norm.filter((d) => SH[d] && SH[d].vis).map((d) => SH[d].vis),
      0.5,
    ),
    ev = T.days.filter((d) => SH[d] && SH[d].note);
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
                (POS[d] ? won(POS[d].sales) : '—') +
                '</b><span class="dl">' +
                (med && POS[d] ? delta(POS[d].sales, med, 1) : '') +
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
            (p ? wonS(p.sales) + '원' : '') +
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

/* ── 엑셀로 내보내기 (예전 대시보드와 같은 내용) ──
   고른 기간의 매출 분석 · 상품·카테고리 · 브랜드를 시트 하나씩. ExcelJS(CDN)로 만들고 그래프 대신 칸 안 막대·색 지도 */
function brProds() {
  var o = {};
  (invItems() || []).forEach(function (it) {
    if (!it.br) return;
    var a = o[it.br] || (o[it.br] = []);
    if (a.indexOf(it.n) < 0) a.push(it.n);
  });
  return o;
}
function saveSet(patch) {
  dref('board/cfg')
    .set(Object.assign({ closed: SET.closed, hol: SET.hol }, patch), { merge: true })
    .catch((e) => toast('저장하지 못했어요 · ' + errMsg(e)));
}
function boardActs(a, b, id, v) {
  if (a === 'bsub') {
    B.v = v;
    S.tpane = 'conv';
    render();
    return true;
  }
  if (a === 'bstore') return ((B.store = v), (B.sel = null), (B.hsel = null), render(), true);
  if (a === 'bpre') return ((B.pre = v), (B.sel = null), render(), true);
  if (a === 'bdtf') return ((B.dtf = v), render(), true);
  if (a === 'bcmpall') return ((B.cmpAll = v === '1'), render(), true);
  if (a === 'bcmpv') return ((B.cmpv = v), render(), true);
  if (a === 'bachv') return ((B.achv = v), render(), true);
  if (a === 'bkmon') return ((B.kmon = v), render(), true);
  if (a === 'bkset') return ((B.kset = !B.kset), render(), true);
  if (a === 'bkpre') return ((B.kpre = v), render(), true);
  if (a === 'bdaysel') return ((B.sel = B.sel === v ? null : v), render(), true);
  if (a === 'bheat') return ((B.hsel = B.hsel === v ? null : v), render(), true);
  if (a === 'bbro') return ((B.bro = B.bro === v ? null : v), render(), true);
  if (a === 'bbrall') return ((B.brAll = !B.brAll), render(), true);
  if (a === 'bprall') return ((B.prAll = !B.prAll), render(), true);
  if (a === 'bsd') {
    var td = TODAY();
    B.sd = v === '0' ? null : addD(B.sd || td, +v);
    if (B.sd === td) B.sd = null;
    render();
    return true;
  }
  if (a === 'bklv') {
    if (!isAdmin()) return true;
    var mon = kmon();
    dref('kpi/' + mon)
      .set(
        { auto: v, lvSrc: 'manual', at: new Date().toISOString(), t: (KPI[mon] && KPI[mon].t) || {} },
        { merge: true },
      )
      .then(
        () => toast(+mon.slice(5) + '월 수준을 바꿨어요'),
        (e) => toast('저장하지 못했어요 · ' + errMsg(e)),
      );
    return true;
  }
  if (a === 'bksave') return (saveKPI(b), true);
  if (a === 'bxls') return ((B.xo = !B.xo), render(), true);
  if (a === 'bxcus') {
    if (v && !B.xcus) {
      var P0 = period();
      B.xf = B.xf || P0.f;
      B.xt = B.xt || P0.t;
    }
    B.xcus = !!v;
    render();
    return true;
  }
  if (a === 'bxpick') return ((B.xopt[v] = !B.xopt[v]), render(), true);
  if (a === 'bxgo') return (xlsExport(b), true);
  if (a === 'bclosed') {
    var w = +v,
      c = (SET.closed || []).slice(),
      i = c.indexOf(w);
    if (i >= 0) c.splice(i, 1);
    else c.push(w);
    saveSet({ closed: c });
    return true;
  }
  if (a === 'bhol') {
    var e = document.getElementById('b-hol'),
      dv = e && e.value;
    if (!dv) return (toast('날짜를 골라 주세요'), true);
    if ((SET.hol || []).indexOf(dv) < 0) saveSet({ hol: (SET.hol || []).concat([dv]).sort() });
    return true;
  }
  if (a === 'bholx') {
    saveSet({ hol: (SET.hol || []).filter((x) => x !== v) });
    return true;
  }
  return false;
}
document.addEventListener('input', function (ev) {
  if (ev.target.id !== 'b-psq') return;
  B.psq = ev.target.value;
  var el = document.getElementById('b-pres');
  if (el)
    el.innerHTML = withStore(storeOf(), function () {
      return searchRes();
    });
});
document.addEventListener('change', function (ev) {
  var t = ev.target;
  /* 엑셀 기간 직접 정하기 */
  if (t.id === 'bx-f' || t.id === 'bx-t') {
    B[t.id === 'bx-f' ? 'xf' : 'xt'] = t.value;
    render();
    return;
  }
  /* KPI 기간 직접 */
  if (t.id === 'bk-f' || t.id === 'bk-t') {
    if (!t.value) return;
    B[t.id === 'bk-f' ? 'kcf' : 'kct'] = t.value;
    if (B.kcf && B.kct && B.kcf > B.kct) {
      var sk = B.kcf;
      B.kcf = B.kct;
      B.kct = sk;
    }
    render();
    return;
  }
  /* 기간 선택 */
  if (t.id === 'bp-f' || t.id === 'bp-t') {
    if (!t.value) return;
    B[t.id === 'bp-f' ? 'cf' : 'ct'] = t.value;
    if (B.cf && B.ct && B.cf > B.ct) {
      var sw = B.cf;
      B.cf = B.ct;
      B.ct = sw;
    }
    B.sel = null;
    render();
    return;
  }
  if (t.id === 'b-brc') B.brc = t.value;
  else if (t.id === 'b-brs') B.brs = t.value;
  else if (t.id === 'b-prs' || t.id === 'b-prs2') B.prs = t.value;
  else return;
  render();
});
/* 링크(#board)로 들어올 때 */

export { boardHTML, boardSide, boardActs, boardGo };
/* boardxls.js(엑셀)·boardkpi.js(KPI)가 같은 계산을 쓰게 */
export {
  B,
  TODAY,
  won,
  num,
  POS,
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
  wonS,
  pct,
  div,
  mean,
  noop,
  cache,
  bkt,
  closedSet,
  datesIn,
  mEnd,
  openDays,
  WX_FROM,
  wxMul,
  wxTag,
  wxNote,
  PRE,
  periodOf,
  seg,
  todayHTML,
  wkStart,
  groups,
  gLabel,
  cmpSum,
  SH,
  WX,
  KPI,
  SET,
  LD,
};
