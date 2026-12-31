/* 전체 다시 그리기 · 쓰던 글 지키기 */
import { setRenderer, renderOverlay } from '../redraw.js';
import './overlay.js'; // 떠 있는 창 그리기 (renderOverlay 신호를 맡아요)
import { ic } from './icons.js';
import { vis, joined, narrow, typingIn, redoLater, acting, chan, dm, dmName, S } from '../state.js';
import { unread, UC } from '../unread.js';
import { threadHTML, renderMsgs, renderThread, holdScroll } from '../ui/messages.js';
import { sideHTML, mainHTML, spHTML } from '../ui/layout.js';
import { taskHTML, renderCmts, tkAfter } from '../ui/board.js';
import { railHTML, botHTML } from '../ui/tabs.js';
import { profHTML } from './profile.js';
import { applyPrefs } from '../people.js';
import { keepSf, keepCf } from '../admin.js';
import { isMuted } from '../side.js';
import { canvasHTML, renderCanvas } from './canvas.js';
import { renderAllPend } from '../files.js';
import { filesPanelHTML } from './files.js';
import { POP } from '../pop.js';
import { placeSettle } from '../settle.js';
import { addHandles } from '../resize.js';
import { beforeRender, screenMotion, dragging, afterDrag, sliding } from '../motion.js';
import { snapFields, picking, syncEdit } from '../formkeep.js';
import { featGuard } from '../featgate.js';
import { toolSideHTML, toolChipsHTML, isTool, toolHTML } from './tools.js';
import { grow } from './grow.js';
import { calDayHTML } from '../calday.js';
import { iconBadge } from '../appbadge.js';

