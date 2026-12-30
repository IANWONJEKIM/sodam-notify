/* 📊 BOARD 의 밑바탕 (board.js 에서 옮김) — 고른 값(B)·데이터 듣기·기간·집계·그리기 도구
   화면(board.js)·KPI(boardkpi.js)·엑셀(boardxls.js)·동선(boardwalk.js)이 여기 것을 같이 써요 → 이 파일은 그 화면들을 가져오지 않아요
   값을 바꾸는 것은 이 파일 안에서만: 비교하기는 setBB·setCMPS */
import { dk, n0, esc, md, pk, nn } from './util.js';
import { S, UN } from './state.js';
import { ic } from './ui/icons.js';
import { render } from './redraw.js';
import { invVer, startStock, fixProds, invItems, nameBrand } from './invdb.js';
import { dref, dcol } from './store.js';
import { salesDays, needSales, salesReady } from './salesdb.js';
import { listen, listening, unlistenAll } from './listen.js';
import * as BR from '../../functions/boardrules.js';
import { WX_FROM, datesIn, monBack, grossOf } from '../../functions/boardrules.js';

var B = {
  xopt: { home: 1, sales: 1, disc: 1, prod: 1, brand: 1, traffic: 1 } /* 엑셀에 넣을 메뉴 */,
  v: 'home',
  store: 'sang' /* 매출·상품·카테고리: 소담상회 sang · 소담이츠 eats · 통합 all (원제님 2026-12-05) */,
  pre: 'today' /* 처음엔 오늘 (원제님 2026-12-23, 예전 최근 4주) */,
  dtf: '',
  cmpv: 'm',
  achv: 'm',
  psq: '',
  brs: 'qd',
  prs: 'qd',
  brc: '',
  fold: {} /* 브랜드/상품에서 펼친 표: brand · day · prod (처음엔 접힘) */,
  ppc: '' /* 상품 성과표: 카테고리 · 정렬(pps) · 보이는 줄 수(ppn) · 펼친 상품(bpo) */,
  pps: 'qd',
  ppn: 0,
  bpo: null,
  cv: '' /* 고객 분석: '' 방문·전환 | 'walk' 동선 */,
  cw: '' /* 동선: '' 전체 | 'new' 새 기록 | 'old' 이전 기록 */,
  sd2: '' /* 비교하기 오른쪽(B) 화면이면 '-b' (입력칸 id 뒤에 붙음) */,
};
/* 🪟 비교하기 (원제님 2026-12-23): 화면 두 개가 메뉴·매장·기간을 따로 — 고른 값 묶음(B)을 BA(A)·BB(B) 두 개 두고
   그리는 동안·누른 동안만 B 를 바꿔 끼워요(withStore 와 같은 방식). 평소엔 늘 BA. */
var BA = B,
  BB = null,
  CMPS = 'a'; /* 좁은 화면에서 보고 있는 쪽 */
var CMPV = ['home', 'sales', 'prod', 'brand', 'traffic'];
function cmpOn() {
  return !!BB && CMPV.indexOf(BA.v) >= 0;
}
function withPane(p, f) {
  var b0 = B;
  B = p === 'b' && BB ? BB : BA;
  try {
    return f();
  } finally {
    B = b0;
  }
}
var ON = false;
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

/* ── 작은 도구 ── */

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
/* 새 데이터가 왔을 때·계정을 바꿀 때 KPI 가 할 일 (boardkpi.js 가 맡겨요) */
var KH = { data: noop, reset: noop };
function onKpi(data, reset) {
  KH = { data: data, reset: reset };
}
function onSales() {
  SANG = salesDays(); /* 계정을 바꾸면 새 객체 */
  if (STO === 'sang') POS = SANG;
  LD.pos = true;
  soon();
  KH.data();
}
/* 소담이츠 하루 매출 = 토스플레이스 API (서버가 pos/eats/days 에 상회와 같은 모양으로)
   소담이츠·통합을 고를 때부터 받아요 (예전엔 안 봐도 BOARD 를 열면 전부 받았음 · 검수 2026-12-29) */
function needEats() {
  if (listening('board:pos/eats/days')) return;
  listen(
    'board:pos/eats/days',
    dcol('pos/eats/days'),
    function (s) {
      s.docChanges().forEach(function (c) {
        if (c.type === 'removed') delete EATS[c.doc.id];
        else EATS[c.doc.id] = c.doc.data();
      });
      LD.eats = true;
      soon();
    },
    noop,
  );
}
function startBoard() {
  if (ON) return;
  ON = true;
  startStock();
  UN.push(function () {
    unlistenAll('board:');
    ON = false;
    SANG = {};
    EATS = {};
    POS = SANG;
    STO = 'sang';
    KPI = {};
    LD = { pos: false, kpi: false, cfg: false, sh: false, eats: false };
    KH.reset();
  });
  /* 상회 하루 매출 = 앱 공용 매출(salesdb) · 처음엔 최근 14달만, '전체'·검산 등 더 필요한 화면에서 더 받아요 (검수 A4) */
  SANG = salesDays();
  POS = SANG;
  needSales(salesFrom(), onSales);
  if (salesReady(salesFrom())) setTimeout(onSales);
  listen(
    'board:kpi',
    dcol('kpi'),
    function (s) {
      KPI = {};
      s.forEach((d) => (KPI[d.id] = d.data()));
      LD.kpi = true;
      soon();
      KH.data();
    },
    noop,
  );
  listen(
    'board:board/cfg',
    dref('board/cfg'),
    function (d) {
      var x = d.data() || {};
      SET = { closed: x.closed || [1], hol: x.hol || [] };
      LD.cfg = true;
      soon();
    },
    noop,
  );
  Promise.all([loadTable('visit'), loadTable('weather')]).then(
    function (r) {
      setVisit(r[0]);
      setWeather(r[1]);
      LD.sh = true;
      soon();
      KH.data();
    },
    function () {
      LD.sh = true;
      WX = {};
      soon();
    },
  );
}

