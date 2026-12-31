/* 🔗 상품 ↔ 플라노그램 블록 (원제님 2026-12-30 구역 순서로 등록) — 화면 web/src/vmdreg.js · 테스트 tests/vmdlink.test.js
   매장 지도에서 블록을 누르고 그 자리에 있는 상품을 골라요 → vmd/items {m{상품 열쇠: {b 브랜드, n, id, bl[블록 id], at, by, no 진열 안 함, f 처음 등록한 날, p{d 날짜, bl 그 전 블록}}}}
   등록한 다음 날부터 블록이 바뀌면 이동 기록(dplog v4 · auto)을 앱이 남겨요 → movesOf (원제님 2026-12-31 '상품 등록과 진열 사진을 따로')
   그 상품의 마지막 DP 기록이 플라노그램 전 기록(v1·v2, 위치가 글 '로컬렉 3단 좌측')이면 기록에도 위치를 이어 줘요: v3 모양(to = 블록 사본) + lk
   lk {by, at, v0 원래 버전, to0·from0 원래 위치 글, it0 원래 상품, b0 원래 브랜드, im{상품: [구역 id]} 상품마다 있는 구역, nx[진열 안 하는 상품]}
   예전 방식(2026-12-29 기록을 하나씩 연결)으로 저장한 lk 는 im 이 없어요: to 가 모든 상품의 위치 · here 지금도 여기 있음 · auto 앱이 정함 · no 지도에 없는 위치 */
import { findBl, snapOf, placeIndex, byBlock } from './vmdmaprules.js';

const nn = (s) =>
  String(s || '')
    .replace(/\s+/g, '')
    .toLowerCase();
/* 연결할 수 있는 기록인가 (진열에서 뺀 기록은 위치가 없어요) */
export function linkable(l) {
  return !l.out && (l.v !== 4 && l.v !== 3 ? true : !!l.lk);
}
export function linkState(l) {
  return !linkable(l) ? '' : !l.lk ? 'todo' : l.lk.no ? 'no' : 'done';
}
/* 기록에 적힌 원래 위치 {fl, z, s} */
export function oldLoc(l) {
  var t = (l.lk && l.lk.to0) || (l.v === 3 ? null : l.to) || null;
  return t && (t.z || t.s) ? t : { fl: /2F/.test(l.zone || '') ? '2F' : (t && t.fl) || '1F', z: '', s: l.spot || '' };
}
export function oldTxt(l) {
  var t = oldLoc(l);
  return [t.fl, t.z, t.s && t.s !== t.z ? '· ' + t.s : ''].filter(Boolean).join(' ');
}
/* 같은 자리를 다르게 적은 글을 한 가지로: '로컬렉 세 번째 단 우측' = '로컬렉 3단 우측' */
const NUM = { 첫: 1, 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5 };
export function placeKey(t) {
  var z = nn(t.z),
    s = nn(t.s)
      .replace(/(다섯|첫|한|두|세|네)(?=번째|[,/])/g, (x) => NUM[x])
      .replace(/번째/g, '')
      .replace(/팬시존|리빙존|로컬렉존|로컬존|소담스테이지|로컬렉/g, '')
      .replace(/가운데|중간/g, '중앙')
      .replace(/[-:·()]/g, '');
  return [t.fl, z, s].join('|');
}
/* 최근 기록이 먼저 */
function newer(a, b) {
  return a.date < b.date ? 1 : a.date > b.date ? -1 : (b.at || 0) - (a.at || 0);
}
/* 기록마다 '아직 여기 있을 상품' = 그 뒤에 같은 상품이 다른 기록에 안 나온 것 → {기록 id: [상품]} */
export function stillHere(logs) {
  var seen = {},
    o = {};
  logs
    .slice()
    .sort(newer)
    .forEach(function (l) {
      var ch = l.v === 4 ? l.ch || [] : [{ b: l.brand, items: l.items }];
      o[l.id] = [];
      ch.forEach(function (c) {
        var it = c.items || [];
        it.forEach(function (x) {
          var k = c.b + '|' + (x.id || nn(x.n));
          if (!seen[k]) o[l.id].push(x);
        });
      });
      /* 뺀 기록·진열 정리도 '그 상품의 마지막 소식'이에요 */
      ch.forEach((c) => (c.items || []).forEach((x) => (seen[c.b + '|' + (x.id || nn(x.n))] = 1)));
    });
  return o;
}
/* 먼저 골라 둘 곳: 같은 자리로 적힌 기록을 이미 연결했으면 그 블록 · 아니면 같은 구역 이름에서 가장 많이 고른 구역 · 이름이 같은 구역
   {fl, fx, bl[], why 'same'|'zone'|''} */
