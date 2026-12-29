/* ⏰ 1분마다 도는 일 (검수 3단계 2026-12-20, index.js 에서 나눔): tick · 예약 메시지 · 나중에 알려줘 · 작업마다 따로 돌리기(runJobs) · PEOPLE 체크인 알림 · 에뮬레이터 runDueNow */
/* ══ 예약 보내기 · 나중에 알려줘 (1분마다) ══
   users/{uid}/sched/{id} {k, cid, th(스레드 원래 글 id|''), text, men, files, at(보낼 시각 ms), st 'wait'|'sending'|'sent'|'fail'}
   users/{uid}/rem/{id}   {k, cid, mid, rid, text, from, at, st 'wait'|'done'}
   서버가 보낼 때 그 사람이 아직 직원이고 그 대화를 볼 수 있는지 다시 확인해요. */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onRequest } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { dataPath } from './sheets.js';
import { runSchedWfs } from './wf.js';
import { pollDue } from './poll.js';
import { runBizDaily } from './biz.js';
import { vmdDayDue } from './vmdday.js';
import { gcalDue } from './gcalin.js';
import { tossDue, pvDue, oldListDue } from './toss.js';
import { dayoutDue } from './dayout.js';
import { ckDueKey, cycId, wkOf as pWkOf } from './peoplerules.js';
import { healthStep, JOB_NAMES } from './healthrules.js';
import {
  db,
  canSee,
  nameOf,
  APP,
  sendTo,
  EMU,
  adminUids,
  claim,
  POLL_X,
  TOSS_API,
  tossKeys,
  activeStaff,
  usersByEmail,
} from './fn_base.js';
import { attMissDue } from './fn_att.js';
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
    if (!(await pr.get()).exists) return ref.update({ st: 'fail', err: '원래 글이 삭제됐어요' });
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
    await sendTo([uid], '⏰ 리마인더', (who ? who + ': ' : '') + (d.text || '메시지'), link, 'rem_' + ref.id);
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
  /* '보내는 중'에서 5분 넘게 멈춘 것(서버가 중간에 끊김)은 다시 기다림으로 · 5분마다만 확인 */
  if (new Date(now).getUTCMinutes() % 5 && !EMU) return n;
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
    ['vmdday', () => vmdDayDue(now, EMU)],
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
    '지금 값과 자신감을 입력해 주세요 · 1분이면 충분해요',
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
export { runJobs };
