/* 입력 · 클릭 */
import { actBlocked } from './featgate.js';
import { syncEdit } from './formkeep.js';
import { runActs } from './acts.js';
import { pickPic, removePic } from './pic.js';
import { popOut, phoneUI, POP } from './pop.js';
import { go, addAccount, afterLogout } from './accounts.js';
import { disablePush } from './push.js';
import { pinEnsure } from './pin.js';
import { stockOpened } from './stock.js';
import { lpSendFired } from './sched.js';
import { auth, db, FV } from './firebase.js';
import { toast, errMsg, today } from './util.js';
import { off, isAdmin, chan, narrow, roProj, S } from './state.js';
import { mark } from './motion.js';
import { cjoin, cleave } from './chmem.js';
import { browseList } from './ui/layout.js';
import { login, pinRelogin } from './auth.js';
import { stopConv, openConv, listenMsgs, markRead, openThread, openDM, openGroup, leaveGroup } from './conv.js';
import { tkRef, openTask, tkUp, tkAdd, tkSt, keepSubs, subAdd, subToggle, subUp, subDel } from './tasks.js';
import { send, react, delMsg, saveEdit } from './messages.js';
import { applyFmt, insertAt } from './ui/compose.js';
import { jumpBtn } from './ui/messages.js';
import { render, renderOverlay, renderMsgs, renderThread, renderCmts } from './redraw.js';
import { pjSplit } from './resize.js';
import { adminAct, openCset, csBack, csetSave } from './admin.js';
import { ADMIN_KEYS } from './admintab.js';
import { mpUpdate, mpPick, MP, selShow } from './mention.js';
import { togglePin, copyLink, copyText, jump, forward } from './msgact.js';
import { actSeenAt } from './ui/tabs.js';
import { loadEmoji, reKey, hexToEmo, remember } from './ui/emoji.js';
import { ST_PRESET, stOf, saveStatus, saveProfile, setPref, prefs } from './people.js';
import {
  closeDm,
  toggleFav,
  toggleMute,
  moveTo,
  newSec,
  renameSec,
  delSec,
  moveSec,
  toggleShut,
  setOrder,
  nudge,
} from './side.js';
import { GK } from './ui/layout.js';
import { load as loadSearch, refreshResults, qsList } from './search.js';
import { busy, queueSend, hasPend, addFiles, removePend, openPicker } from './files.js';
import { tk } from './taskcore.js';
import { grow } from './ui/grow.js';
import { closeThread, findMsg } from './convcore.js';
import { toggleSave, savedDone, savedDel } from './saved.js';
import { actSeen } from './actlog.js';

/* 서식 막대·이모지·보내기 버튼을 눌러도 입력창 커서(고른 글)가 그대로 있게
   (휴대폰: 보내기를 눌러도 키보드가 내려가지 않아 바로 이어서 보낼 수 있어요) */
var KEEPF = '.fbar button, [data-act="emopick"], [data-act="fbar"], .send';
function keepFocus(ev) {
  if (ev.target.closest && ev.target.closest(KEEPF)) ev.preventDefault();
}
document.addEventListener('mousedown', keepFocus);
document.addEventListener('pointerdown', keepFocus);

