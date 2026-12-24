/* ⚡ 워크플로 (3단계, 2026-12-01) — 관리자가 '시작 조건 → 동작'으로 만들어요
   wf/{id} {name, on, trig, acts[], by, at, runs, lastRun, lastErr, lastKey}
   시작 조건 trig.k
     sched  : {days[0~6], time 'HH:MM'} 정해진 요일·시각 (서울 시각, 1분마다 확인)
     react  : {cid|'' , emo} 그 채널(빈 값 = 모든 채널) 메시지에 그 이모지 반응이 달리면 · 시작한 사람 = 반응한 사람
     join   : {cid} 그 채널에 새 멤버가 들어오면 · 시작한 사람 = 들어온 사람
     manual : {cid|''} 채널 머리 ⚡ 바로가기에서 직원이 시작 (양식을 채워서)
   동작 acts[].k
     msg  : {cid|'' (빈 값 = 시작된 채널), text} 채널에 '⚡ 워크플로 이름'으로 글 올리기
     form : {title, fields[{l, t text|long|pick|date, o[], req}]} 바로가기에서만 · 답은 {답변}·{질문 이름}으로 다음 동작에 씀
     todo : {who 'p'(시작한 사람)|uid, title, due ''|0|1|3|7(며칠 뒤)} 그 사람의 To Do List 에 넣기
     note : {who 'p'|uid, text} 그 사람에게 알림(활동 + 휴대폰 알림)
   글 속 바꾸기: {사람}(@부르기) {채널} {날짜} {답변} {질문 이름} */
import { featOn } from './feats.js';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { seoulNow, schedDue, fill } from './wfrules.js';
import { OWNER } from './owner.js';
import { dataPath } from './sheets.js';
export { newReacts } from './wfrules.js';

const db = () => getFirestore();

async function personName(uid) {
  if (!uid) return '';
  const u =
    (
      await db()
        .doc('users/' + uid)
        .get()
    ).data() || {};
  if (u.dname) return u.dname;
  const st =
    u.email &&
    (
      await db()
        .doc('staff/' + u.email)
        .get()
    ).data();
  return (st && st.name) || u.name || '';
}
async function isStaffUid(uid) {
  const u =
    uid &&
    (
      await db()
        .doc('users/' + uid)
        .get()
    ).data();
  if (!u || !u.email) return false;
  if (u.email === OWNER) return true;
  const st = (
    await db()
      .doc('staff/' + u.email)
      .get()
  ).data();
  return !!(st && st.active !== false);
}
function addDays(date, n) {
  const p = date.split('-').map(Number),
    d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.toISOString().slice(0, 10);
}

