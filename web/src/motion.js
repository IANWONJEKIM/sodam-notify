/* 🎞 움직임 (원제님 2026-12-19 '조금 더 자연스러운 움직임' · 새 화면을 만들 때도 여기 것을 써요)
   앱은 바뀔 때마다 화면을 통째로 다시 그려요 → 그냥 두면 '움직이지 않고 바뀌어' 보여요.
   그래서 '화면이 바뀐 때'만 골라 새로 그린 칸에 짧은 움직임을 붙이고, 데이터가 와서 다시 그릴 땐 그대로 둬요.
   - beforeRender()·screenMotion(): render() 앞뒤에서 · 휴대폰 = 들어가면 새 화면이 오른쪽에서 덮고, 뒤로 가면 보던 화면이 오른쪽으로 나가요
                    · 같은 단계 이동(탭·메뉴)은 살짝 페이드 · PC = 오른쪽 칸이 옆에서 열리고 닫힘 · 가운데 화면이 바뀌면 페이드
                    · 달력은 넘긴 쪽에서 살짝(data-ym) · 칩·탭으로 아래 내용이 바뀌면 그 내용만 페이드
     새 화면에 '목록'·'돌아가기' 버튼을 만들면 INNER 에 버튼 이름을 더해요 → 들어가기·뒤로·밀기가 함께 돼요
   - backDrag(): 손가락으로 뒤로 밀기 (gesture.js) — 화면이 손가락을 따라와요
   - newIn(): 새로 온 메시지·답글·댓글만 아래에서 살짝 떠오르게 (처음 열 때·이전 메시지 더 보기는 안 움직임)
   - mark()/popStyle(): 체크처럼 누른 그 자리 '톡' — 그 사이 다시 그려져도 이어서 (animation-delay 음수)
   - 휴대폰 '동작 줄이기' 설정이면 아무것도 안 움직여요 (CSS 도 같이) */
import { S, narrow } from './state.js';

var RM = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
function calm() {
  return RM.matches;
}
/* el 안의 내용에 움직임 cls 를 붙여요 · t = 이미 지난 시간(ms, 그 사이 다시 그려졌을 때 이어 가기) */
function play(el, cls, t) {
  if (!el || calm()) return;
  el.classList.remove(cls);
  void el.offsetWidth; /* 같은 움직임을 처음부터 */
  el.style.setProperty('--md', -(t || 0) + 'ms');
  el.classList.add(cls);
  /* 안의 내용이 움직여요 → 첫 움직임이 끝나면 표시를 지워요 */
  el.addEventListener('animationend', function f(e) {
    if (e.target.parentNode !== el && e.target !== el) return;
    el.classList.remove(cls);
    el.removeEventListener('animationend', f);
  });
}

/* ── 화면 전환 ──
   휴대폰은 두 겹으로 움직여요 (원제님 2026-12-24 '물 흐르듯'):
   - 들어가기(push) = 새 화면이 오른쪽에서 덮고, 있던 화면은 왼쪽으로 조금 밀리며 어두워져요
   - 뒤로(pop) = 보던 화면이 오른쪽으로 나가고, 밑에서 앞 화면이 따라 나와요
   render() 는 화면을 통째로 바꾸므로, 바꾸기 직전의 옛 화면(PREV)을 잠깐 뒤나 앞에 겹쳐 둬요(.gz).
   움직이는 중에 데이터가 와서 다시 그려도 지난 시간만큼 이어서 움직여요(TR). */
