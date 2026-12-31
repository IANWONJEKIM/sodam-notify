/* 📅 캘린더 공통 (검수 3단계 2026-12-20, cal.js 에서 나눔): 상태 C · 데이터 듣기 · 근무·휴무·연차 계산 · 저장 도우미 */
import { on as featOn } from './feat.js';
import { listen, unlistenAll } from './listen.js';
import { db, firebase, FV } from './firebase.js';
import { esc, toast, errMsg, dk, pk, today, WD, addD } from './util.js';
import { onDayOf as pjDays } from './ui/pjviews.js';
import { S, UN, isAdmin, chan, joined } from './state.js';
import { dref, dcol } from './store.js';
import { render, renderOverlay } from './redraw.js';
import { onDayOf, dayIds, byRank, crewFor, twins } from '../../functions/calrules.js';
import { TYPES_DEF, renameShifts } from '../../functions/attrules.js';
import { LT, lvOn, lvBal } from '../../functions/leaverules.js';
import { brkRule, brkAssign, brkNext } from '../../functions/brkrules.js';
import { HOLI } from '../../functions/holidays.js';
import { weDay } from '../../functions/offrules.js';
var HOL = HOLI; /* 공휴일 = functions/holidays.js 한 곳 */
var VIS_DEF = { shift: true, offs: true, ev: true, mine: true, gc: true, pj: true, pjAll: false };
var VIS_L = [
  ['shift', '근무'],
  ['offs', '휴무'] /* 모두의 휴무·반차·Early Off (원제님 2026-12-29) */,
  ['ev', '매장 일정'],
  ['mine', '내 일정'],
  ['pj', '프로젝트'],
];
/* 프로젝트 업무 (원제님 2026-12-17, 플로우 캘린더처럼): 시작일~마감일 막대 · 프로젝트마다 색 · [내 담당 | 전체] */
var PJC = ['#7c4dcc', '#d9822b', '#1f8a9e', '#c2477a', '#5a8f29', '#b8860b', '#3b6fd0', '#a0522d'];
function pjList() {
  return (S.channels || [])
    .filter((c) => c.kind === 'proj' && joined(c) && c.done !== true)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}
function pjCol(cid) {
  var i = pjList().findIndex((c) => c.id === cid);
  return PJC[(i < 0 ? 0 : i) % PJC.length];
}
/* 그날 걸친 업무 (완료 포함 · 완료는 흐리게) · 프로젝트 화면과 같은 계산 (ui/pjviews.js) */
var PJM = { key: '', fn: null };
function pjOn(k, V) {
  /* 다시 그릴 때마다 한 번만 모아요 */
  var key = (V.pjAll ? 1 : 0) + '|' + C.pver;
  if (PJM.key !== key) {
    var L = [];
    Object.keys(C.pall || {}).forEach(function (cid) {
      if (!chan(cid) || chan(cid).done) return;
      (C.pall[cid] || []).forEach(function (t) {
        if (!V.pjAll && (t.who || []).indexOf(S.email) < 0) return;
        L.push(t);
      });
    });
    PJM = { key: key, fn: pjDays(L) };
  }
  return PJM.fn(k);
}
function pjScope(V) {
  return V.pj
    ? '<div class="cvpj" role="group" aria-label="프로젝트 업무 범위"><button class="chip" data-act="calpjall" data-v="0" aria-pressed="' +
        !V.pjAll +
        '">내 담당</button><button class="chip" data-act="calpjall" data-v="1" aria-pressed="' +
        !!V.pjAll +
        '">전체</button></div>'
    : '';
}
/* 구글 캘린더를 가져오면 보기 체크에 한 줄 더 */
function visL() {
  var L = VIS_L.filter((x) => (x[0] !== 'pj' || featOn('proj')) && (x[0] !== 'offs' || featOn('leave')));
  return C.gc && C.gc.list ? L.concat([['gc', '구글 캘린더']]) : L;
}
var ALARMS = [
  [0, '알림 없음'],
  [10, '10분 전'],
  [60, '1시간 전'],
  [1440, '하루 전'],
];

