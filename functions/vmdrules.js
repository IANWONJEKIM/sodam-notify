/* 🧮 VMD 계산 (검수 4단계 2026-12-20, web/src/vmd.js 에서 옮김) — 화면(vmd.js)과 테스트(tests/vmd.test.js)가 같이 써요
   매출 ABC(최근 30일 상위 20%/30%/나머지) · 추세(최근 7일 vs 이전 4주, 매장 흐름 보정) · DP 전후 14일 성과 · 구역 효과·등급 · 오늘 할 일
   vmdCalc({cfg, items, sd, logs, today, nn}) → {ok, brands, zones, perf, todo, sr, …} · 날짜는 'YYYY-MM-DD' 글로만 셈(기기 시간대와 상관없이)
   다른 규칙 파일(calrules)만 써요 (CI 는 functions 패키지를 안 깔아요) */
import { addDay } from './calrules.js';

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
  if (l.to && l.to.z) return l.to;
  if (l.v !== 2) return guessZone(l.zone, l.spot);
  return null;
}
export function vmdCalc(I) {
  var c = I.cfg,
    items = I.items,
    SD0 = I.sd,
    LOGS = I.logs,
    T = I.today,
    nn = I.nn;
  var R = { ok: !!(SD0 && LOGS && items.length), brands: {}, zones: {}, todo: [] };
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
  var SD = SD0,
    days = Object.keys(SD)
      .filter((d) => SD[d].t > 0)
      .sort(),
    BD = {};
  days.forEach(function (d) {
    var o = (BD[d] = {});
    Object.keys(SD[d].p).forEach(function (n) {
      var b = n2b[n]; /* 옛 이름 매출은 vSales 가 이미 지금 이름으로 합쳐 둠 */
      if (!b) return;
      var v = SD[d].p[n],
        x = o[b] || (o[b] = [0, 0]);
      x[0] += +v[0] || 0;
      x[1] += +v[1] || 0;
    });
  });
  R.BD = BD;
  R.SD = SD;
  var t = T,
    inR = (d, a, b) => d >= a && d <= b,
    base = days.filter((d) => inR(d, addDay(t, -35), addDay(t, -8))),
    rec = days.filter((d) => inR(d, addDay(t, -7), addDay(t, -1))),
    m30 = days.filter((d) => inR(d, addDay(t, -30), addDay(t, -1))),
    sum = (L, b, i) => L.reduce((a, d) => a + ((BD[d][b] || [0, 0])[i] || 0), 0),
    stT = (L) => L.reduce((a, d) => a + SD[d].t, 0),
    sr = base.length && rec.length ? stT(rec) / rec.length / (stT(base) / base.length) : 1;
  R.sr = sr;
  R.nBase = base.length;
  R.nRec = rec.length;
  /* 마지막 DP (자리) */
  var last = {};
  (LOGS || []).forEach(function (l) {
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
    b.cool = L ? -dayDiff(T, L.date) < c.rule.cool : false;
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
  (LOGS || []).forEach(function (l) {
    if (l.brand && l.date) (byBrand[l.brand] = byBrand[l.brand] || []).push(l);
  });
  /* 그 DP 의 전후 14일 안에 옮겨진 브랜드들 (비교 기준에서 빼요) */
  var movedAround = function (l) {
    var a = addDay(l.date, -14),
      z = addDay(l.date, 14),
      o = {};
    (LOGS || []).forEach(function (x) {
      if (x.brand && x.date >= a && x.date <= z) o[x.brand] = 1;
    });
    return o;
  };
  /* 같은 브랜드를 전후 14일 안에 또 옮겼는지 (두 이동이 섞여요) */
  var overlaps = function (l) {
    var a = addDay(l.date, -14),
      z = addDay(l.date, 14);
    return (byBrand[l.brand] || []).some((x) => x !== l && x.id !== l.id && x.date >= a && x.date <= z);
  };
  (LOGS || []).forEach(function (l) {
    if (!l.brand || !l.date) return;
    R.perf[l.id] = perfOf(l.brand, l.date, days, BD, SD, movedAround(l), overlaps(l), T);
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
  (LOGS || []).forEach(function (l) {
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
  R.todo = instructions(R, c, T);
  return R;
}
export function perfOf(brand, d0, days, BD, SD, moved, overlap, T) {
  var yd = addDay(T, -1),
    aT = addDay(d0, 14) < yd ? addDay(d0, 14) : yd,
    Bd = days.filter((d) => d >= addDay(d0, -14) && d <= addDay(d0, -1)),
    Ad = days.filter((d) => d >= addDay(d0, 1) && d <= aT),
    g = (L, i) => L.reduce((a, d) => a + ((BD[d][brand] || [0, 0])[i] || 0), 0),
    st = (L) => L.reduce((a, d) => a + SD[d].t, 0),
    /* 비교 기준: 그날 매장 매출 − 이 기간에 옮겨진 브랜드들 매출 (옮기지 않은 브랜드들의 흐름) */
    ctl = (L) =>
      L.reduce(function (a, d) {
        var v = SD[d].t;
        if (moved) Object.keys(moved).forEach((b) => (v -= (BD[d][b] || [0, 0])[0] || 0));
        return a + Math.max(0, v);
      }, 0),
    Pd = days.filter((d) => d >= addDay(d0, -28) && d <= addDay(d0, -15)),
    o = { nb: Bd.length, na: Ad.length, fin: addDay(d0, 14) <= yd, overlap: !!overlap };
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
function instructions(R, c, T) {
  var r = c.rule,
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
        refreshed = L && -dayDiff(T, L.date) <= 28 && (L.rs || []).indexOf('진열 손봄') >= 0;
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
    var zk = unk[+T.slice(8, 10) % unk.length],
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
