/* ↔ 칸 경계 끌어서 너비 바꾸기 (원제님 2026-12-07, PC만)
   sw = 왼쪽 목록(사이드바) · tw = 오른쪽 칸(스레드·업무 상세·프로필 등) · stw = STOCK 상품 상세 칸 · pw = 프로젝트 업무 칸 비율
   이 기기에 기억(localStorage sodam_w) · 경계를 두 번 누르면 처음 너비로 */
import { S, narrow } from './state.js';
import { POP } from './pop.js';

var LIM = { sw: [200, 420], tw: [300, 640], stw: [300, 700], pw: [0.3, 0.7] },
  W = {};
try {
  W = JSON.parse(localStorage.getItem('sodam_w') || '{}') || {};
} catch {
  W = {};
}
function clamp(k, v) {
  return Math.min(LIM[k][1], Math.max(LIM[k][0], v));
}
function apply() {
  var st = document.documentElement.style;
  Object.keys(LIM).forEach(function (k) {
    if (W[k] == null) st.removeProperty('--' + k);
    else st.setProperty('--' + k, k === 'pw' ? W[k] * 100 + '%' : W[k] + 'px');
  });
}
apply();
function save() {
  try {
    localStorage.setItem('sodam_w', JSON.stringify(W));
  } catch {}
}

/* 프로젝트: 가운데 칸이 넉넉하면 업무 | 대화 반반 (좁으면 예전처럼 탭) */
function pjSplit() {
  if (narrow() || POP) return false;
  var mw =
    window.innerWidth - 64 - (W.sw || 260) - (S.thread || S.task || S.prof || S.cv || S.fv || S.sp ? W.tw || 380 : 0);
  return mw >= 860;
}

/* 그린 뒤 경계 손잡이 달기 */
function addHandles() {
  if (narrow()) return;
  var app = document.getElementById('app');
  if (!app) return;
  function put(el, k) {
    if (!el || el.querySelector(':scope > .rsz[data-rz="' + k + '"]')) return;
    var h = document.createElement('div');
    h.className = 'rsz';
    h.setAttribute('data-rz', k);
    h.title = '끌어서 너비 바꾸기 · 두 번 누르면 처음대로';
    el.appendChild(h);
  }
  if (!POP) put(app.querySelector('.shell > .main'), 'sw');
  put(app.querySelector('.shell > .thread'), 'tw');
  if (app.querySelector('.stwrap > .stside')) put(app.querySelector('.stwrap'), 'stw');
  put(app.querySelector('.pjsplit'), 'pw');
}

var D = null;
document.addEventListener('pointerdown', function (e) {
  var h = e.target.closest && e.target.closest('.rsz');
  if (!h || e.button !== 0) return;
  e.preventDefault();
  var k = h.getAttribute('data-rz'),
    box = k === 'pw' ? h.parentNode : k === 'stw' ? h.parentNode : h.closest('.shell');
  D = { k: k, h: h, r: box.getBoundingClientRect() };
  try {
    h.setPointerCapture(e.pointerId);
  } catch {}
  document.documentElement.classList.add('rzing');
  h.classList.add('on');
});
document.addEventListener('pointermove', function (e) {
  if (!D) return;
  var r = D.r,
    x = e.clientX,
    v;
  if (D.k === 'sw') v = x - r.left - 64;
  else if (D.k === 'tw' || D.k === 'stw') v = r.right - x;
  else v = (x - r.left) / r.width;
  W[D.k] = D.k === 'pw' ? Math.round(clamp('pw', v) * 1000) / 1000 : Math.round(clamp(D.k, v));
  apply();
});
function end() {
  if (!D) return;
  var d = D;
  D = null;
  document.documentElement.classList.remove('rzing');
  d.h.classList.remove('on');
  save();
  done();
}
document.addEventListener('pointerup', end);
document.addEventListener('pointercancel', end);
document.addEventListener('dblclick', function (e) {
  var h = e.target.closest && e.target.closest('.rsz');
  if (!h) return;
  delete W[h.getAttribute('data-rz')];
  apply();
  save();
  done();
});
/* 다 끈 뒤: 정산 칸 등 위치 다시 맞추기 · 프로젝트 반반/탭이 바뀌면 events.js 가 다시 그려요 */
function done() {
  window.dispatchEvent(new Event('resize'));
}

export { pjSplit, addHandles };