/* ── 날짜 ── */
function longDay(k) {
  var d = pk(k);
  return d.getMonth() + 1 + '월 ' + d.getDate() + '일 (' + WD[d.getDay()] + ')';
}
function ymAdd(ym, n) {
  var d = pk(ym + '-01');
  d.setMonth(d.getMonth() + n);
  return dk(d).slice(0, 7);
}
/* 일정 시각은 24시간 '14:00' (원제님 2026-12-11, 예전 '오후 2') */
function hm24(t) {
  if (!t) return '';
  var p = String(t).split(':');
  return (p[0].length < 2 ? '0' : '') + p[0] + ':' + (p[1] || '00');
}

/* ── 데이터 듣기 ── */
var C = {}; /* 캘린더 상태 (S를 불러올 때 쓰지 않아요: 시작 순서 문제) */
var ON = false,
  MUN = {};
var PJS = {}; /* 듣고 있는 프로젝트 업무 */
function startCal() {
  loadProj();
  if (ON) return;
  ON = true;
  /* 로그아웃·계정 바꿀 때 구독을 끊고 처음부터 */
  UN.push(function () {
    unlistenAll('cal:');
    ON = false;
    MUN = {};
    PJS = {};
  });
  C.crew = [];
  C.cfg = {};
  C.ev = [];
  C.sh = {};
  C.off = [];
  C.mine = [];
  C.gc = null;
  C.todo = [];
  C.ptask = {};
  C.pall = {};
  C.ym = C.ym || today().slice(0, 7);
  C.mode = C.mode === 'crew' ? 'crew' : 'month';
  C.wk = C.wk || weekStart(today());
  var soon = function () {
    if ((S.view && (S.view.k === 'cal' || S.view.k === 'todo')) || S.tab === 'admin') render();
  };
  listen(
    'cal:cal/crew',
    dref('cal/crew'),
    function (d) {
      C.crew = ((d.exists && d.data().list) || []).slice();
      soon();
    },
    noop,
  );
  listen(
    'cal:cal/cfg',
    dref('cal/cfg'),
    function (d) {
      C.cfg = (d.exists && d.data()) || {};
      soon();
    },
    noop,
  );
  listen(
    'cal:cal/events',
    dref('cal/events'),
    function (d) {
      C.ev = ((d.exists && d.data().list) || []).slice();
      soon();
    },
    noop,
  );
  /* 매장 휴무일(정기 휴무 요일·임시 공휴일 = BOARD → KPI 설정) — 근무 배치에 표시 (원제님 2026-12-28) */
  C.bcfg = null;
  if (isAdmin())
    listen(
      'cal:board/cfg',
      dref('board/cfg'),
      function (d) {
        C.bcfg = (d.exists && d.data()) || {};
        soon();
      },
      noop,
    );
  /* 연차·월차 (원제님 2026-12-14): 설정 + 사람별 개수(hr.lv · 관리자는 모두, 직원은 내 것) */
  listen(
    'cal:leave/cfg',
    dref('leave/cfg'),
    function (d) {
      C.lvc = (d.exists && d.data()) || {};
      soon();
    },
    noop,
  );
  listen(
    'cal:hr',
    isAdmin() ? dcol('hr') : dref('hr/' + S.email),
    function (s) {
      C.hr = {};
      (s.docs || (s.exists ? [s] : [])).forEach(function (d) {
        C.hr[d.id] = d.data();
      });
      soon();
    },
    noop,
  );
  /* 연차는 1월 1일부터 세서 올해 1월 1일부터 (3달 전이 더 이르면 그때부터) */
  var offFrom = ymAdd(today().slice(0, 7), -3) + '-01',
    jan1 = today().slice(0, 4) + '-01-01';
  listen(
    'cal:offreq',
    dcol('offreq').where('date', '>=', jan1 < offFrom ? jan1 : offFrom),
    function (s) {
      C.off = s.docs.map(function (x) {
        var o = x.data();
        o.id = x.id;
        return o;
      });
      soon();
    },
    noop,
  );
  var me = db.collection('users').doc(S.u.uid);
  listen(
    'cal:cal',
    me.collection('cal'),
    function (s) {
      C.mine = s.docs.map(function (x) {
        var o = x.data();
        o.id = x.id;
        return o;
      });
      soon();
    },
    noop,
  );
  /* 구글 캘린더에서 가져온 내 일정 (서버가 30분마다, 나만 봐요) */
  listen(
    'cal:priv',
    me.collection('priv').doc('gcalev'),
    function (d) {
      C.gc = d.exists ? d.data() : null;
      soon();
      if (S.gcal) renderOverlay();
    },
    noop,
  );
  listen(
    'cal:todo',
    me.collection('todo'),
    function (s) {
      C.todo = s.docs.map(function (x) {
        var o = x.data();
        o.id = x.id;
        return o;
      });
      soon();
    },
    noop,
  );
  loadProj();
}
function noop() {}
function watchMonth(ym) {
  [ymAdd(ym, -1), ym, ymAdd(ym, 1)].forEach(function (m) {
    if (MUN[m]) return;
    MUN[m] = 1;
    listen(
      'cal:shifts:' + m,
      dref('shifts/' + m),
      function (d) {
        C.sh[m] = (d.exists && d.data().d) || {};
        if ((S.view && S.view.k === 'cal') || S.tab === 'admin') render();
      },
      noop,
    );
  });
}
/* 참여한 프로젝트 업무 전부 듣기 (캘린더 '프로젝트' · To Do List 내 프로젝트 업무) */
function loadProj() {
  (S.channels || [])
    .filter(function (c) {
      /* 완료된 프로젝트(읽기 전용)의 업무는 빼요 — 고칠 수 없는데 마감 지남으로 남아서 (원제님 2026-12-11 검수 C3) */
      return c.kind === 'proj' && joined(c) && c.done !== true && !PJS[c.id];
    })
    .forEach(function (c) {
      PJS[c.id] = 1;
      listen(
        'cal:pj:' + c.id,
        db.collection('channels').doc(c.id).collection('tasks'),
        function (s) {
          /* 전체 = 캘린더 '프로젝트'(전체 보기) · 내 담당 + 마감 + 안 끝남 = To Do List */
          C.pall[c.id] = s.docs.map(function (x) {
            var o = x.data();
            o.id = x.id;
            o.cid = c.id;
            return o;
          });
          C.pver = (C.pver || 0) + 1;
          C.ptask[c.id] = C.pall[c.id].filter(function (t) {
            return t.due && t.st !== 'done' && (t.who || []).indexOf(S.email) >= 0;
          });
          if ((S.view && (S.view.k === 'cal' || S.view.k === 'todo' || S.view.k === 'pjs')) || S.tab === 'admin')
            render();
        },
        noop,
      );
    });
}

