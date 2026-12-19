/* 🎞 움직임 (원제님 2026-12-19 '조금 더 자연스러운 움직임' · 새 화면을 만들 때도 여기 것을 써요)
   앱은 바뀔 때마다 화면을 통째로 다시 그려요 → 그냥 두면 '움직이지 않고 바뀌어' 보여요.
   그래서 '화면이 바뀐 때'만 골라 새로 그린 칸에 짧은 움직임을 붙이고, 데이터가 와서 다시 그릴 땐 그대로 둬요.
   - screenMotion(): render() 끝에서 · 휴대폰 = 들어가면 오른쪽에서 밀려 들어오고 뒤로 가면 왼쪽에서 · 같은 칸 안 이동은 살짝 페이드
                    PC = 오른쪽 칸(스레드·업무·프로필 등)이 옆에서 열림 · 가운데 화면이 바뀌면 페이드
   - newIn(): 새로 온 메시지·답글·댓글만 아래에서 살짝 떠오르게 (처음 열 때·이전 메시지 더 보기는 안 움직임)
   - mark()/popStyle(): 체크처럼 누른 그 자리 '톡' — 그 사이 다시 그려져도 이어서 (animation-delay 음수)
   - 휴대폰 '동작 줄이기' 설정이면 아무것도 안 움직여요 (CSS 도 같이) */
import { S, narrow } from './state.js';

var RM = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
function calm() {
  return RM.matches;
}
function play(el, cls) {
  if (!el || calm()) return;
  el.classList.remove(cls);
  void el.offsetWidth; /* 같은 움직임을 처음부터 */
  el.classList.add(cls);
  /* 안의 내용이 움직여요 → 첫 움직임이 끝나면 표시를 지워요 */
  el.addEventListener('animationend', function f(e) {
    if (e.target.parentNode !== el && e.target !== el) return;
    el.classList.remove(cls);
    el.removeEventListener('animationend', f);
  });
}

/* ── 화면 전환 ── */
var DEPTH = { list: 0, conv: 1, thread: 2 },
  LAST = null;
function sideKey() {
  return S.thread
    ? 't:' + S.thread
    : S.task && narrow()
      ? 'k:' + S.task
      : S.prof
        ? 'p:' + S.prof
        : S.cv
          ? 'cv'
          : S.fv
            ? 'fv'
            : S.sp && !narrow()
              ? 'sp:' + S.sp
              : S.calDay && S.view && S.view.k === 'cal'
                ? 'cd'
                : '';
}
function mainKey(tool) {
  if (tool) {
    var on = document.querySelector('.slist .si.on, .tchipbar .si.on');
    return 'tool:' + S.tab + ':' + (on ? on.getAttribute('data-v') || on.textContent : '');
  }
  var v = S.view;
  return S.tab + ':' + (v ? [v.k, v.id || '', v.tab || '', v.t || ''].join('/') : '');
}
/* 같은 칸 안에서도 한 단계 들어가는 화면: 프로젝트 페이지 → 프로젝트 · 채널 정보·설정 등 */
function viewDepth(tool) {
  var v = S.view;
  if (tool || !v) return 0;
  if (v.tab || v.k === 'cinfo' || v.k === 'cset') return 2;
  return 1;
}
function screenMotion(tool) {
  var app = document.getElementById('app'),
    sh = app && app.querySelector('.shell');
  if (!sh) return;
  var cur = {
      pane: sh.getAttribute('data-pane'),
      main: mainKey(tool),
      side: tool ? '' : sideKey(),
      nw: narrow(),
      vd: viewDepth(tool),
    },
    old = LAST;
  LAST = cur;
  if (!old || old.nw !== cur.nw || calm()) return;
  if (cur.nw) {
    var vis = sh.querySelector(cur.pane === 'list' ? '.side' : cur.pane === 'thread' ? '.thread' : '.main');
    if (cur.pane !== old.pane) play(vis, DEPTH[cur.pane] > DEPTH[old.pane] ? 'mv-in' : 'mv-back');
    else if (cur.vd !== old.vd && cur.main !== old.main) play(vis, cur.vd > old.vd ? 'mv-in' : 'mv-back');
    else if (cur.main !== old.main || cur.side !== old.side) play(vis, 'mv-fade');
    return;
  }
  if (cur.side !== old.side && cur.side) play(sh.querySelector('.thread'), old.side ? 'mv-fade' : 'mv-side');
  if (cur.main !== old.main) play(sh.querySelector('.main'), 'mv-fade');
}

/* ── 새로 온 것만 떠오르기 ── */
var SEEN = {};
/* box 안의 sel 줄들 중 attr 값이 처음 보는 것 + 지난번 마지막 줄보다 뒤인 것만 */
function newIn(box, sel, attr, key) {
  if (!box) return;
  var L = box.querySelectorAll(sel),
    ids = [],
    old = SEEN[key],
    last = -1;
  for (var i = 0; i < L.length; i++) {
    var id = L[i].getAttribute(attr);
    ids.push(id);
    if (old && old[id]) last = i;
  }
  var now = {};
  ids.forEach(function (id) {
    now[id] = 1;
  });
  SEEN[key] = now;
  /* 처음 그릴 때·처음 불러오기 전(빈 목록)에서 온 것은 '새로 온 것'이 아니에요 */
  if (!old || !Object.keys(old).length || calm()) return;
  for (var j = last + 1; j < L.length; j++) if (!old[ids[j]]) L[j].classList.add('mv-new');
}

/* ── 누른 자리 '톡' (체크 등) ── */
var MARK = {};
function mark(key) {
  MARK[key] = Date.now();
}
/* 0.4초 안이면 class 와 이어 갈 자리(지난 시간만큼 앞당김) */
function popStyle(key) {
  var t = MARK[key];
  if (!t || calm()) return '';
  var d = Date.now() - t;
  if (d > 400) {
    delete MARK[key];
    return '';
  }
  return ' mv-pop" style="--pd:-' + d + 'ms';
}

export { screenMotion, newIn, mark, popStyle, play, calm };
