/* 💰 정산 (원제님 2026-12-04) — BOARD 왼쪽 메뉴 '달성 기록' 아래 '정산'.
   예전 정산 아티팩트(기능 전부)를 public/settle.html 로 그대로 옮기고, 아티팩트가 쓰던 window.claude 를 여기서 만들어 줘요:
   · db → Firestore st_{이름} 컬렉션 (규칙: PIN 을 넣은 사람만) · user → 소담 계정
   · mcp: Google Sheets get_values → 서버 settleSheet(허락된 시트만) · Gmail send_message → 서버 settleMail(공용 Gmail)
   · assets(사업자등록증) → st_assets 문서에 나눠 저장 · downloads → 브라우저 내려받기
   PIN 은 관리자가 관리자 탭 → 정산에서 정해요. 맞으면 12시간 열려요(settleok/{uid}). */
import { S } from './state.js';
import { db, fns } from './firebase.js';
import { dataPath } from './store.js';
import { nameOf } from './state.js';
import { render } from './ui/render.js';
import { esc } from './util.js';

var OPEN = { until: 0, sub: null, uid: '' };
var FRAME = null;

function col(n) {
  return db.collection(dataPath('st_' + n));
}
function isOpen() {
  return OPEN.until > Date.now();
}
/* 내 열림 상태 구독 (계정이 바뀌면 다시) */
function watchOpen() {
  if (!S.u || OPEN.uid === S.u.uid) return;
  if (OPEN.sub) OPEN.sub();
  OPEN.uid = S.u.uid;
  OPEN.until = 0;
  OPEN.sub = db
    .collection('settleok')
    .doc(S.u.uid)
    .onSnapshot(
      function (d) {
        var u = (d.exists && d.data().until) || 0,
          was = isOpen();
        OPEN.until = u;
        if (was !== isOpen()) {
          if (!isOpen()) dropFrame();
          render();
        }
        /* 열림 시간(12시간)이 끝나면 그 자리에서 잠가요 */
        clearTimeout(OPEN.t);
        if (isOpen())
          OPEN.t = setTimeout(
            function () {
              dropFrame();
              render();
            },
            Math.min(u - Date.now() + 500, 2147000000),
          );
      },
      function () {},
    );
}