export function suggest(logs, l, map) {
  var me = oldLoc(l),
    key = placeKey(me),
    L = logs
      .filter((x) => x.id !== l.id && linkState(x) === 'done' && x.to && x.to.bl)
      .sort((a, b) => b.lk.at - a.lk.at),
    same = me.s && L.filter((x) => placeKey(oldLoc(x)) === key)[0],
    bl = same ? same.to.bl.filter((id) => findBl(map, id)) : [],
    FX = [];
  if (bl.length) {
    var f = findBl(map, bl[0]);
    return { fl: f.fl, fx: f.fx.id, bl: bl, why: 'same' };
  }
  ['1F', '2F'].forEach((fl) => map.fl[fl].fx.forEach((fx) => fx.ob || FX.push({ fl: fl, fx: fx })));
  var cnt = {};
  if (me.z)
    L.filter((x) => oldLoc(x).fl === me.fl && nn(oldLoc(x).z) === nn(me.z)).forEach(
      (x) => (cnt[x.to.fx] = (cnt[x.to.fx] || 0) + 1),
    );
  var top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0],
    q = FX.filter((x) => (top ? x.fx.id === top : me.z && nn(x.fx.no) === nn(me.z)))[0];
  return q ? { fl: q.fl, fx: q.fx.id, bl: [], why: 'zone' } : { fl: me.fl || '1F', fx: '', bl: [], why: '' };
}

/* ── 상품이 있는 블록 ──
   DP 기록과 등록한 것(vmd/items)을 시간 순서로 따라가요. 연결 기록은 연결한 때의 소식으로 봐요. 자동 표시(lk.auto)면 그 뒤에 다른 기록으로 옮긴 상품은 빼요
   → {브랜드: {상품 열쇠: {x 상품, bl{블록 id: 1}, no 진열 안 함}}} */