/* ── 계산 ── */
function vis() {
  var p = ((S.users[S.u.uid] || {}).prefs || {}).cal || {};
  var o = Object.assign({}, VIS_DEF, p);
  if (!featOn('leave')) o.offs = false;
  if (!featOn('proj')) o.pj = false; /* 프로젝트를 꺼 두면 달력에도 안 그려요 */
  return o;
}
function types() {
  return C.cfg.types && C.cfg.types.length ? C.cfg.types : TYPES_DEF;
}
function crewAll() {
  return C.crew || [];
}
function crewOn(k) {
  return crewAll().filter(function (c) {
    return !(c.gone && c.gone <= k);
  });
}
function crewById(id) {
  return crewAll().filter(function (c) {
    return c.id === id;
  })[0];
}
/* 연차·월차: 이 사람(Gmail)을 관리하나요 · 그날 기준 남은 것 */
function lvArgs(email) {
  var h = (C.hr || {})[email] || {};
  return { cfg: C.lvc || {}, lv: h.lv || {}, hire: h.hire || '' };
}
function lvMine(email) {
  var a = lvArgs(email);
  return !!email && lvOn(a.cfg, a.lv);
}
function lvLeft(email, day) {
  var a = lvArgs(email);
  return lvBal(a.cfg, a.lv, a.hire, C.off, email, day);
}
function lvTag(o) {
  return o.lt && LT[o.lt] ? '<small class="lvt lvt-' + o.lt + '">' + LT[o.lt] + '</small>' : '';
}
/* 근무 명단의 내 줄 (k 를 안 주면 오늘) · 계약을 새로 해서 줄이 둘이면 그날에 맞는 줄 (calrules.crewFor) */
function myCrew(k) {
  k = k || today();
  return crewFor(crewAll(), S.email, k, dayData(k).a) || undefined;
}
/* 이 줄(id)이 나인지 */
function isMe(id) {
  var c = crewById(id);
  return !!(c && c.email && c.email.toLowerCase() === S.email);
}
function dayData(k) {
  var m = C.sh[k.slice(0, 7)] || {};
  return m[k] || {};
}
function onDay(id, k) {
  return onDayOf(crewById(id), (dayData(k).a || {})[id], k);
}
/* 가나다 순 · 내 이름은 맨 앞 */
/* 근무자 순서 = calrules.byRank (매니저 → 리더 → 스탭, 같은 직급은 가나다 · 보고용 명단과 같음) */
var RKC = ['rk-m', 'rk-l', 'rk-s'];
function sortW(w) {
  return w.sort(function (p, q) {
    return byRank(p.c, q.c);
  });
}
/* 이름표 글자: 성 빼고 이름만 (한글 세 글자일 때) · 같은 이름이 둘 이상이면 성까지 */
function given(c) {
  var n = String((c && c.name) || '?')
    .replace(/\(.*\)$/, '')
    .trim();
  if (!/^[가-힣]{3}$/.test(n)) return n;
  var g = n.slice(1),
    dup = crewAll().filter(function (x) {
      var m = String(x.name || '')
        .replace(/\(.*\)$/, '')
        .trim();
      return !x.gone && m !== n && /^[가-힣]{3}$/.test(m) && m.slice(1) === g;
    }).length;
  return dup ? n : g;
}
/* 사람 골라 강조: C.pick = 근무 명단 id ('' = 전체) · 관리자만 (원제님 2026-12-31, 직원은 본인 근무 일수만) */
function pickHTML(cls) {
  if (!isAdmin()) return '';
  var L = crewAll()
    .filter(function (c) {
      return !c.gone;
    })
    .sort(function (a, b) {
      return byRank(a, b);
    });
  if (!L.length) return '';
  return (
    '<div class="cpick ' +
    cls +
    '" role="group" aria-label="강조할 직원">' +
    '<button class="chip" data-act="calpick" data-v="" aria-pressed="' +
    !C.pick +
    '">전체</button>' +
    L.map(function (c) {
      return (
        '<button class="chip" data-act="calpick" data-v="' +
        esc(c.id) +
        '" aria-pressed="' +
        (C.pick === c.id) +
        '">' +
        esc(given(c)) +
        '</button>'
      );
    }).join('') +
    '</div>'
  );
}
function workers(k) {
  var a = dayData(k).a || {};
  /* 휴무가 승인된 사람은 그날 근무에서 빠져요 */
  var offOk = (C.off || [])
    .filter(function (o) {
      return o.date === k && o.st === 'ok' && !halfOf(o);
    })
    .map(function (o) {
      return o.crew;
    });
  return sortW(
    dayIds(crewAll(), a, offOk, k).map(function (id) {
      return { id: id, t: a[id], c: crewById(id) };
    }),
  );
}
/* 그날 휴게조: {m: 사람→1·2·3, manual: 이날 직접 고쳤는지}
   직접 고친 날 = 저장된 b 를 쓰고(빠진 사람만 자동), 아니면 고정 휴게조 먼저 + 나머지는 고르게 */