var PANE = { list: 'side', conv: 'main', thread: 'thread' },
  DEPTH = { list: 0, conv: 1, thread: 2 },
  EASE = 'cubic-bezier(0.32, 0.72, 0, 1)',
  DUR = { push: 300, pop: 280, fade: 180, side: 240, out: 200, nx: 220 },
  SCR = '.page, .slist, .stmain, .stside, .msgs, .bdpage, .side, [data-sk], .tchipbar, .ppchips, .stf, .chips, .gt',
  LAST = null /* 지난번에 그린 화면 */,
  PREV = null /* 바꾸기 직전 옛 화면 {sh, sc} */,
  TR = null /* 지금 움직이는 중 {kind, t0, sh, sc} */,
  HIST = [] /* 가운데 칸 안에서 한 단계씩 들어온 화면들 (뒤로 밀 때 밑에 보여요) */,
  SSC = {} /* 휴대폰 목록 칸이 탭마다 보던 자리 */,
  MSC = null /* 스레드·업무로 들어가기 전 가운데 칸이 보던 자리 */,
  SKIP = false; /* 손가락으로 이미 넘긴 뒤 → 다시 움직이지 않아요 */

/* 화면 안에서 앞 화면으로 돌아가는 버튼들 (‹ 말고도 '목록'·'돌아가기'·'모두' 등) → 값 = 몇 단계 안인지 */
var INNER = {
  stback: 1,
  csback: 1,
  opoback: 1,
  rback: 1,
  ppclose: 1,
  ppooback: 1,
  ppevback: 1,
  ppwho: 1,
  ppatwho: 1,
  vgtop: 1,
  vgbl: 2,
  vgup: 1,
  vuback: 1,
  vsel: 1,
  bkset: 1,
  calmode: 1,
  oclose: 2,
  gaback: 3,
  gaclose: 4,
  mvclose: 2,
  rfclose: 2,
  mnback: 1,
  mncancel: 2,
  mnimpx: 1,
};
/* 적는 양식의 '돌아가기' (적은 것이 있으면 밀어서 닫지 않아요) */
var FORMS = ['oclose', 'gaclose', 'mvclose', 'rfclose', 'mncancel'];
var TYPED = ''; /* 지금 화면에서 글을 적었으면 그 화면 이름 */
document.addEventListener(
  'input',
  function (ev) {
    if (LAST && ev.target.closest && ev.target.closest('#app .main')) TYPED = LAST.main;
  },
  true,
);
function seen(el) {
  return !!(el && el.getClientRects().length);
}
/* 이 칸에서 앞 화면으로 가는 버튼 (버튼에 ‹ 그림이 있고 고른 값이 비어 있거나 '달력으로') */
function innerBack(main) {
  if (!main) return null;
  var L = main.querySelectorAll('button[data-act]'),
    best = null;
  for (var i = 0; i < L.length; i++) {
    var act = L[i].getAttribute('data-act');
    if (!INNER[act] && !L[i].classList.contains('vpback')) continue;
    if (!L[i].classList.contains('back') && !(L[i].firstElementChild && L[i].firstElementChild.matches('.ic')))
      continue;
    var v = L[i].getAttribute('data-v');
    if (v && !(act === 'calmode' && v === 'month')) continue;
    if (!seen(L[i])) continue;
    if (!best || (INNER[act] || 1) > (INNER[best.getAttribute('data-act')] || 1)) best = L[i];
  }
  return best;
}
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
/* 같은 칸 안에서도 한 단계 들어가는 화면: 프로젝트 페이지 → 프로젝트 → 채널 정보 → 설정 (sub = 매뉴얼 하위 페이지) */
function viewDepth(tool) {
  var v = S.view;
  if (tool || !v) return 0;
  return v.k === 'cset' ? 4 : v.k === 'cinfo' ? 3 : v.tab || v.sub ? 2 : 1;
}
function paneEl(sh, pane) {
  for (var i = 0; sh && i < sh.children.length; i++)
    if (sh.children[i].classList.contains(PANE[pane])) return sh.children[i];
  return null;
}
function shell() {
  var app = document.getElementById('app');
  return app && app.querySelector('.shell');
}
/* 스크롤 자리 읽기·돌려놓기 (칸을 떼어 내면 자리가 사라져서) */
function scrollsOf(pane) {
  if (!pane) return [];
  return [pane].concat([].slice.call(pane.querySelectorAll(SCR))).map(function (e) {
    return {
      c: e.className,
      t: e.scrollTop,
      l: e.scrollLeft,
      b: e.classList.contains('msgs') && e.scrollHeight - e.scrollTop - e.clientHeight < 80,
    };
  });
}
function scrollsTo(pane, sc, onlyY) {
  if (!pane || !sc) return;
  [pane].concat([].slice.call(pane.querySelectorAll(SCR))).forEach(function (e, i) {
    var o = sc[i];
    if (!o || o.c !== e.className) return;
    if (o.b) e.scrollTop = e.scrollHeight;
    else if (o.t) e.scrollTop = o.t;
    if (o.l && !onlyY) e.scrollLeft = o.l;
  });
}
/* render() 가 화면을 바꾸기 직전에 */
function beforeRender() {
  var sh = shell();
  if (!sh) return (PREV = null);
  sh.querySelectorAll(':scope > .gz, :scope > .gzd, :scope > .gzbot').forEach((e) => e.remove());
  sh.classList.remove('tr');
  var pane = paneEl(sh, sh.getAttribute('data-pane')),
    sc = narrow() ? scrollsOf(pane) : null;
  if (sc && LAST && LAST.pane === 'list') SSC[LAST.tab] = sc;
  if (sc && LAST && LAST.pane === 'conv') MSC = { main: LAST.main, sc: sc };
  PREV = { sh: sh, sc: sc, chip: chipBefore() };
}
/* 옛 화면을 겹쳐 둘 모양으로: 보이던 칸만 남기고, 이름(id)·정산 창은 빼요 (새 화면과 섞이지 않게) */
function ghostOf(sh, pane) {
  var g = sh.cloneNode(false),
    p = paneEl(sh, pane);
  if (!p) return null;
  g.className = sh.className.replace(/\btr\b/g, '') + ' gz';
  g.setAttribute('inert', '');
  g.setAttribute('aria-hidden', 'true');
  p.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
  p.querySelectorAll('iframe, video, .rsz').forEach((e) => e.remove());
  p.querySelectorAll('.mv-new, .mv-pop').forEach((e) => e.classList.remove('mv-new', 'mv-pop'));
  p.classList.remove('mv-fade', 'mv-side');
  p.style.transform = '';
  g.appendChild(p);
  return g;
}
function div(cls) {
  var d = document.createElement('div');
  d.className = cls;
  d.setAttribute('aria-hidden', 'true');
  return d;
}
/* 두 화면에 모두 아래 탭 막대가 있으면 막대는 제자리에 */
function holdBot(sh, a, b) {
  var x = a && a.querySelector(':scope > .bot'),
    y = b && b.querySelector(':scope > .bot');
  if (!x || !y) return;
  var c = x.cloneNode(true),
    w = div('gzbot');
  w.appendChild(c);
  sh.appendChild(w);
}
function X(n) {
  return 'translateX(' + n + '%)';
}
function anim(el, frames, dur, t) {
  if (!el || !el.animate) return null;
  var a = el.animate(frames, { duration: dur, easing: EASE, fill: 'both' });
  if (t) a.currentTime = t;
  return a;
}
function clearTr() {
  if (TR) clearTimeout(TR.tm);
  TR = null;
}
/* 두 겹 움직임 시작(또는 이어 가기) */
function slide(kind, cur, t) {
  var sh = shell(),
    p = paneEl(sh, cur.pane),
    g = TR && TR.g;
  if (!p || !g) return clearTr();
  var gp = g.firstElementChild,
    d = div('gzd'),
    dur = DUR[kind];
  (TR.an || []).forEach((a) => a && a.cancel());
  sh.classList.add('tr');
  if (!cur.nw) {
    /* PC 오른쪽 칸 닫기: 닫힌 칸이 오른쪽으로 나가요 */
    g.style.width = TR.w + 'px';
    sh.appendChild(g);
    TR.an = [
      anim(
        gp,
        [
          { transform: 'none', opacity: 1 },
          { transform: 'translateX(40px)', opacity: 0 },
        ],
        dur,
        t,
      ),
    ];
  } else {
    g.classList.add(kind === 'push' ? 'gz-u' : 'gz-o');
    p.classList.add(kind === 'push' ? 'tr-o' : 'tr-u');
    sh.appendChild(g);
    sh.appendChild(d);
    holdBot(sh, p, gp);
    scrollsTo(gp, TR.sc);
    TR.an =
      kind === 'push'
        ? [
            anim(p, [{ transform: X(100) }, { transform: X(0) }], dur, t),
            anim(gp, [{ transform: X(0) }, { transform: X(-28) }], dur, t),
            anim(d, [{ opacity: 0 }, { opacity: 1 }], dur, t),
          ]
        : [
            anim(gp, [{ transform: X(0) }, { transform: X(100) }], dur, t),
            anim(p, [{ transform: X(-28) }, { transform: X(0) }], dur, t),
            anim(d, [{ opacity: 1 }, { opacity: 0 }], dur, t),
          ];
  }
  var me = TR;
  clearTimeout(me.tm);
  me.done = function () {
    if (TR !== me) return;
    clearTimeout(me.tm);
    TR = null;
    if (me.redo) setTimeout(me.redo);
    me.an.forEach((a) => a && a.cancel());
    g.remove();
    d.remove();
    var s2 = shell();
    if (!s2) return;
    s2.querySelectorAll(':scope > .gzbot').forEach((e) => e.remove());
    s2.classList.remove('tr');
    p.classList.remove('tr-o', 'tr-u');
  };
  me.tm = setTimeout(me.done, Math.max(0, dur - t) + 20);
}
function begin(kind, cur, el, cls) {
  clearTr();
  TR = { kind: kind, t0: Date.now(), cls: cls };
  if (kind !== 'push' && kind !== 'pop' && kind !== 'out') {
    play(el, cls);
    TR.tm = setTimeout(clearTr, DUR[kind]);
    return;
  }
  var pane = kind === 'out' ? 'thread' : PREV.sh.getAttribute('data-pane'),
    old = paneEl(PREV.sh, pane);
  TR.w = PREV.w;
  TR.g = old ? ghostOf(PREV.sh, pane) : null;
  TR.sc = PREV.sc;
  if (!TR.g || !document.body.animate) return clearTr();
  slide(kind, cur, 0);
}
/* 움직이는 중에 데이터가 와서 다시 그려졌어요 → 이어서 */
function resume(cur) {
  if (!TR) return;
  var t = Date.now() - TR.t0;
  if (t >= DUR[TR.kind]) return clearTr();
  if (TR.g) return slide(TR.kind, cur, t);
  var sh = shell();
  play(
    TR.kind === 'nx' ? sh.querySelector('.main [data-ym]') : paneEl(sh, TR.kind === 'side' ? 'thread' : cur.pane),
    TR.cls,
    t,
  );
}
/* 무엇이 바뀌었나 → 들어가기·뒤로·페이드·옆 칸 열기/닫기·달 넘기기 */
function kindOf(old, cur) {
  if (cur.nw) {
    if (cur.tab !== old.tab && !(cur.pane !== 'list' && !cur.tool && old.pane === 'list')) return 'fade';
    if (cur.pane !== old.pane) return DEPTH[cur.pane] > DEPTH[old.pane] ? 'push' : 'pop';
    if (cur.main !== old.main && cur.lv !== old.lv && cur.pane === 'conv') return cur.lv > old.lv ? 'push' : 'pop';
    if (cur.main !== old.main || cur.side !== old.side) return 'fade';
  } else {
    if (cur.main !== old.main) return 'fade';
    if (cur.side !== old.side) return !cur.side ? 'out' : old.side ? 'sfade' : 'side';
  }
  if (cur.ym && old.ym && cur.ym !== old.ym) return cur.ym > old.ym ? 'nx' : 'pv';
  return '';
}
function screenMotion(tool) {
  var sh = shell();
  if (!sh) return;
  var main = paneEl(sh, 'conv'),
    ib = innerBack(main),
    ym = sh.querySelector('.main [data-ym]'),
    th = sh.querySelector(':scope > .thread'),
    ba = ib ? ib.getAttribute('data-act') : '',
    cur = {
      pane: sh.getAttribute('data-pane'),
      tab: S.tab,
      tool: !!tool,
      main: mainKey(tool) + '|' + ba,
      lv: viewDepth(tool) + (ib && !(S.view && S.view.k === 'cset' && ba === 'csback' && !tool) ? INNER[ba] || 1 : 0),
      side: tool ? '' : sideKey(),
      ym: ym ? ym.getAttribute('data-ym') : '',
      nw: narrow(),
    },
    old = LAST,
    skip = SKIP;
  LAST = cur;
  cur.sw = !cur.nw && th ? th.offsetWidth : 0;
  if (old && old.main !== cur.main) TYPED = '';
  if (!old || old.nw !== cur.nw) {
    HIST = [];
    return clearTr();
  }
  var kind = kindOf(old, cur),
    back = null;
  if (cur.nw) {
    /* 앞 화면 쌓아 두기 · 돌아오면 보던 자리 그대로 */
    if (cur.tab !== old.tab || cur.pane === 'list') HIST = [];
    else if (old.pane === 'conv' && cur.pane === 'conv') {
      if (kind === 'push' && PREV) {
        HIST.push({ lv: old.lv, main: old.main, sh: PREV.sh, sc: PREV.sc });
        if (HIST.length > 4) HIST.shift();
      } else if (kind === 'pop') {
        while (HIST.length && HIST[HIST.length - 1].lv >= cur.lv) back = HIST.pop();
        if (back && back.main !== cur.main) back = null;
      } else if (kind === 'fade') while (HIST.length && HIST[HIST.length - 1].lv >= cur.lv) HIST.pop();
    }
    if (cur.pane === 'list' && old.pane !== 'list') scrollsTo(paneEl(sh, 'list'), SSC[cur.tab], true);
    if (back) scrollsTo(main, back.sc, true);
    if (cur.pane === 'conv' && old.pane === 'thread' && MSC && MSC.main === cur.main) scrollsTo(main, MSC.sc, true);
  }
  if (calm() || skip) return clearTr();
  if (!kind) {
    chipMotion();
    return resume(cur);
  }
  if (kind === 'push' || kind === 'pop') {
    /* 옛 화면을 뒤로 갈 때 밑그림(HIST)으로도 써요 → 겹쳐 보인 뒤 다시 쓸 수 있게 칸은 그대로 옮겨 담아요 */
    begin(kind, cur);
    if (TR && kind === 'push' && HIST.length && PREV && HIST[HIST.length - 1].sh === PREV.sh)
      HIST[HIST.length - 1].sh = TR.g;
    return;
  }
  if (kind === 'out') {
    PREV.w = old.sw;
    return begin('out', cur);
  }
  if (kind === 'nx' || kind === 'pv') return begin('nx', cur, ym, kind === 'nx' ? 'mv-nx' : 'mv-pv');
  if (kind === 'side' || kind === 'sfade')
    return begin('side', cur, sh.querySelector(':scope > .thread'), kind === 'side' ? 'mv-side' : 'mv-fade');
  begin('fade', cur, paneEl(sh, cur.pane), 'mv-fade');
}

