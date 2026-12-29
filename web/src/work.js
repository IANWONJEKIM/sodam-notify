/* 🗓 근무 관리 (관리자, 검수 3단계 2026-12-20, cal.js 에서 나눔): 근무 배치 · 휴게조 · 매장 일정 · 휴무 승인 · 근무 명단 · 근무 종류 — 관리자 탭 '근무'·'매장 일정' (calAdmPage) */
import { on as featOn } from './feat.js';
import { esc, today, md, WD } from './util.js';
import { S, narrow } from './state.js';
import { ic } from './ui/icons.js';
import { typeOf, halfOfType } from '../../functions/attrules.js';
import { brkRule } from '../../functions/brkrules.js';
import { P } from './ppcore.js';
import {
  C,
  startCal,
  watchMonth,
  crewAll,
  hm24,
  workers,
  offsOn,
  halfOf,
  lvMine,
  lvLeft,
  crewDaysIn,
  closedOn,
  evsOn,
  crewOn,
  crewById,
  halfLbl,
  onDay,
  dayData,
  brkOf,
  weOf,
  longDay,
  lvTag,
  types,
} from './calcore.js';
import { rosterLinkHTML } from './calgcal.js';
import { offAddHTML } from './offadd.js';
import { toMonthBtn, navHTML, gridHTML, tagsHTML, tyTag, GL, evFormHTML } from './calgrid.js';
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
  if (!WTABS.some((x) => x[0] === C.atab) || (C.atab === 'brk' && !featOn('brk'))) C.atab = 'shift';
  var tab = C.atab,
    wait = calWaitN();
  var h =
    '<div class="atabs">' +
    WTABS.filter((x) => x[0] !== 'brk' || featOn('brk'))
      .map(function (x) {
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
      })
      .join('') +
    '</div>';
  if (tab === 'shift') h += shiftAdmHTML();
  else if (tab === 'brk') h += brkAdmHTML();
  else h += '<div class="page">' + rosterLinkHTML() + crewHTML() + '</div>';
  return { t: '근무', h: h };
}
/* 휴무 승인 기다리는 수 ('처리할 것') */
function calWaitN() {
  if (!featOn('leave')) return 0;
  startCal();
  return (C.off || []).filter((o) => o.st === 'wait').length;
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
        '일</b> · 종류를 선택하고 날짜를 눌러 추가하거나 제외해요 · 고정 근무 요일·기본 종류는 "근무 명단"에서'
      : '직원을 선택한 뒤 날짜를 눌러 근무를 추가하거나 제외해요. ' +
        (featOn('leave') ? '휴무 신청은 달력과 ' + (narrow() ? '목록' : '오른쪽') + '에 보여요' : '')) +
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
  /* 휴대폰은 승인을 기다리는 휴무가 있으면 달력 위로 (원제님 2026-12-23) */
  var up = narrow() && calWaitN() > 0;
  h +=
    '<div class="page calpage">' +
    (up ? offSideHTML() : '') +
    '<div class="calmain wkadm">' +
    gridHTML(function (k) {
      /* 매장 휴무일·매장 일정을 근무 인원 위에 (원제님 2026-12-28) */
      var w = workers(k),
        cl = closedOn(k),
        top =
          (cl ? '<span class="ce cls">' + cl + '</span>' : '') +
          evsOn(k)
            .map(function (e) {
              return (
                '<span class="ce ev">' +
                (e.t1 && e.s === k && !narrow() ? hm24(e.t1) + ' ' : '') +
                esc(e.title) +
                '</span>'
              );
            })
            .join(''),
        cnt = w.length ? '<span class="ce sh">근무 ' + w.length + '</span>' + tagsHTML(w) : '';
      cnt = top + cnt;
      var offs = offsOn(k)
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
    (up ? '' : offSideHTML()) +
    '</div>';
  return h;
}
/* 휴게조 설정: 적정 인원(평일 / 주말·공휴일) · 겹치지 않을 사람 (원제님 2026-12-28) */
function brkSetHTML() {
  var R = [
    ['wd', '평일', brkRule(C.cfg.brk, today(), false)],
    ['we', '주말·공휴일', brkRule(C.cfg.brk, today(), true)],
  ];
  var h =
    '<div class="card"><h3>적정 인원</h3><p class="small muted" style="margin:0">자동 배정 기준 인원이에요. 근무자가 더 많거나 적으면 비율에 맞춰 배정해요. 모두 비우면 균등하게 배정해요.</p><div class="bqs">' +
    R.map(function (x) {
      var q = x[2].q || [0, 0, 0],
        sum = q[0] + q[1] + q[2];
      return (
        '<div class="bqr" data-bq="' +
        x[0] +
        '"><b>' +
        x[1] +
        '</b>' +
        q
          .map(function (n, i) {
            return (
              '<label>' +
              GL[i + 1] +
              '<input class="inp" type="number" inputmode="numeric" min="0" max="30" data-bqi="' +
              i +
              '" placeholder="0" value="' +
              (n || '') +
              '" aria-label="' +
              x[1] +
              ' ' +
              GL[i + 1] +
              '조 인원"></label>'
            );
          })
          .join('') +
        '<span class="small muted">' +
        (sum ? '합계 ' + sum + '명' : '균등 배정') +
        '</span></div>'
      );
    }).join('') +
    '</div></div>';
  var L = R[0][2].apart.filter((p) => pairOk(p)),
    pk1 = C.apPick;
  h +=
    '<div class="card"><h3>분리 배정</h3><p class="small muted" style="margin:0">함께 지정한 두 직원은 서로 다른 조에 배정돼요.</p><div class="apl">' +
    L.map(function (p) {
      return (
        '<span class="apc">' +
        esc(crewById(p.a).name) +
        ' ↔ ' +
        esc(crewById(p.b).name) +
        '<button data-act="apdel" data-v="' +
        esc(p.a + '|' + p.b) +
        '" aria-label="' +
        esc(crewById(p.a).name + ', ' + crewById(p.b).name) +
        ' 삭제">' +
        ic('x') +
        '</button></span>'
      );
    }).join('') +
    (pk1 == null
      ? '<button class="btn ghost" data-act="apnew">' + ic('plus') + ' 추가</button></div>'
      : '</div><div class="appick"><div class="row"><b class="small">' +
        (pk1 ? esc(crewById(pk1).name) + '님과 분리 배정할 직원을 선택해 주세요' : '첫 번째 직원을 선택해 주세요') +
        '</b><span class="sp"></span><button class="btn sm ghost" data-act="apcancel">취소</button></div><div class="pickrow">' +
        crewOn(today())
          .filter((c) => !L.some((p) => pk1 && ((p.a === pk1 && p.b === c.id) || (p.b === pk1 && p.a === c.id))))
          .map(function (c) {
            return (
              '<button class="chip" data-act="appick" data-v="' +
              esc(c.id) +
              '" aria-pressed="' +
              (pk1 === c.id) +
              '">' +
              esc(c.name) +
              '</button>'
            );
          })
          .join('') +
        '</div></div>');
  return h + '</div>';
}
/* 퇴사한 사람이 낀 짝은 안 보여요 */
function pairOk(p) {
  var a = crewById(p.a),
    b = crewById(p.b);
  return a && b && !a.gone && !b.gone;
}
/* 설정을 다 지키지 못한 이유 */
function brkWhy(r) {
  var nm = (id) => esc((crewById(id) || {}).name || '?'),
    L = r.hit.map(function (p) {
      var fa = (crewById(p[0]) || {}).fix,
        why = r.manual
          ? '이날 직접 수정한 조예요'
          : fa && +fa === +(crewById(p[1]) || {}).fix
            ? '두 직원의 고정 휴게조가 같아요'
            : '분리 배정할 조가 부족해요';
      return nm(p[0]) + ' ↔ ' + nm(p[1]) + '님이 같은 조예요 · ' + why;
    });
  if (r.rule.q)
    r.over.forEach(function (n, i) {
      if (n)
        L.push(
          GL[i + 1] +
            '조가 적정 인원보다 ' +
            n +
            '명 많아요 · ' +
            (r.manual ? '이날 직접 수정한 조예요' : '고정 휴게조와 분리 배정을 우선 적용했어요'),
        );
    });
  return L.length ? '<ul class="bwhy">' + L.map((x) => '<li>' + x + '</li>').join('') + '</ul>' : '';
}
function brkAdmHTML() {
  var k = C.bDay || (C.bDay = today()),
    r = brkOf(k);
  /* 고정 휴게조: 한 번 정하면 매일 그 조로 */
  var h =
    '<div class="page"><div class="card"><h3>고정 휴게조</h3><p class="small muted" style="margin:0">한 번 정하면 근무일마다 해당 조에 배정돼요. 지정하지 않은 직원은 매일 자동으로 균등 배정돼요.</p><div class="fixl">' +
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
  h += brkSetHTML();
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
    '" aria-label="날짜 선택"></div>';
  if (!r.w.length) return h + '<p class="muted">이날은 근무자가 없어요.</p></div></div>';
  h +=
    '<p class="small ' +
    (r.manual ? 'warnt' : 'muted') +
    '" style="margin:0">' +
    (r.manual ? '이날만 직접 수정했어요.' : '자동으로 배정했어요.') +
    (r.rule.q ? ' ' + (weOf(k) ? '주말·공휴일' : '평일') + ' 적정 인원 기준이에요.' : '') +
    ' 이날만 바꾸려면 이름을 눌러요 (A → B → C).</p>' +
    brkWhy(r) +
    '<div class="brkgrid">';
  [1, 2, 3].forEach(function (g) {
    var L = r.w.filter((x) => r.m[x.id] === g);
    h +=
      '<div class="brkbox"><b>' +
      GL[g] +
      ' <small class="muted">' +
      L.length +
      (r.rule.q ? '/' + r.t[g - 1] : '') +
      '명</small></b><div class="brkl col">' +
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
  h += C.evForm ? evFormHTML() : '<button class="btn" data-act="evnew">' + ic('plus') + ' 매장 일정 추가</button>';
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
      '">수정</button><button class="btn sm ghost" data-act="evdel" data-v="' +
      esc(e.id) +
      '">' +
      (C.evDel === e.id ? '삭제 확인' : '삭제') +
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
  if (!featOn('leave')) return '';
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
        : '<button class="btn sm ghost" data-act="offdel" data-v="' + esc(o.id) + '">삭제</button>') +
      '</div>'
    );
  };
  var h = '<aside class="offside"><p class="lbl">휴무 신청 · 승인 대기 ' + wait.length + '</p>';
  h += wait.length ? wait.map(row).join('') : '<p class="small muted">없어요</p>';
  if (wait.length > 1) h += '<button class="btn ghost" data-act="offokall">모두 승인</button>';
  h += offAddHTML();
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
    '<div class="card"><h3>근무 명단</h3><p class="small muted" style="margin:0">근무표에 표시되는 직원이에요. Gmail을 연결하면 해당 직원이 앱에서 "내 근무"를 보고 휴무를 신청할 수 있어요. 고정 근무 요일을 선택하면 계약 종료일까지 그 요일은 자동으로 근무예요(바꾸면 오늘부터 적용).</p>';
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
      (C.goneAsk === c.id ? '퇴사 처리 확인' : '퇴사') +
      '</button></div>';
  });
  h +=
    '<div class="row"><input class="inp" id="crew-new" placeholder="새 직원 이름" maxlength="20"><button class="btn sm" data-act="crewadd">추가</button></div>';
  var gone = crewAll().filter((c) => c.gone);
  if (gone.length)
    h +=
      '<p class="small muted" style="margin:0">퇴사: ' +
      gone.map((c) => esc(c.name) + '(' + c.gone + ')').join(', ') +
      ' — 지난 근무 기록은 남아요</p>';
  h += '</div>';
  return h + typesHTML();
}
/* 근무 종류 (원제님 2026-12-20): 이름 · 시작 · 끝 · 반차·Early Off 시각(원제님 2026-12-23) → 출퇴근 지각·조퇴 기준 (functions/attrules.js)
   시각 칸은 다 적고 칸을 벗어날 때 저장해요 (cal.js tySave) */
