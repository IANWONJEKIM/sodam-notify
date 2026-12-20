/* 소담상회 올인원 앱 · 서버 (Cloud Functions, 서울 지역)
   새 메시지·스레드 답글이 생기면 받을 사람을 골라 휴대폰·PC로 알림(FCM)을 보내요.
   받을 사람 규칙은 decide.js (앱과 테스트가 같이 써요).
   토큰: users/{uid}/tokens/{id} {t, at, dev} — 앱에서 '알림 켜기'를 누르면 저장돼요. */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import {
  onDocumentCreated,
  onDocumentUpdated,
  onDocumentDeleted,
  onDocumentWritten,
} from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { setGlobalOptions, logger } from 'firebase-functions/v2';
import { shouldNotify } from './decide.js';
import { findUrls, fetchPreview } from './preview.js';
import {
  SOURCES,
  serverEmail,
  saveConn,
  syncOne,
  syncDue,
  dataPath,
  buildInv,
  readPlugin,
  PLUG_STALE,
  nameLink,
} from './sheets.js';
import { hashOf } from './sheetparse.js';
import {
  cleanPush,
  keyHash,
  pairKeyOk,
  pairNext,
  fpOf,
  diagOf,
  STOCK_MID,
  keyOkAny,
  approvedHashes,
  MAXDEV,
} from './stockrules.js';
import { runWf, runSchedWfs, wfsOf, newReacts, once } from './wf.js';
import { hookKey, readBody, rateNext } from './hookrules.js';
import { workDays, buildIcs, feedKey, addDay, rosterDays, onDayOf } from './calrules.js';
import { pollCall, pollDue } from './poll.js';
import { geoCheck, kstDay, kstMin, planOf, missOf, DEF as ATT_DEF } from './attrules.js';
import { rosterHtml } from './rosterpage.js';
import { randomBytes } from 'crypto';
import { bizPost, runBizDaily } from './biz.js';
import { gcalIn, gcalDue } from './gcalin.js';
export { settlePinSet, settleUnlock, settleSheet, settleMailKey, settleMail } from './settle.js';
import { oreqTitle, oreqChange, poChange, kvCard, oreqBrands, mdS } from './bizrules.js';
import { defineSecret } from 'firebase-functions/params';
import { storeOf, sigOk, STORE_ID } from './tossrules.js';
import { tossDue, backfill, onOrderEvent, tossInfo, pvDue, oldListDue } from './toss.js';
import { dayoutDue, dayoutAct } from './dayout.js';
import { ckDueKey, cycId, wkOf as pWkOf } from './peoplerules.js';
import { healthStep, JOB_NAMES } from './healthrules.js';
import { OWNER } from './owner.js';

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
      { prefs: users[uid].prefs, mute: !!((users[uid].side || {}).mute || {})[info.key] },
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
  return sendTo(to, title, body, link, tag);
}
/* 알림 링크에 받는 사람 표시(?u=uid): 한 기기에 여러 계정이 있으면 앱이 그 계정으로 바꿔 열어요 (accounts.js) */
function forUser(link, uid) {
  const i = link.indexOf('#'),
    a = i < 0 ? link : link.slice(0, i),
    h = i < 0 ? '' : link.slice(i);
  return a + (a.indexOf('?') < 0 ? '?' : '&') + 'u=' + encodeURIComponent(uid) + h;
}
/* 이 사람들의 기기로 바로 보내요 (알림 시간 판단은 부르는 쪽에서) */
async function sendTo(to, title, body, link, tag) {
  if (!to.length) return 0;
  const toks = [];
  await Promise.all(
    to.map(async (uid) => {
      const s = await db.collection('users/' + uid + '/tokens').get();
      s.forEach((d) => d.data().t && toks.push({ t: d.data().t, ref: d.ref, uid }));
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
      data: { title, body, link: forUser(link, x.uid), tag },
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

/* 채널 메시지 */
export const onChannelMsg = onDocumentCreated('channels/{cid}/msgs/{mid}', async (ev) => {
  const m = ev.data && ev.data.data();
  if (!m || m.sys || m.del) return;
  const { cid, mid } = ev.params;
  const lp = addPreview(ev.data.ref, m);
  const c = (await db.doc('channels/' + cid).get()).data();
  if (!c) return lp;
  const users = await activeStaff(await usersByEmail(c.mem || []));
  const who = m.bot ? (m.bot.k === 'hook' ? '🔗 ' : m.bot.k === 'biz' ? '' : '⚡ ') + m.bot.n : await nameOf(m.uid);
  const n = await deliver(
    users,
    { key: 'c_' + cid, kind: 'c', men: m.men, from: m.uid, text: m.text },
    APP + '#m/c/' + cid + '/' + mid,
    (c.kind === 'proj' ? '▦ ' : '# ') + c.name,
    who + ': ' + preview(m),
    'c_' + cid,
  );
  logger.info('채널 알림', { cid, n });
  await lp;
});
/* DM · 그룹 DM */
export const onDmMsg = onDocumentCreated('dms/{did}/msgs/{mid}', async (ev) => {
  const m = ev.data && ev.data.data();
  if (!m || m.sys || m.del) return;
  const { did, mid } = ev.params;
  const lp = addPreview(ev.data.ref, m);
  const d = (await db.doc('dms/' + did).get()).data();
  if (!d) return lp;
  const users = await activeStaff(await usersByUid(d.m || []));
  const who = await nameOf(m.uid);
  const n = await deliver(
    users,
    { key: 'd_' + did, kind: 'd', men: m.men, urg: !!m.urg, from: m.uid, text: m.text },
    APP + '#m/d/' + did + '/' + mid,
    d.g ? who + ' (그룹 DM)' : who,
    (d.g ? who + ': ' : '') + preview(m),
    'd_' + did,
  );
  logger.info('DM 알림', { did, n });
  await lp;
});
/* 스레드 답글: 원래 글쓴이·답글 단 사람(ru)·나를 부른 사람 */
async function onReply(k, cid, mid, rid, m, ref) {
  if (!m || m.del) return;
  const lp = addPreview(ref, m);
  const conv = (await db.doc((k === 'c' ? 'channels/' : 'dms/') + cid).get()).data();
  if (!conv) return lp;
  const root = (await db.doc((k === 'c' ? 'channels/' : 'dms/') + cid + '/msgs/' + mid).get()).data() || {};
  const users = await activeStaff(k === 'c' ? await usersByEmail(conv.mem || []) : await usersByUid(conv.m || []));
  const who = m.bot ? (m.bot.k === 'hook' ? '🔗 ' : '⚡ ') + m.bot.n : await nameOf(m.uid);
  const where = k === 'c' ? (conv.kind === 'proj' ? '▦ ' : '# ') + conv.name : '스레드';
  const n = await deliver(
    users,
    {
      key: k + '_' + cid,
      kind: 'thread',
      men: m.men,
      from: m.uid,
      mine: [root.uid].concat(root.ru || []),
      text: m.text,
    },
    APP + '#m/' + k + '/' + cid + '/' + mid + '/' + rid,
    where + ' · 스레드',
    who + ': ' + preview(m),
    'th_' + mid,
  );
  logger.info('스레드 알림', { cid, mid, n });
  await lp;
}
export const onChannelReply = onDocumentCreated('channels/{cid}/msgs/{mid}/replies/{rid}', (ev) =>
  onReply('c', ev.params.cid, ev.params.mid, ev.params.rid, ev.data && ev.data.data(), ev.data && ev.data.ref),
);
export const onDmReply = onDocumentCreated('dms/{did}/msgs/{mid}/replies/{rid}', (ev) =>
  onReply('d', ev.params.did, ev.params.mid, ev.params.rid, ev.data && ev.data.data(), ev.data && ev.data.ref),
);

/* ══ 예약 보내기 · 나중에 알려줘 (1분마다) ══
   users/{uid}/sched/{id} {k, cid, th(스레드 원래 글 id|''), text, men, files, at(보낼 시각 ms), st 'wait'|'sending'|'sent'|'fail'}
   users/{uid}/rem/{id}   {k, cid, mid, rid, text, from, at, st 'wait'|'done'}
   서버가 보낼 때 그 사람이 아직 직원이고 그 대화를 볼 수 있는지 다시 확인해요. */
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
async function sendScheduled(ref, d) {
  const uid = ref.parent.parent.id;
  const me = (await db.doc('users/' + uid).get()).data() || {};
  const conv = await canSee(uid, me.email, d.k, d.cid);
  if (!conv) return ref.update({ st: 'fail', err: '이 대화를 볼 수 없어요' });
  /* 완료된 프로젝트는 읽기 전용 (규칙 chW 와 같이) */
  if (d.k === 'c' && conv.kind === 'proj' && conv.done === true)
    return ref.update({ st: 'fail', err: '완료된 프로젝트예요' });
  const base = (d.k === 'c' ? 'channels/' : 'dms/') + d.cid;
  const m = { uid, text: String(d.text || '').slice(0, 4000), at: FieldValue.serverTimestamp(), men: d.men || [] };
  if (d.files && d.files.length) {
    m.files = d.files;
    m.hasF = true;
  }
  let mid,
    rid = '';
  if (d.th) {
    const pr = db.doc(base + '/msgs/' + d.th);
    if (!(await pr.get()).exists) return ref.update({ st: 'fail', err: '원래 글이 지워졌어요' });
    rid = (await pr.collection('replies').add(m)).id;
    mid = d.th;
    await pr.update({
      rc: FieldValue.increment(1),
      lastReplyAt: FieldValue.serverTimestamp(),
      ru: FieldValue.arrayUnion(uid),
    });
  } else {
    mid = (await db.collection(base + '/msgs').add(m)).id;
    const n = (d.files || []).filter((f) => f.k === 'img').length;
    const last = String(d.text || '').trim() || (n ? '사진 ' + n + '장' : '파일');
    /* 채널 문서는 관리자도 읽어서, 채널엔 글을 남기지 않아요 (DM 만) */
    const lastV = d.k === 'c' ? { by: uid } : { text: last.slice(0, 80), by: uid };
    await db.doc(base).update({ last: lastV, lastAt: FieldValue.serverTimestamp() });
  }
  /* 나를 부른 사람의 '내 활동'에도 남겨요 (앱에서 보낼 때와 같게) */
  await Promise.all(
    (d.men || [])
      .filter((to) => to !== '*' && to !== uid)
      .map(async (to) => {
        const u = (await db.doc('users/' + to).get()).data();
        if (!u || !(await canSee(to, u.email, d.k, d.cid))) return;
        return db.doc('users/' + to + '/act/men_' + (rid || mid)).set({
          t: 'men',
          from: uid,
          k: d.k,
          cid: d.cid,
          mid,
          rid,
          text: String(d.text || '').slice(0, 120),
          at: FieldValue.serverTimestamp(),
        });
      }),
  );
  return ref.update({ st: 'sent', mid, rid, sentAt: FieldValue.serverTimestamp() });
}
async function sendReminder(ref, d) {
  const uid = ref.parent.parent.id;
  const me = (await db.doc('users/' + uid).get()).data() || {};
  const ok = d.cid ? await canSee(uid, me.email, d.k, d.cid) : true;
  const who = d.from ? await nameOf(d.from) : '';
  const link = d.cid ? APP + '#m/' + d.k + '/' + d.cid + '/' + d.mid + (d.rid ? '/' + d.rid : '') : APP;
  if (ok) {
    await db.doc('users/' + uid + '/act/rem_' + ref.id).set({
      t: 'rem',
      from: d.from || uid,
      k: d.k || '',
      cid: d.cid || '',
      mid: d.mid || '',
      rid: d.rid || '',
      text: String(d.text || '').slice(0, 120),
      at: FieldValue.serverTimestamp(),
    });
    /* 내가 정한 시각이라 알림 시간 밖이어도 보내요 */
    await sendTo([uid], '⏰ 나중에 알려줘', (who ? who + ': ' : '') + (d.text || '메시지'), link, 'rem_' + ref.id);
  }
  return ref.update({ st: 'done', doneAt: FieldValue.serverTimestamp() });
}
/* 🩺 작업 하나씩 따로 돌려요: 하나가 실패해도 나머지는 계속 + 성공·실패를 sys/health 에 (검수 A1·A3) */
async function runJobs(now, list) {
  const ref = db.doc(dataPath('sys/health'));
  const H = ((await ref.get().catch(() => null)) || { data: () => ({}) }).data() || {};
  const jobs = H.jobs || {},
    patch = {},
    warns = [];
  const day = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  let n = 0;
  for (const [name, fn] of list) {
    let r;
    try {
      n += (await fn()) || 0;
      r = { ok: true };
    } catch (e) {
      logger.error((JOB_NAMES[name] || name) + ' 실패', { e: String(e) });
      r = { ok: false, err: String((e && e.message) || e) };
    }
    const st = healthStep(jobs[name], r, now, day);
    if (st.patch) patch[name] = st.patch;
    if (st.warn) warns.push((JOB_NAMES[name] || name) + ': ' + st.patch.err.slice(0, 60));
  }
  if (Object.keys(patch).length) await ref.set({ jobs: patch }, { merge: true }).catch(() => {});
  if (warns.length && !EMU)
    await sendTo(
      await adminUids(),
      '🩺 서버 작업이 하루 넘게 실패하고 있어요',
      warns.join(' · ').slice(0, 180),
      APP,
      'health_' + day,
    ).catch(() => {});
  return n;
}
async function runSched(now) {
  let n = 0;
  const s = await db.collectionGroup('sched').where('st', '==', 'wait').where('at', '<=', now).limit(50).get();
  for (const doc of s.docs) {
    const d = await claim(doc.ref, 'wait', 'sending');
    if (!d) continue;
    try {
      await sendScheduled(doc.ref, d);
      n++;
    } catch (e) {
      logger.error('예약 보내기 실패', { path: doc.ref.path, e: String(e) });
      /* 그사이 문서가 지워졌을 수도 있어요 → 여기서 또 오류가 나도 나머지는 계속 */
      await doc.ref.update({ st: 'fail', err: '보내지 못했어요' }).catch(() => {});
    }
  }
  return n;
}
async function runRem(now) {
  let n = 0;
  const r = await db.collectionGroup('rem').where('st', '==', 'wait').where('at', '<=', now).limit(100).get();
  for (const doc of r.docs) {
    const d = await claim(doc.ref, 'wait', 'sending');
    if (!d) continue;
    try {
      await sendReminder(doc.ref, d);
      n++;
    } catch (e) {
      logger.error('리마인더 실패', { path: doc.ref.path, e: String(e) });
      await doc.ref.update({ st: 'done', err: String(e).slice(0, 200) }).catch(() => {});
    }
  }
  /* '보내는 중'에서 5분 넘게 멈춘 것(서버가 중간에 끊김)은 다시 기다림으로 */
  for (const g of ['sched', 'rem']) {
    const st = await db
      .collectionGroup(g)
      .where('st', '==', 'sending')
      .where('at', '<=', now - 5 * 60000)
      .limit(20)
      .get()
      .catch(() => null);
    for (const doc of st ? st.docs : []) {
      const x = doc.data();
      if (!x.sAt || x.sAt < now - 5 * 60000) await doc.ref.update({ st: 'wait' }).catch(() => {});
    }
  }
  return n;
}
async function runDue(now, tk) {
  const n = await runJobs(now, [
    ['sched', () => runSched(now)],
    ['rem', () => runRem(now)],
    ['wf', () => runSchedWfs(sendTo, APP)],
    ['biz', () => runBizDaily(now)],
    ['gcal', () => gcalDue(now)],
    ['toss', () => tossDue(now, tk)],
    ['pv', () => pvDue()],
    ['old', () => oldListDue()],
    ['people', () => peopleDue(now)],
    ['att', () => attMissDue(now)],
    ['poll', () => pollDue(now, POLL_X)],
    ['dayout', () => dayoutDue(now)],
  ]);
  if (n) logger.info('예약·리마인더·워크플로 처리', { n });
  return n;
}
/* 작업이 차례로 돌아서 넉넉하게 (기본 60초 → 300초, 검수 A2) */
export const tick = onSchedule(
  { schedule: 'every 1 minutes', timeZone: 'Asia/Seoul', retryCount: 0, timeoutSeconds: 300, secrets: TOSS_API },
  () => runDue(Date.now(), tossKeys()),
);
/* 👥 PEOPLE 주간 체크인 알림 (원제님 2026-12-08): 정한 요일·시각에 이번 주 체크인을 안 한 OKR 담당자에게 한 번 */
async function peopleDue(now) {
  const ref = db.doc(dataPath('people/cfg'));
  const cfg = (await ref.get()).data() || {};
  const key = ckDueKey(cfg, now);
  if (!key) return 0;
  const ok = await db.runTransaction(async (tx) => {
    const c = (await tx.get(ref)).data() || {};
    if (c.lastCk === key) return false;
    tx.set(ref, { lastCk: key }, { merge: true });
    return true;
  });
  if (!ok) return 0;
  const cyc = cycId(key, cfg.unit || 'q'),
    wk = pWkOf(key);
  const okrs = (await db.collection(dataPath('okr')).where('cyc', '==', cyc).get()).docs
    .map((d) => Object.assign({ id: d.id }, d.data()))
    .filter((o) => o.st !== 'closed');
  if (!okrs.length) return 0;
  const done = new Set(
    (await db.collection(dataPath('okrck')).where('wk', '==', wk).get()).docs.map((d) => d.data().okr),
  );
  const owners = [...new Set(okrs.filter((o) => !done.has(o.id)).map((o) => o.owner))];
  if (!owners.length) return 0;
  const to = Object.keys(await activeStaff(await usersByEmail(owners)));
  const n = await sendTo(
    to,
    '👥 이번 주 OKR 체크인',
    '지금 값과 자신감을 적어 주세요 · 1분이면 돼요',
    APP + '#people',
    'okrck_' + wk,
  );
  logger.info('OKR 체크인 알림', { n, owners: owners.length });
  return n;
}
/* 에뮬레이터 전용: 1분을 기다리지 않고 바로 처리 (배포되지 않아요) */
export const runDueNow = EMU
  ? onRequest(async (req, res) => res.json({ n: await runDue(Date.now(), tossKeys()) }))
  : undefined;

/* 업무 댓글: 담당자·업무를 만든 사람·댓글에서 부른 사람 (프로젝트 멤버 안에서) · 누르면 그 업무 */
export const onTaskComment = onDocumentCreated('channels/{cid}/tasks/{tid}/cmts/{xid}', async (ev) => {
  const m = ev.data && ev.data.data();
  if (!m) return;
  const { cid, tid } = ev.params;
  const c = (await db.doc('channels/' + cid).get()).data();
  const t = (await db.doc('channels/' + cid + '/tasks/' + tid).get()).data();
  if (!c || !t) return;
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
  if (c.kind !== 'proj' || c.done === true || !added.length) return;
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
  if (!added.length) return;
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

/* ══ 시트 연동 (설정 → 연동) ══ 관리자만 · 5분마다 가져오기 */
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
/* 📤 일별 매출 → 구글 시트 (dayout.js): 연결·지금 쓰기·끊기·보기 (관리자만) */
export const dayout = onCall({ timeoutSeconds: 120, memory: '512MiB' }, async (req) => {
  await adminOnly(req);
  return dayoutAct(req.data || {}, req.auth.uid, Date.now(), await serverEmail());
});
/* 🔗 상품 이름 연결 (옛 이름 매출을 지금 상품에 잇기 · inv/names.al) · 관리자만 */
export const pname = onCall(async (req) => {
  await adminOnly(req);
  const d = req.data || {};
  return nameLink(d.old, d.id);
});
export const connInfo = onCall(async (req) => {
  await adminOnly(req);
  return { email: await serverEmail(), sources: SOURCES };
});
export const connSave = onCall({ timeoutSeconds: 120 }, async (req) => {
  await adminOnly(req);
  const d = req.data || {};
  try {
    const r = await saveConn(String(d.key || ''), String(d.link || ''), d.tab ? String(d.tab) : '', req.auth.uid);
    const s = await syncOne(String(d.key));
    return Object.assign(r, { sync: s });
  } catch (e) {
    throw new HttpsError('failed-precondition', String((e && e.message) || e));
  }
});
export const connSync = onCall({ timeoutSeconds: 300 }, async (req) => {
  await adminOnly(req);
  const k = req.data && req.data.key;
  if (k) return { [k]: await syncOne(String(k)) };
  const out = {};
  for (const key of Object.keys(SOURCES)) out[key] = await syncOne(key);
  return out;
});
/* ══ API 키 (관리자 → 데이터 연동) ══ 원제님 2026-12-03
   키 원문은 secrets/{key} 에만 둬요 (보안 규칙에 길이 없어서 앱에서는 아무도 못 읽어요 · 서버만)
   conn/{key}.api = {last4, extra, at, by, test{ok,msg,at}} 는 관리자 화면 표시용 (키 원문 없음)
   가져오기는 API 마다 붙여요 (지금: 기상청 시험 호출만) · 붙기 전까지는 시트에서 가져오던 대로 */
const API_KEYS = ['weather', 'visit'];
function ymd(d) {
  const p = (n) => String(n).padStart(2, '0');
  return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate());
}
async function apiTest(key, secret, extra) {
  if (key === 'weather') {
    /* 기상청 지상(ASOS) 일자료: 어제(서울 시각) 하루를 한 번 불러 봐요 */
    const y = new Date(Date.now() + 9 * 3600e3 - 864e5),
      stn = String((extra && extra.stn) || '108').replace(/\D/g, '') || '108';
    const u =
      'https://apis.data.go.kr/1360000/AsosDalyInfoService/getWthrDataList?serviceKey=' +
      encodeURIComponent(secret) +
      '&dataType=JSON&dataCd=ASOS&dateCd=DAY&numOfRows=1&pageNo=1&stnIds=' +
      stn +
      '&startDt=' +
      ymd(y) +
      '&endDt=' +
      ymd(y);
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(10000) });
      const t = await r.text();
      let j = null;
      try {
        j = JSON.parse(t);
      } catch (e) {
        j = null;
      }
      const h = j && j.response && j.response.header;
      if (h && h.resultCode === '00') return { ok: true, msg: '어제 날씨를 불러왔어요 (관측소 ' + stn + ')' };
      if (/SERVICE_KEY_IS_NOT_REGISTERED|SERVICE ACCESS DENIED|INVALID/i.test(t))
        return { ok: false, msg: '키가 아직 등록되지 않았거나 맞지 않아요 (발급 직후엔 1~2시간 걸릴 수 있어요)' };
      return { ok: false, msg: '응답이 이상해요 · ' + ((h && h.resultMsg) || String(r.status)) };
    } catch (e) {
      return { ok: false, msg: '연결하지 못했어요 · ' + String((e && e.message) || e).slice(0, 80) };
    }
  }
  return { ok: null, msg: '키를 안전하게 저장했어요. 이 API 가져오기는 안내 문서를 받은 뒤 붙여요' };
}
export const apiKeySave = onCall({ timeoutSeconds: 60 }, async (req) => {
  await adminOnly(req);
  const d = req.data || {},
    key = String(d.key || ''),
    secret = String(d.secret || '').trim();
  if (API_KEYS.indexOf(key) < 0) throw new HttpsError('invalid-argument', '이 데이터는 API 로 바꿀 수 없어요');
  const extra = {};
  Object.keys(d.extra || {}).forEach((k) => {
    if (/^[a-z]{1,10}$/.test(k)) extra[k] = String(d.extra[k] || '').slice(0, 100);
  });
  const sref = db.doc(dataPath('secrets/' + key));
  let sec = secret;
  /* 키 칸을 비우고 저장 = 키는 그대로 두고 매장 ID 같은 칸만 바꾸기 */
  if (!sec) {
    const old = (await sref.get()).data();
    if (!old || !old.secret) throw new HttpsError('invalid-argument', 'API 키를 넣어 주세요');
    sec = old.secret;
  } else if (sec.length < 8 || sec.length > 500)
    throw new HttpsError('invalid-argument', 'API 키 길이를 확인해 주세요');
  const test = await apiTest(key, sec, extra);
  await sref.set({ secret: sec, extra, at: Date.now(), by: req.auth.uid });
  const api = {
    last4: sec.slice(-4),
    extra,
    at: Date.now(),
    by: req.auth.uid,
    test: Object.assign({ at: Date.now() }, test),
  };
  await db.doc(dataPath('conn/' + key)).set({ api }, { merge: true });
  return test;
});
export const apiKeyDel = onCall(async (req) => {
  await adminOnly(req);
  const key = String((req.data || {}).key || '');
  if (API_KEYS.indexOf(key) < 0) throw new HttpsError('invalid-argument', '알 수 없는 데이터예요');
  await db.doc(dataPath('secrets/' + key)).delete();
  await db.doc(dataPath('conn/' + key)).set({ api: FieldValue.delete() }, { merge: true });
  return { ok: true };
});
/* ══ STOCK: 열 때마다 재고 새로 읽기 ══ 직원 누구나 · 1분 안에 이미 읽었으면 그대로 (여럿이 동시에 열어도 한 번) */
async function isStaffReq(req) {
  const e =
    req.auth && req.auth.token && req.auth.token.email_verified && String(req.auth.token.email || '').toLowerCase();
  if (!e) return false;
  if (e === OWNER) return true;
  const st = (await db.doc('staff/' + e).get()).data();
  return !!(st && st.active !== false);
}
export const stockNow = onCall({ timeoutSeconds: 120, memory: '512MiB' }, async (req) => {
  if (!(await isStaffReq(req))) throw new HttpsError('permission-denied', '직원만 볼 수 있어요');
  const meta = db.doc(dataPath('inv/meta'));
  const now = Date.now();
  const go = await db.runTransaction(async (tx) => {
    const m = (await tx.get(meta)).data() || {};
    if (m.pull && now - m.pull < 60000) return false;
    tx.set(meta, { pull: now }, { merge: true });
    return true;
  });
  if (!go) return { fresh: false };
  /* 재고는 포스 플러그인이 바뀔 때마다 보내요 (2026-12-17 시트 끊음) → 받은 것으로 다시 만들기만 */
  await buildInv();
  return { fresh: true, ok: true, err: '' };
});
export const syncSheets = onSchedule(
  { schedule: 'every 5 minutes', timeZone: 'Asia/Seoul', retryCount: 0, timeoutSeconds: 240, memory: '512MiB' },
  () => runJobs(Date.now(), [['sheets', () => syncDue(Date.now()).then(() => 0)]]),
);

/* ══ 휴무 신청(승인제) 알림 ══ 신청 → 관리자에게 · 승인·반려 → 신청한 사람에게 (알림 시간과 상관없이) */
async function adminUids() {
  const s = await db.collection('staff').where('admin', '==', true).get();
  const emails = s.docs.filter((d) => d.data().active !== false).map((d) => d.id);
  if (emails.indexOf(OWNER) < 0) emails.push(OWNER);
  return Object.keys(await usersByEmail(emails));
}
/* 반차(am·pm)는 근무에서 안 빠져요 (원제님 2026-12-08) */
function halfOff(o) {
  return o && (o.kind === 'am' || o.kind === 'pm' || o.kind === 'early'); /* 근무에서 안 빠짐 */
}
function offKind(o) {
  return o.kind === 'am' ? ' · 오전 반차' : o.kind === 'pm' ? ' · 오후 반차' : o.kind === 'early' ? ' · Off Early' : '';
}
function offDay(k) {
  const p = String(k || '').split('-');
  const d = new Date(+p[0], +p[1] - 1, +p[2]);
  return +p[1] + '/' + +p[2] + ' (' + '일월화수목금토'[d.getDay()] + ')';
}
export const onOffReq = onDocumentCreated('offreq/{id}', async (ev) => {
  const o = ev.data && ev.data.data();
  if (!o || o.st !== 'wait') return;
  /* 신청한 사람(Gmail)과 명단의 사람이 맞는지 확인 (남의 이름으로 신청 막기) · 다르면 본인 칸으로 고치고, 명단에 없으면 반려 */
  const crew = ((await db.doc(dataPath('cal/crew')).get()).data() || {}).list || [];
  const em = String(o.email || '').toLowerCase();
  const c = crew.find((x) => x.id === o.crew);
  if (!c || String(c.email || '').toLowerCase() !== em) {
    const mine = crew.find((x) => !x.gone && String(x.email || '').toLowerCase() === em);
    if (!mine) {
      await ev.data.ref.update({
        st: 'no',
        dec: 'server',
        decAt: Date.now(),
        decMemo: '근무 명단에 연결된 Gmail 이 아니에요',
      });
      return;
    }
    await ev.data.ref.update({ crew: mine.id, name: mine.name || o.name || '' });
    o.crew = mine.id;
    o.name = mine.name || o.name;
  }
  const to = (await adminUids()).filter((u) => u !== o.by);
  const n = await sendTo(
    to,
    '🗓 휴무 신청',
    (o.name || '') + ' · ' + offDay(o.date) + offKind(o) + (o.memo ? ' · ' + o.memo : ''),
    APP,
    'off_' + ev.params.id,
  );
  logger.info('휴무 신청 알림', { n });
});
/* 승인된 휴무를 본인이 취소(지움)하면 관리자에게 알려요 (대체 인력을 짜 두었을 수 있어서) */
export const onOffRemoved = onDocumentDeleted('offreq/{id}', async (ev) => {
  const o = ev.data && ev.data.data();
  if (!o || o.st !== 'ok') return;
  const to = (await adminUids()).filter((u) => u !== o.by);
  const n = await sendTo(
    to,
    '🗓 승인된 휴무 취소',
    (o.name || '') + ' · ' + offDay(o.date) + ' 근무로 돌아와요',
    APP,
    'offx_' + ev.params.id,
  );
  logger.info('승인 휴무 취소 알림', { n });
});
export const onOffDecided = onDocumentUpdated('offreq/{id}', async (ev) => {
  const a = ev.data.before.data(),
    b = ev.data.after.data();
  if (!b || a.st === b.st || (b.st !== 'ok' && b.st !== 'no') || !b.by) return;
  const n = await sendTo(
    [b.by],
    b.st === 'ok' ? '✅ 휴무가 승인됐어요' : '휴무 신청이 반려됐어요',
    offDay(b.date) + offKind(b) + (b.decMemo ? ' · ' + b.decMemo : ''),
    APP,
    'offd_' + ev.params.id,
  );
  logger.info('휴무 결과 알림', { n });
});

/* ══ STOCK 발주 알림 ══ 새 요청 → 발주 담당(관리자·MD) · 변경·불가·완료 → 요청한 사람 (알림 시간과 상관없이) */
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
export const onOreq = onDocumentCreated(dataPath('oreq') + '/{id}', async (ev) => {
  const o = ev.data && ev.data.data();
  if (!o || o.st !== 'open') return;
  const to = (await ordererUids()).filter((u) => u !== o.by);
  const n = await sendTo(
    to,
    '🛒 발주 요청',
    oreqTitle(o) + (o.memo ? ' · ' + o.memo : ''),
    APP + '#stock/order',
    'oreq_' + ev.params.id,
  );
  logger.info('발주 요청 알림', { n });
  const who = await byName(o);
  await bizPost(
    'oreq',
    '🛒 발주 요청 · ' + who + ' · ' + oreqTitle(o) + (o.memo ? ' · ' + o.memo : ''),
    null,
    kvCard('🛒 발주 요청', [
      ['요청한 사람', who],
      ['구분', o.ch],
      ['브랜드', oreqBrands(o)],
      ['품목', (o.lines || []).length + '품목'],
      ['메모', o.memo],
    ]),
  );
});
export const onOreqUpd = onDocumentUpdated(dataPath('oreq') + '/{id}', async (ev) => {
  const a = ev.data.before.data(),
    b = ev.data.after.data();
  const bk = oreqChange(a, b);
  if (bk === 'oreqr')
    await bizPost(
      'oreqr',
      '⛔ 발주 불가 · ' + oreqTitle(b) + (b.rejWhy ? ' · ' + String(b.rejWhy).slice(0, 80) : ''),
      null,
      kvCard('⛔ 발주 불가', [
        ['요청한 사람', await byName(b)],
        ['브랜드', oreqBrands(b)],
        ['품목', (b.lines || []).length + '품목'],
        ['사유', b.rejWhy],
      ]),
    );
  if (bk === 'oreqq') {
    const c = b.changes[b.changes.length - 1] || {};
    await bizPost(
      'oreqq',
      '✏️ 발주 수량 변경 · ' + oreqTitle(b) + (c.why ? ' · ' + String(c.why).slice(0, 80) : ''),
      null,
      kvCard('✏️ 발주 수량 변경', [
        ['요청한 사람', await byName(b)],
        ['브랜드', oreqBrands(b)],
        [
          '바뀐 수량',
          (c.lines || [])
            .slice(0, 5)
            .map((l) => l.n + ' ' + l.from + '→' + l.to)
            .join(', ') + ((c.lines || []).length > 5 ? ' 외 ' + (c.lines.length - 5) + '개' : ''),
        ],
        ['사유', c.why],
      ]),
    );
  }
  if (!b || !b.by) return;
  let title = '';
  if (a.st !== b.st && b.st === 'ordered') title = '✅ 발주했어요';
  else if (a.st !== b.st && b.st === 'rejected') title = '⛔ 발주 불가';
  else if ((b.changes || []).length > (a.changes || []).length) title = '✏️ 발주 수량이 바뀌었어요';
  if (!title) return;
  const why =
    b.st === 'rejected'
      ? b.rejWhy
      : title.indexOf('바뀌') >= 0
        ? (b.changes[b.changes.length - 1] || {}).why
        : b.ordMemo;
  const n = await sendTo(
    [b.by],
    title,
    oreqTitle(b) + (why ? ' · ' + String(why).slice(0, 80) : ''),
    APP + '#stock/order',
    'oreqd_' + ev.params.id,
  );
  logger.info('발주 결과 알림', { n });
});

/* ══ 🔔 업무 알림 ══ (biz.js) 관리자 탭 → 자동화에서 종류마다 채널을 골라요. 안 고른 종류는 안 보내요 */
async function byName(o) {
  return o.byN || (o.by ? await nameOf(o.by) : '');
}
export const onOreqDel = onDocumentDeleted(dataPath('oreq') + '/{id}', async (ev) => {
  const o = ev.data && ev.data.data();
  /* 발주 전(대기·확인함)에 지운 것만 = 요청 취소 */
  if (!o || (o.st !== 'open' && o.st !== 'checked')) return;
  const who = await byName(o);
  await bizPost(
    'oreqx',
    '↩️ 발주 요청 취소 · ' + who + ' · ' + oreqTitle(o),
    null,
    kvCard('↩️ 발주 요청 취소', [
      ['요청한 사람', who],
      ['브랜드', oreqBrands(o)],
      ['품목', (o.lines || []).length + '품목'],
    ]),
  );
});
export const onPoNew = onDocumentCreated(dataPath('po') + '/{id}', async (ev) => {
  const p = ev.data && ev.data.data();
  if (!p || p.st !== 'open') return;
  await bizPost(
    'po',
    '📄 발주서 등록 · ' +
      (p.title || p.vendor || '발주서') +
      ' · ' +
      (p.lines || []).length +
      '품목' +
      (p.eta ? ' · 입고 예정 ' + p.eta : ''),
    null,
    kvCard('📄 발주서 등록', [
      ['발주서', p.title || '발주서'],
      ['업체', p.vendor !== p.title ? p.vendor : ''],
      ['구분', p.ch],
      ['품목', (p.lines || []).length + '품목'],
      ['입고 예정', mdS(p.eta)],
    ]),
  );
});
export const onPoUpd = onDocumentUpdated(dataPath('po') + '/{id}', async (ev) => {
  const a = ev.data.before.data(),
    b = ev.data.after.data(),
    k = poChange(a, b);
  if (!k) return;
  const t = b.title || b.vendor || '발주서';
  const head = { wait: '⏳ 입고 완료 대기', work: '🧰 검수 끝 · 작업해 주세요', rcv: '✅ 입고 완료' }[k];
  await bizPost(
    k,
    head + ' · ' + t,
    null,
    kvCard(head, [
      ['발주서', t],
      ['업체', b.vendor !== t ? b.vendor : ''],
      ['구분', b.ch],
      ['품목', (b.lines || []).length + '품목'],
    ]),
  );
});
export const onIssNew = onDocumentCreated(dataPath('iss') + '/{id}', async (ev) => {
  const x = ev.data && ev.data.data();
  if (!x) return;
  await bizPost(
    'iss',
    '⚠️ 입고 이슈 · ' +
      (x.poTitle || '') +
      ' · ' +
      (x.n || '') +
      ((x.types || []).length ? ' · ' + x.types.join(', ') : ''),
    null,
    kvCard('⚠️ 입고 이슈', [
      ['발주서', x.poTitle],
      ['상품', x.n],
      ['유형', (x.types || []).join(', ')],
      ['수량', x.ordQ != null && x.gotQ != null ? '발주 ' + x.ordQ + ' · 받음 ' + x.gotQ : ''],
      ['내용', x.note],
      ['기록한 사람', x.by ? await nameOf(x.by) : ''],
    ]),
  );
});
export const onLossNew = onDocumentCreated(dataPath('loss') + '/{id}', async (ev) => {
  const x = ev.data && ev.data.data();
  if (!x) return;
  await bizPost(
    'loss',
    '📉 로스 등록 · ' + (x.n || '') + (x.q ? ' ' + x.q + '개' : '') + (x.type ? ' · ' + x.type : ''),
    null,
    kvCard('📉 로스 등록', [
      ['상품', x.n],
      ['수량', x.q ? x.q + '개' : ''],
      ['사유', x.type],
      ['상세 사유', x.why],
      ['기록한 사람', x.by ? await nameOf(x.by) : ''],
    ]),
  );
});
export const onDpreqNew = onDocumentCreated(dataPath('dpreq') + '/{id}', async (ev) => {
  const x = ev.data && ev.data.data();
  if (!x) return;
  await bizPost(
    'dp',
    '🖼 DP 요청 · ' + (x.title || x.vendor || '') + ' · ' + (x.lines || []).length + '품목',
    null,
    kvCard('🖼 DP 요청', [
      ['발주서', x.title || x.vendor],
      ['품목', (x.lines || []).length + '품목'],
      ['메모', x.memo],
    ]),
  );
});

/* ══ ⚡ 워크플로 ══ (wf.js) 정해진 시각은 tick 에서 · 반응·새 멤버는 문서가 바뀔 때 · 바로가기는 wfRun */
export const onMsgReact = onDocumentUpdated('channels/{cid}/msgs/{mid}', async (ev) => {
  const a = ev.data.before.data(),
    b = ev.data.after.data();
  if (!b || b.del) return;
  const add = newReacts(a, b);
  if (!Object.keys(add).length) return;
  const { cid, mid } = ev.params;
  const wfs = await wfsOf('react');
  if (!wfs.length) return;
  /* '모든 채널'은 공개 채널만 (비공개·프로젝트 채널 이름·반응한 사람이 다른 곳에 새지 않게) */
  const ch = (await db.doc('channels/' + cid).get()).data() || {};
  const pub = !ch.priv && ch.kind !== 'proj';
  for (const { id, wf } of wfs) {
    const t = wf.trig || {};
    if ((t.cid && t.cid !== cid) || (!t.cid && !pub) || !add[t.emo]) continue;
    for (const uid of add[t.emo]) {
      if (String(uid).indexOf('wf_') === 0) continue;
      if (!(await once(id, 'r_' + mid + '_' + uid + '_' + t.emo))) continue;
      await runWf(id, wf, { uid, cid, link: { k: 'c', cid, mid } }, sendTo, APP).catch((e) =>
        logger.error('워크플로 실패', { id, e: String(e) }),
      );
    }
  }
});
/* 공개 채널이 생기면 재직 중인 직원 모두를 바로 멤버로 (원제님 2026-12-02 · '채널 찾아보기'를 뺐어서)
   만들자마자 멤버 수가 맞고 첫 글부터 모두에게 알림이 가요. 비공개 채널·프로젝트는 고른 사람만 */
export const onChannelCreated = onDocumentCreated('channels/{cid}', async (ev) => {
  const c = ev.data && ev.data.data();
  if (!c || c.priv === true || c.kind === 'proj') return;
  const s = await db.collection('staff').get();
  const all = s.docs.filter((d) => d.data().active !== false).map((d) => d.id.toLowerCase());
  if (all.indexOf(OWNER) < 0) all.push(OWNER);
  const add = all.filter((e) => (c.mem || []).indexOf(e) < 0);
  if (!add.length) return;
  await ev.data.ref.update({ mem: FieldValue.arrayUnion(...add) });
  logger.info('공개 채널 전원 입장', { cid: ev.params.cid, n: add.length });
});
export const onChannelJoin = onDocumentUpdated('channels/{cid}', async (ev) => {
  const a = ev.data.before.data() || {},
    b = ev.data.after.data() || {};
  const added = (b.mem || []).filter((e) => (a.mem || []).indexOf(e) < 0);
  if (!added.length) return;
  const cid = ev.params.cid;
  const wfs = (await wfsOf('join')).filter(({ wf }) => (wf.trig || {}).cid === cid);
  if (!wfs.length) return;
  const uids = Object.keys(await usersByEmail(added));
  for (const { id, wf } of wfs)
    for (const uid of uids) {
      if (!(await once(id, 'j_' + cid + '_' + uid))) continue;
      await runWf(id, wf, { uid, cid }, sendTo, APP).catch((e) => logger.error('워크플로 실패', { id, e: String(e) }));
    }
});
/* 바로가기(양식): 직원이 채널 ⚡ 에서 시작 · 그 채널을 볼 수 있어야 해요 */
export const wfRun = onCall(async (req) => {
  if (!(await isStaffReq(req))) throw new HttpsError('permission-denied', '직원만 쓸 수 있어요');
  const d = req.data || {},
    id = String(d.id || ''),
    cid = String(d.cid || '');
  const wf = id && (await db.doc(dataPath('wf/' + id)).get()).data();
  if (!wf || !wf.on || (wf.trig || {}).k !== 'manual') throw new HttpsError('not-found', '꺼졌거나 없는 워크플로예요');
  if (wf.trig.cid && wf.trig.cid !== cid)
    throw new HttpsError('failed-precondition', '이 채널에서 쓰는 워크플로가 아니에요');
  const me = req.auth.uid,
    email = String(req.auth.token.email || '').toLowerCase();
  if (cid && !(await canSee(me, email, 'c', cid))) throw new HttpsError('permission-denied', '이 채널을 볼 수 없어요');
  /* 양식 답: 질문 이름 → 글(1,000자) · 꼭 채울 칸 확인 */
  const form = (wf.acts || []).filter((x) => x.k === 'form')[0],
    ans = {};
  if (form)
    for (const f of form.fields || []) {
      const v = String(((d.ans || {})[f.l] == null ? '' : d.ans[f.l]) || '').slice(0, 1000);
      if (f.req && !v.trim()) throw new HttpsError('invalid-argument', f.l + ' 칸을 채워 주세요');
      if (f.t === 'pick' && v && (f.o || []).indexOf(v) < 0)
        throw new HttpsError('invalid-argument', f.l + ' 값을 다시 골라 주세요');
      ans[f.l] = v;
    }
  /* 같은 사람이 같은 바로가기를 1분에 5번까지 (알림·할 일이 계속 쌓이지 않게) */
  const rref = db.doc(dataPath('wf/' + id + '/once/run_' + me));
  const ok = await db.runTransaction(async (tx) => {
    const p = (await tx.get(rref)).data() || {},
      win = Math.floor(Date.now() / 60000),
      k = p.win === win ? (p.n || 0) + 1 : 1;
    if (k > 5) return false;
    tx.set(rref, { win, n: k });
    return true;
  });
  if (!ok) throw new HttpsError('resource-exhausted', '잠시 뒤에 다시 눌러 주세요 (1분에 5번까지)');
  const n = await runWf(id, wf, { uid: me, cid, ans }, sendTo, APP);
  return { ok: true, n };
});

/* ══ 🔗 들어오는 웹훅 ══ (hookrules.js)
   hooks/{열쇠} {name, kind 'ch'|'wf', cid, wf, on, by, at, cnt, lastAt, win, n} — 관리자만 읽고 씀(열쇠가 곧 비밀)
   POST https://asia-northeast3-sodam-notify.cloudfunctions.net/hook/{열쇠}
     ch: {"text": "..."} → 그 채널에 '🔗 이름'으로 글 · wf: 받은 칸들이 {칸 이름}·{답변} 으로 워크플로 시작
   한 주소에 1분 30번까지 · 꺼 두면 404 */
export const hook = onRequest({ maxInstances: 3, timeoutSeconds: 60 }, async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, err: 'POST로 보내 주세요' });
  const key = hookKey(req.path, req.query);
  if (!key) return res.status(404).json({ ok: false, err: '주소가 맞지 않아요' });
  const ref = db.doc(dataPath('hooks/' + key));
  const h = await db.runTransaction(async (t) => {
    const d = await t.get(ref);
    if (!d.exists || d.data().on === false) return null;
    const r = rateNext(d.data(), Date.now());
    t.update(ref, { win: r.win, n: r.n, ...(r.ok ? { cnt: FieldValue.increment(1), lastAt: Date.now() } : {}) });
    return Object.assign({ limited: !r.ok }, d.data());
  });
  if (!h) return res.status(404).json({ ok: false, err: '주소가 맞지 않거나 꺼져 있어요' });
  if (h.limited) return res.status(429).json({ ok: false, err: '1분에 30번까지 받아요' });
  const { text, fields } = readBody(req.body, req.rawBody);
  try {
    if (h.kind === 'wf') {
      const wf = h.wf && (await db.doc(dataPath('wf/' + h.wf)).get()).data();
      if (!wf || !wf.on || (wf.trig || {}).k !== 'hook')
        return res.status(404).json({ ok: false, err: '워크플로가 꺼져 있어요' });
      const n = await runWf(h.wf, wf, { uid: '', cid: (wf.trig || {}).cid || '', ans: fields }, sendTo, APP);
      return res.json({ ok: true, n });
    }
    if (!text) return res.status(400).json({ ok: false, err: 'text 칸이 비어 있어요' });
    const ch = h.cid && (await db.doc('channels/' + h.cid).get()).data();
    if (!ch) return res.status(404).json({ ok: false, err: '채널이 없어요' });
    const mref = await db.collection('channels/' + h.cid + '/msgs').add({
      uid: 'wh_' + key.slice(0, 8),
      bot: { n: String(h.name || '웹훅').slice(0, 40), k: 'hook' },
      text,
      men: [],
      at: FieldValue.serverTimestamp(),
    });
    await db
      .doc('channels/' + h.cid)
      .update({ last: { by: 'wh_' + key.slice(0, 8) }, lastAt: FieldValue.serverTimestamp() });
    return res.json({ ok: true, id: mref.id });
  } catch (e) {
    logger.error('웹훅 실패', { e: String(e) });
    return res.status(500).json({ ok: false, err: '처리하지 못했어요' });
  }
});

