/* 🧮 VMD 계산 (검수 4단계 2026-12-20, web/src/vmd.js 에서 옮김) — 화면(vmd.js)과 테스트(tests/vmd.test.js)가 같이 써요
   새 기준(원제님 2026-12-21, 공식 전체 = docs/vmd-formulas.md): 모두 판매 수량 · 같은 카테고리 흐름으로 보정(모자라면 보정 없이)
   DP 판정은 판매 건수(하루 한 상품 1건 — 대량 구매 한 번 = 1건)로 (가짜 날짜 검사 2026-12-23, 문서 10·11장)
   브랜드 ABC(카테고리 안 30일 수량 상위 20%/30%/나머지) · 추세(최근 7일 vs 이전 4주) · DP 전후 14일 효과(오차로 판정) · 구역 효과(표 무게·로그 평균·당기기)·등급 · 오늘 할 일
   vmdCalc({cfg, items, sd, logs, today, nn}) → {ok, brands, zones, perf, todo, sr, …} · 날짜는 'YYYY-MM-DD' 글로만 셈(기기 시간대와 상관없이)
   다른 규칙 파일(calrules·vmdmaprules)만 써요 (CI 는 functions 패키지를 안 깔아요) */
import { addDay } from './calrules.js';
import { allFx, fxName, placeIndex } from './vmdmaprules.js';

