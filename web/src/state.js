/* 상태 · 공통 도우미 */
import { db } from './firebase.js';
import { OWNER } from './util.js';
import { render } from './ui/render.js';

var S = {
  u: null,
  email: '',
  me: null,
  staff: {},
  users: {},
  channels: [],
  dms: [],
  reads: {},
  view: null,
  msgs: [],
  lim: 60,
  thread: null,
  replies: [],
  pane: 'list',
  emo: null,
  edit: null,
  loaded: {},
  tasks: [],
  task: null,
  tcm: [],
  cf: null,
  tkf: 'all',
  tab: 'home' /* 아래·왼쪽 탭: home | dm | act | saved */,
  saved: [],
  acts: [],
  pins: [],
  threads: [] /* 내가 참여한 스레드 */,
  troots: {} /* 그 스레드의 원래 메시지 */,
  thAdded: {},
  menu: null /* PC ⋯ 메뉴가 열린 메시지 */,
  sheet: null /* 휴대폰 아래 메뉴 {id, rid} */,
  fwd: null /* 전달할 메시지 */,
};
var UN = [];
function off() {
  UN.forEach(function (f) {
    try {
      f();
    } catch (e) {}
  });
  UN = [];
}
var LS = {
  CUN: null,
  TUN: null,
  TKUN: null,
  TCUN: null,
  PUN: null,
  CVUN: null,
}; /* 지금 듣고 있는 구독 해제 함수 (대화·스레드·할 일·댓글) */
function isAdmin() {
  return S.email === OWNER || !!(S.me && S.me.admin);
}
function nameOf(uid) {
  var u = S.users[uid];
  if (!u) return '알 수 없음';
  /* 본인이 정한 표시 이름 → 관리자가 등록한 이름 → 구글 이름 */
  var st = S.staff[u.email];
  return u.dname || (st && st.name) || u.name || u.email;
}
function userOfEmail(e) {
  for (var k in S.users) if (S.users[k].email === e) return k;
  return '';
}
function convKey(v) {
  v = v || S.view;
  return v ? (v.k === 'c' ? 'c_' : 'd_') + v.id : '';
}
function convRef(v) {
  v = v || S.view;
  return db.collection(v.k === 'c' ? 'channels' : 'dms').doc(v.id);
}
function dmId(a, b) {
  return a < b ? a + '_' + b : b + '_' + a;
}
function dmOther(d) {
  return (
    (d.m || []).filter(function (x) {
      return x !== S.u.uid;
    })[0] || S.u.uid
  );
}
/* 나 말고 대화에 든 사람들 (1:1이면 한 명, 나에게 메모면 나) */
function dmOthers(d) {
  var o = (d.m || []).filter(function (x) {
    return x !== S.u.uid;
  });
  return o.length ? o : [S.u.uid];
}
function dmName(d) {
  var o = dmOthers(d);
  return (
    o
      .map(nameOf)
      .sort(function (a, b) {
        return String(a).localeCompare(String(b), 'ko');
      })
      .join(', ') +
    /* 그룹 DM에서 사람들이 나가 한 명만 남으면 1:1 DM과 헷갈리지 않게 */
    (d.g && o.length < 2 ? ' (그룹)' : '')
  );
}
/* 내가 들어간 채널 (공개 채널도 mem = 들어간 사람) */
function joined(c) {
  return !!c && (c.mem || []).indexOf(S.email) >= 0;
}
function chan(id) {
  for (var i = 0; i < S.channels.length; i++) if (S.channels[i].id === id) return S.channels[i];
  return null;
}
function dm(id) {
  for (var i = 0; i < S.dms.length; i++) if (S.dms[i].id === id) return S.dms[i];
  return null;
}
function vis(c) {
  return !c.priv || (c.mem || []).indexOf(S.email) >= 0;
}
function memOf(c) {
  return c && c.priv
    ? c.mem || []
    : Object.keys(S.staff).filter(function (e) {
        return S.staff[e].active !== false;
      });
}
function sname(e) {
  return (S.staff[e] && S.staff[e].name) || e;
}
var rT;
/* 데이터가 바뀌어 다시 그릴 때: 한글을 조합하는 중이면 끝날 때까지 미뤄요 (글자가 빠지거나 두 번 들어가지 않게) */
var composing = false,
  waitRender = false;
document.addEventListener('compositionstart', function () {
  composing = true;
});
document.addEventListener('compositionend', function () {
  composing = false;
  if (waitRender) {
    waitRender = false;
    soon();
  }
});
/* 숫자 칸(검수 수량 등)을 적는 중이면 칸을 벗어날 때까지 미뤄요 (휴대폰 키보드가 닫히지 않게) */
function typingNum() {
  var a = document.activeElement;
  return !!(a && a.tagName === 'INPUT' && a.type === 'number');
}
document.addEventListener('focusout', function (ev) {
  if (waitRender && ev.target && ev.target.type === 'number') {
    waitRender = false;
    setTimeout(soon, 0);
  }
});
/* 지금 한글(등)을 조합하는 중인가요? (render.js 가 다시 그리기를 미룰 때 씀) */
function isComposing() {
  return composing;
}
function soon() {
  clearTimeout(rT);
  if (composing || typingNum()) {
    waitRender = true;
    return;
  }
  rT = setTimeout(function () {
    if (composing || typingNum()) waitRender = true;
    else render();
  }, 30);
}
function narrow() {
  return window.innerWidth < 900;
}

export {
  isComposing,
  off,
  isAdmin,
  nameOf,
  userOfEmail,
  convKey,
  convRef,
  dmId,
  dmOther,
  dmOthers,
  dmName,
  joined,
  chan,
  dm,
  vis,
  memOf,
  sname,
  soon,
  narrow,
  S,
  UN,
  LS,
};