function isComp(id) {
  return id === 'ta' || id === 'tta' || id === 'tkc';
}
document.addEventListener('input', function (ev) {
  var t = ev.target;
  if (isComp(t.id)) {
    grow(t);
    mpUpdate(t);
  }
  if (t.id === 'eta') syncEdit(t);
  if (t.id === 'eta') grow(t); /* 메시지 고치기 칸도 글이 길면 늘어나요 (원제님 2026-12-10) */
  if (t.id === 'sq') {
    (S.srch || (S.srch = {})).q = t.value;
    refreshResults();
  }
  if (t.id === 'qs-q' && S.qs) {
    S.qs.q = t.value;
    S.qs.sel = 0;
    renderOverlay();
  }
  if (t.id === 'ep-q' && S.ep) {
    S.ep.q = t.value;
    renderOverlay();
  }
  if (t.id === 'fw-q' && S.fwd) {
    S.fwd.q = t.value;
    renderOverlay();
  }
  /* 채널 찾아보기 검색: 목록만 다시 그려요 (입력칸은 그대로) */
  if (t.id === 'br-q') {
    S.bq = t.value;
    var bl = document.getElementById('br-list');
    if (bl) bl.innerHTML = browseList();
  }
});
document.addEventListener('change', function (ev) {
  if (ev.target.id !== 'tks') return;
  S.tks = ev.target.value;
  render();
});
/* 목록 정렬 · 새 업무 쓰기의 기간 */
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (t.id === 'tko') {
    S.tko = t.value;
    try {
      localStorage.setItem('sodam_tko', S.tko);
    } catch {}
    render();
  }
  if ((t.id === 'tn-start' || t.id === 'tn-due') && S.tkn) {
    S.tkn[t.id.slice(3)] = t.value;
    t.classList.toggle('nod', !t.value);
  }
});
document.addEventListener('change', function (ev) {
  if (ev.target.id !== 'tkg') return;
  S.tkg = ev.target.value;
  try {
    localStorage.setItem('sodam_tkg', S.tkg);
  } catch {}
  render();
});
document.addEventListener('change', function (ev) {
  var t = ev.target,
    id = S.task;
  if (!id || !tk(id)) return;
  var x = tk(id);
  if (t.id === 'td-due' && t.value !== (x.due || '')) tkUp(id, { due: t.value });
  if (t.id === 'td-start' && t.value !== (x.start || '')) tkUp(id, { start: t.value });
});
/* 세부업무 칸: 이름 · 담당 · 마감 (칸에서 나오면 저장) */
document.addEventListener('change', function (ev) {
  var t = ev.target,
    cl = t.classList;
  if (!cl || !(cl.contains('sbt') || cl.contains('sbw') || cl.contains('sbd'))) return;
  var tid = t.getAttribute('data-id'),
    sid = t.getAttribute('data-v');
  if (!tid || !sid) return;
  if (cl.contains('sbt')) {
    var v = t.value.trim();
    if (v) subUp(tid, sid, { title: v.slice(0, 200) });
  }
  if (cl.contains('sbw')) subUp(tid, sid, { who: t.value });
  if (cl.contains('sbd')) subUp(tid, sid, { due: t.value });
});
document.addEventListener('keydown', function (ev) {
  var t = ev.target;
  if (isComp(t.id) && MP.id === t.id) {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      MP.sel = (MP.sel + (ev.key === 'ArrowDown' ? 1 : -1) + MP.list.length) % MP.list.length;
      mpUpdate(t);
      return;
    }
    if (ev.key === 'Enter' || ev.key === 'Tab') {
      ev.preventDefault();
      mpPick(MP.list[MP.sel]);
      return;
    }
    if (ev.key === 'Escape') {
      var p = document.getElementById(t.id + '-pop');
      if (p) p.hidden = true;
      MP.id = null;
      /* 목록만 닫아요 (뒤의 'Esc = 읽음으로 표시'가 같이 돌지 않게) */
      ev.preventDefault();
      return;
    }
  }
  /* 보내기 키: 설정이 'Enter로 보내기'면 Enter, '줄 바꿈'이면 Ctrl/⌘+Enter */
  var nl = prefs().enter === 'newline',
    sendKey = nl ? ev.ctrlKey || ev.metaKey : !ev.shiftKey;
  if (isComp(t.id) && ev.key === 'Enter' && sendKey && !ev.isComposing && !phoneUI()) {
    ev.preventDefault();
    var v = t.value;
    if (!v.trim() && !hasPend(t.id)) return;
    if (busy(t.id)) {
      queueSend(t.id, v);
      t.value = '';
      grow(t);
      return;
    }
    t.value = '';
    grow(t);
    S.cmScroll = t.id === 'tkc';
    send(v, t.id);
    return;
  }
  if (t.id === 'sb-new' && ev.key === 'Enter' && !ev.isComposing) {
    ev.preventDefault();
    addSub(t.getAttribute('data-id'));
    return;
  }
  /* 업무 쓰기·고치기: 제목에서 Enter = 내용으로 · Ctrl/⌘+Enter = 등록·저장 · Esc = 닫기 */
  if (
    (t.id === 'tk-title' || t.id === 'td-title') &&
    ev.key === 'Enter' &&
    !ev.isComposing &&
    !(ev.ctrlKey || ev.metaKey)
  ) {
    ev.preventDefault();
    var nx = document.getElementById(t.id === 'tk-title' ? 'tk-memo' : 'td-memo');
    if (nx) nx.focus();
    return;
  }
  if (/^(tk|td)-(title|memo)$/.test(t.id) && ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey) && !ev.isComposing) {
    ev.preventDefault();
    if (t.id[1] === 'k') tkAdd();
    else tkEdSave(S.tked);
    return;
  }
  if (/^(tk|td)-(title|memo)$/.test(t.id) && ev.key === 'Escape') {
    ev.preventDefault();
    if (t.id[1] === 'k') S.tknew = false;
    else S.tked = null;
    render();
    return;
  }
  if (t.classList && t.classList.contains('tk') && (ev.key === 'Enter' || ev.key === ' ') && t === ev.target) {
    ev.preventDefault();
    openTask(t.getAttribute('data-id'));
    return;
  }
  if (t.id === 'eta') {
    if (ev.key === 'Escape') {
      S.edit = null;
      S.thread ? renderThread() : 0;
      renderMsgs();
      return;
    }
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      var m = t.closest('.m');
      saveEdit(m.getAttribute('data-id'), m.getAttribute('data-rid'), t.value);
    }
  }
  if (
    ev.key === 'Escape' &&
    (S.sheet ||
      S.fwd ||
      S.menu ||
      S.ep ||
      S.stp ||
      S.mem ||
      S.sim ||
      S.secm ||
      S.secnew ||
      S.qs ||
      S.delc ||
      S.lvc ||
      S.tp ||
      S.wfp ||
      S.wff ||
      S.rxw)
  ) {
    S.sheet =
      S.fwd =
      S.menu =
      S.ep =
      S.stp =
      S.mem =
      S.sim =
      S.secm =
      S.secnew =
      S.qs =
      S.delc =
      S.lvc =
      S.tp =
      S.wfp =
      S.wff =
      S.rxw =
        null;
    renderOverlay();
    renderMsgs();
    renderThread();
    return;
  }
  if (ev.key === 'Escape' && S.emo) {
    S.emo = null;
    renderMsgs();
    renderThread();
  }
});
var RO = [
  'react',
  'epre',
  'emo',
  'pin',
  'edit',
  'del',
  'edsave',
  'tkadd',
  'tkst',
  'tkpri',
  'tkwho',
  'tkdel',
  'sbck',
  'sbadd',
  'sbdel',
  'cmdel',
  'cvadd',
  'cvedit',
  'cvdone',
  'cvck',
  'cvmenu',
  'cvtype',
  'cvup',
  'cvdown',
  'cvdel',
];
document.addEventListener('click', function (ev) {
  var b = ev.target.closest('[data-act]');
  if (S.emo && (!b || ['react', 'emo'].indexOf(b.getAttribute('data-act')) < 0)) {
    S.emo = null;
    renderMsgs();
    renderThread();
  }
  if (S.menu && (!b || b.getAttribute('data-act') !== 'menu')) {
    S.menu = null;
    S.menuKeep = true;
    renderMsgs();
    renderThread();
    S.menuKeep = false;
  }
  /* 길게 누른 직후 손을 뗄 때 생기는 클릭은 무시해요 */
  if (Date.now() - LP.fired < 600 && !(b && b.closest('#ov'))) return;
  if (!b || b.disabled) return;
  /* 완료된 프로젝트: 쓰는 버튼은 막아요 (규칙 chW 도 막음) */
  if (roProj() && RO.indexOf(b.getAttribute('data-act')) >= 0) {
    ev.preventDefault();
    S.sheet = S.emo = null;
    toast('완료된 프로젝트는 읽기만 할 수 있어요');
    return;
  }
  /* 사이드바 메뉴: 고르면 닫아요 (섹션 고르기·새 섹션은 이어서) */
  if (
    b.closest('#ov') &&
    S.sim &&
    ['simpick', 'simback', 'secnew', 'ovclose', 'simto'].indexOf(b.getAttribute('data-act')) < 0
  ) {
    S.sim = null;
    renderOverlay();
  }
  /* 아래 메뉴·전달 창에서 고르면 닫아요 (지우기는 두 번 눌러야 해서 제외) */
  if (b.closest('#ov') && S.sheet && ['del', 'ovclose', 'fwto', 'fwgo'].indexOf(b.getAttribute('data-act')) < 0) {
    S.sheet = null;
    renderOverlay();
  }
  var a = b.getAttribute('data-act'),
    id = b.getAttribute('data-id'),
    rid = b.getAttribute('data-rid'),
    v = b.getAttribute('data-v');
  /* 꺼 둔 기능의 버튼은 실행하지 않아요 (feat.js) */
  if (actBlocked(a)) return;
  if (a === 'login') return login();
  if (a === 'emuas' && window.__as) return window.__as(v, b.textContent.replace(/ \(.*\)$/, ''));
  if (a === 'logout') {
    S.mem = null;
    renderOverlay();
    return Promise.resolve(S.u ? disablePush() : null)
      .catch(function () {})
      .then(function () {
        off();
        return auth.signOut();
      })
      .then(afterLogout);
  }
  if (a === 'acctgo') return go(v);
  /* 다른 계정 추가: 지금 계정에 PIN 이 없으면 먼저 정해요 (pin.js) */
  if (a === 'acctadd') {
    S.mem = null;
    renderOverlay();
    return pinEnsure(S.u.uid).then(function (ok) {
      if (ok) addAccount();
    });
  }
  if (a === 'pinchange') {
    S.mem = null;
    renderOverlay();
    return pinEnsure(S.u.uid, true).then(function (ok) {
      if (ok) toast('계정 PIN을 변경했어요');
    });
  }
  if (a === 'pinrelogin') return pinRelogin();
  if (a === 'open') return openConv({ k: b.getAttribute('data-k'), id: id });
  if (a === 'back') {
    /* 프로젝트 화면 ‹ = 프로젝트 페이지로 (원제님 2026-12-18 · PC도) */
    if (S.view && S.view.k === 'c' && (chan(S.view.id) || {}).kind === 'proj') {
      stopConv();
      S.view = { k: 'pjs', t: 'list' };
      S.pane = 'conv';
      render();
      return;
    }
    S.pane = 'list';
    if (narrow()) S.view = S.view && S.view.k !== 'c' && S.view.k !== 'd' ? null : S.view;
    render();
    return;
  }
  if (a === 'newdm') {
    stopConv();
    S.view = { k: 'newdm' };
    S.nd = [];
    S.ndq = '';
    S.pane = 'conv';
    render();
    return;
  }
  if (a === 'dmpick') {
    var nd = S.nd || (S.nd = []),
      ni = nd.indexOf(v);
    ni >= 0 ? nd.splice(ni, 1) : nd.push(v);
    render();
    return;
  }
  if (a === 'dmgo') {
    var pick = (S.nd || []).slice();
    if (!pick.length) return;
    S.nd = [];
    S.ndq = '';
    return pick.length === 1 ? openDM(pick[0]) : openGroup(pick);
  }
  /* 관리 화면 = '관리자' 탭 (원제님 2026-12-03) · 채널 설정·워크플로 화면의 뒤로도 여기로 */
  if (a === 'admin') {
    S.tab = 'admin';
    S.tpane = 'conv';
    S.view = null;
    /* 어느 칸으로 열지 (예전 'ch' 이동도 채널 칸으로) */
    if (ADMIN_KEYS.indexOf(v) >= 0) S.admt = v;
    render();
    return;
  }
  if (a === 'send') {
    if (lpSendFired()) return;
    var t = document.getElementById(v);
    if (!t || (!t.value.trim() && !hasPend(v))) return;
    if (busy(v)) {
      queueSend(v, t.value);
      t.value = '';
      grow(t);
      t.focus({ preventScroll: true });
      return;
    }
    var val = t.value;
    t.value = '';
    grow(t);
    S.cmScroll = v === 'tkc';
    send(val, v);
    t.focus({ preventScroll: true });
    return;
  }
  if (a === 'cset') {
    if (id && sidePanelOk('c', id) && S.tab !== 'admin') {
      if (S.sp === 'cset') return sidePanel('cset');
      return openCset(id, '', true);
    }
    if (id) return openCset(id);
    if (isAdmin() || v === 'pub') return openCset('', v);
    return;
  }
  if (a === 'csback') return csBack();
  if (a === 'cfsave') return csetSave();
  if (a === 'browse') {
    stopConv();
    S.view = { k: 'browse' };
    S.bq = '';
    S.pane = 'conv';
    render();
    setTimeout(function () {
      var q = document.getElementById('br-q');
      if (q && !phoneUI()) q.focus();
    }, 30);
    return;
  }
  if (a === 'cinfo') {
    /* PC: 보던 대화 옆 오른쪽 칸 (원제님 2026-12-08) · 다시 누르면 닫기 */
    if (sidePanelOk('c', id)) return sidePanel('cinfo');
    stopConv();
    S.cleave = null;
    S.view = { k: 'cinfo', id: id };
    S.pane = 'conv';
    render();
    return;
  }
  if (a === 'cjoin') return cjoin(id);
  if (a === 'cleave') {
    var lc = chan(id);
    /* 비공개 채널은 다시 못 들어오니 한 번 더 확인 */
    if (lc && lc.priv && S.cleave !== id) {
      S.cleave = id;
      render();
      return;
    }
    return cleave(id);
  }
  if (a === 'showdone') {
    S.showDone = !S.showDone;
    render();
    return;
  }
  if (a === 'tab') {
    if (!S.view || !S.view.tab) return;
    closeThread(true);
    S.view.tab = v;
    S.pane = 'conv';
    S.atBottom = true;
    markRead();
    render();
    return;
  }
  /* 프로젝트 업무 보기 [목록 | 간트차트 | 캘린더] · 캘린더 달 이동·날짜 (원제님 2026-12-17) */
  if (a === 'pjv') {
    S.pjv = v;
    try {
      localStorage.setItem('sodam_pjv', v);
    } catch {}
    render();
    return;
  }
  if (a === 'pjym') {
    var pym = S.pjym || today().slice(0, 7),
      pd = new Date(+pym.slice(0, 4), +pym.slice(5) - 1 + +v, 1);
    S.pjym = v === '0' ? today().slice(0, 7) : pd.getFullYear() + '-' + String(pd.getMonth() + 1).padStart(2, '0');
    if (v === '0') S.pjday = today();
    render();
    return;
  }
  if (a === 'pjday') {
    S.pjday = S.pjday === v ? '' : v;
    render();
    return;
  }
  if (a === 'tkf') {
    S.tkf = v;
    render();
    return;
  }
  if (a === 'tks') {
    S.tks = S.tks === v ? '' : v;
    render();
    return;
  }
  if (a === 'tkadd') return tkAdd();
  if (a === 'tkopen') {
    /* PC: 펼친 업무를 다시 누르면 접어요 (접히는 움직임 뒤에) */
    if (S.task === id && !narrow()) {
      if (S.tked === id && !confirm('수정 중인 내용이 사라져요. 접을까요?')) return;
      var tin = document.querySelector('.tkin');
      if (tin) tin.classList.add('out');
      setTimeout(
        function () {
          if (S.task !== id) return;
          closeThread();
          keepSubs();
        },
        tin ? 170 : 0,
      );
      return;
    }
    return openTask(id, !!(b && b.closest && b.closest('.bdl')));
  }
  if (a === 'tknpri' && S.tkn) {
    S.tkn.pri = v;
    b.parentNode.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', x === b));
    return;
  }
  if (a === 'tknwho' && S.tkn) {
    var wi = S.tkn.who.indexOf(v);
    if (wi >= 0) S.tkn.who.splice(wi, 1);
    else S.tkn.who.push(v);
    b.setAttribute('aria-pressed', wi < 0);
    return;
  }
  if (a === 'tknew') {
    S.tkn = null;
    S.tknew = !S.tknew;
    render();
    if (S.tknew) focusSoon('tk-title');
    return;
  }
  if (a === 'tked') {
    S.tked = id;
    S.tkdel = null;
    render();
    focusSoon('td-memo', true);
    return;
  }
  if (a === 'tkedx') {
    S.tked = null;
    render();
    return;
  }
  if (a === 'tkeds') return tkEdSave(id);
  if (a === 'tkx') {
    S.tkx = S.tkx === id ? null : id;
    keepSubs();
    render();
    return;
  }
  if (a === 'tkst') return tkSt(id, v);
  if (a === 'tkpri') return tkUp(id, { pri: v });
  if (a === 'sbck') {
    var sx = ((S.subs && S.subs[id]) || []).filter((q) => q.id === v)[0];
    if (sx && !sx.done) mark('sb' + v); /* 끝냄 체크 '톡' (motion.js) */
    return subToggle(id, v);
  }
  if (a === 'sbdel') return subDel(id, v);
  if (a === 'sbadd') return addSub(id);
  if (a === 'tkwho') {
    var tw = tk(id);
    if (!tw) return;
    var has = (tw.who || []).indexOf(v) >= 0,
      up = {};
    up.who = has ? FV.arrayRemove(v) : FV.arrayUnion(v);
    up.ub = S.u.uid; /* 담당을 바꾼 사람 = 나 (서버가 나에게는 담당 알림을 안 보내요) */
    tkUp(id, up);
    return;
  }
  if (a === 'tkdel') {
    if (S.tkdel !== id) {
      S.tkdel = id;
      render();
      setTimeout(function () {
        if (S.tkdel === id) {
          S.tkdel = null;
          render();
        }
      }, 3000);
      return;
    }
    S.tkdel = null;
    closeThread(true);
    tkRef(id)
      .delete()
      .then(
        function () {
          toast('업무를 삭제했어요');
        },
        function (e) {
          toast(errMsg(e));
        },
      );
    render();
    return;
  }
  if (a === 'cmdel') {
    if (S.cmdel !== id) {
      S.cmdel = id;
      renderCmts();
      setTimeout(function () {
        if (S.cmdel === id) {
          S.cmdel = null;
          renderCmts();
        }
      }, 3000);
      return;
    }
    S.cmdel = null;
    var tr = tkRef(S.task);
    tr.collection('cmts')
      .doc(id)
      .delete()
      .then(function () {
        return tr.update({ cc: FV.increment(-1) });
      })
      .catch(function (e) {
        toast(errMsg(e));
      });
    return;
  }
  if (a === 'mpick') return mpPick(v);
  if (a === 'thread') return openThread(id);
  /* 기능 파일이 등록한 버튼 동작 (acts.js · 순서대로) */
  if (runActs(a, b, id, v, ev)) return;
  if (a === 'tback') {
    S.tpane = 'list';
    render();
    return;
  }
  if (a === 'attach') {
    openPicker(v);
    return;
  }
  if (a === 'pfx') return removePend(v, id);
  if (msgActs(a, b, id, rid, v)) return;
  if (a === 'tclose') return closeThread();
  if (a === 'more') {
    S.lim += 60;
    S.keepTop = true;
    listenMsgs();
    return;
  }
  if (a === 'emo') {
    ev.stopPropagation();
    var eRoot = !!(b && b.closest && b.closest('.troot'));
    S.emo = S.emo === (rid || id) && S.emoRoot === eRoot ? null : rid || id;
    S.emoRoot = eRoot;
    renderMsgs();
    renderThread();
    return;
  }
  if (a === 'react') {
    S.emo = null;
    react(id, rid, b.getAttribute('data-k'));
    return;
  }
  if (a === 'edit') {
    S.edit = rid || id;
    rid ? renderThread() : renderMsgs();
    setTimeout(function () {
      var e = document.getElementById('eta');
      if (e) {
        e.focus();
        e.setSelectionRange(e.value.length, e.value.length);
        grow(e);
      }
    }, 20);
    return;
  }
  if (a === 'edcancel') {
    S.edit = null;
    renderMsgs();
    renderThread();
    return;
  }
  if (a === 'edsave') {
    var ec = b.closest('.m'),
      et = (ec && ec.querySelector('#eta')) || document.getElementById('eta');
    if (et) saveEdit(id, rid, et.value);
    return;
  }
  /* 지우기: 메뉴를 닫고 '정말 삭제할까요?' 확인 창을 띄워요 */
  if (a === 'del') {
    S.sheet = S.menu = null;
    S.delc = { id: id, rid: rid || '' };
    renderMsgs();
    renderThread();
    renderOverlay();
    return;
  }
  if (a === 'delok') {
    var dc = S.delc;
    S.delc = null;
    renderOverlay();
    if (dc) delMsg(dc.id, dc.rid);
    return;
  }
  adminAct(a, b);
});
document.addEventListener(
  'scroll',
  function (ev) {
    if (ev.target && ev.target.id === 'msgs') jumpBtn();
    if (ev.target && ev.target.id === 'msgs' && ev.target.scrollTop < 40 && S.more && !S.loadingMore) {
      S.loadingMore = true;
      S.lim += 60;
      S.keepTop = true;
      listenMsgs();
      setTimeout(function () {
        S.loadingMore = false;
      }, 800);
    }
  },
  true,
);
var rzT,
  wasN = narrow();