export const ZMIN = 5; /* 구역 등급을 매기는 최소 표(브랜드) 수 */
/* 두 날짜 사이 날 수 (b − a) */
function dayDiff(a, b) {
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
export function zoneKey(fl, z) {
  return fl && z ? fl + ' ' + z : '';
}
/* 예전 기록(v1)의 자유 글 위치 → 구역 */
export function guessZone(zone, spot) {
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
export function locOf(l) {
  if (l.out) return null;
  if (l.v === 3) return l.to && l.to.fx ? { fl: l.to.fl, z: l.to.name, fx: l.to.fx } : null;
  if (l.to && l.to.z) return l.to;
  if (l.v !== 2) return guessZone(l.zone, l.spot);
  return null;
}
export const CMIN = 30; /* 카테고리 흐름으로 보정하는 최소 비교 수량(전 14일) — 모자라면 매장 전체 흐름 */
export const BMIN = 5; /* 브랜드 A·B·C 를 카테고리 안에서 매기는 최소 브랜드 수 — 모자라면 매장 전체 순위 */
export const WCAP = 25; /* 한 표 무게 한도 = 전·후 50개씩 판 브랜드 (1 ÷ (1/50 + 1/50)) */
export const KMUL = 3; /* 당기기 세기 = 표 무게 중간값 × 3 (실제 기록으로 다시 정할 값) */
export const DISP = 1.25; /* DP 판정 오차 배수 — 가짜 날짜 검사(2026-12-23)에서 1 이면 거짓 확실 10~14% → 조금 넉넉히, 기록이 쌓이면 다시 잼 */
const SEP = '\u0001';
const Z0 = [0, 0];
/* 하루 수량 글 (소수 한 자리) */
export function qty1(v) {
  v = Math.round((v || 0) * 10) / 10;
  return String(v);
}
function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}
export function vmdCalc(I) {
  var c = I.cfg,
    items = I.items,
    SD0 = I.sd,
    LOGS = I.logs || [],
    T = I.today,
    nn = I.nn,
    rule = c.rule || {};
  var R = { ok: !!(SD0 && I.logs && items.length), brands: {}, zones: {}, todo: [] };
  if (!R.ok) return R;
  var ex = c.ex,
    exC = {},
    exM = {},
    exN = {};
  ex.c.forEach((x) => (exC[x] = 1));
  ex.m.forEach((x) => (exM[x] = 1));
  ex.n.forEach((x) => (exN[nn(x)] = 1));
  /* 상품 → 브랜드·카테고리 (VMD 제외는 뺌) */
  var n2b = {},
    n2c = {},
    B = R.brands;
  items.forEach(function (it) {
    if (!it.br || exM[it.br] || exC[it.c] || exN[it.nn]) return;
    n2b[it.nn] = it.br;
    n2c[it.nn] = it.c || '기타';
    var b = B[it.br] || (B[it.br] = { name: it.br, items: [], stock: 0, val: 0, cq: {} });
    b.items.push(it);
    if (it.m) {
      b.stock += Math.max(0, it.q);
      b.val += Math.max(0, it.q) * (it.p || 0);
    }
  });
  /* 날짜별: BD 브랜드 [금액, 수량] · BC 브랜드×카테고리 · CQ 카테고리 수량(VMD 대상 상품) · TQ 매장 전체 수량(모든 상품) */
  var SD = SD0,
    days = Object.keys(SD)
      .filter((d) => SD[d].t > 0)
      .sort(),
    BD = {},
    BC = {},
    CQ = {},
    CN = {},
    TQ = {};
  days.forEach(function (d) {
    var o = (BD[d] = {}),
      oc = (BC[d] = {}),
      q = (CQ[d] = {}),
      qn = (CN[d] = {}),
      t = 0;
    Object.keys(SD[d].p).forEach(function (n) {
      var b = n2b[n]; /* 옛 이름 매출은 vSales 가 이미 지금 이름으로 합쳐 둠 */
      t += +SD[d].p[n][1] || 0;
      if (!b) return;
      var v = SD[d].p[n],
        a = +v[0] || 0,
        k = +v[1] || 0,
        cat = n2c[n],
        x = o[b] || (o[b] = [0, 0]),
        y = oc[b + SEP + cat] || (oc[b + SEP + cat] = [0, 0, 0]);
      x[0] += a;
      x[1] += k;
      y[0] += a;
      y[1] += k;
      /* 판매 건수: 그날 팔린 상품마다 1 (대량 구매가 한 번에 숫자를 흔들지 않게) */
      if (k > 0) ((y[2] += 1), (qn[cat] = (qn[cat] || 0) + 1));
      q[cat] = (q[cat] || 0) + k;
      B[b].cq[cat] = (B[b].cq[cat] || 0) + k;
      if (!B[b].first && k > 0) B[b].first = d;
    });
    TQ[d] = t;
  });
  R.BD = BD;
  R.SD = SD;
  /* 브랜드 대표 카테고리 = 불러온 기간 판매 수량이 가장 많은 카테고리 (안 팔렸으면 상품이 가장 많은 카테고리) */
  Object.keys(B).forEach(function (bn) {
    var b = B[bn],
      best = '',
      m = -1,
      cnt = {};
    Object.keys(b.cq).forEach(function (k) {
      if (b.cq[k] > m) ((m = b.cq[k]), (best = k));
    });
    if (!(m > 0)) {
      b.items.forEach((it) => (cnt[it.c || '기타'] = (cnt[it.c || '기타'] || 0) + 1));
      Object.keys(cnt).forEach(function (k) {
        if (!best || cnt[k] > cnt[best]) best = k;
      });
    }
    b.cat = best || '기타';
  });
  var t = T,
    inR = (d, a, z) => d >= a && d <= z,
    base = days.filter((d) => inR(d, addDay(t, -35), addDay(t, -8))),
    rec = days.filter((d) => inR(d, addDay(t, -7), addDay(t, -1))),
    m30 = days.filter((d) => inR(d, addDay(t, -30), addDay(t, -1))),
    sum = (L, b, i) => L.reduce((a, d) => a + ((BD[d][b] || Z0)[i] || 0), 0),
    stQ = (L) => L.reduce((a, d) => a + TQ[d], 0);
  R.sr = base.length && rec.length && stQ(base) > 0 ? stQ(rec) / rec.length / (stQ(base) / base.length) : 1;
  R.nBase = base.length;
  R.nRec = rec.length;
  /* 비교 흐름: 그 카테고리 수량 − 뺄 브랜드들 (모자라면 보정 없이 — 매장 전체 흐름은 가짜 날짜 검사에서 더 나빴음) */
  var flowOf = function (cat, excl, Lb, La) {
    var cc = (L) =>
        L.reduce(function (a, d) {
          var v = CQ[d][cat] || 0;
          excl.forEach((b) => (v -= (BC[d][b + SEP + cat] || Z0)[1] || 0));
          return a + Math.max(0, v);
        }, 0),
      fb = cc(Lb) < CMIN,
      xb = fb ? 0 : cc(Lb),
      xa = fb ? 0 : cc(La);
    return { fb: fb, b: xb, a: xa, s: xb > 0 && Lb.length && La.length ? xa / La.length / (xb / Lb.length) : null };
  };
  /* 마지막 DP (자리) */
  var last = {};
  LOGS.forEach(function (l) {
    if (!l.brand || !l.date) return;
    var k = l.date + (l.at || 0);
    if (!last[l.brand] || last[l.brand].k < k) last[l.brand] = { k: k, l: l };
  });
  var newd = +rule.newd || 14;
  Object.keys(B).forEach(function (bn) {
    var b = B[bn];
    b.r30 = sum(m30, bn, 0);
    b.q30 = sum(m30, bn, 1);
    b.rb = base.length ? sum(base, bn, 0) / base.length : 0;
    b.qb28 = sum(base, bn, 1);
    b.rr = rec.length ? sum(rec, bn, 0) / rec.length : 0;
    b.qr7 = sum(rec, bn, 1);
    b.qbd = base.length ? b.qb28 / base.length : 0;
    b.qrd = rec.length ? b.qr7 / rec.length : 0;
    /* 추세: 최근 7일 vs 기준 4주 하루 수량, 같은 카테고리(이 브랜드 빼고) 흐름으로 보정 */
    var fl = flowOf(b.cat, [bn], base, rec);
    b.fb = fl.fb;
    b.f = fl.s || 1;
    b.exp = b.qbd * b.f;
    b.expA = b.rb * b.f;
    b.rel = b.qbd > 0 && b.exp > 0 ? b.qrd / b.exp - 1 : null;
    b.rate = Math.max(b.q30 / 30, rec.length ? b.qr7 / rec.length : 0);
    b.sdays = b.rate > 0 ? b.stock / b.rate : Infinity;
    /* 신상: 처음 팔린 날이 신상 기간 안 (그 전 4주 이상 기록이 있을 때) */
    b.isNew = !!(b.first && b.first >= addDay(T, -newd) && days[0] <= addDay(b.first, -28));
    var L = last[bn] && last[bn].l;
    b.last = L || null;
    b.loc = L ? locOf(L) : null;
    b.cool = L ? -dayDiff(T, L.date) < (+rule.cool || 14) : false;
  });
  /* 브랜드 A·B·C: 같은 카테고리 안 30일 판매 수량 순 (팔린 브랜드가 BMIN 개 미만인 카테고리는 매장 전체 순위) */
  var sold = Object.keys(B).filter((bn) => B[bn].q30 > 0),
    byCat = {},
    rank = function (L, scope) {
      L.sort((a, b) => B[b].q30 - B[a].q30 || B[b].r30 - B[a].r30);
      L.forEach(function (bn, i) {
        var p = (i + 1) / L.length;
        B[bn].grade = p <= 0.2 ? 'A' : p <= 0.5 ? 'B' : 'C';
        B[bn].gs = scope;
      });
    };
  sold.forEach((bn) => (byCat[B[bn].cat] = byCat[B[bn].cat] || []).push(bn));
  var small = [];
  Object.keys(byCat).forEach(function (k) {
    if (byCat[k].length >= BMIN) rank(byCat[k], 'cat');
    else small = small.concat(byCat[k]);
  });
  if (small.length) {
    var gradeAll = {};
    rank(sold.slice(), 'all');
    sold.forEach((bn) => (gradeAll[bn] = B[bn].grade));
    Object.keys(byCat).forEach((k) => byCat[k].length >= BMIN && rank(byCat[k], 'cat'));
    small.forEach((bn) => ((B[bn].grade = gradeAll[bn]), (B[bn].gs = 'all')));
  }
  /* DP 전후 14일 */
  R.perf = {};
  var byBrand = {};
  LOGS.forEach(function (l) {
    if (l.brand && l.date) (byBrand[l.brand] = byBrand[l.brand] || []).push(l);
  });
  var movedAround = function (l) {
    var a = addDay(l.date, -14),
      z = addDay(l.date, 14),
      o = {};
    LOGS.forEach(function (x) {
      if (x.brand && x.date >= a && x.date <= z) o[x.brand] = 1;
    });
    return Object.keys(o);
  };
  var overlaps = function (l) {
    var a = addDay(l.date, -14),
      z = addDay(l.date, 14);
    return (byBrand[l.brand] || []).some((x) => x !== l && x.id !== l.id && x.date >= a && x.date <= z);
  };
  LOGS.forEach(function (l) {
    if (!l.brand || !l.date) return;
    R.perf[l.id] = perfOf({
      brand: l.brand,
      cat: B[l.brand] ? B[l.brand].cat : '',
      d0: l.date,
      days: days,
      BD: BD,
      BC: BC,
      CN: CN,
      moved: movedAround(l),
      overlap: overlaps(l),
      T: T,
    });
  });
  /* 구역 효과: 예전 구역(설정, v1·v2 기록) · 지도가 있으면 진열대(v3 기록부터 — 원제님 2026-12-21 '새로 시작') */
  var hasMap = !!(I.map && allFx(I.map).length);
  R.hasMap = hasMap;
  var old = zoneCalc(
    R.perf,
    LOGS.filter((l) => l.v !== 3),
    function (Z) {
      Object.keys(c.zones).forEach(function (fl) {
        c.zones[fl].forEach(function (z) {
          Z[zoneKey(fl, z)] = { fl: fl, z: z, votes: [], brands: [], cats: {} };
        });
      });
    },
  );
  R.ozones = old.Z;
  R.oskip = old.skip;
  R.ozmean = old.zmean;
  R.onodiff = old.nodiff;
  var cur = old;
  if (hasMap)
    cur = zoneCalc(
      R.perf,
      LOGS.filter((l) => l.v === 3),
      function (Z) {
        allFx(I.map).forEach(function (q) {
          Z['fx:' + q.fx.id] = {
            fl: q.fl,
            z: fxName(q.fx),
            fx: q.fx.id,
            kind: q.fx.kind,
            fcats: q.fx.cats.slice(),
            votes: [],
            brands: [],
            cats: {},
          };
        });
      },
    );
  var Z = (R.zones = cur.Z);
  R.skip = cur.skip;
  R.zmean = cur.zmean;
  R.K = cur.K;
  R.nodiff = cur.nodiff;
  R.pos = cur.pos;
  /* 브랜드 → 예전 구역 (마지막 DP 기록) */
  Object.keys(B).forEach(function (bn) {
    var b = B[bn];
    if (b.loc && b.loc.z && !b.loc.fx) {
      var z = R.ozones[zoneKey(b.loc.fl, b.loc.z)];
      if (z) {
        z.brands.push(bn);
        z.cats[b.cat] = (z.cats[b.cat] || 0) + 1;
        if (!hasMap) b.zg = z.grade || null;
      }
    }
  });
  /* 지도가 있으면 지금 자리 = 배치(vmd/place) 의 진열 블록 · 적재 블록은 따로 */
  if (hasMap) {
    var PI = placeIndex(I.map, I.place),
      GV = { A: 3, B: 2, C: 1 },
      gOf = (o) => GV[(Z['fx:' + o.fx] || {}).grade] || 0;
    Object.keys(B).forEach(function (bn) {
      var b = B[bn],
        s = PI.show[bn] || {};
      b.st = PI.st[bn] || [];
      b.locs = Object.keys(s)
        .map((k) => ({ fl: s[k].fl, z: s[k].name, fx: k, good: s[k].good, lb: s[k].lb }))
        .sort((x, y) => gOf(y) - gOf(x));
      b.loc = b.locs[0] || null;
      b.zg = b.loc ? (Z['fx:' + b.loc.fx] || {}).grade || null : null;
      b.locs.forEach(function (o) {
        var z = Z['fx:' + o.fx];
        if (z) {
          z.brands.push(bn);
          z.cats[b.cat] = (z.cats[b.cat] || 0) + 1;
        }
      });
    });
  }
  R.todo = instructions(R, c, T);
  return R;
}
/* 자리 열쇠: 진열대 'fx:id' · 예전 구역 '1F 이름' */
export function locKey(loc) {
  return !loc ? '' : loc.fx ? 'fx:' + loc.fx : zoneKey(loc.fl, loc.z);
}
/* 구역(또는 진열대) 효과·등급 + 자리 효과(LED·높이, v3 기록만)
   빼는 이동 (전문가 검토 2026-12-01): 이유가 판매 부진·신상 입고·시즌·행사·진열 손봄 / 같은 자리 안 / 같은 브랜드 이동 겹침 / 옮기기 전부터 ±50% 오르내림
   한 자리에 같은 브랜드는 한 표(무게로 평균) · 표 무게 = 판매 수량이 많을수록 큼(한도 WCAP) · 평균은 로그로 */
function zoneCalc(perf, LOGS, init) {
  var Z = {},
    EXR = { '판매 부진': 1, '신상 입고': 1, '시즌·행사': 1, '진열 손봄': 1 },
    OKST = { up: 1, down: 1, flat: 1, upish: 1, downish: 1 },
    votes = {},
    pv = {},
    skip = { why: 0, same: 0, overlap: 0, trend: 0 };
  init(Z);
  LOGS.forEach(function (l) {
    var p = perf[l.id],
      loc = locOf(l);
    if (!loc || !loc.z || !p || !p.fin || !OKST[p.st]) return;
    if ((l.rs || []).some((r) => EXR[r])) return void skip.why++;
    var same = l.from && (loc.fx ? l.from.fx === loc.fx : l.from.z && l.from.z === loc.z && l.from.fl === loc.fl),
      /* 같은 진열대 안이라도 LED·높이가 바뀐 이동은 자리 효과로 셈 */
      spot = l.v === 3 && l.to && (!same || l.from.t !== l.to.t || l.from.h !== l.to.h);
    if (same && !spot) return void skip.same++;
    if (p.overlap) return void skip.overlap++;
    if (p.trendy) return void skip.trend++;
    var k = locKey(loc),
      vk = k + '|' + l.brand,
      e = [Math.log(1 + clamp(p.rel, -0.9, 3)), p.w];
    /* 자리 효과: 옮겨 간 자리 종류별 (LED·일반 · 눈높이·위·아래 · 전체 · 카테고리별) */
    if (spot) {
      [l.to.t === 'led' ? 'led' : 'n', l.to.h].forEach(function (g) {
        if (!g) return;
        ['', p.cat || '기타'].forEach(function (cat) {
          var kk = cat + SEP + g + SEP + l.brand;
          (pv[kk] = pv[kk] || { cat: cat, g: g, L: [] }).L.push(e);
        });
      });
    }
    if (same) return void skip.same++;
    if (!Z[k]) Z[k] = { fl: loc.fl, z: loc.z, fx: loc.fx, votes: [], brands: [], cats: {}, extra: true };
    (votes[vk] = votes[vk] || { k: k, L: [] }).L.push(e);
  });
  var one = function (L) {
      var sw = L.reduce((a, y) => a + y[1], 0);
      return [L.reduce((a, y) => a + y[0] * y[1], 0) / sw, Math.min(sw, WCAP)];
    },
    all = [];
  Object.keys(votes).forEach(function (vk) {
    var x = votes[vk],
      y = one(x.L);
    Z[x.k].votes.push(y);
    all.push(y);
  });
  var sw0 = all.reduce((a, y) => a + y[1], 0),
    M = sw0 > 0 ? all.reduce((a, y) => a + y[0] * y[1], 0) / sw0 : 0,
    ws = all.map((y) => y[1]).sort((a, b) => a - b),
    med = ws.length ? (ws.length % 2 ? ws[(ws.length - 1) / 2] : (ws[ws.length / 2 - 1] + ws[ws.length / 2]) / 2) : 1,
    K = KMUL * med,
    graded = [];
  Object.keys(Z).forEach(function (k) {
    var z = Z[k],
      sw = z.votes.reduce((a, y) => a + y[1], 0);
    z.n = z.votes.length;
    z.effL = (z.votes.reduce((a, y) => a + y[0] * y[1], 0) + K * M) / (sw + K);
    z.eff = Math.exp(z.effL) - 1;
    z.se = 1 / Math.sqrt(sw + K);
    /* 신뢰도: 5표 아래 = 측정 중(등급 없음) · 5~7 = 참고 · 8 이상 = 확실 */
    z.conf = z.n >= 8 ? '확실' : z.n >= 5 ? '참고' : '';
    if (z.n >= ZMIN) graded.push(k);
  });
  graded.sort((a, b) => Z[b].effL - Z[a].effL);
  /* 등급: 위 ⅓ 이면서 평균보다 오차 이상 높으면 A · 아래 ⅓ 이면서 오차 이상 낮으면 C · 나머지 B */
  graded.forEach(function (k, i) {
    var z = Z[k],
      p = (i + 1) / graded.length;
    z.grade =
      graded.length < 3 ? null : p <= 1 / 3 && z.effL - M >= z.se ? 'A' : p > 2 / 3 && M - z.effL >= z.se ? 'C' : 'B';
  });
  /* 자리 효과: 묶음마다 브랜드 한 표 · 같은 당기기 (평균 쪽으로) · 5표 이상이면 숫자 확정 */
  var pos = {},
    pg = {};
  Object.keys(pv).forEach(function (kk) {
    var x = pv[kk],
      gk = x.cat + SEP + x.g;
    (pg[gk] = pg[gk] || { cat: x.cat, g: x.g, v: [] }).v.push(one(x.L));
  });
  Object.keys(pg).forEach(function (gk) {
    var x = pg[gk],
      sw = x.v.reduce((a, y) => a + y[1], 0),
      L = (x.v.reduce((a, y) => a + y[0] * y[1], 0) + K * M) / (sw + K),
      o = (pos[x.cat] = pos[x.cat] || {});
    o[x.g] = { n: x.v.length, eff: Math.exp(L) - 1, se: 1 / Math.sqrt(sw + K), d: L - M };
  });
  return {
    Z: Z,
    skip: skip,
    zmean: Math.exp(M) - 1,
    K: K,
    nodiff: graded.length >= 3 && graded.every((k) => Z[k].grade === 'B'),
    pos: pos,
  };
}
/* DP 한 건 (판매 건수 · 같은 카테고리 흐름 보정 · 오차로 판정) — a = {brand, cat, d0, days, BC, CN, moved[], overlap, T}
   건수 = 그날 팔린 상품마다 1 (대량 구매 한 번이 숫자를 흔들지 않게) · 수량·금액은 화면 참고용으로 같이 남겨요
   가짜 날짜 검사(2026-12-23, docs/vmd-formulas.md 10·11장): 수량·매장 흐름으로 세면 아무 일 없어도 '확실' 56% */
export function perfOf(a) {
  var T = a.T,
    d0 = a.d0,
    days = a.days,
    BC = a.BC,
    CN = a.CN || {},
    cat = a.cat || '',
    key = a.brand + SEP + cat,
    moved = a.moved || [a.brand],
    yd = addDay(T, -1),
    aT = addDay(d0, 14) < yd ? addDay(d0, 14) : yd,
    Bd = days.filter((d) => d >= addDay(d0, -14) && d <= addDay(d0, -1)),
    Ad = days.filter((d) => d >= addDay(d0, 1) && d <= aT),
    Pd = days.filter((d) => d >= addDay(d0, -28) && d <= addDay(d0, -15)),
    g = (L, i) => L.reduce((s, d) => s + (((BC[d] || {})[key] || Z0)[i] || 0), 0),
    /* 같은 카테고리에서 이 기간에 옮기지 않은 브랜드들의 판매 건수 */
    ctl = (L) =>
      L.reduce(function (s, d) {
        var v = (CN[d] || {})[cat] || 0;
        moved.forEach((b) => (v -= ((BC[d] || {})[b + SEP + cat] || Z0)[2] || 0));
        return s + Math.max(0, v);
      }, 0),
    o = { nb: Bd.length, na: Ad.length, fin: addDay(d0, 14) <= yd, overlap: !!a.overlap, cat: cat };
  o.bq = g(Bd, 1);
  o.aq = g(Ad, 1);
  o.bn = g(Bd, 2);
  o.an = g(Ad, 2);
  o.ba = Bd.length ? g(Bd, 0) / Bd.length : 0;
  o.aa = Ad.length ? g(Ad, 0) / Ad.length : 0;
  o.bqd = Bd.length ? o.bq / Bd.length : 0;
  o.aqd = Ad.length ? o.aq / Ad.length : 0;
  if (!o.fin || Ad.length < 3) return ((o.st = 'wait'), o);
  if (Bd.length < 3) return ((o.st = 'nobase'), o);
  if (o.bn === 0) return ((o.st = 'new'), o);
  if (o.bn < 5 || o.bn + o.an < 10) return ((o.st = 'few'), o);
  /* 후 14일에 하나도 안 팔림 = 품절·판매 종료일 때가 많아 진열 효과로 보지 않아요 */
  if (o.an === 0) return ((o.st = 'gone'), o);
  /* 비교 흐름: 같은 카테고리 건수가 모자라면 보정 없이 (매장 전체 흐름은 가짜 날짜 검사에서 더 나빴음) */
  var cb = ctl(Bd),
    ca = ctl(Ad),
    s = 1;
  o.fb = cb < CMIN || !(ca > 0);
  if (!o.fb) s = ca / Ad.length / (cb / Bd.length);
  o.rel = o.an / Ad.length / (o.bn / Bd.length) / s - 1;
  /* 오차(로그 비율의 표준오차 × 검사로 잰 배수) · 표 무게 */
  o.e = DISP * Math.sqrt(1 / o.bn + 1 / o.an);
  o.w = Math.min(1 / (o.e * o.e), WCAP);
  /* 이동 전부터 오르내리던 중: 이동 전 28일의 앞 14일 → 뒤 14일 변화가 ±50% 넘으면 구역 점수에서 빼요 */
  var pn = g(Pd, 2),
    cp = o.fb ? 0 : ctl(Pd);
  if (Pd.length >= 7 && pn >= 3) {
    o.pre = o.bn / Bd.length / (pn / Pd.length) / (cp > 0 ? cb / Bd.length / (cp / Pd.length) : 1) - 1;
    o.trendy = Math.abs(o.pre) > 0.5;
  }
  var lr = Math.log(Math.max(1e-9, 1 + o.rel)),
    big = Math.abs(o.rel) >= 0.15,
    sure = Math.abs(lr) >= 2 * o.e;
  o.st = !big ? 'flat' : o.rel > 0 ? (sure ? 'up' : 'upish') : sure ? 'down' : 'downish';
  return o;
}
/* 오늘 할 일 */
function instructions(R, c, T) {
  var r = c.rule || {},
    B = R.brands,
    Z = R.zones,
    out = [],
    ups = {},
    downs = {},
    stk = +r.stk || 3,
    flowTxt = (b) => (b.fb ? '매장 흐름 보정' : '카테고리 흐름 보정');
  /* 그 자리에 둘 수 있나: 진열대 = 공용이거나 그 카테고리 진열대 · 예전 구역 = 지금 놓인 브랜드들 카테고리로 짐작 (비었거나 · 같은 카테고리가 있거나 · 3가지 이상 섞인 공용 자리) */
  var fits = function (b, k) {
    var z = Z[k];
    if (!z) return false;
    if (z.fx) return z.kind === 'pub' || (z.fcats || []).indexOf(b.cat) >= 0;
    var cs = Object.keys(z.cats);
    return !cs.length || !!z.cats[b.cat] || cs.length >= 3;
  };
  var bestA = Object.keys(Z)
    .filter((k) => Z[k].grade === 'A')
    .sort((a, b) => Z[b].eff - Z[a].eff);
  var bestFor = function (b) {
    var here = {};
    (b.locs || (b.loc ? [b.loc] : [])).forEach((o) => (here[locKey(o)] = 1));
    return bestA.filter((k) => !here[k] && fits(b, k))[0];
  };
  var zl = (b) => (b.loc ? b.loc.fl + ' ' + b.loc.z : '자리 기록 없음');
  Object.keys(B).forEach(function (bn) {
    var b = B[bn];
    if (!b.r30 && !b.stock) return;
    /* 1) 재고 */
    if ((b.grade === 'A' || b.zg === 'A') && b.rate > 0 && b.sdays <= stk)
      out.push({
        p: 1,
        k: 'stock',
        b: bn,
        gain: b.rr || b.r30 / 30,
        t:
          (b.stock <= 0 ? '품절 · 보충·발주 먼저' : '재고 ' + Math.floor(b.sdays) + '일분 · 보충·발주 먼저') +
          (b.st && b.st.length ? ' · 적재 ' + b.st.join(', ') + ' 에 있음' : ''),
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
        to: bestFor(b),
        rs: '신상 입고',
        t: '신상 · 좋은 구역에 노출',
        why: '처음 팔리기 시작했어요(최근 7일 ' + b.qr7 + '개). 14일 노출 뒤 판정해요. 지금: ' + zl(b),
      });
    /* 3) 자리 불일치 (같은 카테고리끼리 짝) */
    if (b.grade === 'A' && b.zg === 'C') (ups[b.cat] = ups[b.cat] || []).push(b);
    if (b.grade === 'C' && b.zg === 'A') (downs[b.cat] = downs[b.cat] || []).push(b);
    /* 4) 급락 */
    if (b.rel != null && b.rel <= (r.down != null ? r.down : -0.4) && b.qb28 >= 10) {
      var L = b.last,
        refreshed = L && -dayDiff(T, L.date) <= 28 && (L.rs || []).indexOf('진열 손봄') >= 0;
      out.push({
        p: 4,
        k: 'down',
        b: bn,
        gain: Math.max(0, b.expA - b.rr),
        rs: refreshed ? '판매 부진' : '진열 손봄',
        same: !refreshed,
        to: refreshed ? bestFor(b) : undefined,
        t: refreshed ? '판매 급락 · 자리 옮기기 (2차)' : '판매 급락 · 같은 자리에서 진열 손보기',
        why:
          '하루 ' +
          qty1(b.exp) +
          '개 기대 → ' +
          qty1(b.qrd) +
          '개 (' +
          pct(b.rel) +
          ', ' +
          flowTxt(b) +
          ') · ' +
          zl(b) +
          (refreshed ? ' · 진열을 손봤는데도 그대로예요' : ' · 눈높이·정면·POP·3·5·7 묶음'),
      });
    }
    /* 5) 급증 */
    if (b.rel != null && b.rel >= (r.up != null ? r.up : 0.5) && b.qr7 >= 7)
      out.push({
        p: 5,
        k: 'up',
        b: bn,
        gain: Math.max(0, b.rr - b.expA),
        rs: '잘 팔려서 확대',
        to: b.zg === 'A' ? null : bestFor(b),
        t: '판매 급증 · 진열 키우기' + (b.sdays < 14 ? ' + 발주' : ''),
        why:
          '하루 ' +
          qty1(b.exp) +
          '개 기대 → ' +
          qty1(b.qrd) +
          '개 (' +
          pct(b.rel) +
          ', ' +
          flowTxt(b) +
          ') · 재고 ' +
          (isFinite(b.sdays) ? Math.floor(b.sdays) + '일분' : '-') +
          ' · ' +
          zl(b),
      });
    /* 6) 재고 과다 */
    var over = +r.over || 60;
    if (b.stock > 0 && b.sdays >= over && (b.rel == null || b.rel <= 0))
      out.push({
        p: 6,
        k: 'over',
        b: bn,
        gain: b.val / Math.max(over, isFinite(b.sdays) ? b.sdays : 365),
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
  /* 3) 맞바꾸기: 같은 카테고리 안에서 A등급인데 C구역 ↔ C등급인데 A구역 */
  Object.keys(ups)
    .concat(Object.keys(downs))
    .filter((k, i, a) => a.indexOf(k) === i)
    .forEach(function (cat) {
      var U = (ups[cat] || []).sort((a, b) => b.rr - a.rr),
        D = (downs[cat] || []).sort((a, b) => a.rr - b.rr),
        nPair = Math.min(U.length, D.length);
      for (var i = 0; i < Math.max(U.length, D.length); i++) {
        var u = U[i],
          d = D[i];
        if (i < nPair)
          out.push({
            p: 3,
            k: 'swap',
            b: u.name,
            b2: d.name,
            gain: Math.max(0, u.rr - d.rr) * 0.3,
            rs: '동선 개선',
            to: locKey(d.loc),
            t: '자리 맞바꾸기',
            why:
              u.name +
              '(' +
              cat +
              ' A) ' +
              u.loc.fl +
              ' ' +
              u.loc.z +
              '(C구역) ↔ ' +
              d.name +
              '(' +
              cat +
              ' C) ' +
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
            to: bestFor(u),
            t: 'A·B 구역으로 올리기',
            why: cat + ' 안 판매 A등급인데 C구역(' + u.loc.fl + ' ' + u.loc.z + ')에 있어요',
          });
        else if (d)
          out.push({
            p: 3,
            k: 'swap',
            b: d.name,
            gain: d.rr * 0.1,
            rs: '판매 부진',
            t: 'A구역에서 내리기',
            why: cat + ' 안 판매 C등급인데 A구역(' + d.loc.fl + ' ' + d.loc.z + ')을 쓰고 있어요',
          });
      }
    });
  /* 3-2) 같은 진열대 안 자리 바꾸기 (지도): 판매 A 인데 LED·눈높이가 아닌 자리 ↔ 판매 C 인데 LED·눈높이 자리 */
  if (R.hasMap) {
    var FX = {};
    Object.keys(B).forEach(function (bn) {
      var b = B[bn];
      if (b.cool || (b.grade !== 'A' && b.grade !== 'C')) return;
      (b.locs || []).forEach(function (o) {
        var x = (FX[o.fx] = FX[o.fx] || { o: o, up: [], dn: [] });
        if (b.grade === 'A' && !o.good) x.up.push(b);
        if (b.grade === 'C' && o.good) x.dn.push(b);
      });
    });
    Object.keys(FX).forEach(function (k) {
      var x = FX[k],
        U = x.up.sort((a, b) => b.rr - a.rr),
        D = x.dn.sort((a, b) => a.rr - b.rr);
      for (var i = 0; i < Math.min(U.length, D.length); i++)
        out.push({
          p: 3,
          k: 'spot',
          b: U[i].name,
          b2: D[i].name,
          gain: Math.max(0, U[i].rr - D[i].rr) * 0.2,
          rs: '동선 개선',
          to: 'fx:' + k,
          t: '같은 진열대 안 자리 바꾸기',
          why:
            x.o.fl +
            ' ' +
            x.o.z +
            ' · ' +
            U[i].name +
            '(판매 A)는 LED·눈높이가 아닌 자리, ' +
            D[i].name +
            '(판매 C)는 LED·눈높이 자리에 있어요',
        });
    });
  }
  out.sort((a, b) => a.p - b.p || b.gain - a.gain);
  /* 시험 진열: 측정이 모자란 자리 1곳 (날짜마다 바뀜, 지도면 공용 진열대만) ← 그 자리에 둘 수 있는 B등급 브랜드 */
  var unk = Object.keys(Z)
    .filter((k) => !Z[k].extra && Z[k].n < ZMIN && (!Z[k].fx || Z[k].kind === 'pub'))
    .sort();
  if (unk.length) {
    var zk = unk[+T.slice(8, 10) % unk.length],
      cand = Object.keys(B)
        .map((bn) => B[bn])
        .filter(
          (b) =>
            b.grade === 'B' &&
            !b.cool &&
            b.sdays > 7 &&
            fits(b, zk) &&
            !(b.locs || (b.loc ? [b.loc] : [])).some((o) => locKey(o) === zk),
        )
        .sort((a, b) => b.q30 - a.q30 || b.r30 - a.r30)[0];
    if (cand)
      out.push({
        p: 9,
        k: 'test',
        b: cand.name,
        gain: 0,
        rs: '시험 진열',
        to: zk,
        t: '시험 진열',
        why:
          '이 ' +
          (Z[zk].fx ? '진열대' : '구역') +
          '는 아직 측정이 ' +
          Z[zk].n +
          '건뿐이에요. 판매 B등급 브랜드를 14일 놓아 효과를 재요.',
      });
  }
  /* 화면 글: 자리 이름 */
  out.forEach(function (x) {
    if (x.to) x.toN = Z[x.to] ? Z[x.to].fl + ' ' + Z[x.to].z : x.to;
  });
  return out;
}
