/* 📅 캘린더 + ✅ 할 일 (5단계-1 · 2026-11-30)
   데이터 (위치는 store.js 한 곳에서)
   - cal/crew   {list:[{id, name, email, ce 계약 종료일, gone 퇴사일, fix 고정 휴게조 1~3}]}  관리자만 고침
   - cal/cfg    {types:[{id 이름, from, to}], maxOff 같은 날 최대 휴무}
   - cal/events {list:[{id, title, memo, s, e, t1, t2}]}  매장 이벤트
   - shifts/{YYYY-MM} {d:{날짜:{a:{crewId:근무종류}, b:{crewId:휴게조}}}}
   - offreq/{id} {email, crew, name, date, memo, st wait|ok|no, at, by, dec, decAt}  휴무 신청(승인제)
   - users/{uid}/cal/{id} {title, s, t1, memo, rem 분}  내 일정 · users/{uid}/todo/{id} {title, due, dueT, done, doneAt, memo, rem, link}
   - 알림: 내 일정·할 일은 리마인더(users/{uid}/rem/ev_·td_)로 · 휴무 신청·결과는 서버가 */
import { db, firebase, FV } from './firebase.js';
import { esc, toast, errMsg } from './util.js';
import { S, UN, isAdmin, narrow, chan, joined } from './state.js';
import { dref, dcol } from './store.js';
import { render } from './ui/render.js';
import { setPref } from './people.js';
import { ic } from './ui/icons.js';
import { jump, findMsg } from './msgact.js';

