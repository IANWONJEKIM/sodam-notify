/* 🔗 이전 DP 기록 ↔ 플라노그램 블록 (원제님 2026-12-29) — 화면 web/src/vmdlink.js · 테스트 tests/vmdlink.test.js
   플라노그램이 생기기 전 기록(v1·v2)은 위치가 글('로컬렉 3단 좌측')이라 지도와 이어지지 않아요 → 담당자가 하나씩 보며 블록을 골라요.
   연결한 기록은 v3 모양(to = 블록 사본)이 되고, 원래 값은 lk 에 남아서 언제든 해제할 수 있어요.
   lk {by, at, v0 원래 버전, to0·from0 원래 위치 글, it0 원래 상품, b0 원래 브랜드, here 지금도 여기 있음, pl[이 기록 때문에 배치에 넣은 블록 id]}
   lk {by, at, no: true} = 지금 지도에 없는 위치 (기록은 v1·v2 그대로) */
import { findBl, snapOf } from './vmdmaprules.js';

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
/* 할 일 목록 {now 지금 진열, old 지난 기록(블록을 연결하지 않기로 · 원제님 2026-12-29), done 연결함·없는 위치} — 같은 자리끼리 이어서 나오게 */
export function linkQueue(logs, live) {
  var H = stillHere(logs),
    Q = { now: [], old: [], done: [], here: H };
  /* 판매 중단 상품은 지금 진열로 안 봐요 (live(상품) = 매장이 챙기는 상품) */
  if (live) Object.keys(H).forEach((id) => (H[id] = H[id].filter(live)));
  /* 상품을 안 적은 기록은 그 브랜드의 마지막 기록일 때만 지금 진열 */
  var last = {};
  logs
    .slice()
    .sort(newer)
    .forEach((l) => (l.v === 4 ? (l.ch || []).map((c) => c.b) : [l.brand]).forEach((b) => (last[b] = last[b] || l.id)));
  logs.forEach(function (l) {
    var s = linkState(l),
      now = (l.items || []).length ? H[l.id].length : l.brand && last[l.brand] === l.id;
    if (s === 'todo') Q[now ? 'now' : 'old'].push(l);
    else if (s) Q.done.push(l);
  });
  var by = (a, b) => {
    var x = oldLoc(a),
      y = oldLoc(b);
    return (
      String(x.fl).localeCompare(y.fl) ||
      String(x.z).localeCompare(y.z, 'ko') ||
      placeKey(x).localeCompare(placeKey(y), 'ko', { numeric: true }) ||
      newer(a, b)
    );
  };
  Q.now.sort(by);
  Q.old.sort(by);
  Q.done.sort((a, b) => (b.lk.at || 0) - (a.lk.at || 0));
  return Q;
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

/* ── 저장할 값 ── */
/* 이 기록이 배치에 넣었던 블록을 뺌 — 같은 브랜드의 다른 연결 기록이 넣은 블록은 남겨요 */
function ownedBy(brand, l, others) {
  var o = {};
  others.forEach(function (x) {
    if (x.id !== l.id && x.brand === brand && x.lk) (x.lk.pl || []).forEach((id) => (o[id] = 1));
  });
  return o;
}
function dropMine(place, l, others) {
  var M = Object.assign({}, (place && place.m) || {}),
    mine = (l.lk && l.lk.pl) || [],
    keep = ownedBy(l.brand, l, others);
  if (!mine.length) return M;
  var L = (M[l.brand] || []).filter((id) => mine.indexOf(id) < 0 || keep[id]);
  if (L.length) M[l.brand] = L;
  else delete M[l.brand];
  return M;
}
/* 블록 연결 → {rec 기록에 덮을 값, m 새 배치}. l = 저장된 기록, p {bl[], items, here 지도에도 표시, auto 앱이 정함, brand 브랜드 없는 기록이면 고른 것}, others = 다른 기록들 */
export function linkSave(map, place, l, p, others, by, at) {
  var to = snapOf(map, p.bl);
  if (!to) return null;
  var lk0 = l.lk && !l.lk.no ? l.lk : null,
    b = p.brand || l.brand,
    M = dropMine(place, l, others),
    had = M[b] || [],
    own = ownedBy(b, l, others),
    add = p.here ? to.bl.filter((id) => had.indexOf(id) < 0) : [],
    /* 다른 연결 기록이 넣은 블록이면 함께 가짐 (한쪽을 해제해도 남게) · 사람이 직접 넣은 블록은 해제해도 그대로 */
    pl = p.here ? to.bl.filter((id) => add.indexOf(id) >= 0 || own[id]) : [];
  if (add.length) M[b] = had.concat(add);
  /* 이전 위치도 같은 글로 연결한 기록이 있으면 이어 줌 */
  var f0 = lk0 ? lk0.from0 : l.from || null,
    k = f0 && f0.s ? placeKey(f0) : '',
    fr = k && others.filter((x) => linkState(x) === 'done' && placeKey(oldLoc(x)) === k)[0];
  return {
    m: M,
    rec: {
      v: 3,
      brand: b,
      to: to,
      from: fr ? fr.to : null,
      keep: false,
      items: p.items,
      lk: {
        by: by,
        at: at,
        v0: lk0 ? lk0.v0 : l.v || 1,
        to0: oldLoc(l),
        from0: f0,
        it0: lk0 ? lk0.it0 : l.items || [],
        b0: lk0 ? lk0.b0 : l.brand || '',
        here: !!p.here,
        ...(p.auto ? { auto: true } : {}),
        pl: pl,
      },
      updatedAt: at,
    },
  };
}
/* 연결 해제 → 원래 기록으로 · 이 기록이 넣은 배치도 뺌. 원래 lk 칸은 지워야 해요(del) */
export function linkUndo(place, l, others, at) {
  if (!l.lk) return null;
  if (l.lk.no) return { m: null, rec: { updatedAt: at } };
  return {
    m: dropMine(place, l, others),
    rec: { v: l.lk.v0, brand: l.lk.b0, to: l.lk.to0, from: l.lk.from0 || null, items: l.lk.it0 || [], updatedAt: at },
  };
}

/* ── 블록 → 브랜드 → 상품 ── DP 기록으로 아는 만큼 (배치에 있는 브랜드만)
   연결 기록은 지도에 표시한 것만, 연결한 때의 소식으로 봐요. 자동 표시(lk.auto)면 그 뒤에 다른 기록으로 옮긴 상품은 빼요 → {블록 id: {브랜드: [상품]}} */
export function itemsAt(logs, place) {
  var PM = (place && place.m) || {},
    H = stillHere(logs.filter((l) => l.v !== 4)),
    key = (x) => x.id || nn(x.n),
    at = {} /* 브랜드 → 상품 열쇠 → {x 상품, bl{블록 id}} */,
    ev = logs
      .filter((l) => l.v === 4 || (l.v === 3 && !l.out && (!l.lk || l.lk.here)))
      .map((l) => ({ l: l, t: l.lk ? l.lk.at : l.at || 0 }))
      .sort((a, b) => a.t - b.t),
    put = function (b, L, add, del, only) {
      var B = (at[b] = at[b] || {});
      (L || []).forEach(function (x) {
        var k = x.id || nn(x.n),
          o = B[k] || (B[k] = { x: x, bl: {} });
        o.x = x;
        if (only) o.bl = {};
        (del || []).forEach((id) => delete o.bl[id]);
        (add || []).forEach((id) => (o.bl[id] = 1));
      });
    };
  ev.forEach(function (e) {
    var l = e.l,
      bl = (s) => (s && s.bl) || [];
    if (l.lk) {
      var was = (l.lk.it0 || []).map(key),
        on = (H[l.id] || []).map(key);
      return put(
        l.brand,
        (l.items || []).filter((x) => !l.lk.auto || was.indexOf(key(x)) < 0 || on.indexOf(key(x)) >= 0),
        bl(l.to),
      );
    }
    if (l.v === 3) return put(l.brand, l.items, bl(l.to).concat(l.keep ? bl(l.from) : []), null, true);
    (l.ch || []).forEach(function (c) {
      if (c.k === 'out') put(c.b, c.items, bl(c.to), bl(l.loc));
      else put(c.b, c.items, bl(l.loc), c.k === 'in' ? bl(c.fr) : null);
    });
  });
  var o = {};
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
          fx = {};
        if (l.out) return void delete at[k];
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
