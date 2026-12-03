/* 구글 캘린더 → 앱 (원제님 2026-12-03): 구글 캘린더 '비공개 주소(iCal)' 글을 읽어서 서울 시간 일정 목록으로.
   다른 모듈을 쓰지 않아요 (CI 는 functions 패키지를 깔지 않아요). 테스트 tests/ics.test.js
   반복 일정(RRULE): 매일·매주(요일)·매월(날짜·n번째 요일)·매년 · INTERVAL·COUNT·UNTIL · EXDATE · 바뀐 회차(RECURRENCE-ID) */

/* 구글 캘린더 비공개 주소만 (다른 주소로 서버가 요청하지 않게) */
export function gcalUrlOk(u) {
  try {
    const x = new URL(String(u || '').trim());
    return (
      x.protocol === 'https:' &&
      x.hostname === 'calendar.google.com' &&
      /^\/calendar\/ical\/[^/]+\/[^/]+\/basic\.ics$/.test(x.pathname) &&
      !x.username &&
      !x.password &&
      !x.port
    );
  } catch (e) {
    return false;
  }
}

function unfold(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
}
function unesc(v) {
  return String(v || '')
    .replace(/\\n/gi, ' ')
    .replace(/\\([,;\\])/g, '$1')
    .trim();
}
/* 'DTSTART;TZID=Asia/Seoul:20261203T100000' → {name, params, value} */
function prop(line) {
  const i = line.indexOf(':');
  if (i < 0) return null;
  const head = line.slice(0, i).split(';'),
    params = {};
  head.slice(1).forEach((p) => {
    const j = p.indexOf('=');
    if (j > 0) params[p.slice(0, j).toUpperCase()] = p.slice(j + 1).replace(/^"|"$/g, '');
  });
  return { name: head[0].toUpperCase(), params, value: line.slice(i + 1) };
}