window.addEventListener('resize', function () {
  clearTimeout(rzT);
  rzT = setTimeout(function () {
    /* 프로젝트 반반(업무 | 대화) ↔ 탭이 바뀌어도 다시 그려요 (resize.js) */
    var pj = S.view && S.view.tab && !narrow() && pjSplit() !== !!document.querySelector('.pjsplit');
    if (narrow() !== wasN || pj) {
      wasN = narrow();
      render();
    }
  }, 150);
});

/* PC 오른쪽 칸 (원제님 2026-12-08): 고정·멤버·설정·⋯ 메뉴를 페이지 이동 대신 대화 옆에 · 휴대폰·새 창은 예전 그대로 */
function sidePanelOk(k, id) {
  var v = S.view;
  if (narrow() || POP || !v || (v.k !== 'c' && v.k !== 'd')) return false;
  return !k || (v.k === k && v.id === id);
}
function sidePanel(x) {
  if (S.sp === x) return closeThread();
  closeThread(true);
  S.sp = x;
  render();
  return true;
}
/* 메시지 메뉴 · 탭 · 고정 · 저장 · 전달 */
function msgActs(a, b, id, rid, v) {
  if (a === 'tabgo') {
    if (S.tab === 'act' && v !== 'act') S.actPrev = null;
    S.tab = v;
    /* 휴대폰도 매장 도구는 메뉴 목록 대신 바로 내용 (위쪽 칩으로 칸 이동) */
    S.tpane = narrow() && ['stock', 'vmd', 'board', 'people', 'admin'].indexOf(v) >= 0 ? 'conv' : 'list';
    if (v === 'stock') stockOpened();
    if (v === 'act') {
      S.actPrev = actSeenAt(); /* 이번에 본 것 전까지만 '새 활동'으로 보여요 */
      actSeen();
    }
    if (narrow()) S.pane = 'list';
    render();
    /* PC: 매장 도구 탭에서 돌아오면 보던 대화가 다시 보여요 → 그동안 온 글을 읽음으로 */
    markRead();
    return true;
  }
  if (a === 'actf' || a === 'svf') {
    S[a] = v;
    render();
    return true;
  }
  if (peopleActs(a, b, id, v)) return true;
  if (sideActs(a, b, v)) return true;
  if (searchActs(a, b, v)) return true;
  if (a === 'cal') {
    stopConv();
    S.calDay = false;
    S.view = { k: 'cal' };
    S.pane = 'conv';
    render();
    return true;
  }
  if (a === 'gothread') {
    var tp = String(v || '').split('/');
    S.sheet = S.fwd = null;
    jump({ k: tp[0], id: tp[1], mid: tp[2], rid: '' });
    if (S.view && S.view.id === tp[1]) openThread(tp[2]);
    return true;
  }
  if (a === 'gomsg') {
    var p = String(v || '').split('/');
    S.sheet = S.fwd = null;
    jump({ k: p[0], id: p[1], mid: p[2], rid: p[3] || '' });
    return true;
  }
  if (a === 'goproj') {
    /* 활동: 프로젝트 초대(c/프로젝트) · 업무 담당(c/프로젝트/업무) */
    var q = String(v || '').split('/');
    S.sheet = S.fwd = null;
    jump(q[2] ? { k: 'c', id: q[1], task: q[2] } : { k: 'c', id: q[1], proj: true });
    return true;
  }
  if (a === 'menu') {
    var mk = rid || id;
    /* 스레드를 연 채 같은 글의 ⋯ 를 누르면 목록·스레드 위 두 곳에 메뉴가 같이 열렸어요 → 누른 자리만 */
    var inRoot = !!(b && b.closest && b.closest('.troot'));
    S.menu = S.menu === mk && S.menuRoot === inRoot ? null : mk;
    S.menuRoot = inRoot;
    S.menuKeep = true;
    renderMsgs();
    renderThread();
    S.menuKeep = false;
    return true;
  }
  if (a === 'save') {
    toggleSave(id, rid);
    return true;
  }
  if (a === 'pin') {
    togglePin(id);
    return true;
  }
  if (a === 'link') {
    copyLink(id, rid);
    return true;
  }
  if (a === 'rxwho') {
    S.menu = null;
    S.rxw = { id: id, rid: rid || '' };
    renderMsgs();
    renderThread();
    renderOverlay();
    return true;
  }
  if (a === 'copy') {
    copyText(id, rid);
    return true;
  }
  if (a === 'fwd') {
    var x = findMsg(id, rid);
    if (!x) return true;
    S.menu = null;
    S.sheet = null;
    S.fwd = { x: x, k: S.view.k, cid: S.view.id, mid: id, rid: rid || '', q: '', to: null };
    renderMsgs();
    renderOverlay();
    setTimeout(function () {
      var q = document.getElementById('fw-q');
      if (q && !phoneUI()) q.focus();
    }, 30);
    return true;
  }
  if (a === 'fwto') {
    var tb = b.querySelector('.nm');
    S.fwd.to = { k: b.getAttribute('data-k'), id: id, name: tb ? tb.textContent : '' };
    renderOverlay();
    return true;
  }
  if (a === 'fwgo') {
    var n = document.getElementById('fw-note');
    forward(S.fwd && S.fwd.to, n ? n.value : '');
    renderOverlay();
    return true;
  }
  if (a === 'fbar') {
    /* 다시 그리지 않고 막대만 열고 닫아요 (키보드가 내려가지 않게) */
    S.fbar = !S.fbar;
    var cp = b.closest('.comp'),
      fb = cp && cp.querySelector('.fbar');
    if (fb) fb.hidden = !S.fbar;
    b.classList.toggle('on', !!S.fbar);
    b.setAttribute('aria-pressed', !!S.fbar);
    return true;
  }
  if (a === 'fmt') {
    var fta = document.getElementById(b.getAttribute('data-t'));
    if (fta) applyFmt(fta, v);
    return true;
  }
  if (a === 'emopick' || a === 'epre') {
    var eta = a === 'emopick' && document.getElementById(v);
    S.emo = S.menu = S.sheet = null;
    S.ep =
      a === 'emopick'
        ? { mode: 'ins', ta: v, pos: eta ? eta.selectionStart : null, q: '' }
        : { mode: 're', id: id, rid: rid || '', q: '' };
    renderMsgs();
    renderThread();
    renderOverlay();
    loadEmoji().then(function () {
      if (S.ep) renderOverlay();
    });
    setTimeout(function () {
      var q = document.getElementById('ep-q');
      if (q && !phoneUI()) q.focus();
    }, 30);
    return true;
  }
  if (a === 'epick') {
    var ep = S.ep;
    if (!ep) return true;
    S.ep = null;
    renderOverlay();
    remember(v);
    if (ep.mode === 'st' && S.stp) {
      S.stp.e = hexToEmo(v);
      S.stp.redraw = true;
      renderOverlay();
    } else if (ep.mode === 're') react(ep.id, ep.rid, reKey(v));
    else {
      var ita = document.getElementById(ep.ta);
      if (ita) insertAt(ita, hexToEmo(v), ep.pos);
    }
    return true;
  }
  if (a === 'epgo') {
    if (S.ep && S.ep.q) {
      S.ep.q = '';
      var eq = document.getElementById('ep-q');
      if (eq) eq.value = '';
      renderOverlay();
    }
    var sec = document.getElementById('epg-' + v);
    if (sec) sec.scrollIntoView({ block: 'start' });
    return true;
  }
  if (a === 'ovclose') {
    S.sheet =
      S.fwd =
      S.ep =
      S.stp =
      S.mem =
      S.sim =
      S.secm =
      S.secnew =
      S.qs =
      S.delc =
      S.lvc =
      S.tp =
      S.calVis =
      S.wfp =
      S.wff =
      S.gcal =
      S.rxw =
        null;
    renderOverlay();
    return true;
  }
  if (a === 'pins') {
    if (!S.view || (S.view.k !== 'c' && S.view.k !== 'd')) return true;
    if (sidePanelOk()) return (sidePanel('pins'), true);
    closeThread(true);
    S.view = { k: 'pins', ck: S.view.k, id: S.view.id };
    render();
    return true;
  }
  if (a === 'svdone' || a === 'svundo') {
    savedDone(id, a === 'svdone');
    return true;
  }
  if (a === 'svdel') {
    savedDel(id);
    return true;
  }
  return false;
}