/* ══ 📅 내 캘린더 구독 주소 (구글 캘린더 'URL로 추가') ══ (calrules.js) 한쪽 방향 · 선택
   calfeed/{열쇠} {uid, at} — 앱에서 직접 못 읽고 서버만 (열쇠 = 비밀)
   GET https://asia-northeast3-sodam-notify.cloudfunctions.net/ical/{열쇠}.ics → 내 근무·승인된 휴무·내 일정·매장 이벤트 (60일 전 ~ 120일 뒤) */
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
  const me = crew.filter((c) => c.email && c.email.toLowerCase() === email && !c.gone)[0];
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
    { name: u.dname || u.name || '', work: workDays(me, sh, offs, from, to), offs, mine, events },
    now,
  );
  res.set('Content-Type', 'text/calendar; charset=utf-8');
  res.set('Cache-Control', 'private, max-age=900');
  return res.send(body);
});

/* ══ 토스플레이스 Open API 매출 (원제님 2026-12-05) ══ toss.js · tossrules.js
   웹훅 주소: https://asia-northeast3-sodam-notify.cloudfunctions.net/tossHook
   개발자센터에 등록 · 서명(x-toss-signature) 확인 · 같은 웹훅(x-toss-webhook-id)은 한 번만 · 연결한 두 매장만 */
