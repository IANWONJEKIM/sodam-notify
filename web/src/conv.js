/* 대화 열기 */
import { listen, unlisten } from './listen.js';
import { db, FV } from './firebase.js';
import { toast, errMsg, ms } from './util.js';
import { convKey, convRef, dmId, chan, dm, nameOf, narrow, rootMsg, S } from './state.js';
import { phoneUI } from './pop.js';
import { pjSplit } from './resize.js';
import { unread } from './unread.js';
import { listenTasks, stopSubs } from './tasks.js';
import { renderMsgs, renderThread } from './ui/messages.js';
import { render } from './redraw.js';
import { listenPins, stopPins } from './msgact.js';
import { seenThread } from './threads.js';
import { stopCanvas } from './canvas.js';
import { clearPend } from './files.js';

function stopConv() {
  unlisten('conv:msgs');
  unlisten('conv:tasks');
  stopPins();
  stopRd();
  clearPend();
  S.tasks = [];
  stopSubs();
  S.tkx = null;
  S.tknew = false;
  S.tkn = null;
  S.tked = null;
  S.tks = '';
  S.pins = [];
  S.menu = null;
  S.sheet = null;
  closeThread(true);
}
function openConv(v) {
  stopConv();
  S.urg = false; /* 그래도 알리기는 그 DM에서 한 번만 */
  if (v.k === 'c') {
    var c = chan(v.id);
    if (c && c.kind === 'proj' && !v.tab) v.tab = unread('c_' + c.id, c) ? 'chat' : 'task';
    if (c && c.kind !== 'proj') delete v.tab;
  }
  /* '새 메시지' 구분선: 열기 전에 마지막으로 읽은 시각을 기억해요 */
  var ck = convKey(v),
    cc = v.k === 'c' ? chan(v.id) : v.k === 'd' ? dm(v.id) : null;
  S.divAt = cc && unread(ck, cc) && S.reads[ck] && S.reads[ck].at ? ms(S.reads[ck].at) : null;
  S.divScroll = !!S.divAt;
  S.view = v;
  S.msgs = [];
  S.lim = 60;
  S.emo = null;
  S.edit = null;
  S.pane = 'conv';
  S.atBottom = true;
  listenMsgs();
  listenPins();
  listenRd();
  if (v.tab) listenTasks();
  markRead();
  render();
  setTimeout(function () {
    var t = document.getElementById('ta');
    if (t && !phoneUI()) t.focus();
  }, 50);
}
/* 예전 글로 바로 가기: 그 글까지 보이려면 몇 개를 불러와야 하는지 (못 찾았거나 3,000개보다 멀면 0) */
function reachLim(mid) {
  var col = convRef(S.view).collection('msgs');
  return col
    .doc(mid)
    .get()
    .then(function (d) {
      var at = d.exists && d.data().at;
      if (!at) return 0;
      return col
        .where('at', '>=', at)
        .orderBy('at', 'desc')
        .limit(3000)
        .get()
        .then((s) => (s.size >= 3000 ? 0 : s.size + 20));
    })
    .catch(() => 0);
}
function listenMsgs() {
  var v = S.view;
  listen(
    'conv:msgs',
    convRef(v).collection('msgs').orderBy('at', 'desc').limit(S.lim),
    function (s) {
      if (S.view !== v) return;
      S.msgs = s.docs
        .map(function (d) {
          var o = d.data();
          o.id = d.id;
          return o;
        })
        .reverse();
      S.more = s.size >= S.lim;
      markRead();
      renderMsgs();
    },
    function (e) {
      toast('메시지를 불러오지 못했어요 · ' + errMsg(e));
    },
  );
}
/* 지금 이 대화가 화면에 보이나요? (휴대폰 목록·매장 도구 탭·다른 창이면 '읽음'으로 치지 않아요) */
function seeing() {
  if (document.hidden || ['stock', 'vmd', 'board', 'people', 'admin'].indexOf(S.tab) >= 0) return false;
  return !narrow() || S.pane === 'conv';
}
function markRead() {
  if (!S.view || !seeing() || (S.view.k !== 'c' && S.view.k !== 'd') || (S.view.tab === 'task' && !pjSplit())) return;
  var k = convKey(),
    c = S.view.k === 'c' ? chan(S.view.id) : dm(S.view.id);
  if (c && !unread(k, c) && S.reads[k]) return;
  db.collection('users')
    .doc(S.u.uid)
    .collection('reads')
    .doc(k)
    .set({ at: FV.serverTimestamp() })
    .catch(function () {});
  writeRd();
}
/* 읽음 표시(카카오톡처럼): 이 대화를 어디까지 읽었는지 멤버끼리 보는 칸 */
function writeRd() {
  var v = S.view;
  if (!v || (v.k !== 'c' && v.k !== 'd') || !seeing()) return;
  convRef(v)
    .collection('rd')
    .doc(S.u.uid)
    .set({ at: FV.serverTimestamp() })
    .catch(function () {});
}
function listenRd() {
  stopRd();
  var v = S.view;
  S.rd = {};
  listen(
    'conv:rd',
    convRef(v).collection('rd'),
    function (s) {
      if (S.view !== v) return;
      S.rd = {};
      s.forEach(function (d) {
        var a = d.data().at;
        S.rd[d.id] = a ? ms(a) : Date.now();
      });
      /* 내 칸이 없거나 마지막 메시지보다 옛날이면 (보고 있는 중이니) 지금으로 */
      var c = v.k === 'c' ? chan(v.id) : dm(v.id),
        mine = S.rd[S.u.uid] || 0;
      if (seeing() && (v.tab !== 'task' || pjSplit()) && (!mine || (c && c.lastAt && ms(c.lastAt) > mine + 1000)))
        writeRd();
      renderMsgs();
    },
    function () {},
  );
}
function stopRd() {
  unlisten('conv:rd');
  S.rd = {};
}
document.addEventListener('visibilitychange', function () {
  if (!document.hidden) markRead();
});
function openThread(mid) {
  unlisten('conv:thread');
  unlisten('conv:troot');
  unlisten('conv:tcm');
  S.task = null;
  S.prof = null;
  S.thread = mid;
  seenThread(S.view.k, S.view.id, mid);
  S.replies = [];
  S.troot = null;
  S.pane = 'thread';
  var v = S.view;
  /* 검색 등으로 아주 예전 스레드를 열면 원래 글이 아직 안 불러와져 있어요 → 그 글만 따로 */
  if (!rootMsg(mid))
    listen('conv:troot', convRef(v).collection('msgs').doc(mid), function (d) {
      if (S.thread !== mid || !d.exists) return;
      S.troot = Object.assign({}, d.data(), { id: d.id });
      renderThread();
    });
  listen(
    'conv:thread',
    convRef(v).collection('msgs').doc(mid).collection('replies').orderBy('at'),
    function (s) {
      if (S.thread !== mid) return;
      S.replies = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      /* 열어 둔 채로 새 답글이 와도 '본 것'으로 */
      if (!document.hidden && S.replies.length) seenThread(v.k, v.id, mid);
      renderThread();
    },
    function (e) {
      toast(errMsg(e));
    },
  );
  render();
  setTimeout(function () {
    var t = document.getElementById('tta');
    if (t && !phoneUI()) t.focus();
  }, 50);
}
function closeThread(silent) {
  unlisten('conv:thread');
  unlisten('conv:troot');
  unlisten('conv:tcm');
  S.thread = null;
  S.replies = [];
  S.task = null;
  S.prof = null;
  S.tcm = [];
  S.fv = false;
  S.sp = null; /* PC 오른쪽 칸: 고정·멤버·설정·⋯ 메뉴 */
  S.spPick = false;
  stopCanvas();
  if (S.pane === 'thread') S.pane = S.view ? 'conv' : 'list';
  if (!silent) render();
}
function openDM(uid) {
  var id = dmId(S.u.uid, uid),
    ref = db.collection('dms').doc(id);
  ref
    .get()
    .then(function (d) {
      if (d.exists) return;
      var m = [S.u.uid, uid].sort();
      return ref.set({ m: m, at: FV.serverTimestamp() });
    })
    .then(function () {
      openConv({ k: 'd', id: id });
    })
    .catch(function (e) {
      toast('DM을 열지 못했어요 · ' + errMsg(e));
    });
}

