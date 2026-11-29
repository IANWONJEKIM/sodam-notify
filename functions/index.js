/* 소담상회 올인원 앱 · 서버 (Cloud Functions, 서울 지역)
   새 메시지·스레드 답글이 생기면 받을 사람을 골라 휴대폰·PC로 알림(FCM)을 보내요.
   받을 사람 규칙은 decide.js (앱과 테스트가 같이 써요).
   토큰: users/{uid}/tokens/{id} {t, at, dev} — 앱에서 '알림 켜기'를 누르면 저장돼요. */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { setGlobalOptions, logger } from 'firebase-functions/v2';
import { shouldNotify } from './decide.js';

initializeApp();
setGlobalOptions({ region: 'asia-northeast3', maxInstances: 5, memory: '256MiB' });
const db = getFirestore();
const EMU = process.env.FUNCTIONS_EMULATOR === 'true';
const APP = 'https://ianwonjekim.github.io/sodam-notify/app/';

/* 사람 이름: 표시 이름 → 관리자가 등록한 이름 → 구글 이름 */
async function nameOf(uid) {
  const u = (await db.doc('users/' + uid).get()).data() || {};
  if (u.dname) return u.dname;
  if (u.email) {
    const st = (await db.doc('staff/' + u.email).get()).data();
    if (st && st.name) return st.name;
  }
  return u.name || '소담상회';
}
/* Gmail 목록 → 앱에 로그인한 적 있는 사람(uid)과 그 사람 문서 */
async function usersByEmail(emails) {
  const out = {};
  for (let i = 0; i < emails.length; i += 30) {
    const s = await db
      .collection('users')
      .where('email', 'in', emails.slice(i, i + 30))
      .get();
    s.forEach((d) => (out[d.id] = d.data()));
  }
  return out;
}
async function usersByUid(uids) {
  const out = {};
  await Promise.all(
    uids.map(async (u) => {
      const d = await db.doc('users/' + u).get();
      if (d.exists) out[u] = d.data();
    }),
  );
  return out;
}
/* 직원 명단에서 빠졌거나 막힌 사람은 빼요 (원제님 계정은 늘 직원) */
async function activeStaff(users) {
  const out = {};
  await Promise.all(
    Object.keys(users).map(async (uid) => {
      const e = users[uid].email;
      if (e === 'wonjea47@gmail.com') return (out[uid] = users[uid]);
      const st = e && (await db.doc('staff/' + e).get()).data();
      if (st && st.active !== false) out[uid] = users[uid];
    }),
  );
  return out;
}
function preview(m) {
  let t = String(m.text || '')
    .replace(/[*_~`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t && m.files && m.files.length) {
    const n = m.files.filter((f) => f.k === 'img').length;
    t = n === m.files.length ? '사진 ' + n + '장' : '파일 ' + m.files.length + '개';
  } else if (m.files && m.files.length) t += ' 📎';
  if (!t && m.fwd) t = '전달한 메시지';
  return t.slice(0, 120);
}

/* 받을 사람마다 판단해서 토큰으로 보내요. 안 쓰는 토큰은 지워요 */
async function deliver(users, info, link, title, body, tag) {
  const now = Date.now();
  const to = Object.keys(users).filter((uid) =>
    shouldNotify(
      { prefs: users[uid].prefs, mute: !!((users[uid].side || {}).mute || {})[info.key] },
      { kind: info.kind, men: info.men, urg: info.urg, uid: info.from, mine: (info.mine || []).indexOf(uid) >= 0 },
      uid,
      now,
    ),
  );
  if (!to.length) return 0;
  const toks = [];
  await Promise.all(
    to.map(async (uid) => {
      const s = await db.collection('users/' + uid + '/tokens').get();
      s.forEach((d) => d.data().t && toks.push({ t: d.data().t, ref: d.ref }));
    }),
  );
  if (!toks.length) return 0;
  if (EMU) {
    logger.info('[에뮬레이터] 알림 보낼 곳', { to, n: toks.length, title, body, link });
    return toks.length;
  }
  const res = await getMessaging().sendEach(
    toks.map((x) => ({
      token: x.t,
      data: { title, body, link, tag },
      webpush: { headers: { Urgency: 'high', TTL: '86400' }, fcmOptions: { link } },
      android: { priority: 'high' },
    })),
  );
  const bad = [];
  res.responses.forEach((r, i) => {
    const c = r.error && r.error.code;
    if (c === 'messaging/registration-token-not-registered' || c === 'messaging/invalid-registration-token')
      bad.push(toks[i].ref.delete());
  });
  await Promise.all(bad);
  return res.successCount;
}

/* 채널 메시지 */
export const onChannelMsg = onDocumentCreated('channels/{cid}/msgs/{mid}', async (ev) => {
  const m = ev.data && ev.data.data();
  if (!m || m.sys || m.del) return;
  const { cid, mid } = ev.params;
  const c = (await db.doc('channels/' + cid).get()).data();
  if (!c) return;
  const users = await activeStaff(await usersByEmail(c.mem || []));
  const who = await nameOf(m.uid);
  const n = await deliver(
    users,
    { key: 'c_' + cid, kind: 'c', men: m.men, from: m.uid },
    APP + '#m/c/' + cid + '/' + mid,
    (c.kind === 'proj' ? '▦ ' : '# ') + c.name,
    who + ': ' + preview(m),
    'c_' + cid,
  );
  logger.info('채널 알림', { cid, n });
});
/* DM · 그룹 DM */
export const onDmMsg = onDocumentCreated('dms/{did}/msgs/{mid}', async (ev) => {
  const m = ev.data && ev.data.data();
  if (!m || m.sys || m.del) return;
  const { did, mid } = ev.params;
  const d = (await db.doc('dms/' + did).get()).data();
  if (!d) return;
  const users = await activeStaff(await usersByUid(d.m || []));
  const who = await nameOf(m.uid);
  const n = await deliver(
    users,
    { key: 'd_' + did, kind: 'd', men: m.men, urg: !!m.urg, from: m.uid },
    APP + '#m/d/' + did + '/' + mid,
    d.g ? who + ' (그룹 DM)' : who,
    (d.g ? who + ': ' : '') + preview(m),
    'd_' + did,
  );
  logger.info('DM 알림', { did, n });
});
/* 스레드 답글: 원래 글쓴이·답글 단 사람(ru)·나를 부른 사람 */
async function onReply(k, cid, mid, rid, m) {
  if (!m || m.del) return;
  const conv = (await db.doc((k === 'c' ? 'channels/' : 'dms/') + cid).get()).data();
  if (!conv) return;
  const root = (await db.doc((k === 'c' ? 'channels/' : 'dms/') + cid + '/msgs/' + mid).get()).data() || {};
  const users = await activeStaff(k === 'c' ? await usersByEmail(conv.mem || []) : await usersByUid(conv.m || []));
  const who = await nameOf(m.uid);
  const where = k === 'c' ? (conv.kind === 'proj' ? '▦ ' : '# ') + conv.name : '스레드';
  const n = await deliver(
    users,
    {
      key: k + '_' + cid,
      kind: 'thread',
      men: m.men,
      from: m.uid,
      mine: [root.uid].concat(root.ru || []),
    },
    APP + '#m/' + k + '/' + cid + '/' + mid + '/' + rid,
    where + ' · 스레드',
    who + ': ' + preview(m),
    'th_' + mid,
  );
  logger.info('스레드 알림', { cid, mid, n });
}
export const onChannelReply = onDocumentCreated('channels/{cid}/msgs/{mid}/replies/{rid}', (ev) =>
  onReply('c', ev.params.cid, ev.params.mid, ev.params.rid, ev.data && ev.data.data()),
);
export const onDmReply = onDocumentCreated('dms/{did}/msgs/{mid}/replies/{rid}', (ev) =>
  onReply('d', ev.params.did, ev.params.mid, ev.params.rid, ev.data && ev.data.data()),
);
