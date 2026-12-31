/* 🧮 VMD 계산 — 화면(web/src/vmd.js)·주간 생각거리 알림(functions/vmdweek.js)·테스트(tests/vmd.test.js)가 같이 써요
   단순하게 다시 씀 (원제님 2026-12-23 "simple is the best", 계획 docs/plan-vmd-simple.md · 공식 docs/vmd-formulas.md)
   목적 = 어느 자리가 잘 팔리는지 알고 진열에 참고. 판정·지시 대신 근거(며칠·몇 건)와 생각거리를 보여 줘요.
   - 판매 건수 = 그날 팔린 상품마다 1 (대량 구매 한 번 = 1건)
   - 자리 기록 = 하루 배치(vmdday, 서버 functions/vmdday.js) + 그 전 날은 DP 기록 v3 로 아는 만큼만 · 자리를 바꾼 날은 안 셈
   vmdCalc({cfg, items, sd, logs, today, nn, map, place, snaps}) → {ok, brands, fx, perf, hints, keep, nrec, …} · 날짜는 'YYYY-MM-DD' 글로만
   다른 규칙 파일(calrules·vmdmaprules)만 써요 (CI 는 functions 패키지를 안 깔아요) */
import { addDay } from './calrules.js';
import { allFx, fxName, placeIndex } from './vmdmaprules.js';
import { trackBrand } from './vmdlinkrules.js';

export const SPAN = 90; /* 자리·브랜드를 볼 때 거슬러 가는 날 수 */
export const DMIN = 14; /* 자리를 비교하는 최소 기록 일수 */
export const BRMIN = 2; /* 자리를 비교하는 최소 브랜드 수 */
export const NMIN = 20; /* 자리를 비교하는 최소 건수 (실제 + 기대) */
export const GAP = 0.2; /* 다른 자리보다 이만큼 높거나 낮으면 '잘 팔리는·덜 팔리는 자리' */
export const LONG = 60; /* 같은 자리에 이만큼 있으면 '한번 비교해 볼까요' */
export const BMIN = 5; /* 브랜드 A·B·C 를 카테고리 안에서 매기는 최소 브랜드 수 — 모자라면 매장 전체 순위 */
export const CMIN = 30; /* 카테고리 흐름을 같이 보여 줄 최소 건수 (전 14일) */
const SEP = '\u0001';
const Z0 = [0, 0, 0];

/* 두 날짜 사이 날 수 (b − a) */
export function dayDiff(a, b) {
  const p = (k) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
  return Math.round((p(b) - p(a)) / 86400000);
}
export function wonK(v) {
  v = Math.round(v || 0);
  return v >= 10000 ? Math.round(v / 1000) / 10 + '만원' : v.toLocaleString('ko-KR') + '원';
}
export function pct(v) {
  var n = Math.round(v * 100);
  return (n > 0 ? '+' : '') + n + '%';
}
/* 하루 평균 글 (소수 한 자리, 1 아래는 두 자리) */
export function qty1(v) {
  v = v || 0;
  v = v < 1 ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10;
  return String(v);
}
/* 판매 건수 글: 영업일 10일에 몇 건 (하루로 쓰면 0.08건처럼 읽기 어려워서) */
export function per10(v) {
  return '10일에 ' + qty1((v || 0) * 10) + '건';
}
function mdS(k) {
  return +k.slice(5, 7) + '/' + +k.slice(8, 10);
}
/* ── DP 기록 v4 = 위치 기준 (원제님 2026-12-28) ──
   dplog {v:4, loc 그 위치 사본(vmdmaprules.snapOf), ch[{b 브랜드, k 'in' 넣음|'out' 뺌|'stay' 그대로(진열 정리), items[{n,b,id}], fr 옮겨 온 곳|null, to 옮겨 간 곳|null, pl[{fx,fl,name}] 바꾼 뒤 그 브랜드가 있는 구역 모두}]}
   계산은 브랜드마다 한 건으로 풀어서 (예전 기록은 그대로 한 건) */
