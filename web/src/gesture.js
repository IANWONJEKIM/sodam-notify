/* 휴대폰 메시지 손동작 (원제님 2026-12-07)
   · 두 번 톡톡 → 👍 반응 넣기/빼기
   · 왼쪽 → 오른쪽으로 밀기 → 뒤로 · 아래 메뉴를 끌어내리기 → 닫기 (맨 아래)
   · 오른쪽 → 왼쪽으로 당기기 → 그 메시지 스레드 열기 (대화 목록에서만, 스레드 안에선 안 함) */
import { S, roProj } from './state.js';
import { react } from './messages.js';
import { openThread } from './conv.js';
import { phoneUI } from './pop.js';
import { backDrag } from './motion.js';
import { renderOverlay } from './redraw.js';
import { findMsg } from './convcore.js';

var SKIP = 'button, a, img, video, textarea, input, .pf, .lp, .rx, #eta';
var TAP = { t: 0, k: '', x: 0, y: 0 };
var G = null; /* 지금 누르고 있는 손가락: {m, x, y, t0, dx, lock} */
var FAR = 60; /* 이만큼 당기면 스레드 */

function msgOf(ev) {
  var m = ev.target.closest && ev.target.closest('.m[data-id]');
  if (!m || ev.target.closest(SKIP) || S.edit || roProj()) return null;
  return m;
}
function ok(m) {
  var x = findMsg(m.getAttribute('data-id'), m.getAttribute('data-rid'));
  return x && !x.del && !x.sys ? x : null;
}
function buzz() {
  if (navigator.vibrate) navigator.vibrate(10);
}

document.addEventListener(
  'touchstart',
  function (ev) {
    G = null;
    if (!phoneUI() || ev.touches.length !== 1) return;
    var m = msgOf(ev);
    if (!m) return;
    G = { m: m, x: ev.touches[0].clientX, y: ev.touches[0].clientY, t0: Date.now(), dx: 0, lock: '' };
  },
  { passive: true },
);

document.addEventListener(
  'touchmove',
  function (ev) {
    if (!G || ev.touches.length !== 1) return;
    var dx = ev.touches[0].clientX - G.x,
      dy = ev.touches[0].clientY - G.y;
    if (!G.lock) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      /* 가로로 확실히, 왼쪽으로, 대화 목록 메시지일 때만 당기기 */
      G.lock =
        dx < 0 && Math.abs(dx) > Math.abs(dy) * 1.5 && !G.m.getAttribute('data-rid') && G.m.closest('#msgs') && ok(G.m)
          ? 'x'
          : 'y';
      if (G.lock === 'x') G.m.classList.add('swp');
    }
    if (G.lock !== 'x') return;
    ev.preventDefault(); /* 당기는 동안 위아래로 안 밀리게 */
    G.dx = Math.max(-90, Math.min(0, dx));
    G.m.style.transform = 'translateX(' + G.dx + 'px)';
    G.m.classList.toggle('far', G.dx <= -FAR);
  },
  { passive: false },
);

function endSwipe(go) {
  var m = G.m;
  m.classList.remove('far');
  m.classList.add('back');
  m.style.transform = '';
  setTimeout(function () {
    m.classList.remove('swp', 'back');
  }, 200);
  if (go) {
    buzz();
    openThread(m.getAttribute('data-id'));
  }
}

document.addEventListener(
  'touchend',
  function (ev) {
    if (!G) return;
    var g = G;
    G = null;
    if (g.lock === 'x') {
      G = g;
      endSwipe(g.dx <= -FAR);
      G = null;
      return;
    }
    if (g.lock || Date.now() - g.t0 > 300) return;
    /* 톡: 같은 메시지를 300ms 안에 한 번 더 → 👍 */
    var k = g.m.getAttribute('data-id') + '/' + (g.m.getAttribute('data-rid') || ''),
      now = Date.now(),
      t = ev.changedTouches[0];
    if (TAP.k === k && now - TAP.t < 300 && Math.abs(t.clientX - TAP.x) < 30 && Math.abs(t.clientY - TAP.y) < 30) {
      TAP.k = '';
      if (!ok(g.m)) return;
      ev.preventDefault(); /* 두 번째 톡이 클릭으로 이어지지 않게 */
      buzz();
      react(g.m.getAttribute('data-id'), g.m.getAttribute('data-rid') || '', 'like');
      pop(g.m);
      return;
    }
    TAP = { t: now, k: k, x: t.clientX, y: t.clientY };
  },
  { passive: false },
);

document.addEventListener(
  'touchcancel',
  function () {
    if (G && G.lock === 'x') endSwipe(false);
    G = null;
  },
  { passive: true },
);

