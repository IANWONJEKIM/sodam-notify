/* 🔔 내 활동: 멘션·답글·반응을 받는 사람 칸에 남기기 (msgact.js 에서 옮김) */
import { chan, dm, S } from './state.js';
import { db, FV } from './firebase.js';

function short(t) {
  t = String(t || '').replace(/\s+/g, ' ');
  return t.length > 100 ? t.slice(0, 99) + '…' : t;
}

/* ── 내 활동: 멘션 · 반응 · 답글을 받는 사람 칸에 남겨요 ── */
/* 받는 사람이 이 대화를 볼 수 있는지 (규칙과 같은 기준) */
function canSee(uid) {
  var v = S.view;
  if (v.k === 'd') {
    var d = dm(v.id);
    return !!d && (d.m || []).indexOf(uid) >= 0;
  }
  var c = chan(v.id),
    u = S.users[uid];
  return !!c && !!u && (!c.priv || (c.mem || []).indexOf(u.email) >= 0);
}
function actRef(to, aid) {
  return db.collection('users').doc(to).collection('act').doc(aid);
}
function actBase(t, mid, rid, text) {
  return {
    t: t,
    from: S.u.uid,
    k: S.view.k,
    cid: S.view.id,
    mid: mid,
    rid: rid || '',
    text: short(text).slice(0, 120),
    at: FV.serverTimestamp(),
  };
}
/* 보낸 메시지의 @멘션 (@전체는 활동에 남기지 않아요: 너무 많아져서) */
function actMention(men, mid, rid, text) {
  (men || []).forEach(function (to) {
    if (to === '*' || to === S.u.uid || !canSee(to)) return;
    actRef(to, 'men_' + (rid || mid))
      .set(actBase('men', mid, rid, text))
      .catch(function () {});
  });
}
/* 스레드 답글 → 원래 글쓴이에게 */
function actReply(parent, mid, rid, text) {
  if (!parent || parent.uid === S.u.uid || !canSee(parent.uid)) return;
  actRef(parent.uid, 'rp_' + rid)
    .set(actBase('rp', mid, rid, text))
    .catch(function () {});
}
/* 반응 → 글쓴이에게 (반응을 빼면 지워요) */
function actReact(x, mid, rid, key, on) {
  if (!x || x.uid === S.u.uid || !canSee(x.uid)) return;
  var a = actRef(x.uid, 're_' + (rid || mid) + '_' + key + '_' + S.u.uid);
  if (!on) return a.delete().catch(function () {});
  var o = actBase('re', mid, rid, x.text);
  o.emo = key;
  a.set(o).catch(function () {});
}
function actSeen() {
  db.collection('users')
    .doc(S.u.uid)
    .collection('reads')
    .doc('act')
    .set({ at: FV.serverTimestamp() })
    .catch(function () {});
}

export { actMention, actReply, actReact, actSeen, short };
