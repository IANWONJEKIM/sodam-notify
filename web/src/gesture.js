/* 휴대폰 메시지 손동작 (원제님 2026-12-07)
   · 두 번 톡톡 → 👍 반응 넣기/빼기
   · 오른쪽 → 왼쪽으로 당기기 → 그 메시지 스레드 열기 (대화 목록에서만, 스레드 안에선 안 함) */
import { S, roProj } from './state.js';
import { react } from './messages.js';
import { openThread } from './conv.js';
import { findMsg } from './msgact.js';
import { phoneUI } from './pop.js';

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

/* 휴대폰: 왼쪽 → 오른쪽으로 밀면 뒤로 (원제님 2026-12-14)
   화면에 보이는 '뒤로' 버튼(‹)을 대신 눌러요 → 화면마다 뒤로 가는 곳이 그 버튼과 같아요.
   옆으로 밀리는 칸(칩 줄·표·달력 등)·입력칸·떠 있는 창·사진 크게 보기에선 안 해요. */
var BK = null;
function hScroll(el) {
  for (var e = el; e && e !== document.body; e = e.parentElement) {
    if (e.scrollWidth > e.clientWidth + 2) {
      var ox = getComputedStyle(e).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}
function backBtn() {
  var L = document.querySelectorAll('button.back, [data-act="tback"]');
  for (var i = 0; i < L.length; i++) {
    var r = L[i].getBoundingClientRect();
    if (!r.width || r.right <= 0 || r.left >= window.innerWidth || r.bottom <= 0 || r.top >= window.innerHeight)
      continue;
    var top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (top && (top === L[i] || L[i].contains(top))) return L[i];
  }
  return null;
}
document.addEventListener(
  'touchstart',
  function (ev) {
    BK = null;
    if (!phoneUI() || ev.touches.length !== 1 || S.lb || S.edit) return;
    var t = ev.target;
    if (!t.closest || t.closest('#ov .sheet, #lb, input, textarea, select, [contenteditable], .ov.on')) return;
    var o = document.getElementById('ov');
    if (o && o.classList.contains('on')) return;
    if (hScroll(t)) return;
    BK = { x: ev.touches[0].clientX, y: ev.touches[0].clientY, t0: Date.now() };
  },
  { passive: true },
);
document.addEventListener(
  'touchend',
  function (ev) {
    if (!BK) return;
    var b = BK;
    BK = null;
    var c = ev.changedTouches[0],
      dx = c.clientX - b.x,
      dy = c.clientY - b.y;
    if (dx < 70 || Math.abs(dy) > 50 || dx < Math.abs(dy) * 2 || Date.now() - b.t0 > 700) return;
    var btn = backBtn();
    if (!btn) return;
    buzz();
    btn.click();
  },
  { passive: true },
);
document.addEventListener(
  'touchcancel',
  function () {
    BK = null;
  },
  { passive: true },
);