export function dpEvents(l) {
  if (l.v !== 4) return [l];
  return (l.ch || []).map((c) => ({
    id: l.id + '|' + c.b,
    lid: l.id,
    v: 4,
    brand: c.b,
    date: l.date,
    at: l.at,
    k: c.k,
    loc: l.loc,
    fr: c.fr || null,
    to: c.to || null,
    pl: c.pl || [],
    rem: !!c.rem,
    out: c.k !== 'stay' && !(c.pl || []).length,
  }));
}
/* 위치가 안 바뀐 기록 = 진열 정리 · 일부 상품만 뺀 것 */
function sameSpot(l) {
  return l.k === 'stay' || (!!l.rem && !l.to);
}
/* 날짜를 며칠 앞당겨 적은 기록: 적은 날 (서울) */
function madeOn(l) {
  return l.at ? new Date(l.at + 9 * 3600000).toISOString().slice(0, 10) : '';
}
/* 위치 글: '1F A-1, A-2' */
export function locLb(s) {
  return s ? s.fl + ' ' + (s.lb || []).join(', ') : '';
}
/* 브랜드 하나가 어떻게 바뀌었나 (한 건) */
export function dpTxt(e) {
  var at = locLb(e.loc);
  return e.k === 'in'
    ? e.fr
      ? locLb(e.fr) + ' → ' + at
      : at + '에 추가'
    : e.k === 'out'
      ? e.to
        ? at + ' → ' + locLb(e.to) + (e.rem ? ' (일부 상품)' : '')
        : at + (e.rem ? '에서 일부 상품 제외' : '에서 제외')
      : at + ' 진열 정리';
}
/* 위치에서 바뀐 것 한 줄: '나 추가 · 가 뺌' */
export function dpSum(l) {
  return ['in', 'out', 'stay']
    .map((k) => (l.ch || []).filter((c) => c.k === k))
    .reduce((a, x) => a.concat(x), [])
    .map(
      (c) =>
        c.b +
        (c.k === 'in'
          ? c.fr
            ? ' (' + locLb(c.fr) + '에서 이동)'
            : ' 추가'
          : c.k === 'out'
            ? c.to
              ? (c.rem ? ' 일부 → ' : ' → ') + locLb(c.to)
              : c.rem
                ? ' 일부 제외'
                : ' 제외'
            : ' 진열 정리'),
    )
    .join(' · ');
}
/* 변경 이유: 저장된 값(예전 기록과 같게)은 그대로 두고 화면에만 업무용 말로 */
const RSN = { '잘 팔려서 확대': '판매 호조', '신상 입고': '신상품 입고', '진열 손봄': '진열 정리' };
export const rsLb = (r) => RSN[r] || r;
/* DP 기록 찾기: 브랜드·상품(지금 이름도)·위치·이유·메모 — 띄어 쓴 낱말이 모두 들어 있으면 · 돌려주는 값 = null 또는 찾은 상품 이름 목록
   txt 예전 기록의 위치 글 · cur {상품 id: 지금 이름} */
