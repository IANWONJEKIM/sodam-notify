/* 🪟 VMD (2026-12-01) — 대형 유통 공간 관리 방식 · 구역 등급은 사람이 정하지 않고 데이터로
   - 브랜드(상품 DB 제조사) 단위로 매일 계산: 매출 등급 ABC(30일, 상위 20%·다음 30%·나머지) · 추세(최근 7일 vs 8~35일 전, 매장 흐름 보정)
     · 재고 일수 · 신상(이전 4주 판매 없음) · 지금 자리(마지막 DP 기록)
   - 구역 효과 = 그 구역으로 옮긴 DP의 전후 14일 매출 변화(같은 기간 옮기지 않은 브랜드들 흐름으로 보정) · 한 브랜드 한 표 · 평균 쪽으로 당김(k=3) · 5표 이상만 A/B/C(1/3씩, 5~7 참고·8+ 확실)
     빼는 이동: 이유 판매 부진·신상 입고·시즌·행사·진열 손봄 / 같은 구역 안 / 같은 브랜드 이동 겹침 / 옮기기 전부터 ±50% 오르내림 (전문가 검토 2026-12-01, docs/review-log.md)
   - 오늘 할 일(우선순위): 재고 보충 → (14일 쿨다운 제외) 신상 노출 → 자리 맞바꾸기 → 급락(진열 손보기 → 그래도면 자리 옮기기) → 급증(키우기) → 재고 과다(행사·묶음) · 하루 최대 n건 + 시험 진열 1건
   - dplog/{id} {v:2, date, brand, items[{n,b,id}], from{fl,z,s}|null, fromNew, to{fl,z,s}, out, rs[], why, result, bf[{u,p}], af[{u,p}], reqId, by, at}
     (예전 기록 v:1 은 zone·spot 글을 구역으로 맞춘 to 를 같이 저장)
   - vmd/cfg {zones{'1F':[], '2F':[]}, ex{c[],m[],n[]}, rule{cool,newd,down,up,over,daily}} · dpreq (입고에서 넘어옴) */
import { S, UN, isAdmin, narrow } from './state.js';
import { esc, safeUrl, toast, errMsg } from './util.js';
import { dref, dcol } from './store.js';
import { db, firebase, stor } from './firebase.js';
import { render } from './ui/render.js';
import { ic } from './ui/icons.js';
import { who } from './order.js';
import { invItems, invVer, startStock } from './stock.js';
import { shrink } from './files.js';

var V = { v: 'todo', pf: 'all' };
var ON = false,
  CU = [];
var WD = ['일', '월', '화', '수', '목', '금', '토'];
var ZDEF = {
  '1F': [
    'FANCY',
    'LIVING',
    '로컬렉',
    '전통주 코너',
    '냉장/냉동식품',
    '소담잇츠',
    '소담 스테이지',
    '로컬팝업존',
    '캐셔',
    'AI스냅코인',
    '인포메이션 DID',
    'NFC MEDIA',
  ],
  '2F': [
    '뷰티',
    '프레그런스',
    '퍼퓸',
    '쥬얼리',
    '라이프스타일',
    '아일랜드',
    'K-GOODS',
    '로컬센트룸',
    '벨리곰 굿즈',
    '테라스',
    'AI사주',
    '인포메이션',
  ],
};
var ZMIN = 5; /* 구역 등급을 매기는 최소 표(브랜드) 수 */
var RDEF = { cool: 14, newd: 14, down: -0.4, up: 0.5, over: 60, daily: 5 };
var DPRS = [
  '판매 부진',
  '잘 팔려서 확대',
  '신상 입고',
  '시즌·행사',
  '재고 많음',
  '재고 적음',
  '동선 개선',
  '진열 손봄',
  '시험 진열',
  '기타',
];
var MAXPH = 3;

/* ── 날짜 ── */
function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
function dk(d) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
function pk(k) {
  var p = k.split('-');
  return new Date(+p[0], +p[1] - 1, +p[2]);
}
function addD(k, n) {
  var d = pk(k);
  d.setDate(d.getDate() + n);
  return dk(d);
}
function today() {
  return dk(new Date());
}
function md(k) {
  if (!k) return '';
  var d = pk(String(k).slice(0, 10));
  return d.getMonth() + 1 + '/' + d.getDate() + ' (' + WD[d.getDay()] + ')';
}
function ddiff(k) {
  return Math.round((pk(k) - pk(today())) / 86400000);
}
function nn(s) {
  return String(s || '')
    .replace(/\s+/g, '')
    .toLowerCase();
}
function wonK(v) {
  v = Math.round(v || 0);
  return v >= 10000 ? Math.round(v / 1000) / 10 + '만원' : v.toLocaleString('ko-KR') + '원';
}
function pct(v) {
  var n = Math.round(v * 100);
  return (n > 0 ? '+' : '') + n + '%';
}
function q1(v) {
  return String(Math.round(v * 10) / 10);
}
function noop() {}
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
function soon() {
  if (S.tab === 'vmd') render();
}

/* ── 데이터 ── */
function startVmd() {
  if (ON) return;
  ON = true;
  startStock();
  UN.push(function () {
    CU.forEach(function (f) {
      try {
        f();
      } catch (e) {}
    });
    CU = [];
    ON = false;
    V.logs = V.req = V.cfg = null;
    /* 매출도 처음부터 다시 (불러온 범위·날짜를 남겨 두면 다시 안 불러와서 '불러오는 중'에 멈춰요) */
    V.sales = V.salesFrom = V.salesDay = null;
    V.salesLoading = false;
  });
  CU.push(
    dcol('dplog')
      .orderBy('at', 'desc')
      .limit(1500)
      .onSnapshot(function (s) {
        V.logs = s.docs.map(function (d) {
          var o = d.data();
          o.id = d.id;
          return o;
        });
        V.ver = (V.ver || 0) + 1;
        loadSales();
        soon();
      }, noop),
  );
  CU.push(
    dcol('dpreq')
      .orderBy('at', 'desc')
      .limit(300)
      .onSnapshot(function (s) {
        V.req = s.docs.map(function (d) {
          var o = d.data();
          o.id = d.id;
          return o;
        });
        soon();
      }, noop),
  );
  CU.push(
    dref('vmd/cfg').onSnapshot(function (d) {
      V.cfg = d.data() || {};
      V.ver = (V.ver || 0) + 1;
      soon();
    }, noop),
  );
}
function cfg() {
  var c = V.cfg || {};
  return {
    zones: c.zones && (c.zones['1F'] || c.zones['2F']) ? c.zones : ZDEF,
    ex: Object.assign({ c: [], m: [], n: [] }, c.ex || {}),
    rule: Object.assign({}, RDEF, c.rule || {}),
  };
}
/* 매출: 가장 이른 DP 기록 14일 전(또는 40일 전)부터 */
function loadSales() {
  if (V.salesLoading) return;
  var from = addD(today(), -42);
  (V.logs || []).forEach(function (l) {
    if (l.date && addD(l.date, -15) < from) from = addD(l.date, -15);
  });
  /* 이미 불러온 범위면 그대로 · 날짜가 바뀌면(앱을 며칠 켜 둔 경우) 다시 */
  if (V.salesFrom && V.salesFrom <= from && V.salesDay === today()) return;
  V.salesLoading = true;
  dcol('sales')
    .where(firebase.firestore.FieldPath.documentId(), '>=', from)
    .get()
    .then(
      function (s) {
        var D = {};
        s.forEach(function (d) {
          var x = d.data(),
            p = {};
          Object.keys(x.prods || {}).forEach(function (n) {
            p[nn(n)] = x.prods[n];
          });
          D[d.id] = { t: +x.sales || 0, p: p };
        });
        V.sales = D;
        V.salesFrom = from;
        V.salesDay = today();
        V.salesLoading = false;
        V.ver = (V.ver || 0) + 1;
        soon();
      },
      function () {
        V.salesLoading = false;
      },
    );
}

/* ── 계산 ── */
var CALC = null,
  CVER = '';