function brkOf(k) {
  var w = workers(k),
    b = dayData(k).b || {},
    manual = w.some((x) => +b[x.id] >= 1 && +b[x.id] <= 3),
    ord = crewAll().map((c) => c.id),
    fix = {};
  w = w.slice().sort((p, q) => ord.indexOf(p.id) - ord.indexOf(q.id));
  w.forEach(function (x) {
    fix[x.id] = manual ? +b[x.id] : (x.c && +x.c.fix) || 0;
  });
  /* 겹치지 않을 사람·적정 인원 계산 = functions/brkrules.js (원제님 2026-12-28) */
  var rule = brkRule(C.cfg.brk, k, weOf(k)),
    r = brkAssign(
      w.map((x) => x.id),
      fix,
      rule,
    );
  return { m: r.m, manual: manual, w: sortW(w), rule: rule, t: r.t, hit: r.hit, over: r.over };
}
/* 주말·공휴일 */
function weOf(k) {
  return weDay(k);
}
function brkSave(patch, msg) {
  return dref('cal/cfg')
    .set({ brk: brkNext(C.cfg.brk, today(), patch) }, { merge: true })
    .then(() => msg && toast(msg), fail);
}
/* 근무에서 안 빠지는 휴무: 'am' 오전 반차 · 'pm' 오후 반차 · 'early' Early Off(근무 종류에 적힌 시각에 퇴근) · '' 종일 */
var PART = { am: '오전 반차', pm: '오후 반차', early: 'Early Off' };
/* 신청·등록할 때 고르는 종류 · 'off' = 연차·월차를 쓰지 않는 휴무 (원제님 2026-12-14) · 저장은 종일(kind 없음) + lt 없음 */
var OFF_KINDS = [
  ['', '연차/월차'],
  ['off', '휴무'],
  ['am', '오전 반차'],
  ['pm', '오후 반차'],
  ['early', 'Early Off'],
];
function halfOf(o) {
  return o && PART[o.kind] ? o.kind : '';
}
function halfLbl(o) {
  return PART[halfOf(o)] || '';
}
/* 그날 승인된 반차·Early Off {crewId: 'am'|'pm'|'early'} */
function halfMap(k) {
  var m = {};
  (C.off || []).forEach(function (o) {
    if (o.date === k && o.st === 'ok' && halfOf(o)) twins(crewAll(), o.crew).forEach((id) => (m[id] = halfOf(o)));
  });
  return m;
}
function offsOn(k) {
  return (C.off || []).filter(function (o) {
    return o.date === k && o.st !== 'no';
  });
}
function evsOn(k) {
  return (C.ev || [])
    .filter(function (e) {
      return e.s <= k && (e.e || e.s) >= k;
    })
    .sort(function (a, b) {
      return (a.s + (a.t1 || '')).localeCompare(b.s + (b.t1 || ''));
    });
}
/* 매장이 쉬는 날이면 이름, 아니면 '' (안 정했으면 월요일 = BOARD·보고용 명단과 같게) */
function closedOn(k) {
  if (!C.bcfg) return '';
  if ((C.bcfg.hol || []).indexOf(k) >= 0) return '임시 휴무';
  return (C.bcfg.closed || [1]).indexOf(pk(k).getDay()) >= 0 ? '정기 휴무' : '';
}
function mineOn(k) {
  return (C.mine || [])
    .filter(function (e) {
      return e.s <= k && (e.e || e.s) >= k;
    })
    .sort(function (a, b) {
      return (a.t1 || '').localeCompare(b.t1 || '');
    });
}
function gcOn(k) {
  return ((C.gc && C.gc.list) || []).filter(function (e) {
    return e.s <= k && (e.e || e.s) >= k;
  });
}
function weekStart(k) {
  var d = pk(k);
  d.setDate(d.getDate() - d.getDay());
  return dk(d);
}
/* 한 사람의 그달 근무 일수 (승인된 휴무는 빼고, 반차는 0.5일 · Early Off 는 1일) — 캘린더 위 줄·근무 배치가 같이 써요 */
function crewDaysIn(id, ym) {
  var n = 0,
    ids = twins(crewAll(), id);
  for (var k = ym + '-01'; k.slice(0, 7) === ym; k = addD(k, 1))
    if (
      workers(k).some(function (x) {
        return ids.indexOf(x.id) >= 0;
      })
    )
      n += /^(am|pm)$/.test(halfMap(k)[id] || '') ? 0.5 : 1;
  return n;
}