/* 사람: 프로필 · 상태 · 설정 · '나' 메뉴 */
function peopleActs(a, b, id, v) {
  if (a === 'prof') {
    closeThread(true);
    S.mem = null;
    S.prof = v;
    S.pane = narrow() ? 'thread' : S.pane;
    renderOverlay();
    render();
    return true;
  }
  if (a === 'profdm') {
    S.prof = null;
    openDM(v);
    return true;
  }
  if (a === 'memenu') {
    S.mem = !S.mem;
    renderOverlay();
    return true;
  }
  if (a === 'stopen') {
    var st = stOf(S.u.uid) || {};
    S.mem = null;
    S.stp = { e: st.e || '', t: st.t || '', u: st.until ? '' : '', redraw: true };
    if (st.until) S.stp.u = 'keep';
    renderOverlay();
    setTimeout(function () {
      var x = document.getElementById('st-t');
      if (x && !phoneUI()) x.focus();
    }, 30);
    return true;
  }
  if (a === 'stpre' || a === 'stuntil' || a === 'stemo') {
    var d = S.stp,
      ti = document.getElementById('st-t');
    if (!d) return true;
    if (ti) d.t = ti.value;
    if (a === 'stpre') {
      var p = ST_PRESET[+v];
      d.e = p[0];
      d.t = p[1];
      d.u = p[2];
    } else if (a === 'stuntil') d.u = v;
    else {
      /* 이모지 창으로 고르고 돌아와요 */
      S.ep = { mode: 'st', q: '' };
      renderOverlay();
      loadEmoji().then(function () {
        if (S.ep) renderOverlay();
      });
      return true;
    }
    d.redraw = true;
    renderOverlay();
    return true;
  }
  if (a === 'stsave' || a === 'stclear') {
    var s2 = S.stp,
      t2 = document.getElementById('st-t');
    if (!s2) return true;
    if (t2) s2.t = t2.value;
    S.stp = null;
    renderOverlay();
    var cur = stOf(S.u.uid);
    /* '그대로'(keep)면 원래 끝나는 시각을 그대로 둬요 */
    if (a === 'stclear') saveStatus('', '', '');
    else if (s2.u === 'keep' && cur && cur.until)
      saveStatus(s2.e, s2.t, '').then(function () {
        return db.collection('users').doc(S.u.uid).update({ 'st.until': cur.until });
      });
    else saveStatus(s2.e, s2.t, s2.u);
    return true;
  }
  if (a === 'meedit' || a === 'setopen') {
    S.mem = null;
    renderOverlay();
    stopConv();
    S.view = { k: a === 'meedit' ? 'me' : 'set' };
    S.tab = 'home';
    S.pane = 'conv';
    render();
    return true;
  }
  if (a === 'picup') return (pickPic(), true);
  if (a === 'picdel') return (removePic(), true);
  if (a === 'mesave') {
    var f = {};
    ['dname', 'phone'].forEach(function (k) {
      var x = document.getElementById('pf-' + k);
      f[k] = x ? x.value : '';
    });
    saveProfile(f).then(function (ok) {
      if (ok) {
        S.view = null;
        S.pane = 'list';
        render();
      }
    });
    return true;
  }
  if (a === 'pref') {
    setPref(b.getAttribute('data-k'), v);
    return true;
  }
  return false;
}
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (t.getAttribute && t.getAttribute('data-act') === 'prefck') setPref(t.getAttribute('data-k'), t.checked);
});

