/* 🕘 출퇴근 (원제님 2026-12-20, 시프티 참고) — 홈 → 👥 PEOPLE → 내 근태 (직원) · 관리자 탭 → 인력 관리 → 근태 (관리자)
   계산은 functions/attrules.js 한 곳 (서버 attPunch·누락 알림과 같음 · 테스트 tests/att.test.js)
   - 그날 내 근무 = 근무 배치 + 근무 종류 시간(cal/cfg.types) → 지각(유예 분 넘게 늦게) · 조퇴(끝보다 일찍) · 누락(지난 근무일에 기록 없음)
   - GPS 확인(people/cfg.geo {on, lat, lng, r}): 켜면 매장 반경 안에서만 찍혀요 · 출근·퇴근은 늘 서버 attPunch 로 (GPS 를 켜면 보안 규칙이 직접 쓰기도 막아요)
     처음 한 번 위치 확인 동의(이 기기 localStorage sodam_geook) · 좌표는 저장하지 않고 거리(m)만
   - 고치기 요청 attfix/{id} {email, date, in, out('HH:MM'|''), why, st wait|ok|no, by, at, dec, decAt, decMemo}
     → 관리자가 승인하면 그 날 기록(att)을 고쳐요(fix 표시) · 알림은 서버 onAttFix·onAttFixDecided
   데이터: att/{email}_{날짜} {email, date, in, out, dIn, dOut(거리 m), fix, by} · people/cfg {grace, amT, pmT, geo} */
import { held, hold } from './once.js';
import { listen, unlistenAll } from './listen.js';
import { S, UN, sname, isAdmin, narrow } from './state.js';
import { esc, toast, errMsg, pad, today, addD, md, mdS, msOf, mEnd, WD } from './util.js';
import { dref, dcol } from './store.js';
import { firebase, fns } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { onDayOf, crewFor, twins } from '../../functions/calrules.js';
import { HOLI } from '../../functions/holidays.js';
import { planOf, judge, missOf, dayMark, DEF, TYPES_DEF, kstMin, hmToMs, outToMs } from '../../functions/attrules.js';

var FV = firebase.firestore.FieldValue;
var A = {};
var ON = 0 /* 0 안 들음 · 1 내 것만(직원·'나' 페이지) · 2 모두(관리자 근태 화면) */,
  MUN = {};
function noop() {}
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
function snap(s) {
  return s.docs.map(function (d) {
    var o = d.data();
    o.id = d.id;
    return o;
  });
}
function hmOf(ms) {
  if (!ms) return '';
  var d = new Date(ms);
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function hrsTxt(m) {
  m = Math.round(m);
  return Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + (m % 60) + '분' : '');
}
/* 지각·조퇴: 1시간 아래는 '21분', 넘으면 '6시간 21분' */
function durTxt(m) {
  return m < 60 ? m + '분' : hrsTxt(m);
}
function minsOf(a) {
  var i = msOf(a && a.in),
    o = msOf(a && a.out);
  return i && o && o > i ? (o - i) / 60000 : 0;
}
/* 기기에 없고 서버에서도 아직 못 받은 것: '없음'이 아니라 '모름' (근무가 없다고 잘못 보였어요) → 받은 뒤에 그려요 */
var META = { includeMetadataChanges: true };
function unknown(s) {
  return s.metadata.fromCache && (s.docs ? s.empty : !s.exists);
}
/* 근태에서 듣는 것은 모두 이걸로 */
function hearAtt(k, q, next) {
  listen(
    k,
    q,
    function (s) {
      if (unknown(s)) return;
      next(s);
      soon();
    },
    noop,
    META,
  );
}
function soon() {
  if (S.tab === 'admin' || (S.view && (S.view.k === 'people' || S.view.k === 'mine'))) render();
}

