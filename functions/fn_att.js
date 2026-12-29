/* 🕘 출퇴근 (검수 3단계 2026-12-20, index.js 에서 나눔): GPS 출퇴근 · 고치기 요청 알림 · 누락 알림 */
/* ══ 🕘 출퇴근 (원제님 2026-12-20 · 규칙 attrules.js · 테스트 tests/att.test.js) ══
   - attPunch: 출근·퇴근은 GPS 확인을 켰든 껐든 여기로 (원제님 2026-12-29 · GPS 를 켜면 보안 규칙이 직원의 직접 쓰기도 막아요) · 좌표는 저장하지 않고 거리(m)만
   - attfix/{id}: 고치기 요청 → 관리자에게 · 승인·반려 → 요청한 사람에게
   - attMissDue: 매일 10시 한 번, 어제 근무인데 출근·퇴근 기록이 없는 사람에게 알림 */
import { isOn } from './featrules.js';
import { featOn } from './feats.js';
import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { dataPath } from './sheets.js';
import { addDay, onDayOf, twins } from './calrules.js';
import { geoCheck, kstDay, kstMin, planOf, missOf, NIGHT, DEF as ATT_DEF } from './attrules.js';
import { isStaffReq, db, adminUids, nameOf, sendTo, APP, activeStaff, usersByEmail } from './fn_base.js';
function attDayTxt(k) {
  const p = String(k || '').split('-');
  const d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  return +p[1] + '/' + +p[2] + ' (' + '일월화수목금토'[d.getUTCDay()] + ')';
}
export const attPunch = onCall(async (req) => {
  if (!(await isStaffReq(req))) throw new HttpsError('permission-denied', '직원만 할 수 있어요');
  const em = String(req.auth.token.email).toLowerCase(),
    d = req.data || {},
    k = d.k === 'out' ? 'out' : 'in';
  const cfg = (await db.doc(dataPath('people/cfg')).get()).data() || {};
  if (!isOn(cfg.off, 'att')) throw new HttpsError('failed-precondition', '출퇴근 기능이 꺼져 있어요');
  const g = geoCheck(cfg.geo, { lat: d.lat, lng: d.lng, acc: d.acc });
  const r = (cfg.geo && cfg.geo.r) || ATT_DEF.r;
  if (!g.ok) return { ok: false, why: g.why, d: g.d, r };
  const now = Date.now(),
    day = kstDay(now),
    ref = db.doc(dataPath('att/' + em + '_' + day)),
    yref = db.doc(dataPath('att/' + em + '_' + addDay(day, -1)));
  const dist = g.d == null ? {} : k === 'in' ? { dIn: g.d } : { dOut: g.d };
  return db.runTransaction(async (tx) => {
    const a = (await tx.get(ref)).data();
    if (k === 'in') {
      if (a && a.in) return { ok: false, why: 'done' };
      tx.set(
        ref,
        Object.assign({ email: em, date: day, in: FieldValue.serverTimestamp(), by: req.auth.uid }, dist),
        { merge: true } /* 관리자가 퇴근만 먼저 적어 둔 날도 지우지 않게 */,
      );
      return { ok: true, d: g.d };
    }
    if (a && a.in) {
      if (a.out) return { ok: false, why: 'done' };
      tx.update(ref, Object.assign({ out: FieldValue.serverTimestamp() }, dist));
      return { ok: true, d: g.d };
    }
    /* 자정을 넘겨 퇴근: 새벽 6시 전이면 어제 기록에 */
    const y = (await tx.get(yref)).data();
    if (y && y.in && !y.out && kstMin(now) < NIGHT) {
      tx.update(yref, Object.assign({ out: FieldValue.serverTimestamp() }, dist));
      return { ok: true, d: g.d };
    }
    return { ok: false, why: 'noin' };
  });
});
function fixTxt(o) {
  return (
    attDayTxt(o.date) +
    (o.in ? ' · 출근 ' + o.in : '') +
    (o.out ? ' · 퇴근 ' + o.out : '') +
    (o.why ? ' · ' + String(o.why).slice(0, 60) : '')
  );
}
export const onAttFix = onDocumentCreated('attfix/{id}', async (ev) => {
  const o = ev.data && ev.data.data();
  if (!o || o.st !== 'wait' || !(await featOn('att'))) return;
  const to = (await adminUids()).filter((u) => u !== o.by);
  const who = o.by ? await nameOf(o.by) : o.email;
  const n = await sendTo(
    to,
    '🕘 출퇴근 수정 요청',
    who + ' · ' + fixTxt(o),
    APP + '#att/adm',
    'attfix_' + ev.params.id,
  );
  logger.info('출퇴근 수정 요청 알림', { n });
});
export const onAttFixDecided = onDocumentUpdated('attfix/{id}', async (ev) => {
  const a = ev.data.before.data(),
    b = ev.data.after.data();
  if (!b || a.st === b.st || (b.st !== 'ok' && b.st !== 'no') || !b.by || !(await featOn('att'))) return;
  const n = await sendTo(
    [b.by],
    b.st === 'ok' ? '✅ 출퇴근 기록을 수정했어요' : '출퇴근 수정 요청이 반려됐어요',
    fixTxt(b) + (b.decMemo ? ' · ' + b.decMemo : ''),
    APP + '#att',
    'attfixd_' + ev.params.id,
  );
  logger.info('출퇴근 수정 결과 알림', { n });
});
let missDone = '';
async function attMissDue(now) {
  if (kstMin(now) < 600 || missDone === kstDay(now)) return 0; /* 오전 10시부터 · 오늘 끝냈으면 다시 안 읽어요 */
  const ref = db.doc(dataPath('people/cfg'));
  const day = kstDay(now),
    y = addDay(day, -1);
  const go = await db.runTransaction(async (tx) => {
    const c = (await tx.get(ref)).data() || {};
    if (c.lastMiss === day) missDone = day;
    if (c.lastMiss === day || !isOn(c.off, 'att') || !c.attFrom || y < c.attFrom) return false;
    tx.set(ref, { lastMiss: day }, { merge: true });
    return c;
  });
  if (!go) return 0;
  const crew = ((await db.doc(dataPath('cal/crew')).get()).data() || {}).list || [];
  const types = ((await db.doc(dataPath('cal/cfg')).get()).data() || {}).types || [];
  const dd = (((await db.doc(dataPath('shifts/' + y.slice(0, 7))).get()).data() || {}).d || {})[y] || {};
  const offs = (await db.collection(dataPath('offreq')).where('date', '==', y).get()).docs
    .map((x) => x.data())
    .filter((o) => o.st === 'ok');
  const att = {};
  (await db.collection(dataPath('att')).where('date', '==', y).get()).docs.forEach(
    (x) => (att[x.data().email] = x.data()),
  );
  const miss = {};
  crew.forEach((c) => {
    const em = String(c.email || '').toLowerCase();
    if (!em || c.gone) return;
    const v = (dd.a || {})[c.id],
      off = offs.find((o) => twins(crew, c.id).includes(o.crew)) || null;
    const p = planOf(c, v, onDayOf(c, v, y), types, off, go);
    const m = missOf(p, att[em], y, day);
    if (m) miss[em] = m;
  });
  const ems = Object.keys(miss);
  if (!ems.length) return 0;
  const users = await activeStaff(await usersByEmail(ems));
  let n = 0;
  for (const uid of Object.keys(users)) {
    const m = miss[users[uid].email];
    n += await sendTo(
      [uid],
      '🕘 ' + (m === 'in' ? '출근' : '퇴근') + ' 기록이 없어요',
      attDayTxt(y) + ' 근무 · 마이페이지 → 근태 관리에서 수정 요청을 보내 주세요',
      APP + '#att',
      'attmiss_' + y,
    );
  }
  logger.info('출퇴근 누락 알림', { n, people: ems.length });
  return n;
}
export { attMissDue };
