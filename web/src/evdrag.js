/* 🖐 끌어 옮기기(왼쪽 목록·파일) · 길게 누르기 · 붙여넣기 (events.js 에서 나눔) */
import { openSim, isComp } from './evcore.js';
import { render, renderOverlay } from './redraw.js';
import { toggleFav, moveTo, setOrder } from './side.js';
import { GK } from './ui/layout.js';
import { S } from './state.js';
import { findMsg } from './convcore.js';
import { phoneUI } from './pop.js';
import { addFiles } from './files.js';
/* PC: 목록 항목 오른쪽 클릭 → 메뉴 */
document.addEventListener('contextmenu', function (ev) {
  var si = ev.target.closest && ev.target.closest('.si[data-sk]');
  if (!si) return;
  ev.preventDefault();
  openSim(si);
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

export { LP };