/* 그룹 DM (나 포함 3~8명) · 같은 사람들끼리 방이 있으면 그 방을 열어요 */
var GMAX = 8;
function openGroup(uids) {
  var m = uids
    .filter(function (u, i) {
      return u && u !== S.u.uid && uids.indexOf(u) === i;
    })
    .concat([S.u.uid])
    .sort();
  if (m.length <= 2) return openDM(m[0] === S.u.uid ? m[1] || S.u.uid : m[0]);
  if (m.length > GMAX) return toast('그룹 DM은 나를 포함해 ' + GMAX + '명까지예요');
  var key = m.join(',');
  var old = S.dms.filter(function (d) {
    return d.g && (d.m || []).slice().sort().join(',') === key;
  })[0];
  if (old) return openConv({ k: 'd', id: old.id });
  var id = 'g_' + db.collection('dms').doc().id;
  db.collection('dms')
    .doc(id)
    .set({ m: m, g: true, at: FV.serverTimestamp() })
    .then(function () {
      openConv({ k: 'd', id: id });
    })
    .catch(function (e) {
      toast('그룹 DM을 만들지 못했어요 · ' + errMsg(e));
    });
}

/* 그룹 DM 나가기: '○○님이 나갔어요'를 남기고, 멤버에서 나를 빼요 (규칙: 나만 뺄 수 있음) */
function leaveGroup(id) {
  var ref = db.collection('dms').doc(id),
    me = nameOf(S.u.uid),
    b = db.batch();
  b.set(ref.collection('msgs').doc(), { uid: S.u.uid, text: '', sys: 'left', at: FV.serverTimestamp(), men: [] });
  b.update(ref, { last: { text: me + '님이 나갔어요', by: S.u.uid }, lastAt: FV.serverTimestamp() });
  return b
    .commit()
    .then(function () {
      /* 나가기 전에 그 방 듣기를 먼저 멈춰요 (나간 뒤엔 읽을 권한이 없어서) */
      if (S.view && S.view.k === 'd' && S.view.id === id) {
        stopConv();
        S.view = null;
        S.pane = 'list';
      }
      return ref.update({ m: FV.arrayRemove(S.u.uid) });
    })
    .then(
      function () {
        toast('그룹 DM에서 나왔어요');
        render();
      },
      function (e) {
        toast('나가지 못했어요 · ' + errMsg(e));
      },
    );
}
export {
  reachLim,
  leaveGroup,
  stopConv,
  openConv,
  listenMsgs,
  markRead,
  openThread,
  closeThread,
  openDM,
  openGroup,
  GMAX,
};
