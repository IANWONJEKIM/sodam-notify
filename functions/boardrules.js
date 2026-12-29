/* 📊 BOARD 계산 (검수 4단계 2026-12-20, web/src/board.js·boardkpi.js 에서 옮김) — 화면과 테스트(tests/board.test.js)가 같이 써요
   날짜·공휴일 · 기간 고르기 · 기간 집계(매출·건수·시간대·상품·카테고리·브랜드) · 날씨 보정 · KPI 자동 목표·수준·하루 목표·달성
   날짜는 글('YYYY-MM-DD')로만 셈 · 다른 모듈을 불러오지 않아요 (CI 는 functions 패키지를 안 깔아요) */

/* 한국 공휴일 (주말·평일 공휴일 구분, 요일 비중) */
import { HOLI as KR_HOLI } from './holidays.js';
export { KR_HOLI };

/* ── 날짜 (글 'YYYY-MM-DD' 로만 셈: 기기 시간대와 상관없이) ── */
function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
function ut(k) {
  return Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
}
function ukey(t) {
  var d = new Date(t);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}
export function addDay(k, n) {
  return ukey(ut(k) + n * 864e5);
}
/* 요일 0(일)~6(토) */
export function wday(k) {
  return new Date(ut(k)).getUTCDay();
}
/* a → b 며칠 */
export function dDiff(a, b) {
  return Math.round((ut(b) - ut(a)) / 864e5);
}
/* 그달 마지막 날 'YYYY-MM' → 'YYYY-MM-DD' */
export function mEnd(ym) {
  return ukey(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0));
}
/* 'YYYY-MM-01' 에서 n달 전 1일 */
export function monBack(ym1, n) {
  var y = +ym1.slice(0, 4),
    m = +ym1.slice(5, 7) - n;
  while (m < 1) {
    m += 12;
    y--;
  }
  return y + '-' + pad(m) + ym1.slice(7);
}
export function prevMon(mon) {
  return monBack(mon + '-01', 1).slice(0, 7);
}
export function nextMon(m) {
  var y = +m.slice(0, 4),
    mm = +m.slice(5) + 1;
  if (mm > 12) {
    y++;
    mm = 1;
  }
  return y + '-' + pad(mm);
}
export function datesIn(f, t) {
  var out = [],
    k = f;
  while (k <= t) {
    out.push(k);
    k = addDay(k, 1);
  }
  return out;
}
/* hol = 관리자가 넣은 임시 공휴일[] */
export function isHol(d, hol) {
  return !!KR_HOLI[d] || (hol || []).indexOf(d) >= 0;
}
export function isWE(d, hol) {
  var w = wday(d);
  return w === 0 || w === 6 || isHol(d, hol);
}
export function dtype(d, hol) {
  return isWE(d, hol) ? 'we' : 'wd';
}
/* 요일 비중 묶음: 평일 공휴일은 'H', 나머지는 요일 숫자 */
export function bkt(d, hol) {
  var w = wday(d);
  return w >= 1 && w <= 5 && isHol(d, hol) ? 'H' : String(w);
}
/* closed = 정기 휴무 요일[] */
export function openDays(mon, closed) {
  var cl = {};
  (closed || []).forEach((w) => (cl[w] = 1));
  return datesIn(mon + '-01', mEnd(mon)).filter((k) => !cl[wday(k)]);
}

/* ── 숫자 ── */
export function div(a, b) {
  return b ? a / b : null;
}
export function quant(arr, p) {
  if (!arr.length) return null;
  var a = arr.slice().sort((x, y) => x - y),
    i = (a.length - 1) * p,
    lo = Math.floor(i),
    hi = Math.ceil(i);
  return a[lo] + (a[hi] - a[lo]) * (i - lo);
}
export function mean(a) {
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
}

