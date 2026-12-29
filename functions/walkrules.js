/* 👣 고객 동선 기록 계산 (원제님 2026-12-29) — 화면 web/src/walk.js · 테스트 tests/walk.test.js · 다른 파일을 가져오지 않아요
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