/* 검색 · 빠른 이동 */
function openSearch() {
  S.qs = null;
  renderOverlay();
  stopConv();
  S.view = { k: 'search' };
  S.tab = 'home';
  S.pane = 'conv';
  render();
  setTimeout(function () {
    var q = document.getElementById('sq');
    if (q) q.focus();
  }, 30);
  loadSearch(refreshResults);
}
function qsGo(i) {
  var x = qsList()[i];
  S.qs = null;
  renderOverlay();
  if (!x) return;
  S.tab = 'home';
  if (x.t === 'p') return openDM(x.id);
  openConv({ k: x.k, id: x.id });
}
function searchActs(a, b, v) {
  if (a === 'search') return (openSearch(), true);
  if (a === 'jumpnew') {
    var nlx = document.getElementById('newline');
    if (nlx) nlx.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return true;
  }
  if (a === 'sqper') {
    S.srch.per = v;
    document.querySelectorAll('[data-act="sqper"]').forEach(function (c) {
      c.setAttribute('aria-pressed', c.getAttribute('data-v') === v);
    });
    refreshResults();
    return true;
  }
  if (a === 'qsgo') return (qsGo(+v), true);
  return false;
}
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (t.id === 'sq-from' || t.id === 'sq-cv') {
    S.srch[t.id === 'sq-from' ? 'from' : 'cv'] = t.value;
    refreshResults();
  }
});
document.addEventListener('keydown', function (ev) {
  /* Ctrl/⌘+K: 빠른 이동 */
  if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'k' || ev.key === 'K') && S.u) {
    ev.preventDefault();
    S.qs = { q: '', sel: 0 };
    renderOverlay();
    /* 바로 옮겨야 곧장 친 글자가 이 칸에 들어가요 */
    var qq = document.getElementById('qs-q');
    if (qq) qq.focus();
    return;
  }
  /* ↑: 입력창이 비어 있으면 내가 마지막에 쓴 글 고치기 */
  var tg = ev.target;
  if (tg.id === 'ta' && ev.key === 'ArrowUp' && !tg.value && !MP.id && !ev.isComposing) {
    for (var i = S.msgs.length - 1; i >= 0; i--) {
      var mm = S.msgs[i];
      if (mm.uid === S.u.uid && !mm.del && !mm.fwd && !mm.poll) {
        ev.preventDefault();
        S.edit = mm.id;
        renderMsgs();
        var me = document.querySelector('.m[data-id="' + mm.id + '"]');
        if (me) me.scrollIntoView({ block: 'nearest' });
        setTimeout(function () {
          var e = document.getElementById('eta');
          if (e) {
            e.focus();
            e.setSelectionRange(e.value.length, e.value.length);
            grow(e);
          }
        }, 20);
        return;
      }
    }
  }
  /* Esc: (열린 창이 없을 때) 지금 대화를 읽음으로 · 새 메시지 줄도 지워요 */
  if (
    ev.key === 'Escape' &&
    !ev.defaultPrevented &&
    tg.id === 'ta' &&
    !S.emo &&
    !S.menu &&
    !S.ep &&
    !MP.id &&
    S.view &&
    (S.view.k === 'c' || S.view.k === 'd')
  ) {
    markRead();
    if (S.divAt) {
      S.divAt = null;
      renderMsgs();
    }
    toast('읽음으로 표시했어요');
    return;
  }
  if (ev.target.id === 'qs-q' && S.qs) {
    var n = qsList().length;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      S.qs.sel = (S.qs.sel + (ev.key === 'ArrowDown' ? 1 : -1) + n) % Math.max(n, 1);
      renderOverlay();
      selShow(document.getElementById('qs-l'), '.on');
    } else if (ev.key === 'Enter' && !ev.isComposing) {
      ev.preventDefault();
      qsGo(S.qs.sel);
    }
  }
});