export function dpFind(l, q, nn, cur, txt) {
  var W = String(q || '')
    .split(/\s+/)
    .map(nn)
    .filter(Boolean);
  if (!W.length) return [];
  var ch = l.v === 4 ? l.ch || [] : [{ b: l.brand, items: l.items }],
    IT = ch.reduce((a, c) => a.concat(c.items || []), []),
    names = (x) => nn(x.n) + '\n' + nn((cur && x.id && cur[x.id]) || ''),
    T = [txt, locLb(l.loc), (l.rs || []).map((r) => r + ' ' + rsLb(r)).join(' '), l.why, l.result]
      .concat(ch.reduce((a, c) => a.concat([c.b, locLb(c.fr), locLb(c.to)]), []))
      .map((x) => nn(x || ''))
      .concat(IT.map(names))
      .join('\n');
  if (!W.every((w) => T.indexOf(w) >= 0)) return null;
  return IT.filter((x) => W.every((w) => names(x).indexOf(w) >= 0)).map((x) => x.n);
}
/* 하루 매출 문서 → {t 매출, p{상품 이름(nn): [금액, 수량]}} · al {옛 이름(nn): 지금 이름(nn)} */
export function dayProds(x, al, nn) {
  var p = {};
  Object.keys(x.prods || {}).forEach(function (n) {
    var k = al[nn(n)] || nn(n),
      a = x.prods[n] || [],
      o = p[k] || (p[k] = [0, 0]);
    o[0] += +a[0] || 0;
    o[1] += +a[1] || 0;
  });
  return { t: +x.sales || 0, p: p };
}
export function vmdCalc(I) {
  var items = I.items,
    LOGS = (I.logs || []).reduce((a, l) => a.concat(dpEvents(l)), []).filter((l) => l.brand && l.date),
    T = I.today,
    nn = I.nn,
    rule = I.cfg.rule || {},
    ex = I.cfg.ex,
    cool = +rule.cool || 14,
    newd = +rule.newd || 14;
  var R = {
    ok: !!(I.sd && I.logs && items.length),
    brands: {},
    fx: {},
    evs: LOGS,
    perf: {},
    lperf: {},
    hints: [],
    keep: [],
    nrec: 0,
  };
  if (!R.ok) return R;
  /* 상품 → 브랜드·카테고리 (VMD 제외는 뺌) */
  var has = (L) => L.reduce((o, x) => ((o[x] = 1), o), {}),
    exC = has(ex.c),
    exM = has(ex.m),
    exN = has(ex.n.map(nn)),
    n2 = {},
    B = R.brands;
  items.forEach(function (it) {
    if (!it.br || exM[it.br] || exC[it.c] || exN[it.nn]) return;
    var b = B[it.br] || (B[it.br] = { name: it.br, items: [], stock: 0, cq: {}, pd: {}, r30: 0, q30: 0, n30: 0 });
    n2[it.nn] = { b: it.br, c: it.c || '기타' };
    b.items.push(it);
    if (it.m) b.stock += Math.max(0, it.q);
  });
  /* 날짜별: BD 브랜드 [금액, 수량, 건수] · BC 브랜드×카테고리 건수 · CN 카테고리 건수 (영업일 = 매출이 있는 날) */
  var days = Object.keys(I.sd)
      .filter((d) => I.sd[d].t > 0 && d < T)
      .sort(),
    from30 = addDay(T, -30),
    fromS = addDay(T, -SPAN),
    BD = {},
    BC = {},
    CN = {},
    SP = {}; /* 날짜 → 브랜드 → 그날 팔린 상품들 */
  days.forEach(function (d) {
    var o = (BD[d] = {}),
      oc = (BC[d] = {}),
      cn = (CN[d] = {}),
      sp = (SP[d] = {});
    Object.keys(I.sd[d].p).forEach(function (n) {
      var w = n2[n]; /* 옛 이름 매출은 부르는 쪽이 이미 지금 이름으로 합쳐 둠 */
      if (!w) return;
      var v = I.sd[d].p[n],
        a = +v[0] || 0,
        k = +v[1] || 0,
        b = B[w.b],
        one = k > 0 ? 1 : 0,
        x = o[w.b] || (o[w.b] = [0, 0, 0]),
        kk = w.b + SEP + w.c;
      ((x[0] += a), (x[1] += k), (x[2] += one));
      oc[kk] = (oc[kk] || 0) + one;
      if (one) (sp[w.b] = sp[w.b] || []).push(n);
      cn[w.c] = (cn[w.c] || 0) + one;
      if (d >= fromS) b.cq[w.c] = (b.cq[w.c] || 0) + k;
      if (one && !b.first) b.first = d;
      if (d >= from30) {
        ((b.r30 += a), (b.q30 += k), (b.n30 += one));
        var p = b.pd[n] || (b.pd[n] = [0, 0, 0]);
        ((p[0] += a), (p[1] += k), (p[2] += one));
      }
    });
  });
  /* 브랜드: 대표 카테고리(최근 90일 판매 수량 최다, 안 팔렸으면 상품 최다) · 평소 하루 판매(최근 30일 영업일 평균) · 재고 일수 */
  var top = function (o) {
      return Object.keys(o).sort((a, b) => o[b] - o[a] || (a < b ? -1 : 1))[0];
    },
    D30 = days.filter((d) => d >= from30).length;
  R.d30 = D30;
  Object.keys(B).forEach(function (bn) {
    var b = B[bn],
      cnt = {},
      m = top(b.cq);
    b.items.forEach((it) => (cnt[it.c || '기타'] = (cnt[it.c || '기타'] || 0) + 1));
    b.cat = m && b.cq[m] > 0 ? m : top(cnt);
    b.nd = D30 ? b.n30 / D30 : 0;
    b.qd = D30 ? b.q30 / D30 : 0;
    b.rd = D30 ? b.r30 / D30 : 0;
    b.sdays = b.qd > 0 ? b.stock / b.qd : Infinity;
    b.prods = b.items
      .map(function (it) {
        var p = b.pd[it.nn] || Z0;
        return { n: it.n, r: p[0], q: p[1], c: p[2], stock: it.m ? it.q : null };
      })
      .sort((x, y) => y.c - x.c || y.q - x.q || (x.n < y.n ? -1 : 1));
  });
  gradeABC(B);

  /* DP 전/후 */
  var last = {};
  LOGS.forEach(function (l) {
    R.perf[l.id] = perfOf({ brand: l.brand, cat: (B[l.brand] || {}).cat, d0: l.date, days, BD, BC, CN, T });
    var o = last[l.brand];
    if (!sameSpot(l) && l.date <= T && (!o || o.date < l.date || (o.date === l.date && (o.at || 0) < (l.at || 0))))
      last[l.brand] = l;
  });
  /* 자리 지키기: 처음 팔린 지(그 전 4주 기록이 있을 때) · 옮긴 지 얼마 안 된 브랜드 = 데이터가 쌓이게 그대로 */
  Object.keys(B).forEach(function (bn) {
    var b = B[bn],
      L = last[bn] || null,
      n = b.first && b.first >= addDay(T, -newd) && days[0] <= addDay(b.first, -28) ? addDay(b.first, newd) : '',
      m = L && !L.out && dayDiff(L.date, T) < cool ? addDay(L.date, cool) : '';
    b.last = L;
    b.isNew = !!n;
    if (n || m) {
      b.keep = m > n ? { until: m, why: 'moved', d: L.date } : { until: n, why: 'new', d: b.first };
      R.keep.push(bn);
    }
  });
  R.keep.sort((a, b) => (B[a].keep.until < B[b].keep.until ? -1 : 1));

  R.hasMap = !!(I.map && allFx(I.map).length);
  if (R.hasMap)
    places(
      R,
      I,
      LOGS,
      days.filter((d) => d >= fromS),
      BD,
      SP,
    );
  R.hints = hints(R, T);
  return R;
}
/* 브랜드 A·B·C: 같은 카테고리 안 30일 판매 건수 순 상위 20% · 다음 30% · 나머지 (팔린 브랜드가 BMIN 개 미만인 카테고리는 매장 전체 순위) */
function gradeABC(B) {
  var sold = Object.keys(B)
      .filter((bn) => B[bn].n30 > 0)
      .sort((a, b) => B[b].n30 - B[a].n30 || B[b].q30 - B[a].q30 || B[b].r30 - B[a].r30),
    byCat = {},
    g = (i, n) => ((i + 1) / n <= 0.2 ? 'A' : (i + 1) / n <= 0.5 ? 'B' : 'C');
  sold.forEach((bn, i) => ((B[bn].grade = g(i, sold.length)), (byCat[B[bn].cat] = byCat[B[bn].cat] || []).push(bn)));
  Object.keys(byCat).forEach(function (k) {
    if (byCat[k].length >= BMIN) byCat[k].forEach((bn, i) => (B[bn].grade = g(i, byCat[k].length)));
  });
}
/* DP 한 건의 전/후 14일 (DP 당일은 안 셈) — 판정하지 않고 숫자와 데이터 양만
   a = {brand, cat, d0, days, BD, BC, CN, T} → {nb, na 영업일 수, dn 지난 날, fin 14일 지남, bn, an 건수, bq, aq 수량, ba, aa 하루 금액,
   rel 하루 건수 변화(전에 팔렸을 때만), few 적음, cf 같은 카테고리 다른 브랜드들의 변화(참고)} */