/* PC 맨 위 가운데 검색창 (휴대폰은 홈 위쪽 🔍) */
function topHTML() {
  return (
    '<header class="gtop"><button class="gsq" data-act="search">' +
    ic('search') +
    '소담 검색<kbd>' +
    (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K') +
    '</kbd></button></header>'
  );
}
/* 글을 치는 중(마지막 입력 0.9초 안·한글 조합 중)에 화면 전체를 다시 그리면 입력칸이 새로 만들어져서
   자음·모음이 갈라져요 → 치기를 멈출 때까지 미뤘다가 그려요 (state.js typingIn · 버튼을 누른 건 바로) */
function render() {
  if (!S.u || !S.me) return;
  /* 손가락으로 화면을 미는 중이면 손을 뗀 뒤에 (motion.js backDrag) */
  if (dragging()) return afterDrag(render);
  /* 화면이 넘어가는 0.3초 사이에 데이터가 오면 다 넘어간 뒤 한 번만 (움직임이 끊기지 않게) */
  if (!acting() && sliding(render)) return;
  if (typingIn(document.getElementById('app')) || picking(document.getElementById('app')))
    return redoLater('render', render);
  featGuard();
  applyPrefs();
  /* 관리 화면: 다시 그리기 전에 적던 값(직원 등록·채널 설정)을 먼저 담아 둬요 */
  if (S.view && S.view.k === 'admin') keepSf();
  if ((S.view && S.view.k === 'cset') || S.sp === 'cset') keepCf();
  beforeRender();
  iconBadge();
  var app = document.getElementById('app'),
    kf = keepFields(),
    keep = snapComposer();
  if (!narrow() && S.pane === 'list' && S.view) S.pane = 'conv';
  /* 🗗 새 창: 대화만 (목록·탭 막대 없음) · 휴대폰처럼 '목록으로' 갈 곳이 없어서 대화에 머물러요 */
  if (POP) {
    S.tab = 'home';
    if (S.pane === 'list') S.pane = 'conv';
  }
  /* 매장 도구 탭(STOCK·VMD·BOARD): 목록 없이 화면 전체 · 휴대폰은 아래 탭을 같이 */
  if (isTool() && !POP) {
    var sct = keepScroll();
    app.innerHTML =
      '<div class="shell tool" data-pane="' +
      (narrow() ? S.tpane || 'list' : 'conv') +
      '">' +
      (narrow() ? '' : topHTML() + railHTML()) +
      '<aside class="side">' +
      toolSideHTML(S.tab) +
      '</aside><main class="main">' +
      (narrow() ? toolChipsHTML(S.tab) : '') +
      toolHTML(S.tab) +
      (narrow() ? botHTML() : '') +
      '</main></div>';
    sct();
    addHandles();
    placeSettle();
    /* 매장 도구의 검색칸도 다시 그린 뒤 적던 글·커서를 되살려요 */
    kf();
    restoreComposer(keep);
    renderOverlay();
    screenMotion(true);
    return;
  }
  var sc = keepScroll(),
    side = sideHTML(),
    side2 = S.thread
      ? threadHTML()
      : S.task && narrow()
        ? taskHTML()
        : S.prof
          ? profHTML(S.prof)
          : S.cv
            ? canvasHTML()
            : S.fv
              ? filesPanelHTML()
              : S.sp && !narrow()
                ? spHTML()
                : S.calDay && S.view && S.view.k === 'cal'
                  ? calDayHTML()
                  : '';
  holdScroll(); /* 채팅·스레드 스크롤 자리 (다시 그려도 그대로) */
  app.innerHTML =
    '<div class="shell' +
    (side2 && !narrow() ? ' thr' : '') +
    (POP ? ' pop' : '') +
    '" data-pane="' +
    (narrow() ? S.pane : 'conv') +
    '">' +
    (narrow() || POP ? '' : topHTML() + railHTML()) +
    (POP ? '' : '<aside class="side">' + side + '</aside>') +
    '<main class="main">' +
    mainHTML() +
    '</main>' +
    (side2 ? '<section class="thread">' + side2 + '</section>' : '') +
    '</div>';
  addHandles();
  placeSettle();
  renderMsgs();
  if (S.thread && !document.getElementById('msgs')) renderThread();
  holdScroll(true);
  renderCmts();
  kf();
  restoreComposer(keep);
  sc();
  tkAfter();
  ganttToday();
  if (S.cv) renderCanvas();
  renderAllPend();
  renderOverlay();
  screenMotion(false);
  var n = 0;
  S.channels.forEach(function (c) {
    if (vis(c) && joined(c) && !isMuted('c_' + c.id))
      n += UC['c_' + c.id] && unread('c_' + c.id, c) ? UC['c_' + c.id].n : 0;
  });
  S.dms.forEach(function (d) {
    if (!isMuted('d_' + d.id)) n += UC['d_' + d.id] && unread('d_' + d.id, d) ? UC['d_' + d.id].n : 0;
  });
  document.title = POP ? popTitle() : (n ? '(' + (n > 99 ? '99+' : n) + ') ' : '') + '소담';
}
/* 새 창 제목: # 채널 · 소담 (안 읽은 수가 있으면 앞에) */
function popTitle() {
  var c = POP.k === 'c' ? chan(POP.id) : null,
    d = POP.k === 'd' ? dm(POP.id) : null,
    nm = c ? '# ' + c.name : d ? dmName(d) : '대화',
    u = UC[POP.k + '_' + POP.id],
    n = u && unread(POP.k + '_' + POP.id, c || d) ? u.n : 0;
  return (n ? '(' + (n > 99 ? '99+' : n) + ') ' : '') + nm + ' · 소담';
}
/* 다시 그려도 같은 화면이면 스크롤 자리를 지켜요 (관리·캘린더 등 .page 칸) */
var SCK = '';
/* 가로로 미는 칩 줄 (휴대폰 매장 도구 메뉴 · 필터 · 기간 등) */
var HX =
  '#app .tchipbar, #app .ppchips, #app .stf, #app .chips, #app .hkpre, #app .cpick, #app .gt, #app .wkmap, #app .womap, #app .wozs, #app .wkpath, #app .bdday';
/* 지금 보고 있는 칸 이름 (도구 탭은 메뉴를 바꿔도 vkey 가 같아서 · 머리 제목 + 고른 메뉴·칩) */
function curLabel() {
  return Array.prototype.map
    .call(
      document.querySelectorAll(
        '#app .main .top h2, #app .side .si.on, #app .tchipbar .on, #app .ppchips [aria-pressed="true"]',
      ),
      (e) => e.textContent,
    )
    .join('|');
}
/* 간트차트: 그 프로젝트에서 처음 열 때만 오늘 근처로 (그 뒤엔 밀어 둔 자리 그대로 = HX) */
var GTK = '';
function ganttToday() {
  var g = document.querySelector('#app .gt[data-x]');
  if (!g) return (GTK = '');
  if (g.dataset.k === GTK) return;
  GTK = g.dataset.k;
  g.scrollLeft = +g.dataset.x;
}
/* 왼쪽 목록이 보던 자리: 채널을 누르거나 새 글이 와도 맨 위로 돌아가지 않게 (탭·활동 칸이 같을 때만) */
var SLK = '',
  SLT = 0;
function keepList() {
  var q = '#app > .shell > .side > .slist',
    l = document.querySelector(q),
    k = S.tab + (S.tab === 'act' ? S.actf || '' : ''),
    same = k === SLK;
  if (l && l.clientHeight) SLT = l.scrollTop;
  SLK = k;
  if (!same) SLT = 0;
  return function () {
    var n = document.querySelector(q);
    if (n && SLT) n.scrollTop = SLT;
  };
}
function keepScroll() {
  var sl = keepList(),
    key = vkey(),
    lbl = curLabel(),
    pos = {},
    own = {},
    hx = {};
  /* 따로 스크롤하는 칸(data-sk = 칸 이름 + 메뉴 · BOARD 비교하기의 A·B): 한쪽 메뉴를 바꿔도 다른 쪽은 그대로 (원제님 2026-12-23)
     불러오는 중이라 내용이 짧아 못 돌아간 자리(_want)는 기억해 뒀다가 다 불러오면 그 자리로 */
  if (key === SCK)
    document.querySelectorAll('#app [data-sk]').forEach(function (p) {
      own[p.getAttribute('data-sk')] = p._want && p.scrollTop === p._got ? p._want : p.scrollTop;
    });
  if (key === SCK)
    document.querySelectorAll('#app .page, #app .side, #app .stmain, #app .stside').forEach(function (p, i) {
      if (p.scrollTop) pos[p.className + '#' + i] = p.scrollTop;
    });
  /* 칩 줄은 화면이 바뀌어도 밀어 둔 자리 그대로 (원제님 2026-12-08: 메뉴를 고르면 칩 줄이 맨 앞으로 돌아가 처음 화면처럼 보이던 것) */
  document.querySelectorAll(HX).forEach(function (p, i) {
    if (p.scrollLeft) hx[p.className + '#' + i] = p.scrollLeft;
  });
  SCK = key;
  return function () {
    sl();
    /* 같은 탭 안에서 다른 메뉴로 왔으면 위에서부터 */
    var same = curLabel() === lbl;
    document.querySelectorAll('#app .page, #app .side, #app .stmain, #app .stside').forEach(function (p, i) {
      var t = pos[p.className + '#' + i];
      if (t && (same || p.classList.contains('side'))) p.scrollTop = t;
    });
    document.querySelectorAll('#app [data-sk]').forEach(function (p) {
      var o = own[p.getAttribute('data-sk')];
      if (!o) return;
      p.scrollTop = o;
      if (p.scrollTop < o - 1) {
        p._want = o;
        p._got = p.scrollTop;
      }
    });
    document.querySelectorAll(HX).forEach(function (p, i) {
      var l = hx[p.className + '#' + i];
      if (l) p.scrollLeft = l;
      if (p.classList.contains('wkmap') || (l && p.classList.contains('pgwrap')))
        return; /* 진열대는 밀어 둔 자리 그대로 (블록을 여러 개 고를 때) */
      /* 고른 칩이 칸 밖이면 보이게 */
      var on = p.querySelector('.on, [aria-pressed="true"]');
      if (on && p.scrollWidth > p.clientWidth) {
        var pr = p.getBoundingClientRect(),
          r = on.getBoundingClientRect();
        if (r.left < pr.left) p.scrollLeft -= pr.left - r.left + 8;
        else if (r.right > pr.right) p.scrollLeft += r.right - pr.right + 8;
      }
    });
  };
}
function vkey() {
  var v = S.view;
  /* PC 업무는 목록 안에서 펼쳐요 → 같은 화면(스크롤 자리·적던 칸 그대로) */
  return [
    S.tab,
    v && v.k,
    v && v.id,
    v && v.tab,
    S.thread,
    narrow() ? S.task : '',
    S.cf && S.cf._t,
    S.cv && S.cvEdit,
  ].join('|');
}
/* 가운데 칸만의 이름 (스레드를 열고 닫아도 가운데는 같은 화면) */
function mkey() {
  var v = S.view;
  return [S.tab, v && v.k, v && v.id, v && v.tab, v && v.k === 'cset' ? S.cf && S.cf._t : ''].join('|');
}
/* 적던 칸 지키기 (formkeep.js): 그리기 전 화면의 값을 읽어 두고, 같은 화면이면 그린 뒤 옮겨요
   아래 CK 칸(대화 입력칸 등)은 snapComposer 가 따로 */
function keepFields() {
  var vk = S.lastVk,
    mk = S.lastMk,
    tk = S.lastTk,
    ed = S.lastEd,
    kf = snapFields(document.getElementById('app'), (e) => e.id && CK.indexOf(e.id) >= 0);
  return function () {
    var v1 = vkey() === vk,
      m1 = mkey() === mk,
      t1 = (S.task || '') === (tk || ''),
      e1 = (S.edit || '') === (ed || ''),
      home = !isTool();
    kf(
      function (k, p) {
        if (/^#(td|sb)-/.test(k) && !t1) return false;
        /* 다른 메시지를 고치기 시작했으면 앞에 고치던 글을 옮기지 않아요 */
        if (k === '#eta' && !e1) return false;
        return p === 'thread' ? v1 : m1;
      },
      function (k, p, cp) {
        /* 업무 카드의 제목·내용을 고치는 중 상태·우선순위 등을 눌러도 그대로 */
        if (/^#(td-(title|memo)|eta)$/.test(k)) return true;
        return home && !!cp && cp !== p;
      },
    );
    syncEdit();
    document.querySelectorAll('#eta').forEach(grow);
    S.lastEd = S.edit;
  };
}
/* 다시 그려도 쓰던 글이 지워지지 않게 */
var CK = [
  'ta',
  'tta',
  'tkc',
  'tk-title',
  'tk-memo',
  'tk-who',
  'tk-due',
  'sb-new',
  'sb-new-who',
  'sb-new-due',
  'cf-name',
  'cf-topic',
  'cf-start',
  'cf-end',
  'br-q',
  'fw-note',
  'sq',
  'st-q',
  'v-q',
  'r-q',
  'o-q',
  'o-hq',
  'sq2',
  'ndq',
  'sf-team',
  'sf-name',
  'sf-email',
  'sf-rank',
  'pf-dname',
  'pf-title',
  'pf-phone',
  'cve',
];
function snapComposer() {
  var o = { __k: S.lastVk, __m: S.lastMk };
  CK.forEach(function (id) {
    var e = document.getElementById(id);
    if (e) o[id] = { v: e.value, f: document.activeElement === e, s: e.selectionStart };
  });
  /* data-keep 칸(로스 메모 등): 쓰는 중일 때만 지키고, 아니면 새 값 그대로 */
  document.querySelectorAll('[data-keep][id]').forEach(function (e) {
    if (document.activeElement === e) o[e.id] = { v: e.value, f: true, s: e.selectionStart };
  });
  return o;
}
/* 대화마다 쓰던 글 (다른 대화에 다녀와도 남아요 · 슬랙처럼) — 이 탭 안에서만 */
var DRAFT = (S.drafts = {}); /* 새 버전 안내(newver.js)도 봐요 */
function restoreComposer(o) {
  var same = o.__k === vkey(),
    m0 = o.__m,
    mk = mkey();
  S.lastVk = vkey();
  S.lastMk = mk;
  S.lastTk = S.task;
  delete o.__m;
  if (!same && m0 === mk) {
    /* 스레드 등 옆 칸만 열고 닫았어요 → 가운데 칸에 쓰던 글은 그대로 (원제님 2026-12-23) */
    ['ta', 'tk-title', 'tk-memo'].forEach(function (id) {
      var e = document.getElementById(id);
      if (!e || !o[id]) return;
      e.value = o[id].v;
      if (e.parentNode.classList.contains('cbox')) grow(e);
      var sb = id === 'ta' && e.parentNode.querySelector('.send');
      if (sb && o[id].v.trim()) sb.disabled = false;
    });
    return;
  }
  if (!same) {
    if (m0 && o.ta) DRAFT[m0] = o.ta.v;
    var t = document.getElementById('ta'),
      dv = DRAFT[mk];
    if (t && dv && !t.value) {
      t.value = dv;
      grow(t);
      var sb = t.parentNode && t.parentNode.querySelector('.send');
      if (sb) sb.disabled = false;
    }
    return;
  }
  delete o.__k;
  Object.keys(o).forEach(function (id) {
    var e = document.getElementById(id);
    if (!e) return;
    e.value = o[id].v;
    if (e.tagName === 'TEXTAREA' && e.parentNode.classList.contains('cbox')) grow(e);
    if (o[id].f) {
      /* 페이지를 밀지 않고 (휴대폰: 보낸 뒤 다시 그릴 때마다 화면이 위아래로 흔들렸음, 원제님 2026-12-23) */
      e.focus({ preventScroll: true });
      try {
        e.setSelectionRange(o[id].s, o[id].s);
      } catch {}
    }
  });
}

setRenderer(render);
