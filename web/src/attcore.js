/* 🕙 근태의 밑바탕 (att.js 에서 나눔) — 상태 A · 출퇴근 기록 듣기 · 하루 계산 · 줄 조각 */
import { pad, msOf, today, addD, mEnd, esc, md } from './util.js';
import { listen, unlistenAll } from './listen.js';
import { S, UN } from './state.js';
import { render } from './redraw.js';
import { dref, dcol } from './store.js';
import { TYPES_DEF, DEF, planOf, judge, missOf } from '../../functions/attrules.js';
import { crewFor, twins, onDayOf } from '../../functions/calrules.js';

var A = {};
var ON = 0 /* 0 안 들음 · 1 내 것만(직원·'나' 페이지) · 2 모두(관리자 근태 화면) */,
  MUN = {};
function noop() {}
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
function ymNow() {
  return A.ym || today().slice(0, 7);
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
/* 휴대폰에서 보는 7일: 이번 달은 오늘까지, 지난 달은 말일까지 */
function weekDays() {
  var ym = ymNow(),
    t = today(),
    end = A.w7 || (ym === t.slice(0, 7) ? t : mEnd(ym)),
    L = [];
  for (var i = 6; i >= 0; i--) L.push(addD(end, -i));
  return L;
}

export {
  A,
  MUN,
  hearAtt,
  ON,
  hear,
  ymNow,
  weekDays,
  crewOf,
  dayA,
  offOf,
  hmOf,
  hrsTxt,
  minsOf,
  planFor,
  attOn,
  planTxt,
  startAtt,
  ac,
  rowsOf,
  ymBar,
  rowHTML,
  dayOf,
};
