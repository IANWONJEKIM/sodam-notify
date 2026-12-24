/* 🗳 투표 (원제님 2026-12-20, 카카오톡 투표 참고 · 서버 functions/poll.js · 계산 functions/pollrules.js)
   만들기 = 입력창 🗳 버튼 · /투표 → 가운데 창(S.pmk) → 서버 poll {op:'make'}
   카드 = 메시지 poll 칸 · 고르기(S.pvsel, 이 기기에서만) → [투표하기] → 결과 막대 · [다시 투표하기]
   내가 고른 것 = users/{uid}/pollv/{mid} (나만 읽음, S.pv) · 누가 골랐는지 창(S.pvw, 익명이 아니면) */
import { listen } from './listen.js';
import { onActs } from './acts.js';
import { renderOverlay } from './redraw.js';
import { S, nameOf, chan, dm, goneUid, gone, userOfEmail } from './state.js';
import { db, fns } from './firebase.js';
import { esc, toast, errMsg, md, hm } from './util.js';
import { av } from './ui/common.js';
import { renderMsgs, renderThread } from './ui/messages.js';
import { isOpen, MAX_OPT, MAX_Q, MAX_T } from '../../functions/pollrules.js';

/* 상태 (모듈이 서로 물려 있어 처음 쓸 때 만들어요) · pv 내가 고른 것 {mid: [번호]} · pvsel 고르는 중 · pvre 다시 투표하는 중 · pvsee 투표 전에 결과 보기 */
function st() {
  if (!S.pv) S.pv = {};
  if (!S.pvsel) S.pvsel = {};
  if (!S.pvre) S.pvre = {};
  if (!S.pvsee) S.pvsee = {};
}
var BUSY = {},
  JUST = '';

function startPoll() {
  st();
  S.pv = {};
  listen(
    'app:pollv',
    db.collection('users').doc(S.u.uid).collection('pollv').orderBy('at', 'desc').limit(300),
    function (s) {
      var o = {};
      s.forEach(function (d) {
        o[d.id] = d.data().o || [];
      });
      S.pv = o;
      redraw();
    },
    function () {},
  );
}
function redraw() {
  renderMsgs();
  renderThread();
}
function call(data) {
  var v = S.view || {};
  return fns.httpsCallable('poll')(Object.assign({ k: v.k === 'd' ? 'd' : 'c', cid: v.id }, data));
}
function findPoll(mid) {
  var x = (S.msgs || []).filter(function (m) {
    return m.id === mid;
  })[0];
  return x && !x.del && x.poll ? x : null;
}
/* 이 대화 멤버(uid, 퇴사자 빼고) */
function members() {
  var v = S.view;
  if (!v) return [];
  if (v.k === 'd') {
    var d = dm(v.id);
    return ((d && d.m) || []).filter(function (u) {
      return !goneUid(u);
    });
  }
  var c = chan(v.id);
  return ((c && c.mem) || [])
    .filter(function (e) {
      return !gone(e);
    })
    .map(userOfEmail)
    .filter(Boolean);
}
function endTxt(end) {
  return md(end) + ' ' + hm(end);
}

