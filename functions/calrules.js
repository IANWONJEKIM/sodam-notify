/* 📅 내 캘린더 구독 주소(.ics) 규칙 — 구글 캘린더 'URL로 추가'에 넣으면 구글이 몇 시간마다 가져가요 (한쪽 방향)
   앱 캘린더와 같은 계산: 근무 = 그날 배치(a)가 '근무' 거나, 고정 근무 요일(dh)이고 'x'(뺌)가 아니고, 계약 종료·퇴사 전, 승인된 휴무가 아님
   서버 index.js 와 테스트가 같이 써요 · 다른 모듈을 불러오지 않아요 */

function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
export function addDay(k, n) {
  const p = k.split('-').map(Number),
    d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}
function dow(k) {
  const p = k.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
}
/* 고정 근무 요일: dh=[{f 시작일, d[요일]}] 중 그날까지 시작한 마지막 규칙 */
export function fixedOn(c, k) {
  if (!c || !c.dh || !c.dh.length) return false;
  if ((c.ce && k > c.ce) || (c.gone && k >= c.gone)) return false;
  let r = null;
  c.dh.forEach((x) => {
    if (x.f <= k) r = x;
  });
  return !!(r && r.d && r.d.indexOf(dow(k)) >= 0);
}
/* 내 근무일 [날짜] · sh = {YYYY-MM: {d: {날짜: {a: {crewId: 종류}}}}} · offs = 승인된 휴무 날짜 */
export function workDays(c, sh, offs, from, to) {
  const out = [];
  if (!c) return out;
  for (let k = from; k <= to; k = addDay(k, 1)) {
    const m = (sh[k.slice(0, 7)] || {}).d || {},
      v = ((m[k] || {}).a || {})[c.id];
    const on = v === 'x' ? false : v ? true : fixedOn(c, k);
    if (on && offs.indexOf(k) < 0) out.push(k);
  }
  return out;
}
/* ── .ics 만들기 (RFC 5545) ── */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}
/* 한 줄 75바이트 넘으면 접어요 (한글이 중간에 잘리지 않게 글자 단위로) */
function fold(line) {
  const out = [];
  let cur = '',
    n = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (n + b > 74) {
      out.push(cur);
      cur = ' ';
      n = 1;
    }
    cur += ch;
    n += b;
  }
  out.push(cur);
  return out.join('\r\n');
}
const ymd = (k) => k.replace(/-/g, '');
/* 서울 시각 → UTC 'YYYYMMDDTHHMMSSZ' */
function utc(k, hm) {
  const p = k.split('-').map(Number),
    t = String(hm).split(':').map(Number),
    d = new Date(Date.UTC(p[0], p[1] - 1, p[2], t[0] - 9, t[1] || 0));
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
}
function stamp(ms) {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
}
/* d = {name, work[날짜], offs[날짜], mine[{id,title,s,e,t1,memo}], events[{id,title,memo,s,e,t1,t2}]} */
export function buildIcs(d, now) {
  const L = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SODAM//calendar//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:' + esc('소담 · ' + (d.name || '내 캘린더')),
    'X-WR-TIMEZONE:Asia/Seoul',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];
  const ds = stamp(now);
  const allDay = (uid, k, k2, title, memo) => {
    L.push(
      'BEGIN:VEVENT',
      'UID:' + uid + '@sodam',
      'DTSTAMP:' + ds,
      'DTSTART;VALUE=DATE:' + ymd(k),
      'DTEND;VALUE=DATE:' + ymd(addDay(k2 || k, 1)),
      'SUMMARY:' + esc(title),
    );
    if (memo) L.push('DESCRIPTION:' + esc(memo));
    L.push('TRANSP:TRANSPARENT', 'END:VEVENT');
  };
  const timed = (uid, k, t1, t2, title, memo) => {
    const end =
      t2 && t2 > t1 ? t2 : String(+t1.slice(0, 2) + 1 > 23 ? '23:59' : pad(+t1.slice(0, 2) + 1) + t1.slice(2));
    L.push(
      'BEGIN:VEVENT',
      'UID:' + uid + '@sodam',
      'DTSTAMP:' + ds,
      'DTSTART:' + utc(k, t1),
      'DTEND:' + utc(k, end),
      'SUMMARY:' + esc(title),
    );
    if (memo) L.push('DESCRIPTION:' + esc(memo));
    L.push('END:VEVENT');
  };
  (d.work || []).forEach((k) => allDay('work-' + ymd(k), k, k, '🏪 근무', ''));
  (d.offs || []).forEach((k) => allDay('off-' + ymd(k), k, k, '🌴 휴무', ''));
  (d.mine || []).forEach((e) => {
    if (!e.s || !e.title) return;
    const multi = e.e && e.e > e.s; /* 여러 날 일정은 종일로 (원제님 2026-12-03) */
    if (/^\d\d:\d\d$/.test(e.t1 || '') && !multi) timed('my-' + e.id, e.s, e.t1, '', e.title, e.memo);
    else allDay('my-' + e.id, e.s, multi ? e.e : e.s, e.title, e.memo);
  });
  (d.events || []).forEach((e) => {
    if (!e.s || !e.title) return;
    const title = '📣 ' + e.title;
    if (/^\d\d:\d\d$/.test(e.t1 || '') && (!e.e || e.e === e.s))
      timed('ev-' + e.id, e.s, e.t1, e.t2 || '', title, e.memo);
    else allDay('ev-' + e.id, e.s, e.e && e.e > e.s ? e.e : e.s, title, e.memo);
  });
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
/* 주소 열쇠: 영문·숫자·-_ 32~64자 (.ics 붙어도 됨) */
export function feedKey(path) {
  const k = String(
    String(path || '')
      .split('/')
      .filter(Boolean)
      .pop() || '',
  ).replace(/\.ics$/, '');
  return /^[A-Za-z0-9_-]{32,64}$/.test(k) ? k : '';
}