const ik = (x) => x.id || nn(x.n);
export function itemKey(b, x) {
  return x.id || b + '|' + nn(x.n);
}
function locs(logs, reg) {
  var H = stillHere(logs.filter((l) => l.v !== 4)),
    at = {},
    RM = (reg && reg.m) || {},
    ev = logs
      /* 등록으로 이어진 기록(im)은 vmd/items 가 알아요 */
      .filter((l) => (l.v === 4 && !l.auto) || (l.v === 3 && !l.out && (!l.lk || (l.lk.here && !l.lk.im))))
      .map((l) => ({ l: l, t: l.lk ? l.lk.at : l.at || 0 }))
      .concat(Object.keys(RM).map((k) => ({ r: RM[k], t: RM[k].at || 0 })))
      .sort((a, b) => a.t - b.t),
    put = function (b, L, add, del, only) {
      var B = (at[b] = at[b] || {});
      (L || []).forEach(function (x) {
        var k = ik(x),
          o = B[k] || (B[k] = { x: x, bl: {} });
        o.x = x;
        o.no = false;
        if (only) o.bl = {};
        (del || []).forEach((id) => delete o.bl[id]);
        (add || []).forEach((id) => (o.bl[id] = 1));
      });
    };
  ev.forEach(function (e) {
    if (e.r) {
      var x = { n: e.r.n, b: '', id: e.r.id || '' };
      /* 브랜드 이름이 바뀌었거나 상품 번호 없이 적힌 예전 기록과 두 번 세지 않게 */
      Object.keys(at).forEach((b) => delete at[b][keyIn(at[b], x, b === e.r.b)]);
      put(e.r.b, [x], e.r.bl, null, true);
      at[e.r.b][ik(x)].no = !!e.r.no;
      return;
    }
    var l = e.l,
      bl = (s) => (s && s.bl) || [];
    if (l.lk) {
      var was = (l.lk.it0 || []).map(ik),
        on = (H[l.id] || []).map(ik);
      return put(
        l.brand,
        (l.items || []).filter((x) => !l.lk.auto || was.indexOf(ik(x)) < 0 || on.indexOf(ik(x)) >= 0),
        bl(l.to),
      );
    }
    if (l.v === 3) return put(l.brand, l.items, bl(l.to).concat(l.keep ? bl(l.from) : []), null, true);
    (l.ch || []).forEach(function (c) {
      if (c.k === 'out') put(c.b, c.items, bl(c.to), bl(l.loc));
      else put(c.b, c.items, bl(l.loc), c.k === 'in' ? bl(c.fr) : null);
    });
  });
  return at;
}
/* 그 브랜드 칸에서 이 상품의 열쇠 (번호가 같거나, 같은 브랜드에서 어느 한쪽에 번호가 없고 이름이 같은 것) */
function keyIn(B, x, same) {
  if (x.id && B[x.id]) return x.id;
  if (!same) return '';
  if (B[nn(x.n)] || x.id) return B[nn(x.n)] ? nn(x.n) : '';
  return Object.keys(B).filter((k) => nn(B[k].x.n) === nn(x.n))[0] || '';
}
/* 상품 하나의 {bl[블록 id], no} — 배치에 그 브랜드가 있는 블록만 */
function whereIs(A, place, b, x) {
  var PM = (place && place.m) || {},
    o = { bl: [], no: false };
  Object.keys(A).forEach(function (br) {
    var q = A[br][keyIn(A[br], x, br === b)];
    if (!q) return;
    if (q.no) o.no = true;
    Object.keys(q.bl).forEach((id) => (PM[br] || []).indexOf(id) >= 0 && o.bl.indexOf(id) < 0 && o.bl.push(id));
  });
  return o;
}
/* 블록 → 브랜드 → 상품 (배치에 있는 브랜드만) → {블록 id: {브랜드: [상품]}} */
export function itemsAt(logs, place, reg) {
  var PM = (place && place.m) || {},
    at = locs(logs, reg),
    o = {};
  Object.keys(at).forEach(function (b) {
    var on = {};
    (PM[b] || []).forEach((id) => (on[id] = 1));
    Object.keys(at[b]).forEach(function (k) {
      Object.keys(at[b][k].bl).forEach(function (id) {
        if (!on[id]) return;
        var q = (o[id] = o[id] || {});
        (q[b] = q[b] || []).push(at[b][k].x);
      });
    });
  });
  return o;
}
/* 매장 지도에 보일 지금 진열 = 판매 중단 상품은 뺌 (원제님 2026-12-31) · 등록한 위치는 그대로 남아서 판매를 다시 시작하면 원래 블록에 나와요
   at = itemsAt 결과 · inv = [{br, n, id, stop}] → {it{블록: {브랜드: [상품]}}, bb{블록: [브랜드]}, place{m} vmd/place 모양}
   지도·위치 분석·밤마다 남기는 하루 배치가 모두 이것을 써요 (중단된 상품만 있는 곳까지 나눠 세지 않게)
   브랜드는 그 블록의 상품이 모두 중단됐거나, 상품 등록 없이 브랜드만 있는데 브랜드의 상품이 모두 중단됐으면 뺌 · 적재 블록은 그대로(남은 재고 위치) */