/* ── window.claude 대신 (settle.html 이 열릴 때 부릅니다) ── */
function b64of(buf) {
  var s = '',
    a = new Uint8Array(buf);
  for (var i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
  return btoa(s);
}
function bufOf(b64) {
  var s = atob(b64),
    a = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a;
}
var CH = 700000; /* 문서 하나에 base64 70만 글자 */
var assets = {
  upload: function (file) {
    return file.arrayBuffer().then(function (buf) {
      var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        s = b64of(buf),
        n = Math.ceil(s.length / CH) || 1,
        ref = col('assets').doc(id),
        jobs = [];
      for (var i = 0; i < n; i++)
        jobs.push(
          ref
            .collection('c')
            .doc(String(i))
            .set({ d: s.slice(i * CH, (i + 1) * CH) }),
        );
      return Promise.all(jobs)
        .then(function () {
          return ref.set({ name: file.name, type: file.type, size: file.size, n: n, at: Date.now(), by: S.u.uid });
        })
        .then(function () {
          return { id: id };
        });
    });
  },
  delete: function (id) {
    var ref = col('assets').doc(String(id));
    return ref
      .collection('c')
      .get()
      .then(function (s) {
        return Promise.all(
          s.docs.map(function (d) {
            return d.ref.delete();
          }),
        );
      })
      .then(function () {
        return ref.delete();
      });
  },
};
function blobOf(id) {
  var ref = col('assets').doc(String(id));
  return ref.get().then(function (m) {
    if (!m.exists) throw new Error('없는 파일');
    var x = m.data(),
      jobs = [];
    for (var i = 0; i < (x.n || 1); i++) jobs.push(ref.collection('c').doc(String(i)).get());
    return Promise.all(jobs).then(function (ds) {
      var s = ds
        .map(function (d) {
          return (d.exists && d.data().d) || '';
        })
        .join('');
      return new Blob([bufOf(s)], { type: x.type || 'application/octet-stream' });
    });
  });
}
/* 서버 오류 → 예전 앱이 알아듣는 code */
function errOf(e) {
  var c = (e && e.code) || '';
  if (/failed-precondition/.test(c)) return { code: 'unavailable', message: e.message };
  if (/permission-denied/.test(c)) {
    OPEN.until = 0;
    dropFrame();
    render();
    return { code: 'denied', message: e.message };
  }
  return { code: 'failed', message: (e && e.message) || '' };
}
var mcp = {
  callTool: function (server, tool, args) {
    var name =
      server === 'Google Sheets' && tool === 'get_values'
        ? 'settleSheet'
        : server === 'Gmail' && tool === 'send_message'
          ? 'settleMail'
          : '';
    if (!name) return Promise.reject({ code: 'unavailable' });
    return fns
      .httpsCallable(name, { timeout: 70000 })(args)
      .then(
        function (r) {
          return r.data;
        },
        function (e) {
          throw errOf(e);
        },
      );
  },
};
var NAMES = null;
function names() {
  if (NAMES) return NAMES;
  NAMES = col('names')
    .doc('map')
    .get()
    .then(
      function (d) {
        return (d.exists && d.data().map) || {};
      },
      function () {
        return {};
      },
    );
  return NAMES;
}
var user = {
  isOwner: function () {
    return Promise.resolve(true);
  },
  canEdit: function () {
    return Promise.resolve(true);
  },
  id: function () {
    return Promise.resolve(S.u ? S.u.uid : '');
  },
  /* 받은 기록의 '누가': 소담 계정 이름 → 옮긴 예전 기록은 옮길 때 남긴 이름 */
  profiles: function (ids) {
    return names().then(function (m) {
      var o = {};
      (ids || []).forEach(function (i) {
        var n = S.users && S.users[i] ? nameOf(i) : m[i] || '';
        o[i] = { name: n };
      });
      return o;
    });
  },
};
/* 예전 아티팩트 저장소와 Firestore 의 차이를 여기서 맞춰요
   · 목록 안의 목록(정산 기록의 품목 [[이름,단가,…]]): Firestore 는 못 담아서 {__a:[…]} 로 바꿔 저장하고 읽을 때 되돌려요
   · update: 예전 저장소는 '깊게 합치기'(없는 문서면 실패) → 문서가 있을 때만 set(merge) */
/* 정산 창(iframe)에서 만든 목록·객체는 다른 창의 것이라 Firestore 가 '이상한 객체'로 보고 저장을 거부해요
   → 여기서 이 창의 [] · {} 로 새로 만들어 넘겨요 (v.map 은 정산 창의 목록을 돌려줘서 쓰지 않아요) */
function enc(v) {
  if (Array.isArray(v)) {
    var a = [];
    for (var i = 0; i < v.length; i++) {
      var x = v[i];
      a.push(Array.isArray(x) ? { __a: enc(x) } : x === undefined ? null : enc(x));
    }
    return a;
  }
  if (v && typeof v === 'object') {
    var o = {};
    Object.keys(v).forEach(function (k) {
      if (v[k] !== undefined) o[k] = enc(v[k]);
    });
    return o;
  }
  return v;
}
function dec(v) {
  if (Array.isArray(v)) return v.map(dec);
  if (v && typeof v === 'object') {
    var ks = Object.keys(v);
    if (ks.length === 1 && ks[0] === '__a' && Array.isArray(v.__a)) return dec(v.__a);
    var o = {};
    ks.forEach(function (k) {
      o[k] = dec(v[k]);
    });
    return o;
  }
  return v;
}
function wsnap(s) {
  return {
    id: s.id,
    exists: s.exists,
    data: function () {
      return s.exists ? dec(s.data()) : undefined;
    },
  };
}
function wdoc(ref) {
  return {
    id: ref.id,
    get: function () {
      return ref.get().then(wsnap);
    },
    set: function (o) {
      return ref.set(enc(o));
    },
    update: function (o) {
      return ref.get().then(function (s) {
        if (!s.exists) throw { code: 'not-found' };
        return ref.set(enc(o), { merge: true });
      });
    },
    delete: function () {
      return ref.delete();
    },
    onSnapshot: function (cb, er) {
      return ref.onSnapshot(function (s) {
        cb(wsnap(s));
      }, er);
    },
  };
}
function wcol(q) {
  return {
    orderBy: function (a, b) {
      return wcol(q.orderBy(a, b));
    },
    limit: function (n) {
      return wcol(q.limit(n));
    },
    doc: function (id) {
      return wdoc(q.doc(id));
    },
    get: function () {
      return q.get().then(function (s) {
        return { docs: s.docs.map(wsnap) };
      });
    },
    onSnapshot: function (cb, er) {
      return q.onSnapshot(function (s) {
        cb({ docs: s.docs.map(wsnap) });
      }, er);
    },
  };
}
var fsdb = {
  collection: function (n) {
    return wcol(col(n));
  },
  doc: function (p) {
    var i = String(p).indexOf('/');
    return wdoc(col(p.slice(0, i)).doc(p.slice(i + 1)));
  },
};
window.__settleAPI = function (win) {
  /* 다크 모드도 앱과 같게 */
  try {
    var t = document.documentElement.getAttribute('data-theme');
    if (t) win.document.documentElement.setAttribute('data-theme', t);
  } catch {}
  var downloads = {
    save: function (o) {
      var u = URL.createObjectURL(o.data),
        a = win.document.createElement('a');
      a.href = u;
      a.download = o.filename;
      win.document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        URL.revokeObjectURL(u);
        a.remove();
      }, 4000);
      return Promise.resolve();
    },
  };
  var C = { db: fsdb, user: user, mcp: mcp, assets: assets, downloads: downloads };
  return {
    use: function (k) {
      if (!isOpen()) return Promise.resolve(null);
      return Promise.resolve(C[k] || null);
    },
    blob: blobOf,
  };
};