function zoneKey(fl, z) {
  return fl && z ? fl + ' ' + z : '';
}
/* 예전 기록(v1)의 자유 글 위치 → 구역 */
function guessZone(zone, spot) {
  var t = String(spot || '') + ' ' + String(zone || ''),
    fl = /2F/.test(zone || '') ? '2F' : '1F';
  var M = [
    [/로컬렉/, '1F', '로컬렉'],
    [/주류|전통주/, '1F', '전통주 코너'],
    [/냉장|냉동/, '1F', '냉장/냉동식품'],
    [/리빙/, '1F', 'LIVING'],
    [/팬시/, '1F', 'FANCY'],
    [/스테이지/, '1F', '소담 스테이지'],
    [/캐셔/, '1F', '캐셔'],
    [/로컬존|로컬팝업/, '1F', '로컬팝업존'],
    [/아일랜드/, '2F', '아일랜드'],
    [/뷰티|클렌징|기초/, '2F', '뷰티'],
    [/향수|바디미스트|비디미스트|프레그런스/, '2F', '프레그런스'],
    [/라이프\s*스타일/, '2F', '라이프스타일'],
    [/악세|쥬얼리/, '2F', '쥬얼리'],
  ];
  for (var i = 0; i < M.length; i++) if (M[i][0].test(t)) return { fl: M[i][1], z: M[i][2] };
  return fl && zone ? { fl: fl, z: '' } : null;
}
function locOf(l) {
  if (l.out) return null;
  if (l.to && l.to.z) return l.to;
  if (l.v !== 2) return guessZone(l.zone, l.spot);
  return null;
}
function calc() {
  var c = cfg(),
    items = invItems() || [],
    key = [V.ver, items.length, invVer(), today(), JSON.stringify(c)].join('|'); /* 재고 수량만 바뀌어도 다시 계산 */
  if (CALC && CVER === key) return CALC;
  CVER = key;
  var R = (CALC = { ok: !!(V.sales && V.logs && items.length), brands: {}, zones: {}, todo: [] });
  if (!R.ok) return R;
  var ex = c.ex,
    exC = {},
    exM = {},
    exN = {};
  ex.c.forEach((x) => (exC[x] = 1));
  ex.m.forEach((x) => (exM[x] = 1));
  ex.n.forEach((x) => (exN[nn(x)] = 1));
  /* 상품 → 브랜드 (VMD 제외는 뺌) */
  var n2b = {},
    B = R.brands;
  items.forEach(function (it) {
    if (!it.br || exM[it.br] || exC[it.c] || exN[it.nn]) return;
    n2b[it.nn] = it.br;
    var b = B[it.br] || (B[it.br] = { name: it.br, items: [], stock: 0, val: 0 });
    b.items.push(it);
    if (it.m) {
      b.stock += Math.max(0, it.q);
      b.val += Math.max(0, it.q) * (it.p || 0);
    }
  });
  /* 날짜별 브랜드 매출 */
  var SD = V.sales,
    days = Object.keys(SD)
      .filter((d) => SD[d].t > 0)
      .sort(),
    BD = {};
  days.forEach(function (d) {
    var o = (BD[d] = {});
    Object.keys(SD[d].p).forEach(function (n) {
      var b = n2b[n];
      if (!b) return;
      var v = SD[d].p[n],
        x = o[b] || (o[b] = [0, 0]);
      x[0] += +v[0] || 0;
      x[1] += +v[1] || 0;
    });
  });
  R.BD = BD;
  R.SD = SD;
  var t = today(),
    inR = (d, a, b) => d >= a && d <= b,
    base = days.filter((d) => inR(d, addD(t, -35), addD(t, -8))),
    rec = days.filter((d) => inR(d, addD(t, -7), addD(t, -1))),
    m30 = days.filter((d) => inR(d, addD(t, -30), addD(t, -1))),
    sum = (L, b, i) => L.reduce((a, d) => a + ((BD[d][b] || [0, 0])[i] || 0), 0),
    stT = (L) => L.reduce((a, d) => a + SD[d].t, 0),
    sr = base.length && rec.length ? stT(rec) / rec.length / (stT(base) / base.length) : 1;
  R.sr = sr;
  R.nBase = base.length;
  R.nRec = rec.length;
  /* 마지막 DP (자리) */
  var last = {};
  (V.logs || []).forEach(function (l) {
    if (!l.brand || !l.date) return;
    var k = l.date + (l.at || 0);
    if (!last[l.brand] || last[l.brand].k < k) last[l.brand] = { k: k, l: l };
  });
  Object.keys(B).forEach(function (bn) {
    var b = B[bn];
    b.r30 = sum(m30, bn, 0);
    b.q30 = sum(m30, bn, 1);
    b.rb = base.length ? sum(base, bn, 0) / base.length : 0;
    b.qb28 = sum(base, bn, 1);
    b.rr = rec.length ? sum(rec, bn, 0) / rec.length : 0;
    b.qr7 = sum(rec, bn, 1);
    b.exp = b.rb * sr;
    b.rel = b.rb > 0 ? b.rr / b.exp - 1 : null;
    b.rate = Math.max(b.q30 / 30, rec.length ? b.qr7 / rec.length : 0);
    b.sdays = b.rate > 0 ? b.stock / b.rate : Infinity;
    b.isNew = b.qb28 === 0 && b.qr7 > 0;
    var L = last[bn] && last[bn].l;
    b.last = L || null;
    b.loc = L ? locOf(L) : null;
    b.cool = L ? -ddiff(L.date) < cfg().rule.cool : false;
  });
  /* 매출 등급 ABC */
  var sold = Object.keys(B)
    .filter((bn) => B[bn].r30 > 0)
    .sort((a, b) => B[b].r30 - B[a].r30);
  sold.forEach(function (bn, i) {
    var p = (i + 1) / sold.length;
    B[bn].grade = p <= 0.2 ? 'A' : p <= 0.5 ? 'B' : 'C';
  });
  /* DP 전후 14일 (옮기지 않은 브랜드들의 흐름으로 보정 · 전문가 검토 2026-12-01) */
  R.perf = {};
  var byBrand = {};
  (V.logs || []).forEach(function (l) {
    if (l.brand && l.date) (byBrand[l.brand] = byBrand[l.brand] || []).push(l);
  });
  /* 그 DP 의 전후 14일 안에 옮겨진 브랜드들 (비교 기준에서 빼요) */
  var movedAround = function (l) {
    var a = addD(l.date, -14),
      z = addD(l.date, 14),
      o = {};
    (V.logs || []).forEach(function (x) {
      if (x.brand && x.date >= a && x.date <= z) o[x.brand] = 1;
    });
    return o;
  };
  /* 같은 브랜드를 전후 14일 안에 또 옮겼는지 (두 이동이 섞여요) */
  var overlaps = function (l) {
    var a = addD(l.date, -14),
      z = addD(l.date, 14);
    return (byBrand[l.brand] || []).some((x) => x !== l && x.id !== l.id && x.date >= a && x.date <= z);
  };
  (V.logs || []).forEach(function (l) {
    if (!l.brand || !l.date) return;
    R.perf[l.id] = perfOf(l.brand, l.date, days, BD, SD, movedAround(l), overlaps(l));
  });
  /* 구역 효과 */
  var Z = R.zones,
    all = [];
  Object.keys(c.zones).forEach(function (fl) {
    c.zones[fl].forEach(function (z) {
      Z[zoneKey(fl, z)] = { fl: fl, z: z, lifts: [], brands: [] };
    });
  });
  /* 구역 점수에서 빼는 이동 (전문가 검토 2026-12-01):
     - 이유가 판매 부진(반등 착시)·신상 입고·시즌·행사(상품·시기 때문)·진열 손봄(구역 이동 아님)
     - 같은 구역 안에서 옮긴 것 · 같은 브랜드의 다른 이동과 겹친 것 · 옮기기 전부터 ±50% 넘게 오르내리던 중
     그리고 한 구역에 같은 브랜드는 한 표(여러 번 옮겼으면 평균) */
  var EXR = { '판매 부진': 1, '신상 입고': 1, '시즌·행사': 1, '진열 손봄': 1 },
    votes = {};
  R.skip = { why: 0, same: 0, overlap: 0, trend: 0 };
  (V.logs || []).forEach(function (l) {
    var p = R.perf[l.id],
      loc = locOf(l);
    if (!loc || !loc.z || !p || !p.fin || p.st === 'few' || p.st === 'nobase' || p.st === 'new') return;
    if ((l.rs || []).some((r) => EXR[r])) return void R.skip.why++;
    if (l.from && l.from.z && l.from.z === loc.z && l.from.fl === loc.fl) return void R.skip.same++;
    if (p.overlap) return void R.skip.overlap++;
    if (p.trendy) return void R.skip.trend++;
    var k = zoneKey(loc.fl, loc.z),
      vk = k + '|' + l.brand;
    if (!Z[k]) Z[k] = { fl: loc.fl, z: loc.z, lifts: [], brands: [], extra: true };
    (votes[vk] = votes[vk] || { k: k, L: [] }).L.push(Math.max(-0.9, Math.min(3, p.rel)));
  });
  Object.keys(votes).forEach(function (vk) {
    var x = votes[vk],
      v = x.L.reduce((a, b) => a + b, 0) / x.L.length;
    Z[x.k].lifts.push(v);
    all.push(v);
  });
  var M = all.length ? all.reduce((a, x) => a + x, 0) / all.length : 0,
    K = 3,
    graded = [];
  R.zmean = M;
  Object.keys(Z).forEach(function (k) {
    var z = Z[k];
    z.n = z.lifts.length;
    z.eff = (z.lifts.reduce((a, x) => a + x, 0) + K * M) / (z.n + K);
    /* 신뢰도: 5표 아래 = 측정 중(등급 없음) · 5~7 = 참고 · 8 이상 = 확실 */
    z.conf = z.n >= 8 ? '확실' : z.n >= 5 ? '참고' : '';
    if (z.n >= ZMIN) graded.push(k);
  });
  graded.sort((a, b) => Z[b].eff - Z[a].eff);
  graded.forEach(function (k, i) {
    var p = (i + 1) / graded.length;
    Z[k].grade = graded.length < 3 ? null : p <= 1 / 3 ? 'A' : p <= 2 / 3 ? 'B' : 'C';
  });
  Object.keys(B).forEach(function (bn) {
    var b = B[bn];
    if (b.loc && b.loc.z) {
      var z = Z[zoneKey(b.loc.fl, b.loc.z)];
      if (z) {
        z.brands.push(bn);
        b.zg = z.grade || null;
      }
    }
  });
  R.todo = instructions(R);
  return R;
}
function perfOf(brand, d0, days, BD, SD, moved, overlap) {
  var yd = addD(today(), -1),
    aT = addD(d0, 14) < yd ? addD(d0, 14) : yd,
    Bd = days.filter((d) => d >= addD(d0, -14) && d <= addD(d0, -1)),
    Ad = days.filter((d) => d >= addD(d0, 1) && d <= aT),
    g = (L, i) => L.reduce((a, d) => a + ((BD[d][brand] || [0, 0])[i] || 0), 0),
    st = (L) => L.reduce((a, d) => a + SD[d].t, 0),
    /* 비교 기준: 그날 매장 매출 − 이 기간에 옮겨진 브랜드들 매출 (옮기지 않은 브랜드들의 흐름) */
    ctl = (L) =>
      L.reduce(function (a, d) {
        var v = SD[d].t;
        if (moved) Object.keys(moved).forEach((b) => (v -= (BD[d][b] || [0, 0])[0] || 0));
        return a + Math.max(0, v);
      }, 0),
    Pd = days.filter((d) => d >= addD(d0, -28) && d <= addD(d0, -15)),
    o = { nb: Bd.length, na: Ad.length, fin: addD(d0, 14) <= yd, overlap: !!overlap };
  o.bq = g(Bd, 1);
  o.aq = g(Ad, 1);
  o.ba = Bd.length ? g(Bd, 0) / Bd.length : 0;
  o.aa = Ad.length ? g(Ad, 0) / Ad.length : 0;
  if (!o.fin || Ad.length < 3) return ((o.st = 'wait'), o);
  if (Bd.length < 3) return ((o.st = 'nobase'), o);
  if (o.bq === 0) return ((o.st = 'new'), o);
  if (o.bq < 5 || o.bq + o.aq < 10) return ((o.st = 'few'), o);
  /* 매출 0원 판매(증정 등)뿐이면 비율을 낼 수 없어요 (NaN 막기) */
  if (!(o.ba > 0)) return ((o.st = 'few'), o);
  var cb = ctl(Bd),
    sr = cb > 0 ? ctl(Ad) / Ad.length / (cb / Bd.length) : st(Ad) / Ad.length / (st(Bd) / Bd.length);
  if (!(sr > 0) || !isFinite(sr)) return ((o.st = 'nobase'), o);
  o.rel = o.aa / o.ba / sr - 1;
  /* 이동 전부터 오르내리던 중: 이동 전 28일의 앞 14일 → 뒤 14일 변화가 ±50% 넘으면 구역 점수에서 빼요 */
  var pq = g(Pd, 1),
    cp = ctl(Pd);
  if (Pd.length >= 7 && pq >= 3 && cp > 0 && g(Pd, 0) > 0) {
    var pre = g(Bd, 0) / Bd.length / (g(Pd, 0) / Pd.length) / (cb / Bd.length / (cp / Pd.length)) - 1;
    o.pre = pre;
    o.trendy = Math.abs(pre) > 0.5;
  }
  o.st = o.rel >= 0.15 ? 'up' : o.rel <= -0.15 ? 'down' : 'flat';
  return o;
}
/* 오늘 할 일 */
function instructions(R) {
  var c = cfg(),
    r = c.rule,
    B = R.brands,
    Z = R.zones,
    out = [],
    ups = [],
    downs = [];
  var bestA = Object.keys(Z)
    .filter((k) => Z[k].grade === 'A')
    .sort((a, b) => Z[b].eff - Z[a].eff);
  var zl = (b) => (b.loc ? b.loc.fl + ' ' + b.loc.z : '자리 기록 없음');
  Object.keys(B).forEach(function (bn) {
    var b = B[bn];
    if (!b.r30 && !b.stock) return;
    /* 1) 재고 */
    if ((b.grade === 'A' || b.zg === 'A') && b.rate > 0 && b.sdays <= 3)
      out.push({
        p: 1,
        k: 'stock',
        b: bn,
        gain: b.rr || b.r30 / 30,
        t: b.stock <= 0 ? '품절 · 보충·발주 먼저' : '재고 ' + Math.floor(b.sdays) + '일분 · 보충·발주 먼저',
        why: '좋은 자리·잘 팔리는 브랜드가 비면 손실이 커요. 자리는 그대로 두세요.',
      });
    if (b.cool) return;
    /* 2) 신상 */
    if (b.isNew && (!b.loc || b.zg === 'C'))
      out.push({
        p: 2,
        k: 'new',
        b: bn,
        gain: b.rr * 0.5,
        to: bestA[0],
        rs: '신상 입고',
        t: '신상 · B 이상 구역에 노출',
        why: '처음 팔리기 시작했어요(최근 7일 ' + b.qr7 + '개). 14일 노출 뒤 등급을 매겨요. 지금: ' + zl(b),
      });
    /* 3) 자리 불일치 */
    if (b.grade === 'A' && b.zg === 'C') ups.push(b);
    if (b.grade === 'C' && b.zg === 'A') downs.push(b);
    /* 4) 급락 */
    if (b.rel != null && b.rel <= r.down && b.qb28 >= 10) {
      var L = b.last,
        refreshed = L && -ddiff(L.date) <= 28 && (L.rs || []).indexOf('진열 손봄') >= 0;
      out.push({
        p: 4,
        k: 'down',
        b: bn,
        gain: Math.max(0, b.exp - b.rr),
        rs: refreshed ? '판매 부진' : '진열 손봄',
        same: !refreshed,
        t: refreshed ? '판매 급락 · 자리 옮기기 (2차)' : '판매 급락 · 같은 자리에서 진열 손보기',
        why:
          '하루 ' +
          wonK(b.exp) +
          ' 기대 → ' +
          wonK(b.rr) +
          ' (' +
          pct(b.rel) +
          ', 매장 흐름 보정) · ' +
          zl(b) +
          (refreshed ? ' · 진열을 손봤는데도 그대로예요' : ' · 눈높이·정면·POP·3·5·7 묶음'),
      });
    }
    /* 5) 급증 */
    if (b.rel != null && b.rel >= r.up && b.qr7 >= 7)
      out.push({
        p: 5,
        k: 'up',
        b: bn,
        gain: Math.max(0, b.rr - b.exp),
        rs: '잘 팔려서 확대',
        to: b.zg === 'A' ? null : bestA[0],
        t: '판매 급증 · 진열 키우기' + (b.sdays < 14 ? ' + 발주' : ''),
        why:
          '하루 ' +
          wonK(b.exp) +
          ' 기대 → ' +
          wonK(b.rr) +
          ' (' +
          pct(b.rel) +
          ') · 재고 ' +
          (isFinite(b.sdays) ? Math.floor(b.sdays) + '일분' : '-') +
          ' · ' +
          zl(b),
      });
    /* 6) 재고 과다 */
    if (b.stock > 0 && b.sdays >= r.over && (b.rel == null || b.rel <= 0))
      out.push({
        p: 6,
        k: 'over',
        b: bn,
        gain: b.val / Math.max(r.over, isFinite(b.sdays) ? b.sdays : 365),
        rs: '재고 많음',
        t: '재고 과다 · 행사·묶음 존으로',
        why:
          '재고 ' +
          b.stock +
          '개 (' +
          (isFinite(b.sdays) ? Math.floor(b.sdays) + '일분' : '판매 없음') +
          ') · ' +
          zl(b),
      });
  });
  /* 3) 맞바꾸기: A등급인데 C구역 ↔ C등급인데 A구역 */
  ups.sort((a, b) => b.rr - a.rr);
  downs.sort((a, b) => a.rr - b.rr);
  var nPair = Math.min(ups.length, downs.length);
  for (var i = 0; i < Math.max(ups.length, downs.length); i++) {
    var u = ups[i],
      d = downs[i];
    if (i < nPair)
      out.push({
        p: 3,
        k: 'swap',
        b: u.name,
        b2: d.name,
        gain: Math.max(0, u.rr - d.rr) * 0.3,
        rs: '동선 개선',
        to: zoneKey(d.loc.fl, d.loc.z),
        t: '자리 맞바꾸기',
        why:
          u.name +
          '(매출 A) ' +
          u.loc.fl +
          ' ' +
          u.loc.z +
          '(C구역) ↔ ' +
          d.name +
          '(매출 C) ' +
          d.loc.fl +
          ' ' +
          d.loc.z +
          '(A구역)',
      });
    else if (u)
      out.push({
        p: 3,
        k: 'swap',
        b: u.name,
        gain: u.rr * 0.3,
        rs: '동선 개선',
        to: bestA[0],
        t: 'A·B 구역으로 올리기',
        why: '매출 A등급인데 C구역(' + u.loc.fl + ' ' + u.loc.z + ')에 있어요',
      });
    else if (d)
      out.push({
        p: 3,
        k: 'swap',
        b: d.name,
        gain: d.rr * 0.1,
        rs: '판매 부진',
        t: 'A구역에서 내리기',
        why: '매출 C등급인데 A구역(' + d.loc.fl + ' ' + d.loc.z + ')을 쓰고 있어요',
      });
  }
  out.sort((a, b) => a.p - b.p || b.gain - a.gain);
  /* 시험 진열: 측정이 모자란 구역 1곳 (날짜마다 바뀜) */
  var unk = Object.keys(Z)
    .filter((k) => !Z[k].extra && Z[k].n < ZMIN) /* 등급이 붙기 전(표가 모자란) 구역은 시험 진열 대상 */
    .sort();
  if (unk.length) {
    var zk = unk[pk(today()).getDate() % unk.length],
      cand = Object.keys(B)
        .map((bn) => B[bn])
        .filter((b) => b.grade === 'B' && !b.cool && b.sdays > 7)
        .sort((a, b) => b.r30 - a.r30)[0];
    if (cand)
      out.push({
        p: 9,
        k: 'test',
        b: cand.name,
        gain: 0,
        rs: '시험 진열',
        to: zk,
        t: '시험 진열',
        why: '이 구역은 아직 측정이 ' + Z[zk].n + '건뿐이에요. 매출 B등급 브랜드를 14일 놓아 구역 효과를 재요.',
      });
  }
  return out;
}
function dismissed() {
  try {
    var o = JSON.parse(localStorage.getItem('sodam_vmdskip') || '{}');
    return o.d === today() ? o.k || {} : {};
  } catch (e) {
    return {};
  }
}
function skip(key) {
  var k = dismissed();
  k[key] = 1;
  try {
    localStorage.setItem('sodam_vmdskip', JSON.stringify({ d: today(), k: k }));
  } catch (e) {}
}
function todoList(R) {
  var sk = dismissed(),
    L = R.todo.filter((x) => !sk[x.k + '|' + x.b]),
    main = L.filter((x) => x.k !== 'test').slice(0, cfg().rule.daily),
    t = L.filter((x) => x.k === 'test').slice(0, 1);
  return main.concat(t);
}
function vmdBadge() {
  if (!ON) return 0;
  var R = calc();
  return R.ok ? todoList(R).length : 0;
}

