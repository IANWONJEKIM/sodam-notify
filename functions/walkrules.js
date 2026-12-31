/* 👣 고객 동선 기록 계산 (원제님 2026-12-29) — 화면 web/src/walk.js(OPS 기록)·boardwalk.js(BOARD 고객 분석)·vmd.js(VMD 발길) · 테스트 tests/walk.test.js · 다른 파일을 가져오지 않아요
   walk/{id} {v:1, date 'YYYY-MM-DD', start, end (ms), party 1~4(4 = 4명 이상), fr 외국인, st 유모차, pet 반려동물,
     out 'buy' 상품 들고 | 'none' 빈손 | 'unk' 모름 | 'lost' 손님을 놓침(그때까지의 길만),
     ev[{t, at(ms), z?, b?}] 누른 그대로, z{구역 id: {n 이름, fl}} 그때 이름, by, at} · 이전 관찰 기록은 {old: true, byN}
   ev.t = 'in' 입장(1층) · 'z' 구역에 멈춤 · 'off' 해제(그 밖의 곳) · 'up' 2층으로 · 'dn' 1층으로(b true = 상품 들고)
   머문 시간·지나온 길은 저장하지 않고 늘 ev 로 계산해요. 한 브랜드가 여러 구역에 있을 수 있어서 구역만 기록하고 브랜드는 적지 않아요 */

/* 손이 떨려 두 번 눌린 것: 같은 구역·층 이동 직후 이만큼은 무시 */
export const DOUBLE = 400;
/* 이만큼 아무것도 안 누른 기록은 '끝내지 않은 기록'으로 물어봐요 */
export const STALE = 60 * 60 * 1000;
export const MAX_EV = 400;
export const OUT = { buy: '상품 구매', none: '미구매', unk: '모름', lost: '추적 중단' };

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
/* 체류는 판매보다 구역마다 차이가 훨씬 커서 폭을 넓게: 평균의 1.5배부터 많음, 절반부터 적음 (0.7~1.3배면 절반 넘는 구역이 '적음'이 돼요 · 2026-12-31 점검) */
export const WHI = 1.5;
export const WLO = 0.5;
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
/* 시간의 가운데 값, D = [[ms, 무게]] (여러 구역으로 나눈 이전 기록은 1/n 만큼만) */
function wmid(D) {
  if (D.every((d) => d[1] === 1)) return mid(D.map((d) => d[0]));
  var a = D.slice().sort((x, y) => x[0] - y[0]),
    half = a.reduce((s, d) => s + d[1], 0) / 2,
    c = 0;
  for (var i = 0; i < a.length; i++) if ((c += a[i][1]) >= half) return a[i][0];
  return null;
}
/* 표준편차 대신 가운데 절반의 폭으로 (끝내기를 잊은 긴 기록 하나에 흔들리지 않게) */
function spread(D) {
  var a = D.map((d) => d[0]).sort((x, y) => x - y),
    n = a.length;
  return n < 4 ? (n ? a[n - 1] - a[0] : 0) : (a[Math.floor((3 * n) / 4)] - a[Math.floor(n / 4)]) / 1.35;
}
/* 구역을 만든 때(ms) — 구역 id = 'x' + 만든 시각(36진수) + 네 글자 (vmdmap.js), 다른 모양이면 0 */
function bornAt(id) {
  var m = /^x([0-9a-z]{8})[0-9a-z]{4}$/.exec(id);
  return m ? parseInt(m[1], 36) : 0;
}
/* L 기록들 · Z = stopsOf(지금 지도). '놓침'은 끝을 몰라서 빼요
   비율은 모두 '팀' 기준: 구역 = 그 층에 간 팀 중 한 번이라도 멈춘 팀 · 시간은 중앙값(끝내기를 잊은 기록 하나에 흔들리지 않게)
   pt = 팀당 체류시간(멈춘 비율 × 체류시간, 안 멈춘 팀까지 나눈 값 · 원제님 2026-12-31)
   lv = 팀당 체류시간이 같은 층 진열대 평균보다 긴가(hi)·짧은가(lo), 우연일 수 있는 차이면 'mid', WMIN 팀이 안 되면 ''
   lk = 이전 구역 연결(vmd/wkold.m) — 이전 기록(w.old)의 구역 id 를 지금 구역으로 바꿔 세요
     · 이전 구역 하나가 지금 n곳이면 어디였는지 몰라서 1/n 씩 나눠 세고 sp = n
     · 이전 구역과 이어지지 않은 지금 구역은 그때 볼 수 없던 곳이라 이전 기록을 분모(N)에서도 빼요(0팀으로 세면 '적음'이 돼요)
     · 새로 만든 구역도 만들기 전 기록은 같은 이유로 분모에서 빼요 */
