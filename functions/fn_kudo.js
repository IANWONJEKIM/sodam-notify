/* 👏 칭찬 알림 (원제님 2026-12-24): 받은 사람 모두에게 휴대폰 알림 + 활동(act/kd_{칭찬 id}, t:'kudo')
   각자 정한 알림 시간을 지켜요 (시간 밖이면 활동에만 남음) · 칭찬을 삭제하면 활동에서도 빠져요 */
import { featOn } from './feats.js';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { db, activeStaff, usersByEmail, nameOf, deliver, APP } from './fn_base.js';
import { kudoTo } from './peoplerules.js';
export const onKudo = onDocumentWritten('kudo/{id}', async (ev) => {
  const a = ev.data.before && ev.data.before.data(),
    b = ev.data.after && ev.data.after.data(),
    k = b || a;
  if (!k || (a && b)) return;
  const id = 'kd_' + ev.params.id;
  const all = await usersByEmail(kudoTo(k));
  if (!b) {
    await Promise.all(Object.keys(all).map((u) => db.doc('users/' + u + '/act/' + id).delete()));
    return;
  }
  if (!(await featOn('kudo'))) return;
  const users = await activeStaff(all);
  delete users[k.from];
  const to = Object.keys(users);
  const text = String(k.text || '').slice(0, 120);
  await Promise.all(
    to.map((u) =>
      db.doc('users/' + u + '/act/' + id).set({ t: 'kudo', from: k.from, text, at: FieldValue.serverTimestamp() }),
    ),
  );
  const n = await deliver(
    users,
    { key: '', kind: 'thread', men: to, from: k.from, mine: to },
    APP + '#kudo',
    '👏 ' + (await nameOf(k.from)) + '님이 칭찬을 보냈어요',
    text,
    id,
  );
  logger.info('칭찬 알림', { to: to.length, n });
});
