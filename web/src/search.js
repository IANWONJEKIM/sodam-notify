/* 검색 · 빠른 이동(Ctrl/⌘+K)
   Firestore엔 글자 검색이 없어서, 내가 들어간 대화마다 최근 메시지 500개를 한 번 불러와
   이 기기 안에서 찾아요 (5분 동안 다시 안 불러요). 메시지가 아주 많아지면 색인 방식으로 바꿔요.
   스레드 답글도 찾아요(답글이 달린 글만 이어서 읽음) · '더 예전 메시지에서 찾기' = 대화마다 1,000개씩 더 예전으로, 맨 처음까지 (원제님 2026-12-24)
   SR.data[대화] {at, k, id, msgs(찾을 글·답글, 답글은 th=원래 글 id), cur(다음에 이어 읽을 자리), end(처음까지 다 읽음), from(여기까지 읽음 ms), rp{원래 글 id: 마지막 답글 시각}} */
import { onActs } from './acts.js';
import { ic } from './ui/icons.js';
import { db } from './firebase.js';
import { esc, ms, hm, dayLabel } from './util.js';
import { nameOf, chan, dm, dmName, joined, vis, S } from './state.js';
import { av } from './ui/common.js';

var LIMIT = 500,
  MORE = 1000;
var SR = { data: {}, busy: 0, total: 0 };
/* 검색할 대화: 들어간 채널·프로젝트 + 글이 있는 DM */
function convs() {
  var L = [];
  S.channels.forEach(function (c) {
    if (vis(c) && joined(c)) L.push({ k: 'c', id: c.id, key: 'c_' + c.id });
  });
  S.dms.forEach(function (d) {
    if (d.lastAt) L.push({ k: 'd', id: d.id, key: 'd_' + d.id });
  });
  return L;
}
function convName(k, id) {
  if (k === 'c') {
    var c = chan(id);
    return c ? (c.kind === 'proj' ? '▦ ' : c.priv ? '🔒 ' : '# ') + c.name : '';
  }
  var d = dm(id);
  return d ? '💬 ' + dmName(d) : 'DM';
}
/* 한 번에 8개씩만 물어봐요 (답글이 달린 글이 많아도 몰리지 않게) */
function pool(L, fn) {
  var i = 0,
    next = function () {
      return i < L.length ? fn(L[i++]).then(next, next) : Promise.resolve();
    };
  return Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map(next));
}
function ref(x) {
  return db
    .collection(x.k === 'c' ? 'channels' : 'dms')
    .doc(x.id)
    .collection('msgs');
}
/* 한 쪽을 읽어 합쳐요: older 면 이어서 더 예전 것, 아니면 최근 것(이미 읽어 둔 예전 것은 그대로) */
function page(x, older) {
  var c = SR.data[x.key],
    n = older ? MORE : LIMIT,
    q = ref(x).orderBy('at', 'desc').limit(n);
  if (older && c && c.cur) q = q.startAfter(c.cur);
  return q.get().then(function (s) {
    var D = s.docs,
      raw = D.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      }),
      last = D[D.length - 1],
      low = last ? ms(last.data().at) : 0,
      end = D.length < n,
      keep = c ? c.msgs : [];
    if (!older) keep = end ? [] : keep.filter((m) => ms(m.rootAt || m.at) < low);
    var nw = {
      at: older && c ? c.at : Date.now(),
      k: x.k,
      id: x.id,
      msgs: keep.concat(raw.filter((o) => !o.del)),
      /* 최근 것만 다시 읽었을 땐, 더 예전까지 읽어 둔 자리를 지켜요 */
      cur: older || !c || !c.cur ? last || (c && c.cur) : c.cur,
      end: older || !c || !c.cur ? end : c.end,
      from: older || !c || !c.cur ? low || (c && c.from) || 0 : c.from,
      rp: Object.assign({}, c && c.rp),
    };
    SR.data[x.key] = nw;
    /* 답글: 답글이 달린 글만 · 그대로인 스레드는 다시 안 읽어요 */
    var R = raw.filter((o) => o.rc > 0);
    return pool(R, function (o) {
      var was = ((c && c.msgs) || []).filter((m) => m.th === o.id),
        la = ms(o.lastReplyAt);
      if (nw.rp[o.id] && nw.rp[o.id] === la && was.length) {
        nw.msgs = nw.msgs.filter((m) => m.th !== o.id).concat(was);
        return Promise.resolve();
      }
      return ref(x)
        .doc(o.id)
        .collection('replies')
        .get()
        .then(function (rs) {
          nw.msgs = nw.msgs
            .filter((m) => m.th !== o.id)
            .concat(
              rs.docs
                .map((d) => Object.assign({}, d.data(), { id: d.id, th: o.id, rootAt: o.at }))
                .filter((m) => !m.del),
            );
          nw.rp[o.id] = la;
        });
    });
  });
}
function run(L, older, onDone) {
  SR.busy += L.length;
  SR.total = older ? L.length : convs().length;
  SR.older = older;
  L.forEach(function (x) {
    page(x, older)
      .catch(function () {
        /* 못 읽었으면 다음에 다시 (읽어 둔 것은 그대로) */
        if (!SR.data[x.key]) SR.data[x.key] = { at: Date.now(), k: x.k, id: x.id, msgs: [], end: true, rp: {} };
        else SR.err = true;
      })
      .then(function () {
        SR.busy--;
        onDone();
      });
  });
}
/* 필요한 대화만 불러와요 (한 번 불러오면 5분 동안 그대로) */
function load(onDone) {
  var L = convs().filter(function (x) {
    var c = SR.data[x.key];
    return !c || Date.now() - c.at > 5 * 6e4;
  });
  if (!L.length || SR.busy) return;
  run(L, false, onDone);
}
/* 아직 처음까지 안 읽은 대화 (대화를 골랐으면 그것만) */
function olderL() {
  var f = S.srch || {};
  return convs().filter(function (x) {
    var c = SR.data[x.key];
    return c && !c.end && (!f.cv || f.cv === x.key);
  });
}
function loadOlder(onDone) {
  var L = olderL();
  if (!L.length || SR.busy) return;
  SR.err = false;
  run(L, true, onDone);
  onDone();
}
/* 맨 아래 한 줄: 어디까지 찾았는지 + 더 찾기 */
function footHTML() {
  if (SR.busy) return '';
  var L = olderL();
  if (!L.length) return '<p class="small muted srhint">처음 메시지부터 스레드 답글까지 모두 찾았어요.</p>';
  var from = Math.max.apply(
      null,
      L.map((x) => SR.data[x.key].from || 0),
    ),
    d = new Date(from);
  return (
    '<div class="srmore"><button class="btn ghost" data-act="srold">더 예전 메시지에서 찾기</button><p class="small muted">' +
    (SR.err
      ? '일부를 불러오지 못했어요 · 다시 눌러 주세요'
      : from
        ? d.getFullYear() +
          '년 ' +
          (d.getMonth() + 1) +
          '월 ' +
          d.getDate() +
          '일 뒤 메시지는 모두 찾았어요 (스레드 답글 포함)'
        : '최근 메시지를 찾았어요') +
    '</p></div>'
  );
}
function since(p) {
  var d = new Date();
  if (p === 'today') return d.setHours(0, 0, 0, 0);
  if (p === '7') return Date.now() - 7 * 864e5;
  if (p === '30') return Date.now() - 30 * 864e5;
  return 0;
}
/* 찾은 글자를 밝게 (글자는 먼저 esc) */
function mark(text, q) {
  var t = String(text || '').replace(/\s+/g, ' '),
    i = q ? t.toLowerCase().indexOf(q) : -1,
    a = Math.max(0, i - 40),
    s = (a > 0 ? '…' : '') + t.slice(a, a + 160) + (t.length > a + 160 ? '…' : '');
  if (!q) return esc(s);
  var lo = s.toLowerCase(),
    out = '',
    p = 0,
    j;
  while ((j = lo.indexOf(q, p)) >= 0) {
    out += esc(s.slice(p, j)) + '<mark>' + esc(s.slice(j, j + q.length)) + '</mark>';
    p = j + q.length;
  }
  return out + esc(s.slice(p));
}
/* 검색 결과 (목록 부분만: 입력칸은 그대로 두고 바꿔요) */
function resultsHTML() {
  var f = S.srch || {},
    q = String(f.q || '')
      .trim()
      .toLowerCase(),
    h = '';
  if (!q && !f.from && !f.cv)
    return '<p class="muted srhint">찾을 말을 적어 보세요. 보낸 사람·채널·기간으로 좁힐 수도 있어요.</p>';
  /* 채널 · 사람 (글자만 있을 때) */
  if (q && !f.from && !f.cv) {
    var CH = S.channels.filter(function (c) {
        return vis(c) && (!c.priv || joined(c)) && String(c.name).toLowerCase().indexOf(q) >= 0;
      }),
      PP = Object.keys(S.users).filter(function (u) {
        return nameOf(u).toLowerCase().indexOf(q) >= 0;
      });
    if (CH.length)
      h +=
        '<h4 class="srh">채널</h4><div class="srl">' +
        CH.slice(0, 6)
          .map(function (c) {
            return (
              '<button class="srr" data-act="open" data-k="c" data-id="' +
              esc(c.id) +
              '"><span class="srn">' +
              esc(convName('c', c.id)) +
              '</span><span class="small muted">' +
              esc(c.topic || '') +
              '</span></button>'
            );
          })
          .join('') +
        '</div>';
    if (PP.length)
      h +=
        '<h4 class="srh">사람</h4><div class="srl">' +
        PP.slice(0, 6)
          .map(function (u) {
            return (
              '<button class="srr row" data-act="prof" data-v="' +
              esc(u) +
              '">' +
              av(u, 1) +
              '<span class="srn">' +
              esc(nameOf(u)) +
              '</span></button>'
            );
          })
          .join('') +
        '</div>';
  }
  /* 메시지 */
  var t0 = since(f.per),
    R = [],
    /* 지금 계정이 볼 수 있는 대화만 (캐시에 남은 다른 계정·나간 채널 글은 빼요) */
    now = {};
  convs().forEach(function (x) {
    now[x.key] = 1;
  });
  Object.keys(SR.data).forEach(function (key) {
    var c = SR.data[key];
    if (!now[key]) return;
    if (f.cv && f.cv !== key) return;
    c.msgs.forEach(function (m) {
      if (f.from && m.uid !== f.from) return;
      if (t0 && ms(m.at) < t0) return;
      var txt = (m.text || '') + (m.fwd ? ' ' + (m.fwd.text || '') : '');
      if (q && txt.toLowerCase().indexOf(q) < 0) return;
      R.push({ c: c, m: m, txt: txt });
    });
  });
  R.sort(function (a, b) {
    return ms(b.m.at) - ms(a.m.at);
  });
  h +=
    '<h4 class="srh">메시지 ' +
    (R.length > 100 ? '100+' : R.length) +
    '개' +
    (SR.busy
      ? ' <span class="muted small">· ' +
        (SR.older ? '더 예전 것을 찾는 중' : '불러오는 중') +
        '… (' +
        (SR.total - SR.busy) +
        '/' +
        SR.total +
        ')</span>'
      : '') +
    '</h4>';
  if (!R.length && !SR.busy) h += '<p class="muted srhint">찾는 메시지가 없어요.</p>';
  h +=
    '<div class="srl">' +
    R.slice(0, 100)
      .map(function (x) {
        return (
          '<button class="srr srm" data-act="gomsg" data-v="' +
          esc([x.c.k, x.c.id, x.m.th || x.m.id, x.m.th ? x.m.id : ''].join('/')) +
          '">' +
          av(x.m.uid, 1) +
          '<span class="srb"><span class="srt"><b>' +
          esc(nameOf(x.m.uid)) +
          '</b> <span class="muted small">' +
          esc(convName(x.c.k, x.c.id)) +
          (x.m.th ? ' · 답글' : '') +
          ' · ' +
          esc(dayLabel(x.m.at)) +
          ' ' +
          hm(x.m.at) +
          '</span></span><span class="srx">' +
          mark(x.txt, q) +
          '</span></span></button>'
        );
      })
      .join('') +
    '</div>' +
    (R.length > 100
      ? '<p class="small muted srhint">가장 최근 100개만 보여요. 보낸 사람·기간으로 좁혀 보세요.</p>'
      : '') +
    footHTML();
  return h;
}
function searchHTML() {
  var f = S.srch || (S.srch = { q: '', from: '', cv: '', per: '' }),
    people = Object.keys(S.users).sort(function (a, b) {
      return nameOf(a).localeCompare(nameOf(b), 'ko');
    });
  return (
    '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>🔍 검색</h2></div><div class="page srp">' +
    '<input class="inp" id="sq" type="search" placeholder="메시지·사람·채널 찾기" autocomplete="off" value="' +
    esc(f.q) +
    '"><div class="row srf"><select class="inp" id="sq-from" aria-label="보낸 사람"><option value="">보낸 사람: 모두</option>' +
    people
      .map(function (u) {
        return (
          '<option value="' + esc(u) + '"' + (f.from === u ? ' selected' : '') + '>' + esc(nameOf(u)) + '</option>'
        );
      })
      .join('') +
    '</select><select class="inp" id="sq-cv" aria-label="대화"><option value="">대화: 모두</option>' +
    convs()
      .map(function (x) {
        return (
          '<option value="' +
          esc(x.key) +
          '"' +
          (f.cv === x.key ? ' selected' : '') +
          '>' +
          esc(convName(x.k, x.id)) +
          '</option>'
        );
      })
      .join('') +
    '</select></div><div class="chips">' +
    [
      ['', '전체 기간'],
      ['today', '오늘'],
      ['7', '7일'],
      ['30', '30일'],
    ]
      .map(function (p) {
        return (
          '<button class="chip" data-act="sqper" data-v="' +
          p[0] +
          '" aria-pressed="' +
          (f.per === p[0]) +
          '">' +
          p[1] +
          '</button>'
        );
      })
      .join('') +
    '</div><div id="sq-res">' +
    resultsHTML() +
    '</div></div>'
  );
}
function refreshResults() {
  var r = document.getElementById('sq-res');
  if (r) r.innerHTML = resultsHTML();
}

