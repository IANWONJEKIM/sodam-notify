/* 🧰 서버 공통 (검수 3단계 2026-12-20, index.js 에서 나눔): 시작 설정 · db · 사람 찾기 · 알림 보내기(sendTo) · 권한 확인 · 토스 비밀값 이름 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { HttpsError } from 'firebase-functions/v2/https';
import { setGlobalOptions, logger } from 'firebase-functions/v2';
import { shouldNotify } from './decide.js';
import { findUrls, fetchPreview } from './preview.js';
import { defineSecret } from 'firebase-functions/params';
import { OWNER } from './owner.js';
import { badgeCounts } from './badge.js';
initializeApp();
setGlobalOptions({ region: 'asia-northeast3', maxInstances: 5, memory: '256MiB' });
const db = getFirestore();
const EMU = process.env.FUNCTIONS_EMULATOR === 'true';
const APP = 'https://ianwonjekim.github.io/sodam-notify/app/';
/* 토스플레이스 Open API 키 (원제님이 firebase functions:secrets:set 으로 직접 넣어요 · 저장소엔 없어요) */
/* 매장마다 토스 개발자센터 앱이 따로라(store·eats) 키·웹훅 비밀값도 매장마다 */
const TOSS = {
  sang: {
    a: defineSecret('TOSS_SANG_ACCESS_KEY'),
    s: defineSecret('TOSS_SANG_SECRET_KEY'),
    w: defineSecret('TOSS_SANG_WEBHOOK_SECRET'),
  },
  eats: {
    a: defineSecret('TOSS_EATS_ACCESS_KEY'),
    s: defineSecret('TOSS_EATS_SECRET_KEY'),
    w: defineSecret('TOSS_EATS_WEBHOOK_SECRET'),
  },
};
const TOSS_API = [TOSS.sang.a, TOSS.sang.s, TOSS.eats.a, TOSS.eats.s];
const TOSS_ALL = TOSS_API.concat([TOSS.sang.w, TOSS.eats.w]);
function sv(p) {
  try {
    return p.value() || '';
  } catch {
    return '';
  }
}
/* {sang:{a,s}, eats:{a,s}} */
function tossKeys() {
  const o = {};
  Object.keys(TOSS).forEach((k) => (o[k] = { a: sv(TOSS[k].a), s: sv(TOSS[k].s) }));
  return o;
}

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
      if (e === OWNER) return (out[uid] = users[uid]);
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
      { prefs: users[uid].prefs, mute: ((users[uid].side || {}).mute || []).indexOf(info.key) >= 0 },
      {
        kind: info.kind,
        men: info.men,
        urg: info.urg,
        uid: info.from,
        mine: (info.mine || []).indexOf(uid) >= 0,
        text: info.text,
      },
      uid,
      now,
    ),
  );
  return sendTo(to, title, body, link, tag, info.now);
}
/* 알림 링크에 받는 사람 표시(?u=uid): 한 기기에 여러 계정이 있으면 앱이 그 계정으로 바꿔 열어요 (accounts.js) */
function forUser(link, uid) {
  const i = link.indexOf('#'),
    a = i < 0 ? link : link.slice(0, i),
    h = i < 0 ? '' : link.slice(i);
  return a + (a.indexOf('?') < 0 ? '?' : '&') + 'u=' + encodeURIComponent(uid) + h;
}
/* 이 사람들의 기기로 바로 보내요 (알림 시간 판단은 부르는 쪽에서) */
async function sendTo(to, title, body, link, tag, now) {
  if (!to.length) return 0;
  const toks = [];
  await Promise.all(
    to.map(async (uid) => {
      const s = await db.collection('users/' + uid + '/tokens').get();
      s.forEach((d) => d.data().t && toks.push({ t: d.data().t, ref: d.ref, uid, ios: d.data().dev === '아이폰' }));
    }),
  );
  if (!toks.length) return 0;
  const cnt = await badgeCounts([...new Set(toks.filter((x) => x.ios).map((x) => x.uid))], now);
  if (EMU) {
    logger.info('[에뮬레이터] 알림 보낼 곳', { to, n: toks.length, title, body, link, cnt });
    return toks.length;
  }
  const res = await getMessaging().sendEach(
    toks.map((x) => ({
      token: x.t,
      data: {
        title,
        body,
        link: forUser(link, x.uid),
        tag,
        ...(x.ios && cnt[x.uid] != null ? { n: String(cnt[x.uid]), uid: x.uid } : {}),
      },
      webpush: { headers: { Urgency: 'high', TTL: '86400' }, fcmOptions: { link: forUser(link, x.uid) } },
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

/* 링크 미리보기: 글에 링크가 있으면 페이지 정보를 읽어 메시지에 lp로 붙여요 (최대 2개) */
async function addPreview(ref, m) {
  if (!m || m.lp || m.lpOff || m.del) return;
  const urls = findUrls(m.text, 2);
  if (!urls.length) return;
  const got = (await Promise.all(urls.map((u) => fetchPreview(u).catch(() => null)))).filter(Boolean);
  if (got.length) await ref.update({ lp: got }).catch(() => {});
}
async function claim(ref, from, to) {
  return db.runTransaction(async (t) => {
    const d = await t.get(ref);
    if (!d.exists || d.data().st !== from) return null;
    t.update(ref, { st: to, sAt: Date.now() }); /* sAt: 보내기 시작한 시각 (멈춘 것 되살릴 때) */
    return d.data();
  });
}
async function canSee(uid, email, k, cid) {
  /* 대화 id 모양 확인 ('/' 가 들어가면 다른 문서를 가리킬 수 있어요) */
  if (!email || !/^[A-Za-z0-9_-]{1,80}$/.test(String(cid || ''))) return null;
  if (email !== OWNER) {
    const st = (await db.doc('staff/' + email).get()).data();
    if (!st || st.active === false) return null;
  }
  const conv = (await db.doc((k === 'c' ? 'channels/' : 'dms/') + cid).get()).data();
  if (!conv) return null;
  if (k === 'c' ? conv.priv === true && (conv.mem || []).indexOf(email) < 0 : (conv.m || []).indexOf(uid) < 0)
    return null;
  return conv;
}
async function isAdminReq(req) {
  const e =
    req.auth && req.auth.token && req.auth.token.email_verified && String(req.auth.token.email || '').toLowerCase();
  if (!e) return false;
  if (e === OWNER) return true;
  const st = (await db.doc('staff/' + e).get()).data();
  return !!(st && st.active !== false && st.admin === true);
}
async function adminOnly(req) {
  if (!(await isAdminReq(req))) throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
}
async function isStaffReq(req) {
  const e =
    req.auth && req.auth.token && req.auth.token.email_verified && String(req.auth.token.email || '').toLowerCase();
  if (!e) return false;
  if (e === OWNER) return true;
  const st = (await db.doc('staff/' + e).get()).data();
  return !!(st && st.active !== false);
}
async function adminUids() {
  const s = await db.collection('staff').where('admin', '==', true).get();
  const emails = s.docs.filter((d) => d.data().active !== false).map((d) => d.id);
  if (emails.indexOf(OWNER) < 0) emails.push(OWNER);
  return Object.keys(await usersByEmail(emails));
}
async function ordererUids() {
  const s = await db.collection('staff').get();
  const emails = s.docs
    .filter((d) => {
      const x = d.data();
      return x.active !== false && (x.admin === true || (x.teams || []).indexOf('MD') >= 0);
    })
    .map((d) => d.id);
  if (emails.indexOf(OWNER) < 0) emails.push(OWNER);
  return Object.keys(await usersByEmail(emails));
}
async function byName(o) {
  return o.byN || (o.by ? await nameOf(o.by) : '');
}
async function convUids(k, conv) {
  const users = k === 'c' ? await usersByEmail(conv.mem || []) : await usersByUid(conv.m || []);
  return Object.keys(await activeStaff(users));
}
const POLL_X = { canSee, convUids, sendTo, APP };
export {
  addPreview,
  db,
  activeStaff,
  usersByEmail,
  nameOf,
  deliver,
  APP,
  preview,
  usersByUid,
  sendTo,
  isStaffReq,
  canSee,
  POLL_X,
  EMU,
  adminUids,
  claim,
  TOSS_API,
  tossKeys,
  adminOnly,
  ordererUids,
  byName,
  TOSS_ALL,
  sv,
  TOSS,
};
