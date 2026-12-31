/* 🧱 블록별 진열 기록과 판매추이 (원제님 2026-12-31 "블럭별 판매량이 종합되어서 구역의 판매량이 되고, 상품이 바뀌어도 유지") — 서버 vmdday.js · 화면 web/src/vmdblk.js · 테스트 tests/vmdblk.test.js
   vmdblk/{YYYY-MM} {t: JSON {x[[브랜드, 이름, 상품 id]…], b{블록 id: [층, 구역 id, 구역 이름, 블록 번호]}}, d{날짜: JSON {블록 id: [x 의 순서…]}}}
     그날 밤 블록마다 있던 상품이에요. 이름이 빈 칸이면 상품 없이 브랜드만 등록된 블록. 적재 블록은 안 남겨요
   판매를 블록에 나누는 법: 상품이 있는 블록 수로 똑같이 → 블록에 없는 상품은 브랜드만 등록된 블록에 → 그것도 없으면 '위치 미등록'
   그래서 블록을 모두 더하면 구역, 구역과 위치 미등록을 모두 더하면 매장 전체예요 */
import { allBlocks, fxName } from './vmdmaprules.js';
import { addDay } from './calrules.js';

/* 오늘 진열 한 장 · L = vmdlinkrules.liveAt 결과 {it, bb} → {b{블록: [[브랜드, 이름, id]]}, m{블록: [층, 구역 id, 구역 이름, 번호]}} · 빈 매장이면 null */
export function blkSnap(map, L) {
  var o = { b: {}, m: {} };
  allBlocks(map).forEach(function (x) {
    if (x.t === 'st') return;
    var A = [];
    (L.bb[x.id] || []).forEach(function (br) {
      var I = (L.it[x.id] || {})[br] || [];
      if (I.length) I.forEach((q) => A.push([br, q.n, q.id || '']));
      else A.push([br, '', '']);
    });
    o.m[x.id] = [x.fl, x.fx.id, fxName(x.fx), x.label];
    if (A.length) o.b[x.id] = A;
  });
  return Object.keys(o.b).length ? o : null;
}
function parse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
/* 달 문서에 하루를 더한 새 문서 (상품 이름은 달마다 한 번만 적어요) */
export function blkPut(doc, date, s) {
  var t = (doc && parse(doc.t)) || { x: [], b: {} },
    ix = {},
    day = {};
  t.x.forEach((x, i) => (ix[x.join('\n')] = i));
  Object.keys(s.b).forEach(function (id) {
    day[id] = s.b[id].map(function (x) {
      var k = x.join('\n');
      if (ix[k] == null) ix[k] = t.x.push(x) - 1;
      return ix[k];
    });
  });
  Object.assign(t.b, s.m);
  return { t: JSON.stringify(t), d: Object.assign({}, (doc && doc.d) || {}, { [date]: JSON.stringify(day) }) };
}
/* 달 문서들(달 순서) → {d{날짜: {블록: [[브랜드, 이름, id]]}}, b{블록: 가장 최근의 층·구역·번호}} (깨진 날은 없는 날로) */
export function blkRead(docs) {
  var o = { d: {}, b: {} };
  docs.forEach(function (doc) {
    var t = doc && parse(doc.t);
    if (!t) return;
    Object.assign(o.b, t.b);
    Object.keys(doc.d || {}).forEach(function (k) {
      var day = parse(doc.d[k]);
      if (!day) return;
      o.d[k] = {};
      Object.keys(day).forEach((id) => (o.d[k][id] = day[id].map((i) => t.x[i]).filter(Boolean)));
    });
  });
  return o;
}

/* 블록마다 판매 · I {rec: blkRead 결과, sd{날짜: {t, p{상품(nn): [금액, 수량]}}}, items[{id, nn, br}] 지금 재고 전부, skip(nn) VMD 제외 상품, today, nn}
   → {from 첫 기록 날, to 어제, B{블록: {id, fl, fx, name, lb, d{날짜: [수량, 금액]}, its[{br, n 비면 브랜드만, a 첫날, z 끝날, q 수량, k 나눈 곳}], chg[상품이 바뀐 날]}}, un[수량, 금액] 위치 미등록, all[수량, 금액]} */