/* ── 칩·탭으로 아래 내용이 바뀔 때, 줄을 눌러 펼칠 때 ──
   누른 버튼이 '하나만 고르는' 칩이고 그 아래 내용이 정말 달라졌을 때만 내용을 살짝 페이드 */
var CK = null;
document.addEventListener(
  'click',
  function (ev) {
    var b = ev.target.closest && ev.target.closest('#app [data-act]');
    CK = b ? { a: b.getAttribute('data-act'), v: b.getAttribute('data-v'), i: b.getAttribute('data-id'), el: b } : null;
    if (CK) CK.t = Date.now();
  },
  true,
);
function picked(b) {
  return b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true';
}
/* 버튼 줄 아래에 있는 것들 */
function under(b) {
  var r = b.parentElement;
  while (r && !r.nextElementSibling && r.parentElement && !r.parentElement.matches('.main, .thread, .side'))
    r = r.parentElement;
  var L = [];
  for (var e = r && r.nextElementSibling; e; e = e.nextElementSibling) if (!e.matches('.bot, .rsz')) L.push(e);
  return L;
}
function chipBefore() {
  if (!CK || Date.now() - CK.t > 400 || !CK.el.isConnected) return null;
  var o = {
    a: CK.a,
    v: CK.v,
    i: CK.i,
    on: picked(CK.el),
    ex: CK.el.getAttribute('aria-expanded'),
    chip: CK.el.hasAttribute('aria-pressed') || CK.el.hasAttribute('aria-selected'),
  };
  if (o.chip && !o.on) o.tx = under(CK.el).map((e) => e.textContent);
  return o;
}
function chipMotion() {
  var o = PREV && PREV.chip;
  if (!o) return;
  CK = null;
  var L = document.querySelectorAll('#app [data-act="' + o.a + '"]'),
    b = null,
    n = 0;
  for (var i = 0; i < L.length; i++) {
    if (picked(L[i])) n++;
    if (L[i].getAttribute('data-v') === o.v && L[i].getAttribute('data-id') === o.i) b = b || L[i];
  }
  if (!b) return;
  if (o.chip && !o.on && n === 1 && picked(b))
    under(b).forEach(function (e, j) {
      if (e.textContent !== o.tx[j]) play(e, 'mv-sw');
    });
  if (o.ex === 'false' && b.getAttribute('aria-expanded') === 'true') play(b.nextElementSibling, 'mv-open');
}
/* 접힌 설명·목록(<details>)을 눌러 펼칠 때 */
document.addEventListener(
  'toggle',
  function (ev) {
    var d = ev.target;
    if (d.tagName === 'DETAILS' && d.open && d._ck && Date.now() - d._ck < 400) play(d, 'mv-det');
  },
  true,
);
document.addEventListener(
  'click',
  function (ev) {
    var s = ev.target.closest && ev.target.closest('summary');
    if (s && s.parentElement) s.parentElement._ck = Date.now();
  },
  true,
);

