/* 💬 대화 (검수 3단계 2026-12-20, index.js 에서 나눔): 메시지·답글 알림 · 반응·새 채널·채널 입장(워크플로) · 워크플로 바로가기 · 들어오는 웹훅 · 투표 */
/* ══ ⚡ 워크플로 ══ (wf.js) 정해진 시각은 tick 에서 · 반응·새 멤버는 문서가 바뀔 때 · 바로가기는 wfRun */
/* 🗳 투표 (poll.js): 대화 멤버 중 지금 직원인 사람(uid) */
import { featOn } from './feats.js';
import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { dataPath } from './sheets.js';
import { runWf, wfsOf, newReacts, once } from './wf.js';
import { hookKey, readBody, rateNext } from './hookrules.js';
import { pollCall } from './poll.js';
import { OWNER } from './owner.js';
import {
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
} from './fn_base.js';
export const onChannelMsg = onDocumentCreated('channels/{cid}/msgs/{mid}', async (ev) => {
  const m = ev.data && ev.data.data();
  if (!m || m.sys || m.del) return;
  const { cid, mid } = ev.params;
  const lp = addPreview(ev.data.ref, m);
  const c = (await db.doc('channels/' + cid).get()).data();
  if (!c || (c.kind === 'proj' && !(await featOn('proj')))) return lp;
  const users = await activeStaff(await usersByEmail(c.mem || []));
  const who = m.bot ? (m.bot.k === 'hook' ? '🔗 ' : m.bot.k === 'biz' ? '' : '⚡ ') + m.bot.n : await nameOf(m.uid);
  const n = await deliver(
    users,
    { key: 'c_' + cid, kind: 'c', men: m.men, from: m.uid, text: m.text, now: { k: 'c', cid, mid, men: m.men } },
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
    {
      key: 'd_' + did,
      kind: 'd',
      men: m.men,
      urg: !!m.urg,
      from: m.uid,
      text: m.text,
      now: { k: 'd', cid: did, mid, men: m.men },
    },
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
  if (!conv || (conv.kind === 'proj' && !(await featOn('proj')))) return lp;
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
      now: { k, cid, mid, rid, men: m.men, root: root.uid },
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
  if (!(await featOn('wf'))) throw new HttpsError('failed-precondition', '워크플로 기능이 꺼져 있어요');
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
        throw new HttpsError('invalid-argument', f.l + ' 값을 다시 선택해 주세요');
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
  if (!(await featOn('wf'))) return res.status(404).json({ ok: false, err: '주소가 맞지 않거나 꺼져 있어요' });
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
export const poll = onCall(async (req) => {
  if (!(await isStaffReq(req))) throw new HttpsError('permission-denied', '직원만 쓸 수 있어요');
  return pollCall(req, POLL_X);
});
