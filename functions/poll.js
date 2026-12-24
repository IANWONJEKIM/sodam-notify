/* 🗳 투표 (원제님 2026-12-20, 카카오톡 투표 참고) — 계산은 pollrules.js (테스트 tests/poll.test.js)
   앱은 투표 메시지·표를 직접 쓰지 못하고(규칙), 이 서버 호출 poll 하나로만 해요 → 익명 투표는 누가 뭘 골랐는지 아무도 못 봐요
   op make  {k, cid, q, opts[], multi, anon, add, end}  메시지 + polls/{mid} {k, cid, by, anon, due(마감 ms, 끝나면 지움), nudgeAt}
      vote  {k, cid, mid, sel[]}  고른 것 = polls/{mid}/v/{uid}(서버만) + users/{uid}/pollv/{mid}(나만 읽음) · 빈 목록 = 취소
      add   {k, cid, mid, t}      항목 더하기 (만들 때 허용했거나 만든 사람)
      end   {k, cid, mid}         만든 사람이 끝내기
      nudge {k, cid, mid}         만든 사람이 아직 안 한 사람에게 알림 (10분에 한 번 · 익명이어도 이름은 안 드러남)
   마감: tick → pollDue 가 due 지난 투표를 끝내고 만든 사람에게 결과 알림 */
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { makePoll, isOpen, cleanSel, applyVote, addOpt, notVoted, topLine } from './pollrules.js';

const db = () => getFirestore();
const ID = /^[A-Za-z0-9_-]{1,80}$/;

function bad(e) {
  return new HttpsError('invalid-argument', String((e && e.message) || e));
}
function linkOf(app, k, cid, mid) {
  return app + '#m/' + k + '/' + cid + '/' + mid;
}

