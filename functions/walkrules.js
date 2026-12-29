/* 👣 고객 동선 기록 계산 (원제님 2026-12-29) — 화면 web/src/walk.js(OPS 기록)·boardwalk.js(BOARD 고객 분석)·vmd.js(VMD 발길) · 테스트 tests/walk.test.js · 다른 파일을 가져오지 않아요
   walk/{id} {v:1, date 'YYYY-MM-DD', start, end (ms), party 1~4(4 = 4명 이상), fr 외국인, st 유모차, pet 반려동물,
     out 'buy' 상품 들고 | 'none' 빈손 | 'unk' 모름 | 'lost' 손님을 놓침(그때까지의 길만),
     ev[{t, at(ms), z?, b?}] 누른 그대로, z{구역 id: {n 이름, fl}} 그때 이름, by, at}
   ev.t = 'in' 입장(1층) · 'z' 구역에 멈춤 · 'off' 해제(그 밖의 곳) · 'up' 2층으로 · 'dn' 1층으로(b true = 상품 들고)
   머문 시간·지나온 길은 저장하지 않고 늘 ev 로 계산해요. 한 브랜드가 여러 구역에 있을 수 있어서 구역만 기록하고 브랜드는 적지 않아요 */

/* 손이 떨려 두 번 눌린 것: 같은 구역·층 이동 직후 이만큼은 무시 */
export const DOUBLE = 400;
/* 이만큼 아무것도 안 누른 기록은 '끝내지 않은 기록'으로 물어봐요 */
export const STALE = 60 * 60 * 1000;
export const MAX_EV = 400;
export const OUT = { buy: '상품 구매', none: '빈손', unk: '모름', lost: '놓침' };

/* 손님이 멈출 수 있는 칸: 진열대 모두 + 이름 있는 구조물(계산대·포토존…), 기둥·벽·창고 등은 뺌 */
export function canStop(fx) {
  return !fx.ob || (!!fx.no && !/^(기둥|벽|창고|계단|입구|출구|출입구|엘리베이터|화장실)/.test(fx.no));
}
export function newWalk(p, now) {
  return { party: p.party, fr: !!p.fr, st: !!p.st, pet: !!p.pet, z: {}, ev: [{ t: 'in', at: now }] };
}
/* 지금: {fl 층, cur 멈춘 구역 id | '', since 그때부터(ms)} */
export function nowAt(w) {
  var s = { fl: '1F', cur: '', since: w.ev[0].at };
  w.ev.forEach(function (e) {
    s.since = e.at;
    s.cur = e.t === 'z' ? e.z : '';
    if (e.t === 'up') s.fl = '2F';
    if (e.t === 'dn') s.fl = '1F';
  });
  return s;
}
function push(w, e) {
  var l = w.ev[w.ev.length - 1];
  if (w.ev.length >= MAX_EV) return false;
  if (e.at - l.at < DOUBLE && (l.t === 'up' || l.t === 'dn' || (l.z && l.z === e.z))) return false;
  w.ev.push(e);
  return true;
}
/* 구역 누르기: 다른 구역이면 거기로, 지금 구역이면 해제 → 바뀌었으면 true */
export function tapZone(w, fx, fl, now) {
  var s = nowAt(w);
  if (s.fl !== fl) return false;
  if (!push(w, { t: s.cur === fx.id ? 'off' : 'z', at: now, z: fx.id })) return false;
  w.z[fx.id] = { n: fx.no, fl: fl };
  return true;
}
export function goFloor(w, b, now) {
  var up = nowAt(w).fl === '1F';
  return push(w, up ? { t: 'up', at: now } : { t: 'dn', at: now, b: !!b });
}
/* 마지막 취소 (입장만 남으면 false = 더 취소할 것이 없음) */
export function undo(w) {
  if (w.ev.length < 2) return false;
  w.ev.pop();
  return true;
}
/* 멈춘 곳 차례대로 [{t:'z', z, n, fl, s, ms}] · 층 이동은 {t:'up'|'dn', b, s} · 아직 안 끝났으면 ms = null */
export function steps(w, end) {
  var o = [];
  w.ev.forEach(function (e, i) {
    var nx = w.ev[i + 1],
      to = nx ? nx.at : end || 0;
    if (e.t === 'z') {
      var z = w.z[e.z] || {};
      o.push({ t: 'z', z: e.z, n: z.n || '?', fl: z.fl || '', s: e.at, ms: to ? Math.max(0, to - e.at) : null });
    } else if (e.t === 'up' || e.t === 'dn') o.push({ t: e.t, b: !!e.b, s: e.at });
  });
  return o;
}
/* 구역마다 멈춘 횟수 (지도 숫자) */
export function visits(w) {
  var o = {};
  w.ev.forEach((e) => e.t === 'z' && (o[e.z] = (o[e.z] || 0) + 1));
  return o;
}
/* 저장할 문서 · date = 매장 날짜(부르는 쪽이 넘김) */
export function walkDoc(w, out, end, date, by) {
  var last = w.ev[w.ev.length - 1].at,
    used = {};
  w.ev.forEach((e) => e.z && w.z[e.z] && (used[e.z] = w.z[e.z]));
  return {
    v: 1,
    date: date,
    start: w.ev[0].at,
    end: Math.max(end, last),
    party: w.party,
    fr: w.fr,
    st: w.st,
    pet: w.pet,
    out: out,
    ev: w.ev,
    z: used,
    by: by,
    at: Math.max(end, last),
  };
}
export function isStale(w, now) {
  return now - w.ev[w.ev.length - 1].at > STALE;
}
export function dur(ms) {
  var s = Math.max(0, Math.round(ms / 1000)),
    m = Math.floor(s / 60);
  return m ? m + '분' + (s % 60 ? ' ' + (s % 60) + '초' : '') : s + '초';
}
export function whoTxt(w) {
  return [w.party >= 4 ? '4명 이상' : w.party + '명', w.fr && '외국인', w.st && '유모차', w.pet && '반려동물']
    .filter(Boolean)
    .join(' · ');
}