export function walkAgg(L, Z, lk) {
  var G = L.filter((w) => w.out !== 'lost'),
    M = {},
    E = {},
    PN = {},
    fl = { '1F': G.length, '2F': 0 },
    of = { '1F': 0, '2F': 0 } /* 그중 이전 기록 */,
    seen = {},
    NS = { '1F': [], '2F': [] } /* 새 기록이 시작된 때 */,
    buy = 0,
    none = 0;
  Z.forEach((z) => (M[z.id] = { id: z.id, n: z.n, fl: z.fl, ob: z.ob, t: 0, d: [], sp: 1 }));
  var isZ = (id) => !!M[id] && !M[id].gone,
    ids = (k, f) => linkIds(lk, k).filter((id) => isZ(id) && M[id].fl === f);
  Object.keys(lk || {}).forEach((k) => linkIds(lk, k).forEach((id) => (seen[id] = 1)));
  G.forEach(function (w) {
    var S = steps(w, w.end),
      T = {},
      R = {},
      p = 'in',
      up = S.some((s) => s.t === 'up');
    if (w.out === 'buy') buy++;
    if (w.out === 'none') none++;
    if (up) fl['2F']++;
    if (w.old) {
      of['1F']++;
      if (up) of['2F']++;
    } else {
      NS['1F'].push(w.start);
      if (up) NS['2F'].push(w.start);
    }
    S.forEach(function (s) {
      if (s.t !== 'z') return;
      var A = isZ(s.z) ? [s.z] : w.old ? ids(s.z, s.fl) : [];
      /* 지금 지도에 없는 구역은 그때 이름으로 모아요 */
      if (!A.length) {
        var g = 'x|' + (w.old ? 'o|' : '') + s.fl + '|' + s.n;
        M[g] = M[g] || { id: g, n: s.n, fl: s.fl, gone: true, old: !!w.old, t: 0, d: [], sp: 1 };
        A = [g];
      }
      A.forEach(function (k) {
        var x = (T[k] = T[k] || { ms: 0, w: {} });
        x.ms += s.ms;
        x.w[s.z] = 1 / A.length;
        M[k].sp = Math.max(M[k].sp, A.length);
      });
      var k = A.join('+');
      PN[k] = { n: A.map((x) => M[x].n).join('·'), fl: s.fl };
      if (p !== k) R[p + '>' + k] = [p, k];
      p = k;
    });
    Object.keys(T).forEach(function (k) {
      var no = Object.keys(T[k].w).reduce((a, z) => a * (1 - T[k].w[z]), 1);
      M[k].t += 1 - no;
      M[k].d.push([T[k].ms, 1 - no]);
    });
    Object.keys(R).forEach((k) => (E[k] = E[k] || { a: R[k][0], b: R[k][1], n: 0 }).n++);
  });
  var zs = Object.keys(M).map(function (k) {
    var z = M[k],
      f = z.fl,
      N = z.gone
        ? z.old
          ? of[f]
          : fl[f] - of[f]
        : fl[f] - (lk && !seen[z.id] ? of[f] : 0) - NS[f].filter((s) => s < bornAt(z.id)).length,
      t = Math.round(z.t * 100) / 100;
    return {
      id: z.id,
      n: z.n,
      fl: f,
      ob: z.ob,
      gone: z.gone,
      t: t,
      N: N || 0,
      r: N ? t / N : null,
      ms: wmid(z.d),
      pt: N ? (t / N) * (wmid(z.d) || 0) : null,
      dv: spread(z.d) /* 체류시간이 들쭉날쭉한 정도 */,
      sp: z.sp,
      lv: '',
    };
  });
  var avg = {},
    avp = {};
  Object.keys(fl).forEach(function (f) {
    var A = zs.filter((z) => z.fl === f && !z.ob && !z.gone && z.N),
      m = A.length ? A.reduce((a, z) => a + z.r, 0) / A.length : 0;
    avg[f] = m;
    var p = (avp[f] = A.length ? A.reduce((a, z) => a + z.pt, 0) / A.length : 0);
    A.forEach(function (z) {
      if (z.N < WMIN || !p) return;
      /* 오차 = 멈춘 팀 수의 우연 + 체류시간(가운데 값)의 들쭉날쭉 */
      var k = Math.max(z.t, 1),
        e = z.pt * Math.sqrt(Math.max(0, 1 - z.r) / k + (z.ms ? Math.pow((1.25 * z.dv) / z.ms, 2) / k : 0)),
        sure = Math.abs(z.pt - p) >= 1.64 * e;
      z.lv = !sure ? 'mid' : z.pt >= p * WHI && z.t >= 5 ? 'hi' : z.pt <= p * WLO ? 'lo' : 'mid';
    });
  });
  var nm = (k) => (k === 'in' ? null : PN[k]);
  return {
    n: G.length,
    old: of['1F'],
    lost: L.length - G.length,
    ppl: G.reduce((a, w) => a + w.party, 0),
    ms: mid(G.map((w) => w.end - w.start)),
    fl: fl,
    up: G.length ? fl['2F'] / G.length : null,
    buy: buy,
    none: none,
    empty: buy + none ? none / (buy + none) : null,
    avg: avg,
    avp: avp,
    of: of,
    zs: zs.sort((a, b) => b.t - a.t || (b.ms || 0) - (a.ms || 0) || (a.n < b.n ? -1 : 1)),
    paths: Object.keys(E)
      .map((k) => ({ a: nm(E[k].a), b: nm(E[k].b), n: E[k].n }))
      .filter((e) => e.n > 1)
      .sort((x, y) => y.n - x.n),
  };
}
/* ── 이전 관찰 기록(플라노그램 전 · 원제님 2026-12-29) ──
   walk 문서 + {old: true, byN 기록자} · ev 의 구역 = 이전 구역 id(o1…)
   vmd/wkold {z{o1: {n 이름, fl, r[{x,y,w,h} %] 이전 지도 자리, c 멈춘 팀}}, f{1F: 세로/가로 %}, m{o1: {fx[지금 구역 id], no 지금은 없음, auto 이름이 같아 자동, by, at}}} */