/* ── 데이터 ── */
function startAtt(adm) {
  var lv = adm ? 2 : 1;
  if (ON >= lv) return;
  if (ON) A.off = A.att = A.fix = null; /* 내 것만 듣다가 모두로 넓혀요 (같은 열쇠라 바꿔 끼워짐) */
  else
    UN.push(function () {
      unlistenAll('att:');
      MUN = {};
      ON = 0;
      A = {};
    });
  ON = lv;
  A.from = addD(today(), -100);
  hearAtt('att:cal/crew', dref('cal/crew'), function (d) {
    A.crew = (d.exists && d.data().list) || [];
  });
  hearAtt('att:cal/cfg', dref('cal/cfg'), function (d) {
    A.types = ((d.exists && d.data()) || {}).types || [];
    if (!A.types.length) A.types = TYPES_DEF;
  });
  hear(adm);
}
/* 휴무·출퇴근·수정 요청: 관리자는 A.from 부터 (더 예전 달을 보면 넓혀요) */
function hear(adm) {
  var from = A.from;
  hearAtt(
    'att:offreq',
    adm ? dcol('offreq').where('date', '>=', from) : dcol('offreq').where('email', '==', S.email),
    function (s) {
      A.off = snap(s).filter((o) => o.st === 'ok');
    },
  );
  hearAtt(
    'att:att',
    adm ? dcol('att').where('date', '>=', from) : dcol('att').where('email', '==', S.email),
    function (s) {
      A.att = snap(s);
    },
  );
  hearAtt(
    'att:attfix',
    adm ? dcol('attfix').where('date', '>=', from) : dcol('attfix').where('email', '==', S.email),
    function (s) {
      A.fix = snap(s);
    },
  );
}
function watchSh(ym) {
  if (MUN[ym]) return;
  MUN[ym] = 1;
  hearAtt('att:shifts:' + ym, dref('shifts/' + ym), function (d) {
    A.sh = A.sh || {};
    A.sh[ym] = (d.exists && d.data().d) || {};
  });
}
function ymNow() {
  return A.ym || today().slice(0, 7);
}
function ready() {
  var ym = ymNow(),
    t = today().slice(0, 7),
    w = weekDays()[0],
    old = w < ym + '-01' ? w : ym + '-01';
  if (ON === 2 && old < A.from) {
    A.from = old;
    A.off = A.att = A.fix = null;
    hear(true);
  }
  watchSh(ym);
  watchSh(t);
  watchSh(w.slice(0, 7));
  return A.crew && A.types && A.off && A.att && A.fix && A.sh && A.sh[ym] && A.sh[t] && A.sh[w.slice(0, 7)];
}
/* people/cfg 의 근태 값 (기본값 채움) */
function ac(pc) {
  pc = pc || {};
  return {
    grace: pc.grace == null ? DEF.grace : +pc.grace,
    amT: pc.amT || DEF.amT,
    pmT: pc.pmT || DEF.pmT,
    geo: pc.geo || {},
    from: pc.attFrom || '',
  };
}
/* 이 Gmail 의 근무 명단 줄 (k 를 안 주면 오늘) */
function crewOf(e, k) {
  k = k || today();
  return crewFor(A.crew, e, k, dayA(k).a);
}
function dayA(k) {
  return ((A.sh || {})[k.slice(0, 7)] || {})[k] || {};
}
function offOf(c, k) {
  var ids = twins(A.crew, c.id);
  return (A.off || []).filter((o) => ids.indexOf(o.crew) >= 0 && o.date === k)[0] || null;
}
function planFor(e, k, c0) {
  var c = crewOf(e, k);
  if (!c) return null;
  var v = (dayA(k).a || {})[c.id];
  return planOf(c, v, onDayOf(c, v, k), A.types, offOf(c, k), c0);
}
/* 근무일인데 종일 휴무가 승인된 날 */
function offFull(e, k) {
  var c = crewOf(e, k),
    o = c && offOf(c, k);
  return !!(o && !o.kind && onDayOf(c, (dayA(k).a || {})[c.id], k));
}
function attOn(e, k) {
  return (A.att || []).filter((a) => a.email === e && a.date === k)[0] || null;
}
function fixOf(e, k) {
  var L = (A.fix || []).filter((f) => f.email === e && f.date === k).sort((a, b) => (b.at || 0) - (a.at || 0));
  return L.filter((f) => f.st === 'wait')[0] || L[0] || null;
}
/* 한 사람의 하루: 근무 계획·기록·지각/조퇴·누락 */
function dayOf(e, k, c0) {
  var p = planFor(e, k, c0),
    a = attOn(e, k);
  return {
    k: k,
    p: p,
    a: a,
    j: judge(a, p, c0.grace),
    m: c0.from && k >= c0.from ? missOf(p, a, k, today()) : '',
  };
}
/* 한 사람의 그 달 날들 (근무였거나 기록이 있는 날, 오늘까지 · 최근 먼저) */
function rowsOf(e, ym, c0) {
  var out = [],
    t = today(),
    end = mEnd(ym);
  if (end > t) end = t;
  for (var k = ym + '-01'; k <= end; k = addD(k, 1)) {
    var r = dayOf(e, k, c0);
    /* 누락을 세기 전(시작일 전·안 정함)엔 기록이 있는 날만 */
    if (!r.a && (!r.p || !c0.from || k < c0.from)) continue;
    r.f = fixOf(e, k);
    out.push(r);
  }
  return out.reverse();
}
function staffEmails() {
  var seen = {},
    L = [];
  (A.crew || []).forEach(function (c) {
    var e = String(c.email || '').toLowerCase();
    if (!e || c.gone || seen[e]) return;
    if (S.staff && S.staff[e] && S.staff[e].active === false) return;
    seen[e] = 1;
    L.push(e);
  });
  (A.att || []).forEach(function (a) {
    if (!seen[a.email] && S.staff && S.staff[a.email] && S.staff[a.email].active !== false) {
      seen[a.email] = 1;
      L.push(a.email);
    }
  });
  return L.sort((a, b) => sname(a).localeCompare(sname(b), 'ko'));
}

