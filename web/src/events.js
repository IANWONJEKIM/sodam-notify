/* 입력 · 클릭 */
import { actBlocked } from './featgate.js';
import { syncEdit } from './formkeep.js';
import { runActs } from './acts.js';
import { phoneUI } from './pop.js';
import { go, addAccount, afterLogout } from './accounts.js';
import { disablePush } from './push.js';
import { pinEnsure } from './pin.js';
import { lpSendFired } from './sched.js';
import { auth, FV } from './firebase.js';
import { toast, errMsg, today } from './util.js';
import { off, isAdmin, chan, narrow, roProj, S } from './state.js';
import { mark } from './motion.js';
import { cjoin, cleave } from './chmem.js';
import { browseList } from './ui/layout.js';
import { login, pinRelogin } from './auth.js';
import { stopConv, openConv, listenMsgs, markRead, openThread, openDM, openGroup } from './conv.js';
import { tkRef, openTask, tkUp, tkAdd, tkSt, keepSubs, subAdd, subToggle, subUp, subDel } from './tasks.js';
import { send, react, delMsg, saveEdit } from './messages.js';
import { jumpBtn } from './ui/messages.js';
import { render, renderOverlay, renderMsgs, renderThread, renderCmts } from './redraw.js';
import { pjSplit } from './resize.js';
import { adminAct, openCset, csBack, csetSave } from './admin.js';
import { ADMIN_KEYS } from './admintab.js';
import { mpUpdate, mpPick, MP, selShow } from './mention.js';
import { setPref, prefs } from './people.js';
import { refreshResults, qsList } from './search.js';
import { busy, queueSend, hasPend, removePend, openPicker } from './files.js';
import { tk } from './taskcore.js';
import { grow } from './ui/grow.js';
import { closeThread } from './convcore.js';
import { sidePanelOk, sidePanel, qsGo, isComp } from './evcore.js';
import { msgActs } from './evmsg.js';
import { LP } from './evdrag.js';

/* 서식 막대·이모지·보내기 버튼을 눌러도 입력창 커서(고른 글)가 그대로 있게
   (휴대폰: 보내기를 눌러도 키보드가 내려가지 않아 바로 이어서 보낼 수 있어요) */
var KEEPF = '.fbar button, [data-act="emopick"], .send';
function keepFocus(ev) {
  if (ev.target.closest && ev.target.closest(KEEPF)) ev.preventDefault();
}
document.addEventListener('mousedown', keepFocus);
document.addEventListener('pointerdown', keepFocus);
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
    openPicker(v, b.getAttribute('data-k'));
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
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (t.getAttribute && t.getAttribute('data-act') === 'prefck') setPref(t.getAttribute('data-k'), t.checked);
});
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
/* 키보드: 목록 항목(div)도 Enter·Space로 열려요 */
document.addEventListener('keydown', function (ev) {
  var t = ev.target;
  if ((ev.key === 'Enter' || ev.key === ' ') && t.classList && t.classList.contains('si') && t.tagName === 'DIV') {
    ev.preventDefault();
    t.click();
  }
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