function tyBad(from, to, h) {
  var out = (x) => x < from || x > to;
  return !!(from && to && from < to && (out(h.am) || out(h.pm) || out(h.early)));
}
function typesHTML() {
  var T = types();
  var tm = (i, f, v, lbl) =>
    '<input class="inp" type="time" data-ty="' +
    i +
    '" data-f="' +
    f +
    '" value="' +
    esc(v) +
    '" aria-label="' +
    lbl +
    '">';
  return (
    '<div class="card"><h3>근무 종류</h3><p class="small muted" style="margin:0">지각·조퇴 기준 시간이에요. 오전 반차는 적힌 시각에 출근, 오후 반차와 Early Off는 적힌 시각에 퇴근이에요. 첫 번째가 기본이고, 사람마다 "기본 근무"를 바꿀 수 있어요. 바꾼 시간은 지난 기록의 지각·조퇴에도 적용돼요. 삭제하면 그 종류로 등록된 근무는 그 사람의 기본 근무로 보여요.</p>' +
    '<div class="tyrow tyhd small muted" aria-hidden="true"><span>이름</span><span>근무 시간</span><span>오전 반차 출근</span><span>오후 반차 퇴근</span><span>Early Off 퇴근</span></div>' +
    T.map(function (t, i) {
      var h = halfOfType(t, P.cfg);
      var one = (f, lbl) => '<label class="tyh small"><span>' + lbl + '</span>' + tm(i, f, h[f], lbl) + '</label>';
      return (
        '<div class="tyrow"><input class="inp" data-ty="' +
        i +
        '" data-f="id" value="' +
        esc(t.id) +
        '" maxlength="10" aria-label="이름"><span class="tyt">' +
        tm(i, 'from', t.from || '', '시작') +
        '<span>~</span>' +
        tm(i, 'to', t.to || '', '끝') +
        '</span>' +
        one('am', '오전 반차 출근') +
        one('pm', '오후 반차 퇴근') +
        one('early', 'Early Off 퇴근') +
        (T.length > 1
          ? '<button class="btn sm ghost" data-act="tydel" data-v="' +
            i +
            '">' +
            (C.tyDel === String(i) ? '삭제 확인' : '삭제') +
            '</button>'
          : '') +
        '<p class="small tybad"' +
        (tyBad(t.from, t.to, h) ? '' : ' hidden') +
        '>반차·Early Off 시각이 근무 시간 밖이에요</p>' +
        '</div>'
      );
    }).join('') +
    (T.length < 8 ? '<div class="row"><button class="btn sm" data-act="tyadd">종류 추가</button></div>' : '') +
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
export { adminHTML, aType, tyBad, curDays, calAdmPage, calWaitN };