/* 내 사이드바: 즐겨찾기 · 섹션 · 음소거 · 순서 */
function openSim(el) {
  S.sim = { k: el.getAttribute('data-sk'), g: el.getAttribute('data-g') };
  renderOverlay();
}
function sideActs(a, b, v) {
  var done = function () {
    render();
    renderOverlay();
    return true;
  };
  if (a === 'simenu') {
    openSim(b.closest('.si'));
    return true;
  }
  if (a === 'convmenu') {
    if (sidePanelOk() && S.view && v === S.view.k + '_' + S.view.id) {
      S.spk = v;
      S.spPick = false;
      sidePanel('menu');
      return true;
    }
    S.sim = { k: v, g: v.indexOf('d_') === 0 ? 'dm' : 'ch' };
    renderOverlay();
    return true;
  }
  if (a === 'dmclose') {
    S.sim = null;
    closeDm(v);
    if (S.view && S.view.k === 'd' && 'd_' + S.view.id === v) {
      stopConv();
      S.view = null;
      S.pane = 'list';
    }
    return done();
  }
  if (a === 'dmleave') {
    S.sim = null;
    S.lvc = b.getAttribute('data-id');
    renderOverlay();
    return true;
  }
  if (a === 'dmleaveok') {
    var lid = S.lvc;
    S.lvc = null;
    renderOverlay();
    if (lid) leaveGroup(lid);
    return true;
  }
  if (a === 'popout') return (popOut(v), done());
  if (a === 'simfav') return (toggleFav(v), done());
  if (a === 'simmute') return (toggleMute(v), done());
  if (a === 'simpick' || a === 'simback') {
    if (!S.sim) {
      S.spPick = a === 'simpick';
      return done();
    }
    S.sim.pick = a === 'simpick';
    return done();
  }
  if (a === 'simto') {
    moveTo(v, b.getAttribute('data-s') || null);
    S.sim = null;
    S.spPick = false;
    return done();
  }
  if (a === 'secnew') {
    S.sim = null;
    S.secnew = { k: v || null };
    renderOverlay();
    setTimeout(function () {
      var x = document.getElementById('sec-new');
      if (x) x.focus();
    }, 30);
    return true;
  }
  if (a === 'secmake') {
    var x = document.getElementById('sec-new'),
      k = S.secnew && S.secnew.k;
    if (!x || !x.value.trim()) return true;
    S.secnew = null;
    newSec(x.value, k);
    return done();
  }
  if (a === 'secmenu') {
    S.secm = v;
    S.secm_redraw = true;
    return done();
  }
  if (a === 'secren') {
    var n = document.getElementById('sec-name');
    if (n) renameSec(v, n.value);
    S.secm = null;
    return done();
  }
  if (a === 'secup' || a === 'secdn') {
    moveSec(v, a === 'secup' ? -1 : 1);
    S.secm_redraw = true;
    return done();
  }
  if (a === 'secdel') {
    S.secm = null;
    delSec(v);
    return done();
  }
  if (a === 'reord') {
    S.sim = S.secm = null;
    S.reord = v || null;
    if (narrow() && v) S.pane = 'list';
    return done();
  }
  if (a === 'mvup' || a === 'mvdn') {
    var g = b.getAttribute('data-g');
    nudge(g, GK[g] || [], v, a === 'mvup' ? -1 : 1);
    return done();
  }
  if (a === 'shut') return (toggleShut(v), done());
  return false;
}
/* PC: 목록 항목 오른쪽 클릭 → 메뉴 */
document.addEventListener('contextmenu', function (ev) {
  var si = ev.target.closest && ev.target.closest('.si[data-sk]');
  if (!si) return;
  ev.preventDefault();
  openSim(si);
});
/* 키보드: 목록 항목(div)도 Enter·Space로 열려요 */
document.addEventListener('keydown', function (ev) {
  var t = ev.target;
  if ((ev.key === 'Enter' || ev.key === ' ') && t.classList && t.classList.contains('si') && t.tagName === 'DIV') {
    ev.preventDefault();
    t.click();
  }
});
/* PC: 끌어서 순서 바꾸기 · 다른 묶음(즐겨찾기·섹션)으로 옮기기 */
var DRAG = null;
document.addEventListener('dragstart', function (ev) {
  var si = ev.target.closest && ev.target.closest('.si[data-sk]');
  if (!si) return;
  DRAG = {
    k: si.getAttribute('data-sk'),
    g: si.getAttribute('data-g'),
    t: si.querySelector('.hash') && si.querySelector('.hash').textContent === '▦' ? 'pj' : '',
  };
  ev.dataTransfer.effectAllowed = 'move';
  try {
    ev.dataTransfer.setData('text/plain', DRAG.k);
  } catch {}
  si.classList.add('drag');
});
document.addEventListener('dragend', function () {
  DRAG = null;
  document.querySelectorAll('.si.drag, .si.dover').forEach(function (e) {
    e.classList.remove('drag', 'dover');
  });
});
function dropOk(tg) {
  if (!DRAG || !tg) return false;
  /* 즐겨찾기·내 섹션에는 무엇이든, 원래 묶음(채널·프로젝트·DM)에는 그 종류만 */
  if (tg === 'fav' || tg[0] === 's') return true;
  var t = DRAG.k.indexOf('d_') === 0 ? 'dm' : DRAG.g === 'pj' || DRAG.t === 'pj' ? 'pj' : 'ch';
  return tg === t;
}
document.addEventListener('dragover', function (ev) {
  var si = ev.target.closest && ev.target.closest('.si[data-sk], .sh[data-g]');
  if (!si || !DRAG) return;
  if (!dropOk(si.getAttribute('data-g'))) return;
  ev.preventDefault();
  document.querySelectorAll('.si.dover').forEach(function (e) {
    e.classList.remove('dover');
  });
  if (si.classList.contains('si')) si.classList.add('dover');
});
document.addEventListener('drop', function (ev) {
  var si = ev.target.closest && ev.target.closest('.si[data-sk], .sh[data-g]');
  if (!si || !DRAG) return;
  var tg = si.getAttribute('data-g');
  if (!dropOk(tg)) return;
  ev.preventDefault();
  var k = DRAG.k,
    from = DRAG.g,
    before = si.getAttribute('data-sk');
  DRAG = null;
  /* 다른 묶음이면 먼저 그리로 옮기고 */
  if (from !== tg) {
    if (tg === 'fav') toggleFav(k);
    else if (tg[0] === 's') moveTo(k, tg);
    else moveTo(k, null);
  }
  /* 그 묶음 안에서 놓은 자리로 (놓은 항목 앞) */
  var L = (GK[tg] || []).filter(function (x) {
    return x !== k;
  });
  var at = before && before !== k ? L.indexOf(before) : -1;
  L.splice(at < 0 ? L.length : at, 0, k);
  setOrder(tg, L);
  render();
});