/* 반응이 그려진 뒤 👍 칸을 톡 키웠다 줄여요 */
function pop(m) {
  var id = m.getAttribute('data-id'),
    rid = m.getAttribute('data-rid') || '';
  setTimeout(function () {
    var sel = '.m[data-id="' + id + '"]' + (rid ? '[data-rid="' + rid + '"]' : ':not([data-rid])');
    var b = document.querySelector(sel + ' .rx button[data-k="like"]');
    if (!b) return;
    b.classList.remove('popk');
    void b.offsetWidth;
    b.classList.add('popk');
  }, 250);
}

/* 휴대폰: 왼쪽 → 오른쪽으로 밀면 뒤로 (원제님 2026-12-14 · 화면이 손가락을 따라오게 2026-12-24)
   화면에 보이는 '뒤로' 버튼(‹·목록·돌아가기)을 대신 눌러요 → 화면마다 뒤로 가는 곳이 그 버튼과 같아요.
   미는 동안 앞 화면이 밑에서 따라 나오고, 놓으면 넘어가거나(35% 넘게 밀었거나 휙 밀었을 때) 제자리로 돌아와요 (motion.js backDrag).
   옆으로 밀리는 칸은 왼쪽 끝에 있을 때만 · 적는 중인 입력칸·떠 있는 창·사진 크게 보기에선 안 해요. */