function linkIds(lk, k) {
  var x = lk && lk[k];
  return (x && !x.no && x.fx) || [];
}
export function sameName(a, b) {
  var f = (s) =>
    String(s || '')
      .replace(/\s+/g, '')
      .toLowerCase();
  return !!f(a) && f(a) === f(b);
}
/* 이름이 똑같은 구역(같은 층)이 하나면 자동으로 */
export function autoLink(oz, Z, by, at) {
  var o = {};
  Object.keys(oz).forEach(function (k) {
    var A = Z.filter((z) => z.fl === oz[k].fl && sameName(z.n, oz[k].n));
    if (A.length === 1) o[k] = { fx: [A[0].id], no: false, auto: true, by: by, at: at };
  });
  return o;
}
/* 연결 화면 목록 · st: '' 아직 | 'done' | 'lost' 연결한 구역이 지도에서 없어짐(다시 선택) · ready = 모두 한 번은 정함 */
export function linkList(d, Z) {
  var on = {};
  Z.forEach((z) => (on[z.id] = z));
  var L = Object.keys((d && d.z) || {}).map(function (k) {
    var z = d.z[k],
      m = (d.m || {})[k],
      fx = linkIds(d.m, k).filter((id) => on[id] && on[id].fl === z.fl);
    return {
      id: k,
      n: z.n,
      fl: z.fl,
      r: z.r || [],
      c: z.c || 0,
      m: m || null,
      fx: fx,
      st: !m ? '' : m.no || fx.length ? 'done' : 'lost',
    };
  });
  L.sort((a, b) => (a.fl < b.fl ? -1 : a.fl > b.fl ? 1 : b.c - a.c || +a.id.slice(1) - +b.id.slice(1)));
  return { L: L, left: L.filter((x) => x.st !== 'done').length, ready: L.length > 0 && L.every((x) => x.m) };
}
/* 가져올 파일 확인 {kind 'sodam-walk-old', z, f, L[{id, d}]} → 틀리면 이유, 맞으면 '' */
export function oldBad(o) {
  if (!o || o.kind !== 'sodam-walk-old' || !o.z || !Array.isArray(o.L) || !o.L.length)
    return '동선 기록 파일이 아니에요';
  if (o.L.length > 400) return '한 번에 400팀까지 가져올 수 있어요';
  var num = (v) => typeof v === 'number' && isFinite(v),
    bad = o.L.filter(function (x) {
      var d = x && x.d;
      return !(
        d &&
        /^old_\w+$/.test(x.id) &&
        d.v === 1 &&
        d.old === true &&
        /^\d{4}-\d\d-\d\d$/.test(d.date) &&
        num(d.start) &&
        num(d.end) &&
        d.end >= d.start &&
        num(d.at) &&
        [1, 2, 3, 4].indexOf(d.party) >= 0 &&
        OUT[d.out] &&
        Array.isArray(d.ev) &&
        d.ev.length > 0 &&
        d.ev.length <= MAX_EV &&
        d.ev.every((e, i) => num(e.at) && (!i || e.at >= d.ev[i - 1].at) && (e.t !== 'z' || (d.z[e.z] && o.z[e.z])))
      );
    }).length;
  return bad ? '읽을 수 없는 기록이 ' + bad + '건 있어요' : '';
}

