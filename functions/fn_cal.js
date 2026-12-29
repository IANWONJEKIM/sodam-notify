/* 📅 캘린더 주소 (검수 3단계 2026-12-20, index.js 에서 나눔): 구독 주소(calFeed·ical) · 보고용 명단(roster) · 구글 캘린더 가져오기 */
/* ══ 📅 내 캘린더 구독 주소 (구글 캘린더 'URL로 추가') ══ (calrules.js) 한쪽 방향 · 선택
   calfeed/{열쇠} {uid, at} — 앱에서 직접 못 읽고 서버만 (열쇠 = 비밀)
   GET https://asia-northeast3-sodam-notify.cloudfunctions.net/ical/{열쇠}.ics → 내 근무·승인된 휴무·내 일정·매장 이벤트 (60일 전 ~ 120일 뒤) */
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { dataPath } from './sheets.js';
import { workDays, buildIcs, feedKey, addDay, rosterDays } from './calrules.js';
import { rosterHtml } from './rosterpage.js';
import { randomBytes } from 'crypto';
import { gcalIn } from './gcalin.js';
import { OWNER } from './owner.js';
import { isStaffReq, db, adminOnly } from './fn_base.js';
import { halfOff } from './fn_off.js';
export const calFeed = onCall(async (req) => {
  if (!(await isStaffReq(req))) throw new HttpsError('permission-denied', '직원만 쓸 수 있어요');
  const uid = req.auth.uid,
    act = String((req.data || {}).act || 'get');
  const old = await db.collection(dataPath('calfeed')).where('uid', '==', uid).get();
  if (act === 'get' && !old.empty) return { key: old.docs[0].id };
  if (act === 'get') return { key: '' };
  await Promise.all(old.docs.map((d) => d.ref.delete()));
  if (act === 'off') return { key: '' };
  const key = randomBytes(24).toString('base64url');
  await db.doc(dataPath('calfeed/' + key)).set({ uid, at: Date.now() });
  return { key };
});
/* ══ 📋 보고용 근무자 명단 (원제님 2026-12-04) ══ 로그인 없이 비밀 주소로 보는 읽기 전용 페이지
   roster/{열쇠} {by, at} — 앱에서 아무도 못 읽고 못 씀(규칙), 서버만 · 한 번에 하나만 살아 있어요
   GET https://asia-northeast3-sodam-notify.cloudfunctions.net/roster/{열쇠} → 날짜별 근무자 이름만 (지난 2달 ~ 다음 3달)
   근무자 계산은 calrules.rosterDays (앱 캘린더 cal.js 와 같은 dayIds) */
