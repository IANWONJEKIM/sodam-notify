/* 🔒 계정 PIN (4자리) — 한 기기에서 계정을 바꿔 들어갈 때 그 계정 PIN 을 넣어야 열려요
   - 저장: users/{uid}/priv/pin {h: SHA-256(소금:PIN), s: 소금, at} · 본인만 읽고 씀(규칙)
   - 언제 묻나: 계정 바꾸기(나 메뉴·로그인 화면의 '돌아가기'·다른 계정 알림 누르기)로 들어올 때 (sessionStorage sodam_pin_for = 그 칸)
   - 언제 정하나: '다른 계정 추가' 전에 지금 계정 · 새로 추가한 계정은 구글 로그인 바로 뒤 (그래서 이 기기의 계정은 모두 PIN 이 있어요)
   - 5번 틀리면 그 계정은 이 기기에서 로그아웃 → 구글로 다시 로그인 (PIN 을 잊었을 때도 같아요)
   - 한계: 같은 기기 브라우저 안의 보호라서, 개발자 도구를 다룰 줄 아는 사람을 완전히 막지는 못해요(가벼운 잠금) */
import { db, APP_NAME } from './firebase.js';
import { esc } from './util.js';
import { others, accounts, go } from './accounts.js';

var MAXTRY = 5;
function ref(uid) {
  return db.collection('users').doc(uid).collection('priv').doc('pin');
}
function b64(buf) {
  return btoa(String.fromCharCode.apply(null, new Uint8Array(buf)));
}
function hashPin(salt, pin) {
  if (!(window.crypto && crypto.subtle)) return Promise.reject(new Error('nosubtle'));
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin)).then(b64);
}
function getPin(uid) {
  return ref(uid)
    .get()
    .then(function (d) {
      return d.exists ? d.data() : null;
    });
}
function savePin(uid, pin) {
  var a = new Uint8Array(16);
  crypto.getRandomValues(a);
  var s = b64(a);
  return hashPin(s, pin).then(function (h) {
    return ref(uid).set({ h: h, s: s, at: Date.now() });
  });
}
function ss(k, v) {
  try {
    if (v === undefined) return sessionStorage.getItem(k);
    if (v === null) sessionStorage.removeItem(k);
    else sessionStorage.setItem(k, v);
  } catch (e) {}
  return null;
}
/* 계정 바꾸기로 들어갈 때 표시 (accounts.js go) */
function needPinFor(app) {
  ss('sodam_pin_for', app);
}
/* 새 계정 추가: 구글 로그인 뒤 PIN 정하기 */
function needPinSet(app) {
  ss('sodam_pin_set', app);
}
function tries(k, v) {
  var key = 'sodam_pin_try_' + APP_NAME;
  try {
    if (v === undefined) return +(localStorage.getItem(key) || 0);
    if (v === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, String(v));
  } catch (e) {}
  return 0;
}