/* ── 빠른 이동 (Ctrl/⌘+K): 채널 · DM · 사람 ── */
function qsList() {
  var q = String((S.qs && S.qs.q) || '')
      .trim()
      .toLowerCase(),
    L = [];
  convs().forEach(function (x) {
    L.push({ t: 'cv', k: x.k, id: x.id, name: convName(x.k, x.id) });
  });
  Object.keys(S.users).forEach(function (u) {
    if (u !== S.u.uid) L.push({ t: 'p', id: u, name: '👤 ' + nameOf(u) });
  });
  if (q)
    L = L.filter(function (x) {
      return x.name.toLowerCase().indexOf(q) >= 0;
    });
  return L.slice(0, 12);
}
function qsListHTML() {
  var L = qsList(),
    sel = Math.min((S.qs && S.qs.sel) || 0, Math.max(0, L.length - 1));
  if (!L.length) return '<p class="muted small" style="margin:8px">찾는 곳이 없어요.</p>';
  return L.map(function (x, i) {
    return (
      '<button class="qsr' +
      (i === sel ? ' on' : '') +
      '" data-act="qsgo" data-v="' +
      i +
      '">' +
      (x.t === 'p' ? av(x.id, 1) : '') +
      '<span>' +
      esc(x.name) +
      '</span></button>'
    );
  }).join('');
}
function qsHTML() {
  return (
    '<div class="ovbg" data-act="ovclose"></div><div class="dlg qs" role="dialog" aria-label="빠른 이동"><input class="inp" id="qs-q" placeholder="어디로 갈까요? 채널·DM·사람 이름" autocomplete="off" value="' +
    esc(S.qs.q || '') +
    '"><div class="qsl" id="qs-l">' +
    qsListHTML() +
    '</div><p class="small muted" style="margin:0">↑↓ 고르기 · Enter 열기 · Esc 닫기</p></div>'
  );
}

onActs('srold', 45, function (a) {
  if (a !== 'srold') return;
  loadOlder(refreshResults);
  return true;
});
export { load, searchHTML, refreshResults, qsHTML, qsListHTML, qsList };
