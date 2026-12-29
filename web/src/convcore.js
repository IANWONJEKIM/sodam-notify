/* 💬 대화의 밑바탕: 오른쪽 칸 닫기 · 메시지 찾기·자리 · 고정 듣기 (conv.js·msgact.js·messages.js·canvas.js 에서 옮김)
   대화를 여는 일(conv.js)과 화면은 가져오지 않아요 */
import { unlisten, listen } from './listen.js';
import { S, rootMsg, convRef } from './state.js';
import { render } from './redraw.js';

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
function stopCanvas() {
  unlisten('conv:canvas');
  S.cv = false;
  S.cvb = [];
  S.cvEdit = null;
  S.cvMenu = null;
  S.cvDel = null;
}

/* 지금 보고 있는 메시지(또는 스레드 답글) 찾기 */
function findMsg(id, rid) {
  if (rid)
    return S.replies.filter(function (x) {
      return x.id === rid;
    })[0];
  return rootMsg(id);
}
/* 고정 목록: 대화방을 열면 같이 들어요 */
function listenPins() {
  stopPins();
  var v = S.view;
  S.pins = [];
  listen(
    'conv:pins',
    convRef(v).collection('msgs').orderBy('pinAt', 'desc').limit(50),
    function (s) {
      if (S.view !== v && !(S.view && S.view.k === 'pins' && S.view.id === v.id)) return;
      S.pins = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      /* 고정 목록 화면이면 다시 그리고, 대화 화면이면 머리의 📌 개수만 바꿔요 */
      if (S.view && S.view.k === 'pins') return render();
      var b = document.querySelector('[data-act="pins"]');
      if (!b) return;
      b.hidden = !S.pins.length;
      b.querySelector('.n').textContent = S.pins.length;
    },
    function () {},
  );
}
function stopPins() {
  unlisten('conv:pins');
}
function msgRef(id, rid) {
  var r = convRef()
    .collection('msgs')
    .doc(rid ? S.thread : id);
  return rid ? r.collection('replies').doc(rid) : r;
}
export { closeThread, findMsg, listenPins, stopPins, msgRef };