/* ── 화면: 4칸 + 숫자판 (휴대폰 손가락 크기) ── */
var P = null; /* {mode 'enter'|'set'|'again', buf, first, title, sub, el, done, fail, cancel} */
function padHTML() {
  var dots = '';
  for (var i = 0; i < 4; i++) dots += '<i class="' + (i < P.buf.length ? 'on' : '') + '"></i>';
  var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫']
    .map(function (k) {
      return k
        ? '<button class="pk" data-pin="' + k + '" aria-label="' + (k === '⌫' ? '지우기' : k) + '">' + k + '</button>'
        : '<span></span>';
    })
    .join('');
  return (
    '<div class="pinbox" role="dialog" aria-label="' +
    esc(P.title) +
    '"><h2>' +
    esc(P.title) +
    '</h2>' +
    /* 어느 계정의 PIN 인지 (여럿이 같이 쓰는 PC 에서 헷갈리지 않게 · 원제님 2026-12-03) */
    (P.who ? whoHTML(P.who) : '') +
    '<p class="small muted">' +
    esc(P.sub || '') +
    '</p><div class="pindots" aria-live="polite">' +
    dots +
    '</div><p class="pinerr small">' +
    esc(P.err || '') +
    '</p><div class="pinpad">' +
    keys +
    '</div>' +
    (P.cancel ? '<button class="btn ghost pinx" data-pin="x">' + esc(P.cancelLabel || '취소') + '</button>' : '') +
    (P.alts && P.alts.length
      ? '<div class="pinalts"><p class="small muted">다른 계정으로 들어가기</p>' +
        P.alts
          .map(function (a) {
            return '<button class="pinalt" data-pin-acct="' + esc(a.app) + '">' + whoHTML(a, 1) + '</button>';
          })
          .join('') +
        '</div>'
      : '') +
    '</div>'
  );
}
/* 계정 한 줄: 사진(없으면 첫 글자) · 이름 · Gmail */
function whoHTML(a, sm) {
  var nm = a.name || a.email || '';
  return (
    '<span class="pinwho' +
    (sm ? ' sm' : '') +
    '">' +
    (a.photo
      ? '<img src="' + esc(a.photo) + '" alt="" referrerpolicy="no-referrer">'
      : '<i>' + esc(String(nm).slice(0, 1)) + '</i>') +
    '<span><b>' +
    esc(nm) +
    '</b><small>' +
    esc(a.email || '') +
    '</small></span></span>'
  );
}
function draw() {
  if (!P) return;
  P.el.innerHTML = padHTML();
}
function key(k) {
  if (!P) return;
  if (k === 'x') {
    var c = P.cancel;
    close();
    return c && c();
  }
  if (k === '⌫') P.buf = P.buf.slice(0, -1);
  else if (/^\d$/.test(k) && P.buf.length < 4) P.buf += k;
  P.err = '';
  draw();
  if (P.buf.length === 4) setTimeout(submit, 120);
}
function submit() {
  if (!P || P.busy) return;
  var pin = P.buf;
  if (P.mode === 'set') {
    P.first = pin;
    P.mode = 'again';
    P.buf = '';
    P.sub = '한 번 더 눌러 주세요';
    return draw();
  }
  if (P.mode === 'again') {
    if (pin !== P.first) {
      P.mode = 'set';
      P.buf = '';
      P.err = '두 번 누른 PIN 이 달라요. 처음부터 다시 정해 주세요';
      P.sub = '이 계정으로 바꿔 들어올 때 쓸 4자리';
      return draw();
    }
    P.busy = true;
    return Promise.resolve()
      .then(function () {
        return P.onSet(pin);
      })
      .then(
        function () {
          var d = P.done;
          close();
          d && d();
        },
        function () {
          P.busy = false;
          P.buf = '';
          P.err = '저장하지 못했어요. 다시 눌러 주세요';
          draw();
        },
      );
  }
  P.busy = true;
  Promise.resolve()
    .then(function () {
      return hashPin(P.rec.s, pin);
    })
    .then(function (h) {
      P.busy = false;
      if (h === P.rec.h) {
        tries(0, 0);
        var d = P.done;
        close();
        return d && d();
      }
      var n = tries() + 1;
      tries(0, n);
      P.buf = '';
      if (n >= MAXTRY) {
        var f = P.fail;
        close();
        return f && f();
      }
      P.err = 'PIN 이 맞지 않아요 (' + n + '/' + MAXTRY + ')';
      draw();
    })
    .catch(function () {
      if (!P) return;
      P.busy = false;
      P.buf = '';
      P.err = '이 브라우저에서는 PIN 을 확인할 수 없어요 (https 주소로 열어 주세요)';
      draw();
    });
}
function close() {
  if (P && P.ov) P.el.remove();
  P = null;
}
document.addEventListener(
  'click',
  function (ev) {
    /* 다른 계정 고르기 → 그 계정 PIN 화면으로 */
    var ac = ev.target.closest && ev.target.closest('[data-pin-acct]');
    if (ac && P) {
      ev.stopPropagation();
      var app = ac.getAttribute('data-pin-acct');
      close();
      return go(app);
    }
    var b = ev.target.closest && ev.target.closest('[data-pin]');
    if (!b || !P) return;
    ev.stopPropagation();
    key(b.getAttribute('data-pin'));
  },
  true,
);
/* PIN 창이 떠 있으면 숫자·지우기가 뒤쪽 입력칸으로 가지 않게 (먼저 잡아서 막아요) */
document.addEventListener(
  'keydown',
  function (ev) {
    if (!P) return;
    var dig = /^\d$/.test(ev.key);
    if (dig || ev.key === 'Backspace' || ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
    }
    if (dig) key(ev.key);
    else if (ev.key === 'Backspace') key('⌫');
    else if (ev.key === 'Escape' && P.cancel) key('x');
  },
  true,
);
/* 화면 전체(로그인 문 자리) 또는 위에 뜨는 창으로 */
function open(o, overlay) {
  close();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  var el;
  if (overlay) {
    el = document.createElement('div');
    el.className = 'pinov';
    document.body.appendChild(el);
  } else {
    el = document.getElementById('app');
    el.innerHTML = '';
    var w = document.createElement('div');
    w.className = 'gate';
    el.appendChild(w);
    el = w;
  }
  P = Object.assign({ buf: '', err: '', el: el, ov: !!overlay }, o);
  draw();
}

