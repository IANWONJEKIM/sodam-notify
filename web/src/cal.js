/* 📅 캘린더 + ✅ 할 일 (5단계-1 · 2026-11-30)
   데이터 (위치는 store.js 한 곳에서)
   - cal/crew   {list:[{id, name, email, ce 계약 종료일, gone 퇴사일, fix 고정 휴게조 1~3}]}  관리자만 고침
   - cal/cfg    {types:[{id 이름, from, to}]} (같은 날 최대 휴무 인원은 없앰, 원제님 2026-12-08)
   - cal/events {list:[{id, title, memo, s, e, t1, t2}]}  매장 일정
   - shifts/{YYYY-MM} {d:{날짜:{a:{crewId:근무종류}, b:{crewId:휴게조}}}}
   - offreq/{id} {email, crew, name, date, kind(am 오전 반차|pm 오후 반차|없음 종일), memo, st wait|ok|no, at, by, dec, decAt}  휴무 신청(승인제)
     반차는 근무에서 안 빠지고(휴게조도 그대로) 날짜 상세에만 표시 · 근무 일수 0.5일
   - users/{uid}/cal/{id} {title, s, t1, memo, rem 분}  내 일정 · users/{uid}/todo/{id} {title, due, dueT, done, doneAt, memo, rem, link}
   - 알림: 내 일정·할 일은 리마인더(users/{uid}/rem/ev_·td_)로 · 휴무 신청·결과는 서버가 */
import { onActs } from './acts.js';
import { db, firebase, FV, fns } from './firebase.js';
import { esc, toast, errMsg, dk, pk, today, md, WD, addD } from './util.js';
import { stOf, numMap } from './tasks.js';
import { pjSpan, onDayOf as pjDays, barsHTML } from './ui/pjviews.js';
import { S, UN, isAdmin, narrow, chan, joined, sname, vis as chVis, gone } from './state.js';
import { mark, popStyle } from './motion.js';
import { ucount, cntHTML } from './unread.js';
import { pav } from './ui/common.js';
import { dref, dcol } from './store.js';
import { render, renderOverlay } from './redraw.js';
import { setPref } from './people.js';
import { ic } from './ui/icons.js';
import { jump, findMsg } from './msgact.js';
/* 근무자 계산은 서버(보고용 명단·구독 주소)와 같은 파일 한 곳에서 */
import { fixedOn, onDayOf, dayIds, rkOf, byRank } from '../../functions/calrules.js';
import { typeOf } from '../../functions/attrules.js';
import { LT, lvOn, lvBal, lvCheck, lvType } from '../../functions/leaverules.js';

var HOL = {
  '2026-01-01': '신정',
  '2026-02-16': '설날',
  '2026-02-17': '설날',
  '2026-02-18': '설날',
  '2026-03-01': '삼일절',
  '2026-03-02': '대체공휴일',
  '2026-05-05': '어린이날',
  '2026-05-24': '부처님오신날',
  '2026-05-25': '대체공휴일',
  '2026-06-03': '지방선거',
  '2026-06-06': '현충일',
  '2026-08-15': '광복절',
  '2026-08-17': '대체공휴일',
  '2026-09-24': '추석',
  '2026-09-25': '추석',
  '2026-09-26': '추석',
  '2026-10-03': '개천절',
  '2026-10-05': '대체공휴일',
  '2026-10-09': '한글날',
  '2026-12-25': '성탄절',
  '2027-01-01': '신정',
  '2027-02-06': '설날',
  '2027-02-07': '설날',
  '2027-02-08': '설날',
  '2027-02-09': '대체공휴일',
  '2027-03-01': '삼일절',
  '2027-05-05': '어린이날',
  '2027-05-13': '부처님오신날',
  '2027-06-06': '현충일',
  '2027-08-15': '광복절',
  '2027-08-16': '대체공휴일',
  '2027-09-14': '추석',
  '2027-09-15': '추석',
  '2027-09-16': '추석',
  '2027-10-03': '개천절',
  '2027-10-04': '대체공휴일',
  '2027-10-09': '한글날',
  '2027-10-11': '대체공휴일',
  '2027-12-25': '성탄절',
  '2027-12-27': '대체공휴일',
};
var VIS_DEF = { shift: true, off: true, ev: true, mine: true, gc: true, pj: true, pjAll: false };
var VIS_L = [
  ['shift', '근무'],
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
  return C.gc && C.gc.list ? VIS_L.concat([['gc', '구글 캘린더']]) : VIS_L;
}
var TYPES_DEF = [
  { id: '종일', from: '10:30', to: '19:30' },
  { id: '오픈', from: '10:30', to: '15:00' },
];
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
  MUN = {},
  CU = [];
