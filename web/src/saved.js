/* 🔖 나중에 보기: 나만 보는 목록 (msgact.js 에서 옮김) */
import { convKey, S } from './state.js';
import { db, FV } from './firebase.js';
import { toast, errMsg } from './util.js';
import { findMsg } from './convcore.js';
import { short } from './actlog.js';

/* ── 나중에 보기 (나만 보는 목록) ── */
function savedKey(v, id, rid) {
  return convKey(v) + '_' + id + (rid ? '_' + rid : '');
}
function isSaved(id, rid) {
  var k = savedKey(S.view, id, rid);
  return S.saved.some(function (s) {
    return s.id === k && !s.done;
  });
}
function toggleSave(id, rid) {
  var x = findMsg(id, rid);
  if (!x) return;
  var k = savedKey(S.view, id, rid),
    ref = db.collection('users').doc(S.u.uid).collection('saved').doc(k),
    on = !isSaved(id, rid);
  (on
    ? ref.set({
        k: S.view.k,
        cid: S.view.id,
        mid: id,
        rid: rid || '',
        uid: x.uid,
        text: short(x.text),
        mat: x.at || null,
        at: FV.serverTimestamp(),
        done: false,
      })
    : ref.delete()
  ).then(
    function () {
      toast(on ? '🔖 나중에 보기에 추가했어요' : '나중에 보기에서 제외했어요');
    },
    function (e) {
      toast(errMsg(e));
    },
  );
}
function savedDone(key, done) {
  db.collection('users')
    .doc(S.u.uid)
    .collection('saved')
    .doc(key)
    .update({ done: done })
    .catch(function (e) {
      toast(errMsg(e));
    });
}
function savedDel(key) {
  db.collection('users')
    .doc(S.u.uid)
    .collection('saved')
    .doc(key)
    .delete()
    .catch(function (e) {
      toast(errMsg(e));
    });
}

export { isSaved, toggleSave, savedDone, savedDel };
