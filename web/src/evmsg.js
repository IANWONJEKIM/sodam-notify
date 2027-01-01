/* 💬 메시지 버튼 동작 (events.js 에서 나눔) */
import { phoneUI } from './pop.js';
import { stockOpened } from './stock.js';
import { narrow, S } from './state.js';
import { stopConv, markRead, openThread } from './conv.js';
import { react } from './messages.js';
import { applyFmt, insertAt } from './ui/compose.js';
import { render, renderOverlay, renderMsgs, renderThread } from './redraw.js';
import { togglePin, copyLink, copyText, jump, forward } from './msgact.js';
import { actSeenAt } from './ui/tabs.js';
import { loadEmoji, reKey, hexToEmo, remember } from './ui/emoji.js';
import { closeThread, findMsg } from './convcore.js';
import { toggleSave, savedDone, savedDel } from './saved.js';
import { actSeen } from './actlog.js';
import { sidePanelOk, sidePanel } from './evcore.js';
import { peopleActs, searchActs, sideActs } from './evside.js';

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
  if (a === 'cplus') {
    /* 키보드를 내려야 아래 메뉴가 가려지지 않아요 */
    if (document.activeElement) document.activeElement.blur();
    S.sheet = { plus: v };
    renderOverlay();
    return true;
  }
  if (a === 'fbar') {
    /* 다시 그리지 않고 막대만 열고 닫아요 · 바로 이어서 쓰게 입력창으로 */
    S.fbar = !S.fbar;
    var ft = document.getElementById(v);
    if (ft) {
      ft.closest('.comp').querySelector('.fbar').hidden = !S.fbar;
      ft.focus({ preventScroll: true });
    }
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

export { msgActs };