/* ── 그리기 ── */
var MENU = [
  ['todo', 'check', '오늘 할 일'],
  ['req', 'box', 'DP 요청'],
  ['log', 'image', 'DP 기록'],
  ['perf', 'chart', '성과'],
  ['zone', 'layout', '구역'],
];
function vmdSide() {
  startVmd();
  var on = S.tpane !== 'list' || !narrow(),
    openReq = (V.req || []).filter((r) => r.st !== 'done').length,
    L = MENU.concat(isAdmin() ? [['set', 'edit', '설정']] : []);
  return L.map(function (m) {
    var n = m[0] === 'todo' ? vmdBadge() : m[0] === 'req' ? openReq : 0;
    return (
      '<button class="si' +
      (on && V.v === m[0] ? ' on' : '') +
      '" data-act="vsub" data-v="' +
      m[0] +
      '"><span class="hash">' +
      ic(m[1]) +
      '</span><span class="nm">' +
      m[2] +
      '</span>' +
      (n ? '<span class="cnt">' + n + '</span>' : '') +
      '</button>'
    );
  }).join('');
}
function top(title, extra) {
  return (
    '<div class="top">' +
    (narrow() ? '<button class="back" data-act="tback" aria-label="VMD 메뉴">' + ic('back') + '</button>' : '') +
    '<h2>' +
    title +
    '</h2><span class="sp"></span>' +
    (extra || '') +
    '</div>'
  );
}
function vmdHTML() {
  startVmd();
  /* 날짜가 바뀌었으면 매출을 다시 (앱을 켜 둔 채 다음 날 열었을 때) */
  if (V.logs && V.salesDay && V.salesDay !== today()) loadSales();
  var body;
  if (V.f)
    return (
      top(V.f.id ? 'DP 기록' : 'DP 기록 남기기') +
      '<div class="stwrap"><div class="stmain ord">' +
      formHTML() +
      '</div></div>'
    );
  var R = calc(),
    title = (MENU.concat([['set', '', '설정']]).filter((m) => m[0] === V.v)[0] || MENU[0])[2],
    newBtn = '<button class="btn sm" data-act="vnew">' + ic('plus') + ' DP 기록</button>';
  if (V.v === 'req') body = reqHTML();
  else if (V.v === 'log') body = logHTML(R);
  else if (V.v === 'set') body = setHTML();
  else if (!R.ok) body = '<p class="muted stempty">매출·재고·DP 기록을 불러오는 중…</p>';
  else if (V.v === 'perf') body = perfHTML(R);
  else if (V.v === 'zone') body = zoneHTML(R);
  else body = todoHTML(R);
  return (
    top(title, V.v === 'log' || V.v === 'todo' ? newBtn : '') +
    '<div class="stwrap"><div class="stmain ord">' +
    body +
    '</div></div>'
  );
}
var KIND = {
  stock: ['재고', 'bad'],
  new: ['신상', 'info'],
  swap: ['자리', 'warn'],
  down: ['급락', 'bad'],
  up: ['급증', 'ok'],
  over: ['재고 과다', 'warn'],
  test: ['시험', 'info'],
};
function todoHTML(R) {
  var L = todoList(R),
    h =
      '<p class="small muted rhelp">브랜드 매출(최근 30일)·추세(최근 7일 vs 이전 4주, 매장 흐름 ' +
      pct(R.sr - 1) +
      ' 보정)·재고·구역 효과로 매일 다시 계산해요. DP를 바꾼 브랜드는 ' +
      cfg().rule.cool +
      '일 동안 판정만 해요.</p>';
  if (!L.length) return h + '<p class="muted stempty">오늘 손볼 곳이 없어요. 👍</p>';
  return (
    h +
    L.map(function (x, i) {
      var kd = KIND[x.k],
        b = R.brands[x.b] || {};
      return (
        '<div class="ocard vtodo"><div class="ohd"><b class="vrk">' +
        (x.k === 'test' ? '?' : i + 1) +
        '</b><b class="pill ' +
        kd[1] +
        '">' +
        kd[0] +
        '</b><span class="otl">' +
        esc(x.b) +
        (x.b2 ? ' ↔ ' + esc(x.b2) : '') +
        '</span>' +
        (b.grade ? '<b class="pill">매출 ' + b.grade + '</b>' : '') +
        '</div><div class="vact"><span>' +
        esc(x.t) +
        (x.to ? ' → <b>' + esc(x.to) + '</b>' : '') +
        '</span>' +
        (x.k === 'stock' ? '' : '<button class="btn sm" data-act="vdo" data-v="' + i + '">실행</button>') +
        '<button class="btn sm ghost" data-act="vskip" data-v="' +
        esc(x.k + '|' + x.b) +
        '">넘기기</button></div><p class="small muted" style="margin:0">' +
        esc(x.why) +
        (x.gain ? ' · 하루 약 ' + wonK(x.gain) + ' 영향' : '') +
        '</p></div>'
      );
    }).join('')
  );
}
var PST = {
  up: ['ok', '효과 있음'],
  flat: ['', '비슷'],
  down: ['bad', '떨어짐'],
  wait: ['info', '측정 중'],
  nobase: ['', '비교 불가'],
  new: ['info', '새 진열'],
  few: ['', '판매 적음'],
};
function moveTxt(l) {
  var f = l.fromNew
      ? '신규 진열'
      : l.from && l.from.z
        ? l.from.fl + ' ' + l.from.z + (l.from.s ? ' · ' + l.from.s : '')
        : '',
    t = l.out
      ? '매장에서 뺌'
      : l.to && (l.to.z || l.to.s)
        ? l.to.fl + ' ' + (l.to.z || '') + (l.to.s ? ' · ' + l.to.s : '')
        : l.spot
          ? (l.zone || '') + ' ' + l.spot
          : '';
  return (f ? f + ' → ' : '') + t;
}
function perfHTML(R) {
  var since = addD(today(), -30),
    L = (V.logs || []).filter((l) => l.date && l.date >= since && l.brand && R.brands[l.brand]),
    cnt = { all: L.length, up: 0, flat: 0, down: 0, wait: 0, etc: 0 };
  L.forEach(function (l) {
    var s = (R.perf[l.id] || {}).st;
    if (cnt[s] != null) cnt[s]++;
    else cnt.etc++;
  });
  var F = L.filter(function (l) {
    var s = (R.perf[l.id] || {}).st;
    return V.pf === 'all' || s === V.pf || (V.pf === 'etc' && !(s in { up: 1, flat: 1, down: 1, wait: 1 }));
  }).sort((a, b) => b.date.localeCompare(a.date));
  var h =
    '<p class="small muted rhelp">그 브랜드 모든 상품의 하루 매출을 DP 전 14일과 후 14일로 비교해요. 매장 전체 흐름만큼은 빼고, ±15%를 넘으면 효과 있음·떨어짐이에요. 14일이 지나야 판정하고, 판매가 너무 적거나(전 14일 5개 미만) 새로 진열한 브랜드는 판단 보류예요.</p><div class="stf">' +
    [
      ['all', '전체'],
      ['up', '효과 있음'],
      ['flat', '비슷'],
      ['down', '떨어짐'],
      ['wait', '측정 중'],
      ['etc', '판단 보류'],
    ]
      .map(
        (x) =>
          '<button class="chip" data-act="vpf" data-v="' +
          x[0] +
          '" aria-pressed="' +
          (V.pf === x[0]) +
          '">' +
          x[1] +
          ' <b>' +
          cnt[x[0]] +
          '</b></button>',
      )
      .join('') +
    '</div>';
  if (!F.length) return h + '<p class="muted stempty">해당하는 DP가 없어요.</p>';
  return (
    h +
    F.map(function (l) {
      var o = R.perf[l.id] || {},
        c = PST[o.st] || ['', ''];
      return (
        '<button class="ocard vperf" data-act="vopen" data-v="' +
        l.id +
        '"><span class="vbig ' +
        (o.st || '') +
        '"><b>' +
        (o.rel != null ? pct(o.rel) : o.st === 'wait' ? 'D+' + -ddiff(l.date) : '—') +
        '</b><small>' +
        c[1] +
        '</small></span><span class="vpb"><b>' +
        esc(l.brand) +
        '</b><small class="muted">' +
        md(l.date) +
        ' · ' +
        esc(moveTxt(l)) +
        '</small><small>하루 ' +
        (o.nb ? wonK(o.ba) + ' → ' : '') +
        (o.na ? wonK(o.aa) : '—') +
        '</small></span></button>'
      );
    }).join('')
  );
}
function zoneHTML(R) {
  var Z = R.zones,
    ks = Object.keys(Z).sort((a, b) => (Z[b].n >= ZMIN) - (Z[a].n >= ZMIN) || Z[b].eff - Z[a].eff),
    sk = R.skip || {};
  var h =
    '<p class="small muted rhelp">구역 효과 = 그 구역으로 옮긴 DP들의 전후 14일 매출 변화예요. 같은 기간 옮기지 않은 브랜드들의 흐름만큼 빼고, 한 브랜드는 구역마다 한 표예요. 표가 적으면 평균(' +
    pct(R.zmean) +
    ') 쪽으로 당기고, <b>' +
    ZMIN +
    '표 이상</b>인 구역만 A·B·C를 매겨요(5~7표 참고 · 8표 이상 확실). 사람이 정하지 않아요.</p>' +
    '<p class="small muted rhelp">구역 점수에서 뺀 이동: 이유가 판매 부진·신상 입고·시즌·행사·진열 손봄 ' +
    (sk.why || 0) +
    '건 · 같은 구역 안 ' +
    (sk.same || 0) +
    '건 · 같은 브랜드 이동이 겹침 ' +
    (sk.overlap || 0) +
    '건 · 옮기기 전부터 크게 오르내리던 중 ' +
    (sk.trend || 0) +
    '건</p>';
  return (
    h +
    ks
      .map(function (k) {
        var z = Z[k];
        return (
          '<div class="ocard vzone"><div class="ohd"><b class="vzg ' +
          (z.grade || 'n') +
          '">' +
          (z.grade || '–') +
          '</b><span class="otl">' +
          esc(k) +
          '</span><span class="small muted">' +
          (z.n >= ZMIN
            ? '구역 효과 ' + pct(z.eff) + ' · ' + z.n + '표 · ' + z.conf
            : '측정 중 · ' + z.n + '/' + ZMIN + '표') +
          '</span></div>' +
          (z.brands.length
            ? '<p class="small muted" style="margin:0">지금 ' +
              z.brands.length +
              '개 브랜드: ' +
              z.brands
                .slice(0, 8)
                .map((b) => esc(b) + (R.brands[b].grade ? '(' + R.brands[b].grade + ')' : ''))
                .join(', ') +
              (z.brands.length > 8 ? ' 외' : '') +
              '</p>'
            : '') +
          '</div>'
        );
      })
      .join('')
  );
}
function thumbs(l) {
  var b = (l.bf || [])[0],
    a = (l.af || [])[0];
  if (!a && !b) return '';
  return (
    '<span class="vths">' +
    (b ? '<img src="' + safeUrl(b.u) + '" alt="전" loading="lazy">' : '') +
    (b && a ? '<i>→</i>' : '') +
    (a ? '<img src="' + safeUrl(a.u) + '" alt="후" loading="lazy">' : '') +
    '</span>'
  );
}
function logHTML(R) {
  var q = String(V.q || '')
      .trim()
      .toLowerCase(),
    L = (V.logs || [])
      .filter(function (l) {
        if (!q) return true;
        return (
          [l.brand, moveTxt(l), (l.rs || []).join(' '), l.why, l.result, (l.items || []).map((x) => x.n).join(' ')]
            .join(' ')
            .toLowerCase()
            .indexOf(q) >= 0
        );
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0));
  var h =
    '<input class="inp stq" id="v-q" type="search" placeholder="브랜드·상품·위치·메모 검색" autocomplete="off" value="' +
    esc(V.q || '') +
    '"><p class="small muted stcnt">' +
    L.length +
    '건</p>';
  return (
    h +
    L.slice(0, V.more || 40)
      .map(function (l) {
        var o = R.ok ? R.perf[l.id] : null,
          c = o ? PST[o.st] : null;
        return (
          '<button class="ocard vlog" data-act="vopen" data-v="' +
          l.id +
          '"><span class="ohd"><b class="small">' +
          md(l.date) +
          '</b>' +
          (c && c[1] ? '<b class="pill ' + c[0] + '">' + c[1] + (o.rel != null ? ' ' + pct(o.rel) : '') + '</b>' : '') +
          (l.rs || []).map((r) => '<b class="pill">' + esc(r) + '</b>').join('') +
          '<span class="otl">' +
          esc(l.brand || '(브랜드 없음)') +
          '</span><span class="small muted">' +
          esc(moveTxt(l)) +
          ' · ' +
          esc(who(l.by, l.byN)) +
          '</span></span>' +
          thumbs(l) +
          (l.why ? '<span class="onote">' + esc(l.why) + '</span>' : '') +
          '</button>'
        );
      })
      .join('') +
    (L.length > (V.more || 40) ? '<button class="btn ghost stmore" data-act="vmore">더 보기</button>' : '')
  );
}
function reqHTML() {
  var L = (V.req || []).filter((r) => (V.rqDone ? r.st === 'done' : r.st !== 'done'));
  var h =
    '<p class="small muted rhelp">입고·검수에서 DP 요청한 발주가 모여요. 진열을 마치면 <b>진열 완료 · 기록하기</b>로 DP 기록을 남겨요.</p><div class="stf"><button class="chip" data-act="vrq" data-v="0" aria-pressed="' +
    !V.rqDone +
    '">진열 대기 <b>' +
    (V.req || []).filter((r) => r.st !== 'done').length +
    '</b></button><button class="chip" data-act="vrq" data-v="1" aria-pressed="' +
    !!V.rqDone +
    '">완료</button></div>';
  if (!L.length)
    return h + '<p class="muted stempty">' + (V.rqDone ? '없어요.' : '진열을 기다리는 요청이 없어요.') + '</p>';
  return (
    h +
    L.slice(0, 60)
      .map(function (r) {
        var ls = r.lines || [];
        return (
          '<div class="ocard"><div class="ohd"><b class="pill ' +
          (r.st === 'done' ? 'ok">DP 완료' : 'warn">진열 대기') +
          '</b><span class="otl">' +
          esc(r.title || '') +
          '</span><span class="small muted">' +
          ls.length +
          '품목 · ' +
          ls.reduce((a, l) => a + (+l.q || 0), 0) +
          '개 · 입고 ' +
          md(r.rcvAt ? dk(new Date(r.rcvAt)) : '') +
          ' · ' +
          esc(who(r.by, r.byN)) +
          '</span></div><p class="small muted onames">' +
          ls
            .slice(0, 5)
            .map((l) => esc(l.n) + ' ' + l.q)
            .join(' · ') +
          '</p>' +
          (r.st === 'done'
            ? ''
            : '<div class="oact"><button class="btn sm" data-act="vreqdo" data-v="' +
              r.id +
              '">진열 완료 · 기록하기</button></div>') +
          '</div>'
        );
      })
      .join('')
  );
}
function setHTML() {
  if (!isAdmin()) return '<p class="muted">관리자만 볼 수 있어요.</p>';
  var c = cfg(),
    h =
      '<div class="ocard"><h3>구역 목록</h3><p class="small muted" style="margin:0">DP 기록에서 고르는 구역이에요. 등급은 데이터로 매겨요.</p>';
  ['1F', '2F'].forEach(function (fl) {
    h +=
      '<p class="lbl">' +
      fl +
      '</p><div class="ochs">' +
      c.zones[fl]
        .map(
          (z) =>
            '<span class="chip vzc">' +
            esc(z) +
            '<button class="ib" data-act="vzrm" data-v="' +
            esc(fl + '|' + z) +
            '" aria-label="' +
            esc(z) +
            ' 빼기">' +
            ic('x') +
            '</button></span>',
        )
        .join('') +
      '</div><div class="row"><input class="inp" id="vz-' +
      fl +
      '" maxlength="30" placeholder="' +
      fl +
      ' 구역 더하기"><button class="btn sm" data-act="vzadd" data-v="' +
      fl +
      '">더하기</button></div>';
  });
  h +=
    '</div><div class="ocard"><h3>VMD 제외</h3><p class="small muted" style="margin:0">지시·성과 계산에서 빼요 (행사·팝업·VMD 담당이 아닌 브랜드).</p>';
  [
    ['c', '카테고리'],
    ['m', '브랜드'],
  ].forEach(function (x) {
    h +=
      '<p class="lbl">' +
      x[1] +
      '</p><div class="ochs">' +
      (c.ex[x[0]].length
        ? c.ex[x[0]]
            .map(
              (v) =>
                '<span class="chip vzc">' +
                esc(v) +
                '<button class="ib" data-act="vxrm" data-v="' +
                esc(x[0] + '|' + v) +
                '" aria-label="빼기">' +
                ic('x') +
                '</button></span>',
            )
            .join('')
        : '<span class="small muted">없음</span>') +
      '</div><div class="row"><input class="inp" id="vx-' +
      x[0] +
      '" maxlength="60" list="vx-' +
      x[0] +
      '-l" placeholder="' +
      x[1] +
      ' 이름"><datalist id="vx-' +
      x[0] +
      '-l">' +
      exOpts(x[0]) +
      '</datalist><button class="btn sm" data-act="vxadd" data-v="' +
      x[0] +
      '">더하기</button></div>';
  });
  var r = c.rule;
  h +=
    '</div><div class="ocard"><h3>규칙 숫자</h3><div class="ogrid">' +
    [
      ['cool', 'DP 후 판정 기간(일)', r.cool],
      ['newd', '신상 기간(일)', r.newd],
      ['down', '급락 기준(%)', Math.round(r.down * 100)],
      ['up', '급증 기준(%)', Math.round(r.up * 100)],
      ['over', '재고 과다(일분)', r.over],
      ['daily', '하루 지시 수', r.daily],
    ]
      .map(
        (x) =>
          '<label class="fld">' +
          x[1] +
          '<input class="inp" type="number" data-vrule="' +
          x[0] +
          '" value="' +
          x[2] +
          '"></label>',
      )
      .join('') +
    '</div></div>';
  return h;
}
function exOpts(k) {
  var o = {};
  (invItems() || []).forEach(function (it) {
    var v = k === 'c' ? it.c : it.br;
    if (v) o[v] = 1;
  });
  return Object.keys(o)
    .sort((a, b) => a.localeCompare(b, 'ko'))
    .map((v) => '<option value="' + esc(v) + '">')
    .join('');
}

