/* 🔴 앱 아이콘 배지 (원제님 2026-12-31): 알림을 보낼 때 받는 사람이 확인할 것 수를 세어 같이 보내요 → 앱이 닫혀 있어도 아이콘 숫자가 맞아요
   숫자를 표시할 수 있는 아이폰으로 보낼 때만 세요 (안드로이드는 휴대폰이 안 지운 알림을 보고 알아서 표시) · 계산 = badgerules.js
   못 세면 null → 알림은 그대로 가고 아이콘 숫자만 안 바뀌어요 */
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { featOn } from './feats.js';
import { badgeActs, chLive, convNew, othersN } from './badgerules.js';

const MAX = 100;
const ms = (t) => (t && t.toMillis ? t.toMillis() : 0);

/* now = 지금 알리는 메시지 {k, cid, mid, rid, men, root}
   대화의 '마지막 메시지'와 활동 기록은 보낸 사람의 앱이 메시지 바로 뒤에 남겨서, 서버가 먼저 셀 수 있어요 → 없으면 더해요 */
async function count(uid, now, F) {
  const db = getFirestore(),
    me = db.doc('users/' + uid);
  const u = (await me.get()).data() || {};
  const [dms, chs, sr] = await Promise.all([
    db.collection('dms').where('m', 'array-contains', uid).get(),
    db
      .collection('channels')
      .where('mem', 'array-contains', String(u.email || ''))
      .get(),
    me.collection('reads').doc('act').get(),
  ]);
  const mute = (u.side || {}).mute || [],
    seen = ms((sr.data() || {}).at),
    conv = {}; /* 안 읽은 메시지를 세는 대화 */
  dms.forEach((d) => (conv['d_' + d.id] = d));
  chs.forEach((d) => chLive(d.data(), F.proj) && (conv['c_' + d.id] = d));
  mute.forEach((k) => delete conv[k]);
  const nNew = async (key) => {
    const d = conv[key],
      x = d.data(),
      this1 = now.k + '_' + now.cid === key && !now.rid;
    if (!this1 && !(x.lastAt && !(x.last && x.last.by === uid))) return 0;
    const rd = ((await me.collection('reads').doc(key).get()).data() || {}).at;
    const isNew = convNew({ last: x.last, lastMs: ms(x.lastAt) }, ms(rd), uid);
    if (!this1 && !isNew) return 0;
    const M = d.ref.collection('msgs');
    const s = await (rd ? M.where('at', '>', rd).orderBy('at') : M.orderBy('at', 'desc'))
      .limit(MAX)
      .select('uid', 'del')
      .get();
    return Math.max(
      othersN(
        s.docs.map((m) => m.data()),
        uid,
      ),
      isNew ? 1 : 0,
    );
  };
  const acts = async () => {
    const q = me.collection('act');
    const s = await (sr.exists ? q.where('at', '>', sr.data().at) : q).orderBy('at', 'desc').limit(60).get();
    const L = s.docs.map((d) => ({ ...d.data(), id: d.id, ms: ms(d.data().at) }));
    const add = (t, id) =>
      L.some((a) => a.id === id) || L.push({ id, t, k: now.k, cid: now.cid, rid: now.rid || '', ms: Date.now() });
    if ((now.men || []).indexOf(uid) >= 0) add('men', 'men_' + (now.rid || now.mid));
    if (now.rid && now.root === uid) add('rp', 'rp_' + now.rid);
    const proj = {};
    if (!F.proj)
      await Promise.all(
        [...new Set(L.filter((a) => a.k === 'c' && a.cid).map((a) => a.cid))].map(async (c) => {
          proj[c] = ((await db.doc('channels/' + c).get()).data() || {}).kind === 'proj';
        }),
      );
    return badgeActs(L, seen, { on: (k) => F[k], isProj: (c) => !!proj[c], counted: (k) => !!conv[k] });
  };
  const N = await Promise.all([acts(), ...Object.keys(conv).map(nNew)]);
  return N.reduce((a, b) => a + b, 0);
}
/* 받을 사람들의 배지 숫자 {uid: 수} (기능을 껐거나 아이폰이 없으면 빈 것) */
export async function badgeCounts(uids, now) {
  const out = {};
  try {
    if (!uids.length || !(await featOn('icn'))) return out;
    const [kudo, proj] = await Promise.all([featOn('kudo'), featOn('proj')]);
    await Promise.all(uids.map(async (u) => (out[u] = await count(u, now || {}, { kudo, proj }))));
  } catch (e) {
    logger.warn('아이콘 배지 세기 실패', { e: String(e) });
  }
  return out;
}