export const tossHook = onRequest({ maxInstances: 5, timeoutSeconds: 60, secrets: TOSS_ALL }, async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const raw = req.rawBody || Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
  let ev = req.body;
  if (!ev || typeof ev !== 'object' || Buffer.isBuffer(ev)) {
    try {
      ev = JSON.parse(raw.toString('utf8'));
    } catch {
      return res.status(400).json({ ok: false });
    }
  }
  /* 매장(merchantId)으로 그 매장 앱의 비밀값을 골라 확인 · 매장을 모르면(시험 이벤트) 둘 중 하나라도 맞아야 */
  const store = storeOf(ev.merchantId);
  const secs = store ? [sv(TOSS[store].w)] : [sv(TOSS.sang.w), sv(TOSS.eats.w)];
  const ts = req.get('x-toss-timestamp'),
    sig = req.get('x-toss-signature'),
    now = Date.now();
  if (!secs.some((w) => sigOk(w, ts, raw, sig, now))) {
    logger.warn('토스 웹훅 서명이 맞지 않아요', { ip: req.ip, store });
    return res.status(401).json({ ok: false });
  }
  const type = String(ev.type || '');
  if (/^_test/.test(type)) return res.json({ ok: true, test: true });
  if (!store) return res.json({ ok: true, skip: 'store' });
  const wid = String(req.get('x-toss-webhook-id') || ev.id || '')
    .replace(/[^A-Za-z0-9_.:-]/g, '_')
    .slice(0, 200);
  if (!wid) return res.status(400).json({ ok: false });
  const wref = db.doc(dataPath('tosswh/' + wid));
  try {
    await wref.create({ at: Date.now(), type, store });
  } catch (e) {
    if (e && (e.code === 6 || /already exists/i.test(String(e.message || e)))) return res.json({ ok: true, dup: true });
    logger.error('토스 웹훅 기록 실패', { e: String(e) });
    return res.status(500).json({ ok: false });
  }
  if (!/^order\.order\.(completed|cancelled)\.v1$/.test(type)) return res.json({ ok: true, skip: 'type' });
  try {
    const r = await onOrderEvent(tossKeys()[store], store, ev);
    await db.doc(dataPath('pos/' + store)).set({ hookAt: Date.now() }, { merge: true });
    return res.json({ ok: true, days: r.days || [] });
  } catch (e) {
    /* 실패하면 기록을 지워서 토스가 다시 보낼 때 처리되게 */
    await wref.delete().catch(() => {});
    logger.error('토스 웹훅 처리 실패', { store, e: String((e && e.message) || e) });
    return res.status(500).json({ ok: false });
  }
});
/* 관리자 화면: 매장별 상태 + 최근 14일 시트 vs API */
export const tossInfoGet = onCall(async (req) => {
  await adminOnly(req);
  return tossInfo(Date.now());
});
/* 관리자: 처음 가져오기(이어서) */
export const tossAct = onCall({ timeoutSeconds: 540, memory: '512MiB', secrets: TOSS_API }, async (req) => {
  await adminOnly(req);
  const d = req.data || {},
    act = String(d.act || '');
  if (act === 'backfill') {
    const store = String(d.store || '');
    const from = String(d.from || '');
    if (!STORE_ID[store]) throw new HttpsError('invalid-argument', '매장을 골라 주세요');
    if (!/^20\d\d-\d\d-\d\d$/.test(from) || from < '2025-01-01')
      throw new HttpsError('invalid-argument', '날짜를 확인해 주세요');
    const k = tossKeys()[store];
    if (!k.a || !k.s) throw new HttpsError('failed-precondition', '이 매장 토스플레이스 키가 아직 없어요');
    try {
      return await backfill(k, store, from, Date.now(), 420000);
    } catch (e) {
      const err = String((e && e.message) || e).slice(0, 200);
      await db.doc(dataPath('pos/' + store)).set({ err, errAt: Date.now() }, { merge: true });
      throw new HttpsError('unavailable', err);
    }
  }
  throw new HttpsError('invalid-argument', '알 수 없는 동작이에요');
});