/* ── 기간 ── */
/* pre = today|yday|month|last|7|28|all|cus · td 오늘 · first 첫 매출일 · md 날짜 글 */
export function periodOf(pre, cf, ct, td, first, md) {
  var f, t, lbl;
  if (pre === 'today') {
    f = t = td;
    lbl = '오늘';
  } else if (pre === 'yday') {
    f = t = addDay(td, -1);
    lbl = '어제';
  } else if (pre === 'cus') {
    f = cf || td.slice(0, 8) + '01';
    t = ct || td;
    if (t > td) t = td;
    if (f > t) f = t;
    lbl = md(f) + ' ~ ' + md(t);
  } else if (pre === 'last') {
    t = addDay(td.slice(0, 8) + '01', -1);
    f = t.slice(0, 8) + '01';
    lbl = '지난 달';
  } else if (pre === '7') {
    t = td;
    f = addDay(t, -6);
    lbl = '최근 7일';
  } else if (pre === '28') {
    t = td;
    f = addDay(t, -27);
    lbl = '최근 4주';
  } else if (pre === 'all') {
    f = first || td;
    t = td;
    lbl = '전체';
  } else {
    f = td.slice(0, 8) + '01';
    t = td;
    lbl = '이번 달';
  }
  return { f: f, t: t, lbl: lbl };
}
/* 비교 기간 (이번 달 = 지난 달 같은 기간 · 지난 달 = 그 전 달 · 나머지 = 바로 앞 같은 날 수) */
export function prevOf(pre, P) {
  if (pre === 'month') {
    var f = sameDayBack(P.f),
      t = addDay(f, dDiff(P.f, P.t)),
      lp = addDay(P.f, -1);
    return { f: f, t: t > lp ? lp : t, lbl: '지난 달 같은 기간' };
  }
  if (pre === 'last') return { f: sameDayBack(P.f), t: addDay(P.f, -1), lbl: '그 전 달' };
  var n = dDiff(P.f, P.t) + 1;
  return { f: addDay(P.f, -n), t: addDay(P.f, -1), lbl: n === 1 ? '전날' : '직전 ' + n + '일' };
}
/* 한 달 전 같은 날 (없는 날이면 넘어감: 3/31 → 3/3 = 예전 Date.setMonth 와 같음) */
function sameDayBack(k) {
  var y = +k.slice(0, 4),
    m = +k.slice(5, 7) - 1;
  if (m < 1) {
    m = 12;
    y--;
  }
  return ukey(Date.UTC(y, m - 1, +k.slice(8, 10)));
}

/* 오늘 하루만 볼 때 '전날 같은 시각까지' (원제님 2026-12-23: 영업 중인 오늘을 전날 하루 전체와 비교하면 늘 ▼ 로 보였음)
   p = 전날 하루 매출 · hh:mm 지금 · gross 할인 포함. 지난 시간대는 전부, 지금 시간대는 지난 분만큼 (매출·건수는 한 시간 단위로만 남아 있어 어림) */
export function cutDay(p, hh, mm) {
  var o = { gross: 0, orders: 0 },
    H = dayHours(p);
  Object.keys(H).forEach(function (h) {
    if (h === '?' || +h > hh) return;
    var w = +h < hh ? 1 : mm / 60;
    o.gross += H[h][2] * w;
    o.orders += (H[h][1] || 0) * w;
  });
  o.gross = Math.round(o.gross);
  o.aov = o.orders ? o.gross / o.orders : null;
  return o;
}