/* 로그인이 끝난 뒤(시작 전)에 부르는 문: 통과하면 true
   - 계정 바꾸기로 들어왔고 PIN 이 있으면 → 넣기 (5번 틀리면 로그아웃)
   - 새로 추가한 계정이면(또는 계정 바꾸기로 왔는데 PIN 이 없는 예전 계정) → 정하기 */
function pinGate(uid, onFail) {
  var setMe = ss('sodam_pin_set') === APP_NAME,
    forMe = ss('sodam_pin_for') === APP_NAME,
    many = others().length > 0,
    passed = ss('sodam_pin_ok') === APP_NAME;
  /* 이 기기에 계정이 여럿이면, 이 탭에서 아직 PIN 을 통과하지 않은 계정은 늘 물어요 (새 탭·앱 다시 열기 포함) */
  if (!forMe && !setMe && !(many && !passed)) return Promise.resolve(true);
  return getPin(uid).then(function (rec) {
    return new Promise(function (res) {
      var ok = function () {
        ss('sodam_pin_for', null);
        ss('sodam_pin_set', null);
        ss('sodam_pin_ok', APP_NAME);
        res(true);
      };
      /* 계정이 하나뿐이고 바꿔 들어온 것도 아니면(PIN 없는 휴대폰 등) 그냥 */
      if (!rec && !setMe && !forMe) return ok();
      /* PIN 없는 예전 계정에 바꿔 들어오면: 남이 PIN 을 거는 일이 없게 구글 로그인부터 */
      if (!rec && !setMe) {
        onFail && onFail('', true);
        return res(false);
      }
      if (rec && !setMe)
        return open({
          mode: 'enter',
          rec: rec,
          title: '계정 PIN',
          who: accounts().filter(function (a) {
            return a.app === APP_NAME;
          })[0],
          alts: others(),
          sub: '위 계정의 4자리 PIN 을 눌러 주세요',
          done: ok,
          fail: function () {
            ss('sodam_pin_for', null);
            tries(0, 0);
            onFail && onFail('PIN 을 ' + MAXTRY + '번 틀려서 이 기기에서 로그아웃했어요. 구글로 다시 로그인해 주세요');
            res(false);
          },
          cancel: function () {
            onFail && onFail('', true);
            res(false);
          },
          cancelLabel: 'PIN 을 잊었어요 · 다른 계정으로',
        });
      open({
        mode: 'set',
        title: '계정 PIN 정하기',
        sub: '이 기기에 계정이 여러 개예요. 이 계정으로 바꿔 들어올 때 쓸 4자리를 정해 주세요',
        onSet: function (pin) {
          return savePin(uid, pin);
        },
        done: ok,
      });
    });
  });
}
/* 지금 계정에 PIN 이 없으면 정하게 한 뒤 다음으로 (다른 계정 추가 전) · 나 메뉴 'PIN 바꾸기' */
function pinEnsure(uid, force) {
  return getPin(uid).then(function (rec) {
    if (rec && !force) return true;
    return new Promise(function (res) {
      open(
        {
          mode: 'set',
          title: rec ? '계정 PIN 바꾸기' : '먼저 이 계정 PIN 을 정해요',
          sub: rec ? '새 4자리를 눌러 주세요' : '다른 계정을 추가하면 계정을 바꿀 때마다 PIN 을 물어요',
          onSet: function (pin) {
            return savePin(uid, pin);
          },
          done: function () {
            res(true);
          },
          cancel: function () {
            res(false);
          },
        },
        true,
      );
    });
  });
}
export { pinGate, pinEnsure, needPinFor, needPinSet };