var BK = null;
function hScroll(el) {
  for (var e = el; e && e !== document.body; e = e.parentElement) {
    if (e.scrollWidth > e.clientWidth + 2 && e.scrollLeft > 0) {
      var ox = getComputedStyle(e).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}
/* 글을 적고 있는 칸(커서 옮기기)·옆으로 미는 막대인가요? 아직 안 누른 입력칸 위에선 밀어도 돼요 */
function typingAt(t) {
  var i = t.closest('input, textarea, select, [contenteditable]');
  return !!i && (i === document.activeElement || i.type === 'range' || i.isContentEditable);
}
/* 마지막 0.1초 동안의 손가락 속도 (px/ms) */
function speed(P, t) {
  var a = P[0];
  for (var i = 0; i < P.length && t - P[i].t > 100; i++) a = P[i];
  var b = P[P.length - 1];
  return b && a && b.t > a.t && t - b.t < 80 ? (b.x - a.x) / (b.t - a.t) : 0;
}
document.addEventListener(
  'touchstart',
  function (ev) {
    if (BK && BK.d) {
      /* 미는 중에 손가락이 하나 더 닿으면 제자리로 */
      BK.d.end(false, 0);
      BK = null;
      return;
    }
    BK = null;
    if (!phoneUI() || ev.touches.length !== 1 || S.lb || S.edit) return;
    var t = ev.target;
    if (!t.closest || !t.closest('#app') || typingAt(t)) return;
    if (hScroll(t)) return;
    BK = { x: ev.touches[0].clientX, y: ev.touches[0].clientY, d: null, p: [] };
    follow(t);
  },
  { passive: true },
);
function backMove(ev) {
  if (!BK || ev.touches.length !== 1) return;
  var x = ev.touches[0].clientX,
    dx = x - BK.x,
    dy = ev.touches[0].clientY - BK.y;
  if (!BK.d) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    /* 오른쪽으로 확실할 때만 잡아요 (위아래로 굴리는 중이면 놔둬요) */
    if (dx < 0 || dx < Math.abs(dy) * 1.5 || !ev.cancelable) return (BK = null);
    BK.d = backDrag();
    if (!BK.d) return (BK = null);
    BK.x = x; /* 잡은 자리부터 따라와요 (툭 튀지 않게) */
  }
  ev.preventDefault();
  BK.p.push({ x: x, t: ev.timeStamp });
  if (BK.p.length > 12) BK.p.shift();
  BK.dx = x - BK.x;
  BK.d.move(BK.dx);
}
function backEnd(ev, cancel) {
  var b = BK;
  BK = null;
  if (!b || !b.d) return;
  if (ev.cancelable) ev.preventDefault(); /* 손을 뗀 자리가 눌리지 않게 */
  var v = speed(b.p, ev.timeStamp),
    dx = b.dx || 0,
    go = !cancel && (v > 0.3 ? dx > 24 : v > -0.2 && dx > window.innerWidth * 0.35);
  if (go) {
    buzz();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }
  b.d.end(go, v);
}
function backOff(ev) {
  backEnd(ev, true);
}
function backUp(ev) {
  backEnd(ev, false);
}
/* 손가락이 닿은 자리(t)에 직접 걸어요 → 그 사이 화면이 새로 그려져 그 자리가 사라져도 끝까지 따라와요 */
function follow(t) {
  t.addEventListener('touchmove', backMove, { passive: false });
  t.addEventListener('touchend', backUp, { passive: false });
  t.addEventListener('touchcancel', backOff, { passive: true });
  var stop = function (ev) {
    if (ev.touches.length) return;
    t.removeEventListener('touchmove', backMove);
    t.removeEventListener('touchend', backUp);
    t.removeEventListener('touchcancel', backOff);
    t.removeEventListener('touchend', stop);
    t.removeEventListener('touchcancel', stop);
  };
  t.addEventListener('touchend', stop);
  t.addEventListener('touchcancel', stop);
}

/* 아래에서 올라온 메뉴·창: 위쪽을 잡고 아래로 끌면 닫혀요 (원제님 2026-12-24)
   손가락을 따라 내려오고, 90px 넘게 내리거나 휙 내리면 닫힘 · 목록을 굴리는 중이거나 입력칸 위에선 안 해요 */
var SH = null;
document.addEventListener(
  'touchstart',
  function (ev) {
    SH = null;
    if (!phoneUI() || ev.touches.length !== 1) return;
    var t = ev.target,
      s = t.closest && t.closest('#ov.on:not(.out) .sheet, #ov.on:not(.out) .dlg, #ov.on:not(.out) .cdrawer');
    if (!s || t.closest('input, textarea, select, [contenteditable]')) return;
    var left = s.classList.contains('cdrawer');
    /* 가운데 창(.dlg)은 적는 칸이 많아요 → 적은 게 있으면 끌어서 닫지 않아요 */
    if (
      s.classList.contains('dlg') &&
      [].some.call(s.querySelectorAll('textarea, input:not([type="checkbox"])'), (e) => String(e.value || '').trim())
    )
      return;
    for (var e = t; e && e !== s.parentElement; e = e.parentElement) if (e.scrollTop > 0 || hScroll(e)) return;
    SH = { s: s, left: left, x: ev.touches[0].clientX, y: ev.touches[0].clientY, on: false, p: [], d: 0 };
  },
  { passive: true },
);
document.addEventListener(
  'touchmove',
  function (ev) {
    if (!SH || ev.touches.length !== 1) return;
    var dx = ev.touches[0].clientX - SH.x,
      dy = ev.touches[0].clientY - SH.y,
      a = SH.left ? -dx : dy,
      o = SH.left ? dy : dx;
    if (!SH.on) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (a < Math.abs(o) * 1.2 || !ev.cancelable || !SH.s.isConnected) return (SH = null);
      SH.on = true;
      grab(true);
      SH.a0 = a;
      SH.s.style.animation = 'none';
      SH.s.style.transition = 'none';
    }
    ev.preventDefault();
    SH.d = Math.max(0, a - SH.a0);
    SH.p.push({ x: SH.d, t: ev.timeStamp });
    if (SH.p.length > 12) SH.p.shift();
    SH.s.style.transform = SH.left ? 'translateX(' + -SH.d + 'px)' : 'translateY(' + SH.d + 'px)';
    var bg = document.querySelector('#ov .ovbg');
    if (bg) {
      bg.style.animation = 'none';
      bg.style.opacity = Math.max(0, 1 - SH.d / (SH.left ? SH.s.offsetWidth : SH.s.offsetHeight));
    }
  },
  { passive: false },
);
/* 끄는 동안엔 메뉴를 다시 그리지 않아요 (overlay.js renderOverlay) */
function grab(on) {
  var ov = document.getElementById('ov');
  if (ov) ov.classList.toggle('grab', on);
  if (!on && ov && ov._redo) {
    ov._redo = false;
    renderOverlay();
  }
}
function sheetEnd(ev, cancel) {
  var h = SH;
  SH = null;
  if (!h || !h.on) return;
  if (ev.cancelable) ev.preventDefault();
  var v = speed(h.p, ev.timeStamp),
    size = h.left ? h.s.offsetWidth : h.s.offsetHeight,
    go = !cancel && (v > 0.4 ? h.d > 16 : h.d > Math.min(90, size * 0.4)),
    bg = document.querySelector('#ov .ovbg'),
    ms = go ? Math.round(Math.max(90, Math.min(200, (size - h.d) / Math.max(v, 1.2)))) : 200;
  h.s.style.transition = 'transform ' + ms + 'ms cubic-bezier(0.2, 0.8, 0.2, 1)';
  h.s.style.transform = go ? (h.left ? 'translateX(-105%)' : 'translateY(105%)') : 'none';
  if (bg) {
    bg.style.transition = 'opacity ' + ms + 'ms ease-out';
    bg.style.opacity = go ? 0 : 1;
  }
  setTimeout(function () {
    if (!go) {
      h.s.style.transition = h.s.style.transform = '';
      if (bg) bg.style.transition = bg.style.opacity = '';
      return grab(false);
    }
    /* 바깥(어두운 곳)을 누른 것과 똑같이 닫아요 · 이미 내려갔으니 닫는 움직임은 빼요 */
    var ov = document.getElementById('ov');
    ov._redo = false;
    ov.classList.remove('grab');
    if (!h.s.isConnected) return;
    ov.classList.add('dragged');
    if (bg) bg.click();
  }, ms);
}
document.addEventListener('touchend', (ev) => sheetEnd(ev, false), { passive: false });
document.addEventListener('touchcancel', (ev) => sheetEnd(ev, true), { passive: true });