/* ── 채팅 안 카드 ── */
function pollCardHTML(x, rnh) {
  st();
  var p = x.poll,
    mid = x.id,
    open = isOpen(p, Date.now()),
    mine = S.pv[mid] || [],
    voted = mine.length > 0,
    choosing = open && (!voted || S.pvre[mid]) && !S.pvsee[mid],
    sel = S.pvsel[mid] || (S.pvre[mid] ? mine.slice() : []),
    tot = Math.max(
      1,
      Math.max.apply(
        null,
        p.o.map((o) => o.n || 0),
      ),
    ),
    tags = [p.multi ? '복수 선택' : '', p.anon ? '익명' : '', p.add ? '항목 추가 가능' : ''].filter(Boolean),
    ids = ' data-id="' + esc(mid) + '"';
  var h =
    '<div class="pv' +
    (open ? '' : ' done') +
    '"><div class="pvh"><span class="pvi" aria-hidden="true">🗳</span><b>' +
    esc(p.q) +
    '</b>' +
    rnh +
    '</div><div class="pvm">' +
    (open ? '' : '<span class="pvend">마감</span>') +
    esc(tags.join(' · ')) +
    (p.end ? (tags.length ? ' · ' : '') + esc(endTxt(p.end)) + (open ? ' 마감' : '') : '') +
    '</div><div class="pvl">';
  h += p.o
    .map(function (o, i) {
      if (choosing) {
        var on = sel.indexOf(i) >= 0;
        return (
          '<button class="pvo' +
          (p.multi ? ' mul' : '') +
          '" data-act="pvpick" data-v="' +
          i +
          '"' +
          ids +
          ' aria-pressed="' +
          on +
          '"><span class="pvck" aria-hidden="true"></span><span class="pvt">' +
          esc(o.t) +
          '</span></button>'
        );
      }
      var n = o.n || 0,
        me = mine.indexOf(i) >= 0,
        w = Math.round((n / tot) * 100),
        top = n > 0 && n === tot;
      return (
        '<button class="pvr' +
        (me ? ' my' : '') +
        (top ? ' top' : '') +
        (JUST === mid ? ' grow' : '') +
        '"' +
        (p.anon ? ' disabled' : ' data-act="pvwho" data-v="' + i + '"' + ids) +
        ' aria-label="' +
        esc(o.t + ' ' + n + '표' + (me ? ', 내가 고름' : '')) +
        '"><span class="pvbar" style="width:' +
        w +
        '%"></span><span class="pvt">' +
        (me ? '<span class="pvme" aria-hidden="true">✓</span>' : '') +
        esc(o.t) +
        '</span><span class="pvn">' +
        n +
        '</span></button>'
      );
    })
    .join('');
  h += '</div>';
  if (open && p.add)
    h +=
      '<div class="pvadd"><input class="inp" id="pva-' +
      esc(mid) +
      '" maxlength="' +
      MAX_T +
      '" placeholder="항목 추가" enterkeyhint="done" aria-label="항목 추가"><button class="btn sm ghost" data-act="pvadd"' +
      ids +
      '>추가</button></div>';
  var foot = '<span class="pvc">' + (p.n || 0) + '명 참여</span>';
  if (!p.anon) {
    var nv = members().filter(function (u) {
      return !votedBy(p, u);
    }).length;
    if (nv) foot += '<button class="lk" data-act="pvwho" data-v="-1"' + ids + '>미참여자 ' + nv + '명</button>';
  }
  foot += '<span class="sp"></span>';
  if (choosing)
    foot +=
      (S.pvre[mid] ? '<button class="btn sm ghost" data-act="pvcancel"' + ids + '>그대로 두기</button>' : '') +
      (!voted ? '<button class="btn sm ghost" data-act="pvsee"' + ids + '>결과 보기</button>' : '') +
      '<button class="btn sm" data-act="pvvote"' +
      ids +
      (sel.length || (S.pvre[mid] && voted) ? '' : ' disabled') +
      (BUSY[mid] ? ' disabled' : '') +
      '>' +
      (S.pvre[mid] && !sel.length ? '투표 취소' : '투표하기') +
      '</button>';
  else if (open)
    foot += S.pvsee[mid]
      ? '<button class="btn sm" data-act="pvsee"' + ids + '>투표하러 가기</button>'
      : '<button class="btn sm ghost" data-act="pvre"' + ids + '>다시 투표하기</button>';
  h += '<div class="pvf">' + foot + '</div>';
  if (open && p.by === S.u.uid)
    h +=
      '<div class="pvown"><button class="lk" data-act="pvnudge"' +
      ids +
      '>미참여자에게 알림</button><button class="lk" data-act="pvend"' +
      ids +
      (S.pvendc === mid ? ' aria-pressed="true">한 번 더 누르면 종료' : '>투표 종료') +
      '</button></div>';
  return h + '</div>';
}
function votedBy(p, u) {
  var w = p.who || {};
  return Object.keys(w).some(function (k) {
    return (w[k] || []).indexOf(u) >= 0;
  });
}