export function perfOf(a) {
  var yd = addDay(a.T, -1),
    end = addDay(a.d0, 14),
    aT = end < yd ? end : yd,
    Bd = a.days.filter((d) => d >= addDay(a.d0, -14) && d < a.d0),
    Ad = a.days.filter((d) => d > a.d0 && d <= aT),
    g = (L, i) => L.reduce((s, d) => s + ((a.BD[d][a.brand] || Z0)[i] || 0), 0),
    ct = (L) => L.reduce((s, d) => s + (a.CN[d][a.cat] || 0) - (a.BC[d][a.brand + SEP + a.cat] || 0), 0),
    nb = Bd.length,
    na = Ad.length,
    o = { nb: nb, na: na, dn: Math.max(0, dayDiff(a.d0, a.T)), fin: end <= yd, cat: a.cat || '' };
  ((o.bn = g(Bd, 2)), (o.an = g(Ad, 2)), (o.bq = g(Bd, 1)), (o.aq = g(Ad, 1)));
  o.ba = nb ? g(Bd, 0) / nb : 0;
  o.aa = na ? g(Ad, 0) / na : 0;
  o.few = o.bn + o.an < 10;
  /* 우연히도 흔한 차이인가 (흔들림의 2배를 넘어야 제안에 올림) */
  o.sure = !o.few && Math.abs(o.an - (o.bn * na) / nb) >= 2 * Math.sqrt(o.an + o.bn * (na / nb) * (na / nb));
  o.rel = nb >= 3 && na >= 3 && o.bn > 0 ? o.an / na / (o.bn / nb) - 1 : null;
  var cb = nb ? ct(Bd) : 0;
  o.cf = o.rel != null && cb >= CMIN ? ct(Ad) / na / (cb / nb) - 1 : null;
  return o;
}
/* 자리: 구역마다 판매 밀도(브랜드 하나당 하루 건수)와 같은 카테고리 다른 자리와의 비교 · 브랜드마다 지나온 자리 */
function places(R, I, LOGS, days, BD, SP) {
  var B = R.brands,
    F = R.fx,
    NM = {},
    cell =
      {} /* 브랜드|구역 → {days, n 나눈 건수, w 나눈 날, k 가장 많이 나뉜 곳 수, sd·sn 여기 한 곳에만 있던 날·건수, a 첫날, z 끝날} */,
    FD = {} /* 구역|날짜 → [그날 건수, 브랜드 수] (나눈 값) */,
    catAll = {} /* 카테고리 → [브랜드·날, 건수] (여러 자리에 있어도 하루 한 번) */,
    rec = {},
    snaps = I.snaps || {},
    ID = {};
  I.items.forEach((it) => it.id && (ID[it.id] = it.nn));
  allFx(I.map).forEach(function (q) {
    F[q.fx.id] = {
      id: q.fx.id,
      fl: q.fl,
      name: fxName(q.fx),
      now: [],
      bd: 0,
      n: 0,
      dset: {},
      bset: {},
      cat: {},
    };
  });
  Object.keys(snaps)
    .sort()
    .forEach((d) => Object.keys(snaps[d].fx || {}).forEach((id) => (NM[id] = snaps[d].fx[id])));
  /* 하루 배치가 없는 날 = DP 기록으로 (옮긴 다음 날부터 다음 기록 전날까지 · 블록을 아직 연결하지 않은 예전 기록이 있으면 모르는 날) */
  var L3 = {},
    TR = {};
  LOGS.filter((l) => !sameSpot(l))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at || 0) - (b.at || 0)))
    .forEach(function (l) {
      (L3[l.brand] = L3[l.brand] || []).push(l);
      [l.to, l.keep ? l.from : null].concat(l.pl || []).forEach((x) => x && x.fx && (NM[x.fx] = NM[x.fx] || x));
    });
  Object.keys(L3).forEach((bn) => (TR[bn] = trackBrand(L3[bn])));
  var fromLog = function (bn, d) {
    var L = TR[bn] || [],
      i = L.length - 1;
    while (i >= 0 && L[i].date > d) i--;
    return i < 0 || L[i].date === d ? [] : L[i].fx || [];
  };
  var whereWas = function (bn, d) {
    var s = snaps[d];
    if (!s) return fromLog(bn, d);
    /* 며칠 뒤에 적은 기록: 그 사이 밤마다 남은 배치는 아직 옛 위치라 기록이 맞아요 */
    var late = (L3[bn] || []).filter((l) => l.date < d).pop();
    if (late && late.v === 4 && d < madeOn(late)) return fromLog(bn, d);
    var L = (s.b || {})[bn] || [],
      p = snaps[addDay(d, -1)];
    if ((L3[bn] || []).some((l) => l.date === d)) return [];
    /* 어제와 자리가 다르면 = 옮긴 날 → 하루가 두 자리에 섞여서 안 셈 */
    if (p && ((p.b || {})[bn] || []).slice().sort().join() !== L.slice().sort().join()) return [];
    return L;
  };
  var outOn = (bn, d, id) => (((snaps[d] || {}).z || {})[bn] || []).indexOf(id) >= 0;
  days.forEach(function (d) {
    Object.keys(B).forEach(function (bn) {
      var W = whereWas(bn, d),
        v = BD[d][bn] || Z0,
        c = B[bn].cat,
        /* 하루 종일 품절이던 구역은 빼요: 팔 것이 없던 날을 '안 팔리는 위치'로 세지 않게 (전날 밤과 그날 밤 모두 품절 · 2026-12-31 점검) */
        S = W.filter((id) => !(outOn(bn, d, id) && outOn(bn, addDay(d, -1), id)));
      if (S.length || !v[2]) W = S;
      if (!W.length) return;
      rec[d] = 1;
      var ca = (catAll[c] = catAll[c] || [0, 0]);
      (ca[0]++, (ca[1] += v[2]));
      /* 여러 구역에 나뉘어 있으면 어디서 팔렸는지 몰라요 → 건수도 날도 구역 수로 똑같이 나눔 (원제님 2026-12-28)
         날까지 나눠야 '여러 곳에 있는 브랜드가 놓인 구역'이 괜히 좋아 보이거나 나빠 보이지 않아요 */
      /* 상품이 어느 구역에 있는지 알면 상품대로, 모르면 구역 수로 똑같이 */
      var sp = splitDay(((snaps[d] || {}).p || {})[bn], W, SP[d][bn] || [], (x) => ID[x[0]] || I.nn(x[1]));
      W.forEach(function (id) {
        var w = sp ? sp.w[id] : 1 / W.length,
          n = sp ? sp.n[id] : v[2] * w,
          nk = sp ? sp.k[id] : W.length;
        var k = bn + SEP + id,
          x = cell[k] || (cell[k] = { b: bn, fx: id, days: 0, n: 0, w: 0, k: 1, sd: 0, sn: 0, a: d }),
          f = F[id];
        (x.days++, (x.n += n), (x.w += w), (x.k = Math.max(x.k, nk)), (x.z = d));
        if (W.length === 1) (x.sd++, (x.sn += n));
        var fd = (FD[id + SEP + d] = FD[id + SEP + d] || [0, 0]);
        ((fd[0] += n), (fd[1] += w));
        if (!f) return;
        ((f.bd += w), (f.n += n), (f.dset[d] = 1), (f.bset[bn] = 1));
        var fc = (f.cat[c] = f.cat[c] || [0, 0]);
        ((fc[0] += w), (fc[1] += n));
      });
    });
  });
  var RD = Object.keys(rec).sort();
  R.nrec = RD.length;
  R.rec0 = RD[0] || '';
  R.lastRec = RD[RD.length - 1] || '';
  /* 위치 기준 DP 의 그 구역 전/후 14일 (배치 기록이 있는 영업일만)
     브랜드 하나당으로 봐요: 합계로 보면 브랜드를 더 놓기만 해도 오르고, 다른 곳에도 나눠 놓기만 해도 내려가서 */
  (I.logs || []).forEach(function (l) {
    if (l.v !== 4 || !l.loc || !l.date) return;
    var S = (ok) => days.filter((d) => ok(d) && FD[l.loc.fx + SEP + d]),
      sum = (L, i) => L.reduce((a, d) => a + FD[l.loc.fx + SEP + d][i], 0),
      Bd = S((d) => d >= addDay(l.date, -14) && d < l.date),
      Ad = S((d) => d > l.date && d <= addDay(l.date, 14)),
      o = (R.lperf[l.id] = { nb: Bd.length, na: Ad.length, bn: sum(Bd, 0), an: sum(Ad, 0), rel: null });
    if (o.nb >= 3 && o.na >= 3 && o.bn > 0) o.rel = o.an / sum(Ad, 1) / (o.bn / sum(Bd, 1)) - 1;
  });
  /* 지나온 자리 */
  Object.keys(cell).forEach(function (k) {
    var x = cell[k],
      b = B[x.b],
      f = F[x.fx] || NM[x.fx] || {};
    x.name = (f.fl ? f.fl + ' ' : '') + (f.name || '없어진 구역');
    x.nd = x.n / x.days;
    (b.path = b.path || []).push(x);
  });
  Object.keys(B).forEach((bn) => (B[bn].path || []).sort((x, y) => (x.a < y.a ? -1 : x.a > y.a ? 1 : 0)));
  Object.keys(B).forEach((bn) => (B[bn].pw = power(B[bn], catAll[B[bn].cat])));
  /* 지금 자리 = 배치 (적재는 따로) */
  var PI = placeIndex(I.map, I.place);
  Object.keys(B).forEach(function (bn) {
    var b = B[bn],
      s = PI.show[bn] || {};
    b.st = PI.st[bn] || [];
    b.locs = Object.keys(s).map((k) => ({ fl: s[k].fl, name: s[k].name, fx: k, lb: s[k].lb }));
    b.locs.forEach((o) => F[o.fx] && F[o.fx].now.push(bn));
    /* 지금 자리에 있은 지 며칠 (기록으로 아는 만큼만) */
    b.locs.forEach(function (o) {
      var x = cell[bn + SEP + o.fx];
      o.stay = x && x.z >= addDay(R.lastRec, -7) ? dayDiff(x.a, x.z) + 1 : 0;
    });
  });
  /* 그 브랜드가 이 구역 말고 다른 자리에서 (나눈 날·건수 · solo = 한 곳에만 있던 날만) */
  var elseOf = (bn, id, solo) =>
    (B[bn].path || []).reduce(
      (o, x) => (x.fx === id ? o : { days: o.days + (solo ? x.sd : x.w), n: o.n + (solo ? x.sn : x.n) }),
      { days: 0, n: 0 },
    );
  Object.keys(F).forEach(function (id) {
    var f = F[id];
    f.days = Object.keys(f.dset).length;
    f.nb = Object.keys(f.bset).length;
    f.nd = f.bd ? f.n / f.bd : null;
    /* 같은 카테고리의 다른 자리와 비교 (카테고리마다 원래 팔리는 양이 달라서) */
    var act = 0,
      exp = 0,
      ve = 0 /* 기대값의 흔들림 */,
      here = [],
      sq = (x) => x * x;
    Object.keys(f.cat).forEach(function (c) {
      var od = catAll[c][0] - f.cat[c][0],
        on = catAll[c][1] - f.cat[c][1],
        r = on / od,
        w = f.cat[c][0] / od,
        v = 0;
      if (od < DMIN || on <= 0) return;
      act += f.cat[c][1];
      exp += f.cat[c][0] * r;
      Object.keys(B).forEach(function (bn) {
        if (B[bn].cat !== c) return;
        var me = cell[bn + SEP + id],
          e = elseOf(bn, id);
        if (me) here.push([me.n, me.w * r]);
        v += sq(e.n - e.days * r);
      });
      ve += sq(w) * Math.max(v, on);
    });
    f.cmp = exp > 0;
    f.rel = f.cmp ? act / exp - 1 : null;
    f.enough = f.cmp && f.days >= DMIN && f.nb >= BRMIN && act + exp >= NMIN;
    /* 우연이 아닌가: 브랜드마다 들쭉날쭉한 만큼을 오차로 잡고 그 2배를 넘을 때만 (섞은 배치 검사 docs/vmd-formulas.md 5) */
    var k = here.length,
      vh = here.reduce((a, x) => a + sq(x[0] - (x[1] * act) / exp), 0) * (k > 1 ? k / (k - 1) : 1);
    f.sure = f.enough && Math.abs(act - exp) >= 2 * Math.sqrt(Math.max(vh, act, 1) + ve);
    f.lv = !f.enough ? '' : f.sure && f.rel >= GAP ? 'hi' : f.sure && f.rel <= -GAP ? 'lo' : 'mid';
    /* 같은 브랜드끼리: 여기서도 다른 자리에서도 7일 이상 있던 브랜드만 (브랜드 힘을 뺀 비교)
       동시에 여러 곳에 있던 날은 어디서 팔렸는지 몰라서 비교에 못 써요 → 한 곳에만 있던 날끼리 */
    var sa = 0,
      se = 0,
      sv = 0,
      sn = 0;
    Object.keys(f.bset).forEach(function (bn) {
      var me = cell[bn + SEP + id],
        e = elseOf(bn, id, true);
      if (me.sd < 7 || e.days < 7 || me.sn + e.n < 5) return;
      sn++;
      sa += me.sn;
      se += (me.sd * e.n) / e.days;
      sv += sq(me.sd / e.days) * e.n;
    });
    f.same = sn && se > 0 ? { n: sn, rel: sa / se - 1, sure: Math.abs(sa - se) >= 2.5 * Math.sqrt(sa + sv) } : null;
    /* 같은 브랜드끼리 비교하면 반대라면 = 자리가 아니라 브랜드 때문일 수 있어서 우수·저조를 붙이지 않아요 (원제님 2026-12-31) */
    if (f.same && f.same.n >= BRMIN && ((f.lv === 'hi' && f.same.rel < 0) || (f.lv === 'lo' && f.same.rel > 0))) {
      f.lv = 'mid';
      f.brx = true;
    }
    f.brs = Object.keys(f.bset)
      .map((bn) => cell[bn + SEP + id])
      .sort((x, y) => y.nd - x.nd);
    delete f.dset;
    delete f.bset;
  });
}
/* 여러 구역에 있는 브랜드의 하루를 상품으로 나눔 · P = 그날 배치의 [[상품 id, 이름, [구역]]] (daySnap 의 p) · W 구역들 · sold 그날 팔린 상품들
   → {w{구역: 날의 몫 = 거기 있던 상품의 비율}, n{구역: 건수}, k{구역: 가장 많이 나뉜 곳 수}} · 상품이 등록 안 된 구역이 하나라도 있으면 null(똑같이 나눔) */
