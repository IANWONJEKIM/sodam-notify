/* 🕘 출퇴근 규칙 (원제님 2026-12-20) — 앱(peopletab.js)·서버(index.js attPunch·attMissDue)·테스트(tests/att.test.js)가 같이 써요
   다른 모듈을 불러오지 않아요 (CI 는 functions 패키지를 안 깔아요)
   - 그날 내 근무 = 근무 배치(calrules.onDayOf) + 근무 종류 시간(cal/cfg.types {id, from, to})
     · 그날 배치 값이 종류 이름이면 그 종류 · 예전 값('근무')이거나 고정 근무 요일이면 명단의 기본 종류(crew.dt) · 없으면 첫 종류
     · 승인된 휴무: 종일 = 근무 아님 · 오전 반차 = 그 종류의 am 에 출근 · 오후 반차 = 그 종류의 pm 에 퇴근 · Early Off = 그 종류의 early 에 퇴근
       (원제님 2026-12-23: 근무 종류마다 am·pm·early 를 직접 적어요 · 안 적은 종류는 예전 공통 값 people/cfg.amT·pmT, Early Off 는 2시간 일찍)
   - 지각 = 근무 시작 + 유예(분)보다 늦게 출근 · 조퇴 = 근무 끝보다 일찍 퇴근 (연장·야간은 없어요, 원제님)
   - 누락 = 지난 근무일에 출근 기록이 없거나(in) 퇴근이 없음(out)
   - GPS = 매장 좌표에서 반경(m) 안일 때만 · 좌표는 저장하지 않고 거리만 */

export const DEF = { grace: 5, amT: '15:00', pmT: '15:00', r: 100, acc: 150 };