/* 휴대폰: 메시지를 길게 누르면 아래 메뉴 */
var LP = { t: null, x: 0, y: 0, fired: 0 };
document.addEventListener(
  'touchstart',
  function (ev) {
    /* 왼쪽 목록 항목을 길게 누르면 그 채널·DM 메뉴 */
    var si = ev.target.closest && ev.target.closest('.si[data-sk]');
    if (si && ev.touches.length === 1 && !ev.target.closest('.mv, .sim')) {
      LP.x = ev.touches[0].clientX;
      LP.y = ev.touches[0].clientY;
      clearTimeout(LP.t);
      LP.t = setTimeout(function () {
        LP.fired = Date.now();
        if (navigator.vibrate) navigator.vibrate(10);
        openSim(si);
      }, 450);
      return;
    }
    /* 반응 칸을 길게 누르면 반응한 사람 (원제님 2026-12-14) */
    var rx = ev.target.closest && ev.target.closest('.rx button[data-act="react"]');
    if (rx && ev.touches.length === 1) {
      LP.x = ev.touches[0].clientX;
      LP.y = ev.touches[0].clientY;
      clearTimeout(LP.t);
      LP.t = setTimeout(function () {
        LP.fired = Date.now();
        if (navigator.vibrate) navigator.vibrate(10);
        S.emo = S.sheet = null;
        S.rxw = {
          id: rx.getAttribute('data-id'),
          rid: rx.getAttribute('data-rid') || '',
          k: rx.getAttribute('data-k'),
        };
        renderOverlay();
      }, 450);
      return;
    }
    var m = ev.target.closest && ev.target.closest('.m[data-id]');
    if (!m || ev.touches.length > 1 || ev.target.closest('button, a, textarea, input') || m.querySelector('#eta'))
      return;
    LP.x = ev.touches[0].clientX;
    LP.y = ev.touches[0].clientY;
    clearTimeout(LP.t);
    m.classList.add('press');
    LP.t = setTimeout(function () {
      m.classList.remove('press');
      var x = findMsg(m.getAttribute('data-id'), m.getAttribute('data-rid'));
      if (!x || x.del) return;
      LP.fired = Date.now();
      if (navigator.vibrate) navigator.vibrate(10);
      S.emo = null;
      S.sheet = { id: m.getAttribute('data-id'), rid: m.getAttribute('data-rid') || '' };
      renderOverlay();
    }, 450);
  },
  { passive: true },
);
function lpCancel() {
  clearTimeout(LP.t);
  var p = document.querySelector('.m.press');
  if (p) p.classList.remove('press');
}
document.addEventListener(
  'touchmove',
  function (ev) {
    if (Math.abs(ev.touches[0].clientX - LP.x) > 10 || Math.abs(ev.touches[0].clientY - LP.y) > 10) lpCancel();
  },
  { passive: true },
);
document.addEventListener('touchend', lpCancel, { passive: true });
document.addEventListener('touchcancel', lpCancel, { passive: true });
/* 길게 누를 때 뜨는 브라우저 메뉴(복사·공유) 대신 우리 메뉴 */
document.addEventListener('contextmenu', function (ev) {
  if (phoneUI() && ev.target.closest && ev.target.closest('.m[data-id]') && !ev.target.closest('a'))
    ev.preventDefault();
});