var WD = ['일', '월', '화', '수', '목', '금', '토'];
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
var VIS_DEF = { shift: true, off: true, ev: true, mine: true, proj: true, todo: true };
var VIS_L = [
  ['shift', '근무'],
  ['off', '휴무'],
  ['ev', '매장 이벤트'],
  ['mine', '내 일정'],
  ['proj', '프로젝트 마감'],
  ['todo', '내 할 일'],
];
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
function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
function dk(d) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
function pk(k) {
  var p = k.split('-');
  return new Date(+p[0], +p[1] - 1, +p[2]);
}
function add(k, n) {
  var d = pk(k);
  d.setDate(d.getDate() + n);
  return dk(d);
}
function today() {
  return dk(new Date());
}
function md(k) {
  var d = pk(k);
  return d.getMonth() + 1 + '/' + d.getDate() + ' (' + WD[d.getDay()] + ')';
}
function longDay(k) {
  var d = pk(k);
  return d.getMonth() + 1 + '월 ' + d.getDate() + '일 (' + WD[d.getDay()] + ')';
}
function ymAdd(ym, n) {
  var d = pk(ym + '-01');
  d.setMonth(d.getMonth() + n);
  return dk(d).slice(0, 7);
}
function hm12(t) {
  if (!t) return '';
  var p = t.split(':'),
    h = +p[0];
  return (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + ':' + p[1];
}

/* ── 데이터 듣기 ── */
var C = {}; /* 캘린더 상태 (S를 불러올 때 쓰지 않아요: 시작 순서 문제) */
var ON = false,
  MUN = {},
  CU = [];
function startCal() {
  if (ON) return;
  ON = true;
  /* 로그아웃·계정 바꿀 때 구독을 끊고 처음부터 */
  UN.push(function () {
    CU.forEach(function (f) {
      try {
        f();
      } catch (e) {}
    });
    CU = [];
    ON = false;
    MUN = {};
  });
  C.crew = [];
  C.cfg = {};
  C.ev = [];
  C.sh = {};
  C.off = [];
  C.mine = [];
  C.todo = [];
  C.ptask = {};
  C.ym = C.ym || today().slice(0, 7);
  C.mode = C.mode || (narrow() ? 'list' : 'month');
  C.wk = C.wk || weekStart(today());
  var soon = function () {
    if (S.view && (S.view.k === 'cal' || S.view.k === 'todo')) render();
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
  CU.push(
    dcol('offreq')
      .where('date', '>=', ymAdd(today().slice(0, 7), -3) + '-01')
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
        if (S.view && S.view.k === 'cal') render();
      }, noop)),
    );
  });
}
/* 나에게 배정된 프로젝트 업무 (마감일 있는 것) */
function loadProj() {
  (S.channels || [])
    .filter(function (c) {
      return c.kind === 'proj' && joined(c);
    })
    .forEach(function (c) {
      db.collection('channels')
        .doc(c.id)
        .collection('tasks')
        .where('who', 'array-contains', S.email)
        .get()
        .then(function (s) {
          C.ptask[c.id] = s.docs
            .map(function (x) {
              var o = x.data();
              o.id = x.id;
              o.cid = c.id;
              return o;
            })
            .filter(function (t) {
              return t.due && t.st !== 'done';
            });
          if (S.view && (S.view.k === 'cal' || S.view.k === 'todo')) render();
        }, noop);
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
function myCrew() {
  return crewAll().filter(function (c) {
    return c.email && c.email.toLowerCase() === S.email && !c.gone;
  })[0];
}
function dayData(k) {
  var m = C.sh[k.slice(0, 7)] || {};
  return m[k] || {};
}
function workers(k) {
  var a = dayData(k).a || {};
  /* 휴무가 승인된 사람은 그날 근무에서 빠져요 */
  var offOk = (C.off || [])
    .filter(function (o) {
      return o.date === k && o.st === 'ok';
    })
    .map(function (o) {
      return o.crew;
    });
  return Object.keys(a)
    .filter(function (id) {
      return a[id] && offOk.indexOf(id) < 0;
    })
    .map(function (id) {
      return { id: id, t: a[id], c: crewById(id) };
    });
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
      return e.s === k;
    })
    .sort(function (a, b) {
      return (a.t1 || '').localeCompare(b.t1 || '');
    });
}
function todosOn(k) {
  return (C.todo || []).filter(function (t) {
    return t.due === k && !t.done;
  });
}
function projOn(k) {
  var out = [];
  Object.keys(C.ptask || {}).forEach(function (cid) {
    C.ptask[cid].forEach(function (t) {
      if (t.due === k) out.push(t);
    });
  });
  return out;
}
function weekStart(k) {
  var d = pk(k);
  d.setDate(d.getDate() - d.getDay());
  return dk(d);
}
function myDaysIn(ym) {
  var me = myCrew();
  if (!me) return 0;
  var m = C.sh[ym] || {},
    n = 0;
  Object.keys(m).forEach(function (k) {
    if (m[k].a && m[k].a[me.id]) n++;
  });
  return n;
}

/* ── 그리기: 캘린더 (가운데) ── */
function calHTML() {
  startCal();
  watchMonth(C.mode === 'week' ? C.wk.slice(0, 7) : C.ym);
  if (C.mode === 'week') watchMonth(add(C.wk, 6).slice(0, 7));
  var V = vis(),
    adm = isAdmin(),
    me = myCrew();
  var h =
    '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>캘린더</h2>' +
    (adm ? '<button class="btn sm ghost" data-act="calmode" data-v="crew">근무 명단</button>' : '') +
    (narrow() ? '<button class="btn sm ghost" data-act="calvis" aria-label="보일 캘린더 고르기">보기</button>' : '') +
    '</div>';
  h += '<div class="calbar">';
  if (C.mode === 'week')
    h +=
      '<div class="calnav"><button class="ib" data-act="calwk" data-v="-7" aria-label="지난주">' +
      ic('back') +
      '</button><b>' +
      md(C.wk) +
      ' ~ ' +
      md(add(C.wk, 6)) +
      '</b><button class="ib" data-act="calwk" data-v="7" aria-label="다음 주">' +
      ic('chev') +
      '</button></div>';
  else if (C.mode !== 'crew')
    h +=
      '<div class="calnav"><button class="ib" data-act="calym" data-v="-1" aria-label="지난달">' +
      ic('back') +
      '</button><b>' +
      C.ym.replace('-', '년 ') +
      '월</b><button class="ib" data-act="calym" data-v="1" aria-label="다음 달">' +
      ic('chev') +
      '</button><button class="chip" data-act="caltoday">오늘</button></div>';
  h +=
    '<div class="seg cseg" role="tablist">' +
    [
      ['month', '월'],
      ['week', '근무표'],
      ['list', '목록'],
    ]
      .map(function (m) {
        return (
          '<button role="tab" data-act="calmode" data-v="' +
          m[0] +
          '" aria-selected="' +
          (C.mode === m[0]) +
          '">' +
          m[1] +
          '</button>'
        );
      })
      .join('') +
    '</div></div>';
  if (me && C.mode !== 'crew')
    h +=
      '<p class="small muted calme">' +
      esc(me.name) +
      '님 · ' +
      +C.ym.slice(5) +
      '월 근무 <b>' +
      myDaysIn(C.ym) +
      '일</b></p>';
  else if (!me && C.mode !== 'crew' && crewAll().length)
    h +=
      '<p class="small muted calme">근무 명단에 내 Gmail이 연결되지 않았어요. 관리자에게 연결을 요청해 주세요 (휴무 신청에 필요해요).</p>';
  h += '<div class="page calpage">';
  if (!narrow() && C.mode !== 'crew')
    h +=
      '<aside class="calvis">' +
      VIS_L.map(function (x) {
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
      }).join('') +
      '</aside>';
  h += '<div class="calmain">';
  if (C.mode === 'month') h += monthHTML(V);
  else if (C.mode === 'week') h += weekHTML();
  else if (C.mode === 'crew') h += crewHTML();
  else h += listHTML(V);
  h += '</div></div>';
  if (C.mode !== 'crew')
    h +=
      '<div class="calfab"><button class="btn" data-act="calday" data-v="' +
      (C.sel || today()) +
      '" data-x="mine">' +
      ic('plus') +
      ' 일정</button>' +
      (me
        ? '<button class="btn ghost" data-act="calday" data-v="' +
          (C.sel || today()) +
          '" data-x="off">휴무 신청</button>'
        : '') +
      '</div>';
  return h;
}
function cellBits(k, V) {
  var b = [],
    me = myCrew();
  if (V.ev)
    evsOn(k)
      .slice(0, 2)
      .forEach(function (e) {
        b.push('<span class="ce ev">' + esc(e.title) + '</span>');
      });
  if (V.shift) {
    var w = workers(k);
    if (w.length) {
      var mine = me && w.some((x) => x.id === me.id);
      if (narrow()) b.push('<span class="ce sh' + (mine ? ' me' : '') + '">근무 ' + w.length + '</span>');
      else
        b.push(
          '<span class="ce sh">' +
            w
              .slice(0, 6)
              .map(function (x) {
                return (
                  '<i' +
                  (me && x.id === me.id ? ' class="me"' : '') +
                  '>' +
                  esc((x.c && x.c.name) || '?') +
                  (x.t !== '종일' ? '·' + esc(x.t) : '') +
                  '</i>'
                );
              })
              .join('') +
            (w.length > 6 ? '<i>+' + (w.length - 6) + '</i>' : '') +
            '</span>',
        );
    }
  }
  if (V.off) {
    var o = offsOn(k);
    if (o.length)
      b.push(
        '<span class="ce off">휴무 ' +
          (narrow()
            ? o.length
            : o
                .map(function (x) {
                  return esc(x.name) + (x.st === 'wait' ? '(대기)' : '');
                })
                .join(', ')) +
          '</span>',
      );
  }
  var dots = [];
  if (V.mine) mineOn(k).forEach((e) => dots.push(['mine', e.title]));
  if (V.todo) todosOn(k).forEach((t) => dots.push(['todo', t.title]));
  if (V.proj) projOn(k).forEach((t) => dots.push(['proj', t.title]));
  if (dots.length)
    b.push(
      narrow()
        ? '<span class="cdots">' +
            dots
              .slice(0, 4)
              .map((d) => '<i class="d-' + d[0] + '"></i>')
              .join('') +
            '</span>'
        : dots
            .slice(0, 3)
            .map((d) => '<span class="ce d-' + d[0] + '">' + esc(d[1]) + '</span>')
            .join('') + (dots.length > 3 ? '<span class="ce more">+' + (dots.length - 3) + '</span>' : ''),
    );
  return b.join('');
}
function monthHTML(V) {
  var first = pk(C.ym + '-01'),
    start = add(C.ym + '-01', -first.getDay()),
    t = today(),
    h = '<div class="mgrid">';
  WD.forEach(function (w, i) {
    h += '<div class="mwd' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') + '">' + w + '</div>';
  });
  for (var i = 0; i < 42; i++) {
    var k = add(start, i),
      d = pk(k),
      out = k.slice(0, 7) !== C.ym;
    if (i >= 35 && out && d.getDay() === 0) break;
    h +=
      '<button class="mc' +
      (out ? ' out' : '') +
      (k === t ? ' today' : '') +
      (k === C.sel ? ' sel' : '') +
      (d.getDay() === 0 || HOL[k] ? ' sun' : d.getDay() === 6 ? ' sat' : '') +
      '" data-act="calday" data-v="' +
      k +
      '"><span class="mn"><b>' +
      d.getDate() +
      '</b>' +
      (HOL[k] ? '<small>' + HOL[k] + '</small>' : '') +
      '</span>' +
      cellBits(k, V) +
      '</button>';
  }
  return h + '</div>';
}
function listHTML(V) {
  var t = today(),
    h = '<div class="clist">';
  for (var i = 0; i < 21; i++) {
    var k = add(t, i),
      rows = [];
    if (V.ev) evsOn(k).forEach((e) => rows.push(['ev', (e.t1 ? hm12(e.t1) + ' ' : '') + e.title]));
    var me = myCrew();
    if (V.shift && me) {
      var a = dayData(k).a || {};
      if (a[me.id]) rows.push(['sh', '내 근무 · ' + a[me.id]]);
    }
    if (V.off) {
      var o = offsOn(k);
      var mo = me && o.filter((x) => x.crew === me.id)[0];
      if (mo) rows.push(['off', '내 휴무 ' + (mo.st === 'wait' ? '(승인 대기)' : '')]);
      else if (o.length && isAdmin()) rows.push(['off', '휴무 ' + o.length + '명']);
    }
    if (V.mine) mineOn(k).forEach((e) => rows.push(['mine', (e.t1 ? hm12(e.t1) + ' ' : '') + e.title]));
    if (V.todo) todosOn(k).forEach((x) => rows.push(['todo', '할 일 · ' + x.title]));
    if (V.proj) projOn(k).forEach((x) => rows.push(['proj', '마감 · ' + x.title]));
    if (!rows.length && i > 1) continue;
    h +=
      '<button class="cday" data-act="calday" data-v="' +
      k +
      '"><span class="cdh' +
      (pk(k).getDay() === 0 || HOL[k] ? ' sun' : pk(k).getDay() === 6 ? ' sat' : '') +
      '"><b>' +
      (i === 0 ? '오늘' : i === 1 ? '내일' : '') +
      '</b> ' +
      longDay(k) +
      (HOL[k] ? ' · ' + HOL[k] : '') +
      '</span>' +
      (rows.length
        ? rows.map((r) => '<span class="crow r-' + r[0] + '"><i></i>' + esc(r[1]) + '</span>').join('')
        : '<span class="small muted">일정 없음</span>') +
      '</button>';
  }
  return h + '</div>';
}
/* 근무표 (주): 직원 × 요일 · 관리자는 칸을 눌러 근무 종류를 바꿔요 */
function weekHTML() {
  var adm = isAdmin(),
    days = [];
  for (var i = 0; i < 7; i++) days.push(add(C.wk, i));
  var crew = crewOn(C.wk),
    h = '<div class="wkwrap"><table class="wk"><thead><tr><th></th>';
  days.forEach(function (k) {
    var d = pk(k);
    h +=
      '<th class="' +
      (d.getDay() === 0 || HOL[k] ? 'sun' : d.getDay() === 6 ? 'sat' : '') +
      (k === today() ? ' today' : '') +
      '">' +
      WD[d.getDay()] +
      '<br><b>' +
      d.getDate() +
      '</b></th>';
  });
  h += '</tr></thead><tbody>';
  if (!crew.length)
    h +=
      '<tr><td colspan="8" class="small muted" style="padding:20px">근무 명단이 비어 있어요. 위쪽 "근무 명단"에서 직원을 더해요.</td></tr>';
  crew.forEach(function (c) {
    h += '<tr><th class="wkn">' + esc(c.name) + '</th>';
    days.forEach(function (k) {
      var t = (dayData(k).a || {})[c.id] || '',
        off = offsOn(k).filter((o) => o.crew === c.id)[0],
        blocked = c.ce && k > c.ce;
      h +=
        '<td><button class="wkc' +
        (t ? ' on' : '') +
        (off ? (off.st === 'ok' ? ' off' : ' offw') : '') +
        (blocked ? ' blk' : '') +
        '"' +
        (adm && !blocked ? ' data-act="shcell" data-v="' + k + '|' + esc(c.id) + '"' : ' disabled') +
        ' aria-label="' +
        esc(c.name) +
        ' ' +
        md(k) +
        ' ' +
        (t || (off ? '휴무' : '없음')) +
        '">' +
        (t ? esc(t) : off ? (off.st === 'ok' ? '휴무' : '휴무?') : blocked ? '—' : '') +
        '</button></td>';
    });
    h += '</tr>';
  });
  h += '<tr class="wksum"><th>근무</th>';
  days.forEach(function (k) {
    h += '<td>' + workers(k).length + '명</td>';
  });
  h += '</tr></tbody></table></div>';
  if (adm)
    h +=
      '<div class="row wkbtns"><button class="btn sm ghost" data-act="wkcopy">지난주 그대로 복사</button><span class="small muted">칸을 누르면 ' +
      types()
        .map((x) => x.id)
        .join(' → ') +
      ' → 비움 순서로 바뀌어요</span></div>';
  return h;
}
/* 근무 명단 (관리자): 이름 · Gmail 연결 · 계약 종료일 · 고정 휴게조 · 퇴사 + 근무 종류 · 최대 휴무 인원 */
function crewHTML() {
  var staff = Object.keys(S.staff || {}).sort();
  var h =
    '<div class="card"><h3>근무 명단</h3><p class="small muted" style="margin:0">근무표에 올라가는 사람이에요. Gmail을 연결하면 그 사람이 앱에서 "내 근무"를 보고 휴무를 신청할 수 있어요.</p>';
  crewAll().forEach(function (c) {
    if (c.gone) return;
    h +=
      '<div class="crw"><input class="inp" data-crew="' +
      esc(c.id) +
      '" data-f="name" value="' +
      esc(c.name) +
      '" maxlength="20" aria-label="이름"><select class="inp" data-crew="' +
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
      '>1조</option><option value="2"' +
      (c.fix == 2 ? ' selected' : '') +
      '>2조</option><option value="3"' +
      (c.fix == 3 ? ' selected' : '') +
      '>3조</option></select></label><button class="btn sm ghost" data-act="crewgone" data-v="' +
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
  h += '</div><div class="card"><h3>근무 종류</h3>';
  types().forEach(function (t, i) {
    h +=
      '<div class="crw"><input class="inp" data-ty="' +
      i +
      '" data-f="id" value="' +
      esc(t.id) +
      '" maxlength="8" aria-label="이름"><input class="inp" type="time" data-ty="' +
      i +
      '" data-f="from" value="' +
      esc(t.from || '') +
      '" aria-label="시작"><input class="inp" type="time" data-ty="' +
      i +
      '" data-f="to" value="' +
      esc(t.to || '') +
      '" aria-label="끝">' +
      (types().length > 1 ? '<button class="btn sm ghost" data-act="tydel" data-v="' + i + '">빼기</button>' : '') +
      '</div>';
  });
  h +=
    '<button class="btn sm ghost" data-act="tyadd">근무 종류 더하기</button></div><div class="card"><h3>휴무 규칙</h3><label class="row small">같은 날 최대 휴무 인원 <input class="inp" type="number" min="0" max="20" id="cfg-maxoff" value="' +
    (C.cfg.maxOff || '') +
    '" style="width:90px" placeholder="제한 없음"></label><p class="small muted" style="margin:0">넘으면 신청할 때 미리 알려 줘요(신청은 돼요, 승인은 관리자).</p></div>' +
    '<button class="btn ghost" data-act="calmode" data-v="week">근무표로 돌아가기</button>';
  return h;
}

/* ── 날짜 상세 (PC 오른쪽 칸 · 휴대폰 한 화면) ── */
function calDayHTML() {
  var k = C.sel,
    adm = isAdmin(),
    me = myCrew(),
    w = workers(k),
    offs = offsOn(k),
    b = dayData(k).b || {};
  var h =
    '<div class="top"><button class="back" data-act="calclose" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>' +
    longDay(k) +
    (HOL[k] ? ' <small>' + HOL[k] + '</small>' : '') +
    '</h2><button class="btn sm ghost" data-act="calclose" style="' +
    (narrow() ? 'display:none' : '') +
    '">닫기</button></div><div class="page cdp">';
  /* 매장 이벤트 */
  var evs = evsOn(k);
  h += '<section><p class="lbl">매장 이벤트</p>';
  h += evs.length
    ? evs
        .map(function (e) {
          return (
            '<div class="evc"><b>' +
            esc(e.title) +
            '</b><span class="small muted">' +
            (e.e && e.e !== e.s ? md(e.s) + ' ~ ' + md(e.e) : '') +
            (e.t1 ? ' ' + hm12(e.t1) + (e.t2 ? ' ~ ' + hm12(e.t2) : '') : '') +
            '</span>' +
            (e.memo ? '<p>' + esc(e.memo) + '</p>' : '') +
            (adm
              ? '<div class="row"><button class="btn sm ghost" data-act="evedit" data-v="' +
                esc(e.id) +
                '">고치기</button><button class="btn sm ghost" data-act="evdel" data-v="' +
                esc(e.id) +
                '">' +
                (C.evDel === e.id ? '정말 지우기' : '지우기') +
                '</button></div>'
              : '') +
            '</div>'
          );
        })
        .join('')
    : '<p class="small muted">없어요</p>';
  if (adm) h += C.evForm ? evFormHTML() : '<button class="btn sm ghost" data-act="evnew">이벤트 더하기</button>';
  h += '</section>';
  /* 근무 · 휴게조 */
  h += '<section><p class="lbl">근무 ' + w.length + '명' + (adm ? ' · 휴게조는 이름을 눌러 바꿔요' : '') + '</p>';
  if (!w.length) h += '<p class="small muted">근무 배치가 없어요' + (adm ? ' (근무표에서 배치해요)' : '') + '</p>';
  else {
    [1, 2, 3, 0].forEach(function (g) {
      var L = w.filter((x) => (+b[x.id] || 0) === g);
      if (!L.length) return;
      h +=
        '<div class="brk"><span class="bg">' +
        (g ? g + '조' : '조 없음') +
        '</span>' +
        L.map(function (x) {
          return (
            '<button class="chip' +
            (me && x.id === me.id ? ' me' : '') +
            '"' +
            (adm ? ' data-act="brkcyc" data-v="' + esc(x.id) + '"' : ' disabled') +
            '>' +
            esc((x.c && x.c.name) || '?') +
            ' <small>' +
            esc(x.t) +
            '</small></button>'
          );
        }).join('') +
        '</div>';
    });
    if (adm) h += '<button class="btn sm ghost" data-act="brkauto">휴게조 자동으로 나누기</button>';
  }
  h += '</section>';
  /* 휴무 */
  h +=
    '<section><p class="lbl">휴무 ' +
    offs.length +
    '명' +
    (C.cfg.maxOff ? ' · 최대 ' + C.cfg.maxOff + '명' : '') +
    '</p>';
  offs.forEach(function (o) {
    var mine = o.email === S.email;
    h +=
      '<div class="offr"><b>' +
      esc(o.name) +
      '</b><span class="st st-' +
      (o.st === 'ok' ? 'done' : 'fb') +
      '">' +
      (o.st === 'ok' ? '승인' : '대기') +
      '</span>' +
      (o.memo ? '<span class="small muted">' + esc(o.memo) + '</span>' : '') +
      '<span class="sp"></span>' +
      (adm && o.st === 'wait'
        ? '<button class="btn sm" data-act="offok" data-v="' +
          esc(o.id) +
          '">승인</button><button class="btn sm ghost" data-act="offno" data-v="' +
          esc(o.id) +
          '">반려</button>'
        : '') +
      (mine || adm
        ? '<button class="btn sm ghost" data-act="offdel" data-v="' +
          esc(o.id) +
          '">' +
          (mine ? '취소' : '지우기') +
          '</button>'
        : '') +
      '</div>';
  });
  if (me && !offs.some((o) => o.crew === me.id) && k >= today())
    h +=
      '<div class="offnew' +
      (C.focus === 'off' ? ' hl' : '') +
      '"><input class="inp" id="off-memo" maxlength="60" placeholder="메모 (선택) · 예: 오전만, 병원"><button class="btn" data-act="offapply">' +
      esc(me.name) +
      ' 휴무 신청</button></div>' +
      (C.cfg.maxOff && offs.length >= C.cfg.maxOff
        ? '<p class="small warnt">이미 ' + offs.length + '명이 신청했어요. 승인되지 않을 수 있어요.</p>'
        : '');
  h += '</section>';
  /* 내 일정 */
  var mine = mineOn(k);
  h += '<section><p class="lbl">내 일정 <span class="muted">(나만 보여요)</span></p>';
  mine.forEach(function (e) {
    h +=
      '<div class="myev"><span>' +
      (e.t1 ? '<b>' + hm12(e.t1) + '</b> ' : '') +
      esc(e.title) +
      (e.rem ? ' <small class="muted">🔔' + alarmLabel(e.rem) + '</small>' : '') +
      '</span><button class="btn sm ghost" data-act="mydel" data-v="' +
      esc(e.id) +
      '">지우기</button></div>';
  });
  h +=
    '<div class="mynew' +
    (C.focus === 'mine' ? ' hl' : '') +
    '"><input class="inp" id="my-title" maxlength="80" placeholder="일정 (예: 치과)"><input class="inp" type="time" id="my-t1" aria-label="시각"><select class="inp" id="my-rem" aria-label="알림">' +
    ALARMS.map((a) => '<option value="' + a[0] + '">' + a[1] + '</option>').join('') +
    '</select><button class="btn" data-act="myadd">더하기</button></div></section>';
  /* 마감 */
  var due = projOn(k),
    td = todosOn(k);
  if (due.length || td.length)
    h +=
      '<section><p class="lbl">마감</p>' +
      due
        .map(
          (t) =>
            '<button class="lkrow" data-act="gotask" data-v="' +
            esc(t.cid + '/' + t.id) +
            '">▦ ' +
            esc(t.title) +
            '</button>',
        )
        .join('') +
      td.map((t) => '<button class="lkrow" data-act="todogo">✅ ' + esc(t.title) + '</button>').join('') +
      '</section>';
  return h + '</div>';
}
function alarmLabel(m) {
  var a = ALARMS.filter((x) => x[0] === +m)[0];
  return a ? a[1] : m + '분 전';
}
function evFormHTML() {
  var f = C.evForm;
  return (
    '<div class="evform"><input class="inp" id="ev-title" maxlength="60" placeholder="이벤트 이름" value="' +
    esc(f.title || '') +
    '"><div class="row"><label class="small">시작<input class="inp" type="date" id="ev-s" value="' +
    esc(f.s || C.sel) +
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
    secs = [
      ['오늘', sorted.filter((x) => x.due && x.due <= t)],
      ['예정', sorted.filter((x) => x.due && x.due > t)],
      ['마감 없음', sorted.filter((x) => !x.due)],
    ],
    proj = [];
  Object.keys(C.ptask || {}).forEach((cid) => (C.ptask[cid] || []).forEach((x) => proj.push(x)));
  var h =
    '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>할 일</h2></div><div class="page tdpage"><div class="tdadd"><input class="inp" id="td-new" maxlength="120" placeholder="할 일 더하기 (Enter)"><input class="inp" type="date" id="td-new-due" aria-label="마감일"><button class="btn" data-act="tdadd">' +
    ic('plus') +
    '</button></div>';
  secs.forEach(function (s) {
    if (!s[1].length) return;
    h += '<p class="lbl">' + s[0] + ' ' + s[1].length + '</p>' + s[1].map(todoRow).join('');
  });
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
function todoRow(x) {
  var t = today(),
    ed = C.tdEdit === x.id;
  var h =
    '<div class="tdr' +
    (x.done ? ' done' : '') +
    '"><button class="sbck" data-act="tdck" data-v="' +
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
    (x.due
      ? '<small class="' +
        (!x.done && x.due < t ? 'late' : 'muted') +
        '">' +
        md(x.due) +
        (x.dueT ? ' ' + hm12(x.dueT) : '') +
        (x.rem ? ' 🔔' : '') +
        '</small>'
      : '') +
    (x.link ? '<small class="muted">💬 메시지</small>' : '') +
    '</button></div>';
  if (ed)
    h +=
      '<div class="tded"><input class="inp" id="tde-title" maxlength="120" value="' +
      esc(x.title) +
      '"><div class="row"><input class="inp" type="date" id="tde-due" value="' +
      esc(x.due || '') +
      '" aria-label="마감일"><input class="inp" type="time" id="tde-t" value="' +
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
function saveCrew(L) {
  return dref('cal/crew').set({ list: L }).catch(fail);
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
  if (a === 'todoopen') {
    S.view = { k: 'todo' };
    S.pane = 'conv';
    S.calDay = false;
    render();
    return true;
  }
  if (a === 'calmode') {
    C.mode = v;
    render();
    return true;
  }
  if (a === 'calym') {
    C.ym = ymAdd(C.ym, +v);
    render();
    return true;
  }
  if (a === 'caltoday') {
    C.ym = today().slice(0, 7);
    C.wk = weekStart(today());
    render();
    return true;
  }
  if (a === 'calwk') {
    C.wk = add(C.wk, +v);
    render();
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
    C.focus = b.getAttribute('data-x') || '';
    C.evForm = null;
    S.calDay = true;
    S.thread = S.task = S.prof = null;
    S.pane = narrow() ? 'thread' : S.pane;
    render();
    if (C.focus) {
      var f = document.getElementById(C.focus === 'off' ? 'off-memo' : 'my-title');
      if (f) {
        f.scrollIntoView({ block: 'center' });
        if (!narrow()) f.focus();
      }
    }
    return true;
  }
  if (a === 'calclose') {
    S.calDay = false;
    if (S.pane === 'thread') S.pane = 'conv';
    render();
    return true;
  }
  if (a === 'shcell') {
    var p = v.split('|'),
      cur = (dayData(p[0]).a || {})[p[1]] || '',
      L = types().map((x) => x.id),
      nx = cur ? L[L.indexOf(cur) + 1] || '' : L[0];
    shiftSet(p[0], p[1], nx);
    return true;
  }
  if (a === 'wkcopy') {
    var jobs = [];
    for (var i = 0; i < 7; i++) {
      var k = add(C.wk, i),
        src = dayData(add(k, -7)).a || {},
        o = {};
      Object.keys(src).forEach(function (cid) {
        var c = crewById(cid);
        if (c && !c.gone && !(c.ce && k > c.ce)) o[cid] = src[cid];
      });
      jobs.push(
        dref('shifts/' + k.slice(0, 7))
          .update(new firebase.firestore.FieldPath('d', k, 'a'), o)
          .catch(
            (function (kk, oo) {
              return function () {
                var x = {};
                x[kk] = { a: oo };
                return dref('shifts/' + kk.slice(0, 7)).set({ d: x }, { merge: true });
              };
            })(k, o),
          ),
      );
    }
    Promise.all(jobs).then(function () {
      toast('지난주 근무를 복사했어요');
    }, fail);
    return true;
  }
  if (a === 'brkcyc') {
    var bm = Object.assign({}, dayData(C.sel).b || {});
    bm[v] = ((+bm[v] || 0) % 3) + 1;
    brkSet(C.sel, bm);
    return true;
  }
  if (a === 'brkauto') {
    var ws = workers(C.sel),
      g = { 1: 0, 2: 0, 3: 0 },
      m = {};
    ws.forEach(function (x) {
      if (x.c && x.c.fix) {
        m[x.id] = +x.c.fix;
        g[x.c.fix]++;
      }
    });
    ws.forEach(function (x) {
      if (m[x.id]) return;
      var best = [1, 2, 3].sort((p, q) => g[p] - g[q])[0];
      m[x.id] = best;
      g[best]++;
    });
    brkSet(C.sel, m);
    return true;
  }
  if (a === 'evnew') {
    C.evForm = { s: C.sel };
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
    dref('cal/events')
      .set({ list: L2 })
      .then(function () {
        toast('이벤트를 저장했어요');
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
    dref('cal/events')
      .set({ list: (C.ev || []).filter((e) => e.id !== v) })
      .catch(fail);
    return true;
  }
  if (a === 'offapply') {
    var me = myCrew(),
      memo = (document.getElementById('off-memo') || {}).value || '';
    if (!me) return true;
    dcol('offreq')
      .add({
        email: S.email,
        crew: me.id,
        name: me.name,
        date: C.sel,
        memo: memo.trim().slice(0, 60),
        st: 'wait',
        at: Date.now(),
        by: S.u.uid,
      })
      .then(function () {
        toast(md(C.sel) + ' 휴무를 신청했어요 · 관리자 승인 대기');
      }, fail);
    return true;
  }
  if (a === 'offok' || a === 'offno') {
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
      rm = document.getElementById('my-rem');
    if (!t || !t.value.trim()) return (toast('일정을 적어 주세요'), true);
    var eid = newId(),
      o2 = {
        title: t.value.trim().slice(0, 80),
        s: C.sel,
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
        toast('내 일정을 더했어요');
      }, fail);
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
  if (a === 'tyadd') {
    dref('cal/cfg')
      .set({ types: types().concat([{ id: '새 근무', from: '', to: '' }]) }, { merge: true })
      .catch(fail);
    return true;
  }
  if (a === 'tydel') {
    var T = types().slice();
    T.splice(+v, 1);
    dref('cal/cfg').set({ types: T }, { merge: true }).catch(fail);
    return true;
  }
  if (a === 'tdadd') return (addTodo(), true);
  if (a === 'tdck') {
    var x = (C.todo || []).filter((q) => q.id === v)[0];
    if (!x) return true;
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
  if (a === 'todogo') {
    S.calDay = false;
    return calActs('todoopen', b, id, v);
  }
  return false;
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
  if (t.id === 'cfg-maxoff' && isAdmin())
    dref('cal/cfg')
      .set({ maxOff: +t.value || 0 }, { merge: true })
      .catch(fail);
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
function calVisSheet() {
  var V = vis();
  return (
    '<div class="ovbg" data-act="calvis"></div><div class="sheet" role="dialog" aria-label="보기"><div class="grab"></div><div class="sheet-q"><b>보일 캘린더</b></div><div class="calvis sh">' +
    VIS_L.map(function (x) {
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
    }).join('') +
    '</div><button class="btn ghost sheet-x" data-act="calvis">닫기</button></div>'
  );
}

export { calHTML, calDayHTML, todoHTML, calActs, calVisSheet, todoFromMsg, startCal };
