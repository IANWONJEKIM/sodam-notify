/* 🔗 발주서 줄 ↔ 우리 상품 (원제님 2026-12-29) — 계산만 · 화면 web/src/orderlink.js · 테스트 tests/po.test.js
   업체가 쓴 상품명·바코드가 우리 상품과 다를 때: 일치하는 상품 찾기(exact) → 없으면 같은 상품으로 보이는 것 추정(guess) */

/* 글자 두 개씩 겹치는 정도 (0~1) · 상품 이름 연결(pname.js)도 같이 써요 */
export function bigr(s) {
  var o = {};
  for (var i = 0; i < s.length - 1; i++) o[s.slice(i, i + 2)] = (o[s.slice(i, i + 2)] || 0) + 1;
  return o;
}
export function sim(a, B, bl) {
  var A = bigr(a),
    al = Math.max(0, a.length - 1),
    hit = 0;
  if (!al || !bl) return 0;
  for (var k in A) if (B[k]) hit += Math.min(A[k], B[k]);
  return (2 * hit) / (al + bl);
}
const low = (s) =>
  String(s || '')
    .replace(/\s+/g, '')
    .toLowerCase();
/* 비교용 이름: 글자·숫자만 */
const plain = (s) => low(s).replace(/[^0-9a-z가-힣]/g, '');
/* 업체·브랜드 이름: ㈜·(주)·주식회사 등을 떼고 */
export function brandKey(s) {
  return plain(String(s || '').replace(/㈜|\(주\)|주식회사|농업회사법인|농업회사|유한회사|\(유\)/g, ''));
}
const sameBrand = (a, b) => {
  a = brandKey(a);
  b = brandKey(b);
  return a.length > 1 && b.length > 1 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0);
};
/* 바코드 칸에서 바코드 뽑기: '88099-904212-37' · '아리아: 8809… 플로랑: 8809…' */
export function codes(b) {
  return (String(b || '').match(/[A-Za-z]?\d[\d-]{6,}\d/g) || [])
    .map((x) => x.replace(/-/g, ''))
    .filter((x) => x.length >= 8);
}
const bcs = (it) =>
  String(it.b || '')
    .split(/[,\s]+/)
    .filter(Boolean);
/* 일치하는 상품: 바코드가 하나이고 그 바코드의 상품도 하나 · 아니면 상품명이 같은 것 (띄어쓰기는 무시) · 없으면 null */
export function exact(l, items) {
  const c = codes(l.b),
    byB = c.length === 1 ? (items || []).filter((it) => bcs(it).indexOf(c[0]) >= 0) : [],
    k = low(l.n);
  if (byB.length === 1) return byB[0];
  return byB.concat(items || []).filter((it) => low(it.n) === k)[0] || null;
}
/* 같은 상품으로 보이는 것 (많아야 3개, 비슷한 순)
   o {vendor 업체, req{상품ID: 1} 진행 중인 요청에 있는 상품, past{상품명: 상품ID} 예전에 연결한 것, stop(it) 판매 중단} */
export const CUT = 0.55;
export function guess(l, items, o) {
  o = o || {};
  const c = codes(l.b),
    br = l.m || o.vendor || '',
    bk = brandKey(br),
    strip = (s) => (bk.length > 1 ? plain(s).replace(bk, '') || plain(s) : plain(s)),
    k = strip(l.n + ' ' + (l.o || '')),
    k0 = strip(l.n),
    past = (o.past || {})[low(l.n)];
  return (items || [])
    .filter((it) => it.id && !(o.stop && o.stop(it)))
    .map(function (it) {
      const p = strip(it.n),
        B = bigr(p),
        bl = Math.max(0, p.length - 1);
      let s = Math.max(sim(k, B, bl), sim(k0, B, bl));
      if (s < 0.3 && it.id !== past) return { it, s: 0 };
      if (sameBrand(it.br, br)) s += 0.15;
      if ((o.req || {})[it.id]) s += 0.15;
      if (c.some((x) => bcs(it).indexOf(x) >= 0)) s += 0.2;
      if (it.id === past) s += 1;
      return { it, s };
    })
    .filter((x) => x.s >= CUT)
    .sort((a, b) => b.s - a.s)
    .slice(0, 3)
    .map((x) => x.it);
}
/* 예전 발주서에서 연결한 것 {발주서 상품명: 상품ID} (나중 것이 이겨요) */
export function pastOf(pos) {
  const m = {};
  (pos || [])
    .slice()
    .sort((a, b) => (a.at || 0) - (b.at || 0))
    .forEach((p) => (p.lines || []).forEach((l) => l.xn && l.id && !l.xs && (m[low(l.xn)] = l.id)));
  return m;
}
/* 연결을 마친 줄: ls 발주서 줄(k 줄 이름) · lk {k: [{id, q}] | 'new'} · byId 상품
   하나를 연결 = 우리 상품명·바코드로, 발주서에 적힌 이름은 xn 에 · 여러 상품 = 상품마다 한 줄(xs) */
export function linked(ls, lk, byId) {
  const out = [];
  (ls || []).forEach(function (l) {
    const v = (lk || {})[l.k],
      o = Object.assign({}, l);
    delete o.k;
    if (l.id || !Array.isArray(v) || !v.length) return out.push(o);
    v.forEach(function (x) {
      const it = byId(x.id);
      if (!it) return;
      const y = Object.assign({}, o, { id: it.id, n: it.n, b: bcs(it)[0] || o.b, xn: l.n });
      if (v.length > 1) {
        y.q = +x.q || 0;
        y.xs = 1;
      }
      out.push(y);
    });
  });
  return out;
}
/* 상품을 찾은 줄의 바코드: 발주서 칸이 비었거나 '자체 바코드' 같은 글이면 우리 상품 것으로 */
export const bcOf = (b, it) => (it && !codes(b).length && bcs(it)[0]) || b;
/* 아직 확인하지 않은 줄 · 여러 상품으로 나눴는데 수량 합이 다른 줄 */
export function left(ls, lk) {
  return (ls || []).filter((l) => !l.id && !(lk || {})[l.k]);
}
export function badSum(ls, lk) {
  return (ls || []).filter(function (l) {
    const v = (lk || {})[l.k];
    if (l.id || !Array.isArray(v) || v.length < 2) return false;
    return v.some((x) => !(+x.q > 0)) || v.reduce((a, x) => a + (+x.q || 0), 0) !== l.q;
  });
}
/* 요청 줄이 이 발주서에 담겼나: 상품 ID·바코드·이름 · 브랜드는 서로 못 이은 상품이 남아 있을 때만 */
export function hitter(vendor, L) {
  const ids = {},
    bs = {},
    ns = {},
    ms = {};
  let odd = false;
  (L || []).forEach(function (l) {
    if (l.id) ids[l.id] = 1;
    else odd = true;
    if (l.b) bs[l.b] = 1;
    ns[low(l.n)] = 1;
    if (l.m) ms[low(l.m)] = 1;
  });
  if (vendor) ms[low(vendor)] = 1;
  return (l) => !!(ids[l.id] || (l.b && bs[l.b]) || ns[low(l.n)] || ((odd || !l.id) && l.br && ms[low(l.br)]));
}
