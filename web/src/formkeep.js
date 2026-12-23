/* ⌨️ 적던 값 지키기 (원제님 2026-12-23: 입력하는 중에 입력란이 모두 초기화되던 것)
   이 앱은 데이터가 오면 화면을 통째로 다시 그려요 → 입력칸도 새로 만들어져요.
   예전: 손댄 칸을 기억해 두고, 버튼을 하나라도 누르면 기억을 모두 비웠어요
        → 버튼을 누른 뒤(저장 실패 안내·점수 고르기 등) 데이터가 오면 적던 것이 전부 지워졌어요.
   지금: 다시 그리기 바로 전에 '화면에 있는 값'을 그대로 읽어 옮겨요 (따로 기억하지 않음).
   - 데이터가 와서 그릴 때: 손댄 칸은 늘 그대로
   - 버튼을 눌러서 그릴 때: 그 화면이 값을 새로 정하는 때라 새 화면대로 (저장·취소·다른 상품 고르기)
     단, 홈에서 다른 칸(목록·스레드·떠 있는 창)을 눌렀을 땐 그대로
   → 저장한 뒤에도 양식이 남는 '추가' 칸은 저장할 때 스스로 비워야 해요 (e.value = '') */

/* 되살릴까? (테스트 tests/formkeep.test.js)
   click 지금 누른 버튼 때문에 그리는 중 · away 누른 곳이 이 칸과 다른 칸 · acted 적은 뒤에 버튼을 누른 적 있음
   d0·d1 앱이 넣어 준 값(그리기 전·후) */
function keepIt(o) {
  if (o.click) return !!o.away && o.d0 === o.d1;
  /* 적은 뒤 버튼(저장 등)을 눌렀고 앱의 값도 바뀌었으면 새 값이 맞아요 */
  return !(o.acted && o.d0 !== o.d1);
}
var SEQ = 0,
  ACTED = 0,
  WHEN = new WeakMap(),
  TOUCH = new WeakMap(),
  CLICK = null;
/* 누르면 화면에만 표시되는 고르기 버튼 (저장할 때 읽음) */
var LIVE = '[data-act="ppscore"],[data-act="ppconf"]';
function isField(e) {
  return !!(
    e &&
    (e.tagName === 'TEXTAREA' ||
      e.tagName === 'SELECT' ||
      (e.tagName === 'INPUT' && !/^(file|button|submit|hidden)$/.test(e.type)))
  );
}
function paneOf(e) {
  var p = e && e.closest && e.closest('.side, .main, .thread, .ov');
  return !p ? '' : /\bov\b/.test(p.className) ? 'ov' : p.classList[0];
}
function isBox(e) {
  return e.type === 'checkbox' || e.type === 'radio';
}
function defOf(e) {
  if (isBox(e)) return e.defaultChecked;
  if (e.tagName !== 'SELECT') return e.defaultValue;
  var o = [].filter.call(e.options, (x) => x.defaultSelected).pop() || e.options[0];
  return o ? o.value : '';
}
function valOf(e) {
  return isBox(e) ? e.checked : e.value;
}
/* 칸 이름: id, 없으면 data-* 전부 + 클래스 (같은 이름이 여럿이면 몇 번째인지) */
function nameOf(e) {
  if (e.id) return '#' + e.id;
  var s = e.tagName + '.' + e.className;
  [].forEach.call(e.attributes, function (a) {
    if (/^data-/.test(a.name) && a.name !== 'data-act') s += '|' + a.name + '=' + a.value;
  });
  return s;
}
function fields(root) {
  var n = {},
    m = {};
  root.querySelectorAll('input, textarea, select').forEach(function (e) {
    if (!isField(e) || e.hasAttribute('data-own')) return;
    var k = nameOf(e);
    n[k] = (n[k] || 0) + 1;
    m[k + '~' + n[k]] = e;
  });
  return m;
}
function groups(root) {
  var L = [];
  root.querySelectorAll(LIVE).forEach(function (b) {
    if (L.indexOf(b.parentNode) < 0) L.push(b.parentNode);
  });
  return L;
}
/* 다시 그리기 전에 부르면 → 그린 뒤에 부를 함수를 돌려줘요
   skip(e): 다른 곳에서 챙기는 칸 · 돌려준 함수의 ok(칸 이름, pane): 같은 화면인지 · away(이름, pane, click): 버튼으로 그릴 때도 지킬지 */