/* ── 손가락으로 뒤로 밀기 (gesture.js) ──
   backDrag() → 밀기 시작 {move(px), end(넘기기, 속도)} · 밀 곳이 없으면 null
   미는 동안엔 화면을 다시 그리지 않아요(dragging() → render 가 미뤄요) */
var DRAG = null;
function dragging() {
  return !!DRAG;
}
function backBtn() {
  var sh = shell(),
    p = paneEl(sh, sh && sh.getAttribute('data-pane'));
  if (!p) return null;
  var ib = innerBack(p);
  if (ib) {
    if (FORMS.indexOf(ib.getAttribute('data-act')) >= 0 && LAST && TYPED === LAST.main) return null;
    return ib;
  }
  var L = p.querySelectorAll('button.back');
  for (var i = 0; i < L.length; i++) if (seen(L[i])) return L[i];
  return null;
}
/* 뒤로 가면 나올 화면을 밑에 깔아요 */
function layUnder(sh, cur, btn) {
  var act = btn.getAttribute('data-act'),
    live = '';
  if (act === 'tclose' || act === 'calclose') live = S.view ? 'conv' : 'list';
  else if (act === 'back' && !(LAST && LAST.lv >= 2 && HIST.length)) live = 'list';
  if (act === 'back' && LAST && LAST.lv === 2 && !HIST.length) live = ''; /* 프로젝트 ‹ = 프로젝트 페이지 */
  if (live) {
    var el = paneEl(sh, live),
      sc = live === 'list' ? SSC[S.tab] : MSC && LAST && MSC.main === LAST.main ? MSC.sc : null;
    if (el && el !== cur) {
      el.classList.add('gzl');
      scrollsTo(el, sc, true);
      return { el: el, live: true };
    }
  }
  var h = HIST[HIST.length - 1],
    g = null;
  if (h && LAST && h.lv < LAST.lv) {
    g = h.sh.classList.contains('gz') ? h.sh : ghostOf(h.sh, 'conv');
    h.sh = g || h.sh;
  }
  if (!g) {
    g = div('shell gz');
    g.appendChild(div('main'));
  }
  g.classList.remove('gz-o');
  g.classList.add('gz-u');
  sh.appendChild(g);
  scrollsTo(g.firstElementChild, h && h.sc);
  return { el: g.firstElementChild, box: g };
}
function backDrag() {
  /* 앞의 움직임이 덜 끝났는데 또 밀면 → 그건 바로 끝내고 이어서 밀어요 (연달아 뒤로) */
  if (DRAG && DRAG.done) DRAG.done();
  if (TR && TR.done) TR.done();
  if (DRAG || TR) return null;
  var btn = backBtn(),
    sh = shell();
  if (!btn || !sh) return null;
  var p = paneEl(sh, sh.getAttribute('data-pane'));
  if (calm()) {
    /* 동작 줄이기: 따라오지 않고 예전처럼 바로 */
    var c = (DRAG = { redo: null });
    return {
      move: function () {},
      end: function (go) {
        if (DRAG !== c) return;
        DRAG = null;
        if (go) (btn.isConnected ? btn : backBtn() || btn).click();
        if (c.redo) c.redo();
      },
    };
  }
  var d = div('gzd'),
    u = layUnder(sh, p, btn),
    w = window.innerWidth || 1,
    pos = 0;
  sh.classList.add('tr');
  p.classList.add('tr-o');
  sh.appendChild(d);
  holdBot(sh, p, u.el);
  var me = (DRAG = { redo: null });
  function put(x) {
    pos = Math.max(0, Math.min(1, x));
    p.style.transform = X(pos * 100);
    u.el.style.transform = X(-28 * (1 - pos));
    d.style.opacity = 1 - pos;
  }
  put(0);
  function clean() {
    p.style.transform = u.el.style.transform = '';
    p.classList.remove('tr-o');
    u.el.classList.remove('gzl');
    if (u.box) u.box.remove();
    d.remove();
    sh.querySelectorAll(':scope > .gzbot').forEach((e) => e.remove());
    sh.classList.remove('tr');
  }
  return {
    move: function (px) {
      put(px / w);
    },
    /* go = 넘기기 · v = 손가락 속도(px/ms) → 빠르게 밀었으면 빠르게 */
    end: function (go, v) {
      var left = (go ? 1 - pos : pos) * w,
        dur = Math.round(Math.max(120, Math.min(280, left / Math.max(Math.abs(v) || 0, 0.9)))),
        to = go ? 1 : 0,
        L = [
          anim(p, [{ transform: X(pos * 100) }, { transform: X(to * 100) }], dur),
          anim(u.el, [{ transform: X(-28 * (1 - pos)) }, { transform: X(-28 * (1 - to)) }], dur),
          anim(d, [{ opacity: 1 - pos }, { opacity: 1 - to }], dur),
        ];
      me.done = function () {
        if (DRAG !== me) return;
        DRAG = null;
        if (go) {
          SKIP = true;
          try {
            btn.click();
          } finally {
            SKIP = false;
          }
        }
        L.forEach((a) => a && a.cancel());
        clean();
        if (me.redo) me.redo();
      };
      setTimeout(me.done, dur);
    },
  };
}
/* 화면이 넘어가는 중이면 fn 을 다 넘어간 뒤에 부를게요(true) */
function sliding(fn) {
  if (!TR || !TR.g || Date.now() - TR.t0 > DUR[TR.kind] + 200) return false;
  TR.redo = fn;
  return true;
}
/* 미는 동안 그리려던 것 → 손을 떼면 */
function afterDrag(fn) {
  if (DRAG) DRAG.redo = fn;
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

export { beforeRender, screenMotion, backDrag, dragging, afterDrag, sliding, newIn, mark, popStyle, play, calm };