/* ══ 🟦 포스 플러그인 재고 (원제님 2026-12-05) ══ stockrules.js
   소담상회 포스 안의 플러그인(sodam-app-store-stock)이 재고를 통째로 보내요 → pstock/meta + rows (서버만)
   POST https://asia-northeast3-sodam-notify.cloudfunctions.net/stockPush · 머리 x-sodam-key = 플러그인이 처음 켜질 때 스스로 만든 열쇠 → 처음엔 연결 요청(202), 관리자가 앱에서 승인하면 받음
   pos/cfg.stock = 'plugin' 이면 STOCK 재고(inv)를 플러그인 값으로 · 30분 넘게 소식이 없으면 시트로 */
/* cors: 포스 플러그인 http.post 는 브라우저처럼 먼저 OPTIONS(확인)를 보내요 → 받아 줘야 본 요청이 와요 (열쇠로 지키니 어디서 와도 됨) */
export const stockPush = onRequest(
  { maxInstances: 3, timeoutSeconds: 60, memory: '512MiB', cors: true },
  async (req, res) => {
    if (req.method !== 'POST') return res.status(405).json({ ok: false });
    if (req.rawBody && req.rawBody.length > 4e6) return res.status(413).json({ ok: false, err: '너무 커요' });
    let body = req.body;
    if (!body || typeof body !== 'object' || Buffer.isBuffer(body)) {
      try {
        body = JSON.parse((req.rawBody || '').toString('utf8'));
      } catch {
        return res.status(400).json({ ok: false, err: 'JSON 이 아니에요' });
      }
    }
    /* 포스 소식(켜짐·오류) — 재고 없이 짧게, 열쇠 없어도 받음(관리자 카드에 보여 주기만) */
    if (body && body.diag && typeof body.diag === 'object') {
      const g = diagOf(body);
      if (!g) return res.status(400).json({ ok: false });
      logger.info('포스 플러그인 소식', g);
      await db
        .doc(dataPath('pstock/diag'))
        .set(
          g.err
            ? { errAt: Date.now(), errEv: g.ev, err: g.err, v: g.v, mid: g.mid }
            : { [g.ev + 'At']: Date.now(), v: g.v, mid: g.mid },
          {
            merge: true,
          },
        );
      return res.json({ ok: true });
    }
    const c = cleanPush(body);
    if (c.err) {
      const m = String((body && body.mid) || '');
      if (/^\d{1,12}$/.test(m) && m !== STOCK_MID)
        await db
          .doc(dataPath('pstock/diag'))
          .set(
            { errAt: Date.now(), errEv: 'mid', err: '다른 매장 포스예요 (매장 번호 ' + m + ')', mid: m },
            { merge: true },
          );
      return res.status(400).json({ ok: false, err: c.err });
    }
    const k = String(req.get('x-sodam-key') || '').trim();
    if (!pairKeyOk(k)) return res.status(401).json({ ok: false, err: '열쇠가 없어요' });
    const sec = (await db.doc(dataPath('secrets/stockpush')).get()).data();
    if (!keyOkAny(k, sec)) {
      /* 처음 보는 열쇠 = 연결 요청 → 관리자가 앱에서 승인해야 재고를 받아요 (재고는 버림) */
      const pr = db.doc(dataPath('secrets/stockpair'));
      const now0 = Date.now();
      await db.runTransaction(async (t) => {
        const p = (await t.get(pr)).data() || {};
        t.set(pr, pairNext(p, keyHash(k), c, now0));
      });
      return res.status(202).json({ ok: false, pending: true, err: '관리자 승인을 기다려요' });
    }
    const meta = db.doc(dataPath('pstock/meta'));
    const now = Date.now();
    /* 10초 안에 또 오면 건너뜀 (플러그인이 너무 자주 보내도 서버는 편하게) */
    const old = await db.runTransaction(async (t) => {
      const m = (await t.get(meta)).data() || {};
      if (m.at && now - m.at < 10000) return null;
      t.set(meta, { at: now }, { merge: true });
      return m;
    });
    if (!old) return res.status(429).json({ ok: false, err: '조금 뒤에 다시' });
    const items = c.items,
      h = hashOf(items),
      chunks = [];
    for (let i = 0; i < items.length; i += 1500) chunks.push(items.slice(i, i + 1500));
    const b = db.batch();
    if (old.h !== h) {
      chunks.forEach((x, i) => b.set(db.doc(dataPath('pstock/meta/rows/' + i)), { j: JSON.stringify(x) }));
      for (let i = chunks.length; i < (old.chunks || 0); i++) b.delete(db.doc(dataPath('pstock/meta/rows/' + i)));
    }
    b.set(
      meta,
      {
        at: now,
        n: items.length,
        chunks: chunks.length,
        h,
        v: c.v,
        cnt: FieldValue.increment(1),
        chAt: old.h !== h ? now : old.chAt || now,
      },
      { merge: true },
    );
    await b.commit();
    if (old.h !== h || !old.at || now - old.at > PLUG_STALE)
      await buildInv().catch((e) => logger.error('포스 재고 → inv 실패', { e: String(e) }));
    return res.json({ ok: true, n: items.length, changed: old.h !== h });
  },
);
/* 관리자: 상태·비교 / 연결 요청 승인·거절 / 처음부터 다시 / 재고 출처 바꾸기 */
export const stockPlug = onCall({ timeoutSeconds: 120, memory: '512MiB' }, async (req) => {
  await adminOnly(req);
  const d = req.data || {},
    act = String(d.act || 'info');
  const cfgRef = db.doc(dataPath('pos/cfg'));
  if (act === 'approve' || act === 'reject') {
    /* 30분 안에 요청한 기기 모두를 한 번에 (테스트 단말기 여러 대) */
    const pr = db.doc(dataPath('secrets/stockpair'));
    const p = (await pr.get()).data() || {};
    if (act === 'reject') {
      await pr.delete();
      return { ok: true };
    }
    const now = Date.now();
    const fresh = Object.values(p.d || {}).filter((x) => x && x.h && now - (x.at || 0) < PLUG_STALE);
    if (!fresh.length)
      throw new HttpsError('failed-precondition', '30분 안에 온 연결 요청이 없어요. 포스를 켜 두고 다시 봐 주세요');
    const ref = db.doc(dataPath('secrets/stockpush'));
    const hs = approvedHashes((await ref.get()).data());
    fresh.forEach((x) => hs.indexOf(x.h) < 0 && hs.push(x.h));
    const keep = hs.slice(-MAXDEV);
    await ref.set({ hs: keep, at: now, by: req.auth.uid });
    await cfgRef.set({ stockKey: { fps: keep.map(fpOf), at: now } }, { merge: true });
    await pr.delete();
    return { ok: true, n: keep.length };
  }
  if (act === 'reset') {
    /* 처음부터 다시: 승인된 기기·연결 요청·포스 소식을 모두 지움 (STOCK 재고는 마지막으로 받은 그대로) */
    await Promise.all([
      db.doc(dataPath('secrets/stockpush')).delete(),
      db.doc(dataPath('secrets/stockpair')).delete(),
      db.doc(dataPath('pstock/diag')).delete(),
    ]);
    await cfgRef.set({ stockKey: FieldValue.delete() }, { merge: true });
    return { ok: true };
  }
  const cfg = (await cfgRef.get()).data() || {};
  const pl = await readPlugin();
  const inv = (await db.doc(dataPath('inv/meta')).get()).data() || {};
  return {
    src: cfg.stock || 'sheet',
    key: cfg.stockKey || null,
    pair: await (async () => {
      const p = (await db.doc(dataPath('secrets/stockpair')).get()).data() || {};
      const L = Object.entries(p.d || {})
        .filter(([, x]) => x && Date.now() - (x.at || 0) < PLUG_STALE)
        .map(([fp, x]) => ({ fp, at: x.at, first: x.first, n: x.n, v: x.v }))
        .sort((x, y) => y.at - x.at);
      return L.length ? L : null;
    })(),
    plug: pl
      ? { at: pl.meta.at || 0, chAt: pl.meta.chAt || 0, n: pl.meta.n || 0, v: pl.meta.v || '', cnt: pl.meta.cnt || 0 }
      : null,
    diag: (await db.doc(dataPath('pstock/diag')).get()).data() || null,
    invSrc: inv.src || 'sheet',
    invUpd: inv.upd || '',
    mk: pl ? { tot: pl.items.length, has: pl.items.filter((x) => x.r).length } : null,
  };
});