/* ── 모아 보기 (BOARD 고객 분석 · VMD 발길) ── */
/* 이만큼은 모여야 구역끼리 비교해요 */
export const WMIN = 30;
function mid(L) {
  var a = L.slice().sort((x, y) => x - y),
    n = a.length;
  return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null;
}
/* 지금 지도에서 멈출 수 있는 곳 [{id, n, fl, ob}] */
export function stopsOf(map) {
  var o = [];
  Object.keys((map && map.fl) || {}).forEach((f) =>
    map.fl[f].fx.forEach((x) => canStop(x) && o.push({ id: x.id, n: x.no, fl: f, ob: !!x.ob })),
  );
  return o;
}
/* L 기록들 · Z = stopsOf(지금 지도). '놓침'은 끝을 몰라서 빼요
   비율은 모두 '팀' 기준: 구역 = 그 층에 간 팀 중 한 번이라도 멈춘 팀 · 시간은 중앙값(끝내기를 잊은 기록 하나에 흔들리지 않게)
   lv = 같은 층 진열대 평균보다 많이(hi)·적게(lo) 멈춤, WMIN 팀이 안 되거나 우연일 수 있는 차이면 '' */
export function walkAgg(L, Z) {
  var G = L.filter((w) => w.out !== 'lost'),
    M = {},
    E = {},
    fl = { '1F': G.length, '2F': 0 },
    buy = 0,
    none = 0;
  Z.forEach((z) => (M[z.id] = { id: z.id, n: z.n, fl: z.fl, ob: z.ob, t: 0, d: [] }));
  G.forEach(function (w) {
    var S = steps(w, w.end),
      T = {},
      R = {},
      p = 'in';
    if (w.out === 'buy') buy++;
    if (w.out === 'none') none++;
    if (S.some((s) => s.t === 'up')) fl['2F']++;
    S.forEach(function (s) {
      if (s.t !== 'z') return;
      /* 지금 지도에 없는 구역은 그때 이름으로 모아요 */
      var k = M[s.z] && !M[s.z].gone ? s.z : 'x|' + s.fl + '|' + s.n;
      if (!M[k]) M[k] = { id: k, n: s.n, fl: s.fl, gone: true, t: 0, d: [] };
      T[k] = (T[k] || 0) + s.ms;
      if (p !== k) R[p + '>' + k] = [p, k];
      p = k;
    });
    Object.keys(T).forEach(function (k) {
      M[k].t++;
      M[k].d.push(T[k]);
    });
    Object.keys(R).forEach((k) => (E[k] = E[k] || { a: R[k][0], b: R[k][1], n: 0 }).n++);
  });
  var zs = Object.keys(M).map(function (k) {
    var z = M[k],
      N = fl[z.fl] || 0;
    return {
      id: z.id,
      n: z.n,
      fl: z.fl,
      ob: z.ob,
      gone: z.gone,
      t: z.t,
      N: N,
      r: N ? z.t / N : null,
      ms: mid(z.d),
      lv: '',
    };
  });
  var avg = {};
  Object.keys(fl).forEach(function (f) {
    var A = zs.filter((z) => z.fl === f && !z.ob && !z.gone),
      N = fl[f],
      m = A.length && N ? A.reduce((a, z) => a + z.t, 0) / A.length / N : 0;
    avg[f] = m;
    if (N < WMIN || !m) return;
    A.forEach(function (z) {
      var sure = Math.abs(z.t - N * m) >= 1.64 * Math.sqrt(N * m * (1 - m));
      z.lv = !sure ? 'mid' : z.r >= m * 1.3 ? 'hi' : z.r <= m * 0.7 ? 'lo' : 'mid';
    });
  });
  var nm = (k) => (k === 'in' ? null : { n: M[k].n, fl: M[k].fl });
  return {
    n: G.length,
    lost: L.length - G.length,
    ppl: G.reduce((a, w) => a + w.party, 0),
    ms: mid(G.map((w) => w.end - w.start)),
    fl: fl,
    up: G.length ? fl['2F'] / G.length : null,
    buy: buy,
    none: none,
    empty: buy + none ? none / (buy + none) : null,
    avg: avg,
    zs: zs.sort((a, b) => b.t - a.t || (b.ms || 0) - (a.ms || 0) || (a.n < b.n ? -1 : 1)),
    paths: Object.keys(E)
      .map((k) => ({ a: nm(E[k].a), b: nm(E[k].b), n: E[k].n }))
      .filter((e) => e.n > 1)
      .sort((x, y) => y.n - x.n),
  };
}
/* 비교하기(BOARD) 차이 줄 A − B */
export function walkDiff(X, Y) {
  return [
    ['관찰', '팀', (w) => w.n],
    ['머문 시간', 'ms', (w) => w.ms],
    ['2층 방문', '%', (w) => w.up],
    ['빈손', '%', (w) => w.empty, -1],
  ].map(function (r) {
    var a = r[2](X),
      b = r[2](Y),
      ok = a != null && b != null;
    return { k: r[0], u: r[1], dir: r[3] || 1, a: a, b: b, d: ok ? a - b : null, p: null };
  });
}
/* VMD 인사이트: 많이 멈추는데 판매는 적은 구역. 발길은 판매 점수에 섞지 않고 따로 견줘요
   F = 위치 분석의 구역들(vmdrules fx) · split(브랜드) = 지금 몇 곳에 놓였나 (어디서 팔렸는지 몰라 나눠 계산한 브랜드) */