/* ── 누가 골랐는지 (익명이 아니면) · i = -1 이면 안 한 사람 ── */
function whoHTML() {
  var w = S.pvw,
    x = findPoll(w.mid);
  if (!x || x.poll.anon) return '';
  var p = x.poll,
    row = function (u) {
      return (
        '<div class="rxw-p">' + av(u, 1) + '<span>' + esc(nameOf(u)) + (u === S.u.uid ? ' (나)' : '') + '</span></div>'
      );
    },
    grp = function (t, L) {
      return (
        '<div class="rxw-g"><div class="rxw-e">' +
        esc(t) +
        ' <span class="muted">' +
        L.length +
        '</span></div>' +
        (L.length ? L.map(row).join('') : '<div class="small muted" style="padding:4px 0">아직 없어요</div>') +
        '</div>'
      );
    };
  var nv = members().filter(function (u) {
    return !votedBy(p, u);
  });
  var G = p.o.map(function (o, i) {
    return [i, grp(o.t, (p.who || {})[i] || [])];
  });
  if (w.i >= 0)
    G.sort(function (a, b) {
      return (b[0] === w.i) - (a[0] === w.i);
    });
  var body = G.map((g) => g[1]).join('') + grp('미참여자', nv);
  if (w.i === -1) body = grp('미참여자', nv) + G.map((g) => g[1]).join('');
  return (
    '<div class="ovbg" data-act="pvwclose"></div><div class="sheet rxw" role="dialog" aria-label="투표한 사람"><div class="grab"></div>' +
    '<p class="rxw-h">🗳 ' +
    esc(p.q) +
    '</p><div class="rxw-l">' +
    body +
    '</div><button class="btn ghost sheet-x" data-act="pvwclose">닫기</button></div>'
  );
}