function splitDay(P, W, sold, key) {
  if (!P || W.length < 2) return null;
  var o = { w: {}, n: {}, k: {} },
    at = {},
    tot = 0;
  W.forEach((z) => ((o.w[z] = o.n[z] = 0), (o.k[z] = 1)));
  P.forEach(function (x) {
    var Z = x[2].filter((z) => o.k[z]);
    if (!Z.length) return;
    tot++;
    at[key(x)] = Z;
    Z.forEach((z) => ((o.w[z] += 1 / Z.length), (o.k[z] = Math.max(o.k[z], Z.length))));
  });
  if (!W.every((z) => o.w[z] > 0)) return null;
  W.forEach((z) => (o.w[z] /= tot));
  sold.forEach(function (n) {
    var Z = at[n];
    (Z || W).forEach((z) => (o.n[z] += Z ? 1 / Z.length : o.w[z]));
  });
  return o;
}
/* 브랜드의 힘: 한 곳에만 있던 날로, 7일 이상 있던 구역마다 같은 카테고리의 다른 브랜드 평균과 견줌
   → {n 구역 수, up 평균 이상이던 구역 수, rel 전체 차이} | null(견줄 만한 구역이 없음) */
function power(b, all) {
  var me = (b.path || []).reduce((o, x) => [o[0] + x.w, o[1] + x.n], [0, 0]),
    od = all ? all[0] - Math.max(me[0], 0) : 0,
    r = od >= DMIN ? (all[1] - me[1]) / od : 0,
    L = (b.path || []).filter((x) => x.sd >= 7),
    sd = L.reduce((a, x) => a + x.sd, 0),
    sn = L.reduce((a, x) => a + x.sn, 0);
  if (!(r > 0) || !L.length || sn + sd * r < 10) return null;
  return { n: L.length, up: L.filter((x) => x.sn / x.sd >= r).length, rel: sn / sd / r - 1 };
}
/* 그 구역에 두자고 제안할 만한가: 구역엔 카테고리를 정하지 않으니 지금 놓인 브랜드로 짐작해요
   같은 카테고리 브랜드가 있거나 · 비었거나 · 세 카테고리 넘게 섞인 구역 (직원이 고를 땐 어느 구역이든 돼요) */