/* ── 하루 매출 더하기 ── */
/* 할인 포함 매출(할인 전 금액) · 예전 기록에 gross 가 없으면 매출 + 할인액 */
export function grossOf(p) {
  return p.gross || (p.sales || 0) + (p.disc || 0);
}
/* 시간대 {시: [실 결제, 건수, 할인 포함]} · 할인 포함이 없는 예전 기록은 그날 할인율로 어림 (더하면 그날 할인 포함 매출) */
export function dayHours(p) {
  var H = (p && p.hours) || {},
    r = p && p.sales > 0 ? grossOf(p) / p.sales : 1,
    o = {};
  Object.keys(H).forEach(function (h) {
    var a = H[h];
    o[h] = [a[0] || 0, a[1] || 0, a[2] != null ? a[2] : Math.round((a[0] || 0) * r)];
  });
  return o;
}
export function hoursEst(p) {
  var H = (p && p.hours) || {};
  return !!p && (!!p.hEst || (grossOf(p) !== p.sales && Object.keys(H).some((h) => H[h][2] == null)));
}
export function addMap(a, b) {
  for (var k in b) {
    if (Array.isArray(b[k])) {
      var x = a[k] || (a[k] = b[k].map((v) => (typeof v === 'number' ? 0 : v)));
      b[k].forEach((v, i) => typeof v === 'number' && (x[i] += v));
    } else a[k] = (a[k] || 0) + b[k];
  }
}
/* 상품 칸 [결제 금액, 수량, 카테고리, 판매가] — 판매가가 없는 예전 기록은 지금 판매가(M{nn: 값}) × 수량 */
export function normProds(p, M, nn) {
  var o = {};
  for (var n in p) {
    var a = p[n],
      q = +a[1] || 0;
    o[n] = [+a[0] || 0, q, a[2] || '', a[3] != null ? +a[3] || 0 : (M[nn(n)] || 0) * q];
  }
  return o;
}
/* 통합 = 상회 + 이츠 같은 날 더함 · norm = 상품 칸 맞추기 */
export function mergeDay(a, b, norm) {
  if (!a || !b) return a || b;
  var o = { d: a.d || b.d, hours: {}, cats: {}, prods: {}, discT: {}, internal: { n: 0, q: 0, v: 0 } };
  ['sales', 'disc', 'orders', 'qty', 'cancelN', 'cancelAmt', 'multi'].forEach(
    (k) => (o[k] = (a[k] || 0) + (b[k] || 0)),
  );
  o.gross = grossOf(a) + grossOf(b);
  o.hEst = hoursEst(a) || hoursEst(b);
  [a, b].forEach(function (p) {
    addMap(o.hours, dayHours(p));
    ['cats', 'discT'].forEach((k) => addMap(o[k], p[k] || {}));
    addMap(o.prods, norm(p.prods || {}));
    ['n', 'q', 'v'].forEach((k) => (o.internal[k] += (p.internal || {})[k] || 0));
  });
  o.size = [0, 1, 2, 3, 4].map((i) => ((a.size || [])[i] || 0) + ((b.size || [])[i] || 0));
  o.aovb = [0, 1, 2, 3, 4, 5].map((i) => ((a.aovb || [])[i] || 0) + ((b.aovb || [])[i] || 0));
  o.maxOrder = Math.max(a.maxOrder || 0, b.maxOrder || 0);
  return o;
}
/* 기간 집계: dates 날짜들 · pos{날짜: 하루 매출} · sh{날짜: 방문자 등} · td 오늘(하루 평균엔 어제까지만)
   o.only(d) = 그날을 셀지 · o.prods(p.prods) = 상품 칸 맞추기(옛 이름 합치기·판매가) */