export function liveAt(at, map, place, inv) {
  var on = {},
    off = {},
    it = {},
    bb = byBlock(place);
  inv.forEach(function (x) {
    var o = x.stop ? off : on;
    o[itemKey(x.br, x)] = o[x.br + '|' + nn(x.n)] = o['b|' + x.br] = 1;
  });
  var has = (o, b, x) => o[itemKey(b, x)] || (!(x.id && (on[x.id] || off[x.id])) && o[b + '|' + nn(x.n)]),
    dead = (b, x) => has(off, b, x) && !has(on, b, x);
  Object.keys(bb).forEach(function (id) {
    var A = at[id] || {},
      f = findBl(map, id);
    it[id] = {};
    bb[id] = bb[id].filter(function (b) {
      var L = (A[b] || []).filter((x) => !dead(b, x));
      if (L.length) it[id][b] = L;
      if (L.length || (f && f.bl.t === 'st')) return true;
      return !(A[b] || []).length && !(off['b|' + b] && !on['b|' + b]);
    });
  });
  var m = {};
  Object.keys(bb).forEach((id) => bb[id].forEach((b) => (m[b] = m[b] || []).push(id)));
  return { it: it, bb: bb, place: { m: m } };
}
/* 품절인가 → 찾는 함수 (브랜드, 상품 | null = 브랜드만 등록한 블록은 그 브랜드 상품이 모두) · inv = liveAt 과 같은 것 + out */
export function outAt(inv) {
  var I = {},
    B = {};
  inv.forEach(function (x) {
    if (x.stop) return;
    I[itemKey(x.br, x)] = I[x.br + '|' + nn(x.n)] = !!x.out;
    B[x.br] = B[x.br] !== false && !!x.out;
  });
  return (b, x) => (x ? !!(I[itemKey(b, x)] ?? I[b + '|' + nn(x.n)]) : !!B[b]);
}
/* 상품마다 마지막으로 적힌 기록 → 찾는 함수 (브랜드, 상품) → 기록|null · 상품을 안 적은 기록은 (브랜드, null) = 그 브랜드의 마지막 기록일 때만 */
export function lastRec(logs) {
  var I = {},
    BR = {},
    n = 0,
    set = (k, l) => I[k] || (I[k] = { l: l, i: n });
  logs
    .slice()
    .sort(newer)
    .forEach(function (l) {
      n++;
      (l.v === 4 ? l.ch || [] : [{ b: l.brand, items: l.items }]).forEach(function (c) {
        if (c.b && !BR[c.b]) BR[c.b] = l;
        (c.items || []).forEach(function (x) {
          if (x.id) set(x.id, l);
          set((c.b || '') + '|' + nn(x.n), l);
        });
      });
    });
  return function (b, x) {
    if (!x) return BR[b] && BR[b].v !== 4 && !(BR[b].items || []).length ? BR[b] : null;
    var f = [I[x.id], I[b + '|' + nn(x.n)]].filter(Boolean).sort((p, q) => p.i - q.i)[0];
    return f ? f.l : null;
  };
}
/* 이 상품들의 가장 최근 진열 사진 (원제님 2026-12-31) · logs = 갤러리 사진과 예전 DP 기록 · 상품이 적힌 것과 브랜드만 적힌 것 중 최근 · 제외한 기록은 뺌
   → 찾는 함수 ({브랜드: [상품]}) → [기록] 최근 순 */
export function lastPhoto(logs) {
  var P = logs.filter((l) => (l.af || [])[0] && !l.out).sort(newer);
  return function (by) {
    var ids = {};
    Object.keys(by).forEach((b) =>
      by[b].forEach(function (x) {
        var l = P.find((q) =>
          (q.v === 4 ? q.ch || [] : [{ b: q.brand, items: q.items }]).some(function (c) {
            var it = c.items || [];
            return (
              c.k !== 'out' &&
              ((c.b === b && !it.length) ||
                it.some((y) => (y.id && y.id === x.id) || (c.b === b && nn(y.n) === nn(x.n))))
            );
          }),
        );
        if (l) ids[l.id] = 1;
      }),
    );
    return P.filter((l) => ids[l.id]);
  };
}
/* 사진 없는 상품 (원제님 2026-12-31 · 갤러리 팀이 보는 목록): 블록에 등록된 상품 중 사진이 한 번도 없거나, 위치를 옮긴 뒤 새 사진이 없는 것
   L = regList 결과 · 브랜드만 적은 사진은 그 브랜드 상품 모두의 사진으로 봐요 · 옮긴 날 올린 사진은 새 사진 → [{r, mv 옮긴 날 | ''}] */
export function noPhoto(photos, logs, L) {
  var ph = {},
    mv = {},
    see = function (o, b, items, d) {
      (items.length ? items.flatMap((x) => [x.id, b + '|' + nn(x.n)]) : ['b|' + b]).forEach(function (k) {
        if (k && !(o[k] >= d)) o[k] = d;
      });
    },
    at = (o, x) => [o[x.id], o[x.br + '|' + nn(x.n)], o['b|' + x.br]].reduce((a, d) => (d && d > a ? d : a), '');
  photos.forEach(function (l) {
    if ((l.af || [])[0] && !l.out)
      (l.v === 4 ? l.ch || [] : [{ b: l.brand, items: l.items }]).forEach(
        (c) => c.k !== 'out' && see(ph, c.b, c.items || [], l.date),
      );
  });
  logs.forEach(function (l) {
    if (l.v === 4) (l.ch || []).forEach((c) => (c.k === 'in' ? c.fr : c.to) && see(mv, c.b, c.items || [], l.date));
    else if (l.v === 3 && !l.lk && !l.out && l.from && l.to) see(mv, l.brand, l.items || [], l.date);
  });
  return L.filter((r) => r.bl.length)
    .map(function (r) {
      var p = at(ph, r.x),
        m = at(mv, r.x);
      return !p ? { r: r, mv: '' } : m > p ? { r: r, mv: m } : null;
    })
    .filter(Boolean);
}
/* 상품마다 지금 상태 [{x(매장 상품), bl[블록 id], no 진열 안 함, l 마지막 기록이 플라노그램 전 기록이면 그 기록}] */
export function regList(items, logs, place, reg) {
  var A = locs(logs, reg),
    last = lastRec(logs),
    RM = (reg && reg.m) || {};
  return items.map(function (x) {
    var w = whereIs(A, place, x.br, x),
      l = last(x.br, x);
    return {
      x: x,
      bl: w.bl,
      no: !w.bl.length && (w.no || !!(l && l.lk && l.lk.no && !RM[itemKey(x.br, x)])),
      l: l && linkable(l) ? l : null,
    };
  });
}

