/* 👥 사람·검색·왼쪽 목록 버튼 동작 (events.js 에서 나눔) */
import { pickPic, removePic } from './pic.js';
import { phoneUI, popOut } from './pop.js';
import { db } from './firebase.js';
import { narrow, S } from './state.js';
import { stopConv, openDM, leaveGroup } from './conv.js';
import { render, renderOverlay } from './redraw.js';
import { loadEmoji } from './ui/emoji.js';
import { ST_PRESET, stOf, saveStatus, saveProfile, setPref } from './people.js';
import { closeThread } from './convcore.js';
import { load as loadSearch, refreshResults } from './search.js';
import { qsGo, sidePanelOk, sidePanel, openSim } from './evcore.js';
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
  nudge,
} from './side.js';
import { GK } from './ui/layout.js';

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

export { peopleActs, searchActs, sideActs };