/* 세부업무 추가: 이름·담당·마감 칸을 읽어서 */
function addSub(tid) {
  var n = document.getElementById('sb-new'),
    w = document.getElementById('sb-new-who'),
    d = document.getElementById('sb-new-due');
  if (!n || !n.value.trim()) return;
  subAdd(tid, n.value, w ? w.value : '', d ? d.value : '');
  n.value = '';
  if (d) d.value = '';
  n.focus();
}

/* 사진·파일 고르기 · 붙여 넣기 · 끌어 놓기 */
document.addEventListener('paste', function (ev) {
  var t = ev.target;
  if (!t || !isComp(t.id) || !ev.clipboardData) return;
  var fs = ev.clipboardData.files;
  if (fs && fs.length) {
    ev.preventDefault();
    addFiles(t.id, fs);
  }
});
function dropTarget(ev) {
  var sec = ev.target.closest && ev.target.closest('.main, .thread');
  if (!sec) return null;
  var ta = sec.querySelector('#ta, #tta, #tkc');
  return ta ? ta.id : null;
}
document.addEventListener('dragover', function (ev) {
  if (ev.dataTransfer && Array.prototype.indexOf.call(ev.dataTransfer.types || [], 'Files') >= 0 && dropTarget(ev)) {
    ev.preventDefault();
    document.body.classList.add('dropping');
  }
});
document.addEventListener('dragleave', function (ev) {
  if (!ev.relatedTarget) document.body.classList.remove('dropping');
});
document.addEventListener('drop', function (ev) {
  document.body.classList.remove('dropping');
  var w = dropTarget(ev);
  if (!w || !ev.dataTransfer || !ev.dataTransfer.files.length) return;
  ev.preventDefault();
  addFiles(w, ev.dataTransfer.files);
});

/* PC: 메시지를 두 번 누르면 스레드 열기 (원제님 2026-12-10 · 댓글 아이콘·'답글 n개' 를 찾지 않아도)
   휴대폰은 두 번 톡 = 👍 그대로(gesture.js). 링크·사진·파일·버튼·코드·고치는 중인 글은 원래대로(글자 고르기·열기).
   두 번 누르면 브라우저가 낱말을 골라 놓는 것은 지워요 (끌어서 고르기·복사는 그대로) */
document.addEventListener('dblclick', function (ev) {
  if (phoneUI()) return;
  var t = ev.target;
  if (
    !t.closest ||
    t.closest('a, button, input, textarea, select, img, video, pre, code, .att, .lp, .fwdq, [contenteditable]')
  )
    return;
  var m = t.closest('.m[data-id]');
  if (!m || m.hasAttribute('data-rid') || m.querySelector('textarea')) return;
  if (!S.view || (S.view.k !== 'c' && S.view.k !== 'd')) return;
  var sel = window.getSelection && window.getSelection();
  if (sel) sel.removeAllRanges();
  openThread(m.getAttribute('data-id'));
});

/* 업무 글 고치기 저장 (제목·내용) */
function tkEdSave(id) {
  var x = id && tk(id),
    ti = document.getElementById('td-title'),
    me = document.getElementById('td-memo');
  if (!x || !ti) return;
  var title = ti.value.trim(),
    memo = me ? me.value.trim().slice(0, 4000) : x.memo || '';
  if (!title) {
    ti.focus();
    return toast('업무 제목을 입력해 주세요.');
  }
  var up = {};
  if (title !== x.title) up.title = title.slice(0, 200);
  if (memo !== (x.memo || '')) up.memo = memo;
  S.tked = null;
  if (Object.keys(up).length) tkUp(id, up);
  render();
}
/* 그린 뒤 칸에 커서 (휴대폰은 키보드가 갑자기 뜨지 않게 end 만) */
function focusSoon(eid, end) {
  function go() {
    var e = document.getElementById(eid);
    if (!e || phoneUI() || document.activeElement === e) return;
    e.focus();
    if (end && e.setSelectionRange) e.setSelectionRange(e.value.length, e.value.length);
  }
  go(); /* 바로 (그리기는 이미 끝남) · 혹시 다시 그려지면 한 번 더 */
  setTimeout(go, 30);
}