/* ── DP 기록 양식 ── */
function brandsAll() {
  var o = {};
  (invItems() || []).forEach((it) => it.br && (o[it.br] = (o[it.br] || 0) + 1));
  return o;
}
function locPick(k, o) {
  var c = cfg(),
    fl = o.fl || '1F';
  return (
    '<div class="ochs"><button class="chip" data-act="vfl" data-v="' +
    k +
    '|1F" aria-pressed="' +
    (fl === '1F') +
    '">1F</button><button class="chip" data-act="vfl" data-v="' +
    k +
    '|2F" aria-pressed="' +
    (fl === '2F') +
    '">2F</button></div><div class="ochs vzs">' +
    (c.zones[fl] || [])
      .map(
        (z) =>
          '<button class="chip" data-act="vz" data-v="' +
          esc(k + '|' + z) +
          '" aria-pressed="' +
          (o.z === z) +
          '">' +
          esc(z) +
          '</button>',
      )
      .join('') +
    '</div><input class="inp" id="vf-' +
    k +
    's" maxlength="60" value="' +
    esc(o.s || '') +
    '" placeholder="자세한 위치 (선택) · 예: 입구 원형 테이블 윗단">'
  );
}
function phSlots(g, label) {
  var f = V.f,
    a = f[g] || [];
  return (
    '<div class="fld">' +
    label +
    ' · ' +
    a.length +
    '/' +
    MAXPH +
    '<div class="rph">' +
    a
      .map(
        (x, i) =>
          '<span class="rphi"><a href="' +
          safeUrl(x.u) +
          '" target="_blank" rel="noopener"><img src="' +
          safeUrl(x.u) +
          '" alt=""></a><button class="ib" data-act="vphrm" data-v="' +
          g +
          '|' +
          i +
          '" aria-label="사진 빼기">' +
          ic('x') +
          '</button></span>',
      )
      .join('') +
    (f.up === g ? '<span class="rphi up">올리는 중…</span>' : '') +
    (a.length < MAXPH
      ? '<button class="rphi add" data-act="vphadd" data-v="' + g + '">' + ic('image') + '<small>사진</small></button>'
      : '') +
    '</div></div>'
  );
}
function formHTML() {
  var f = V.f,
    h =
      '<div class="row"><button class="btn sm ghost" data-act="vfclose">' +
      ic('back') +
      ' 돌아가기</button></div><div class="ocard rform">';
  h +=
    '<label class="fld">변경 날짜<input class="inp" type="date" id="vf-date" value="' +
    esc(f.date || today()) +
    '"></label>';
  /* 1 브랜드 */
  h += '<div class="vstep"><b>1</b><div><p class="lbl">브랜드</p>';
  if (!f.brand)
    h +=
      '<input class="inp" id="vf-bq" type="search" autocomplete="off" placeholder="브랜드 검색" value="' +
      esc(f.bq || '') +
      '"><div id="vf-bres">' +
      brandRes(f.bq) +
      '</div>';
  else {
    var its = (invItems() || []).filter((x) => x.br === f.brand),
      sel = {};
    (f.items || []).forEach((x) => (sel[x.n] = 1));
    h +=
      '<div class="row"><b>' +
      esc(f.brand) +
      '</b><span class="sp"></span><button class="btn sm ghost" data-act="vbx">바꾸기</button></div><p class="small muted" style="margin:0">옮긴 상품 ' +
      (f.items || []).length +
      ' / ' +
      its.length +
      ' <button class="btn sm ghost" data-act="vitall">' +
      ((f.items || []).length === its.length ? '모두 해제' : '모두 선택') +
      '</button></p><div class="vits">' +
      its
        .map(
          (x) =>
            '<button class="chip" data-act="vit" data-v="' +
            esc(x.n) +
            '" aria-pressed="' +
            !!sel[x.n] +
            '">' +
            esc(x.n) +
            '</button>',
        )
        .join('') +
      '</div>';
  }
  h += '</div></div>';
  /* 2 원래 자리 */
  h +=
    '<div class="vstep"><b>2</b><div><div class="row"><p class="lbl" style="margin:0">원래 자리</p><span class="sp"></span><label class="rchk small"><input type="checkbox" id="vf-new"' +
    (f.fromNew ? ' checked' : '') +
    '> 신규 진열</label></div>' +
    (f.fromNew ? '<p class="small muted" style="margin:0">처음 진열해요.</p>' : locPick('from', f.from || {})) +
    '</div></div>';
  /* 3 옮긴 자리 */
  h +=
    '<div class="vstep"><b>3</b><div><div class="row"><p class="lbl" style="margin:0">옮긴 자리</p><span class="sp"></span><label class="rchk small"><input type="checkbox" id="vf-out"' +
    (f.out ? ' checked' : '') +
    '> 매장에서 뺌</label></div>' +
    (f.out ? '<p class="small muted" style="margin:0">창고로 빼거나 진열을 내렸어요.</p>' : locPick('to', f.to || {})) +
    '</div></div>';
  /* 4 이유 */
  h +=
    '<div class="vstep"><b>4</b><div><p class="lbl">변경 이유</p><div class="ochs">' +
    DPRS.map(
      (r) =>
        '<button class="chip" data-act="vrs" data-v="' +
        esc(r) +
        '" aria-pressed="' +
        ((f.rs || []).indexOf(r) >= 0) +
        '">' +
        esc(r) +
        '</button>',
    ).join('') +
    '</div><textarea class="inp" id="vf-why" rows="2" maxlength="500" placeholder="메모 (선택) · 예: 눈높이 단으로 올리고 컬러 순서로">' +
    esc(f.why || '') +
    '</textarea></div></div>';
  /* 5 사진 */
  h +=
    '<div class="vstep"><b>5</b><div>' +
    phSlots('bf', '원래 진열 모습') +
    phSlots('af', '변경 후 진열 모습') +
    (f.bfAuto
      ? '<p class="small muted" style="margin:0">' +
        md(f.bfAuto) +
        ' 기록의 변경 후 사진을 가져왔어요. 지금 모습과 다르면 빼고 새로 찍어요.</p>'
      : '') +
    '</div></div>';
  if (f.id)
    h +=
      '<label class="fld">결과 메모 (선택)<textarea class="inp" id="vf-result" rows="2" maxlength="600">' +
      esc(f.result || '') +
      '</textarea></label>';
  h +=
    '<div class="row">' +
    (f.id ? '<button class="btn ghost" data-act="vfdel">' + (f.del ? '정말 지우기' : '지우기') + '</button>' : '') +
    '<span class="sp"></span><button class="btn" data-act="vfsave"' +
    (f.up ? ' disabled' : '') +
    '>저장</button></div>';
  return h + '</div>';
}
function brandRes(q) {
  q = String(q || '')
    .trim()
    .toLowerCase();
  if (!q) return '<p class="small muted">브랜드명 일부를 적어 주세요.</p>';
  var o = brandsAll(),
    L = Object.keys(o)
      .filter((b) => b.toLowerCase().indexOf(q) >= 0)
      .sort((a, b) => a.localeCompare(b, 'ko'))
      .slice(0, 20);
  return L.length
    ? '<div class="opres">' +
        L.map(
          (b) =>
            '<button class="str" data-act="vbpick" data-v="' +
            esc(b) +
            '"><span class="stn"><b>' +
            esc(b) +
            '</b></span><span class="sts">' +
            o[b] +
            '</span><span></span></button>',
        ).join('') +
        '</div>'
    : '<p class="small muted">맞는 브랜드가 없어요.</p>';
}
function setBrand(f, b) {
  f.brand = b;
  f.items = (invItems() || [])
    .filter((x) => x.br === b)
    .map((x) => ({ n: x.n, b: String(x.b || '').split(/[,\s]+/)[0] || '', id: x.id || '' }));
  /* 원래 자리·사진: 그 브랜드 마지막 기록에서 */
  var last = (V.logs || [])
    .filter((l) => l.brand === b && l.id !== f.id)
    .sort((a, c) => (c.date || '').localeCompare(a.date || '') || (c.at || 0) - (a.at || 0))[0];
  if (last && !last.out) {
    var loc = locOf(last);
    if (loc && !(f.from && f.from.z)) f.from = { fl: loc.fl, z: loc.z, s: (last.to && last.to.s) || '' };
    if (!(f.bf || []).length && (last.af || []).length) {
      f.bf = last.af.slice(0, MAXPH);
      f.bfAuto = last.date;
    }
  }
}
function keepF() {
  var f = V.f;
  if (!f) return;
  var g = (id) => document.getElementById(id);
  if (g('vf-date')) f.date = g('vf-date').value;
  if (g('vf-why')) f.why = g('vf-why').value;
  if (g('vf-result')) f.result = g('vf-result').value;
  if (g('vf-bq')) f.bq = g('vf-bq').value;
  if (g('vf-froms')) (f.from = f.from || {}).s = g('vf-froms').value;
  if (g('vf-tos')) (f.to = f.to || {}).s = g('vf-tos').value;
  if (g('vf-new')) f.fromNew = g('vf-new').checked;
  if (g('vf-out')) f.out = g('vf-out').checked;
}
function pickPh(gk) {
  var inp = document.getElementById('v-ph');
  if (!inp) {
    inp = document.createElement('input');
    inp.type = 'file';
    inp.id = 'v-ph';
    inp.accept = 'image/*';
    inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var fs = [].slice.call(inp.files || []);
      inp.value = '';
      if (fs.length) upPh(inp.dataset.g, fs);
    });
  }
  inp.dataset.g = gk;
  inp.click();
}
function upPh(g, files) {
  var f = V.f;
  if (!f) return;
  keepF();
  files = files.slice(0, MAXPH - (f[g] || []).length);
  if (!files.length) return;
  f.up = g;
  render();
  Promise.all(
    files.map(function (file) {
      return shrink(file).then(function (r) {
        var p = 'stock/dp/' + S.u.uid + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.jpg',
          ref = stor.ref(p);
        return ref
          .put(r ? r.blob : file, { contentType: 'image/jpeg' })
          .then(() => ref.getDownloadURL().then((u) => ({ u: u, p: p })));
      });
    }),
  ).then(
    function (L) {
      if (V.f !== f) return;
      f[g] = (f[g] || []).concat(L);
      if (g === 'bf') f.bfAuto = '';
      f.up = '';
      render();
    },
    function (e) {
      f.up = '';
      toast('사진을 올리지 못했어요 · ' + errMsg(e));
      render();
    },
  );
}
function saveF(btn) {
  keepF();
  var f = V.f,
    t = Date.now();
  if (!f.brand) return toast('브랜드를 골라 주세요');
  if (!f.out && !(f.to && f.to.z)) return toast('옮긴 자리의 구역을 골라 주세요 (매장에서 뺐으면 체크)');
  var o = {
    v: 2,
    date: f.date || today(),
    brand: f.brand,
    items: f.items || [],
    from: f.fromNew ? null : f.from || null,
    fromNew: !!f.fromNew,
    to: f.out ? null : f.to,
    out: !!f.out,
    rs: f.rs || [],
    why: String(f.why || '').slice(0, 500),
    result: String(f.result || '').slice(0, 600),
    bf: f.bf || [],
    af: f.af || [],
    reqId: f.reqId || '',
    updatedAt: t,
  };
  var ref = f.id ? dcol('dplog').doc(f.id) : dcol('dplog').doc();
  if (!f.id) {
    o.by = S.u.uid;
    o.at = t;
  }
  btn.disabled = true;
  var b = db.batch();
  if (f.id) b.update(ref, o);
  else b.set(ref, o);
  if (f.reqId && !f.id) b.update(dcol('dpreq').doc(f.reqId), { st: 'done', doneBy: S.u.uid, doneAt: t, dpId: ref.id });
  b.commit().then(
    function () {
      V.f = null;
      V.v = f.reqId ? 'req' : 'log';
      toast('DP 기록을 저장했어요 · 14일 뒤 성과가 나와요');
      render();
    },
    function (e) {
      btn.disabled = false;
      fail(e);
    },
  );
}