export function walkHints(W, F, split) {
  var P = (v) => Math.round(v * 100) + '%';
  return W.zs
    .filter((z) => z.lv === 'hi' && F[z.id] && F[z.id].lv === 'lo')
    .map(function (z) {
      var f = F[z.id],
        S = f.now.filter((b) => split(b) > 1);
      return {
        k: 'walk',
        key: z.id,
        fx: z.id,
        hd: z.fl + ' ' + z.n,
        t:
          (z.fl === '2F' ? '2층에 간 ' : '') +
          z.N +
          '팀 중 ' +
          z.t +
          '팀(' +
          P(z.r) +
          ')이 멈췄어요. 이 층 평균은 ' +
          P(W.avg[z.fl]) +
          '예요. 판매는 같은 카테고리 다른 위치보다 ' +
          Math.round(Math.abs(f.rel) * 100) +
          '% 적어요.' +
          (f.now.length ? ' 지금 놓인 브랜드: ' + f.now.join(', ') : '') +
          (S.length ? ' · ' + S.map((b) => b + ' ' + split(b) + '곳').join(', ') + '은 판매를 나눠 계산' : ''),
        q: '보고 지나가는 이유가 있을까요? 가격 표시·상품 구성·눈높이 진열을 함께 살펴보면 어떨까요?',
      };
    });
}