/* 비교하기(BOARD) 차이 줄 A − B */
export function walkDiff(X, Y) {
  return [
    ['관찰', '팀', (w) => w.n],
    ['체류 시간', 'ms', (w) => w.ms],
    ['2층 방문', '%', (w) => w.up],
    ['미구매', '%', (w) => w.empty, -1],
  ].map(function (r) {
    var a = r[2](X),
      b = r[2](Y),
      ok = a != null && b != null;
    return { k: r[0], u: r[1], dir: r[3] || 1, a: a, b: b, d: ok ? a - b : null, p: null };
  });
}
/* 위치 평가에 쓰는 체류: 층마다 새 기록이 WMIN 팀을 넘으면 새 기록만, 아니면 이전 관찰 기록까지 (이전 기록은 예전 진열 때의 반응이라)
   all·neu = walkAgg 결과 → {n, zs, fl{층: 팀}, avg, avp, of{층: 그중 이전 기록 팀}} */
export function walkMix(all, neu) {
  if (!all || !neu) return all;
  var o = { n: all.n, zs: [], fl: {}, avg: {}, avp: {}, of: {} };
  Object.keys(all.fl).forEach(function (f) {
    var W = neu.fl[f] >= WMIN ? neu : all;
    ['fl', 'avg', 'avp', 'of'].forEach((k) => (o[k][f] = W[k][f]));
    o.zs = o.zs.concat(W.zs.filter((z) => z.fl === f));
  });
  return o;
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
          Math.round(z.t) +
          '팀(' +
          P(z.r) +
          ')이 멈췄고, 팀당 체류는 ' +
          dur(z.pt) +
          '예요. 이 층 평균은 ' +
          dur(W.avp[z.fl]) +
          '예요. 판매는 같은 카테고리 다른 위치보다 ' +
          Math.round(Math.abs(f.rel) * 100) +
          '% 적어요.' +
          (f.now.length ? ' 현재 진열 브랜드: ' + f.now.join(', ') : '') +
          (S.length ? ' · ' + S.map((b) => b + ' ' + split(b) + '곳').join(', ') + '은 판매를 나눠 계산' : '') +
          (z.sp > 1 ? ' · 이전 동선 기록은 ' + z.sp + '곳으로 나눠 계산' : ''),
        q: '보고 지나가는 이유가 있을까요? 가격 표시·상품 구성·눈높이 진열을 함께 살펴보면 어떨까요?',
      };
    });
}
