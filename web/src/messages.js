/* 보내기 · 반응 · 수정/삭제 */
import { FV, stor } from './firebase.js';
import { runSlash } from './slash.js';
import { toast, errMsg } from './util.js';
import { nameOf, convRef, S } from './state.js';
import { renderMsgs, renderThread } from './ui/messages.js';
import { findMsg, actMention, actReply, actReact } from './msgact.js';
import { touchThread } from './threads.js';
import { takeFiles } from './files.js';

function mentions(text) {
  var out = [];
  Object.keys(S.users).forEach(function (uid) {
    var n = nameOf(uid);
    if (n && text.indexOf('@' + n) >= 0) out.push(uid);
  });
  if (/@(전체|channel|모두)/.test(text)) out.push('*');
  return out;
}
/* 글 없이 사진만 보낼 때 목록·알림에 보이는 말 */
function filesLabel(fs) {
  var n = fs.filter(function (f) {
    return f.k === 'img';
  }).length;
  return n === fs.length ? '사진 ' + n + '장' : fs.length === 1 ? '파일: ' + fs[0].n : '파일 ' + fs.length + '개';
}
/* ctx: 사진이 다 올라간 뒤 자동으로 보낼 때 (누른 때의 대화·스레드·업무), files: 그때 붙일 파일 */
function send(text, which, files, ctx) {
  text = text.replace(/\s+$/, '');
  /* / 명령어: 맨 앞이 / 면 실행하고 보내지 않아요 · // 로 시작하면 / 글 그대로 보내요 (slash.js) */
  if (!ctx && /^\/\//.test(text.trim())) text = text.trim().slice(1);
  else if (!ctx && !(files && files.length) && /^\/\S/.test(text.trim()) && runSlash(text)) return;
  var fs = files || takeFiles(which);
  if (fs === null) return;
  if (!text.trim() && !fs.length) return;
  var v = ctx ? ctx.v : S.view,
    ref = convRef(v),
    m = { uid: S.u.uid, text: text.slice(0, 4000), at: FV.serverTimestamp(), men: mentions(text) };
  if (fs.length) {
    m.files = fs;
    m.hasF = true;
  }
  /* DM '그래도 알리기': 이번 한 번만 */
  if (S.urg && v.k === 'd' && which === 'ta') {
    m.urg = true;
    S.urg = false;
  }
  var lastText = text.trim() ? text : filesLabel(fs);
  if (which === 'tkc') {
    var tr = ref.collection('tasks').doc(ctx ? ctx.tk : S.task);
    tr.collection('cmts')
      .add(m)
      .then(function () {
        return tr.update({ cc: FV.increment(1) });
      })
      .catch(function (e) {
        toast('보내지 못했어요 · ' + errMsg(e));
      });
    return;
  }
  if (which === 'tta') {
    var mid = ctx ? ctx.th : S.thread,
      pr = ref.collection('msgs').doc(mid);
    var parent = findMsg(mid);
    pr.collection('replies')
      .add(m)
      .then(function (r) {
        /* 활동 기록은 지금 대화 기준이라, 그사이 다른 방으로 옮겼으면 건너뛰어요 */
        if (S.view === v) {
          actMention(m.men, mid, r.id, text);
          actReply(parent, mid, r.id, text);
        }
        touchThread(v.k, v.id, mid);
        return pr.update({ rc: FV.increment(1), lastReplyAt: FV.serverTimestamp(), ru: FV.arrayUnion(S.u.uid) });
      })
      .catch(function (e) {
        toast('보내지 못했어요 · ' + errMsg(e));
      });
    return;
  }
  if (S.view === v) S.atBottom = true;
  ref
    .collection('msgs')
    .add(m)
    .then(function (r) {
      if (S.view === v) actMention(m.men, r.id, '', text);
      /* 채널 문서는 관리자도 읽어서 채널엔 글을 남기지 않아요 (DM 만) */
      return ref.update({
        last: v.k === 'c' ? { by: S.u.uid } : { text: lastText.slice(0, 80), by: S.u.uid },
        lastAt: FV.serverTimestamp(),
      });
    })
    .catch(function (e) {
      toast('보내지 못했어요 · ' + errMsg(e));
    });
}
function msgRef(id, rid) {
  var r = convRef()
    .collection('msgs')
    .doc(rid ? S.thread : id);
  return rid ? r.collection('replies').doc(rid) : r;
}
function react(id, rid, key) {
  var list = (rid ? S.replies : S.msgs).filter(function (x) {
    return x.id === (rid || id);
  })[0];
  if (!list) return;
  var v0 = S.view,
    has = ((list.re || {})[key] || []).indexOf(S.u.uid) >= 0,
    up = {};
  up['re.' + key] = has ? FV.arrayRemove(S.u.uid) : FV.arrayUnion(S.u.uid);
  /* 어느 이모지를 바꿨는지 (규칙이 '나만 넣고 뺐는지' 확인할 때 써요) */
  up.rk = key;
  msgRef(id, rid)
    .update(up)
    .then(function () {
      if (S.view === v0) actReact(list, id, rid, key, !has);
    })
    .catch(function (e) {
      toast(errMsg(e));
    });
}
function delMsg(id, rid) {
  var x = (rid ? S.replies : S.msgs).filter(function (o) {
    return o.id === (rid || id);
  })[0];
  if (!x) return;
  var r = msgRef(id, rid);
  /* 내가 올린 사진·파일도 같이 지워요 (실패해도 메시지는 지워요) */
  if (x.files && x.uid === S.u.uid)
    x.files.forEach(function (f) {
      if (f.p)
        stor
          .ref(f.p)
          .delete()
          .catch(function () {});
    });
  (!rid && x.rc > 0
    ? r.update({ text: '', del: true, files: FV.delete(), hasF: FV.delete() })
    : r.delete().then(function () {
        if (rid)
          return convRef()
            .collection('msgs')
            .doc(S.thread)
            .update({ rc: FV.increment(-1) });
      })
  ).catch(function (e) {
    toast('지우지 못했어요 · ' + errMsg(e));
  });
}
function saveEdit(id, rid, text) {
  text = text.replace(/\s+$/, '');
  if (!text.trim()) return;
  msgRef(id, rid)
    .update({ text: text.slice(0, 4000), ed: FV.serverTimestamp(), men: mentions(text) })
    .then(function () {
      S.edit = null;
      rid ? renderThread() : renderMsgs();
    })
    .catch(function (e) {
      toast('고치지 못했어요 · ' + errMsg(e));
    });
}

export { mentions, send, msgRef, react, delMsg, saveEdit };