/* ── 만들기 창 ── */
var ENDS = [
  ['', '없음'],
  ['1h', '1시간 뒤'],
  ['18', '오늘 저녁 6시'],
  ['t18', '내일 저녁 6시'],
  ['3d', '3일 뒤'],
  ['x', '직접'],
];
function endOf(k, x) {
  var now = new Date(),
    d = new Date(now);
  if (k === '1h') return now.getTime() + 3600e3;
  if (k === '18' || k === 't18') {
    d.setHours(18, 0, 0, 0);
    if (k === 't18') d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  if (k === '3d') return now.getTime() + 3 * 864e5;
  if (k === 'x') return x ? new Date(x).getTime() || 0 : 0;
  return 0;
}
function openMake() {
  if (!S.view || (S.view.k !== 'c' && S.view.k !== 'd')) return toast('채널이나 DM 에서 만들 수 있어요');
  S.pmk = { q: '', o: ['', ''], multi: false, anon: false, add: false, end: '', x: '', err: '' };
  draw();
  setTimeout(function () {
    var q = document.getElementById('pmk-q');
    if (q) q.focus();
  }, 60);
}
/* 적던 값을 상태로 (다시 그려도 안 지워지게) */
function draw() {
  if (S.pmk) S.pmk.redraw = true;
  renderOverlay();
}
function grab() {
  var m = S.pmk;
  if (!m) return;
  var q = document.getElementById('pmk-q');
  if (q) m.q = q.value;
  m.o = m.o.map(function (v, i) {
    var e = document.getElementById('pmk-o' + i);
    return e ? e.value : v;
  });
  var x = document.getElementById('pmk-x');
  if (x) m.x = x.value;
}
function makeHTML() {
  var m = S.pmk,
    sw = function (k, t, d) {
      return (
        '<button class="pvsw" role="switch" aria-checked="' +
        !!m[k] +
        '" data-act="pmkset" data-v="' +
        k +
        '"><span><b>' +
        t +
        '</b><small>' +
        d +
        '</small></span><i aria-hidden="true"></i></button>'
      );
    };
  return (
    '<div class="ovbg" data-act="pmkclose"></div><div class="dlg pvdlg" role="dialog" aria-label="투표 만들기"><div class="dlg-hd"><h3>🗳 투표 만들기</h3><button class="btn sm ghost" data-act="pmkclose">닫기</button></div><div class="pvform">' +
    '<input class="inp pvq" id="pmk-q" maxlength="' +
    MAX_Q +
    '" placeholder="투표 제목" value="' +
    esc(m.q) +
    '">' +
    '<div class="pvopts">' +
    m.o
      .map(function (v, i) {
        return (
          '<div class="pvoi"><input class="inp" id="pmk-o' +
          i +
          '" maxlength="' +
          MAX_T +
          '" placeholder="항목 ' +
          (i + 1) +
          '" value="' +
          esc(v) +
          '">' +
          (m.o.length > 2
            ? '<button class="btn sm ghost" data-act="pmkdel" data-v="' +
              i +
              '" aria-label="항목 ' +
              (i + 1) +
              ' 삭제">✕</button>'
            : '') +
          '</div>'
        );
      })
      .join('') +
    (m.o.length < MAX_OPT ? '<button class="lk pvmore" data-act="pmkadd">+ 항목 추가</button>' : '') +
    '</div>' +
    sw('multi', '복수 선택', '여러 항목을 선택할 수 있어요') +
    sw('anon', '익명 투표', '누가 무엇을 선택했는지 공개되지 않아요 · 생성 후에는 변경할 수 없어요') +
    sw('add', '참여자 항목 추가', '참여한 사람도 항목을 추가할 수 있어요') +
    '<div class="pvendk"><b>마감</b><div class="chips">' +
    ENDS.filter(function (e) {
      return e[0] !== '18' || new Date().getHours() < 17;
    })
      .map(function (e) {
        return (
          '<button class="chip" data-act="pmkend" data-v="' +
          e[0] +
          '" aria-pressed="' +
          (m.end === e[0]) +
          '">' +
          e[1] +
          '</button>'
        );
      })
      .join('') +
    '</div>' +
    (m.end === 'x' ? '<input class="inp" type="datetime-local" id="pmk-x" value="' + esc(m.x) + '">' : '') +
    '</div><p class="err small" id="pmk-err">' +
    esc(m.err || '') +
    '</p></div><button class="btn" data-act="pmkgo"' +
    (m.busy ? ' disabled>올리는 중…' : '>투표 올리기') +
    '</button></div>'
  );
}
function pollSheetHTML() {
  if (S.pmk) return makeHTML();
  if (S.pvw) return whoHTML();
  return '';
}
function submit() {
  var m = S.pmk;
  grab();
  var o = m.o
    .map(function (v) {
      return v.trim();
    })
    .filter(Boolean);
  m.err = !m.q.trim()
    ? '투표 제목을 입력해 주세요'
    : o.length < 2
      ? '항목을 2개 이상 입력해 주세요'
      : m.end === 'x' && !endOf('x', m.x)
        ? '마감 시각을 선택해 주세요'
        : '';
  if (m.err) return draw();
  m.busy = true;
  draw();
  call({ op: 'make', q: m.q, opts: o, multi: m.multi, anon: m.anon, add: m.add, end: endOf(m.end, m.x) }).then(
    function () {
      S.pmk = null;
      draw();
    },
    function (e) {
      m.busy = false;
      m.err = (e && e.message) || errMsg(e);
      draw();
    },
  );
}

/* ── 동작 ── */
function pollActs(a, b, id, v) {
  st();
  if (a === 'pollnew') return (openMake(), true);
  if (a === 'pmkclose') return ((S.pmk = null), renderOverlay(), true);
  if (/^pmk/.test(a) && !S.pmk) return true;
  if (a === 'pmkset') {
    grab();
    S.pmk[v] = !S.pmk[v];
    draw();
    return true;
  }
  if (a === 'pmkadd' || a === 'pmkdel') {
    grab();
    if (a === 'pmkadd') S.pmk.o.push('');
    else S.pmk.o.splice(+v, 1);
    draw();
    if (a === 'pmkadd')
      setTimeout(function () {
        var e = document.getElementById('pmk-o' + (S.pmk.o.length - 1));
        if (e) e.focus();
      }, 30);
    return true;
  }
  if (a === 'pmkend') {
    grab();
    S.pmk.end = v;
    draw();
    return true;
  }
  if (a === 'pmkgo') return (S.pmk.busy || submit(), true);
  if (a === 'pvwclose') return ((S.pvw = null), renderOverlay(), true);
  if (a === 'pvwho') {
    S.pvw = { mid: id, i: +v };
    renderOverlay();
    return true;
  }
  var x = id && findPoll(id);
  if (!/^pv/.test(a)) return false;
  if (!x) return true;
  var p = x.poll;
  if (a === 'pvpick') {
    var i = +v,
      cur = S.pvsel[id] || (S.pvre[id] ? (S.pv[id] || []).slice() : []);
    if (p.multi) cur = cur.indexOf(i) >= 0 ? cur.filter((k) => k !== i) : cur.concat([i]);
    else cur = cur[0] === i ? [] : [i];
    S.pvsel[id] = cur;
    redraw();
    return true;
  }
  if (a === 'pvsee') {
    S.pvsee[id] = !S.pvsee[id];
    redraw();
    return true;
  }
  if (a === 'pvre' || a === 'pvcancel') {
    S.pvre[id] = a === 'pvre';
    delete S.pvsel[id];
    redraw();
    return true;
  }
  if (a === 'pvvote') {
    var sel = S.pvsel[id] || (S.pvre[id] ? (S.pv[id] || []).slice() : []);
    BUSY[id] = 1;
    redraw();
    call({ op: 'vote', mid: id, sel: sel }).then(
      function (r) {
        delete BUSY[id];
        delete S.pvsel[id];
        S.pvre[id] = false;
        S.pv[id] = (r.data && r.data.o) || sel;
        JUST = id;
        redraw();
        setTimeout(function () {
          if (JUST === id) JUST = '';
        }, 600);
      },
      function (e) {
        delete BUSY[id];
        redraw();
        toast((e && e.message) || errMsg(e));
      },
    );
    return true;
  }
  if (a === 'pvadd') {
    var inp = document.getElementById('pva-' + id),
      t = inp ? inp.value.trim() : '';
    if (!t) return (inp && inp.focus(), true);
    inp.disabled = true;
    call({ op: 'add', mid: id, t: t }).then(
      function () {
        var i2 = document.getElementById('pva-' + id);
        if (i2) i2.value = '';
        toast('항목을 추가했어요');
      },
      function (e) {
        inp.disabled = false;
        toast((e && e.message) || errMsg(e));
      },
    );
    return true;
  }
  if (a === 'pvnudge') {
    call({ op: 'nudge', mid: id }).then(
      function (r) {
        var n = (r.data && r.data.n) || 0;
        toast(n ? '🔔 아직 안 한 ' + n + '명에게 알렸어요' : '모두 투표했어요');
      },
      function (e) {
        toast((e && e.message) || errMsg(e));
      },
    );
    return true;
  }
  if (a === 'pvend') {
    if (S.pvendc !== id) {
      S.pvendc = id;
      redraw();
      return true;
    }
    S.pvendc = '';
    call({ op: 'end', mid: id }).then(
      function () {
        toast('🗳 투표를 종료했어요');
      },
      function (e) {
        toast((e && e.message) || errMsg(e));
      },
    );
    return true;
  }
  return true;
}
/* 항목 추가 칸에서 Enter */
document.addEventListener('keydown', function (ev) {
  var t = ev.target;
  if (ev.key !== 'Enter' || ev.isComposing || !t || !t.id || t.id.indexOf('pva-') !== 0) return;
  ev.preventDefault();
  var b = t.parentNode.querySelector('[data-act="pvadd"]');
  if (b) b.click();
});

onActs('poll', 120, pollActs);
export { startPoll, pollCardHTML, pollSheetHTML };