var PJS = {}; /* 듣고 있는 프로젝트 업무 */
function startCal() {
  loadProj();
  if (ON) return;
  ON = true;
  /* 로그아웃·계정 바꿀 때 구독을 끊고 처음부터 */
  UN.push(function () {
    CU.forEach(function (f) {
      try {
        f();
      } catch {}
    });
    CU = [];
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
  CU.push(
    dref('cal/crew').onSnapshot(function (d) {
      C.crew = ((d.exists && d.data().list) || []).slice();
      soon();
    }, noop),
  );
  CU.push(
    dref('cal/cfg').onSnapshot(function (d) {
      C.cfg = (d.exists && d.data()) || {};
      soon();
    }, noop),
  );
  CU.push(
    dref('cal/events').onSnapshot(function (d) {
      C.ev = ((d.exists && d.data().list) || []).slice();
      soon();
    }, noop),
  );
  /* 연차·월차 (원제님 2026-12-14): 설정 + 사람별 개수(hr.lv · 관리자는 모두, 직원은 내 것) */
  CU.push(
    dref('leave/cfg').onSnapshot(function (d) {
      C.lvc = (d.exists && d.data()) || {};
      soon();
    }, noop),
  );
  CU.push(
    (isAdmin() ? dcol('hr') : dref('hr/' + S.email)).onSnapshot(function (s) {
      C.hr = {};
      (s.docs || (s.exists ? [s] : [])).forEach(function (d) {
        C.hr[d.id] = d.data();
      });
      soon();
    }, noop),
  );
  /* 연차는 1월 1일부터 세서 올해 1월 1일부터 (3달 전이 더 이르면 그때부터) */
  var offFrom = ymAdd(today().slice(0, 7), -3) + '-01',
    jan1 = today().slice(0, 4) + '-01-01';
  CU.push(
    dcol('offreq')
      .where('date', '>=', jan1 < offFrom ? jan1 : offFrom)
      .onSnapshot(function (s) {
        C.off = s.docs.map(function (x) {
          var o = x.data();
          o.id = x.id;
          return o;
        });
        soon();
      }, noop),
  );
  var me = db.collection('users').doc(S.u.uid);
  CU.push(
    me.collection('cal').onSnapshot(function (s) {
      C.mine = s.docs.map(function (x) {
        var o = x.data();
        o.id = x.id;
        return o;
      });
      soon();
    }, noop),
  );
  /* 구글 캘린더에서 가져온 내 일정 (서버가 30분마다, 나만 봐요) */
  CU.push(
    me
      .collection('priv')
      .doc('gcalev')
      .onSnapshot(function (d) {
        C.gc = d.exists ? d.data() : null;
        soon();
        if (S.gcal) renderOverlay();
      }, noop),
  );
  CU.push(
    me.collection('todo').onSnapshot(function (s) {
      C.todo = s.docs.map(function (x) {
        var o = x.data();
        o.id = x.id;
        return o;
      });
      soon();
    }, noop),
  );
  loadProj();
}
function noop() {}
function watchMonth(ym) {
  [ymAdd(ym, -1), ym, ymAdd(ym, 1)].forEach(function (m) {
    if (MUN[m]) return;
    CU.push(
      (MUN[m] = dref('shifts/' + m).onSnapshot(function (d) {
        C.sh[m] = (d.exists && d.data().d) || {};
        if ((S.view && S.view.k === 'cal') || S.tab === 'admin') render();
      }, noop)),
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
      CU.push(
        db
          .collection('channels')
          .doc(c.id)
          .collection('tasks')
          .onSnapshot(function (s) {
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
          }, noop),
      );
    });
}

/* ── 계산 ── */
function vis() {
  var p = ((S.users[S.u.uid] || {}).prefs || {}).cal || {};
  return Object.assign({}, VIS_DEF, p);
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
function myCrew() {
  return crewAll().filter(function (c) {
    return c.email && c.email.toLowerCase() === S.email && !c.gone;
  })[0];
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
/* 사람 골라 강조: C.pick = 근무 명단 id ('' = 전체) · 이 기기에서만 */
function pickHTML(cls) {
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
    '" role="group" aria-label="강조할 사람">' +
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
    m = {},
    g = { 1: 0, 2: 0, 3: 0 };
  w = w.slice().sort((p, q) => ord.indexOf(p.id) - ord.indexOf(q.id));
  w.forEach(function (x) {
    var v = manual ? +b[x.id] : x.c && +x.c.fix;
    if (v >= 1 && v <= 3) {
      m[x.id] = v;
      g[v]++;
    }
  });
  w.forEach(function (x) {
    if (m[x.id]) return;
    var best = [1, 2, 3].sort((p, q) => g[p] - g[q] || p - q)[0];
    m[x.id] = best;
    g[best]++;
  });
  return { m: m, manual: manual, w: sortW(w) };
}
/* 근무에서 안 빠지는 휴무: 'am' 오전 반차 · 'pm' 오후 반차 · 'early' Off Early(2시간 일찍 퇴근) · '' 종일 */
var PART = { am: '오전 반차', pm: '오후 반차', early: 'Off Early' };
function halfOf(o) {
  return o && PART[o.kind] ? o.kind : '';
}
function halfLbl(o) {
  return PART[halfOf(o)] || '';
}
/* 그날 승인된 반차·Off Early {crewId: 'am'|'pm'|'early'} */
function halfMap(k) {
  var m = {};
  (C.off || []).forEach(function (o) {
    if (o.date === k && o.st === 'ok' && halfOf(o)) m[o.crew] = halfOf(o);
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
function myDaysIn(ym) {
  var me = myCrew();
  if (!me) return 0;
  var n = 0;
  for (var k = ym + '-01'; k.slice(0, 7) === ym; k = addD(k, 1))
    if (
      workers(k).some(function (x) {
        return x.id === me.id;
      })
    )
      n++;
  return n;
}

/* ── 그리기: 캘린더 (가운데) ──
   C.mode: month 달력 · off 휴무 신청 달력 · add 일정 더하기 · admin 관리(관리자) */
var GL = ['', 'A', 'B', 'C']; /* 휴게조 이름 (저장은 1·2·3) */
function navHTML() {
  return (
    '<div class="calnav"><button class="ib" data-act="calym" data-v="-1" aria-label="지난달">' +
    ic('back') +
    '</button><b>' +
    C.ym.replace('-', '년 ') +
    '월</b><button class="ib" data-act="calym" data-v="1" aria-label="다음 달">' +
    ic('chev') +
    '</button><button class="chip" data-act="caltoday">오늘</button></div>'
  );
}
function visRow(cls) {
  var V = vis();
  return (
    '<div class="calvis ' +
    cls +
    '">' +
    visL()
      .map(function (x) {
        return (
          '<label class="cvl cv-' +
          x[0] +
          '"><input type="checkbox" data-act="calvisck" data-v="' +
          x[0] +
          '"' +
          (V[x[0]] ? ' checked' : '') +
          '><i></i>' +
          x[1] +
          '</label>'
        );
      })
      .join('') +
    pjScope(V) +
    '<button class="cvgc" data-act="gcal">' +
    ic('link') +
    ' 구글 캘린더 연결</button>' +
    '</div>'
  );
}
function calHTML() {
  startCal();
  if (['month', 'off', 'add', 'admin'].indexOf(C.mode) < 0) C.mode = 'month';
  if (C.mode === 'admin' && !isAdmin()) C.mode = 'month';
  watchMonth(C.ym);
  if (C.mode === 'off') return offPickHTML();
  if (C.mode === 'add') return addHTML();
  if (C.mode === 'admin') return adminHTML();
  var V = vis(),
    adm = isAdmin(),
    me = myCrew();
  var h =
    '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
    ic('back') +
    '</button>' +
    (narrow()
      ? '<button class="ib calmenu" data-act="calvis" aria-label="보일 캘린더 고르기">' + ic('menu') + '</button>'
      : '') +
    '<h2>캘린더</h2>' +
    (adm ? '<button class="btn sm ghost" data-act="calmode" data-v="admin">관리</button>' : '') +
    '</div>';
  h += '<div class="calbar">' + navHTML() + '</div>';
  if (V.shift && !narrow()) h += pickHTML('dk');
  if (me)
    h +=
      '<p class="small muted calme">' +
      esc(me.name) +
      '님 · ' +
      +C.ym.slice(5) +
      '월 근무 <b>' +
      myDaysIn(C.ym) +
      '일</b></p>';
  else if (crewAll().length)
    h +=
      '<p class="small muted calme">근무 명단에 내 Gmail이 연결되지 않았어요. 관리자에게 연결을 요청해 주세요 (휴무 신청에 필요해요).</p>';
  h +=
    '<div class="page calpage"><div class="calmain">' + monthHTML(V) + (narrow() ? '' : visRow('dk')) + '</div></div>';
  h +=
    '<div class="calfab"><button class="btn" data-act="caladd" data-v="' +
    (C.sel || today()) +
    '">' +
    ic('plus') +
    ' 내 일정</button>' +
    (me ? '<button class="btn ghost" data-act="calmode" data-v="off">휴무 신청</button>' : '') +
    '</div>';
  return h;
}
/* 휴대폰 달력 칸: (지원) 같은 꼬리는 빼고 */
function cellBits(k, V) {
  var b = [],
    me = myCrew();
  if (V.pj) {
    b.push(
      barsHTML(
        k,
        function (x) {
          return pjOn(x, V);
        },
        {
          nw: narrow(),
          color: function (t) {
            return pjCol(t.cid);
          },
        },
      ),
    );
  }
  if (V.ev)
    evsOn(k)
      .slice(0, 2)
      .forEach(function (e) {
        b.push('<span class="ce ev">' + (e.t1 && e.s === k ? hm24(e.t1) + ' ' : '') + esc(e.title) + '</span>');
      });
  if (V.shift) {
    var w = workers(k);
    if (w.length) {
      var mine = me && w.some((x) => x.id === me.id);
      var cnt = '<span class="ce sh shn' + (mine ? ' cme' : '') + '">근무 ' + w.length + '</span>';
      b.push(
        cnt +
          '<span class="ce sh shl">' +
          w
            .map(function (x) {
              return (
                '<i class="' +
                RKC[rkOf(x.c)] +
                (me && x.id === me.id ? ' cme' : '') +
                (C.pick && C.pick !== x.id ? ' dim' : '') +
                '">' +
                esc(given(x.c)) +
                '</i>'
              );
            })
            .join('') +
          '</span>',
      );
    }
  }
  /* 다른 사람 휴무는 안 보여요: 내 휴무만 (보기 체크와 상관없이) */
  var myo = me && offsOn(k).filter((x) => x.crew === me.id)[0];
  /* '민아 휴무' · '민아 오후 반차' · '민아 Off Early day' (원제님 2026-12-14, 예전엔 모두 '내 휴무') */
  if (myo)
    b.push(
      '<span class="ce off cme">' +
        esc(given(me)) +
        ' ' +
        ({ am: '오전 반차', pm: '오후 반차', early: 'Off Early day' }[halfOf(myo)] || '휴무') +
        (myo.st === 'wait' ? ' (대기)' : '') +
        '</span>',
    );
  if (V.mine) {
    var L = mineOn(k);
    if (L.length)
      b.push(
        narrow()
          ? '<span class="cdots">' +
              L.slice(0, 4)
                .map(() => '<i class="d-mine"></i>')
                .join('') +
              '</span>'
          : L.slice(0, 3)
              .map(
                (e) =>
                  '<span class="ce d-mine">' + (e.t1 && e.s === k ? hm24(e.t1) + ' ' : '') + esc(e.title) + '</span>',
              )
              .join('') + (L.length > 3 ? '<span class="ce more">+' + (L.length - 3) + '</span>' : ''),
      );
  }
  if (V.gc) {
    var G = gcOn(k);
    if (G.length)
      b.push(
        narrow()
          ? '<span class="cdots">' +
              G.slice(0, 4)
                .map(() => '<i class="d-gc"></i>')
                .join('') +
              '</span>'
          : G.slice(0, 3)
              .map(
                (e) =>
                  '<span class="ce d-gc">' + (e.t1 && e.s === k ? hm24(e.t1) + ' ' : '') + esc(e.title) + '</span>',
              )
              .join('') + (G.length > 3 ? '<span class="ce more">+' + (G.length - 3) + '</span>' : ''),
      );
  }
  return b.join('');
}
/* 달력 칸 공통: fn(k) → {cls, act, v, body, dis} */
function gridHTML(fn) {
  var first = pk(C.ym + '-01'),
    start = addD(C.ym + '-01', -first.getDay()),
    t = today(),
    h = '<div class="mgrid">';
  WD.forEach(function (w, i) {
    h += '<div class="mwd' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') + '">' + w + '</div>';
  });
  for (var i = 0; i < 42; i++) {
    var k = addD(start, i),
      d = pk(k),
      out = k.slice(0, 7) !== C.ym;
    if (i >= 35 && out && d.getDay() === 0) break;
    var c = fn(k, out) || {};
    h +=
      '<button class="mc' +
      (out ? ' out' : '') +
      (k === t ? ' today' : '') +
      (c.cls || '') +
      (d.getDay() === 0 || HOL[k] ? ' sun' : d.getDay() === 6 ? ' sat' : '') +
      '"' +
      (c.dis ? ' disabled' : ' data-act="' + c.act + '" data-v="' + k + '"') +
      (c.pressed !== undefined ? ' aria-pressed="' + c.pressed + '"' : '') +
      '><span class="mn"><b>' +
      d.getDate() +
      '</b>' +
      (HOL[k] ? '<small>' + HOL[k] + '</small>' : '') +
      '</span>' +
      (c.body || '') +
      '</button>';
  }
  return h + '</div>';
}
function monthHTML(V) {
  return gridHTML(function (k) {
    return { act: 'calday', cls: k === C.sel ? ' sel' : '', body: cellBits(k, V) };
  });
}

/* ── 휴무 신청: 날짜 여러 개 고르고 한 번에 신청 ── */
function toMonthBtn() {
  return narrow() ? '' : '<button class="btn sm ghost" data-act="calmode" data-v="month">캘린더로</button>';
}
function offPickHTML() {
  var me = myCrew(),
    t = today(),
    pick = C.offPick || (C.offPick = {}),
    n = Object.keys(pick).length;
  var h =
    '<div class="top"><button class="back" data-act="calmode" data-v="month" aria-label="캘린더로">' +
    ic('back') +
    '</button><h2>휴무 신청</h2>' +
    toMonthBtn() +
    '</div>';
  if (!me)
    return (
      h +
      '<div class="page"><p class="muted">근무 명단에 내 Gmail이 연결되지 않았어요. 관리자에게 연결을 요청해 주세요.</p></div>'
    );
  h += '<div class="calbar">' + navHTML() + '</div>';
  h +=
    '<p class="small muted calme">쉬고 싶은 날을 모두 눌러 고른 뒤 <b>신청</b>을 눌러요. 관리자가 승인하면 알림이 와요.</p>';
  h +=
    '<div class="page calpage"><div class="calmain">' +
    gridHTML(function (k) {
      var mine = offsOn(k).filter((o) => o.crew === me.id)[0];
      if (mine)
        return {
          dis: true,
          cls: ' pk-had',
          body: '<span class="ce off cme">' + (mine.st === 'ok' ? '승인' : '대기') + '</span>',
        };
      if (k < t) return { dis: true, cls: ' pk-past' };
      var on = !!pick[k];
      return {
        act: 'offpick',
        cls: on ? ' pk-on' : '',
        pressed: on,
        body: on ? '<span class="pkck">' + ic('check') + '</span>' : '',
      };
    }) +
    '</div></div>';
  h += '<div class="offfoot">' + offLtHTML(Object.keys(pick).sort());
  h +=
    '<div class="offbar"><select class="inp offkind" id="off-kind" aria-label="휴무 종류">' +
    [
      ['', '연차/월차'],
      ['off', '휴무'] /* 연차·월차를 쓰지 않는 휴무 (원제님 2026-12-14) · 저장은 종일(kind 없음) + lt 없음 */,
      ['am', '오전 반차'],
      ['pm', '오후 반차'],
      ['early', 'Off Early'],
    ]
      .map(function (x) {
        return (
          '<option value="' + x[0] + '"' + ((C.offKind || '') === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'
        );
      })
      .join('') +
    '</select><input class="inp" id="off-memo" maxlength="60" placeholder="메모" aria-label="메모 (선택)"><button class="btn" data-act="offsend"' +
    (n ? '' : ' disabled') +
    '>' +
    /* 휴대폰에서 메모 칸이 잘리지 않게 짧게 (검수 C12) */
    (n ? n + '일 신청' : '신청') +
    '</button></div></div>';
  return h;
}
/* 연차·월차·무급 고르기 (원제님 2026-12-14 · 관리 켜진 사람만 · Off Early 는 안 셈)
   모자라면 그 칸은 못 눌러요 · 고른 게 막히면 다음 칸으로 */
function offLtPick(days) {
  var a = lvArgs(S.email),
    kind = C.offKind || '',
    ok = {};
  ['ann', 'mon', 'free'].forEach(function (lt) {
    ok[lt] = !lvCheck(a.cfg, a.lv, a.hire, C.off, S.email, days, kind, lt);
  });
  var t = lvType(a.cfg, a.lv),
    cur = C.offLt && ok[C.offLt] ? C.offLt : ok[t] ? t : 'free';
  return { ok: ok, cur: cur, t: t };
}
function offLtHTML(days) {
  if (!lvMine(S.email) || C.offKind === 'early' || C.offKind === 'off') return '';
  var d0 = days[0] || today(),
    b = lvLeft(S.email, d0),
    p = offLtPick(days),
    a = lvArgs(S.email),
    why = '';
  if (!p.ok[p.t]) why = lvCheck(a.cfg, a.lv, a.hire, C.off, S.email, days, C.offKind || '', p.t);
  var chip = function (lt, txt) {
    return (
      '<button class="chip" data-act="offlt" data-v="' +
      lt +
      '" aria-pressed="' +
      (p.cur === lt) +
      '"' +
      (p.ok[lt] ? '' : ' disabled') +
      '>' +
      txt +
      '</button>'
    );
  };
  return (
    '<div class="offlv">' +
    (p.t === 'ann'
      ? chip('ann', '연차 <b>' + Math.max(0, b.ann.left) + '</b>일')
      : chip('mon', +b.mon.ym.slice(5) + '월 월차 <b>' + Math.max(0, b.mon.left) + '</b>일')) +
    chip('free', '무급') +
    (why && days.length && p.cur === 'free'
      ? '<span class="small muted offwhy">' + esc(why) + ' → 무급으로 신청돼요</span>'
      : '') +
    '</div>'
  );
}

/* ── 내 일정 더하기: 날짜 · 시간 · 내용 · 알림 ── */
function addHTML() {
  var f = C.addF || {};
  return (
    '<div class="top"><button class="back" data-act="calmode" data-v="month" aria-label="캘린더로">' +
    ic('back') +
    '</button><h2>일정 더하기</h2>' +
    toMonthBtn() +
    '</div><div class="page"><div class="card addcard">' +
    '<label class="fld">내용<input class="inp" id="my-title" maxlength="80" placeholder="예: 치과" value="' +
    esc(f.title || '') +
    '"></label><div class="row2"><label class="fld">시작하는 날<input class="inp" type="date" id="my-s" value="' +
    esc(f.s || today()) +
    '"></label><label class="fld">끝나는 날 (선택)<input class="inp" type="date" id="my-e" value="' +
    esc(f.e || '') +
    '"></label></div><div class="row2"><label class="fld">시간 (선택)<input class="inp" type="time" id="my-t1" value="' +
    esc(f.t1 || '') +
    '"></label><label class="fld">알림<select class="inp" id="my-rem">' +
    ALARMS.map((a) => '<option value="' + a[0] + '">' + a[1] + '</option>').join('') +
    '</select></label></div><p class="small muted" style="margin:0">내 일정은 나만 보여요.</p><div class="row"><button class="btn" data-act="myadd">저장</button><button class="btn ghost" data-act="calmode" data-v="month">취소</button></div></div></div>'
  );
}

/* ── 관리(관리자): 근무 배치 · 휴게조 · 매장 일정 · 휴무 승인 · 근무 명단 ── */
var ATABS = [
  ['shift', '근무 배치'],
  ['brk', '휴게조'],
  ['ev', '매장 일정'],
  ['crew', '근무 명단'],
];
function adminHTML() {
  if (C.atab === 'off') C.atab = 'shift';
  var tab = C.atab || 'shift',
    wait = (C.off || []).filter((o) => o.st === 'wait').length;
  var h =
    '<div class="top"><button class="back" data-act="calmode" data-v="month" aria-label="캘린더로">' +
    ic('back') +
    '</button><h2>캘린더 관리</h2>' +
    toMonthBtn() +
    '</div><div class="atabs">' +
    ATABS.map(function (x) {
      return (
        '<button class="chip" data-act="atab" data-v="' +
        x[0] +
        '" aria-pressed="' +
        (tab === x[0]) +
        '">' +
        x[1] +
        (x[0] === 'shift' && wait ? ' <b class="cnt">' + wait + '</b>' : '') +
        '</button>'
      );
    }).join('') +
    '</div>';
  if (tab === 'shift') h += shiftAdmHTML();
  else if (tab === 'brk') h += brkAdmHTML();
  else if (tab === 'ev') h += evAdmHTML();
  else h += '<div class="page">' + rosterLinkHTML() + crewHTML() + '</div>';
  return h;
}
/* 관리자 탭 → 근무 · 매장 일정 (원제님 2026-12-20 관리자 기능 한곳에): 예전 '캘린더 관리' 화면을 그대로 써요 */
var WTABS = [
  ['shift', '근무 배치'],
  ['brk', '휴게조'],
  ['crew', '근무 명단'],
];
function calAdmPage(k) {
  startCal();
  watchMonth(C.ym);
  if (k === 'ev') return { t: '매장 일정', h: evAdmHTML() };
  if (!WTABS.some((x) => x[0] === C.atab)) C.atab = 'shift';
  var tab = C.atab,
    wait = calWaitN();
  var h =
    '<div class="atabs">' +
    WTABS.map(function (x) {
      return (
        '<button class="chip" data-act="atab" data-v="' +
        x[0] +
        '" aria-pressed="' +
        (tab === x[0]) +
        '">' +
        x[1] +
        (x[0] === 'shift' && wait ? ' <b class="cnt">' + wait + '</b>' : '') +
        '</button>'
      );
    }).join('') +
    '</div>';
  if (tab === 'shift') h += shiftAdmHTML();
  else if (tab === 'brk') h += brkAdmHTML();
  else h += '<div class="page">' + rosterLinkHTML() + crewHTML() + '</div>';
  return { t: '근무', h: h };
}
/* 휴무 승인 기다리는 수 ('처리할 것') */
function calWaitN() {
  startCal();
  return (C.off || []).filter((o) => o.st === 'wait').length;
}
/* 한 사람의 그달 근무 일수 (승인된 휴무는 빼고) — 근무 배치에서 사람을 고르면 보여요 (원제님 2026-12-04) */
function crewDaysIn(id, ym) {
  var n = 0;
  for (var k = ym + '-01'; k.slice(0, 7) === ym; k = addD(k, 1))
    if (
      workers(k).some(function (x) {
        return x.id === id;
      })
    )
      n += /^(am|pm)$/.test(halfMap(k)[id] || '') ? 0.5 : 1; /* 반차는 0.5일 · Off Early 는 1일 */
  return n;
}
function shiftAdmHTML() {
  var crew = crewOn(C.ym + '-01'),
    p = C.aPick && crewById(C.aPick) ? C.aPick : '';
  var h = '<div class="calbar">' + navHTML() + '</div>';
  h +=
    '<p class="small muted calme">' +
    (p
      ? '<b>' +
        esc(crewById(p).name) +
        '</b>님 · ' +
        +C.ym.slice(5) +
        '월 근무 <b class="adays">' +
        crewDaysIn(p, C.ym) +
        '일</b> · 종류를 고르고 날짜를 눌러 넣고 빼요 · 고정 근무 요일·기본 종류는 "근무 명단"에서'
      : '사람을 고른 뒤 날짜를 눌러 근무를 넣고 빼요. 휴무 신청은 달력과 오른쪽(휴대폰은 아래)에 보여요') +
    '</p><div class="pickrow">' +
    crew
      .map(function (c) {
        return (
          '<button class="chip" data-act="apick" data-v="' +
          esc(c.id) +
          '" aria-pressed="' +
          (p === c.id) +
          '">' +
          esc(c.name) +
          '</button>'
        );
      })
      .join('') +
    '</div>' +
    (p ? tyPickHTML(p) : '');
  h +=
    '<div class="page calpage"><div class="calmain">' +
    gridHTML(function (k) {
      var w = workers(k),
        cnt = w.length ? '<span class="ce sh">근무 ' + w.length + '</span>' : '',
        offs = offsOn(k)
          .map(function (o) {
            return (
              '<span class="ce off' +
              (o.st === 'wait' ? ' wait' : '') +
              '">' +
              esc(o.name) +
              (halfOf(o) ? ' ' + halfLbl(o) : ' 휴무') +
              (o.st === 'wait' ? '?' : '') +
              '</span>'
            );
          })
          .join('');
      if (!p) return { dis: true, body: cnt + offs };
      var c = crewById(p),
        offOk = offsOn(k).filter((o) => o.crew === p && o.st === 'ok' && !halfOf(o))[0];
      if ((c.ce && k > c.ce) || (c.gone && k >= c.gone)) return { dis: true, cls: ' pk-past', body: cnt + offs };
      if (offOk) return { dis: true, body: cnt + offs };
      var on = onDay(p, k);
      return {
        act: 'ashift',
        cls: on ? ' pk-on' : '',
        pressed: on,
        body:
          (on ? '<span class="pkck">' + ic('check') + '</span>' + tyTag(c, (dayData(k).a || {})[p], true) : '') +
          cnt +
          offs,
      };
    }) +
    '</div>' +
    offSideHTML() +
    '</div>';
  return h;
}
function brkAdmHTML() {
  var k = C.bDay || (C.bDay = today()),
    r = brkOf(k);
  /* 고정 휴게조: 한 번 정하면 매일 그 조로 */
  var h =
    '<div class="page"><div class="card"><h3>고정 휴게조</h3><p class="small muted" style="margin:0">한 번 정하면 근무하는 날마다 그 조로 들어가요. 정하지 않은 사람은 매일 자동으로 고르게 나눠요.</p><div class="fixl">' +
    crewOn(today())
      .map(function (c) {
        return (
          '<div class="fixr"><span>' +
          esc(c.name) +
          '</span><div class="fixs">' +
          [1, 2, 3, 0]
            .map(function (g) {
              return (
                '<button class="chip" data-act="fixset" data-v="' +
                esc(c.id) +
                '|' +
                g +
                '" aria-pressed="' +
                ((+c.fix || 0) === g) +
                '">' +
                (g ? GL[g] : '자동') +
                '</button>'
              );
            })
            .join('') +
          '</div></div>'
        );
      })
      .join('') +
    '</div></div>';
  /* 하루씩 확인·예외 */
  h +=
    '<div class="card"><h3>날짜별로 보기</h3><div class="calnav"><button class="ib" data-act="bday" data-v="-1" aria-label="전날">' +
    ic('back') +
    '</button><b>' +
    longDay(k) +
    '</b><button class="ib" data-act="bday" data-v="1" aria-label="다음 날">' +
    ic('chev') +
    '</button><input class="inp bdate" type="date" id="b-date" value="' +
    k +
    '" aria-label="날짜 고르기"></div>';
  if (!r.w.length) return h + '<p class="muted">이날은 근무자가 없어요.</p></div></div>';
  h +=
    '<p class="small ' +
    (r.manual ? 'warnt' : 'muted') +
    '" style="margin:0">' +
    (r.manual ? '이날만 직접 고쳤어요.' : '자동으로 나눴어요.') +
    ' 이날만 바꾸려면 이름을 눌러요 (A → B → C).</p><div class="brkgrid">';
  [1, 2, 3].forEach(function (g) {
    var L = r.w.filter((x) => r.m[x.id] === g);
    h +=
      '<div class="brkbox"><b>' +
      GL[g] +
      '</b><div class="brkl col">' +
      (L.length
        ? L.map(function (x) {
            return (
              '<button class="chip" data-act="brkcyc" data-v="' +
              esc(x.id) +
              '">' +
              esc((x.c && x.c.name) || '?') +
              '</button>'
            );
          }).join('')
        : '<span class="small muted">비어 있어요</span>') +
      '</div></div>';
  });
  h += '</div>';
  if (r.manual) h += '<div class="row"><button class="btn ghost" data-act="brkclear">자동으로 되돌리기</button></div>';
  return h + '</div></div>';
}
function evAdmHTML() {
  var t = today(),
    L = (C.ev || []).slice().sort((a, b) => (a.s + (a.t1 || '')).localeCompare(b.s + (b.t1 || ''))),
    up = L.filter((e) => (e.e || e.s) >= t),
    past = L.filter((e) => (e.e || e.s) < t).reverse();
  var h = '<div class="page">';
  h += C.evForm ? evFormHTML() : '<button class="btn" data-act="evnew">' + ic('plus') + ' 매장 일정 더하기</button>';
  var row = function (e) {
    return (
      '<div class="evc"><b>' +
      esc(e.title) +
      '</b><span class="small muted">' +
      md(e.s) +
      (e.e && e.e !== e.s ? ' ~ ' + md(e.e) : '') +
      (e.t1 ? ' · ' + hm24(e.t1) + (e.t2 ? ' ~ ' + hm24(e.t2) : '') : '') +
      '</span>' +
      (e.memo ? '<p>' + esc(e.memo) + '</p>' : '') +
      '<div class="row"><button class="btn sm ghost" data-act="evedit" data-v="' +
      esc(e.id) +
      '">고치기</button><button class="btn sm ghost" data-act="evdel" data-v="' +
      esc(e.id) +
      '">' +
      (C.evDel === e.id ? '정말 지우기' : '지우기') +
      '</button></div></div>'
    );
  };
  h +=
    '<p class="lbl">다가오는 매장 일정 ' +
    up.length +
    '</p>' +
    (up.length ? up.map(row).join('') : '<p class="small muted">없어요</p>');
  if (past.length)
    h +=
      '<details class="tddone"><summary class="small muted">지난 매장 일정 ' +
      past.length +
      '</summary>' +
      past.map(row).join('') +
      '</details>';
  return h + '</div>';
}
function offSideHTML() {
  var t = today(),
    L = (C.off || []).slice().sort((a, b) => a.date.localeCompare(b.date)),
    wait = L.filter((o) => o.st === 'wait'),
    ok = L.filter((o) => o.st === 'ok' && o.date >= t);
  var row = function (o) {
    return (
      '<div class="offr"><b>' +
      md(o.date) +
      '</b><span>' +
      esc(o.name) +
      '</span>' +
      (halfOf(o) ? '<span class="st st-prog">' + halfLbl(o) + '</span>' : '') +
      lvTag(o) +
      (o.st === 'wait' && (o.lt === 'ann' || o.lt === 'mon') && lvMine(o.email)
        ? '<span class="small muted">' +
          (function () {
            var b = lvLeft(o.email, o.date)[o.lt];
            return '승인하면 ' + (o.lt === 'mon' ? +o.date.slice(5, 7) + '월 ' : '') + Math.max(0, b.left) + '일 남음';
          })() +
          '</span>'
        : '') +
      (o.memo ? '<span class="small muted">' + esc(o.memo) + '</span>' : '') +
      '<span class="sp"></span>' +
      (o.st === 'wait'
        ? '<button class="btn sm" data-act="offok" data-v="' +
          esc(o.id) +
          '">승인</button><button class="btn sm ' +
          (C.noAsk === o.id ? 'danger' : 'ghost') +
          '" data-act="offno" data-v="' +
          esc(o.id) +
          '">' +
          (C.noAsk === o.id ? '한 번 더 눌러 반려' : '반려') +
          '</button>'
        : '<button class="btn sm ghost" data-act="offdel" data-v="' + esc(o.id) + '">지우기</button>') +
      '</div>'
    );
  };
  var h = '<aside class="offside"><p class="lbl">휴무 신청 · 승인 기다림 ' + wait.length + '</p>';
  h += wait.length ? wait.map(row).join('') : '<p class="small muted">없어요</p>';
  if (wait.length > 1) h += '<button class="btn ghost" data-act="offokall">모두 승인</button>';
  if (ok.length)
    h +=
      '<details class="tddone"><summary class="lbl">승인된 휴무 (오늘부터) ' +
      ok.length +
      '</summary>' +
      ok.map(row).join('') +
      '</details>';
  return h + '</aside>';
}

function curDays(c) {
  var t = today(),
    r = null;
  (c.dh || []).forEach(function (x) {
    if (x.f <= t) r = x;
  });
  var last = (c.dh || [])[(c.dh || []).length - 1];
  if (last && last.f > t) r = last;
  return (r && r.d) || [];
}
function daysHTML(c) {
  var d = curDays(c);
  return (
    '<div class="wdays" role="group" aria-label="고정 근무 요일"><span class="small muted">고정 근무</span>' +
    WD.map(function (w, i) {
      return (
        '<button class="chip" data-act="crewday" data-v="' +
        esc(c.id) +
        '|' +
        i +
        '" aria-pressed="' +
        (d.indexOf(i) >= 0) +
        '">' +
        w +
        '</button>'
      );
    }).join('') +
    '</div>'
  );
}
/* 근무 명단 (관리자): 이름 · Gmail 연결 · 계약 종료일 · 고정 휴게조 · 퇴사 + 근무 종류 · 최대 휴무 인원 */
function crewHTML() {
  var staff = Object.keys(S.staff || {}).sort();
  var h =
    '<div class="card"><h3>근무 명단</h3><p class="small muted" style="margin:0">근무표에 올라가는 사람이에요. Gmail을 연결하면 그 사람이 앱에서 "내 근무"를 보고 휴무를 신청할 수 있어요. 고정 근무 요일을 고르면 계약 종료일까지 그 요일은 자동으로 근무예요(바꾸면 오늘부터 적용).</p>';
  crewAll().forEach(function (c) {
    if (c.gone) return;
    h +=
      '<div class="crw"><input class="inp" data-crew="' +
      esc(c.id) +
      '" data-f="name" value="' +
      esc(c.name) +
      '" maxlength="20" aria-label="이름"><select class="inp crk" data-crew="' +
      esc(c.id) +
      '" data-f="rk" aria-label="직급"><option value="m"' +
      (c.rk === 'm' ? ' selected' : '') +
      '>매니저</option><option value="l"' +
      (c.rk === 'l' ? ' selected' : '') +
      '>리더</option><option value=""' +
      (c.rk !== 'm' && c.rk !== 'l' ? ' selected' : '') +
      '>스탭</option></select><select class="inp" data-crew="' +
      esc(c.id) +
      '" data-f="email" aria-label="Gmail 연결"><option value="">Gmail 연결 안 함</option>' +
      staff
        .map(function (e) {
          return (
            '<option value="' +
            esc(e) +
            '"' +
            (c.email === e ? ' selected' : '') +
            '>' +
            esc((S.staff[e].name || '') + ' · ' + e) +
            '</option>'
          );
        })
        .join('') +
      '</select><label class="small">계약 종료<input class="inp" type="date" data-crew="' +
      esc(c.id) +
      '" data-f="ce" value="' +
      esc(c.ce || '') +
      '"></label><label class="small">고정 휴게조<select class="inp" data-crew="' +
      esc(c.id) +
      '" data-f="fix"><option value="">없음</option><option value="1"' +
      (c.fix == 1 ? ' selected' : '') +
      '>A</option><option value="2"' +
      (c.fix == 2 ? ' selected' : '') +
      '>B</option><option value="3"' +
      (c.fix == 3 ? ' selected' : '') +
      '>C</option></select></label>' +
      (types().length > 1
        ? '<label class="small">기본 근무<select class="inp" data-crew="' +
          esc(c.id) +
          '" data-f="dt">' +
          types()
            .map(
              (t, i) =>
                '<option value="' +
                (i ? esc(t.id) : '') +
                '"' +
                (typeOf(c, '', types()) === t.id ? ' selected' : '') +
                '>' +
                esc(t.id) +
                '</option>',
            )
            .join('') +
          '</select></label>'
        : '') +
      daysHTML(c) +
      '<button class="btn sm ghost" data-act="crewgone" data-v="' +
      esc(c.id) +
      '">' +
      (C.goneAsk === c.id ? '정말 퇴사 처리' : '퇴사') +
      '</button></div>';
  });
  h +=
    '<div class="row"><input class="inp" id="crew-new" placeholder="새 직원 이름" maxlength="20"><button class="btn sm" data-act="crewadd">더하기</button></div>';
  var gone = crewAll().filter((c) => c.gone);
  if (gone.length)
    h +=
      '<p class="small muted" style="margin:0">퇴사: ' +
      gone.map((c) => esc(c.name) + '(' + c.gone + ')').join(', ') +
      ' — 지난 근무 기록은 남아요</p>';
  h += '</div>';
  return h + typesHTML();
}
/* 근무 종류 (원제님 2026-12-20): 이름 · 시작 · 끝 → 출퇴근 지각·조퇴 기준 (functions/attrules.js) */
function typesHTML() {
  var T = types();
  return (
    '<div class="card"><h3>근무 종류</h3><p class="small muted" style="margin:0">출퇴근의 지각·조퇴 기준 시간이에요. 첫 번째가 기본이고, 사람마다 "기본 근무"를 바꿀 수 있어요. 이름을 바꾸면 그 이름으로 넣어 둔 근무는 그 사람의 기본 종류로 보여요.</p>' +
    T.map(function (t, i) {
      return (
        '<div class="row tyrow"><input class="inp" data-ty="' +
        i +
        '" data-f="id" value="' +
        esc(t.id) +
        '" maxlength="10" aria-label="이름"><input class="inp" type="time" data-ty="' +
        i +
        '" data-f="from" value="' +
        esc(t.from || '') +
        '" aria-label="시작"><span>~</span><input class="inp" type="time" data-ty="' +
        i +
        '" data-f="to" value="' +
        esc(t.to || '') +
        '" aria-label="끝">' +
        (T.length > 1
          ? '<button class="btn sm ghost" data-act="tydel" data-v="' +
            i +
            '">' +
            (C.tyDel === String(i) ? '정말 지우기' : '지우기') +
            '</button>'
          : '') +
        '</div>'
      );
    }).join('') +
    (T.length < 8 ? '<div class="row"><button class="btn sm" data-act="tyadd">종류 더하기</button></div>' : '') +
    '</div>'
  );
}
/* 그 사람이 근무 배치에서 고른 종류 (처음엔 기본 종류) */
function aType(id) {
  var T = types(),
    c = crewById(id);
  return C.aType && T.some((t) => t.id === C.aType) ? C.aType : typeOf(c, '', T);
}
function tyPickHTML(p) {
  var T = types();
  if (T.length < 2) return '';
  var cur = aType(p);
  return (
    '<div class="pickrow typick"><span class="small muted">근무 종류</span>' +
    T.map(function (t) {
      return (
        '<button class="chip" data-act="atype" data-v="' +
        esc(t.id) +
        '" aria-pressed="' +
        (cur === t.id) +
        '">' +
        esc(t.id) +
        ' <small>' +
        esc(t.from || '') +
        '~' +
        esc(t.to || '') +
        '</small></button>'
      );
    }).join('') +
    '</div>'
  );
}
/* 기본 종류가 아니면 이름 옆에 작게 (예: 오픈) */
function tyTag(c, v, grid) {
  var T = types();
  if (T.length < 2 || !c) return '';
  var t = typeOf(c, v, T);
  if (t === T[0].id) return '';
  return '<small class="' + (grid ? 'pkty' : 'pty') + '">' + esc(t) + '</small>';
}

/* ── 날짜 상세 (PC 오른쪽 칸 · 휴대폰 한 화면): 보기만 · 고치는 건 '관리'에서 ── */
function calDayHTML() {
  var k = C.sel,
    adm = isAdmin(),
    me = myCrew(),
    w = workers(k),
    offs = offsOn(k),
    br = brkOf(k);
  var h =
    '<div class="top"><button class="back" data-act="calclose" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>' +
    longDay(k) +
    (HOL[k] ? ' <small>' + HOL[k] + '</small>' : '') +
    '</h2><button class="btn sm ghost" data-act="calclose" style="' +
    (narrow() ? 'display:none' : '') +
    '">닫기</button></div><div class="page cdp">';
  /* 매장 일정 */
  var evs = evsOn(k);
  if (evs.length)
    h +=
      '<section><p class="lbl">매장 일정</p>' +
      evs
        .map(function (e) {
          return (
            '<div class="evc"><b>' +
            esc(e.title) +
            '</b><span class="small muted">' +
            (e.e && e.e !== e.s ? md(e.s) + ' ~ ' + md(e.e) : '') +
            (e.t1 ? ' ' + hm24(e.t1) + (e.t2 ? ' ~ ' + hm24(e.t2) : '') : '') +
            '</span>' +
            (e.memo ? '<p>' + esc(e.memo) + '</p>' : '') +
            '</div>'
          );
        })
        .join('') +
      '</section>';
  /* 근무 · 휴게조 (A/B/C 가로) */
  h += '<section><p class="lbl">근무 ' + w.length + '명</p>';
  if (!w.length) h += '<p class="small muted">근무 배치가 없어요</p>';
  else {
    var nm = function (x) {
      return (
        '<span class="pn' +
        (me && x.id === me.id ? ' cme' : '') +
        '">' +
        esc((x.c && x.c.name) || '?') +
        tyTag(x.c, x.t) +
        '</span>'
      );
    };
    if (w.length) {
      h += '<div class="brkgrid">';
      [1, 2, 3].forEach(function (g) {
        var L = br.w.filter((x) => br.m[x.id] === g);
        h +=
          '<div class="brkbox"><b>' +
          GL[g] +
          '</b><div class="brkl col">' +
          (L.length ? L.map(nm).join('') : '<span class="small muted">—</span>') +
          '</div></div>';
      });
      h += '</div>';
    }
  }
  h += '</section>';
  /* 휴무: 달력 칸엔 내 것만, 날짜 상세엔 그날 휴무 인원 전부 + 메모 (원제님 2026-12-08) */
  var myo = me && offs.filter((o) => o.crew === me.id)[0];
  var oth = offs
    .filter((o) => !(me && o.crew === me.id))
    .sort(
      (p, q) =>
        (p.st === q.st ? 0 : p.st === 'ok' ? -1 : 1) || String(p.name || '').localeCompare(String(q.name || ''), 'ko'),
    );
  /* 휴무·오전 반차·오후 반차·Off Early 를 카드로 나눠요 (휴게조 A/B/C 처럼 · 원제님 2026-12-14) */
  if (myo || oth.length) {
    var all = (myo ? [myo] : []).concat(oth);
    /* '휴무 n명'은 반차·Off Early 까지 세서 헷갈려 뺐어요 (원제님 2026-12-14) */
    h += '<section><div class="brkgrid g2">';
    [
      ['', '휴무'],
      ['am', PART.am],
      ['pm', PART.pm],
      ['early', PART.early],
    ].forEach(function (g) {
      var L = all.filter((o) => halfOf(o) === g[0]);
      h +=
        '<div class="brkbox' +
        (L.length ? '' : ' none') +
        '"><b>' +
        g[1] +
        (L.length ? ' <span class="muted small">' + L.length + '</span>' : '') +
        '</b><div class="brkl col">' +
        (L.length
          ? L.map(function (o) {
              var c = crewById(o.crew),
                mine = me && o.crew === me.id;
              return (
                '<span class="pn offp' +
                (mine ? ' cme' : '') +
                '">' +
                esc((c && c.name) || o.name || '?') +
                lvTag(o) +
                (o.st === 'ok' ? '' : ' <small class="half">대기</small>') +
                '</span>'
              );
            }).join('')
          : '<span class="small muted">—</span>') +
        '</div></div>';
    });
    h += '</div>';
    if (myo)
      h +=
        '<div class="offr"><b>내 ' +
        (halfLbl(myo) || '휴무') +
        '</b>' +
        lvTag(myo) +
        '<span class="st st-' +
        (myo.st === 'ok' ? 'done' : 'fb') +
        '">' +
        (myo.st === 'ok' ? '승인' : '승인 대기') +
        '</span><span class="sp"></span>' +
        (myo.st === 'wait' || k >= today()
          ? '<button class="btn sm ghost" data-act="offdel" data-v="' + esc(myo.id) + '">신청 취소</button>'
          : '') +
        '</div>';
    h += '</section>';
  }
  /* 내 일정 */
  var mine = mineOn(k);
  h += '<section><p class="lbl">내 일정 <span class="muted">(나만 보여요)</span></p>';
  mine.forEach(function (e) {
    h +=
      '<div class="myev"><span>' +
      (e.e ? '<b>' + md(e.s) + '~' + md(e.e) + '</b> ' : '') +
      (e.t1 && e.s === k ? '<b>' + hm24(e.t1) + '</b> ' : '') +
      esc(e.title) +
      (e.rem ? ' <small class="muted">🔔' + alarmLabel(e.rem) + '</small>' : '') +
      '</span><button class="btn sm ghost" data-act="mydel" data-v="' +
      esc(e.id) +
      '">지우기</button></div>';
  });
  h +=
    '<button class="btn sm ghost" data-act="caladd" data-v="' +
    k +
    '">' +
    ic('plus') +
    ' 이날 일정 더하기</button></section>';
  /* 프로젝트 업무 (보기 체크 '프로젝트'가 켜져 있을 때 · 범위도 같게) */
  var VV = vis(),
    pl = VV.pj ? pjOn(k, VV) : [];
  if (pl.length)
    h +=
      '<section><p class="lbl">프로젝트 업무 <span class="muted">(' +
      (VV.pjAll ? '참여한 프로젝트 전체' : '내 담당') +
      ')</span></p>' +
      pl
        .map(function (t) {
          var c = chan(t.cid),
            sp = pjSpan(t),
            st = stOf(t);
          return (
            '<button class="lkrow pjrow' +
            (st === 'done' ? ' pjd' : '') +
            '" data-act="gotask" data-v="' +
            esc(t.cid + '/' + t.id) +
            '"><i class="pjdot" style="background:' +
            pjCol(t.cid) +
            '"></i><span class="pjtx"><b>' +
            esc(t.title || '') +
            '</b><small class="muted">' +
            [
              c ? c.name : '',
              { req: '요청', prog: '진행', fb: '피드백', done: '완료', hold: '보류' }[st] || '',
              sp[0] === sp[1] ? md(sp[0]) : md(sp[0]) + ' ~ ' + md(sp[1]),
              (t.who || []).map(sname).join(', '),
            ]
              .filter(Boolean)
              .map(esc)
              .join(' · ') +
            '</small></span></button>'
          );
        })
        .join('') +
      '</section>';
  var gl = gcOn(k);
  if (gl.length) {
    h += '<section><p class="lbl">구글 캘린더 <span class="muted">(나만 보여요 · 구글에서 고쳐요)</span></p>';
    gl.forEach(function (e) {
      h +=
        '<div class="myev gcev"><span>' +
        (e.t1 && e.s === k
          ? '<b>' + hm24(e.t1) + (e.t2 ? '~' + hm24(e.t2) : '') + '</b> '
          : e.e
            ? '<b>' + md(e.s) + '~' + md(e.e) + '</b> '
            : '') +
        esc(e.title) +
        '</span></div>';
    });
    h += '</section>';
  }
  if (adm)
    h += '<button class="btn sm ghost" data-act="admday" data-v="' + k + '">이날 근무·휴게조 고치기 (관리)</button>';
  return h + '</div>';
}

function alarmLabel(m) {
  var a = ALARMS.filter((x) => x[0] === +m)[0];
  return a ? a[1] : m + '분 전';
}
function evFormHTML() {
  var f = C.evForm;
  return (
    '<div class="evform"><input class="inp" id="ev-title" maxlength="60" placeholder="일정 이름" value="' +
    esc(f.title || '') +
    '"><div class="row"><label class="small">시작<input class="inp" type="date" id="ev-s" value="' +
    esc(f.s || today()) +
    '"></label><label class="small">끝(여러 날)<input class="inp" type="date" id="ev-e" value="' +
    esc(f.e || '') +
    '"></label></div><div class="row"><label class="small">시각<input class="inp" type="time" id="ev-t1" value="' +
    esc(f.t1 || '') +
    '"></label><label class="small">~<input class="inp" type="time" id="ev-t2" value="' +
    esc(f.t2 || '') +
    '"></label></div><textarea class="inp" id="ev-memo" rows="2" maxlength="500" placeholder="메모 (직원 안내)">' +
    esc(f.memo || '') +
    '</textarea><div class="row"><button class="btn" data-act="evsave">저장</button><button class="btn ghost" data-act="evcancel">취소</button></div></div>'
  );
}

/* ── ✅ 할 일 ── */
/* ── 📋 전체 업무 (원제님 2026-12-17, 플로우처럼): 참여한 프로젝트(완료 뺌) 업무를 한 목록에 ──
   [내 담당 | 전체] · 완료 포함 · 묶기 [프로젝트 | 상태 | 담당자] → 누르면 그 프로젝트의 업무 상세 */
var STN = { req: '요청', prog: '진행', fb: '피드백', done: '완료', hold: '보류' },
  STO = { prog: 0, fb: 1, req: 2, hold: 3, done: 4 };
function allTkRow(t, NO) {
  var c = chan(t.cid),
    st = stOf(t),
    late = t.due && st !== 'done' && t.due < today();
  return (
    '<button class="lkrow pjrow' +
    (st === 'done' ? ' pjd' : '') +
    '" data-act="gotask" data-v="' +
    esc(t.cid + '/' + t.id) +
    '"><i class="pjdot" style="background:' +
    pjCol(t.cid) +
    '"></i><span class="pjtx"><b>' +
    (NO[t.cid][t.id] ? '<small class="tkno">#' + NO[t.cid][t.id] + '</small>' : '') +
    esc(t.title || '') +
    '</b><small class="muted">' +
    [
      c ? esc(c.name) : '',
      '<span class="st st-' + st + '">' + STN[st] + '</span>',
      t.due ? '<span' + (late ? ' class="late"' : '') + '>' + (late ? '지남 ' : '~') + md(t.due) + '</span>' : '',
      esc((t.who || []).map(sname).join(', ')),
    ]
      .filter(Boolean)
      .join(' · ') +
    '</small></span></button>'
  );
}
function allTkHTML() {
  startCal();
  var f = C.atf || 'me',
    g = C.atg || 'pj',
    L = [],
    NO = {};
  pjList().forEach(function (c) {
    var T = C.pall[c.id] || [];
    NO[c.id] = numMap(T);
    T.forEach(function (t) {
      if (f === 'me' && (t.who || []).indexOf(S.email) < 0) return;
      if (!C.atd && stOf(t) === 'done') return;
      L.push(t);
    });
  });
  L.sort(function (a, b) {
    return (
      STO[stOf(a)] - STO[stOf(b)] ||
      (a.due || '9').localeCompare(b.due || '9') ||
      (a.title || '').localeCompare(b.title || '')
    );
  });
  var chip = (act, v, on, label) =>
    '<button class="chip" data-act="' + act + '" data-v="' + v + '" aria-pressed="' + on + '">' + label + '</button>';
  var h =
    pjTop('tk') +
    '<div class="page tdpage"><div class="atf"><div class="chips">' +
    chip('atf', 'me', f === 'me', '내 담당') +
    chip('atf', 'all', f === 'all', '전체') +
    chip('atd', '1', !!C.atd, '완료 포함') +
    '</div><label class="tkgl">묶기 <select class="inp" id="atg" aria-label="묶기">' +
    [
      ['pj', '프로젝트'],
      ['st', '상태'],
      ['who', '담당자'],
    ]
      .map((x) => '<option value="' + x[0] + '"' + (g === x[0] ? ' selected' : '') + '>' + x[1] + '</option>')
      .join('') +
    '</select></label></div>';
  if (!pjList().length) return h + '<p class="small muted tdempty">참여한 프로젝트가 없어요.</p></div>';
  if (!L.length) return h + '<p class="small muted tdempty">조건에 맞는 업무가 없어요.</p></div>';
  var G;
  if (g === 'pj') G = pjList().map((c) => [c.name, L.filter((t) => t.cid === c.id)]);
  else if (g === 'st') G = ['prog', 'fb', 'req', 'hold', 'done'].map((s) => [STN[s], L.filter((t) => stOf(t) === s)]);
  else {
    var who = {};
    L.forEach((t) => (t.who || []).forEach((e) => (who[e] = 1)));
    G = Object.keys(who)
      .sort((a, b) => (a === S.email ? -1 : b === S.email ? 1 : sname(a).localeCompare(sname(b))))
      .map((e) => [sname(e), L.filter((t) => (t.who || []).indexOf(e) >= 0)]);
    G.push(['담당 없음', L.filter((t) => !(t.who || []).length)]);
  }
  G.filter((x) => x[1].length).forEach(function (x) {
    h += '<p class="lbl">' + esc(x[0]) + ' ' + x[1].length + '</p>' + x[1].map((t) => allTkRow(t, NO)).join('');
  });
  return h + '</div>';
}
/* ── 📁 프로젝트 페이지 (원제님 2026-12-18, 플로우 프로젝트 홈처럼) ──
   홈 목록 캘린더 아래 '프로젝트' → [프로젝트 | 전체 업무] · 카드 = 색 · 이름 · 기간 · 진척(업무 완료/전체) · 내 업무 · 멤버 · 안 읽음
   사이드바엔 프로젝트 칸이 없어요 (DM·채널과 따로 운영) · 프로젝트 화면 ‹ = 이 페이지로 */
function pjTop(t) {
  var all = S.channels.filter((c) => c.kind === 'proj' && joined(c) && chVis(c));
  return (
    '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>프로젝트</h2><span class="sp"></span>' +
    (isAdmin() ? '<button class="btn sm" data-act="cset" data-v="proj">' + ic('plus') + ' 프로젝트</button>' : '') +
    '</div><div class="pjtabs" role="tablist"><button role="tab" data-act="pjhome" data-v="list" aria-selected="' +
    (t === 'list') +
    '">프로젝트 <small>' +
    all.filter((c) => c.done !== true).length +
    '</small></button><button role="tab" data-act="pjhome" data-v="tk" aria-selected="' +
    (t === 'tk') +
    '">전체 업무</button></div>'
  );
}
function pjCard(c) {
  var T = C.pall[c.id],
    n = T ? T.length : 0,
    d = T ? T.filter((t) => stOf(t) === 'done').length : 0,
    td = today(),
    mine = T ? T.filter((t) => stOf(t) !== 'done' && (t.who || []).indexOf(S.email) >= 0) : [],
    late = T ? T.filter((t) => stOf(t) !== 'done' && t.due && t.due < td).length : 0,
    u = ucount('c_' + c.id, c, db.collection('channels').doc(c.id)),
    mem = (c.mem || []).filter((e) => !gone(e)),
    p = n ? Math.round((d / n) * 100) : 0,
    left = c.end && !c.done ? Math.round((pk(c.end) - pk(td)) / 86400000) : null;
  return (
    '<button class="pjcard' +
    (c.done ? ' done' : '') +
    (u ? ' un' : '') +
    '" style="--c:' +
    (c.done ? 'var(--muted)' : pjCol(c.id)) +
    '" data-act="open" data-k="c" data-id="' +
    esc(c.id) +
    '"><span class="pjch"><b class="pjnm">' +
    esc(c.name) +
    '</b>' +
    cntHTML(u) +
    '</span><span class="pjper small muted">' +
    (c.start || c.end ? (c.start ? md(c.start) : '') + ' ~ ' + (c.end ? md(c.end) : '') : '기간 없음') +
    (left != null
      ? ' · ' + (left < 0 ? '<b class="late">' + -left + '일 지남</b>' : left === 0 ? '오늘 끝' : 'D-' + left)
      : '') +
    (c.done ? ' · 완료' : '') +
    '</span>' +
    (c.done
      ? ''
      : '<span class="pjpg"><span class="ppbar"><i style="width:' +
        p +
        '%"></i></span><b class="pppct">' +
        p +
        '%</b></span><span class="pjst small"><span>업무 ' +
        d +
        '/' +
        n +
        '</span>' +
        (mine.length ? '<span class="mine">내 업무 ' + mine.length + '</span>' : '') +
        (late ? '<span class="late">지남 ' + late + '</span>' : '') +
        '</span>') +
    '<span class="pjmem">' +
    mem
      .slice(0, 5)
      .map((e) => pav(e))
      .join('') +
    (mem.length > 5 ? '<small class="muted">+' + (mem.length - 5) + '</small>' : '') +
    '</span></button>'
  );
}
function pjHomeHTML() {
  startCal();
  if (S.view.t === 'tk') return allTkHTML();
  var all = S.channels.filter((c) => c.kind === 'proj' && joined(c) && chVis(c)),
    lm = (c) => (c.lastAt && c.lastAt.toMillis ? c.lastAt.toMillis() : +c.lastAt || 0),
    /* 최근에 대화가 있었던 프로젝트부터 */
    on = all
      .filter((c) => c.done !== true)
      .sort((a, b) => lm(b) - lm(a) || (a.name || '').localeCompare(b.name || '', 'ko')),
    dn = all.filter((c) => c.done === true).sort((a, b) => (b.end || '').localeCompare(a.end || ''));
  var h = pjTop('list') + '<div class="page pjhome">';
  if (!all.length)
    return (
      h +
      '<p class="small muted tdempty">' +
      (isAdmin()
        ? '참여한 프로젝트가 없어요. 오른쪽 위 + 프로젝트 로 만들어요.'
        : '참여한 프로젝트가 없어요. 관리자가 초대하면 여기 보여요.') +
      '</p>' +
      pjOtherHTML() +
      '</div>'
    );
  h += '<p class="lbl">진행 중 ' + on.length + '</p>';
  h += on.length
    ? '<div class="pjgrid">' + on.map(pjCard).join('') + '</div>'
    : '<p class="small muted">진행 중인 프로젝트가 없어요.</p>';
  if (dn.length)
    h +=
      '<button class="tg pjdone" data-act="showdone" aria-expanded="' +
      !!S.showDone +
      '">' +
      (S.showDone ? '▾' : '▸') +
      ' 완료된 프로젝트 ' +
      dn.length +
      '</button>' +
      (S.showDone ? '<div class="pjgrid">' + dn.map(pjCard).join('') + '</div>' : '');
  return h + pjOtherHTML() + '</div>';
}
/* 관리자: 내가 멤버가 아닌 프로젝트 (예전 관리자 탭 '채널 · 프로젝트'에서 옮김 · 원제님 2026-12-20)
   비공개라 내용은 못 보고 이름·멤버 수만 → 설정(멤버·완료·지우기) */
function pjOtherHTML() {
  if (!isAdmin()) return '';
  var L = S.channels
    .filter((c) => c.kind === 'proj' && !joined(c))
    .sort((a, b) => !!a.done - !!b.done || (a.name || '').localeCompare(b.name || '', 'ko'));
  if (!L.length) return '';
  return (
    '<button class="tg pjdone" data-act="pjother" aria-expanded="' +
    !!C.pjOther +
    '">' +
    (C.pjOther ? '▾' : '▸') +
    ' 참여하지 않은 프로젝트 ' +
    L.length +
    '</button>' +
    (C.pjOther
      ? '<div class="pjoth">' +
        L.map(function (c) {
          return (
            '<div class="srow"><div class="who"><b>' +
            esc(c.name) +
            (c.done ? ' <span class="pill">완료</span>' : '') +
            '</b><span class="small muted">멤버 ' +
            (c.mem || []).length +
            '명</span></div><button class="btn sm ghost" data-act="cset" data-id="' +
            esc(c.id) +
            '">설정</button></div>'
          );
        }).join('') +
        '<p class="small muted" style="margin:0">비공개라 내용은 멤버만 봐요. 설정에서 나를 멤버로 넣으면 들어갈 수 있어요.</p></div>'
      : '')
  );
}
function todoHTML() {
  startCal();
  var t = today(),
    open = (C.todo || []).filter((x) => !x.done),
    done = (C.todo || [])
      .filter((x) => x.done)
      .sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0))
      .slice(0, 20),
    sorted = open
      .slice()
      .sort(
        (a, b) =>
          ((a.due || '9') + (a.dueT || '')).localeCompare((b.due || '9') + (b.dueT || '')) || (a.at || 0) - (b.at || 0),
      ),
    proj = [];
  Object.keys(C.ptask || {})
    .filter((cid) => !(chan(cid) || {}).done)
    .forEach((cid) => (C.ptask[cid] || []).forEach((x) => proj.push(x)));
  var h =
    '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>To Do List</h2></div><div class="page tdpage"><div class="tdadd"><input class="inp" id="td-new" maxlength="120" placeholder="할 일 적기 (Enter)"><label class="tddue"><span>기한</span><input class="inp" type="date" id="td-new-due" aria-label="기한"></label><button class="btn" data-act="tdadd" aria-label="더하기">' +
    ic('plus') +
    '</button></div>';
  /* 기한이 급한 것부터 (지난 것 → 오늘 → 가까운 날 → 기한 없음) */
  h += sorted.map(todoRow).join('');
  if (!open.length)
    h +=
      '<p class="small muted tdempty">할 일이 없어요. 위 칸에 적고 Enter를 눌러요.<br>메시지 메뉴의 "할 일로 만들기"로도 더할 수 있어요.</p>';
  if (proj.length)
    h +=
      '<p class="lbl">내 프로젝트 업무 ' +
      proj.length +
      '</p>' +
      proj
        .sort((a, b) => a.due.localeCompare(b.due))
        .map(function (x) {
          var c = chan(x.cid);
          return (
            '<button class="lkrow" data-act="gotask" data-v="' +
            esc(x.cid + '/' + x.id) +
            '">▦ ' +
            esc(x.title) +
            ' <small class="' +
            (x.due < t ? 'late' : 'muted') +
            '">' +
            md(x.due) +
            (c ? ' · ' + esc(c.name) : '') +
            '</small></button>'
          );
        })
        .join('');
  if (done.length)
    h +=
      '<details class="tddone"><summary class="lbl">완료 ' +
      done.length +
      '</summary>' +
      done.map(todoRow).join('') +
      '</details>';
  return h + '</div>';
}
/* 왼쪽 끝 기한 칸: 날짜 + D-n */
function dueCell(x) {
  if (!x.due) return '<span class="tdd none">기한 없음</span>';
  var n = Math.round((pk(x.due) - pk(today())) / 86400000),
    lab = x.done ? '' : n < 0 ? n * -1 + '일 지남' : n === 0 ? '오늘' : 'D-' + n;
  return (
    '<span class="tdd' +
    (!x.done && n < 0 ? ' late' : !x.done && n <= 1 ? ' soon' : '') +
    '"><b>' +
    md(x.due).replace(/ \(.\)/, '') +
    '</b><small>' +
    (lab || WD[pk(x.due).getDay()]) +
    '</small></span>'
  );
}
function todoRow(x) {
  var ed = C.tdEdit === x.id;
  var h =
    '<div class="tdr' +
    (x.done ? ' done' : '') +
    '">' +
    dueCell(x) +
    '<button class="sbck' +
    popStyle('td' + x.id) +
    '" data-act="tdck" data-v="' +
    esc(x.id) +
    '" role="checkbox" aria-checked="' +
    !!x.done +
    '" aria-label="' +
    esc(x.title) +
    ' 끝냄"><span>' +
    (x.done ? ic('check') : '') +
    '</span></button><button class="tdt" data-act="tdedit" data-v="' +
    esc(x.id) +
    '"><span>' +
    esc(x.title) +
    '</span>' +
    (x.dueT || x.rem
      ? '<small class="muted">' + (x.dueT ? hm24(x.dueT) : '') + (x.rem ? ' 🔔' : '') + '</small>'
      : '') +
    (x.link ? '<small class="muted">💬 메시지</small>' : '') +
    '</button></div>';
  if (ed)
    h +=
      '<div class="tded"><input class="inp" id="tde-title" maxlength="120" aria-label="내용" value="' +
      esc(x.title) +
      '"><div class="row"><label class="tddue"><span>기한</span><input class="inp" type="date" id="tde-due" value="' +
      esc(x.due || '') +
      '" aria-label="기한"></label><input class="inp" type="time" id="tde-t" value="' +
      esc(x.dueT || '') +
      '" aria-label="시각"><select class="inp" id="tde-rem" aria-label="알림">' +
      ALARMS.map(
        (a) => '<option value="' + a[0] + '"' + (+x.rem === a[0] ? ' selected' : '') + '>' + a[1] + '</option>',
      ).join('') +
      '</select></div><textarea class="inp" id="tde-memo" rows="2" maxlength="500" placeholder="메모">' +
      esc(x.memo || '') +
      '</textarea><div class="row"><button class="btn" data-act="tdsave" data-v="' +
      esc(x.id) +
      '">저장</button>' +
      (x.link
        ? '<button class="btn ghost" data-act="gomsg" data-v="' +
          esc([x.link.k, x.link.cid, x.link.mid, x.link.rid || ''].join('/')) +
          '">메시지 보기</button>'
        : '') +
      '<span class="sp"></span><button class="btn ghost" data-act="tddel" data-v="' +
      esc(x.id) +
      '">지우기</button></div></div>';
  return h;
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

/* ── 클릭 ── */
function calActs(a, b, id, v) {
  if (a === 'pjhome' || a === 'alltkopen') {
    S.view = { k: 'pjs', t: a === 'alltkopen' || v === 'tk' ? 'tk' : 'list' };
    S.pane = 'conv';
    S.calDay = false;
    render();
    return true;
  }
  if (a === 'atf') {
    C.atf = v;
    render();
    return true;
  }
  if (a === 'atd') {
    C.atd = !C.atd;
    render();
    return true;
  }
  if (a === 'todoopen') {
    S.view = { k: 'todo' };
    S.pane = 'conv';
    S.calDay = false;
    render();
    return true;
  }
  if (a === 'calmode' && v === 'admin') {
    /* 캘린더 관리 = 관리자 탭 → 근무 (원제님 2026-12-20) */
    S.tab = 'admin';
    S.admt = 'work';
    S.view = null;
    S.calDay = false;
    S.tpane = 'conv';
    render();
    return true;
  }
  if (a === 'calmode') {
    C.mode = v;
    if (v === 'off') C.offPick = {};
    C.evForm = null;
    S.calDay = false;
    if (S.pane === 'thread') S.pane = 'conv';
    render();
    var pg = document.querySelector('.main .page');
    if (pg) pg.scrollTop = 0;
    return true;
  }
  if (a === 'caladd') {
    C.addF = { s: v || today() };
    return (calActs('calmode', b, id, 'add'), setTimeout(focusId('my-title'), 0), true);
  }
  if (a === 'admday') {
    C.atab = 'brk';
    C.bDay = v;
    C.ym = v.slice(0, 7);
    return calActs('calmode', b, id, 'admin');
  }
  if (a === 'atab') {
    C.atab = v;
    C.evForm = null;
    render();
    var pg2 = document.querySelector('.main .page');
    if (pg2) pg2.scrollTop = 0;
    return true;
  }
  if (a === 'offpick') {
    C.offPick = C.offPick || {};
    if (C.offPick[v]) delete C.offPick[v];
    else C.offPick[v] = true;
    var keepMemo = (document.getElementById('off-memo') || {}).value || '';
    C.offKind = (document.getElementById('off-kind') || {}).value || '';
    render();
    var mm = document.getElementById('off-memo');
    if (mm) mm.value = keepMemo;
    return true;
  }
  if (a === 'offsend') return (offSend(), true);
  if (a === 'offlt') {
    var keepMemo2 = (document.getElementById('off-memo') || {}).value || '';
    C.offKind = (document.getElementById('off-kind') || {}).value || '';
    C.offLt = v;
    render();
    var mm2 = document.getElementById('off-memo');
    if (mm2) mm2.value = keepMemo2;
    return true;
  }
  if (a === 'apick') {
    C.aPick = C.aPick === v ? '' : v;
    C.aType = '';
    render();
    return true;
  }
  if (a === 'pjother') {
    C.pjOther = !C.pjOther;
    render();
    return true;
  }
  if (a === 'atype') {
    C.aType = v;
    render();
    return true;
  }
  if (a === 'ashift') {
    /* 근무 종류 (원제님 2026-12-20): 같은 종류면 빼고 · 다른 종류면 바꾸고 · 없으면 고른 종류로 넣어요
       고정 근무 요일 + 기본 종류 = 값 없음(규칙대로) · 고정 요일을 빼면 'x' */
    if (!C.aPick) return true;
    var ac0 = crewById(C.aPick),
      on = onDay(C.aPick, v),
      fx = fixedOn(ac0, v),
      cur = (dayData(v).a || {})[C.aPick],
      want = aType(C.aPick),
      def = typeOf(ac0, '', types());
    if (on && typeOf(ac0, cur, types()) === want) shiftSet(v, C.aPick, fx ? 'x' : '');
    else shiftSet(v, C.aPick, fx && want === def ? '' : want);
    return true;
  }
  if (a === 'tyadd' && isAdmin()) {
    var T2 = types().map((x) => Object.assign({}, x));
    var nn2 = '근무 ' + (T2.length + 1);
    T2.push({ id: nn2, from: '12:00', to: '21:00' });
    dref('cal/cfg').set({ types: T2 }, { merge: true }).catch(fail);
    return true;
  }
  if (a === 'tydel' && isAdmin()) {
    var T3 = types().filter((x, i) => i !== +v);
    if (!T3.length) return true;
    if (C.tyDel !== v) {
      C.tyDel = v;
      render();
      return true;
    }
    C.tyDel = null;
    dref('cal/cfg').set({ types: T3 }, { merge: true }).catch(fail);
    return true;
  }
  if (a === 'bday') {
    C.bDay = addD(C.bDay || today(), +v);
    C.ym = C.bDay.slice(0, 7);
    render();
    return true;
  }
  if (a === 'brkclear') {
    /* 이날 직접 고친 것 지우기 → 다시 자동 */
    var cref = dref('shifts/' + C.bDay.slice(0, 7));
    cref.update(new firebase.firestore.FieldPath('d', C.bDay, 'b'), FV.delete()).catch(fail);
    return true;
  }
  if (a === 'crewday') {
    /* 오늘부터 새 규칙 (지난 날은 예전 규칙 그대로) */
    var dp = v.split('|'),
      wd = +dp[1],
      t0 = today();
    saveCrew(
      crewAll().map(function (c) {
        if (c.id !== dp[0]) return c;
        var d = curDays(c).slice(),
          i = d.indexOf(wd);
        if (i >= 0) d.splice(i, 1);
        else d.push(wd);
        d.sort();
        var H = c.dh || [],
          last = H[H.length - 1],
          /* 앞으로 시작하는 규칙(계약 갱신 등)을 보고 있었으면 그 규칙의 요일만 고쳐요 (시작일은 그대로) */
          dh =
            last && last.f > t0
              ? H.slice(0, -1).concat([{ f: last.f, d: d }])
              : H.filter((x) => x.f < t0).concat([{ f: t0, d: d }]);
        return Object.assign({}, c, { dh: dh });
      }),
    );
    return true;
  }
  if (a === 'fixset') {
    var fp = v.split('|');
    saveCrew(crewAll().map((c) => (c.id === fp[0] ? Object.assign({}, c, { fix: +fp[1] || 0 }) : c)));
    return true;
  }
  if (a === 'offokall') {
    var bt = db.batch();
    (C.off || [])
      .filter((o) => o.st === 'wait')
      .forEach(function (o) {
        bt.update(dcol('offreq').doc(o.id), { st: 'ok', dec: S.u.uid, decAt: Date.now() });
      });
    bt.commit().then(function () {
      toast('모두 승인했어요');
    }, fail);
    return true;
  }
  if (a === 'calym') {
    C.ym = ymAdd(C.ym, +v);
    render();
    return true;
  }
  if (a === 'caltoday') {
    C.ym = today().slice(0, 7);
    render();
    return true;
  }
  if (a === 'gcal') {
    S.calVis = null;
    S.gcal = { busy: true };
    gcalCall('get');
    return true;
  }
  if (a === 'gcalx') return ((S.gcal = null), renderOverlay(), true);
  if (a === 'gcalnew') {
    /* 이미 주소가 있으면 두 번 눌러야 바꿔요 (예전 주소는 바로 끊겨서) */
    if (S.gcal && S.gcal.key && !S.gcal.sure) {
      S.gcal.sure = true;
      renderOverlay();
      return true;
    }
    return (gcalCall('new'), true);
  }
  if (a === 'gcaloff')
    return (
      gcalCall('off').then(
        () =>
          !(S.gcal && S.gcal.err) && toast('구글 캘린더 연결을 끊었어요. 구글 캘린더에서도 그 캘린더를 지워 주세요'),
      ),
      true
    );
  if (a === 'ginsave') {
    var gu = document.getElementById('gin-url');
    if (!gu || !gu.value.trim()) return (toast('주소를 붙여 넣어 주세요'), true);
    return (ginCall({ act: 'save', url: gu.value.trim() }), true);
  }
  if (a === 'ginsync') return (ginCall({ act: 'sync' }), true);
  if (a === 'ginoff') {
    if (!(S.gin && S.gin.sure)) {
      S.gin = Object.assign(S.gin || {}, { sure: true });
      renderOverlay();
      return true;
    }
    return (ginCall({ act: 'off' }), true);
  }
  if (a === 'rlnew') {
    /* 이미 링크가 있으면 두 번 눌러야 바꿔요 (예전 링크는 바로 끊겨서) */
    if (C.rl && C.rl.key && !C.rl.sure) return ((C.rl.sure = true), render(), true);
    return (rlCall('new'), true);
  }
  if (a === 'rloff') return (rlCall('off').then(() => !(C.rl && C.rl.err) && toast('보고용 링크를 끊었어요')), true);
  if (a === 'gcalcopy') {
    (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(
      () => toast('주소를 복사했어요'),
      () => toast('복사하지 못했어요. 길게 눌러 직접 복사해 주세요'),
    );
    return true;
  }
  if (a === 'calpjall') {
    var VP = vis();
    VP.pjAll = v === '1';
    setPref('cal', VP);
    return true;
  }
  if (a === 'calvis') {
    C.visOpen = !C.visOpen;
    S.sheet = null;
    S.calVis = !S.calVis;
    render();
    return true;
  }
  if (a === 'calday') {
    C.sel = v;
    S.calDay = true;
    S.thread = S.task = S.prof = null;
    S.pane = narrow() ? 'thread' : S.pane;
    render();
    return true;
  }
  if (a === 'calclose') {
    S.calDay = false;
    if (S.pane === 'thread') S.pane = 'conv';
    render();
    return true;
  }
  if (a === 'brkcyc') {
    /* 이날만: 지금 자동 결과를 그대로 저장하고 그 사람만 A → B → C */
    var bm = Object.assign({}, brkOf(C.bDay).m);
    bm[v] = (bm[v] % 3) + 1;
    brkSet(C.bDay, bm);
    return true;
  }
  if (a === 'evnew') {
    C.evForm = { s: today() };
    render();
    return true;
  }
  if (a === 'evedit') {
    C.evForm = Object.assign({}, (C.ev || []).filter((e) => e.id === v)[0] || {});
    render();
    return true;
  }
  if (a === 'evcancel') {
    C.evForm = null;
    render();
    return true;
  }
  if (a === 'evsave') {
    var g2 = function (x) {
        var e = document.getElementById(x);
        return e ? e.value.trim() : '';
      },
      ev = {
        id: C.evForm.id || newId(),
        title: g2('ev-title'),
        s: g2('ev-s'),
        e: g2('ev-e'),
        t1: g2('ev-t1'),
        t2: g2('ev-t2'),
        memo: g2('ev-memo'),
      };
    if (!ev.title || !ev.s) return (toast('이름과 시작일을 적어 주세요'), true);
    if (ev.e && ev.e < ev.s) ev.e = '';
    var L2 = (C.ev || []).filter((e) => e.id !== ev.id).concat([ev]);
    C.evForm = null;
    listSave('cal/events', C.ev || [], L2).then(function () {
      toast('매장 일정을 저장했어요');
    }, fail);
    render();
    return true;
  }
  if (a === 'evdel') {
    if (C.evDel !== v) {
      C.evDel = v;
      render();
      return true;
    }
    C.evDel = null;
    listSave(
      'cal/events',
      C.ev || [],
      (C.ev || []).filter((e) => e.id !== v),
    ).catch(fail);
    return true;
  }
  if (a === 'offok' || a === 'offno') {
    /* 반려는 두 번 눌러요 — 바로 직원에게 알림이 가고 되돌릴 수 없어서 (원제님 2026-12-11 검수 C6) */
    if (a === 'offno' && C.noAsk !== v) {
      C.noAsk = v;
      render();
      return true;
    }
    C.noAsk = null;
    dcol('offreq')
      .doc(v)
      .update({ st: a === 'offok' ? 'ok' : 'no', dec: S.u.uid, decAt: Date.now() })
      .then(function () {
        toast(a === 'offok' ? '승인했어요' : '반려했어요');
      }, fail);
    return true;
  }
  if (a === 'offdel') {
    dcol('offreq')
      .doc(v)
      .delete()
      .then(function () {
        toast('휴무 신청을 지웠어요');
      }, fail);
    return true;
  }
  if (a === 'myadd') {
    var t = document.getElementById('my-title'),
      t1 = document.getElementById('my-t1'),
      rm = document.getElementById('my-rem'),
      sd = document.getElementById('my-s'),
      ed = document.getElementById('my-e');
    if (!t || !t.value.trim()) return (toast('내용을 적어 주세요'), true);
    if (!sd || !sd.value) return (toast('날짜를 골라 주세요'), true);
    if (ed && ed.value && ed.value < sd.value) return (toast('끝나는 날이 시작하는 날보다 앞이에요'), true);
    var eid = newId(),
      o2 = {
        title: t.value.trim().slice(0, 80),
        s: sd.value,
        /* 여러 날 일정 (원제님 2026-12-03): 끝나는 날이 시작일보다 뒤일 때만 */
        e: ed && ed.value > sd.value ? ed.value : '',
        t1: (t1 && t1.value) || '',
        rem: +((rm && rm.value) || 0),
        at: Date.now(),
      };
    db.collection('users')
      .doc(S.u.uid)
      .collection('cal')
      .doc(eid)
      .set(o2)
      .then(function () {
        setRem('ev_' + eid, '📅 ' + o2.title, o2.s, o2.t1, o2.rem);
        toast(md(o2.s) + (o2.e ? '~' + md(o2.e) : '') + ' 일정을 더했어요');
      }, fail);
    C.ym = o2.s.slice(0, 7);
    C.sel = o2.s;
    calActs('calmode', b, id, 'month');
    return true;
  }
  if (a === 'mydel') {
    db.collection('users').doc(S.u.uid).collection('cal').doc(v).delete().catch(fail);
    remRef('ev_' + v)
      .delete()
      .catch(noop);
    return true;
  }
  if (a === 'crewadd') {
    var n = document.getElementById('crew-new');
    if (!n || !n.value.trim()) return true;
    saveCrew(crewAll().concat([{ id: newId(), name: n.value.trim().slice(0, 20) }]));
    return true;
  }
  if (a === 'calpick') {
    C.pick = C.pick === v ? '' : v;
    render();
    /* 휴대폰 서랍은 다시 그리지 않고 눌림 표시만 (서랍이 다시 미끄러져 들어오지 않게) */
    document.querySelectorAll('.cdrawer [data-act="calpick"]').forEach(function (x) {
      x.setAttribute('aria-pressed', String((x.getAttribute('data-v') || '') === C.pick));
    });
    return true;
  }
  if (a === 'crewgone') {
    if (C.goneAsk !== v) {
      C.goneAsk = v;
      render();
      return true;
    }
    C.goneAsk = null;
    saveCrew(crewAll().map((c) => (c.id === v ? Object.assign({}, c, { gone: today() }) : c)));
    return true;
  }
  if (a === 'tdadd') return (addTodo(), true);
  if (a === 'tdck') {
    var x = (C.todo || []).filter((q) => q.id === v)[0];
    if (!x) return true;
    if (!x.done) mark('td' + v);
    db.collection('users')
      .doc(S.u.uid)
      .collection('todo')
      .doc(v)
      .update({ done: !x.done, doneAt: !x.done ? Date.now() : 0 })
      .catch(fail);
    if (!x.done)
      remRef('td_' + v)
        .delete()
        .catch(noop);
    return true;
  }
  if (a === 'tdedit') {
    C.tdEdit = C.tdEdit === v ? null : v;
    render();
    return true;
  }
  if (a === 'tdsave') {
    var gv = function (x) {
        var e = document.getElementById(x);
        return e ? e.value.trim() : '';
      },
      up = {
        title: gv('tde-title').slice(0, 120) || '할 일',
        due: gv('tde-due'),
        dueT: gv('tde-t'),
        rem: +gv('tde-rem') || 0,
        memo: gv('tde-memo').slice(0, 500),
      };
    C.tdEdit = null;
    db.collection('users')
      .doc(S.u.uid)
      .collection('todo')
      .doc(v)
      .update(up)
      .then(function () {
        setRem('td_' + v, '✅ ' + up.title, up.due, up.dueT, up.rem);
      }, fail);
    render();
    return true;
  }
  if (a === 'tddel') {
    C.tdEdit = null;
    db.collection('users').doc(S.u.uid).collection('todo').doc(v).delete().catch(fail);
    remRef('td_' + v)
      .delete()
      .catch(noop);
    return true;
  }
  if (a === 'gotask') {
    var gp = v.split('/');
    S.calDay = false;
    jump({ k: 'c', id: gp[0], task: gp[1] });
    return true;
  }
  if (a === 'totodo') {
    var mx = findMsg(id, b.getAttribute('data-rid') || '');
    if (mx && S.view) todoFromMsg(mx, S.view.k, S.view.id, id, b.getAttribute('data-rid') || '');
    return true;
  }
  return false;
}
function focusId(x) {
  return function () {
    var e = document.getElementById(x);
    if (e && !narrow()) e.focus();
  };
}
function offSend() {
  var me = myCrew(),
    days = Object.keys(C.offPick || {}).sort(),
    memo = ((document.getElementById('off-memo') || {}).value || '').trim().slice(0, 60),
    kind = (document.getElementById('off-kind') || {}).value || '',
    plain = kind === 'off';
  if (!PART[kind]) kind = '';
  if (!me || !days.length) return;
  /* 연차·월차: 고른 칸 · 모자라면 막아요 (원제님 2026-12-14) */
  var lt = '';
  if (lvMine(S.email) && kind !== 'early' && !plain) {
    C.offKind = kind;
    lt = offLtPick(days).cur;
    var la = lvArgs(S.email),
      why = lvCheck(la.cfg, la.lv, la.hire, C.off, S.email, days, kind, lt);
    if (why) return toast(why);
  }
  var bt = db.batch();
  days.forEach(function (k) {
    var o = {
      email: S.email,
      crew: me.id,
      name: me.name,
      date: k,
      memo: memo,
      st: 'wait',
      at: Date.now(),
      by: S.u.uid,
    };
    if (kind) o.kind = kind;
    if (lt) o.lt = lt;
    bt.set(dcol('offreq').doc(), o);
  });
  /* 두 번 눌러도 한 번만 (원제님 2026-12-11 검수 C4): 고른 날을 먼저 비우고, 실패하면 되돌려요 */
  var kept = C.offPick;
  C.offPick = {};
  bt.commit().then(
    function () {
      toast(
        days.length +
          '일 ' +
          (PART[kind] || '휴무') +
          (lt ? ' (' + LT[lt] + ')' : '') +
          ' 신청했어요 · 관리자 승인 대기',
      );
      C.offKind = '';
      C.offLt = '';
      C.mode = 'month';
      render();
    },
    function (e) {
      C.offPick = kept;
      render();
      fail(e);
    },
  );
}
function addTodo() {
  var t = document.getElementById('td-new'),
    d = document.getElementById('td-new-due');
  if (!t || !t.value.trim()) return;
  db.collection('users')
    .doc(S.u.uid)
    .collection('todo')
    .add({
      title: t.value.trim().slice(0, 120),
      due: (d && d.value) || '',
      dueT: '',
      done: false,
      memo: '',
      rem: 0,
      at: Date.now(),
    })
    .catch(fail);
  t.value = '';
  t.focus();
}
/* 메시지 → 할 일로 만들기 */
function todoFromMsg(x, k, cid, mid, rid) {
  db.collection('users')
    .doc(S.u.uid)
    .collection('todo')
    .add({
      title: String(x.text || '메시지')
        .replace(/\s+/g, ' ')
        .slice(0, 120),
      due: '',
      dueT: '',
      done: false,
      memo: '',
      rem: 0,
      at: Date.now(),
      link: { k: k, cid: cid, mid: mid, rid: rid || '' },
    })
    .then(function () {
      toast('할 일로 만들었어요 ✅');
    }, fail);
}
/* 입력: 근무 명단·근무 종류·휴무 규칙 칸은 나오면 저장 · 할 일은 Enter */
document.addEventListener('change', function (ev) {
  var t = ev.target;
  /* 휴무 종류를 바꾸면 연차·월차 칸을 다시 (반차 0.5 · Off Early 는 안 셈) */
  if (t.id === 'off-kind' && lvMine(S.email)) {
    var km = (document.getElementById('off-memo') || {}).value || '';
    C.offKind = t.value || '';
    render();
    var kmm = document.getElementById('off-memo');
    if (kmm) kmm.value = km;
  }
  if (t.hasAttribute && t.hasAttribute('data-crew') && isAdmin()) {
    var cid = t.getAttribute('data-crew'),
      f = t.getAttribute('data-f');
    saveCrew(
      crewAll().map(function (c) {
        if (c.id !== cid) return c;
        var o = Object.assign({}, c);
        o[f] = f === 'fix' ? +t.value || 0 : t.value.trim();
        return o;
      }),
    );
  }
  if (t.hasAttribute && t.hasAttribute('data-ty') && isAdmin()) {
    var T = types().map((x) => Object.assign({}, x));
    T[+t.getAttribute('data-ty')][t.getAttribute('data-f')] = t.value.trim();
    dref('cal/cfg').set({ types: T }, { merge: true }).catch(fail);
  }
  if (t.id === 'b-date' && t.value) {
    C.bDay = t.value;
    C.ym = t.value.slice(0, 7);
    render();
  }
  if (t.getAttribute && t.getAttribute('data-act') === 'calvisck') {
    var V = vis();
    V[t.getAttribute('data-v')] = t.checked;
    setPref('cal', V);
  }
});
document.addEventListener('keydown', function (ev) {
  if (ev.target && ev.target.id === 'td-new' && ev.key === 'Enter' && !ev.isComposing) {
    ev.preventDefault();
    addTodo();
  }
});
/* 휴대폰: 보기(캘린더 켜고 끄기) 창 */
/* ── 📅 구글 캘린더에 연결 (선택) ──
   내 전용 구독 주소(.ics)를 구글 캘린더 '다른 캘린더 + → URL로 추가'에 넣으면, 내 근무·승인된 휴무·내 일정·매장 일정가 구글 캘린더에 보여요.
   한쪽 방향(앱 → 구글) · 구글이 몇 시간마다 새로 가져가요 · 서버 calFeed(주소 만들기·새로·끊기)·ical(주소) */
var GC_EMU = import.meta.env.VITE_EMU === '1';
function gcalUrl(k) {
  return (
    (GC_EMU
      ? 'http://127.0.0.1:5001/demo-sodam/asia-northeast3/ical/'
      : 'https://asia-northeast3-sodam-notify.cloudfunctions.net/ical/') +
    k +
    '.ics'
  );
}
/* 📋 보고용 근무자 명단 링크 (관리자, 원제님 2026-12-04): 로그인 없이 날짜별 근무자 이름만 보는 주소 · 서버 rosterLink·roster */
function rosterUrl(k) {
  return (
    (GC_EMU
      ? 'http://127.0.0.1:5001/demo-sodam/asia-northeast3/roster/'
      : 'https://asia-northeast3-sodam-notify.cloudfunctions.net/roster/') + k
  );
}
function rlCall(act) {
  C.rl = Object.assign(C.rl || {}, { busy: true, err: '' });
  render();
  return fns
    .httpsCallable('rosterLink')({ act: act })
    .then(
      function (r) {
        C.rl = { key: (r.data && r.data.key) || '', busy: false };
        render();
      },
      function (e) {
        C.rl = { key: (C.rl && C.rl.key) || '', busy: false, err: errMsg(e) };
        render();
      },
    );
}
function rosterLinkHTML() {
  if (!C.rl) setTimeout(() => !C.rl && rlCall('get'));
  var g = C.rl || { busy: true },
    u = g.key ? rosterUrl(g.key) : '';
  return (
    '<div class="card"><h3>📋 보고용 근무자 명단 링크</h3><p class="small muted" style="margin:0">로그인 없이 링크만 있으면 날짜별 근무자 <b>이름만</b> 보는 페이지예요(휴무 신청·휴게조·연락처 등은 안 보여요). 열 때마다 최신 근무표예요.</p>' +
    (g.busy && !g.key
      ? '<p class="small muted">불러오는 중…</p>'
      : g.key
        ? '<div class="connem"><code class="hkurl">' +
          esc(u) +
          '</code><button class="btn sm" data-act="gcalcopy" data-v="' +
          esc(u) +
          '">' +
          ic('copy') +
          ' 복사</button></div><div class="obtns"><a class="btn sm ghost" href="' +
          esc(u) +
          '" target="_blank" rel="noopener">열어 보기</a><button class="btn sm ' +
          (g.sure ? 'danger' : 'ghost') +
          '" data-act="rlnew"' +
          (g.busy ? ' disabled' : '') +
          '>' +
          (g.sure ? '정말 새로 만들기 (예전 링크 끊김)' : '새로 만들기') +
          '</button><button class="btn sm ghost" data-act="rloff"' +
          (g.busy ? ' disabled' : '') +
          '>링크 끊기</button></div>'
        : '<div class="obtns"><button class="btn" data-act="rlnew"' +
          (g.busy ? ' disabled' : '') +
          '>보고용 링크 만들기</button></div>') +
    (g.err ? '<p class="small" style="color:var(--bad);margin:0">' + esc(g.err) + '</p>' : '') +
    '</div>'
  );
}
function gcalCall(act) {
  S.gcal = Object.assign(S.gcal || {}, { busy: true });
  renderOverlay();
  return fns
    .httpsCallable('calFeed')({ act: act })
    .then(
      function (r) {
        S.gcal = { key: (r.data && r.data.key) || '', busy: false };
        renderOverlay();
      },
      function (e) {
        S.gcal = { key: (S.gcal && S.gcal.key) || '', busy: false, err: errMsg(e) };
        renderOverlay();
      },
    );
}
function gcalHTML() {
  var g = S.gcal || {},
    u = g.key ? gcalUrl(g.key) : '';
  return (
    '<div class="ovbg" data-act="gcalx"></div><div class="dlg gcaldlg" role="dialog" aria-label="구글 캘린더 연결"><div class="dlg-hd"><h3>📅 구글 캘린더 연결</h3><button class="btn sm ghost" data-act="gcalx">닫기</button></div>' +
    '<h4 class="ginh first">앱 → 구글 <span class="small muted">앱 일정을 구글 캘린더에서 보기</span></h4><p class="small muted" style="margin:0">선택이에요. 연결하면 <b>내 근무 · 승인된 휴무 · 내 일정 · 매장 일정</b>가 내 구글 캘린더에 보여요. 앱 → 구글 한쪽으로만 가고, 구글이 몇 시간마다 새로 가져가요.</p>' +
    (g.busy && !g.key
      ? '<p class="small muted">불러오는 중…</p>'
      : g.key
        ? '<ol class="gcsteps small"><li>아래 주소를 복사해요</li><li>컴퓨터에서 구글 캘린더 → 왼쪽 <b>다른 캘린더 +</b> → <b>URL로 추가</b></li><li>주소를 붙여 넣고 <b>캘린더 추가</b> (휴대폰 구글 캘린더 앱에도 같이 보여요)</li></ol>' +
          '<div class="connem"><code class="hkurl">' +
          esc(u) +
          '</code><button class="btn sm" data-act="gcalcopy" data-v="' +
          esc(u) +
          '">' +
          ic('copy') +
          ' 복사</button></div>' +
          '<div class="obtns"><a class="btn ghost" href="https://calendar.google.com/calendar/r/settings/addbyurl" target="_blank" rel="noopener">구글 캘린더 열기</a></div>' +
          '<p class="small muted" style="margin:0">주소를 아는 사람은 내 일정을 볼 수 있어요. 남에게 보내지 말고, 새었으면 <b>주소 새로 만들기</b>로 바꿔요(예전 주소는 바로 끊겨요).</p>' +
          '<div class="obtns"><button class="btn sm ' +
          (g.sure ? 'danger' : 'ghost') +
          '" data-act="gcalnew"' +
          (g.busy ? ' disabled' : '') +
          '>' +
          (g.sure ? '정말 새로 만들기 (예전 주소 끊김)' : '주소 새로 만들기') +
          '</button><button class="btn sm ghost" data-act="gcaloff"' +
          (g.busy ? ' disabled' : '') +
          '>연결 끊기</button></div>'
        : '<div class="obtns"><button class="btn" data-act="gcalnew"' +
          (g.busy ? ' disabled' : '') +
          '>내 주소 만들기</button></div>') +
    (g.err ? '<p class="small" style="color:var(--bad);margin:0">' + esc(g.err) + '</p>' : '') +
    ginHTML() +
    '</div>'
  );
}
/* ── 구글 → 앱: 내 구글 캘린더 일정을 앱 캘린더에서 보기 (원제님 2026-12-03) ──
   구글 캘린더의 'iCal 형식의 비공개 주소'를 붙여 넣으면 서버(gcalPull)가 30분마다 가져와요 · 나만 봐요 */
function agoTxt(ms) {
  var m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? '방금' : m < 60 ? m + '분 전' : Math.round(m / 60) + '시간 전';
}
function ginHTML() {
  var G = S.gin || {},
    on = !!(C.gc && C.gc.list);
  var h = '<h4 class="ginh">구글 → 앱 <span class="small muted">내 구글 일정을 앱 캘린더에서 보기</span></h4>';
  if (on)
    h +=
      '<p class="small" style="margin:0">✅ 구글 일정 <b>' +
      (C.gc.n || 0) +
      '개</b>를 보고 있어요 · ' +
      agoTxt(C.gc.at || 0) +
      ' 가져옴 · 30분마다 새로 가져와요</p>' +
      (C.gc.err
        ? '<p class="small" style="color:var(--bad);margin:0">마지막 가져오기 실패: ' + esc(C.gc.err) + '</p>'
        : '') +
      '<div class="obtns"><button class="btn sm ghost" data-act="ginsync"' +
      (G.busy ? ' disabled' : '') +
      '>지금 다시 가져오기</button><button class="btn sm ' +
      (G.sure ? 'danger' : 'ghost') +
      '" data-act="ginoff"' +
      (G.busy ? ' disabled' : '') +
      '>' +
      (G.sure ? '정말 끊기' : '연결 끊기') +
      '</button></div>';
  else
    h +=
      '<ol class="gcsteps small"><li>컴퓨터에서 구글 캘린더 → 오른쪽 위 ⚙ <b>설정</b></li><li>왼쪽 <b>내 캘린더의 설정</b>에서 내 캘린더 → <b>캘린더 통합</b></li><li><b>iCal 형식의 비공개 주소</b>를 복사해서 아래에 붙여 넣어요</li></ol>' +
      '<div class="obtns"><a class="btn sm ghost" href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noopener">구글 캘린더 설정 열기</a></div>' +
      '<div class="row"><input class="inp" id="gin-url" type="url" autocomplete="off" spellcheck="false" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" aria-label="구글 캘린더 비공개 주소" style="flex:1 1 200px"><button class="btn" data-act="ginsave"' +
      (G.busy ? ' disabled' : '') +
      '>' +
      (G.busy ? '가져오는 중…' : '가져오기') +
      '</button></div>' +
      '<p class="small muted" style="margin:0">이 주소는 서버에만 두고 아무도(나도) 앱에서 다시 볼 수 없어요. 가져온 일정은 나만 봐요.</p>';
  if (G.err) h += '<p class="small" style="color:var(--bad);margin:0">' + esc(G.err) + '</p>';
  return h;
}
function ginCall(d) {
  S.gin = Object.assign(S.gin || {}, { busy: true, err: '' });
  renderOverlay();
  return fns
    .httpsCallable('gcalPull')(d)
    .then(
      function (r) {
        var x = r.data || {};
        S.gin = { busy: false, err: x.err || '' };
        if (!x.err && d.act === 'save') toast('구글 일정 ' + (x.n || 0) + '개를 가져왔어요');
        if (!x.err && d.act === 'sync') toast('다시 가져왔어요 · ' + (x.n || 0) + '개');
        if (!x.err && d.act === 'off') toast('구글 캘린더 가져오기를 끊었어요');
      },
      function (e) {
        S.gin = { busy: false, err: errMsg(e) };
      },
    )
    .then(function () {
      renderOverlay();
      render();
    });
}
function calVisSheet() {
  var V = vis();
  return (
    '<div class="ovbg" data-act="calvis"></div><div class="cdrawer" role="dialog" aria-label="보일 캘린더"><div class="cdr-h"><b>캘린더</b><button class="ib" data-act="calvis" aria-label="닫기">' +
    ic('x') +
    '</button></div><p class="lbl">보일 캘린더</p><div class="calvis sh">' +
    visL()
      .map(function (x) {
        return (
          '<label class="cvl cv-' +
          x[0] +
          '"><input type="checkbox" data-act="calvisck" data-v="' +
          x[0] +
          '"' +
          (V[x[0]] ? ' checked' : '') +
          '><i></i>' +
          x[1] +
          '</label>'
        );
      })
      .join('') +
    pjScope(V) +
    '</div>' +
    '<button class="cvgc" data-act="gcal">' +
    ic('link') +
    ' 구글 캘린더 연결</button>' +
    (crewAll().length ? '<p class="lbl">사람 골라 보기</p>' + pickHTML('sh') : '') +
    '</div>'
  );
}

/* 전체 업무 묶기 */
document.addEventListener('change', function (ev) {
  if (ev.target.id !== 'atg') return;
  C.atg = ev.target.value;
  render();
});
onActs('cal', 60, calActs);
export { calHTML, calDayHTML, todoHTML, pjHomeHTML, calVisSheet, gcalHTML, calAdmPage, calWaitN };