export function aggDays(dates, pos, sh, td, o) {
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
    hEst: 0 /* 시간대 할인 포함 금액이 어림인 날 수 */,
    cGross: 0,
    cOrders: 0,
    jVis: 0,
    jSales: 0,
    jOrders: 0,
    days: [],
    wd: {},
    hw: {},
  };
  dates.forEach(function (d) {
    if (o.only && !o.only(d)) return;
    var p = pos[d],
      s = sh[d],
      w = wday(d);
    if (p) {
      T.posDays++;
      ['sales', 'disc', 'orders', 'qty', 'cancelN', 'cancelAmt', 'multi'].forEach((k) => (T[k] += p[k] || 0));
      T.gross += grossOf(p);
      var H = dayHours(p);
      addMap(T.hours, H);
      if (hoursEst(p)) T.hEst++;
      addMap(T.cats, p.cats || {});
      addMap(T.prods, o.prods(p.prods || {}));
      addMap(T.discT, p.discT || {});
      ['n', 'q', 'v'].forEach((k) => (T.internal[k] += (p.internal || {})[k] || 0));
      (p.size || []).forEach((v, i) => (T.size[i] += v));
      (p.aovb || []).forEach((v, i) => (T.aovb[i] += v));
      /* 하루 평균에는 마감된 날만 (오늘은 영업 중) */
      if (d < td) {
        T.cDays++;
        T.cGross += grossOf(p);
        T.cOrders += p.orders;
        var W = T.wd[w] || (T.wd[w] = { n: 0, gross: 0, orders: 0 });
        W.n++;
        W.gross += grossOf(p);
        W.orders += p.orders;
        Object.keys(H).forEach(function (h) {
          var c = T.hw[w + '|' + h] || (T.hw[w + '|' + h] = [0, 0]);
          c[0] += H[h][2];
          c[1] += H[h][1];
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
  /* 객단가·일매출 = 할인 포함 (원제님 2026-12-29) · 실 결제는 T.sales (KPI·할인 화면) */
  T.aov = div(T.gross, T.orders);
  T.daily = div(T.cGross, T.cDays);
  T.conv = div(T.jOrders, T.jVis);
  T.visD = div(T.vis, T.visDays);
  T.discRate = div(T.disc, T.gross);
  T.cancelRate = div(T.cancelN, T.orders + T.cancelN);
  T.ordersD = div(T.cOrders, T.cDays);
  return T;
}
/* 상품 줄: q 수량 · s 판매가 · pay 결제 금액(참고) */
export function prodRows(T) {
  return Object.keys(T.prods)
    .map((n) => ({ n: n, s: T.prods[n][3], q: T.prods[n][1], pay: T.prods[n][0], c: T.prods[n][2] || '' }))
    .filter((p) => p.q > 0 || p.s > 0);
}
/* 카테고리 줄 (상품에서 모아요 · 수량·판매가) */
export function catRows(T) {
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
/* 상품 판매가 합계 = 할인 포함 매출 (검산) · 판매 수량 합계 */
export function totS(T) {
  return Object.keys(T.prods).reduce((a, n) => a + (T.prods[n][3] || 0), 0);
}
export function totQ(T) {
  return Object.keys(T.prods).reduce((a, n) => a + (T.prods[n][1] || 0), 0);
}
/* 🪟 비교하기 차이 줄 (A − B, 원제님 2026-12-23)
   X·Y = {T 합계(aggDays), n 달력 날 수, open 매출이 있던 날 수}. 날 수가 다르면 더하는 숫자는 하루 평균으로(avg) —
   방문자는 방문 기록이 있는 날, 나머지는 매출이 있던 날로 나눠요. 기록이 없으면 null('비교 없음') */
var CMPK = {
  sales: { k: '매출', u: '원', sum: 1, f: (T) => T.gross },
  orders: { k: '구매 건수', u: '건', sum: 1, f: (T) => T.orders },
  vis: { k: '방문자', u: '명', sum: 1, vis: 1, f: (T) => T.vis },
  conv: { k: '구매율', u: '%', f: (T) => T.conv },
  aov: { k: '객단가', u: '원', f: (T) => T.aov },
  disc: { k: '할인율', u: '%', dir: -1, f: (T) => T.discRate },
  qty: { k: '판매 수량', u: '개', sum: 1, f: totQ },
};
var CMPM = {
  home: ['sales', 'orders', 'vis', 'conv'],
  sales: ['sales', 'aov', 'disc'],
  prod: ['qty', 'sales'],
  brand: ['qty', 'sales'],
  traffic: ['vis', 'orders', 'conv'],
};
export function cmpDiff(v, X, Y) {
  var avg = X.n !== Y.n,
    val = function (c, Z) {
      var days = c.vis ? Z.T.visDays : Z.open;
      if (c.sum && !days) return null;
      var x = c.f(Z.T);
      return x == null || !isFinite(x) ? null : c.sum && avg ? x / days : x;
    };
  return {
    avg: avg,
    rows: (CMPM[v] || []).map(function (id) {
      var c = CMPK[id],
        a = val(c, X),
        b = val(c, Y),
        d = a == null || b == null ? null : a - b;
      return {
        k: c.k,
        u: c.u,
        sum: !!c.sum,
        dir: c.dir || 1,
        a: a,
        b: b,
        d: d,
        p: d == null || c.u === '%' || !b ? null : d / b,
      };
    }),
  };
}
/* 브랜드 묶기: BM{nn(상품): 브랜드} · 못 찾은 상품은 unk */
export function brAgg(T, BM, nn, unk) {
  var Bx = {};
  Object.keys(T.prods).forEach(function (n) {
    var p = T.prods[n],
      k = BM[nn(n)] || unk,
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
/* 날짜 × 묶음(브랜드·카테고리) 표 (원제님 2026-12-29 '일별 성과표')
   prods(하루 상품 칸) = 상품 칸 맞추기 · keyOf(상품 이름, 칸) = 묶을 이름 · 칸 = [실 결제, 수량, 할인 포함(정가 × 수량)]
   → {ds 기록 있는 날, rows[{k, t 기간 합계, d{날짜: 칸}}] 할인 포함 큰 순, tot{날짜: 칸}, sum 전체} · rows 를 더하면 tot = 그날 매출(실 결제·할인 포함 둘 다)
   상품 합계와 그날 매출이 다르면(가격을 추정한 예전 기록) 차이는 rest 줄로 */
export function dayMatrix(dates, pos, prods, keyOf, rest) {
  var R = {},
    M = { ds: [], rows: [], tot: {}, sum: [0, 0, 0] };
  function add(k, d, c) {
    var o = R[k] || (R[k] = { k: k, t: [0, 0, 0], d: {} }),
      x = o.d[d] || (o.d[d] = [0, 0, 0]),
      y = M.tot[d];
    for (var i = 0; i < 3; i++) {
      x[i] += c[i];
      o.t[i] += c[i];
      y[i] += c[i];
      M.sum[i] += c[i];
    }
  }
  dates.forEach(function (d) {
    var p = pos[d];
    if (!p) return;
    M.ds.push(d);
    M.tot[d] = [0, 0, 0];
    var L = prods(p.prods || {});
    Object.keys(L).forEach(function (n) {
      var a = L[n];
      if (a[0] || a[1] || a[3]) add(keyOf(n, a), d, [a[0], a[1], a[3]]);
    });
    var left = [Math.round((p.sales || 0) - M.tot[d][0]), 0, Math.round(grossOf(p) - M.tot[d][2])],
      far = left.map((v) => (Math.abs(v) > 5 ? v : 0)),
      near = left.map((v, i) => v - far[i]);
    if (far[0] || far[2]) add(rest, d, far);
    if (!near[0] && !near[2]) return;
    /* 몇 원은 상품마다 반올림한 차이 → 그날 가장 큰 칸에 더해서 합계가 정확히 그날 매출이 되게 */
    var big = Object.values(R)
      .filter((o) => o.d[d])
      .sort((x, y) => y.d[d][2] - x.d[d][2])[0];
    add(big ? big.k : rest, d, near);
  });
  M.rows = Object.values(R).sort((a, b) => b.t[2] - a.t[2] || b.t[1] - a.t[1] || a.k.localeCompare(b.k, 'ko'));
  return M;
}

/* ── 날씨: 비(영업시간 1mm·3시간 이상) > 추위(체감최고 2° 이하) > 보통 · 하루 목표 보정은 12월부터 ── */
export const WX_FROM = '2026-12';
const WX_RAIN_MM = 1,
  WX_RAIN_H = 3,
  WX_COLD = 2,
  WX_K = 3,
  WX_MINN = 5;
/* w = 그날 날씨 {bmm 영업시간 강수, bh 강수 시간, fmax 체감 최고} */
export function wxCls(w) {
  if (!w || w.bmm == null) return null;
  if (w.bmm >= WX_RAIN_MM || (w.bh != null && w.bh >= WX_RAIN_H)) return 'rain';
  if (w.fmax != null && w.fmax <= WX_COLD) return 'cold';
  return 'ok';
}
/* 그 달 전 14달 기록에서 비·추운 날 매출 비율(중앙값, 적으면 1 쪽으로 당김) · 평일/주말 따로 */
export function wxFactors(pos, wx, mon, hol) {
  var d0 = mon + '-01',
    w0 = monBack(d0, 14),
    G = { WD: { ok: [], rain: [], cold: [], all: 0 }, WE: { ok: [], rain: [], cold: [], all: 0 } };
  Object.keys(pos)
    .sort()
    .forEach(function (d) {
      if (d >= d0 || d < w0 || !(pos[d].sales > 0)) return;
      var c = wxCls(wx && wx[d]);
      if (!c) return;
      var g = dtype(d, hol) === 'we' ? 'WE' : 'WD';
      G[g][c].push(pos[d].sales);
      G[g].all++;
    });
  var out = { g: {}, n: 0 };
  ['WD', 'WE'].forEach(function (g) {
    var b = quant(G[g].ok, 0.5);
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
      var f = arr ? (arr.length * quant(arr, 0.5) + WX_K) / (arr.length + WX_K) : 1;
      o.f[c] = Math.max(0.5, Math.min(1, f));
    });
    ['ok', 'rain', 'cold'].forEach((c) => (o.p[c] = tot ? G[g][c].length / tot : c === 'ok' ? 1 : 0));
    o.E = o.p.ok + o.p.rain * o.f.rain + o.p.cold * o.f.cold || 1;
    o.n = tot;
    out.g[g] = o;
    out.n += tot;
  });
  return out;
}
/* 그날 하루 목표에 곱할 날씨 보정 · fac(mon) = 그 달 wxFactors */
export function wxMul(d, wx, hol, fac) {
  if (d.slice(0, 7) < WX_FROM) return 1;
  var c = wxCls(wx && wx[d]);
  if (!c) return 1;
  var o = fac(d.slice(0, 7)).g[dtype(d, hol) === 'we' ? 'WE' : 'WD'];
  if (!o || !o.n) return 1;
  return o.f[c] / o.E;
}

/* ── KPI ── */
export const LV = [
  ['keep', '유지', 1],
  ['grow', '성장', 1.1],
  ['chal', '도전', 1.2],
  ['adv', '모험', 1.5],
];
export const KMIN = 14;
export function lvIdx(k) {
  for (var i = 0; i < LV.length; i++) if (LV[i][0] === k) return i;
  return 0;
}
/* 자동 목표 표본 = 목표 달 직전 3달 + 작년 같은 달 (매출 있는 날) */
export function kSample(pos, mon) {
  var from = monBack(mon + '-01', 3),
    to = addDay(mon + '-01', -1),
    ly = +mon.slice(0, 4) - 1 + mon.slice(4),
    lyTo = mEnd(ly);
  var days = Object.keys(pos)
    .filter((d) => pos[d] && pos[d].sales > 0 && ((d >= from && d <= to) || (d >= ly + '-01' && d <= lyTo)))
    .sort();
  return { from: from, to: to, ly: ly, lyN: days.filter((d) => d.slice(0, 7) === ly).length, days: days };
}
/* 요일 비중: 그날 묶음(bkt)의 평균 매출 (평일 공휴일 표본이 없으면 주말, 그래도 없으면 전체 평균) */
export function monthLevel(pos, mon, hol) {
  var Sm = kSample(pos, mon),
    by = {},
    all = [];
  Sm.days.forEach(function (d) {
    var b = bkt(d, hol);
    (by[b] = by[b] || []).push(pos[d].sales);
    all.push(pos[d].sales);
  });
  var mu = mean(all) || 1;
  var f = function (d) {
    var b = bkt(d, hol),
      a = by[b] || [];
    if (a.length) return mean(a);
    if (b === 'H') {
      var we = (by['0'] || []).concat(by['6'] || []);
      if (we.length) return mean(we);
    }
    return mu;
  };
  f.by = by;
  return f;
}
/* 목표 반올림 (원 = 만 원·백 원 아래 버림 · % = 소수 넷째 · 나머지 소수 첫째) */
export function kRound(def, v) {
  if (v == null || !isFinite(v)) return null;
  if (def.pctv) return Math.round(v * 1e4) / 1e4;
  if (def.u === '원') return v >= 1e4 ? Math.floor(v / 1e4) * 1e4 : Math.floor(v / 100) * 100;
  return Math.round(v * 10) / 10;
}
/* 수준별 목표 = 기준 × 수준 (낮을수록 좋은 지표는 나눔) */
export function kOpts(def, base) {
  return LV.map((l) => ({ k: l[0], t: l[1], f: l[2], v: kRound(def, def.dir > 0 ? base * l[2] : base / l[2]) }));
}
/* 하루 지표의 기준: 구매율·할인율·취소율은 합으로 나누고, 나머지는 하루 값 평균 */
export function kBase(def, nd, pos, sh, vals) {
  var A = { orders: 0, disc: 0, gross: 0, cancelN: 0, vis: 0, vo: 0 };
  nd.forEach(function (d) {
    var p = pos[d],
      s = sh[d];
    A.orders += p.orders || 0;
    A.disc += p.disc || 0;
    A.gross += p.gross || 0;
    A.cancelN += p.cancelN || 0;
    if (s && s.vis) {
      A.vis += s.vis;
      A.vo += p.orders || 0;
    }
  });
  var g = def.grp || def.k;
  return g === 'conv'
    ? div(A.vo, A.vis)
    : g === 'disc'
      ? div(A.disc, A.gross)
      : g === 'cancel'
        ? div(A.cancelN, A.orders + A.cancelN)
        : mean(vals);
}
/* 지난달 하루 목표 달성 비율로 수준 바꾸기: 70% 이상 한 단계 올림 · 50~70% 그대로 · 50% 아래 내림 */
export function levelStep(pl, r) {
  return r >= 0.7 ? Math.min(LV.length - 1, pl + 1) : r >= 0.5 ? pl : Math.max(0, pl - 1);
}
/* 하루 목표: K 그 달 목표 · k sales|orders|conv · o {closed, hol, wm 날씨 보정, lv 요일 비중, od 영업일} */
export function dayTargetOf(K, d, k, o) {
  var cl = {};
  (o.closed || []).forEach((w) => (cl[w] = 1));
  if (cl[wday(d)]) return null;
  var ty = dtype(d, o.hol) === 'we' ? 'WE' : 'WD',
    wm = k === 'sales' || k === 'orders' ? o.wm() : 1;
  if (k === 'sales') {
    if (K.salesM) {
      var lv = o.lv(),
        sum = 0;
      o.od().forEach((x) => (sum += lv(x)));
      return sum ? Math.floor((K.salesM * lv(d) * wm) / sum / 1e4) * 1e4 : null;
    }
    return K['sales' + ty] != null ? Math.floor((K['sales' + ty] * wm) / 1e4) * 1e4 : null;
  }
  if (k === 'orders' && K[k + ty] != null) return Math.round(K[k + ty] * wm * 10) / 10;
  return K[k + ty] != null ? K[k + ty] : null;
}
/* 달성 합계: ds 날짜들(오늘부터는 뺌) · dayT(d) {s,o,c} 목표 · dayA(d) {s,o,v} 실적 */
export function achSum(ds, td, dayT, dayA) {
  var R = { sT: 0, sA: 0, sN: 0, oT: 0, oA: 0, oN: 0, cTV: 0, cV: 0, cO: 0, hit: 0, hitN: 0, data: 0, tAny: false };
  ds.forEach(function (d) {
    if (d >= td) return;
    var t = dayT(d),
      a = dayA(d);
    if (a) R.data++;
    if (t.s != null) R.tAny = true;
    if (t.s != null && a) {
      R.sT += t.s;
      R.sN++;
      R.sA += a.s;
      R.hitN++;
      if (a.s >= t.s) R.hit++;
    }
    if (t.o != null && a) {
      R.oT += t.o;
      R.oA += a.o;
      R.oN++;
    }
    if (t.c != null && a && a.v) {
      R.cTV += t.c * a.v;
      R.cV += a.v;
      R.cO += a.o;
    }
  });
  R.sR = R.sT && R.hitN ? R.sA / R.sT : null;
  R.oR = R.oT ? R.oA / R.oT : null;
  R.cT = R.cV ? R.cTV / R.cV : null;
  R.cA = R.cV ? R.cO / R.cV : null;
  R.cR = R.cT ? R.cA / R.cT : null;
  return R;
}