function dtype(d) {
  return BR.dtype(d, SET.hol);
}
var DTN = { wd: '평일', we: '주말·공휴일' };
function closedSet() {
  var s = {};
  (SET.closed || []).forEach((w) => (s[w] = 1));
  return s;
}

function openDays(mon) {
  return BR.openDays(mon, SET.closed);
}

/* ── 날씨: 비(영업시간 1mm·3시간 이상) > 추위(체감최고 2° 이하) > 보통 · 하루 목표 보정은 12월부터 ── */

function wxCls(d) {
  return BR.wxCls(WX && WX[d]);
}
var WXI = { rain: '☔', cold: '🥶', ok: '' };
function wxFactors(mon) {
  return cache('W|' + mon, () => BR.wxFactors(POS, WX, mon, SET.hol));
}
function wxMul(d) {
  return BR.wxMul(d, WX, SET.hol, wxFactors);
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

/* 통합 = 상회 + 이츠를 날마다 더함 (VER 이 바뀔 때만 다시) */
var ALL = {},
  ALLV = -1;
function mergeDay(a, b) {
  return BR.mergeDay(a, b, normProds);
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
function withStore(k, f) {
  if (k !== 'sang') needEats();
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
  return cache('A|' + f + '|' + t + '|' + (only || ''), () =>
    BR.aggDays(datesIn(f, t), POS, SH, TODAY(), {
      only: only ? (d) => dtype(d) === only : null,
      prods: dayProds /* 옛 이름 매출은 지금 이름으로 (invdb.js nameMap) */,
    }),
  );
}
/* 이 화면에 필요한 가장 이른 날 (검수 A4, 원제님 2026-12-11)
   기본 = 14달 전 1일 (KPI 자동 목표: 직전 3달 + 작년 같은 달 · 지난달 고정) · '전체'·검산 = 처음부터('') */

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

function period() {
  return periodOf(B.pre, B.cf, B.ct);
}
function periodOf(pre, cf, ct) {
  return BR.periodOf(pre, cf, ct, TODAY(), pre === 'all' ? firstDay() : '', md);
}
function prevOf(P) {
  return BR.prevOf(B.pre, P);
}

/* 지금 영업 중인 오늘 하루만 보는지 */
function liveDay(P) {
  return P.f === P.t && P.t === TODAY();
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
/* 접었다 펴는 카드 (원제님 2026-12-30) · 접혀 있으면 body() 를 부르지 않아요(긴 표를 그리지 않게) */
function foldCard(k, title, sub, body) {
  var op = !!B.fold[k];
  return (
    '<section class="bcard bfold"><button class="bfh" data-act="bfold" data-v="' +
    k +
    '" aria-expanded="' +
    op +
    '"><b>' +
    title +
    ' <small>' +
    sub +
    '</small></b><span class="small muted">' +
    (op ? '접기' : '펼치기') +
    '</span>' +
    ic('chev') +
    '</button>' +
    (op ? '<div class="bfb">' + body() + '</div>' : '') +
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
/* 알림(#people)에서: BOARD → OKR */
function boardGo(v, kset) {
  B = BA;
  B.v = v;
  B.kset = !!kset;
  S.tab = 'board';
  S.tpane = 'conv';
}

/* ── 비교하기 ── */
/* 열 때 B = 같은 메뉴·매장의 바로 앞 기간 */
function setBB(x) {
  BB = x;
}
function setCMPS(v) {
  CMPS = v;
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
function normProds(p) {
  return BR.normProds(p, priceMap(), nn);
}

/* 하루 상품 칸: 옛 이름은 지금 이름으로 · 판매가 채움 (집계 agg 와 같은 방식) */
function dayProds(p) {
  return normProds(fixProds(p));
}
/* 안 팔린 상품을 0으로 채울 목록 = 소담상회 재고 목록 (이츠만 볼 땐 빼요 · 이츠 상품 목록이 따로 없어서) */
function invZero() {
  /* BOARD = 숫자 히스토리라 판매 중단 상품도 그대로 (원제님 2026-12-10: OPS·VMD 는 지금 매장 현황, BOARD 는 전부) */
  return STO === 'eats' ? [] : invItems() || [];
}

/* 상품 줄 + 이 기간 안 팔린 상품(0개, zero) · 상품 찾기·상품 성과표·엑셀이 같이 써요 */
function allProds(T) {
  var seen = {},
    L = BR.prodRows(T);
  L.forEach((p) => (seen[nn(p.n)] = 1));
  invZero().forEach(function (it) {
    var k = it.nn || nn(it.n);
    if (seen[k]) return;
    seen[k] = 1;
    L.push({ n: it.n, s: 0, q: 0, pay: 0, c: it.c || '', br: it.br || '', zero: 1 });
  });
  return L;
}

/* 브랜드 — 판매 수량 기준 (원제님 2026-12-08: 전액 할인도 판매 · 금액은 판매가 = 정가 × 수량 · 하루 평균은 뺌) */
var UNK = '· 상품 DB에 없음';
function brAgg(T) {
  return BR.brAgg(T, brandMap(), nn, UNK);
}
/* 브랜드 화면·엑셀이 같이 쓰는 계산: L 팔린 브랜드(+안 팔린 브랜드 0개), 위 숫자, 오른·떨어진 브랜드 */
function brandData(P) {
  var T = agg(P.f, P.t),
    Q = prevOf(P),
    U = agg(Q.f, Q.t),
    first = firstDay() || P.f,
    cmpOk = Q.f >= first && !liveDay(P) /* 영업 중인 오늘은 전날 하루 전체와 비교하지 않아요 */,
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

function brProds() {
  var o = {};
  (invItems() || []).forEach(function (it) {
    if (!it.br) return;
    var a = o[it.br] || (o[it.br] = []);
    if (a.indexOf(it.n) < 0) a.push(it.n);
  });
  return o;
}

/* ── 평일 / 주말·공휴일 ── */
function isWE(d) {
  return BR.isWE(d, SET.hol);
}
/* 비교할 값: 오늘 하루면 전날 같은 시각까지 (시간대 기록이 매출·건수뿐이라 나머지는 비교하지 않아요) */
function prevSum(P, Q) {
  var U = agg(Q.f, Q.t);
  if (!liveDay(P)) return U;
  var n = new Date(),
    c = BR.cutDay(POS[Q.f], n.getHours(), n.getMinutes());
  return { gross: c.gross, orders: c.orders, aov: c.aov, conv: U.conv, discRate: U.discRate, disc: null, visD: null };
}
function visTxt(T) {
  return T.visDays ? num(T.vis) : '—';
}
/* ── 그리기 도구 ── */
function delta(cur, prev, dir, isPct) {
  if (cur == null || prev == null || !isFinite(cur) || !isFinite(prev) || (!isPct && !prev))
    return '<span class="bd flat">비교 없음</span>';
  var ch = isPct ? cur - prev : (cur - prev) / Math.abs(prev),
    good = dir * ch > 0,
    /* 오르내림은 화살표로만 (예전 '▼-40%' 처럼 부호가 겹쳤음) */
    txt = isPct ? Math.abs(ch * 100).toFixed(2) + '%p' : Math.abs(ch * 100).toFixed(1) + '%';
  return (
    '<span class="bd ' +
    (Math.abs(ch) < 1e-9 ? 'flat' : good ? 'up' : 'down') +
    '">' +
    (ch > 0 ? '▲' : ch < 0 ? '▼' : '') +
    txt +
    '</span>'
  );
}

/* 정렬(원제님 2026-12-01): 매출 높은·낮은 순, 판매량(수량) 높은·낮은 순 — 브랜드·카테고리·상품 공통 */
var BSORT = [
  ['qd', '판매량 높은 순'],
  ['qa', '판매량 낮은 순'],
  ['sd', '매출 높은 순'],
  ['sa', '매출 낮은 순'],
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
    B.sd2 +
    '" aria-label="정렬">' +
    BSORT.map(
      (x) => '<option value="' + x[0] + '"' + (cur === x[0] ? ' selected' : '') + '>' + x[1] + '</option>',
    ).join('') +
    '</select>'
  );
}
export {
  cmpOn,
  SET,
  B,
  POS,
  agg,
  liveDay,
  num,
  TODAY,
  won,
  wonS,
  dmax,
  card,
  SH,
  WX,
  pct,
  wxTag,
  withPane,
  startBoard,
  BA,
  BB,
  period,
  prevOf,
  setBB,
  setCMPS,
  PRE,
  STO,
  LD,
  withStore,
  salesFrom,
  CMPS,
  CMPV,
  onSales,
  seg,
  SANG,
  closedSet,
  tile,
  normProds,
  dtype,
  firstDay,
  wkStart,
  groups,
  gLabel,
  cmpSum,
  hbars,
  cache,
  priceMap,
  brandMap,
  invZero,
  brandData,
  KPI,
  boardGo,
  DTN,
  noop,
  openDays,
  wxMul,
  wxNote,
  periodOf,
  onKpi,
  isWE,
};
export { foldCard, allProds, UNK, dayProds, needEats, prevSum, visTxt, delta, sortRows, sortSel };