/* ── 클릭 ── */
function saveCfg(patch) {
  return dref('vmd/cfg')
    .set(Object.assign({}, V.cfg || {}, patch, { at: Date.now() }))
    .catch(fail);
}
function vmdActs(a, b, id, v) {
  if (a === 'vsub') {
    V.v = v;
    V.f = null;
    V.more = 0;
    S.tpane = 'conv';
    render();
    return true;
  }
  if (a === 'vskip') {
    skip(v);
    render();
    return true;
  }
  if (a === 'vpf') {
    V.pf = v;
    render();
    return true;
  }
  if (a === 'vrq') {
    V.rqDone = v === '1';
    render();
    return true;
  }
  if (a === 'vmore') {
    V.more = (V.more || 40) + 40;
    render();
    return true;
  }
  if (a === 'vnew') {
    V.f = { date: today(), rs: [], bf: [], af: [], from: { fl: '1F' }, to: { fl: '1F' } };
    render();
    return true;
  }
  if (a === 'vdo') {
    var x = todoList(calc())[+v];
    if (!x) return true;
    var f = { date: today(), rs: x.rs ? [x.rs] : [], bf: [], af: [], from: { fl: '1F' }, to: { fl: '1F' } };
    setBrand(f, x.b);
    if (x.same && f.from && f.from.z) f.to = Object.assign({}, f.from);
    else if (x.to) {
      var sp = x.to.split(' ');
      f.to = { fl: sp[0], z: sp.slice(1).join(' ') };
    }
    V.f = f;
    render();
    return true;
  }
  if (a === 'vreqdo') {
    var r = (V.req || []).filter((q) => q.id === v)[0];
    if (!r) return true;
    var f2 = {
        date: today(),
        rs: ['신상 입고'],
        bf: [],
        af: [],
        from: { fl: '1F' },
        to: { fl: '1F' },
        fromNew: true,
        reqId: r.id,
      },
      it = null,
      inv = invItems() || [];
    (r.lines || []).some(function (l) {
      it = inv.filter(
        (x) =>
          (l.b &&
            String(x.b || '')
              .split(/[,\s]+/)
              .indexOf(l.b) >= 0) ||
          nn(x.n) === nn(l.n),
      )[0];
      return !!it;
    });
    if (it && it.br) setBrand(f2, it.br);
    f2.fromNew = true;
    V.f = f2;
    render();
    return true;
  }
  if (a === 'vopen') {
    var l = (V.logs || []).filter((q) => q.id === v)[0];
    if (!l) return true;
    V.f = JSON.parse(JSON.stringify(l));
    V.f.from = V.f.from || { fl: '1F' };
    V.f.to = V.f.to || (l.v !== 2 ? guessZone(l.zone, l.spot) || { fl: '1F' } : { fl: '1F' });
    render();
    return true;
  }
  if (a === 'vfclose') {
    V.f = null;
    render();
    return true;
  }
  if (a === 'vbpick') {
    keepF();
    setBrand(V.f, v);
    render();
    return true;
  }
  if (a === 'vbx') {
    keepF();
    V.f.brand = '';
    V.f.items = [];
    render();
    return true;
  }
  if (a === 'vit' || a === 'vitall') {
    keepF();
    var its = (invItems() || []).filter((q) => q.br === V.f.brand),
      cur = V.f.items || [];
    if (a === 'vitall')
      V.f.items =
        cur.length === its.length
          ? []
          : its.map((q) => ({ n: q.n, b: String(q.b || '').split(/[,\s]+/)[0] || '', id: q.id || '' }));
    else {
      var k = cur.findIndex((q) => q.n === v);
      if (k >= 0) cur.splice(k, 1);
      else {
        var q2 = its.filter((q) => q.n === v)[0];
        if (q2) cur.push({ n: q2.n, b: String(q2.b || '').split(/[,\s]+/)[0] || '', id: q2.id || '' });
      }
      V.f.items = cur;
    }
    render();
    return true;
  }
  if (a === 'vfl' || a === 'vz') {
    keepF();
    var p = v.split('|'),
      o = (V.f[p[0]] = V.f[p[0]] || {});
    if (a === 'vfl') {
      if (o.fl !== p[1]) o.z = '';
      o.fl = p[1];
    } else o.z = o.z === p[1] ? '' : p[1];
    render();
    return true;
  }
  if (a === 'vrs') {
    keepF();
    var R = (V.f.rs = V.f.rs || []),
      i = R.indexOf(v);
    if (i >= 0) R.splice(i, 1);
    else R.push(v);
    render();
    return true;
  }
  if (a === 'vphadd') return (pickPh(v), true);
  if (a === 'vphrm') {
    keepF();
    var pp = v.split('|');
    V.f[pp[0]].splice(+pp[1], 1);
    if (pp[0] === 'bf') V.f.bfAuto = '';
    render();
    return true;
  }
  if (a === 'vfsave') return (saveF(b), true);
  if (a === 'vfdel') {
    if (!V.f.del) {
      V.f.del = true;
      render();
      return true;
    }
    dcol('dplog')
      .doc(V.f.id)
      .delete()
      .then(function () {
        V.f = null;
        toast('지웠어요');
        render();
      }, fail);
    return true;
  }
  if (a === 'vzadd' || a === 'vzrm') {
    var c = cfg(),
      Zs = JSON.parse(JSON.stringify(c.zones));
    if (a === 'vzadd') {
      var e = document.getElementById('vz-' + v),
        nm = e ? e.value.trim().slice(0, 30) : '';
      if (!nm || Zs[v].indexOf(nm) >= 0) return true;
      Zs[v].push(nm);
    } else {
      var zp = v.split('|');
      Zs[zp[0]] = Zs[zp[0]].filter((z) => z !== zp[1]);
    }
    saveCfg({ zones: Zs });
    return true;
  }
  if (a === 'vxadd' || a === 'vxrm') {
    var X = JSON.parse(JSON.stringify(cfg().ex));
    if (a === 'vxadd') {
      var e2 = document.getElementById('vx-' + v),
        nm2 = e2 ? e2.value.trim() : '';
      if (!nm2 || X[v].indexOf(nm2) >= 0) return true;
      X[v].push(nm2);
    } else {
      var xp = v.split('|');
      X[xp[0]] = X[xp[0]].filter((z) => z !== xp.slice(1).join('|'));
    }
    saveCfg({ ex: X });
    return true;
  }
  return false;
}
document.addEventListener('input', function (ev) {
  var t = ev.target;
  if (!t) return;
  if (t.id === 'vf-bq' && V.f) {
    V.f.bq = t.value;
    var r = document.getElementById('vf-bres');
    if (r) r.innerHTML = brandRes(t.value);
  }
  if (t.id === 'v-q') {
    V.q = t.value;
    var k = t.selectionStart;
    render();
    var e = document.getElementById('v-q');
    if (e) {
      e.focus();
      try {
        e.setSelectionRange(k, k);
      } catch (x) {}
    }
  }
});
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t) return;
  if ((t.id === 'vf-new' || t.id === 'vf-out') && V.f) {
    keepF();
    render();
  }
  if (t.hasAttribute && t.hasAttribute('data-vrule') && isAdmin()) {
    var k = t.getAttribute('data-vrule'),
      v = +t.value,
      rule = Object.assign({}, cfg().rule);
    rule[k] = k === 'down' || k === 'up' ? v / 100 : Math.max(1, Math.round(v));
    saveCfg({ rule: rule });
  }
});
export { vmdHTML, vmdSide, vmdActs, startVmd, vmdBadge };
