/* 📁 프로젝트 알림 (검수 3단계 2026-12-20, index.js 에서 나눔): 업무 댓글 · 프로젝트 초대 · 업무 담당 지정 */
/* 업무 댓글: 담당자·업무를 만든 사람·댓글에서 부른 사람 (프로젝트 멤버 안에서) · 누르면 그 업무 */
import { featOn } from './feats.js';
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { db, activeStaff, usersByEmail, nameOf, deliver, APP, preview, sendTo } from './fn_base.js';
export const onTaskComment = onDocumentCreated('channels/{cid}/tasks/{tid}/cmts/{xid}', async (ev) => {
  const m = ev.data && ev.data.data();
  if (!m) return;
  const { cid, tid } = ev.params;
  const c = (await db.doc('channels/' + cid).get()).data();
  const t = (await db.doc('channels/' + cid + '/tasks/' + tid).get()).data();
  if (!c || !t || !(await featOn('proj'))) return;
  const users = await activeStaff(await usersByEmail(c.mem || []));
  const mine = Object.keys(users).filter((u) => u === t.by || (t.who || []).indexOf(users[u].email) >= 0);
  const who = await nameOf(m.uid);
  const n = await deliver(
    users,
    { key: 'c_' + cid, kind: 'thread', men: m.men, from: m.uid, mine, text: m.text },
    APP + '#t/' + cid + '/' + tid,
    '▦ ' + c.name + ' · ' + String(t.title || '업무').slice(0, 40),
    who + ': ' + preview(m),
    'tk_' + tid,
  );
  logger.info('업무 댓글 알림', { cid, tid, n });
});

/* ══ 프로젝트 초대 · 업무 담당 알림 (원제님 2026-12-08) ══
   알림 시간과 상관없이 바로 + 활동 탭에 남겨요 (t:'proj' 초대 · t:'tk' 담당) */
async function noteAct(uids, id, a, title, body, link) {
  if (!uids.length) return 0;
  await Promise.all(
    uids.map((u) => db.doc('users/' + u + '/act/' + id).set(Object.assign({ at: FieldValue.serverTimestamp() }, a))),
  );
  return sendTo(uids, title, body, link, id);
}
async function projInvite(cid, c, added, by) {
  if (c.kind !== 'proj' || c.done === true || !added.length || !(await featOn('proj'))) return;
  const users = await activeStaff(await usersByEmail(added));
  const to = Object.keys(users).filter((u) => u !== by);
  const who = by ? await nameOf(by) : '';
  const n = await noteAct(
    to,
    'pj_' + cid,
    { t: 'proj', from: by || '', k: 'c', cid, text: String(c.name || '').slice(0, 120) },
    '▦ 새 프로젝트에 초대됐어요',
    (c.name || '프로젝트') + (who ? ' · ' + who + '님이 초대' : ''),
    APP + '#p/' + cid,
  );
  logger.info('프로젝트 초대 알림', { cid, n });
}
export const onProjCreated = onDocumentCreated('channels/{cid}', async (ev) => {
  const c = ev.data && ev.data.data();
  if (c) await projInvite(ev.params.cid, c, c.mem || [], c.by || '');
});
export const onProjMem = onDocumentUpdated('channels/{cid}', async (ev) => {
  const a = ev.data.before.data() || {},
    b = ev.data.after.data() || {};
  await projInvite(
    ev.params.cid,
    b,
    (b.mem || []).filter((e) => (a.mem || []).indexOf(e) < 0),
    b.ub || '',
  );
});
export const onTaskWho = onDocumentWritten('channels/{cid}/tasks/{tid}', async (ev) => {
  const a = (ev.data.before && ev.data.before.data()) || null,
    b = (ev.data.after && ev.data.after.data()) || null;
  if (!b) return;
  const added = (b.who || []).filter((e) => !a || (a.who || []).indexOf(e) < 0);
  if (!added.length || !(await featOn('proj'))) return;
  const { cid, tid } = ev.params;
  const c = (await db.doc('channels/' + cid).get()).data();
  if (!c || (c.kind === 'proj' && c.done === true)) return;
  const by = (a ? b.ub : b.by) || '';
  const users = await activeStaff(await usersByEmail(added.filter((e) => (c.mem || []).indexOf(e) >= 0)));
  const to = Object.keys(users).filter((u) => u !== by);
  const who = by ? await nameOf(by) : '';
  const n = await noteAct(
    to,
    'tk_' + tid,
    { t: 'tk', from: by, k: 'c', cid, tid, text: String(b.title || '업무').slice(0, 120) },
    '▦ ' + (c.name || '프로젝트') + ' · 업무 담당이 됐어요',
    String(b.title || '업무').slice(0, 60) + (who ? ' · ' + who + '님이 지정' : ''),
    APP + '#t/' + cid + '/' + tid,
  );
  logger.info('업무 담당 알림', { cid, tid, n });
});