function snapFields(root, skip) {
  var old = fields(root),
    L = [],
    G = [],
    a = document.activeElement,
    foc = null;
  Object.keys(old).forEach(function (k) {
    var e = old[k];
    if (skip && skip(e)) return;
    if (a === e) {
      foc = { k: k, s: null, t: null };
      try {
        foc.s = e.selectionStart;
        foc.t = e.selectionEnd;
      } catch {}
    }
    var v = valOf(e),
      d = defOf(e);
    if (v !== d) L.push({ k: k, v: v, d: d, w: WHEN.get(e) || 0, p: paneOf(e) });
  });
  var g0 = groups(root);
  g0.forEach(function (g, i) {
    if (!TOUCH.has(g)) return;
    var on = g.querySelector('[aria-pressed="true"]');
    G.push({ i: i, v: on ? on.getAttribute('data-v') : null, p: paneOf(g) });
  });
  return function (ok, away) {
    var now = fields(root),
      click = CLICK;
    var may = function (k, p) {
      return !ok || ok(k, p);
    };
    var aw = function (k, p) {
      return !!(click && away && away(k, p, click.p));
    };
    L.forEach(function (x) {
      var e = now[x.k],
        id = x.k.replace(/~\d+$/, '');
      if (!e || !may(id, x.p)) return;
      if (!keepIt({ click: !!click, away: aw(id, x.p), acted: ACTED > x.w, d0: x.d, d1: defOf(e) })) return;
      if (isBox(e)) e.checked = x.v;
      else if (e.value !== x.v) {
        var was = e.value;
        e.value = x.v;
        /* 고르기 칸에서 그 항목이 없어졌으면 새 화면대로 */
        if (e.tagName === 'SELECT' && e.value !== x.v) e.value = was;
      }
      WHEN.set(e, x.w);
    });
    var g1 = groups(root);
    if (g1.length === g0.length)
      G.forEach(function (x) {
        if (!may('', x.p) || (click && !aw('', x.p))) return;
        TOUCH.set(g1[x.i], 1);
        g1[x.i].querySelectorAll(LIVE).forEach(function (b) {
          b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === x.v));
        });
      });
    /* 데이터가 와서 그릴 땐 커서도 그대로 (휴대폰 키보드가 닫히지 않게) */
    var f = foc && now[foc.k];
    if (f && !click && may(foc.k.replace(/~\d+$/, ''), paneOf(f)) && document.activeElement !== f) {
      QUIET = true;
      f.focus({ preventScroll: true });
      QUIET = false;
      try {
        if (foc.s != null) f.setSelectionRange(foc.s, foc.t);
      } catch {}
    }
  };
}
/* 고르기·날짜·시각 칸을 막 연 때: 다시 그리면 떠 있는 고르기 창이 닫혀요 → 잠깐(8초까지) 미뤄요 */
var FOCAT = 0,
  CHGAT = 0,
  QUIET = false; /* 앱이 커서를 되돌리는 중 (사람이 칸을 연 게 아님) */
function picking(root) {
  var e = document.activeElement;
  return !!(
    !CLICK &&
    e &&
    root &&
    root.contains(e) &&
    (e.tagName === 'SELECT' || /^(date|time|datetime-local|month)$/.test(e.type || '')) &&
    Date.now() - FOCAT < 8000
  );
}
if (typeof document !== 'undefined') {
  var mark = function (el) {
    var c = { p: paneOf(el) };
    CLICK = c;
    ACTED = ++SEQ;
    setTimeout(function () {
      if (CLICK === c) CLICK = null;
    }, 0);
  };
  ['input', 'change'].forEach(function (n) {
    document.addEventListener(
      n,
      function (ev) {
        if (isField(ev.target)) WHEN.set(ev.target, ++SEQ);
        /* 골랐으면 더 기다리지 않아요 */
        if (n === 'change') {
          FOCAT = 0;
          CHGAT = Date.now();
        }
      },
      true,
    );
  });
  document.addEventListener(
    'click',
    function (ev) {
      var t = ev.target,
        b = t.closest && t.closest('[data-act]');
      if (isField(t) && t.tagName !== 'TEXTAREA' && !isBox(t) && Date.now() - CHGAT > 300) FOCAT = Date.now();
      if (!b || isField(t)) return;
      if (b.matches(LIVE)) TOUCH.set(b.parentNode, 1);
      mark(b);
    },
    true,
  );
  document.addEventListener('focusin', function (ev) {
    if (!QUIET && isField(ev.target)) FOCAT = Date.now();
  });
  /* Enter 로 저장·보내기 하는 칸도 버튼과 같이 */
  document.addEventListener(
    'keydown',
    function (ev) {
      if (ev.key === 'Enter' && !ev.isComposing && isField(ev.target) && ev.target.tagName !== 'TEXTAREA')
        mark(ev.target);
    },
    true,
  );
}
/* 스레드를 연 채 원글을 고치면 수정칸이 둘(대화 · 스레드 위) → 어느 쪽에 적어도 같은 글로 (원제님 2026-12-23 재검수) */
function syncEdit(from) {
  var L = [].slice.call(document.querySelectorAll('#eta')),
    s = from || L.filter((e) => e.value !== e.defaultValue)[0];
  if (s)
    L.forEach(function (e) {
      if (e !== s && e.defaultValue === s.defaultValue) e.value = s.value;
    });
}
export { keepIt, snapFields, picking, syncEdit };