/* ══ 🕘 출퇴근 (원제님 2026-12-20 · 규칙 attrules.js · 테스트 tests/att.test.js) ══
   - attPunch: GPS 확인을 켜면 출근·퇴근은 여기로만 (보안 규칙이 직원의 직접 쓰기를 막아요) · 좌표는 저장하지 않고 거리(m)만
   - attfix/{id}: 고치기 요청 → 관리자에게 · 승인·반려 → 요청한 사람에게
   - attMissDue: 매일 10시 한 번, 어제 근무인데 출근·퇴근 기록이 없는 사람에게 알림 */
function attDayTxt(k) {
  const p = String(k || '').split('-');
  const d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  return +p[1] + '/' + +p[2] + ' (' + '일월화수목금토'[d.getUTCDay()] + ')';
}
/* 🗳 투표 (poll.js): 대화 멤버 중 지금 직원인 사람(uid) */
async function convUids(k, conv) {
  const users = k === 'c' ? await usersByEmail(conv.mem || []) : await usersByUid(conv.m || []);
  return Object.keys(await activeStaff(users));
}
const POLL_X = { canSee, convUids, sendTo, APP };
export const poll = onCall(async (req) => {
  if (!(await isStaffReq(req))) throw new HttpsError('permission-denied', '직원만 쓸 수 있어요');
  return pollCall(req, POLL_X);
});
export const attPunch = onCall(async (req) => {
  if (!(await isStaffReq(req))) throw new HttpsError('permission-denied', '직원만 할 수 있어요');
  const em = String(req.auth.token.email).toLowerCase(),
    d = req.data || {},
    k = d.k === 'out' ? 'out' : 'in';
  const cfg = (await db.doc(dataPath('people/cfg')).get()).data() || {};
  if ((cfg.off || {}).att) throw new HttpsError('failed-precondition', '출퇴근 기능이 꺼져 있어요');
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
      tx.set(ref, Object.assign({ email: em, date: day, in: FieldValue.serverTimestamp(), by: req.auth.uid }, dist));
      return { ok: true, d: g.d };
    }
    if (a && a.in) {
      if (a.out) return { ok: false, why: 'done' };
      tx.update(ref, Object.assign({ out: FieldValue.serverTimestamp() }, dist));
      return { ok: true, d: g.d };
    }
    /* 자정을 넘겨 퇴근: 새벽 6시 전이면 어제 기록에 */
    const y = (await tx.get(yref)).data();
    if (y && y.in && !y.out && kstMin(now) < 360) {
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
  if (!o || o.st !== 'wait') return;
  const to = (await adminUids()).filter((u) => u !== o.by);
  const who = o.by ? await nameOf(o.by) : o.email;
  const n = await sendTo(
    to,
    '🕘 출퇴근 고치기 요청',
    who + ' · ' + fixTxt(o),
    APP + '#att/adm',
    'attfix_' + ev.params.id,
  );
  logger.info('출퇴근 고치기 요청 알림', { n });
});
export const onAttFixDecided = onDocumentUpdated('attfix/{id}', async (ev) => {
  const a = ev.data.before.data(),
    b = ev.data.after.data();
  if (!b || a.st === b.st || (b.st !== 'ok' && b.st !== 'no') || !b.by) return;
  const n = await sendTo(
    [b.by],
    b.st === 'ok' ? '✅ 출퇴근 기록을 고쳤어요' : '출퇴근 고치기 요청이 반려됐어요',
    fixTxt(b) + (b.decMemo ? ' · ' + b.decMemo : ''),
    APP + '#att',
    'attfixd_' + ev.params.id,
  );
  logger.info('출퇴근 고치기 결과 알림', { n });
});
async function attMissDue(now) {
  if (kstMin(now) < 600) return 0; /* 오전 10시부터 */
  const ref = db.doc(dataPath('people/cfg'));
  const day = kstDay(now),
    y = addDay(day, -1);
  const go = await db.runTransaction(async (tx) => {
    const c = (await tx.get(ref)).data() || {};
    if (c.lastMiss === day || (c.off || {}).att || !c.attFrom || y < c.attFrom) return false;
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
      off = offs.find((o) => o.crew === c.id) || null;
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
      attDayTxt(y) + ' 근무 · PEOPLE → 내 근태에서 고치기 요청을 보내 주세요',
      APP + '#att',
      'attmiss_' + y,
    );
  }
  logger.info('출퇴근 누락 알림', { n, people: ems.length });
  return n;
}
