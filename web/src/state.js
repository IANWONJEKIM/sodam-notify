/* 상태 · 공통 도우미 */
import { db } from './firebase.js';
import { OWNER } from './util.js';
import { render } from './redraw.js';
import { unlistenAll } from './listen.js';
import { on as featOn } from './feat.js';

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
    } catch {}
  });
  UN = [];
  unlistenAll(); /* 남은 구독도 전부 (listen.js) */
}
function isAdmin() {
  return S.email === OWNER || !!(S.me && S.me.admin);
}
function nameOf(uid) {
  var u = S.users[uid];
  /* 서버가 올린 글: 업무 알림·워크플로·웹훅 (검색·저장·고정 목록에서도 이름이 보이게) */
  if (!u && uid === 'biz') return 'SODAM STORE'; /* 업무 알림 보내는 이름 (원제님 2026-12-17, 예전 소다미) */
  if (!u && /^wf_/.test(uid || '')) return '⚡ 워크플로';
  if (!u && /^wh_/.test(uid || '')) return '🔗 웹훅';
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
/* 프로젝트 기능을 꺼 두면 프로젝트는 어디에서도 안 보여요 (목록·검색·전달·안 읽음 · 기록은 그대로) */
function projOff(c) {
  return !!c && c.kind === 'proj' && !featOn('proj');
}
function joined(c) {
  return !!c && !projOff(c) && (c.mem || []).indexOf(S.email) >= 0;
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
  return !projOff(c) && (!c.priv || (c.mem || []).indexOf(S.email) >= 0);
}
/* 퇴사 처리한 사람 (staff.active false) — 읽음 숫자·@멘션·담당 고르기에서 빼요 (원제님 2026-12-11 검수 C1·C2) */
function gone(e) {
  var s = S.staff[e];
  return !!(s && s.active === false);
}
function goneUid(u) {
  return !!(S.users[u] && gone(S.users[u].email));
}
function memOf(c) {
  return c && c.priv
    ? (c.mem || []).filter(function (e) {
        return !gone(e);
      })
    : Object.keys(S.staff).filter(function (e) {
        return S.staff[e].active !== false;
      });
}
function sname(e) {
  return (S.staff[e] && S.staff[e].name) || e;
}
/* 팀 · 직급 한 줄 (예: "MD · 매니저") — DM 머리 · @멘션 · 사람 고르기 · 채널 멤버 (원제님 2026-12-07) */
function roleOfEmail(e) {
  var st = S.staff[e];
  if (!st) return '';
  return (st.teams || []).concat(st.rank ? [st.rank] : []).join(' · ');
}
function roleOf(uid) {
  var u = S.users[uid];
  return u && u.email ? roleOfEmail(u.email) : '';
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
/* ── 글 치는 중에는 그 입력칸을 다시 만들지 않아요 (앱 전체 공통 · 원제님 2026-12-03) ──
   화면을 다시 그리면 입력칸이 새로 만들어져서 한글 조합이 끊기고 자음·모음이 갈라져요.
   마지막 입력(조합 포함) 뒤 0.9초 안이면 '치는 중'으로 보고, 다시 그리기를 그 뒤로 미뤄요.
   단, 사람이 직접 누른 동작(버튼·목록 누르기)은 바로 그려요. */
var lastType = 0,
  userAct = false;
function isText(a) {
  return !!(
    a &&
    (a.tagName === 'TEXTAREA' ||
      (a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range|file|color)$/.test(a.type)) ||
      a.isContentEditable)
  );
}
['input', 'compositionstart', 'compositionupdate', 'keydown'].forEach(function (n) {
  document.addEventListener(
    n,
    function (ev) {
      if (!isText(ev.target)) return;
      /* Enter·Esc 는 '치기'가 아니라 동작(저장·보내기·닫기)이라 바로 그려요 */
      if (n === 'keydown' && !ev.isComposing && (ev.key === 'Enter' || ev.key === 'Escape')) {
        userAct = true;
        setTimeout(function () {
          userAct = false;
        }, 0);
        return;
      }
      lastType = Date.now();
    },
    true,
  );
});
['click', 'change', 'submit'].forEach(function (n) {
  document.addEventListener(
    n,
    function () {
      userAct = true;
      setTimeout(function () {
        userAct = false;
      }, 0);
    },
    true,
  );
});
/* el 안의 입력칸에서 지금 글을 치는 중인가요? (el 이 없으면 화면 어디든) */
function typingIn(el) {
  if (userAct) return false;
  var a = document.activeElement;
  if (!isText(a) || (el && !el.contains(a))) return false;
  return composing || Date.now() - lastType < 900;
}
/* 지금 사람이 누른 것 때문에 그리는 중인가요? (아니면 데이터가 와서) */
function acting() {
  return userAct;
}
/* 치는 중이면 잠시 뒤에 다시 해 보기 (같은 일은 한 번만 걸어 둬요) */
var laterT = {};
function redoLater(key, fn) {
  clearTimeout(laterT[key]);
  laterT[key] = setTimeout(function () {
    laterT[key] = 0;
    fn();
  }, 950);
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
/* 완료된 프로젝트 = 읽기 전용 (원제님 2026-12-07 · 규칙 chW 와 같이) */
function roProj() {
  var c = S.view && S.view.k === 'c' ? chan(S.view.id) : null;
  return !!(c && c.kind === 'proj' && c.done);
}
function narrow() {
  return window.innerWidth < 900;
}

/* 지금 연 스레드의 원래 글: 화면에 불러온 글에 없으면(아주 예전 글) 따로 읽어 둔 것 (conv.js openThread) */
function rootMsg(id) {
  return (
    S.msgs.filter((x) => x.id === id)[0] || (S.troot && S.troot.id === id && S.thread === id ? S.troot : undefined)
  );
}
export {
  rootMsg,
  gone,
  goneUid,
  roProj,
  roleOf,
  roleOfEmail,
  isComposing,
  typingIn,
  redoLater,
  acting,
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
};