/* ── 화면: PIN 또는 정산 칸 ── */
function pinHTML() {
  return (
    '<div class="page"><div class="card admpin"><h3>정산 PIN</h3>' +
    '<p class="small muted" style="margin:0">정산은 업체 계좌·정산 금액이 있어서 PIN 4자리를 넣어야 열려요. 한 번 열면 12시간 동안 다시 묻지 않아요.</p>' +
    '<div class="row"><input class="inp" id="st-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="PIN 4자리" aria-label="정산 PIN">' +
    '<button class="btn" data-act="stpin">열기</button></div><p class="small bad" id="st-pin-err" role="alert"></p></div></div>'
  );
}
function settleHTML() {
  watchOpen();
  if (!isOpen()) return pinHTML();
  return '<div class="stslot" id="st-slot"></div>';
}
function lockBtn() {
  return isOpen() ? '<button class="btn sm ghost" data-act="stlock">잠그기</button>' : '';
}
/* 화면을 다시 그릴 때마다: 정산 칸이 있으면 그 자리에 정산 창을 덮어요 (창은 한 번만 만들어 상태를 지켜요) */
function placeSettle() {
  var slot = document.getElementById('st-slot');
  if (!slot || !isOpen()) {
    if (FRAME) FRAME.style.display = 'none';
    return;
  }
  if (!FRAME) {
    FRAME = document.createElement('iframe');
    FRAME.id = 'st-frame';
    FRAME.title = '정산';
    FRAME.src = import.meta.env.BASE_URL + 'settle.html';
    document.body.appendChild(FRAME);
  }
  var r = slot.getBoundingClientRect();
  FRAME.style.display = 'block';
  FRAME.style.left = r.left + 'px';
  FRAME.style.top = r.top + 'px';
  FRAME.style.width = r.width + 'px';
  FRAME.style.height = r.height + 'px';
}
function dropFrame() {
  if (FRAME) {
    FRAME.remove();
    FRAME = null;
  }
}
window.addEventListener('resize', function () {
  placeSettle();
});
function tryPin() {
  var e = document.getElementById('st-pin'),
    err = document.getElementById('st-pin-err'),
    v = e ? e.value.trim() : '';
  if (!/^\d{4}$/.test(v)) {
    if (err) err.textContent = '숫자 4자리를 넣어 주세요';
    return;
  }
  if (e) e.disabled = true;
  fns
    .httpsCallable('settleUnlock')({ pin: v })
    .then(
      function (r) {
        var d = r.data || {};
        if (d.err) {
          if (err) err.textContent = d.err;
          if (e) {
            e.disabled = false;
            e.value = '';
            e.focus();
          }
          return;
        }
        OPEN.until = d.until || Date.now() + 3600e3;
        if (e) e.blur();
        render();
      },
      function (x) {
        if (err) err.textContent = '열지 못했어요 · ' + esc((x && x.message) || '');
        if (e) e.disabled = false;
      },
    );
}
document.addEventListener('click', function (ev) {
  var b = ev.target.closest && ev.target.closest('[data-act="stpin"],[data-act="stlock"]');
  if (!b) return;
  if (b.getAttribute('data-act') === 'stpin') return tryPin();
  /* 잠그기: 서버의 열림도 바로 닫아요 */
  OPEN.until = 0;
  dropFrame();
  render();
  fns
    .httpsCallable('settleUnlock')({ lock: true })
    .catch(function () {});
});
document.addEventListener('keydown', function (ev) {
  if (ev.target && ev.target.id === 'st-pin' && ev.key === 'Enter' && !ev.isComposing) tryPin();
});
document.addEventListener('input', function (ev) {
  if (ev.target && ev.target.id === 'st-pin' && /^\d{4}$/.test(ev.target.value)) tryPin();
});

export { settleHTML, placeSettle, lockBtn };