/* ── 저장할 값 ── */
/* 이 상품들을 바꾸면 같이 고칠 기록 (플라노그램 전 기록만) */
export function recsOf(logs, L) {
  var last = lastRec(logs),
    o = {};
  L.forEach((c) => [last(c.b, c.x), last(c.b, null)].forEach((l) => l && linkable(l) && (o[l.id] = 1)));
  return Object.keys(o);
}
/* ── 이동 기록 ──
   처음 등록한 날(f)의 변경은 등록·정정으로 보고 세지 않아요. 다음 날부터는 그날 바뀌기 전 블록(p)과 비교해서 '빠진 블록과 새 블록이 모두 있으면' 이동
   새 블록 추가와 기존 블록 해제를 다른 날에 해도, 순서가 반대여도 이어서 봐요 · 같은 날 되돌리면 없던 일 */
const dayOf = (t) => new Date(t + 9 * 36e5).toISOString().slice(0, 10);
const out = (r) => (r.p ? r.p.bl.filter((id) => r.bl.indexOf(id) < 0) : []);
const into = (r) => (r.p ? r.bl.filter((id) => r.p.bl.indexOf(id) < 0) : []);
const moved = (r) => !!(out(r).length && into(r).length);
function hist(old, bl, d) {
  var f = old && (old.f || (old.bl.length ? dayOf(old.at) : ''));
  if (!f) return bl.length ? { f: d } : {};
  if (f === d) return { f: f };
  return { f: f, p: { d: d, bl: old.p && (old.p.d === d || !moved(old)) ? old.p.bl : old.bl } };
}
export function moveId(b, t) {
  return 'mv-' + dayOf(t) + '-' + b.replace(/\//g, '_');
}
/* 이번에 바꾼 브랜드의 오늘 이동 → [{id 기록 id, doc 이동 기록|null 이동 없음}] · 하루에 브랜드마다 한 건 */
function movesOf(map, M, R, all, by, at) {
  var d = dayOf(at),
    show = placeIndex(map, { m: M }).show,
    seen = {};
  return all
    .map((c) => c.b)
    .filter((b) => !seen[b] && (seen[b] = 1))
    .map(function (b) {
      var fr = [],
        to = [],
        items = [];
      Object.keys(R).forEach(function (k) {
        var r = R[k];
        if (r.b !== b || !r.p || r.p.d !== d || !moved(r)) return;
        items.push({ n: r.n, b: '', id: r.id || '' });
        out(r).forEach((id) => fr.indexOf(id) < 0 && fr.push(id));
        into(r).forEach((id) => to.indexOf(id) < 0 && to.push(id));
      });
      var F = snapOf(map, fr),
        T = snapOf(map, to),
        pl = show[b] || {};
      return {
        id: moveId(b, at),
        doc:
          F && T
            ? {
                v: 4,
                auto: true,
                date: d,
                loc: T,
                ch: [
                  {
                    b: b,
                    k: 'in',
                    items: items,
                    fr: F,
                    to: null,
                    pl: Object.keys(pl).map((id) => ({ fx: id, fl: pl[id].fl, name: pl[id].name })),
                  },
                ],
                by: by,
                at: at,
              }
            : null,
      };
    });
}
/* 블록 하나의 상품 바꾸기 → {m 새 배치, reg 새 vmd/items m, recs{기록 id: 덮을 값(off 면 lk 를 지움)}, mv 이동 기록(movesOf)}
   p {bl 블록 id, add[{b, x}], del[{b, x}], drop[브랜드] 상품 없이 브랜드만 있던 것, no[{b, x}] 진열 안 함, back[{b, x}] 다시 미등록} · 바뀐 것만 더하고 빼서 두 사람이 같이 해도 덮지 않아요 */
export function regSave(map, place, reg, logs, p, by, at) {
  var M = {},
    R = Object.assign({}, (reg && reg.m) || {}),
    A = locs(logs, reg),
    PM = (place && place.m) || {},
    all = (p.add || []).concat(p.del || [], p.no || [], p.back || []);
  Object.keys(PM).forEach((b) => (M[b] = PM[b].slice()));
  var put = function (c, bl, no) {
      var k = itemKey(c.b, c.x);
      R[k] = Object.assign(
        { b: c.b, n: c.x.n, id: c.x.id || '', bl: bl, at: at, by: by },
        hist(R[k], bl, dayOf(at)),
        no ? { no: true } : {},
      );
    },
    cur = (c) => whereIs(A, place, c.b, c.x).bl.filter((id) => findBl(map, id)),
    on = (b, id) => (M[b] = M[b] || []).indexOf(id) < 0 && M[b].push(id);
  (p.add || []).forEach(function (c) {
    var L = cur(c);
    if (L.indexOf(p.bl) < 0) L.push(p.bl);
    put(c, L);
    L.forEach((id) => on(c.b, id));
  });
  (p.del || []).forEach((c) =>
    put(
      c,
      cur(c).filter((id) => id !== p.bl),
    ),
  );
  (p.no || []).forEach((c) => put(c, [], true));
  (p.back || []).forEach((c) => put(c, []));
  /* 이어 줄 기록: 예전 방식으로 연결한 기록이면 그 안의 다른 상품 위치도 같이 옮겨 적어요 */
  var last = lastRec(logs),
    ids = recsOf(logs, all),
    L = logs.filter((l) => ids.indexOf(l.id) >= 0);
  L.forEach(function (l) {
    if (l.lk && !l.lk.im && !l.lk.no)
      (l.items || []).forEach(function (x) {
        var k = itemKey(l.brand, x);
        if (R[k] || last(l.brand, x) !== l) return;
        var w = whereIs(A, place, l.brand, x).bl;
        if (w.length) put({ b: l.brand, x: x }, w);
      });
  });
  /* 블록에서 상품이 모두 빠진 브랜드는 배치에서도 뺌 */
  var gone = {};
  (p.drop || []).forEach((b) => (gone[b] = [p.bl]));
  (p.del || []).concat(p.no || []).forEach((c) => (gone[c.b] = (gone[c.b] || []).concat(p.bl ? [p.bl] : cur(c))));
  var now = itemsAt(logs, { m: M }, { m: R });
  Object.keys(gone).forEach(function (b) {
    M[b] = (M[b] || []).filter((id) => gone[b].indexOf(id) < 0 || (now[id] || {})[b]);
    if (!M[b].length) delete M[b];
  });
  var A2 = locs(logs, { m: R }),
    recs = {};
  L.forEach((l) => (recs[l.id] = relink(map, { m: M }, A2, last, logs, l, by, at, R)));
  return { m: M, reg: R, recs: recs, mv: movesOf(map, M, R, all, by, at) };
}
/* 플라노그램 전 기록에 상품들의 위치를 적기 · 위치를 아는 상품이 없으면 원래 기록으로 */
function relink(map, place, A, last, logs, l, by, at, R) {
  var lk0 = l.lk && !l.lk.no ? l.lk : null,
    b = l.brand,
    im = {},
    nx = [],
    ids = [],
    add = function (k, L) {
      var S = snapOf(map, L);
      if (!S) return;
      S.bl.forEach(function (id) {
        var f = findBl(map, id).fx.id;
        im[k] = im[k] || [];
        if (im[k].indexOf(f) < 0) im[k].push(f);
        if (ids.indexOf(id) < 0) ids.push(id);
      });
    },
    /* 그 뒤에 옮긴 상품 = 이 기록엔 그때 위치를 그대로 둬요 (없으면 false) */
    keep = function (k) {
      var L = lk0 && lk0.im && lk0.im[k];
      if (!L) return false;
      add(
        k,
        l.to.bl.filter((id) => findBl(map, id) && L.indexOf(findBl(map, id).fx.id) >= 0),
      );
      return true;
    },
    gone = (x) =>
      Object.keys(R).some(function (k) {
        var r = R[k];
        return (x ? r.b === b && (x.id ? r.id === x.id : nn(r.n) === nn(x.n)) : r.b === b) && out(r).length;
      });
  if ((l.items || []).length)
    l.items.forEach(function (x) {
      if ((last(b, x) !== l || gone(x)) && (keep(ik(x)) || last(b, x) !== l)) return;
      var w = whereIs(A, place, b, x);
      if (w.no) nx.push(ik(x));
      else add(ik(x), w.bl);
    });
  else if (!gone() || !keep('*')) add('*', (place.m || {})[b] || []);
  var f0 = lk0 ? lk0.from0 : l.from || null,
    k = f0 && f0.s ? placeKey(f0) : '',
    fr =
      k &&
      logs.filter((x) => x.id !== l.id && linkState(x) === 'done' && x.to && x.to.bl && placeKey(oldLoc(x)) === k)[0],
    to = snapOf(map, ids),
    v0 = lk0 ? lk0.v0 : l.v || 1,
    to0 = lk0 ? lk0.to0 : l.to || null;
  if (!to && !nx.length)
    return lk0 ? { v: v0, to: to0, from: f0, updatedAt: at, off: true } : { updatedAt: at, off: true };
  return {
    v: to ? 3 : v0,
    to: to || to0,
    from: to ? (fr ? fr.to : null) : f0,
    keep: false,
    lk: {
      by: by,
      at: at,
      v0: v0,
      to0: lk0 ? to0 : oldLoc(l),
      from0: f0,
      it0: lk0 ? lk0.it0 : l.items || [],
      b0: lk0 ? lk0.b0 : b || '',
      here: true,
      auto: true,
      im: im,
      nx: nx,
    },
    updatedAt: at,
  };
}

/* ── 날마다 브랜드가 있던 구역 (vmdrules 가 하루 배치가 없는 날에 써요) ──
   한 브랜드의 상품이 여러 위치에 나뉘어 있을 수 있어서 상품마다 따라가요. 위치를 모르는(아직 연결 안 한) 상품이 하나라도 있으면 그날은 모름(null)
   evs = 한 브랜드의 기록(dpEvents) 날짜 순 → [{date, fx[구역 id]|null}] */
export function trackBrand(evs) {
  var at = {} /* 상품 → {fx{구역: 1|2(사람이 지금도 있다고 체크 · 예전 방식)}, un 모름} */,
    full = null /* v4 = 그때 그 브랜드의 위치 모두 */,
    out = [];
  evs.forEach(function (l) {
    if (l.v === 4) {
      if (l.k !== 'stay' && !(l.rem && !l.to)) ((full = l.pl.map((x) => x.fx)), (at = {}));
    } else {
      if (full) full = null;
      var it = (l.items || []).length ? l.items : [{ n: '*' }];
      if (it[0].n === '*') at = {};
      it.forEach(function (x) {
        var k = x.id || nn(x.n),
          o = at[k],
          fx = {},
          im = l.lk && l.lk.im; /* 상품마다 등록한 기록 */
        if (l.out || (im && l.lk.nx.indexOf(k) >= 0)) return void delete at[k];
        if (im) {
          (im[k] || []).forEach((id) => (fx[id] = 1));
          return void (at[k] = { fx: fx, un: !im[k] });
        }
        if (o) Object.keys(o.fx).forEach((id) => o.fx[id] === 2 && (fx[id] = 2));
        if (l.v === 3 && l.to && l.to.fx) fx[l.to.fx] = l.lk && l.lk.here && !l.lk.auto ? 2 : 1;
        if (l.v === 3 && l.keep && l.from && l.from.fx) fx[l.from.fx] = fx[l.from.fx] || 1;
        at[k] = { fx: fx, un: !(l.v === 3 && l.to && l.to.fx) };
      });
    }
    var S = {},
      K = Object.keys(at),
      un = K.some((k) => at[k].un);
    K.forEach((k) => Object.keys(at[k].fx).forEach((id) => (S[id] = 1)));
    out.push({ date: l.date, fx: full || (un ? null : Object.keys(S)) });
  });
  return out;
}