/* 워크플로 한 번 돌리기 · ctx {uid(시작한 사람), cid(시작된 채널), ans{질문:답}, link{k,cid,mid}} */
export async function runWf(id, wf, ctx, sendTo, APP) {
  const now = seoulNow(Date.now()),
    base = { date: now.date, dow: now.dow, ans: ctx.ans || {} };
  base.pname = await personName(ctx.uid);
  const chName = async (cid) =>
    (
      (
        await db()
          .doc('channels/' + cid)
          .get()
      ).data() || {}
    ).name || '';
  let done = 0,
    err = '';
  for (const a of wf.acts || []) {
    if (a.k === 'form') continue;
    const cid = a.k === 'msg' ? a.cid || ctx.cid : ctx.cid;
    const c = Object.assign({}, base, { cname: cid ? await chName(cid) : '' });
    if (a.k === 'msg') {
      if (!cid) continue;
      const ch = (
        await db()
          .doc('channels/' + cid)
          .get()
      ).data();
      if (!ch) {
        err = '보낼 채널이 없어요(삭제된 채널)';
        continue;
      }
      const text = fill(a.text, c);
      if (!text.trim()) continue;
      const men = ctx.uid && /\{사람\}/.test(a.text || '') ? [ctx.uid] : [];
      const ref = await db()
        .collection('channels/' + cid + '/msgs')
        .add({
          uid: 'wf_' + id,
          bot: { n: String(wf.name || '워크플로').slice(0, 40) },
          text,
          men,
          at: FieldValue.serverTimestamp(),
        });
      await db()
        .doc('channels/' + cid)
        .update({ last: { by: 'wf_' + id }, lastAt: FieldValue.serverTimestamp() });
      /* 부른 사람의 '내 활동'에도 (그 채널을 볼 수 있을 때만) */
      for (const to of men) {
        const u =
          (
            await db()
              .doc('users/' + to)
              .get()
          ).data() || {};
        if (ch.priv && (ch.mem || []).indexOf(u.email) < 0) continue;
        await db()
          .doc('users/' + to + '/act/men_' + ref.id)
          .set({
            t: 'men',
            from: 'wf_' + id,
            wn: wf.name || '',
            k: 'c',
            cid,
            mid: ref.id,
            rid: '',
            text: text.slice(0, 120),
            at: FieldValue.serverTimestamp(),
          });
      }
      done++;
    } else if (a.k === 'todo' || a.k === 'note') {
      const to = a.who === 'p' ? ctx.uid : a.who;
      if (!to || !(await isStaffUid(to))) continue;
      if (a.k === 'todo') {
        const title = fill(a.title, c).replace(/\s+/g, ' ').trim().slice(0, 120);
        if (!title) continue;
        await db()
          .collection('users/' + to + '/todo')
          .add({
            title,
            due: a.due === '' || a.due == null ? '' : addDays(now.date, +a.due || 0),
            dueT: '',
            done: false,
            memo: '⚡ ' + (wf.name || '워크플로'),
            rem: 0,
            at: Date.now(),
            ...(ctx.link ? { link: ctx.link } : {}),
          });
      } else {
        const text = fill(a.text, c).slice(0, 300);
        if (!text.trim()) continue;
        const L = ctx.link || (cid ? { k: 'c', cid, mid: '' } : null);
        await db()
          .collection('users/' + to + '/act')
          .add({
            t: 'wf',
            from: 'wf_' + id,
            wn: wf.name || '',
            k: L ? L.k : '',
            cid: L ? L.cid : '',
            mid: L ? L.mid : '',
            rid: '',
            text: text.slice(0, 120),
            at: FieldValue.serverTimestamp(),
          });
        await sendTo(
          [to],
          '⚡ ' + (wf.name || '워크플로'),
          text,
          L && L.cid ? APP + '#m/' + L.k + '/' + L.cid + (L.mid ? '/' + L.mid : '') : APP,
          'wf_' + id,
        );
      }
      done++;
    }
  }
  await db()
    .doc('wf/' + id)
    .update({ runs: FieldValue.increment(1), lastRun: Date.now(), lastErr: err })
    .catch(() => {});
  logger.info('워크플로 실행', { id, done });
  return done;
}

/* 같은 일은 한 번만: wf/{id}/once/{열쇠} 를 처음 만든 쪽만 실행 (반응을 뺐다 다시 달거나, 트리거가 두 번 와도) */
export async function once(id, key) {
  try {
    await db()
      .doc('wf/' + id + '/once/' + String(key).replace(/[/]/g, '_').slice(0, 300))
      .create({ at: Date.now() });
    return true;
  } catch (e) {
    if (e && (e.code === 6 || e.code === 'already-exists' || /ALREADY_EXISTS/.test(String(e.message)))) return false;
    logger.error('워크플로 한 번 확인 실패', { id, key, e: String(e) });
    throw e;
  }
}
/* 켜진 워크플로 (조건 종류별) */
export async function wfsOf(k) {
  if (!(await featOn('wf'))) return []; /* 워크플로를 꺼 두면 시작하지 않아요 */
  const s = await db().collection(dataPath('wf')).where('on', '==', true).get();
  return s.docs.filter((d) => (d.data().trig || {}).k === k).map((d) => ({ id: d.id, wf: d.data() }));
}
/* 1분마다: 정해진 시각 워크플로 */
export async function runSchedWfs(sendTo, APP) {
  const now = seoulNow(Date.now());
  let n = 0;
  for (const { id, wf } of await wfsOf('sched')) {
    const key = schedDue(wf.trig, wf.lastKey, now);
    if (!key) continue;
    const ref = db().doc(dataPath('wf/' + id));
    const go = await db().runTransaction(async (t) => {
      const d = (await t.get(ref)).data() || {};
      if (d.lastKey === key || !d.on) return false;
      t.update(ref, { lastKey: key });
      return true;
    });
    if (!go) continue;
    try {
      await runWf(id, wf, { uid: '', cid: '' }, sendTo, APP);
      n++;
    } catch (e) {
      logger.error('워크플로 실패', { id, e: String(e) });
      await ref.update({ lastErr: String(e).slice(0, 200) });
    }
  }
  return n;
}