export function blkTrend(I) {
  var K = Object.keys(I.rec.d).sort(),
    B = {},
    un = [0, 0],
    all = [0, 0],
    now = {},
    br = {};
  if (!K.length) return { from: '', to: '', B: B, un: un, all: all };
  I.items.forEach(function (x) {
    if (x.id) now[x.id] = x.nn;
    br[x.nn] = x.br;
  });
  /* 이름을 바꾼 상품은 지금 이름으로 (매출이 지금 이름으로 합쳐져 있어요) */
  var nm = (x) => (x[1] ? now[x[2]] || I.nn(x[1]) : '');
  Object.keys(I.rec.b).forEach(function (id) {
    var b = I.rec.b[id];
    B[id] = { id: id, fl: b[0], fx: b[1], name: b[2], lb: b[3], d: {}, its: [], chg: [] };
  });
  /* 밤 기록마다: 블록에 있던 상품을 이어지는 기간으로 */
  var at = {},
    prev = {};
  K.forEach(function (k, i) {
    var cur = {},
      A = (at[k] = { p: {}, br: {} });
    Object.keys(I.rec.d[k]).forEach(function (id) {
      if (!B[id]) return;
      I.rec.d[k][id].forEach(function (x) {
        var n = nm(x),
          key = id + '\n' + x[0] + '\n' + n,
          r = prev[key];
        if (cur[key]) return;
        if (!r) B[id].its.push((r = { br: x[0], n: x[1], a: k, q: 0, k: 1 }));
        r.z = k;
        cur[key] = r;
        var T = n ? A.p : A.br,
          t = n || x[0];
        (T[t] = T[t] || []).push([id, r]);
      });
    });
    if (i) {
      var ch = {};
      Object.keys(cur).forEach((x) => prev[x] || (ch[x.split('\n')[0]] = 1));
      Object.keys(prev).forEach((x) => cur[x] || (ch[x.split('\n')[0]] = 1));
      Object.keys(ch).forEach((id) => B[id].chg.push(k));
    }
    prev = cur;
  });
  /* 그날 판매 = 그날 밤 배치로 (못 남긴 날은 바로 전 기록으로) */
  var j = 0;
  Object.keys(I.sd)
    .filter((d) => d >= K[0] && d < I.today)
    .sort()
    .forEach(function (d) {
      while (j + 1 < K.length && K[j + 1] <= d) j++;
      var A = at[K[j]],
        P = I.sd[d].p;
      Object.keys(P).forEach(function (n) {
        var a = +P[n][0] || 0,
          q = +P[n][1] || 0,
          L = A.p[n] || A.br[br[n]];
        if (!L && I.skip && I.skip(n)) return;
        ((all[0] += q), (all[1] += a));
        if (!L) return void ((un[0] += q), (un[1] += a));
        L.forEach(function (x) {
          var o = B[x[0]].d[d] || (B[x[0]].d[d] = [0, 0]);
          ((o[0] += q / L.length), (o[1] += a / L.length));
          x[1].q += q / L.length;
          x[1].k = Math.max(x[1].k, L.length);
        });
      });
    });
  Object.keys(B).forEach((id) => B[id].its.sort((x, y) => (x.z > y.z ? -1 : x.z < y.z ? 1 : y.q - x.q)));
  return { from: K[0], to: addDay(I.today, -1), B: B, un: un, all: all };
}
/* 그 주의 월요일 */
function monday(d) {
  return addDay(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7));
}
/* 블록들의 합을 주·달로 → [{k 'YYYY-MM-DD'(월요일) | 'YYYY-MM', q, a}] · 기록이 시작된 때부터, 최근 max 개 · 안 팔린 때는 0 */
export function blkBars(R, L, unit, max) {
  var key = (d) => (unit === 'm' ? d.slice(0, 7) : monday(d)),
    o = {},
    K = [];
  if (!R.from) return [];
  for (var d = R.from; d <= R.to; d = addDay(d, 1)) if (!o[key(d)]) K.push((o[key(d)] = { k: key(d), q: 0, a: 0 }));
  L.forEach((b) =>
    Object.keys(b.d).forEach(function (d) {
      var x = o[key(d)];
      if (x) ((x.q += b.d[d][0]), (x.a += b.d[d][1]));
    }),
  );
  return K.slice(-max);
}