function tmin(hm) {
  const p = String(hm || '').split(':');
  return p.length < 2 ? NaN : +p[0] * 60 + +p[1];
}
function hm(m) {
  m = ((m % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
/* 한국 시각 기준 그날 몇 분째 · 날짜 (서버는 UTC 라서 직접 9시간 더해요) */
export function kstMin(ms) {
  return Math.floor(((((ms + 9 * 3600000) % 86400000) + 86400000) % 86400000) / 60000);
}
export function kstDay(ms) {
  return new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
}
function toMs(v) {
  return !v ? 0 : typeof v === 'number' ? v : v.toMillis ? v.toMillis() : +v || 0;
}

/* 근무 종류를 한 번도 안 고쳤을 때 (앱 화면·근태가 같이) */
export const TYPES_DEF = [
  { id: '종일', from: '10:30', to: '19:30' },
  { id: '오픈', from: '10:30', to: '15:00' },
];
/* 그 종류의 반차·Early Off 시각 {am 오전 반차 출근, pm 오후 반차 퇴근, early Early Off 퇴근(안 적으면 끝나기 2시간 전)} */
export function halfOfType(ty, cfg) {
  const t = ty || {},
    c = cfg || {};
  return {
    am: t.am || c.amT || DEF.amT,
    pm: t.pm || c.pmT || DEF.pmT,
    early: t.early || (t.to ? hm(tmin(t.to) - 120) : ''),
  };
}
/* 종류 이름을 바꿀 때 그달 배치(shifts.d)에서 같이 바꿀 칸만 {날짜: {a: {crewId: 새 이름}}} · 없으면 null */
export function renameShifts(d, old, nw) {
  const out = {};
  Object.keys(d || {}).forEach((k) => {
    const a = (d[k] || {}).a || {};
    Object.keys(a).forEach((id) => {
      if (a[id] !== old) return;
      out[k] = out[k] || { a: {} };
      out[k].a[id] = nw;
    });
  });
  return Object.keys(out).length ? out : null;
}
/* 근무 종류: 배치 값 v · 명단 c · 종류 목록 types */
export function typeOf(c, v, types) {
  const T = types || [];
  const has = (id) => T.some((t) => t.id === id);
  if (v && v !== 'x' && has(v)) return v;
  if (c && c.dt && has(c.dt)) return c.dt;
  return T.length ? T[0].id : '';
}
/* 그날 근무 계획 {t 종류, from, to('HH:MM'), kind 반차·Early Off} · 근무가 아니면 null
   on = 그날 근무인지(calrules.onDayOf 결과) · off = 그 사람 그날 승인된 휴무(없으면 null) */
export function planOf(c, v, on, types, off, cfg) {
  if (!on) return null;
  if (off && !off.kind) return null;
  const T = types || [],
    t = typeOf(c, v, T),
    ty = T.find((x) => x.id === t) || {},
    h = halfOfType(ty, cfg);
  let from = tmin(ty.from),
    to = tmin(ty.to);
  if (isNaN(from) || isNaN(to)) return { t, from: '', to: '', kind: (off && off.kind) || '' };
  if (off && off.kind === 'am') from = Math.max(from, tmin(h.am));
  if (off && off.kind === 'pm') to = Math.min(to, tmin(h.pm));
  if (off && off.kind === 'early') to = ty.early ? Math.min(to, tmin(ty.early)) : to - 120;
  return { t, from: hm(from), to: hm(to), kind: (off && off.kind) || '' };
}
/* 지각·조퇴 (분, 없으면 0) · a = 출퇴근 기록 {in, out} */
export function judge(a, plan, grace) {
  const r = { late: 0, early: 0 };
  if (!a || !plan || !plan.from) return r;
  const g = grace == null ? DEF.grace : +grace;
  const i = toMs(a.in),
    o = toMs(a.out);
  if (i) {
    const d = kstMin(i) - tmin(plan.from);
    if (d > g) r.late = d;
  }
  if (o) {
    const d = tmin(plan.to) - kstMin(o);
    if (d > 0 && kstDay(o) === kstDay(i || o)) r.early = d;
  }
  return r;
}
/* 누락: 지난 근무일만 (오늘은 아직 아님) · 'in' 출근 없음 · 'out' 퇴근 없음 · '' */
export function missOf(plan, a, k, today) {
  if (!plan || k >= today) return '';
  if (!a || !toMs(a.in)) return 'in';
  if (!toMs(a.out)) return 'out';
  return '';
}
/* 직원별 근태 한 칸 (원제님 2026-12-28) · d {p 근무 계획, a 기록, j judge 결과, m missOf 결과, off 종일 휴무}
   → m 누락 · le 지각+조퇴 · l 지각 · e 조퇴 · n 근무 중 · o 정상 · v 휴무 · f 근무 예정 · u 기록 없음(누락 세기 전) · '' */
export function dayMark(d, k, today) {
  if (d.m) return 'm';
  const a = d.a && (toMs(d.a.in) || toMs(d.a.out)) ? d.a : null;
  if (a) {
    if (d.j.late && d.j.early) return 'le';
    if (d.j.late) return 'l';
    if (d.j.early) return 'e';
    return k === today && !toMs(a.out) ? 'n' : 'o';
  }
  if (d.off) return 'v';
  if (!d.p) return '';
  return k >= today ? 'f' : 'u';
}
/* 두 좌표 사이 거리 (m) */
export function distM(a, b) {
  const R = 6371000,
    rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat),
    dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}
function num(x) {
  return typeof x === 'number' && isFinite(x);
}
/* GPS 확인: geo = people/cfg.geo {on, lat, lng, r} · p = 휴대폰 위치 {lat, lng, acc}
   → {ok, d(m), why: '' | 'nopos' 위치 없음 | 'acc' 너무 부정확 | 'far' 반경 밖 | 'unset' 매장 위치 안 정함} */
export function geoCheck(geo, p) {
  if (!geo || !geo.on) return { ok: true, d: null, why: '' };
  if (!num(geo.lat) || !num(geo.lng)) return { ok: false, d: null, why: 'unset' };
  if (!p || !num(p.lat) || !num(p.lng)) return { ok: false, d: null, why: 'nopos' };
  const r = num(geo.r) && geo.r > 0 ? geo.r : DEF.r;
  if (num(p.acc) && p.acc > Math.max(DEF.acc, r)) return { ok: false, d: null, why: 'acc' };
  const d = distM(geo, p);
  return d <= r ? { ok: true, d, why: '' } : { ok: false, d, why: 'far' };
}
/* 고치기 요청 시각 확인 'HH:MM' 또는 '' */
export function okHM(s) {
  return s === '' || (typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s));
}
/* 고친 시각 → ms (그 날짜 한국 시각) */
export function hmToMs(k, s) {
  if (!s) return 0;
  const p = k.split('-').map(Number),
    m = tmin(s);
  return Date.UTC(p[0], p[1] - 1, p[2]) - 9 * 3600000 + m * 60000;
}
/* 퇴근 시각 → ms: 새벽 6시 전이면 자정을 넘긴 퇴근 = 다음 날 (attPunch 와 같은 기준 · 검수 2026-12-29) */
export const NIGHT = 360;
export function outToMs(k, s) {
  return s ? hmToMs(k, s) + (tmin(s) < NIGHT ? 86400000 : 0) : 0;
}
