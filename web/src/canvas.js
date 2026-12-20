/* 캔버스: 채널·DM마다 같이 쓰는 문서
   한 줄(블록) = 문서 하나 → 동시에 고쳐도 다른 줄을 덮어쓰지 않아요
   convRef/canvas/{bid} {t, text, ord, done, doneBy, doneAt, by, at} */
import { onActs } from './acts.js';
import { FV } from './firebase.js';
import { toast, errMsg } from './util.js';
import { convRef, narrow, S, LS } from './state.js';
import { closeThread } from './conv.js';
import { render } from './redraw.js';
import { renderCanvas } from './ui/canvas.js';
import { grow } from './ui/compose.js';

var CV_T = ['h1', 'h2', 'p', 'li', 'ck', 'hr'];

function cvCol() {
  return convRef(S.view).collection('canvas');
}
function stopCanvas() {
  if (LS.CVUN) {
    LS.CVUN();
    LS.CVUN = null;
  }
  S.cv = false;
  S.cvb = [];
  S.cvEdit = null;
  S.cvMenu = null;
  S.cvDel = null;
}
function openCanvas() {
  if (!S.view || (S.view.k !== 'c' && S.view.k !== 'd')) return;
  closeThread(true);
  S.mem = null;
  S.cv = true;
  S.cvb = [];
  S.cvLoaded = false;
  S.pane = narrow() ? 'thread' : S.pane;
  var v = S.view;
  LS.CVUN = cvCol()
    .orderBy('ord')
    .onSnapshot(
      function (s) {
        if (S.view !== v || !S.cv) return;
        S.cvb = s.docs.map(function (d) {
          var o = d.data();
          o.id = d.id;
          return o;
        });
        S.cvLoaded = true;
        renderCanvas();
      },
      function (e) {
        toast('캔버스를 불러오지 못했어요 · ' + errMsg(e));
      },
    );
  render();
}
function idx(id) {
  for (var i = 0; i < S.cvb.length; i++) if (S.cvb[i].id === id) return i;
  return -1;
}
function blk(id) {
  return S.cvb[idx(id)] || null;
}
/* 순서 숫자: 앞뒤 줄의 가운데 → 한 줄만 바꾸면 돼요 */
function ordAfter(i) {
  var a = S.cvb[i],
    b = S.cvb[i + 1];
  if (!a) return S.cvb.length ? S.cvb[0].ord - 1 : 1;
  return b ? (a.ord + b.ord) / 2 : a.ord + 1;
}
function stamp(o) {
  o.by = S.u.uid;
  o.at = FV.serverTimestamp();
  return o;
}
function fail(e) {
  toast('캔버스에 저장하지 못했어요 · ' + errMsg(e));
}
/* 새 줄: afterId 뒤에 (없으면 맨 끝) · 글 줄이면 바로 고치기 */
function cvAdd(t, afterId) {
  if (CV_T.indexOf(t) < 0) return;
  var i = afterId ? idx(afterId) : S.cvb.length - 1,
    ref = cvCol().doc(),
    o = stamp({ t: t, text: '', ord: ordAfter(i) });
  if (t === 'ck') o.done = false;
  S.cvMenu = null;
  S.cvEdit = t === 'hr' ? null : ref.id;
  ref.set(o).catch(fail);
}
/* 고친 글 저장 · 비어 있으면 그 줄을 지워요 */
function cvSave(id, text) {
  var b = blk(id);
  if (S.cvEdit === id) S.cvEdit = null;
  if (!b) return renderCanvas();
  text = String(text || '').slice(0, 2000);
  if (!text.trim() && b.t !== 'hr') {
    cvCol().doc(id).delete().catch(fail);
  } else if (text !== b.text) {
    cvCol()
      .doc(id)
      .update(stamp({ text: text }))
      .catch(fail);
  }
  renderCanvas();
}
function cvToggle(id) {
  var b = blk(id);
  if (!b) return;
  cvCol()
    .doc(id)
    .update(stamp({ done: !b.done, doneBy: S.u.uid, doneAt: FV.serverTimestamp() }))
    .catch(fail);
}
function cvType(id, t) {
  var b = blk(id);
  if (!b || CV_T.indexOf(t) < 0 || b.t === t) return;
  var o = { t: t };
  if (t === 'ck' && b.done == null) o.done = false;
  if (t === 'hr') o.text = '';
  S.cvMenu = null;
  cvCol().doc(id).update(stamp(o)).catch(fail);
}
function cvMove(id, dir) {
  var i = idx(id),
    j = i + dir;
  if (i < 0 || j < 0 || j >= S.cvb.length) return;
  /* 위로: 두 칸 위와 바로 위 사이 · 아래로: 바로 아래와 두 칸 아래 사이 */
  var ord =
    dir < 0
      ? j === 0
        ? S.cvb[0].ord - 1
        : (S.cvb[j - 1].ord + S.cvb[j].ord) / 2
      : j === S.cvb.length - 1
        ? S.cvb[j].ord + 1
        : (S.cvb[j].ord + S.cvb[j + 1].ord) / 2;
  cvCol()
    .doc(id)
    .update(stamp({ ord: ord }))
    .catch(fail);
}
function cvDelete(id) {
  S.cvMenu = null;
  S.cvDel = null;
  if (S.cvEdit === id) S.cvEdit = null;
  cvCol().doc(id).delete().catch(fail);
  renderCanvas();
}