export const rosterLink = onCall(async (req) => {
  await adminOnly(req);
  const act = String((req.data || {}).act || 'get');
  const old = await db.collection(dataPath('roster')).get();
  if (act === 'get') return { key: old.empty ? '' : old.docs[0].id };
  await Promise.all(old.docs.map((d) => d.ref.delete()));
  if (act === 'off') return { key: '' };
  const key = randomBytes(24).toString('base64url');
  await db.doc(dataPath('roster/' + key)).set({ by: req.auth.uid, at: Date.now() });
  return { key };
});
export const roster = onRequest({ maxInstances: 3, timeoutSeconds: 30 }, async (req, res) => {
  const key = feedKey(req.path);
  if (!key || !(await db.doc(dataPath('roster/' + key)).get()).exists) return res.status(404).send('Not found');
  const now = Date.now(),
    seoul = new Date(now + 9 * 3600e3).toISOString(),
    today = seoul.slice(0, 10);
  const ym = (n) => {
    const d = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + n, 1));
    return d.toISOString().slice(0, 7);
  };
  const from = ym(-2) + '-01',
    to = addDay(ym(4) + '-01', -1);
  const crew = ((await db.doc(dataPath('cal/crew')).get()).data() || {}).list || [];
  const sh = {};
  for (let i = -2; i <= 3; i++) sh[ym(i)] = (await db.doc(dataPath('shifts/' + ym(i))).get()).data() || {};
  /* 명단 기간만 읽어요 (검수 A5) */
  const offs = (await db.collection(dataPath('offreq')).where('date', '>=', from).where('date', '<=', to).get()).docs
    .map((d) => d.data())
    .filter((o) => o.st === 'ok' && !halfOff(o))
    .map((o) => ({ crew: o.crew, date: o.date }));
  const bc = (await db.doc(dataPath('board/cfg')).get()).data() || {};
  const body = rosterHtml({
    days: rosterDays(crew, sh, offs, from, to),
    from,
    to,
    today,
    closed: bc.closed || [1],
    hol: bc.hol || [],
    stamp: today.slice(5).replace('-', '/') + ' ' + seoul.slice(11, 16),
  });
  res.set('Content-Type', 'text/html; charset=utf-8');
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  res.set('Referrer-Policy', 'no-referrer');
  res.set(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
  return res.send(body);
});
/* 구글 캘린더 → 앱 (gcalin.js): 주소 저장·지금 다시·끊기 (본인 것만) */
export const gcalPull = onCall({ timeoutSeconds: 60 }, async (req) => {
  if (!(await isStaffReq(req))) throw new HttpsError('permission-denied', '직원만 쓸 수 있어요');
  return gcalIn(req.auth.uid, req.data, Date.now());
});
export const ical = onRequest({ maxInstances: 3, timeoutSeconds: 60 }, async (req, res) => {
  const key = feedKey(req.path);
  const f = key && (await db.doc(dataPath('calfeed/' + key)).get()).data();
  if (!f) return res.status(404).send('Not found');
  const u = (await db.doc('users/' + f.uid).get()).data() || {},
    email = String(u.email || '').toLowerCase();
  if (email !== OWNER) {
    const st = email && (await db.doc('staff/' + email).get()).data();
    if (!st || st.active === false) return res.status(404).send('Not found');
  }
  const now = Date.now(),
    today = new Date(now + 9 * 3600e3).toISOString().slice(0, 10),
    from = addDay(today, -60),
    to = addDay(today, 120);
  const crew = ((await db.doc(dataPath('cal/crew')).get()).data() || {}).list || [];
  /* 계약을 새로 해서 줄이 둘이면 두 줄 근무를 모두 */
  const me = crew.filter((c) => c.email && c.email.toLowerCase() === email && !c.gone);
  const sh = {};
  for (let m = from.slice(0, 7); m <= to.slice(0, 7);) {
    sh[m] = (await db.doc(dataPath('shifts/' + m)).get()).data() || {};
    const y = +m.slice(0, 4),
      mm = +m.slice(5) + 1;
    m = mm > 12 ? y + 1 + '-01' : y + '-' + String(mm).padStart(2, '0');
  }
  const offs = (await db.collection(dataPath('offreq')).where('email', '==', email).get()).docs
    .map((d) => d.data())
    .filter((o) => o.st === 'ok' && o.date >= from && o.date <= to && !halfOff(o))
    .map((o) => o.date);
  const mine = (await db.collection('users/' + f.uid + '/cal').get()).docs
    .map((d) => Object.assign({ id: d.id }, d.data()))
    .filter((e) => (e.e || e.s) >= from && e.s <= to);
  const events = (((await db.doc(dataPath('cal/events')).get()).data() || {}).list || []).filter(
    (e) => (e.e || e.s) >= from && e.s <= to,
  );
  const body = buildIcs(
    {
      name: u.dname || u.name || '',
      work: [...new Set(me.flatMap((c) => workDays(c, sh, offs, from, to)))].sort(),
      offs,
      mine,
      events,
    },
    now,
  );
  res.set('Content-Type', 'text/calendar; charset=utf-8');
  res.set('Cache-Control', 'private, max-age=900');
  return res.send(body);
});