/* X = index.js 도우미 {canSee, convUids, sendTo, APP} */
export async function pollCall(req, X) {
  const uid = req.auth && req.auth.uid,
    email = String((req.auth && req.auth.token && req.auth.token.email) || '').toLowerCase();
  if (!uid) throw new HttpsError('unauthenticated', '로그인해 주세요');
  const d = req.data || {},
    op = String(d.op || ''),
    k = d.k === 'd' ? 'd' : 'c',
    cid = String(d.cid || '');
  const conv = await X.canSee(uid, email, k, cid);
  if (!conv) throw new HttpsError('permission-denied', '이 대화를 볼 수 없어요');
  if (k === 'c' && conv.kind === 'proj' && conv.done === true)
    throw new HttpsError('failed-precondition', '완료된 프로젝트예요 · 읽기만 할 수 있어요');
  const base = (k === 'c' ? 'channels/' : 'dms/') + cid,
    now = Date.now();

  if (op === 'make') {
    let p;
    try {
      p = makePoll(d, uid, now);
    } catch (e) {
      throw bad(e);
    }
    const ref = db()
      .collection(base + '/msgs')
      .doc();
    const b = db().batch();
    b.set(ref, { uid, text: '🗳 투표 · ' + p.q, at: FieldValue.serverTimestamp(), men: [], poll: p });
    b.set(
      db().doc('polls/' + ref.id),
      Object.assign({ k, cid, by: uid, anon: p.anon, at: now }, p.end ? { due: p.end } : {}),
    );
    /* 채널 문서는 관리자도 읽어서, 채널엔 글을 남기지 않아요 (DM 만) */
    b.update(db().doc(base), {
      last: k === 'c' ? { by: uid } : { text: ('🗳 ' + p.q).slice(0, 80), by: uid },
      lastAt: FieldValue.serverTimestamp(),
    });
    await b.commit();
    return { mid: ref.id };
  }

  const mid = String(d.mid || '');
  if (!ID.test(mid)) throw new HttpsError('invalid-argument', '투표를 찾지 못했어요');
  const mref = db().doc(base + '/msgs/' + mid),
    pref = db().doc('polls/' + mid);

  if (op === 'nudge') {
    const [m, meta] = await Promise.all([mref.get(), pref.get()]);
    const p = m.exists && !m.data().del && m.data().poll,
      md = meta.data();
    if (!p || !md || md.cid !== cid || md.k !== k) throw new HttpsError('not-found', '투표를 찾지 못했어요');
    if (p.by !== uid) throw new HttpsError('permission-denied', '만든 사람만 알릴 수 있어요');
    if (!isOpen(p, now)) throw new HttpsError('failed-precondition', '종료된 투표예요');
    if (md.nudgeAt && now - md.nudgeAt < 10 * 60e3)
      throw new HttpsError('resource-exhausted', '조금 전에 알렸어요 · 10분 뒤에 다시 알릴 수 있어요');
    const voters = (await pref.collection('v').get()).docs.map((x) => x.id);
    const to = notVoted(await X.convUids(k, conv), voters).filter((u) => u !== uid);
    await pref.update({ nudgeAt: now });
    await X.sendTo(to, '🗳 투표해 주세요', p.q, linkOf(X.APP, k, cid, mid), 'poll_' + mid);
    return { n: to.length };
  }

  return db().runTransaction(async (t) => {
    const [m, meta] = await Promise.all([t.get(mref), t.get(pref)]);
    const p = m.exists && !m.data().del && m.data().poll,
      md = meta.data();
    if (!p || !md || md.cid !== cid || md.k !== k) throw new HttpsError('not-found', '투표를 찾지 못했어요');
    if (!isOpen(p, now)) throw new HttpsError('failed-precondition', '종료된 투표예요');

    if (op === 'vote') {
      const vref = pref.collection('v').doc(uid),
        mine = db().doc('users/' + uid + '/pollv/' + mid);
      const prev = ((await t.get(vref)).data() || {}).o || [];
      let sel;
      try {
        sel = cleanSel(p, d.sel);
      } catch (e) {
        throw bad(e);
      }
      t.update(mref, { poll: applyVote(p, prev, sel, uid) });
      if (sel.length) {
        t.set(vref, { o: sel, at: now });
        t.set(mine, { o: sel, at: now, k, cid });
      } else {
        t.delete(vref);
        t.delete(mine);
      }
      return { o: sel };
    }
    if (op === 'add') {
      let q;
      try {
        q = addOpt(p, d.t, uid);
      } catch (e) {
        throw bad(e);
      }
      t.update(mref, { poll: q });
      return { ok: true };
    }
    if (op === 'end') {
      if (p.by !== uid) throw new HttpsError('permission-denied', '만든 사람만 끝낼 수 있어요');
      t.update(mref, { poll: Object.assign({}, p, { done: true, doneAt: now }) });
      t.update(pref, { due: FieldValue.delete() });
      return { ok: true };
    }
    throw new HttpsError('invalid-argument', '잘못된 요청이에요');
  });
}

/* 마감 시각이 지난 투표 끝내기 (tick 1분마다) → 만든 사람에게 결과 알림 */
export async function pollDue(now, X) {
  const s = await db().collection('polls').where('due', '<=', now).limit(50).get();
  let n = 0;
  for (const doc of s.docs) {
    const md = doc.data(),
      mref = db().doc((md.k === 'd' ? 'dms/' : 'channels/') + md.cid + '/msgs/' + doc.id);
    const p = await db().runTransaction(async (t) => {
      const m = await t.get(mref);
      const q = m.exists && !m.data().del && m.data().poll;
      t.update(doc.ref, { due: FieldValue.delete() });
      if (!q || q.done) return null;
      const out = Object.assign({}, q, { done: true, doneAt: now });
      t.update(mref, { poll: out });
      return out;
    });
    if (!p) continue;
    n++;
    await X.sendTo(
      [md.by],
      '🗳 투표가 종료됐어요',
      (p.q + ' · ' + topLine(p)).slice(0, 180),
      linkOf(X.APP, md.k, md.cid, doc.id),
      'pollend_' + doc.id,
    ).catch(() => {});
  }
  return n;
}