/* ── 저장 ── */
function remRef(id) {
  return db.collection('users').doc(S.u.uid).collection('rem').doc(id);
}
/* 알림: 시각(없으면 오전 9시) − 미리 알림 분 */
function setRem(id, title, day, time, mins) {
  if (!mins || !day) return remRef(id).delete().catch(noop);
  var at = new Date(day + 'T' + (time || '09:00')).getTime() - mins * 60000;
  if (at < Date.now() + 30000) return remRef(id).delete().catch(noop);
  return remRef(id)
    .set({
      k: 'c',
      cid: '',
      mid: '',
      rid: '',
      text: String(title).slice(0, 120),
      from: S.u.uid,
      at: at,
      st: 'wait',
      made: FV.serverTimestamp(),
    })
    .catch(noop);
}
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
/* 목록 문서(cal/crew · cal/events) 저장: 내 화면의 목록과 비교해 바뀐 것만 서버 최신 목록에 합쳐요
   (관리자 두 명이 거의 같이 고쳐도 한쪽 변경이 사라지지 않게) */
function listSave(path, oldL, newL) {
  var J = (x) => JSON.stringify(x),
    O = {},
    N = {};
  (oldL || []).forEach((x) => (O[x.id] = x));
  (newL || []).forEach((x) => (N[x.id] = x));
  var ref = dref(path);
  return db.runTransaction(function (tx) {
    return tx.get(ref).then(function (d) {
      var cur = (d.exists && d.data().list) || [],
        have = {},
        out = [];
      cur.forEach(function (x) {
        have[x.id] = 1;
        if (O[x.id] && !N[x.id]) return; /* 내가 지운 것 */
        out.push(N[x.id] && J(N[x.id]) !== J(O[x.id]) ? N[x.id] : x); /* 내가 고친 것만 내 값으로 */
      });
      (newL || []).forEach(function (x) {
        if (!have[x.id] && !O[x.id]) out.push(x); /* 내가 새로 넣은 것 */
      });
      tx.set(ref, { list: out }, { merge: true });
    });
  });
}
function saveCrew(L) {
  return listSave('cal/crew', crewAll(), L).catch(fail);
}
/* 근무 종류 이름 바꾸기 (원제님 2026-12-23): 넣어 둔 근무(shifts 전부)와 사람별 기본 근무(crew.dt)도 한 번에 같이 */
function typeRename(old, nw) {
  var cf = dref('cal/cfg'),
    cr = dref('cal/crew');
  return dcol('shifts')
    .get()
    .then(function (s) {
      return db.runTransaction(function (tx) {
        return Promise.all([cf, cr].concat(s.docs.map((d) => d.ref)).map((r) => tx.get(r))).then(function (D) {
          var T = (D[0].data() || {}).types || [],
            L = (D[1].data() || {}).list || [];
          if (!T.length) T = TYPES_DEF;
          if (T.some((t) => t.id === nw) || !T.some((t) => t.id === old))
            throw new Error('다른 곳에서 먼저 바뀌었어요');
          tx.set(cf, { types: T.map((t) => (t.id === old ? Object.assign({}, t, { id: nw }) : t)) }, { merge: true });
          if (L.some((c) => c.dt === old))
            tx.set(cr, { list: L.map((c) => (c.dt === old ? Object.assign({}, c, { dt: nw }) : c)) }, { merge: true });
          D.slice(2).forEach(function (d) {
            var ch = renameShifts((d.data() || {}).d, old, nw);
            if (ch) tx.set(d.ref, { d: ch }, { merge: true });
          });
        });
      });
    });
}
function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
function shiftSet(k, crewId, val) {
  var o = {};
  o[k] = { a: {} };
  o[k].a[crewId] = val || FV.delete();
  return dref('shifts/' + k.slice(0, 7))
    .set({ d: o }, { merge: true })
    .catch(fail);
}
function brkSet(k, map) {
  var ref = dref('shifts/' + k.slice(0, 7));
  return ref
    .update(new firebase.firestore.FieldPath('d', k, 'b'), map)
    .catch(function () {
      var o = {};
      o[k] = { b: map };
      return ref.set({ d: o }, { merge: true });
    })
    .catch(fail);
}

export {
  C,
  typeRename,
  vis,
  visL,
  pjScope,
  startCal,
  watchMonth,
  myCrew,
  pickHTML,
  crewDaysIn,
  isMe,
  closedOn,
  crewAll,
  pjOn,
  pjCol,
  evsOn,
  hm24,
  workers,
  RKC,
  given,
  offsOn,
  halfOf,
  mineOn,
  gcOn,
  HOL,
  lvArgs,
  lvMine,
  lvLeft,
  ALARMS,
  halfMap,
  OFF_KINDS,
  crewOn,
  crewById,
  halfLbl,
  onDay,
  dayData,
  brkOf,
  brkSave,
  weOf,
  longDay,
  lvTag,
  types,
  PART,
  shiftSet,
  fail,
  saveCrew,
  ymAdd,
  brkSet,
  newId,
  listSave,
  setRem,
  remRef,
  noop,
  pjList,
};
