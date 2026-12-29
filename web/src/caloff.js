/* 🌙 휴무·연차 신청 양식과 내 일정 추가 (cal.js 에서 나눔) */
import { esc, today, toast } from './util.js';
import {
  isMe,
  offsOn,
  C,
  myCrew,
  onDay,
  lvArgs,
  lvMine,
  lvLeft,
  ALARMS,
  PART,
  OFF_KINDS,
  dayData,
  crewAll,
  fail,
} from './calcore.js';
import { ic } from './ui/icons.js';
import { navHTML, gridHTML, offNames, toMonthBtn } from './calgrid.js';
import { S } from './state.js';
import { lvCheck, lvType, LT } from '../../functions/leaverules.js';
import { offBlock } from '../../functions/offrules.js';
import { db } from './firebase.js';
import { dcol } from './store.js';
import { render } from './redraw.js';

/* 📌 신청 기준 (원제님 2026-12-29) · 실제로 막는 계산은 functions/offrules.js 한 곳 · 접은 상태는 내 설정(users.prefs.offg)에 남아요
   시각은 관리자 → 근무 종류의 반차·Early Off 시각과 같아야 해요 → 바뀌면 여기도 */
var RULES = [
  [
    '휴무 · 월차 · 반차',
    '동료의 휴무 · 월차 · 반차와 겹치는 날은 신청할 수 없어요. 월차와 반차는 주말에도 신청할 수 있어요.',
  ],
  [
    'Early Off',
    '동료의 Early Off와 겹치는 날은 신청할 수 없어요. 근무 인원이 평일 5명 이상, 주말 · 공휴일 6명 이상인 날에 신청할 수 있어요.',
  ],
  ['월차', '1개월 만근 시 1개가 생성돼요. 반차를 사용하면 0.5개가 차감돼요.'],
  ['연차사용 촉진제도', '연차사용 촉진제도를 운영해요. 기간 안에 사용하지 않은 연차·월차는 수당으로 지급되지 않아요.'],
];
var TIMES = [
  ['오전 반차', '오후 3:30', '오후 8:00', 30],
  ['오후 반차', '오전 10:30', '오후 3:30', 60],
  ['Early Off', '오전 10:30', '오후 6:00', 90],
];
function guideHTML() {
  var open = ((S.users[S.u.uid] || {}).prefs || {}).offg !== 'off';
  return (
    '<section class="offg"><button class="offgh" data-act="offguide" aria-expanded="' +
    open +
    '"><b>신청 기준</b><span class="small muted">' +
    (open ? '접기' : '펼치기') +
    '</span>' +
    ic('chev') +
    '</button><div class="offgb"' +
    (open ? '' : ' hidden') +
    '><dl>' +
    RULES.map((r) => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('') +
    '</dl><table><thead><tr><th>종류</th><th>출근</th><th>퇴근</th><th>휴게</th></tr></thead><tbody>' +
    TIMES.map(
      (t) => '<tr><th>' + t[0] + '</th><td>' + t[1] + '</td><td>' + t[2] + '</td><td>' + t[3] + '분</td></tr>',
    ).join('') +
    '</tbody></table></div></section>'
  );
}
/* 그날 지금 고른 종류로 신청할 수 없으면 이유 (원제님 2026-12-29) */
function offWhy(k) {
  var me = myCrew(k) || myCrew();
  return me
    ? offBlock({ k: k, kind: C.offKind || '', me: me.id, crew: crewAll(), a: dayData(k).a, offs: C.off || [] })
    : '';
}
/* 종류를 바꾸면 그 종류로 신청할 수 없는 날은 선택에서 빠져요 */
function offKindSet(v) {
  C.offKind = v || '';
  var out = Object.keys(C.offPick || {}).filter(offWhy);
  out.forEach((k) => delete C.offPick[k]);
  if (out.length) toast('신청할 수 없는 ' + out.length + '일은 선택에서 제외했어요');
}
/* ── 휴무 신청: 날짜 여러 개 고르고 한 번에 신청 ── */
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
    '<p class="small muted calme">휴무 희망일을 모두 눌러 선택한 뒤 <b>신청</b>을 눌러요. 관리자가 승인하면 알림이 와요. 이름 = 그날 휴무자 · <span class="ce off wait ofk">점선</span> 승인 대기 · <b>불가</b> = 누르면 이유가 보여요</p>';
  h +=
    '<div class="page calpage"><div class="calmain">' +
    guideHTML() +
    gridHTML(function (k) {
      var mine = offsOn(k).filter((o) => isMe(o.crew))[0];
      if (mine)
        return {
          dis: true,
          cls: ' pk-had',
          body: offNames(k),
        };
      if (k < t) return { dis: true, cls: ' pk-past' };
      var on = !!pick[k],
        no = !on && !!offWhy(k);
      return {
        act: 'offpick',
        cls: on ? ' pk-on' : no ? ' pk-no' : '',
        pressed: on,
        /* 내가 근무인 날을 흐리게 (원제님 2026-12-23: 근무일을 보고 고르게) */
        body:
          (on ? '<span class="pkck">' + ic('check') + '</span>' : '') +
          (onDay((myCrew(k) || me).id, k) ? '<span class="ce sh pkwk">근무</span>' : '') +
          (no ? '<span class="ce pkno">불가</span>' : '') +
          offNames(k),
      };
    }) +
    '</div></div>';
  h += '<div class="offfoot">' + offLtHTML(Object.keys(pick).sort());
  h +=
    '<div class="offbar"><select class="inp offkind" id="off-kind" aria-label="휴무 종류">' +
    OFF_KINDS.map(function (x) {
      return (
        '<option value="' + x[0] + '"' + ((C.offKind || '') === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'
      );
    }).join('') +
    '</select><input class="inp" id="off-memo" maxlength="60" placeholder="메모" aria-label="메모 (선택)"><button class="btn" data-act="offsend"' +
    (n ? '' : ' disabled') +
    '>' +
    /* 휴대폰에서 메모 칸이 잘리지 않게 짧게 (검수 C12) */
    (n ? n + '일 신청' : '신청') +
    '</button></div></div>';
  return h;
}
/* 연차·월차·무급 고르기 (원제님 2026-12-14 · 관리 켜진 사람만 · Early Off 는 안 셈)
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
    '</button><h2>일정 추가</h2>' +
    toMonthBtn() +
    '</div><div class="page"><div class="card addcard">' +
    '<label class="fld">내용<input class="inp" id="my-title" maxlength="80" placeholder="예: 치과" value="' +
    esc(f.title || '') +
    '"></label><div class="row2"><label class="fld">시작일<input class="inp" type="date" id="my-s" value="' +
    esc(f.s || today()) +
    '"></label><label class="fld">종료일 (선택)<input class="inp" type="date" id="my-e" value="' +
    esc(f.e || '') +
    '"></label></div><div class="row2"><label class="fld">시간 (선택)<input class="inp" type="time" id="my-t1" value="' +
    esc(f.t1 || '') +
    '"></label><label class="fld">알림<select class="inp" id="my-rem">' +
    ALARMS.map((a) => '<option value="' + a[0] + '">' + a[1] + '</option>').join('') +
    '</select></label></div><p class="small muted" style="margin:0">내 일정은 나만 보여요.</p><div class="row"><button class="btn" data-act="myadd">저장</button><button class="btn ghost" data-act="calmode" data-v="month">취소</button></div></div></div>'
  );
}
function offSend() {
  var me = myCrew(),
    days = Object.keys(C.offPick || {}).sort(),
    memo = ((document.getElementById('off-memo') || {}).value || '').trim().slice(0, 60),
    kind = (document.getElementById('off-kind') || {}).value || '',
    plain = kind === 'off';
  if (!PART[kind]) kind = '';
  if (!me || !days.length) return;
  /* 고르는 사이에 동료가 먼저 신청했을 수 있어 다시 확인 (서버도 한 번 더 확인해요) */
  offKindSet(plain ? 'off' : kind);
  if (Object.keys(C.offPick).length !== days.length) return render();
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
      crew: (myCrew(k) || me).id,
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

export { offPickHTML, addHTML, offSend, offWhy, offKindSet };