export function fits(b, f, B) {
  var c = {};
  f.now.forEach((bn) => (c[(B[bn] || {}).cat] = 1));
  var n = Object.keys(c).length;
  return !n || !!c[b.cat] || n >= 3;
}
/* 진열 제안 = 생각거리: {k, key, b, fx, t 근거, q 질문, log}
   종류를 번갈아 (lift 잘 팔리는 자리 · try 덜 팔리는 자리 · after 옮긴 뒤 · long 오래 같은 자리) */
function hints(R, T) {
  var B = R.brands,
    F = R.fx,
    G = { lift: [], after: [], try: [], long: [] },
    N = (f) => f.fl + ' ' + f.name,
    base = (f) => '같은 카테고리 다른 위치보다 ' + pct(f.rel) + ' (기록 ' + f.days + '일 · 브랜드 ' + f.nb + '개)',
    at = (b, id) => (b.locs || []).some((o) => o.fx === id),
    fl = Object.keys(F).map((k) => F[k]),
    hi = fl.filter((f) => f.lv === 'hi').sort((a, b) => b.rel - a.rel),
    lo = fl.filter((f) => f.lv === 'lo').sort((a, b) => a.rel - b.rel),
    used = {};
  hi.forEach(function (f) {
    var weak = f.now
        .map((bn) => B[bn])
        .filter((b) => b.grade !== 'A' && b.grade !== 'B' && !b.keep)
        .sort((a, b) => a.n30 - b.n30)[0],
      strong = Object.keys(B)
        .map((bn) => B[bn])
        .filter(
          (b) =>
            b.grade === 'A' &&
            !b.keep &&
            !used[b.name] &&
            fits(b, f, B) &&
            !(b.locs || []).some((o) => o.fx === f.id || (F[o.fx] || {}).lv === 'hi'),
        )
        .sort((a, b) => b.n30 - a.n30)[0];
    if (!weak) return;
    if (strong) used[strong.name] = 1;
    G.lift.push({
      k: 'lift',
      key: f.id + '|' + weak.name,
      b: weak.name,
      fx: f.id,
      hd: N(f),
      t: '판매 우수 위치예요. ' + base(f) + ' · 지금 ' + weak.name + ' ' + per10(weak.nd),
      q: strong
        ? '판매가 더 좋은 ' + strong.name + '(' + per10(strong.nd) + ')을 이 위치에 진열해 보면 어떨까요?'
        : '이 위치에 더 잘 맞는 브랜드가 있을까요?',
    });
  });
  lo.forEach(function (f) {
    var b = f.now
        .map((bn) => B[bn])
        .filter((x) => x.grade === 'A' && !x.keep && !used[x.name])
        .sort((x, y) => y.n30 - x.n30)[0],
      to = b && hi.filter((h) => fits(b, h, B) && !at(b, h.id))[0];
    if (!b) return;
    used[b.name] = 1;
    G.try.push({
      k: 'try',
      key: b.name + '|' + f.id,
      b: b.name,
      fx: f.id,
      hd: b.name,
      t: '판매 우수 브랜드(' + per10(b.nd) + ')인데 판매 저조 위치 ' + N(f) + '에 있어요. ' + base(f),
      q: to ? N(to) + ' 같은 다른 위치에서는 어떨까요?' : '다른 위치에서는 어떨까요?',
    });
  });
  Object.keys(B).forEach(function (bn) {
    var b = B[bn],
      l = b.last,
      o = l && R.perf[l.id];
    if (l && !l.out && o.fin && dayDiff(l.date, T) <= 28 && o.sure && o.rel != null && Math.abs(o.rel) >= 0.3)
      G.after.push({
        k: 'after',
        key: l.id,
        b: bn,
        log: l.lid || l.id,
        hd: bn,
        w: Math.abs(Math.log(Math.max(0.05, 1 + o.rel))) * Math.sqrt(o.bn + o.an),
        t:
          mdS(l.date) +
          ' 진열 변경 전 14일 ' +
          o.bn +
          '건 → 뒤 14일 ' +
          o.an +
          '건 (' +
          pct(o.rel) +
          ')' +
          (o.cf != null ? ' · 같은 카테고리는 ' + pct(o.cf) : ''),
        q: !o.an
          ? '14일 동안 판매가 없어요. 품절이었을까요, 위치에서 잘 안 보였을까요?'
          : o.rel > 0
            ? '위치 효과일까요, 행사·계절일까요, 우연일까요? 비슷한 브랜드에도 해 볼 만할까요?'
            : '위치 때문일까요, 재고·계절일까요, 우연일까요? 전후 사진을 같이 보면 어떨까요?',
      });
    if (b.keep || used[bn]) return;
    (b.locs || []).forEach(function (q) {
      if (q.stay < LONG || (b.path || []).length > 1 || !b.n30) return;
      used[bn] = 1;
      G.long.push({
        k: 'long',
        key: bn + '|' + q.fx,
        b: bn,
        fx: q.fx,
        hd: bn,
        w: (b.grade === 'B' ? 1e6 : 0) + b.n30 /* 중간쯤 팔리는 브랜드가 부담 없이 비교하기 좋아요 */,
        t: N(F[q.fx]) + '에만 ' + q.stay + '일째예요. ' + per10(b.nd),
        q: '다른 위치에서 2주만 비교해 보면 어떨까요?',
      });
    });
  });
  ['after', 'long'].forEach((k) => G[k].sort((a, b) => b.w - a.w || (a.b < b.b ? -1 : 1)));
  /* 한꺼번에 여러 브랜드를 옮기면 비교가 안 돼요 → 비교해 보기는 한 번에 하나 */
  G.long = G.long.slice(0, 1);
  var out = [];
  for (var i = 0; ['lift', 'after', 'try', 'long'].filter((k) => G[k][i] && out.push(G[k][i])).length; i++);
  return out;
}