/* 클릭 처리 (events.js에서 불러요) · 처리했으면 true */
function canvasActs(a, b, id, v, ev) {
  if (a === 'cvopen') {
    openCanvas();
    return true;
  }
  if (a === 'cvadd') {
    cvAdd(v, id);
    renderCanvas();
    return true;
  }
  if (a === 'cvedit') {
    /* 글 안의 링크를 누르면 링크로 */
    if (ev && ev.target.closest && ev.target.closest('a')) return true;
    var cur = document.getElementById('cve');
    if (cur && S.cvEdit && S.cvEdit !== id) cvSave(S.cvEdit, cur.value);
    S.cvEdit = id;
    S.cvMenu = null;
    renderCanvas();
    return true;
  }
  if (a === 'cvdone') {
    var t = document.getElementById('cve');
    if (t) cvSave(id, t.value);
    return true;
  }
  if (a === 'cvck') {
    cvToggle(id);
    return true;
  }
  if (a === 'cvmenu') {
    S.cvMenu = S.cvMenu === id ? null : id;
    S.cvDel = null;
    renderCanvas();
    return true;
  }
  if (a === 'cvtype') {
    cvType(id, v);
    renderCanvas();
    return true;
  }
  if (a === 'cvup' || a === 'cvdown') {
    cvMove(id, a === 'cvup' ? -1 : 1);
    return true;
  }
  if (a === 'cvdel') {
    if (S.cvDel !== id) {
      S.cvDel = id;
      renderCanvas();
      return true;
    }
    cvDelete(id);
    return true;
  }
  return false;
}

/* 고치는 칸: Enter = 저장하고 아래에 새 줄(목록·체크는 같은 종류) · Shift+Enter = 줄 바꿈 · Esc = 저장 */
document.addEventListener('keydown', function (ev) {
  var t = ev.target;
  if (!t || t.id !== 'cve' || ev.isComposing) return;
  var id = t.getAttribute('data-id'),
    b = blk(id);
  if (ev.key === 'Escape') {
    ev.preventDefault();
    cvSave(id, t.value);
    return;
  }
  if (ev.key === 'Enter' && !ev.shiftKey) {
    ev.preventDefault();
    var empty = !t.value.trim();
    cvSave(id, t.value);
    /* 빈 목록 줄에서 Enter = 목록 끝내기 */
    if (!empty && b) cvAdd(b.t === 'li' || b.t === 'ck' ? b.t : 'p', id);
    renderCanvas();
  }
});
/* 다른 곳을 누르면 저장 (다시 그리느라 잠깐 포커스가 빠진 건 무시) */
document.addEventListener('focusout', function (ev) {
  var t = ev.target;
  if (!t || t.id !== 'cve') return;
  var id = t.getAttribute('data-id');
  setTimeout(function () {
    var a = document.activeElement;
    if (a && a.id === 'cve' && a.getAttribute('data-id') === id) return;
    if (S.cvEdit !== id) return;
    /* 이 줄의 메뉴·완료 버튼을 누르는 중이면 그 버튼이 처리해요 */
    if (a && a.closest && a.closest('.cvb[data-id="' + id + '"]')) return;
    var cur = document.getElementById('cve');
    cvSave(id, cur && cur.getAttribute('data-id') === id ? cur.value : t.value);
  }, 0);
});

onActs('canvas', 10, canvasActs);
export { stopCanvas };
document.addEventListener('input', function (ev) {
  if (ev.target && ev.target.id === 'cve') grow(ev.target);
});
/* 키보드로 줄 고치기: 줄에서 Enter */
document.addEventListener('keydown', function (ev) {
  var t = ev.target;
  if (ev.key === 'Enter' && t && t.classList && t.classList.contains('cvtx') && !ev.isComposing) {
    ev.preventDefault();
    t.click();
  }
});