/* ── 그리기 ── */
function planTxt(p) {
  if (!p) return '';
  return (
    esc(p.t) +
    (p.from ? ' ' + p.from + '~' + p.to : '') +
    (p.kind === 'am' ? ' · 오전 반차' : p.kind === 'pm' ? ' · 오후 반차' : p.kind === 'early' ? ' · Early Off' : '')
  );
}
function pills(r) {
  var h = '';
  if (r.j.late) h += '<b class="pill warn">지각 ' + durTxt(r.j.late) + '</b>';
  if (r.j.early) h += '<b class="pill warn">조퇴 ' + durTxt(r.j.early) + '</b>';
  if (r.m === 'in') h += '<b class="pill bad">출근 누락</b>';
  if (r.m === 'out') h += '<b class="pill bad">퇴근 누락</b>';
  if (r.a && r.a.fix) h += '<small class="muted">수정됨</small>';
  if (r.f && r.f.st === 'wait') h += '<b class="pill info">수정 요청 중</b>';
  else if (r.f && r.f.st === 'no' && !(r.a && r.a.fix)) h += '<small class="muted">요청 반려</small>';
  return h;
}
function ymBar() {
  var ym = ymNow();
  return (
    '<div class="ppcyc"><button class="btn sm ghost" data-act="ppatym" data-v="-1" aria-label="이전 달">‹</button><b>' +
    +ym.slice(0, 4) +
    '년 ' +
    +ym.slice(5) +
    '월</b><button class="btn sm ghost" data-act="ppatym" data-v="1" aria-label="다음 달">›</button></div>'
  );
}
/* 한 줄: 날짜 · 시각 · 근무 종류 · 표시 · (직원) 고치기 요청 / (관리자) 시각 고치기 */
function rowHTML(e, r, mode) {
  var times =
    mode === 'edit'
      ? '<input class="inp" type="time" data-attk="in" data-e="' +
        esc(e) +
        '" data-d="' +
        r.k +
        '" value="' +
        hmOf(msOf(r.a && r.a.in)) +
        '" aria-label="출근"><span>~</span><input class="inp" type="time" data-attk="out" data-e="' +
        esc(e) +
        '" data-d="' +
        r.k +
        '" value="' +
        hmOf(msOf(r.a && r.a.out)) +
        '" aria-label="퇴근">'
      : '<span class="att-t">' +
        (hmOf(msOf(r.a && r.a.in)) || '--:--') +
        ' ~ ' +
        (hmOf(msOf(r.a && r.a.out)) || '--:--') +
        '</span>';
  var m = minsOf(r.a);
  var h =
    '<div class="ppatt' +
    (r.m ? ' miss' : '') +
    '"><b class="att-d">' +
    md(r.k) +
    '</b>' +
    times +
    '<span class="small muted att-p">' +
    (r.p ? planTxt(r.p) : '근무 외') +
    (m ? ' · ' + hrsTxt(m) : '') +
    '</span>' +
    pills(r) +
    (mode === 'me' && !(r.f && r.f.st === 'wait')
      ? '<button class="btn sm ghost att-fx" data-act="ppatfix" data-v="' + r.k + '">수정 요청</button>'
      : '') +
    (mode === 'me' && r.f && r.f.st === 'wait'
      ? '<button class="btn sm ghost att-fx" data-act="ppatfixdel" data-v="' + esc(r.f.id) + '">요청 취소</button>'
      : '') +
    '</div>';
  if (mode === 'me' && A.fixOpen === r.k) h += fixFormHTML(r);
  return h;
}
function fixFormHTML(r) {
  return (
    '<div class="card att-ff"><b>' +
    md(r.k) +
    ' 수정 요청</b><div class="row"><label class="small">출근 <input class="inp" type="time" id="af-in" value="' +
    hmOf(msOf(r.a && r.a.in)) +
    '"></label><label class="small">퇴근 <input class="inp" type="time" id="af-out" value="' +
    hmOf(msOf(r.a && r.a.out)) +
    '"></label></div><input class="inp" id="af-why" maxlength="200" placeholder="사유 (예: 퇴근을 깜빡했어요)" aria-label="사유">' +
    '<div class="row"><span class="sp"></span><button class="btn ghost" data-act="ppatfixx">취소</button><button class="btn" data-act="ppatfixsend" data-v="' +
    r.k +
    '">보내기</button></div></div>'
  );
}
function geoOk() {
  try {
    return localStorage.getItem('sodam_geook') === S.u.uid;
  } catch {
    return false;
  }
}
var WHY = {
  acc: '위치가 아직 정확하지 않아요 · 창가로 가거나 잠시 뒤 다시 눌러 주세요',
  nopos: '위치를 받지 못했어요 · 잠시 뒤 다시 눌러 주세요',
  unset: '관리자가 매장 위치를 아직 정하지 않았어요',
  done: '이미 기록됐어요',
  noin: '오늘 출근 기록이 없어요 · 아래 날짜에서 수정 요청을 보내 주세요',
};
function msgHTML() {
  var m = A.msg;
  if (!m) return '';
  if (m.perm)
    return (
      '<div class="att-msg bad"><b>위치 권한이 꺼져 있어요</b>' +
      '<span class="small">아이폰: 설정 → 개인정보 보호 및 보안 → 위치 서비스 → Safari 웹 사이트 → "앱을 사용하는 동안"</span>' +
      '<span class="small">안드로이드: 주소창 왼쪽 자물쇠(홈 화면 앱은 앱 정보) → 권한 → 위치 → 허용</span>' +
      '<span class="small muted">켠 뒤 다시 눌러 주세요</span></div>'
    );
  return (
    '<div class="att-msg bad"><span>' +
    esc(m.t) +
    '</span>' +
    (m.retry ? '<button class="btn sm" data-act="ppatpunch" data-v="' + m.retry + '">다시 확인</button>' : '') +
    '</div>'
  );
}
/* 오늘 카드: 내 근무 · 출근/퇴근 버튼 (내 근태 화면과 '나' 페이지가 같이 써요) */
function clockHTML(c0, punchOn) {
  var t = today(),
    e = S.email,
    me = [attOn(e, t)].filter((x) => x && x.in)[0] || null /* 출근 없이 퇴근만 적힌 날은 출근 전 */,
    y = attOn(e, addD(t, -1)),
    p = planFor(e, t, c0),
    yOpen = !me && y && y.in && !y.out && new Date().getHours() < 6;
  var k = !me ? (yOpen ? 'out' : 'in') : !me.out ? 'out' : '';
  var st = me
    ? '출근 ' + hmOf(msOf(me.in)) + (me.out ? ' · 퇴근 ' + hmOf(msOf(me.out)) : '')
    : yOpen
      ? '어제 출근 ' + hmOf(msOf(y.in)) + ' · 퇴근 전'
      : '아직 출근 전';
  var btn = A.busy
    ? '<button class="btn big" disabled>' + (A.busy === 'geo' ? '위치 확인 중…' : '기록 중…') + '</button>'
    : k
      ? '<button class="btn big" data-act="ppatpunch" data-v="' +
        k +
        '">' +
        (k === 'in' ? '출근' : '퇴근') +
        '</button>'
      : '<span class="pill ok">오늘 근무 종료 · ' + hrsTxt(minsOf(me)) + '</span>';
  var ask = A.geoAsk
    ? '<div class="att-msg"><b>📍 위치 확인 동의</b><span class="small">출근·퇴근을 누를 때만 휴대폰 위치로 매장 근처인지 확인해요. 위치(좌표)는 저장하지 않고, 매장에서 떨어진 거리만 기록에 남아요.</span>' +
      '<div class="row"><span class="sp"></span><button class="btn ghost" data-act="ppatgeono">취소</button><button class="btn" data-act="ppatgeook">동의하고 ' +
      (A.geoAsk === 'in' ? '출근' : '퇴근') +
      '</button></div></div>'
    : '';
  return (
    '<div class="card ppclock"><div class="att-now"><b>' +
    md(t) +
    '</b><span class="small muted">' +
    (p
      ? '오늘 ' + planTxt(p)
      : crewOf(e)
        ? offFull(e, t)
          ? '오늘은 휴무예요'
          : '오늘은 근무가 아니에요'
        : '근무 명단에 내 계정이 연결되지 않았어요 · 관리자에게 연결을 요청해 주세요') +
    '</span>' +
    (punchOn
      ? '<span class="small">' +
        st +
        '</span>' +
        (c0.geo.on ? '<span class="small muted">📍 매장 근처에서만 기록돼요</span>' : '')
      : '') +
    '</div>' +
    (punchOn ? btn : '') +
    '</div>' +
    (punchOn ? ask + msgHTML() : '')
  );
}
/* '나' 페이지: 오늘 카드 · 이번 달 근무일(지난 날/모두) */
function attTodayHTML(pc, punchOn) {
  startAtt(false);
  return ready() ? clockHTML(ac(pc), punchOn) : '<div class="card ppclock mewait"></div>';
}
function attMonth(pc) {
  if (!ready() || !crewOf(S.email)) return null;
  var c0 = ac(pc),
    t = today(),
    n = { past: 0, all: 0 };
  for (var k = t.slice(0, 8) + '01', end = mEnd(t.slice(0, 7)); k <= end; k = addD(k, 1))
    if (planFor(S.email, k, c0)) {
      n.all++;
      if (k <= t) n.past++;
    }
  return n;
}
/* 직원: 내 근태 */
function meHTML(c0) {
  var e = S.email,
    ym = ymNow(),
    R = rowsOf(e, ym, c0),
    tot = R.reduce((s, r) => s + minsOf(r.a), 0),
    days = R.filter((r) => r.a && r.a.in).length;
  return (
    clockHTML(c0, true) +
    ymBar() +
    '<p class="small muted">' +
    days +
    '일 · ' +
    hrsTxt(tot) +
    ' · 잘못 기록됐거나 누락된 날은 그 줄의 "수정 요청"</p>' +
    (R.length ? R.map((r) => rowHTML(e, r, 'me')).join('') : '<p class="small muted">이 달엔 근무·기록이 없어요.</p>')
  );
}
/* 관리자: 오늘 근무 현황 */
var TS = [
  ['in', '출근', 'ok'],
  ['late', '지각', 'warn'],
  ['miss', '미출근', 'bad'],
  ['wait', '출근 전', ''],
  ['out', '퇴근', ''],
  ['off', '휴무', ''],
];
function todayList(c0) {
  var t = today(),
    now = kstMin(Date.now()),
    L = [];
  staffEmails().forEach(function (e) {
    var c = crewOf(e),
      a = attOn(e, t),
      off = c ? offOf(c, t) : null,
      p = planFor(e, t, c0);
    if (off && !off.kind && c && onDayOf(c, (dayA(t).a || {})[c.id], t)) return L.push({ e: e, s: 'off' });
    if (!p && !a) return;
    var s;
    if (a && a.out) s = 'out';
    else if (a && a.in) s = judge(a, p, c0.grace).late ? 'late' : 'in';
    else {
      var f = p && p.from ? p.from.split(':') : null;
      s = f && now <= +f[0] * 60 + +f[1] + c0.grace ? 'wait' : 'miss';
    }
    L.push({ e: e, s: s, p: p, a: a });
  });
  return L;
}
function todayHTML(c0) {
  var L = todayList(c0),
    n = {};
  L.forEach((x) => (n[x.s] = (n[x.s] || 0) + 1));
  var f = A.tf || '',
    show = L.filter((x) => !f || x.s === f || (f === 'in' && x.s === 'late'));
  var h =
    '<div class="card att-today"><div class="row"><h3>오늘 근무 현황</h3><span class="sp"></span><span class="small muted">' +
    md(today()) +
    '</span></div><div class="att-chips">';
  TS.forEach(function (s) {
    var c = (n[s[0]] || 0) + (s[0] === 'in' ? n.late || 0 : 0);
    h +=
      '<button class="att-chip' +
      (f === s[0] ? ' on' : '') +
      '" data-act="ppattf" data-v="' +
      (f === s[0] ? '' : s[0]) +
      '"><b class="' +
      s[2] +
      '">' +
      c +
      '</b><span>' +
      s[1] +
      '</span></button>';
  });
  h += '</div>';
  if (!L.length) return h + '<p class="small muted">오늘 근무가 잡힌 사람이 없어요.</p></div>';
  h += '<div class="att-tl">';
  show.forEach(function (x) {
    var s = TS.filter((y) => y[0] === x.s)[0];
    h +=
      '<button class="att-tr" data-act="ppatwho" data-v="' +
      esc(x.e) +
      '"><b>' +
      esc(sname(x.e)) +
      '</b><span class="small muted">' +
      (x.p ? planTxt(x.p) : x.s === 'off' ? '' : '근무 외') +
      '</span><span class="sp"></span><span class="small">' +
      (x.a ? hmOf(msOf(x.a.in)) + (x.a.out ? '~' + hmOf(msOf(x.a.out)) : '') : '') +
      '</span><b class="pill ' +
      s[2] +
      '">' +
      s[1] +
      '</b></button>';
  });
  return h + '</div></div>';
}
function reqHTML() {
  var L = (A.fix || []).filter((f) => f.st === 'wait').sort((a, b) => (a.at || 0) - (b.at || 0));
  if (!L.length) return '';
  return (
    '<div class="card"><h3>수정 요청 <b class="pill info">' +
    L.length +
    '</b></h3>' +
    L.map(function (f) {
      return (
        '<div class="att-rq"><div><b>' +
        esc(sname(f.email)) +
        '</b> <span class="small">' +
        md(f.date) +
        (f.in ? ' · 출근 ' + esc(f.in) : '') +
        (f.out ? ' · 퇴근 ' + esc(f.out) : '') +
        '</span>' +
        (f.why ? '<div class="small muted">' + esc(f.why) + '</div>' : '') +
        '</div><span class="sp"></span><button class="btn sm ghost" data-act="ppatno" data-v="' +
        esc(f.id) +
        '">반려</button><button class="btn sm" data-act="ppatok" data-v="' +
        esc(f.id) +
        '">승인</button></div>'
      );
    }).join('') +
    '</div>'
  );
}
/* 🗓 직원별 근태 (원제님 2026-12-28, 출석부처럼): 직원 한 줄 · 날짜 한 칸 + 그달 합계 · PC 는 한 달, 휴대폰은 7일씩 */
var GM = {
  o: ['', '정상'],
  l: ['지', '지각'],
  e: ['조', '조퇴'],
  le: ['지조', '지각·조퇴'],
  m: ['!', '누락'],
  v: ['휴', '휴무'],
  n: ['', '근무 중'],
  f: ['', '근무 예정'],
  u: ['–', '기록 없음'],
};
/* 휴대폰에서 보는 7일: 이번 달은 오늘까지, 지난 달은 말일까지 */
function weekDays() {
  var ym = ymNow(),
    t = today(),
    end = A.w7 || (ym === t.slice(0, 7) ? t : mEnd(ym)),
    L = [];
  for (var i = 6; i >= 0; i--) L.push(addD(end, -i));
  return L;
}
function markOf(e, k, c0) {
  var c = crewOf(e, k),
    d = dayOf(e, k, c0),
    o = c ? offOf(c, k) : null;
  d.off = !!(o && !o.kind && onDayOf(c, (dayA(k).a || {})[c.id], k));
  var s = dayMark(d, k, today()),
    a = d.a;
  return {
    s: s,
    /* PC: 칸에 마우스를 올리면 시각까지 */
    tip:
      md(k) +
      (s ? ' ' + GM[s][1] : ' 근무 없음') +
      (a ? ' · ' + (hmOf(msOf(a.in)) || '--:--') + ' ~ ' + (hmOf(msOf(a.out)) || '--:--') : ''),
  };
}
function gridCard(c0) {
  var ym = ymNow(),
    t = today(),
    ph = narrow(),
    D = [],
    used = {},
    GF = [
      ['', '전체'],
      ['late', '지각'],
      ['early', '조퇴'],
      ['ms', '누락'],
    ];
  if (ph) D = weekDays();
  else for (var k = ym + '-01'; k <= mEnd(ym); k = addD(k, 1)) D.push(k);
  var P = staffEmails().map(function (e) {
    var R = rowsOf(e, ym, c0);
    return {
      e: e,
      days: R.filter((r) => r.a && r.a.in).length,
      min: R.reduce((x, r) => x + minsOf(r.a), 0),
      late: R.filter((r) => r.j.late).length,
      early: R.filter((r) => r.j.early).length,
      ms: R.filter((r) => r.m).length,
    };
  });
  var f = A.gf || '',
    show = P.filter((p) => !f || p[f]);
  var hd = function (k) {
    var w = new Date(k + 'T00:00:00').getDay();
    return {
      c: (k === t ? ' td' : '') + (w === 0 || HOLI[k] ? ' sun' : w === 6 ? ' sat' : ''),
      d: +k.slice(8),
      w: WD[w],
    };
  };
  var cell = function (p, k) {
    var m = markOf(p.e, k, c0);
    if (m.s) used[m.s] = 1;
    return (
      '<i class="ag' +
      (m.s ? ' g-' + m.s : '') +
      '" title="' +
      esc(m.tip) +
      '" aria-label="' +
      esc(m.tip) +
      '">' +
      (m.s ? GM[m.s][0] : '') +
      '</i>'
    );
  };
  var sum = function (p) {
    return '<span class="small muted">' + p.days + '일 · ' + Math.round(p.min / 60) + '시간' + '</span>';
  };
  var pl = function (p) {
    return (
      (p.late ? '<b class="pill warn">지각 ' + p.late + '</b>' : '') +
      (p.early ? '<b class="pill warn">조퇴 ' + p.early + '</b>' : '') +
      (p.ms ? '<b class="pill bad">누락 ' + p.ms + '</b>' : '')
    );
  };
  var h =
    '<div class="card att-g"><div class="row"><h3>직원별 근태</h3><span class="sp"></span>' +
    (ph
      ? '<div class="ppcyc"><button class="btn sm ghost" data-act="ppatwk" data-v="-7" aria-label="이전 7일">‹</button><b>' +
        mdS(D[0]) +
        ' ~ ' +
        mdS(D[6]) +
        '</b><button class="btn sm ghost" data-act="ppatwk" data-v="7" aria-label="다음 7일"' +
        (D[6] >= t ? ' disabled' : '') +
        '>›</button></div>'
      : ymBar()) +
    '</div><div class="row agf">' +
    GF.map(function (x) {
      return (
        '<button class="chip" data-act="ppatgf" data-v="' +
        x[0] +
        '" aria-pressed="' +
        (f === x[0]) +
        '">' +
        x[1] +
        ' ' +
        (x[0] ? P.filter((p) => p[x[0]]).length : P.length) +
        '명</button>'
      );
    }).join('') +
    (ph ? '<span class="small muted">합계는 ' + +ym.slice(5) + '월 기준</span>' : '') +
    '</div>';
  if (!show.length) h += '<p class="small muted">' + (P.length ? '해당하는 직원이 없어요.' : '직원이 없어요.') + '</p>';
  else if (ph)
    h += show
      .map(function (p) {
        return (
          '<button class="agp" data-act="ppatwho" data-v="' +
          esc(p.e) +
          '"><span class="agn"><b>' +
          esc(sname(p.e)) +
          '</b>' +
          sum(p) +
          '<span class="sp"></span>' +
          pl(p) +
          '</span><span class="agw">' +
          D.map(function (k) {
            var x = hd(k);
            return '<span class="' + x.c + '"><small>' + x.d + ' ' + x.w + '</small>' + cell(p, k) + '</span>';
          }).join('') +
          '</span></button>'
        );
      })
      .join('');
  else
    h +=
      '<div class="agx"><table class="agt"><thead><tr><th class="nm">직원</th>' +
      D.map(function (k) {
        var x = hd(k);
        return '<th class="' + x.c + '">' + x.d + '<small>' + x.w + '</small></th>';
      }).join('') +
      '<th class="s">' +
      +ym.slice(5) +
      '월 합계</th></tr></thead><tbody>' +
      show
        .map(function (p) {
          return (
            '<tr data-act="ppatwho" data-v="' +
            esc(p.e) +
            '"><td class="nm"><button data-act="ppatwho" data-v="' +
            esc(p.e) +
            '">' +
            esc(sname(p.e)) +
            '</button></td>' +
            D.map((k) => '<td' + (k === t ? ' class="td"' : '') + '>' + cell(p, k) + '</td>').join('') +
            '<td class="s">' +
            sum(p) +
            pl(p) +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table></div>';
  h +=
    '<div class="agl small muted">' +
    ['o', 'l', 'e', 'le', 'm', 'v', 'n', 'f', 'u']
      .filter((s) => used[s])
      .map((s) => '<span><i class="ag g-' + s + '">' + GM[s][0] + '</i>' + GM[s][1] + '</span>')
      .join('') +
    '</div>';
  return h + cfgLine(c0) + '</div>';
}
/* 기준 안내 + 엑셀 */
function cfgLine(c0) {
  return (
    '<div class="row"><span class="small muted">근무 종류 시간 기준 · 지각 유예 ' +
    c0.grace +
    '분' +
    (c0.from ? ' · 누락은 ' + md(c0.from) + '부터' : ' · 누락은 시작일을 정하면 세요') +
    (c0.geo.on ? ' · 📍 GPS 확인 켜짐' : '') +
    '</span><span class="sp"></span><button class="btn sm ghost" data-act="ppatcsv">' +
    ic('download') +
    ' 엑셀(CSV)</button></div>'
  );
}
function admHTML(c0) {
  var ym = ymNow();
  if (A.who) {
    var R = rowsOf(A.who, ym, c0);
    return (
      ymBar() +
      cfgLine(c0) +
      '<div class="row"><button class="btn sm ghost" data-act="ppatwho" data-v="">' +
      ic('back') +
      ' 모두</button><b>' +
      esc(sname(A.who)) +
      '</b></div><p class="small muted">시각을 수정하면 바로 저장돼요 · 누락된 날도 시각을 넣으면 기록이 생겨요.</p>' +
      (R.length
        ? R.map((r) => rowHTML(A.who, r, 'edit')).join('')
        : '<p class="small muted">이 달엔 근무·기록이 없어요.</p>')
    );
  }
  var miss = [];
  staffEmails().forEach(function (e) {
    rowsOf(e, ym, c0).forEach(function (r) {
      if (r.m) miss.push({ e: e, r: r });
    });
  });
  var mh = miss.length
    ? '<div class="card"><h3>출퇴근 누락 <b class="pill bad">' +
      miss.length +
      '</b></h3>' +
      miss
        .sort((a, b) => b.r.k.localeCompare(a.r.k))
        .slice(0, 30)
        .map(
          (x) =>
            '<button class="att-tr" data-act="ppatwho" data-v="' +
            esc(x.e) +
            '"><b>' +
            esc(sname(x.e)) +
            '</b><span class="small">' +
            md(x.r.k) +
            '</span><span class="sp"></span><b class="pill bad">' +
            (x.r.m === 'in' ? '출근 누락' : '퇴근 누락') +
            '</b></button>',
        )
        .join('') +
      '</div>'
    : '';
  /* 근무 명단에 Gmail 이 없으면 근태에서 빠지고 본인 화면엔 근무가 안 보여요 */
  var t = today(),
    no = A.crew.filter((c) => !String(c.email || '').trim() && !(c.gone && c.gone <= t) && !(c.ce && c.ce < t));
  var nh = no.length
    ? '<p class="small muted">Gmail이 연결되지 않은 근무자 ' +
      no.length +
      '명: ' +
      no.map((c) => esc(c.name)).join(', ') +
      ' · 근무 → 근무 명단에서 연결하면 근태에 표시돼요.</p>'
    : '';
  return todayHTML(c0) + nh + gridCard(c0) + reqHTML() + mh;
}
function attHTML(adm, pc) {
  startAtt(isAdmin()); /* 관리자는 처음부터 모두 들어요 (직원 화면을 먼저 열어도) */
  if (!ready()) return '<p class="muted stempty">불러오는 중…</p>';
  var c0 = ac(pc);
  return adm ? admHTML(c0) : meHTML(c0);
}
/* 관리자 탭 → OKR·HR 설정: 근태 칸 */
function attCfgHTML(pc) {
  var c0 = ac(pc),
    g = c0.geo,
    set = typeof g.lat === 'number';
  return (
    '<div class="card"><h3>근태 설정</h3><p class="small muted" style="margin:0">지각·조퇴는 사람마다 그날 근무 종류 시간으로 따져요. 근무 시간과 반차 시각은 관리자 탭 → 근무 → 근무 명단 → 근무 종류에서 바꿔요. 연장·야간은 표시하지 않아요.</p>' +
    '<label class="row small">지각 유예 <input class="inp" type="number" id="pa-grace" min="0" max="60" value="' +
    c0.grace +
    '" style="width:80px"> 분</label><label class="row small">누락 집계 시작일 <input class="inp" type="date" id="pa-from" value="' +
    esc(c0.from) +
    '"></label><p class="small muted" style="margin:0">이날부터 근무인데 출퇴근 기록이 없으면 누락으로 표시하고 다음 날 아침 본인에게 알려요. 비워 두면 누락을 세지 않아요.</p><h4 style="margin:6px 0 0">📍 GPS 출퇴근 확인</h4>' +
    '<div class="row"><span class="small">' +
    (g.on ? '<b class="pill ok">켜짐</b>' : '<b class="pill">꺼짐</b>') +
    '</span><span class="sp"></span><button class="btn sm' +
    (g.on ? ' ghost' : '') +
    '" data-act="ppatgeo">' +
    (g.on ? '끄기' : A.geoArm ? '한 번 더 누르면 켜져요' : '켜기') +
    '</button></div>' +
    '<div class="row"><span class="small">매장 위치 ' +
    (set
      ? '정해 둠 <span class="muted">(' + g.lat.toFixed(5) + ', ' + g.lng.toFixed(5) + ')</span>'
      : '<b>아직 안 정함</b>') +
    '</span><span class="sp"></span><button class="btn sm ghost" data-act="ppatgeohere"' +
    (A.hereBusy ? ' disabled' : '') +
    '>' +
    (A.hereBusy ? '위치 확인 중…' : '지금 위치를 매장으로') +
    '</button></div><label class="row small">반경 <input class="inp" type="number" id="pa-r" min="30" max="1000" step="10" value="' +
    (g.r || DEF.r) +
    '" style="width:90px"> m</label>' +
    '<p class="small muted" style="margin:0">켜면 매장 반경 안에서만 출근·퇴근이 기록돼요(처음 한 번 위치 확인 동의). 좌표는 저장하지 않고 거리만 남겨요. 실내에선 위치가 수십 m 튈 수 있어 100m 안팎을 권해요. 켜기 전에 서버 배포와 보안 규칙 게시가 끝나 있어야 해요.</p>' +
    '<div class="row"><span class="sp"></span><button class="btn" data-act="ppatcfgsave">저장</button></div></div>'
  );
}

/* ── 동작 ── */
function pcSet(d) {
  return dref('people/cfg')
    .set(Object.assign(d, { by: S.u.uid, at: FV.serverTimestamp() }), { merge: true })
    .catch(fail);
}
/* 출근·퇴근은 늘 서버 attPunch 로 (원제님 2026-12-29): 앱이 직접 쓰면 GPS 설정을 아직 못 받았거나 이미 기록된 날 '권한이 없어요'로 막혔어요 */
function punch(k, pc) {
  A.msg = null;
  if (A.busy) return;
  if (ac(pc).geo.on) return punchGeo(k);
  send(k, null);
}
function punchGeo(k) {
  if (!geoOk()) {
    A.geoAsk = k;
    render();
    return;
  }
  if (!navigator.geolocation) {
    A.msg = { t: '이 기기에서는 위치를 확인할 수 없어요' };
    render();
    return;
  }
  A.busy = 'geo';
  render();
  navigator.geolocation.getCurrentPosition(
    function (p) {
      send(k, p.coords);
    },
    function (err) {
      A.busy = null;
      A.msg = err && err.code === 1 ? { perm: true } : { t: WHY.nopos, retry: k };
      render();
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
  );
}
function send(k, c) {
  if (!c) {
    A.busy = 'save';
    render();
  }
  fns
    .httpsCallable('attPunch', { timeout: 20000 })(
      c ? { k: k, lat: c.latitude, lng: c.longitude, acc: c.accuracy } : { k: k },
    )
    .then(
      function (r) {
        var d = r.data || {};
        A.busy = null;
        /* 이 화면은 GPS 가 꺼진 줄 알았는데 서버에선 켜져 있을 때 → 위치를 받아 다시 */
        if (!c && d.why === 'nopos') return punchGeo(k);
        if (d.ok) toast(k === 'in' ? '출근이 기록됐어요' : '퇴근이 기록됐어요');
        else
          A.msg =
            d.why === 'far'
              ? { t: '매장에서 ' + d.d + 'm 떨어져 있어요 · ' + d.r + 'm 안에서만 기록돼요', retry: k }
              : { t: WHY[d.why] || '기록하지 못했어요', retry: d.why === 'acc' || d.why === 'nopos' ? k : '' };
        render();
      },
      function (e) {
        var code = String((e && e.code) || '');
        A.busy = null;
        A.msg = {
          t: /internal|unavailable|deadline/.test(code)
            ? '기록됐는지 확인하지 못했어요 · 인터넷 연결을 확인하고 다시 눌러 주세요'
            : '기록하지 못했어요 · ' + errMsg(e),
          retry: k,
        };
        render();
      },
    );
}
function attCsv(pc) {
  var c0 = ac(pc),
    ym = ymNow(),
    rows = [['이름', '날짜', '근무', '출근', '퇴근', '근무(분)', '지각(분)', '조퇴(분)', '누락', '수정됨']];
  staffEmails().forEach(function (e) {
    rowsOf(e, ym, c0)
      .slice()
      .reverse()
      .forEach(function (r) {
        rows.push([
          sname(e),
          r.k,
          r.p ? planTxt(r.p) : '근무 외',
          hmOf(msOf(r.a && r.a.in)),
          hmOf(msOf(r.a && r.a.out)),
          Math.round(minsOf(r.a)),
          r.j.late || '',
          r.j.early || '',
          r.m === 'in' ? '출근' : r.m === 'out' ? '퇴근' : '',
          r.a && r.a.fix ? 'O' : '',
        ]);
      });
  });
  var csv = '﻿' + rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = '근태_' + ym + '.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
/* 관리자: 그 날 기록을 고쳐요 (없으면 만들어요) · hm 'HH:MM' 또는 '' */
function attWrite(e, k, d) {
  var o = { email: e, date: k, fix: S.u.uid };
  ['in', 'out'].forEach(function (f) {
    if (d[f] === undefined) return;
    o[f] = d[f] ? firebase.firestore.Timestamp.fromMillis((f === 'out' ? outToMs : hmToMs)(k, d[f])) : FV.delete();
  });
  if (!attOn(e, k)) o.by = S.u.uid;
  return dref('att/' + e + '_' + k).set(o, { merge: true });
}
function val(x) {
  var el = document.getElementById(x);
  return el ? el.value : '';
}
function attActs(a, v, pc) {
  switch (a) {
    case 'ppatym': {
      var p = ymNow().split('-'),
        d = new Date(+p[0], +p[1] - 1 + +v, 1);
      A.ym = d.getFullYear() + '-' + pad(d.getMonth() + 1);
      A.w7 = null;
      render();
      return true;
    }
    case 'ppatwk': {
      var e7 = addD(weekDays()[6], +v);
      if (e7 > today()) e7 = today();
      A.w7 = e7;
      A.ym = e7.slice(0, 7);
      render();
      return true;
    }
    case 'ppatgf':
      A.gf = A.gf === v ? '' : v || '';
      render();
      return true;
    case 'ppatwho':
      A.who = v || null;
      render();
      return true;
    case 'ppattf':
      A.tf = v || '';
      render();
      return true;
    case 'ppatcsv':
      attCsv(pc);
      return true;
    case 'ppatpunch':
      punch(v, pc);
      return true;
    case 'ppatgeook':
      try {
        localStorage.setItem('sodam_geook', S.u.uid);
      } catch {}
      var k = A.geoAsk;
      A.geoAsk = null;
      punch(k, pc);
      return true;
    case 'ppatgeono':
      A.geoAsk = null;
      render();
      return true;
    case 'ppatfix':
      A.fixOpen = A.fixOpen === v ? null : v;
      render();
      return true;
    case 'ppatfixx':
      A.fixOpen = null;
      render();
      return true;
    case 'ppatfixsend': {
      var fi = val('af-in'),
        fo = val('af-out'),
        why = val('af-why').trim().slice(0, 200);
      if (!fi && !fo) return (toast('출근이나 퇴근 시각을 입력해 주세요'), true);
      if (!why) return (toast('사유를 입력해 주세요'), true);
      if (held('attfix')) return true;
      hold(
        'attfix',
        dcol('attfix').add({
          email: S.email,
          date: v,
          in: fi,
          out: fo,
          why: why,
          st: 'wait',
          by: S.u.uid,
          at: Date.now(),
        }),
      ).then(function () {
        A.fixOpen = null;
        toast('수정 요청을 보냈어요');
        render();
      }, fail);
      return true;
    }
    case 'ppatfixdel':
      dref('attfix/' + v)
        .delete()
        .then(() => toast('요청을 취소했어요'), fail);
      return true;
    case 'ppatok': {
      var f = (A.fix || []).filter((x) => x.id === v)[0];
      if (!f) return true;
      var dd = {};
      if (f.in) dd.in = f.in;
      if (f.out) dd.out = f.out;
      attWrite(f.email, f.date, dd)
        .then(() => dref('attfix/' + v).update({ st: 'ok', dec: S.u.uid, decAt: Date.now() }))
        .then(() => toast('승인했어요 · 기록을 수정했어요'), fail);
      return true;
    }
    case 'ppatno':
      dref('attfix/' + v)
        .update({ st: 'no', dec: S.u.uid, decAt: Date.now() })
        .then(() => toast('반려했어요'), fail);
      return true;
    case 'ppatcfgsave': {
      var g = Object.assign({}, ac(pc).geo);
      g.r = Math.min(1000, Math.max(30, +val('pa-r') || DEF.r));
      pcSet({
        grace: Math.min(60, Math.max(0, +val('pa-grace') || 0)),
        attFrom: val('pa-from') || '',
        geo: g,
      }).then(() => toast('저장했어요'));
      return true;
    }
    case 'ppatgeo': {
      var g2 = Object.assign({}, ac(pc).geo);
      if (g2.on) {
        g2.on = false;
        A.geoArm = false;
        pcSet({ geo: g2 }).then(() => toast('GPS 확인을 껐어요'));
        return true;
      }
      if (typeof g2.lat !== 'number') return (toast('먼저 매장에서 "지금 위치를 매장으로"를 눌러 주세요'), true);
      if (!A.geoArm) {
        A.geoArm = true;
        render();
        return true;
      }
      A.geoArm = false;
      g2.on = true;
      pcSet({ geo: g2 }).then(() => toast('GPS 확인을 켰어요'));
      return true;
    }
    case 'ppatgeohere':
      if (!navigator.geolocation) return (toast('이 기기에서는 위치를 확인할 수 없어요'), true);
      A.hereBusy = true;
      render();
      navigator.geolocation.getCurrentPosition(
        function (p) {
          A.hereBusy = false;
          var g3 = Object.assign({}, ac(pc).geo, {
            lat: Math.round(p.coords.latitude * 1e6) / 1e6,
            lng: Math.round(p.coords.longitude * 1e6) / 1e6,
          });
          pcSet({ geo: g3 }).then(() => toast('매장 위치를 정했어요 · 오차 약 ' + Math.round(p.coords.accuracy) + 'm'));
        },
        function (err) {
          A.hereBusy = false;
          toast(err && err.code === 1 ? '위치 권한을 허용해 주세요' : '위치를 받지 못했어요 · 다시 눌러 주세요');
          render();
        },
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
      );
      return true;
  }
  return false;
}
/* 관리자 시각 고치기: 입력칸을 바꾸면 바로 (빠진 날은 새로 만들어요) */
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t || !t.getAttribute || !t.getAttribute('data-attk')) return;
  var o = {};
  o[t.getAttribute('data-attk')] = t.value || '';
  attWrite(t.getAttribute('data-e'), t.getAttribute('data-d'), o).then(() => toast('수정했어요'), fail);
});
/* 앱을 켜 둔 채 날이 바뀌면 어제 근무·어제 버튼이 그대로 보였어요 → 돌아오거나 1분마다 날짜가 바뀌었으면 다시 그려요 */
var DAY = today();
function dayTurn() {
  if (document.hidden || DAY === today()) return;
  DAY = today();
  A.msg = null;
  if (S.u) render();
}
document.addEventListener('visibilitychange', dayTurn);
setInterval(dayTurn, 60000);
/* 알림(#att · #att/adm)으로 들어올 때 · 관리자 탭 '인력 관리'에서 다른 사람 보기를 접어요 */
function attReset() {
  A.who = null;
  A.fixOpen = null;
}
/* 관리자 탭 '처리할 것': 기다리는 고치기 요청 수 */
function attWaitN() {
  startAtt(isAdmin());
  return (A.fix || []).filter((f) => f.st === 'wait').length;
}
export { attHTML, attCfgHTML, attActs, attReset, attWaitN, attTodayHTML, attMonth };