const pad = (n) => String(n).padStart(2, '0');
/* 시간대 tz 의 그 순간 UTC 와의 차이(분) */
function tzOff(tz, ms) {
  try {
    const p = {};
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(ms))
      .forEach((x) => (p[x.type] = x.value));
    const h = p.hour === '24' ? 0 : +p.hour;
    return (Date.UTC(+p.year, +p.month - 1, +p.day, h, +p.minute, +p.second) - ms) / 60000;
  } catch (e) {
    return 540;
  }
}
/* 날짜·시각 값 → {d:'YYYY-MM-DD', t:'HH:MM'|''} (서울) */
export function seoulOf(v, params) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(String(v || '').trim());
  if (!m) return null;
  if (!m[4] || (params && params.VALUE === 'DATE')) return { d: m[1] + '-' + m[2] + '-' + m[3], t: '' };
  let ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  if (m[7]) ms += 0;
  else {
    const tz = (params && params.TZID) || 'Asia/Seoul';
    if (tz !== 'Asia/Seoul') ms -= tzOff(tz, ms - tzOff(tz, ms) * 60000) * 60000;
    else ms -= 540 * 60000;
  }
  const s = new Date(ms + 540 * 60000);
  return {
    d: s.getUTCFullYear() + '-' + pad(s.getUTCMonth() + 1) + '-' + pad(s.getUTCDate()),
    t: pad(s.getUTCHours()) + ':' + pad(s.getUTCMinutes()),
  };
}
function dnum(d) {
  return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000;
}
function dstr(n) {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}
const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function parseRule(v) {
  const r = {};
  String(v || '')
    .split(';')
    .forEach((p) => {
      const j = p.indexOf('=');
      if (j > 0) r[p.slice(0, j).toUpperCase()] = p.slice(j + 1);
    });
  return r;
}
/* 반복 회차 날짜들 (start 날짜부터, to 까지) */
/* from: 이 날짜 앞 회차는 세기만 하고 빼요 (오래전에 시작한 반복이 앞쪽 회차로 max 를 다 채우지 않게) */
export function expand(start, rule, to, max = 1000, from = '') {
  const R = parseRule(rule),
    f = R.FREQ,
    iv = Math.max(1, +R.INTERVAL || 1),
    cnt = R.COUNT ? +R.COUNT : 0,
    until = R.UNTIL ? (seoulOf(R.UNTIL, R.UNTIL.length === 8 ? { VALUE: 'DATE' } : {}) || {}).d : '',
    s0 = dnum(start),
    sd = new Date(s0 * 86400000),
    days = R.BYDAY ? R.BYDAY.split(',') : [],
    mdays = R.BYMONTHDAY ? R.BYMONTHDAY.split(',').map(Number) : [],
    out = [];
  if (['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].indexOf(f) < 0) return [start];
  const end = Math.min(dnum(to), until ? dnum(until) : Infinity, s0 + 366 * 30);
  let n = 0;
  for (let x = s0; x <= end; x++) {
    const dt = new Date(x * 86400000),
      wd = dt.getUTCDay(),
      dom = dt.getUTCDate();
    let ok = false;
    if (f === 'DAILY') ok = (x - s0) % iv === 0;
    else if (f === 'WEEKLY') {
      /* 주는 월요일부터 (WKST=MO) */
      const wk = (d) => Math.floor((d - ((new Date(d * 86400000).getUTCDay() + 6) % 7)) / 7);
      ok =
        (wk(x) - wk(s0)) % iv === 0 && (days.length ? days.some((b) => b.slice(-2) === WD[wd]) : wd === sd.getUTCDay());
    } else if (f === 'MONTHLY') {
      const md = (dt.getUTCFullYear() - sd.getUTCFullYear()) * 12 + dt.getUTCMonth() - sd.getUTCMonth();
      if (md % iv === 0) {
        if (mdays.length) {
          const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
          ok = mdays.some((m) => (m > 0 ? m === dom : last + m + 1 === dom));
        } else if (days.length) {
          const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate(),
            nth = Math.ceil(dom / 7),
            nthL = -Math.ceil((last - dom + 1) / 7);
          ok = days.some((b) => {
            const m = /^([+-]?\d+)?(\w\w)$/.exec(b);
            if (!m || m[2] !== WD[wd]) return false;
            return !m[1] || +m[1] === nth || +m[1] === nthL;
          });
        } else ok = dom === sd.getUTCDate();
      }
    } else if (f === 'YEARLY')
      ok =
        (dt.getUTCFullYear() - sd.getUTCFullYear()) % iv === 0 &&
        dt.getUTCMonth() === sd.getUTCMonth() &&
        dom === sd.getUTCDate();
    if (!ok) continue;
    n++;
    if (!from || dstr(x) >= from) out.push(dstr(x));
    if ((cnt && n >= cnt) || out.length >= max) break;
  }
  return out;
}

/* ics 글 → [{s, e, t1, t2, title}] (from~to 사이, 날짜·시각 순, 최대 max 개) */
export function parseIcs(text, from, to, max = 800) {
  const evs = [];
  let cur = null;
  for (const line of unfold(text)) {
    if (line === 'BEGIN:VEVENT') cur = { ex: [] };
    else if (line === 'END:VEVENT') {
      if (cur) evs.push(cur);
      cur = null;
    } else if (cur) {
      const p = prop(line);
      if (!p) continue;
      if (p.name === 'SUMMARY') cur.title = unesc(p.value);
      else if (p.name === 'DTSTART') cur.s = seoulOf(p.value, p.params);
      else if (p.name === 'DTEND') cur.e = seoulOf(p.value, p.params);
      else if (p.name === 'RRULE') cur.rule = p.value;
      else if (p.name === 'UID') cur.uid = p.value;
      else if (p.name === 'STATUS') cur.st = p.value.toUpperCase();
      else if (p.name === 'RECURRENCE-ID') cur.rid = seoulOf(p.value, p.params);
      else if (p.name === 'EXDATE')
        p.value.split(',').forEach((v) => {
          const x = seoulOf(v, p.params);
          if (x) cur.ex.push(x.d);
        });
    }
  }
  /* 바뀐 회차: 원래 회차를 빼요 */
  const moved = {};
  evs.forEach((e) => e.rid && e.uid && ((moved[e.uid] = moved[e.uid] || {})[e.rid.d] = 1));
  const out = [];
  for (const e of evs) {
    if (!e.s || e.st === 'CANCELLED') continue;
    const allDay = !e.s.t,
      /* 종일 일정의 끝 날짜는 '다음 날'로 적혀 있어요 → 하루 빼요 */
      len = e.e ? Math.max(0, dnum(e.e.d) - dnum(e.s.d) - (allDay ? 1 : 0)) : 0,
      dates = e.rule && !e.rid ? expand(e.s.d, e.rule, to, 1000, dstr(dnum(from) - len)) : [e.s.d];
    for (const d of dates) {
      if (e.ex.indexOf(d) >= 0 || (e.rule && !e.rid && moved[e.uid] && moved[e.uid][d])) continue;
      const end = dstr(dnum(d) + len);
      if (end < from || d > to) continue;
      out.push({
        s: d,
        e: end !== d ? end : '',
        t1: e.s.t,
        t2: e.e && e.e.t && !allDay ? e.e.t : '',
        title: String(e.title || '(제목 없음)').slice(0, 80),
      });
    }
  }
  out.sort((a, b) => (a.s + (a.t1 || '')).localeCompare(b.s + (b.t1 || '')));
  return out.slice(0, max);
}
