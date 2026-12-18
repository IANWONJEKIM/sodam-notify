/* 👥 PEOPLE 탭 (원제님 2026-12-08, peopletab.js · 프로필·접속 표시는 people.js) — OKR + HR 한 탭 · 직원과 관리자가 보는 메뉴·범위가 달라요
   무겁게 시작해서 덜어내기: 기능마다 관리자 탭 → PEOPLE 에서 켜고 꺼요(꺼도 기록은 남아요)
   데이터 (보안 규칙 firestore.rules · 테스트 tests/firestore.rules.test.js)
   - people/cfg {off{기능:true}, unit q|m|h(OKR 주기), ckDay(0~6), ckTime 'HH:MM', inT, outT(출퇴근 기준), onT[], offT[](입·퇴사 체크리스트 양식), lastCk}
   - okr/{id} {lv co|team|me, team, owner(Gmail), vis all|me, cyc, title, parent, krs[{id,t,k num|pct|won|done,s,g,c,conf g|y|r,auto ''|sales|orders|aov,pj}], st on|closed, score, retro{good,bad,next}, by, at}
     · okr/{id}/cm/{x} {uid, text, emo, at} 댓글·응원
     · pp[Gmail 20명까지] 참여자(2026-12-18): 개인 OKR·체크인·댓글도 봄, 고치기·체크인은 담당만 · okr/{id}/log/{x} {uid, t new|edit|close|reopen, text, at} 기록(담당·관리자만 남김)
   - okrck/{id} {okr, owner, vis, pp(OKR 참여자 복사), cyc, wk(그 주 월요일), vals[{kr,v,conf}], note, block, by, at} 주간 체크인
   - hr/{email} {hire, ctype full|contract|part, cfrom, cto, days, birth, emerg{n,rel,p}, al(연차 조정), hcExp(보건증 만료)} · hr/{email}/docs/{id} {k, n, p, u, exp, by, at} · hrx/{email} {memo} 관리자만
   - att/{email}_{날짜} {email, date, in, out, fix, memo, by} 출퇴근
   - evc/{id} {name, from, to, items[{l,d}], st self|mgr|share|done} · evc/{id}/self/{email} {a{항목:점수}, note, at} · evc/{id}/mgr/{email} {a, note, shared, meet, at}
   - oo/{id} {email, date, agenda[{t,by}], note, todo[{t,done}], by, at} · oo/{id}/px/m {memo} 관리자만
   - kudo/{id} {from(uid), to(Gmail), text, at} · cl/{email} {on[{t,done}], off[{t,done}]} */
import { S, UN, isAdmin, sname, roleOfEmail, nameOf, narrow } from './state.js';
import { esc, toast, errMsg, pad, dk, pk, today, addD, md, mdS, WD } from './util.js';
import { pav } from './ui/common.js';
import { stOf } from './tasks.js';
import { dref, dcol } from './store.js';
import { needSales, salesDays, salesReady } from './salesdb.js';
import { db, firebase, stor } from './firebase.js';
import { render } from './ui/render.js';
import { ic } from './ui/icons.js';
import { DEF, lvOn, lvBal, lvType } from '../../functions/leaverules.js';

var FV = firebase.firestore.FieldValue;
var P = { v: '', cyc: '' };
var ON = false,
  CU = [],
  DU = []; /* 상세 화면에서만 듣는 구독 */
var FEAT = [
  ['okr', 'OKR (목표·핵심 결과)'],
  ['ck', '주간 체크인 · 알림'],
  ['eval', '평가'],
  ['oo', '1:1 면담'],
  ['kudo', '칭찬 카드'],
  ['att', '출퇴근 기록 · 근무시간'],
  ['card', '직원 카드 · 서류함 · 연차'],
  ['cl', '입사·퇴사 체크리스트'],
];
var CTYPE = { full: '정규직', contract: '계약직', part: '아르바이트' };
var KK = { num: '숫자', pct: '%', won: '금액', done: '완료 여부' };
var AUTO = { '': '직접 적기', sales: 'BOARD 매출(기간 합)', orders: 'BOARD 결제 건수(기간 합)', aov: 'BOARD 객단가' };
var CONF = { g: '🟢', y: '🟡', r: '🔴' };
var DOCK = ['근로계약서', '보건증', '통장 사본', '신분증 사본', '기타'];

/* ── 날짜 ── */
function ddiff(k) {
  return Math.round((pk(k) - pk(today())) / 86400000);
}
function wkOf(k) {
  var d = pk(k),
    w = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - w);
  return dk(d);
}
function hmOf(ms) {
  if (!ms) return '';
  var d = new Date(ms);
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function msOf(v) {
  return !v ? 0 : typeof v === 'number' ? v : v.toMillis ? v.toMillis() : +v || 0;
}
function hrsTxt(m) {
  m = Math.round(m);
  return Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + (m % 60) + '분' : '');
}
/* OKR 주기: q 분기(기본) · m 월 · h 반기 → {id, n, from, to} */
function cycOf(k, unit) {
  var y = +k.slice(0, 4),
    m = +k.slice(5, 7);
  unit = unit || 'q';
  if (unit === 'm') return mkCyc(y + '-' + pad(m), y + '년 ' + m + '월', y, m, 1);
  if (unit === 'h') {
    var h = m <= 6 ? 1 : 2;
    return mkCyc(y + '-H' + h, y + '년 ' + (h === 1 ? '상반기' : '하반기'), y, h === 1 ? 1 : 7, 6);
  }
  var q = Math.ceil(m / 3);
  return mkCyc(y + '-Q' + q, y + '년 ' + q + '분기', y, (q - 1) * 3 + 1, 3);
}
function mkCyc(id, n, y, m0, len) {
  var from = y + '-' + pad(m0) + '-01',
    e = new Date(y, m0 - 1 + len, 0);
  return { id: id, n: n, from: from, to: dk(e) };
}
function cycShift(c, n) {
  var unit = cfg().unit,
    d = pk(c.from);
  d.setMonth(d.getMonth() + n * (unit === 'm' ? 1 : unit === 'h' ? 6 : 3));
  return cycOf(dk(d), unit);
}
function curCyc() {
  var c = cycOf(today(), cfg().unit);
  if (P.cyc && P.cyc !== c.id) {
    for (var i = -8; i <= 4; i++) {
      var x = cycShift(c, i);
      if (x.id === P.cyc) return x;
    }
  }
  return c;
}
function cycName(id) {
  var c = cycOf(today(), cfg().unit);
  for (var i = -12; i <= 4; i++) {
    var x = cycShift(c, i);
    if (x.id === id) return x.n;
  }
  return id;
}
function noop() {}
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
/* PEOPLE 탭은 없어졌어요(2026-12-08) → OKR(BOARD)·홈 👥 PEOPLE·관리자 탭 OKR·HR 설정에서 보일 때 다시 그려요
   (예전 S.tab === 'people' 조건이 남아 있어 바뀐 내용이 바로 안 보였음 · 2026-12-10 정리) */
function soon() {
  if (S.tab === 'board' || S.tab === 'admin' || (S.view && S.view.k === 'people')) render();
}
function snap(s) {
  return s.docs.map(function (d) {
    var o = d.data();
    o.id = d.id;
    return o;
  });
}
function cfg() {
  var c = P.cfg || {};
  return {
    off: c.off || {},
    unit: c.unit || 'q',
    ckDay: c.ckDay == null ? 5 : +c.ckDay,
    ckTime: c.ckTime || '17:00',
    inT: c.inT || '11:00',
    outT: c.outT || '20:00',
    onT: c.onT || ['근로계약서 받기', '보건증 받기', '앱 계정 등록', '매장 안내', 'POS 사용법 안내'],
    offT: c.offT || ['유니폼·열쇠 반납', '앱 계정 끄기', '마지막 급여 정리', '근무 명단 퇴사 처리'],
  };
}
function on(f) {
  return !cfg().off[f];
}
function staffList() {
  return Object.keys(S.staff)
    .filter(function (e) {
      return S.staff[e].active !== false;
    })
    .sort(function (a, b) {
      return sname(a).localeCompare(sname(b), 'ko');
    });
}
function teams() {
  var t = {};
  Object.keys(S.staff).forEach(function (e) {
    (S.staff[e].teams || []).forEach(function (x) {
      if (x) t[x] = 1;
    });
  });
  return Object.keys(t).sort();
}
function myTeams() {
  return (S.staff[S.email] && S.staff[S.email].teams) || [];
}

/* ── 데이터 ── */
function startPeople() {
  if (ON) return;
  ON = true;
  UN.push(function () {
    CU.concat(DU).forEach(function (f) {
      try {
        f();
      } catch {}
    });
    CU = [];
    DU = [];
    ON = false;
    P.okr = P.ck = P.cfg = P.hr = P.att = P.evc = P.oo = P.kudo = P.cl = null;
    P.sales = null;
    P.salesC = null;
    P.lvc = null;
  });
  var adm = isAdmin(),
    me = S.email;
  CU.push(
    dref('people/cfg').onSnapshot(function (d) {
      P.cfg = d.data() || {};
      soon();
    }, noop),
  );
  /* 연차·월차 설정 (원제님 2026-12-14 · functions/leaverules.js) */
  CU.push(
    dref('leave/cfg').onSnapshot(function (d) {
      P.lvc = (d.exists && d.data()) || {};
      soon();
    }, noop),
  );
  /* OKR: 관리자는 전부 · 직원은 회사·팀(vis all) + 내 것 */
  if (adm)
    CU.push(
      dcol('okr').onSnapshot(function (s) {
        P.okr = snap(s);
        soon();
      }, noop),
    );
  else {
    var A = [],
      B = [],
      Cp = [];
    var mix = function () {
      var seen = {};
      P.okr = A.concat(B, Cp).filter(function (o) {
        return seen[o.id] ? false : (seen[o.id] = true);
      });
      soon();
    };
    CU.push(
      dcol('okr')
        .where('vis', '==', 'all')
        .onSnapshot(function (s) {
          A = snap(s);
          mix();
        }, noop),
    );
    CU.push(
      dcol('okr')
        .where('owner', '==', me)
        .onSnapshot(function (s) {
          B = snap(s);
          mix();
        }, noop),
    );
    /* 참여자로 들어간 OKR (원제님 2026-12-18) */
    CU.push(
      dcol('okr')
        .where('pp', 'array-contains', me)
        .onSnapshot(function (s) {
          Cp = snap(s);
          mix();
        }, noop),
    );
  }
  /* 체크인: 관리자는 최근 것 전부 · 직원은 내 것 */
  CU.push(
    (adm
      ? dcol('okrck').where('wk', '>=', addD(wkOf(today()), -7 * 13))
      : dcol('okrck').where('owner', '==', me)
    ).onSnapshot(function (s) {
      P.ck = snap(s).sort(function (a, b) {
        return msOf(b.at) - msOf(a.at);
      });
      soon();
    }, noop),
  );
  /* 직원 카드: 관리자 전부 · 직원 내 것 */
  if (adm)
    CU.push(
      dcol('hr').onSnapshot(function (s) {
        P.hr = {};
        s.docs.forEach(function (d) {
          P.hr[d.id] = d.data();
        });
        soon();
      }, noop),
    );
  else
    CU.push(
      dref('hr/' + me).onSnapshot(function (d) {
        P.hr = {};
        if (d.exists) P.hr[me] = d.data();
        soon();
      }, noop),
    );
  /* 출퇴근: 최근 3달 */
  var from = addD(today(), -95);
  CU.push(
    (adm ? dcol('att').where('date', '>=', from) : dcol('att').where('email', '==', me)).onSnapshot(function (s) {
      P.att = snap(s);
      soon();
    }, noop),
  );
  CU.push(
    dcol('evc').onSnapshot(function (s) {
      P.evc = snap(s).sort(function (a, b) {
        return String(b.from || '').localeCompare(String(a.from || ''));
      });
      soon();
    }, noop),
  );
  CU.push(
    (adm ? dcol('oo') : dcol('oo').where('email', '==', me)).onSnapshot(function (s) {
      P.oo = snap(s).sort(function (a, b) {
        return String(b.date || '').localeCompare(String(a.date || ''));
      });
      soon();
    }, noop),
  );
  CU.push(
    dcol('kudo')
      .orderBy('at', 'desc')
      .limit(200)
      .onSnapshot(function (s) {
        P.kudo = snap(s);
        soon();
      }, noop),
  );
  if (adm)
    CU.push(
      dcol('cl').onSnapshot(function (s) {
        P.cl = {};
        s.docs.forEach(function (d) {
          P.cl[d.id] = d.data();
        });
        soon();
      }, noop),
    );
  else
    CU.push(
      dref('cl/' + me).onSnapshot(function (d) {
        P.cl = {};
        if (d.exists) P.cl[me] = d.data();
        soon();
      }, noop),
    );
  /* 연차 계산용 휴무 신청 (직원 모두 읽을 수 있어요) */
  CU.push(
    /* 연차 기간은 길어야 1년이라 최근 13달만 (검수 A5) · 승인 여부는 받아서 걸러요(색인 없이) */
    dcol('offreq')
      .where('date', '>=', addD(today(), -400))
      .onSnapshot(function (s) {
        /* 반려만 빼요 (연차·월차는 승인 기다리는 신청도 미리 빼서) */
        P.offs = snap(s).filter((o) => o.st !== 'no');
        soon();
      }, noop),
  );
}
function stopDetail() {
  DU.forEach(function (f) {
    try {
      f();
    } catch {}
  });
  DU = [];
}
/* BOARD 매출(sales/{날짜}) 을 주기 기간만큼 → KR 자동 값 · 앱 공용 매출(salesdb) */
function loadSales(c) {
  P.salesC = c;
  needSales(c.from, onSales);
  if (salesReady(c.from)) setTimeout(onSales); /* 그리는 중에 다시 그리지 않게 */
}
function onSales() {
  var c = P.salesC;
  if (!c || !salesReady(c.from)) return;
  var to = c.to < today() ? c.to : today(),
    D = salesDays(),
    t = { sales: 0, orders: 0 };
  Object.keys(D).forEach(function (d) {
    if (d < c.from || d > to) return;
    t.sales += +D[d].sales || 0;
    t.orders += +D[d].orders || 0;
  });
  t.aov = t.orders ? Math.round(t.sales / t.orders) : 0;
  var same = P.sales && P.sales.sales === t.sales && P.sales.orders === t.orders;
  P.sales = t;
  if (!same) soon();
}

/* ── OKR 계산 ── */
function krVal(o, kr) {
  if (kr.auto && P.sales && o.cyc === curCyc().id) return P.sales[kr.auto] || 0;
  return kr.c;
}
function krProg(o, kr) {
  var c = krVal(o, kr);
  if (kr.k === 'done') return c ? 1 : 0;
  var s = +kr.s || 0,
    g = +kr.g || 0;
  c = +c || 0;
  if (g === s) return c >= g ? 1 : 0;
  return Math.max(0, Math.min(1, (c - s) / (g - s)));
}
function okrProg(o) {
  var L = o.krs || [];
  if (!L.length) return 0;
  return (
    L.reduce(function (t, kr) {
      return t + krProg(o, kr);
    }, 0) / L.length
  );
}
function fmtV(kr, v) {
  if (kr.k === 'done') return v ? '완료' : '아직';
  v = +v || 0;
  if (kr.k === 'won') return v >= 10000 ? Math.round(v / 1000) / 10 + '만원' : v.toLocaleString('ko-KR') + '원';
  if (kr.k === 'pct') return v + '%';
  return v.toLocaleString('ko-KR');
}
function bar(p, cls) {
  var n = Math.round(p * 100);
  return (
    '<span class="ppbar' +
    (cls ? ' ' + cls : '') +
    '" role="img" aria-label="진척 ' +
    n +
    '%"><i style="width:' +
    n +
    '%"></i></span><b class="pppct">' +
    n +
    '%</b>'
  );
}
var LV = { co: '회사', team: '팀', me: '개인' };
function okrsOf(cyc) {
  return (P.okr || []).filter(function (o) {
    return o.cyc === cyc;
  });
}
function okr(id) {
  return (P.okr || []).filter((o) => o.id === id)[0];
}
function canEdit(o) {
  return isAdmin() || (o && o.owner === S.email);
}
function lastCk(id) {
  return (P.ck || []).filter((c) => c.okr === id)[0];
}

/* ── 메뉴 (원제님 2026-12-08: PEOPLE 탭을 셋으로 나눔) ──
   P.mode = 'board' BOARD → OKR (내 OKR · 회사·팀 · 체크인 현황)
          | 'admin' 관리자 탭 → 인력 관리 (직원 카드 · 근태 · 평가 · 1:1 면담)
          | 'home'  홈 → PEOPLE (내 평가 · 1:1 면담 · 칭찬 · 내 근태 · 내 정보·서류) — 관리자도 여기선 직원 화면 */
function hrAdm() {
  return isAdmin() && P.mode === 'admin';
}
function menu() {
  var adm = isAdmin(),
    L = [];
  if (P.mode === 'board') {
    if (on('okr')) {
      L.push(['okr', 'check', '대시보드']);
      L.push(['tree', 'chart', '회사·팀']);
      if (adm && on('ck')) L.push(['ck', 'clock', '체크인 현황']);
    }
  } else if (P.mode === 'admin') {
    if (on('card') || on('cl')) L.push(['card', 'users', '직원 카드']);
    if (on('att')) L.push(['att', 'clock', '근태']);
    if (on('eval')) L.push(['eval', 'doc', '평가']);
    if (on('oo')) L.push(['oo', 'reply', '1:1 면담']);
    L.push(['leave', 'clock', '연차·월차']);
  } else {
    if (on('eval')) L.push(['eval', 'doc', '내 평가']);
    if (on('oo')) L.push(['oo', 'reply', '1:1 면담']);
    if (on('kudo')) L.push(['kudo', 'smile', '칭찬']);
    if (on('att')) L.push(['att', 'clock', '내 근태']);
    if (on('card') || on('cl')) L.push(['me', 'users', '내 정보·서류']);
  }
  return L;
}
function curV() {
  var L = menu();
  if (!L.length) return '';
  var v = (P.vm || {})[P.mode];
  return L.some((m) => m[0] === v) ? v : L[0][0];
}
/* 위쪽 칩 줄 (세 곳 모두) */
function chipsHTML(v) {
  var L = menu();
  if (L.length < 2) return '';
  return (
    '<div class="ppchips" role="tablist">' +
    L.map(function (m) {
      var n = m[0] === 'okr' ? ckDue() : 0;
      return (
        '<button class="chip" role="tab" data-act="ppv" data-v="' +
        m[0] +
        '" aria-pressed="' +
        (v === m[0]) +
        '">' +
        m[2] +
        (n ? ' <b>' + n + '</b>' : '') +
        '</button>'
      );
    }).join('') +
    '</div>'
  );
}
/* 이번 주 체크인 안 한 내 OKR 수 */
function ckDue() {
  if (!on('okr') || !on('ck') || !P.okr) return 0;
  var c = cycOf(today(), cfg().unit),
    wk = wkOf(today());
  return okrsOf(c.id).filter(function (o) {
    return (
      o.owner === S.email &&
      o.st !== 'closed' &&
      !(P.ck || []).some(function (k) {
        return k.okr === o.id && k.wk === wk;
      })
    );
  }).length;
}
function wrap(h) {
  return '<div class="stwrap"><div class="stmain ord pp">' + h + '</div></div>';
}
/* 본문: {t 제목, btn 오른쪽 위 버튼, h 내용} — 머리(뒤로 버튼 등)는 부르는 쪽이 그려요 */
function ppPage(mode) {
  P.mode = mode;
  startPeople();
  var v = curV(),
    nm = mode === 'board' ? 'OKR' : mode === 'admin' ? '인력 관리' : 'PEOPLE';
  if (!v) return { t: nm, btn: '', h: wrap('<p class="muted stempty">관리자가 이 기능을 모두 꺼 두었어요.</p>') };
  if (!P.cfg || !P.okr) return { t: nm, btn: '', h: wrap('<p class="muted stempty">불러오는 중…</p>') };
  if (v === 'okr' || v === 'tree' || v === 'ck') {
    if (P.f) return { t: P.f.id ? 'OKR 고치기' : '새 OKR', btn: '', h: wrap(okrFormHTML()) };
    if (P.ckf) return { t: '체크인', btn: '', h: wrap(ckFormHTML()) };
    if (P.open && okr(P.open)) return { t: 'OKR', btn: '', h: wrap(okrDetailHTML(okr(P.open))) };
  }
  var body = '';
  if (v === 'okr') body = myOkrHTML();
  else if (v === 'tree') body = treeHTML();
  else if (v === 'ck') body = ckBoardHTML();
  else if (v === 'eval') body = evalHTML();
  else if (v === 'oo') body = ooHTML();
  else if (v === 'kudo') body = kudoHTML();
  else if (v === 'att') body = attHTML();
  else if (v === 'card') body = P.who ? personHTML(P.who) : cardListHTML();
  else if (v === 'me') body = personHTML(S.email);
  else if (v === 'leave') body = leaveAdmHTML();
  return { t: nm, btn: topBtn(v), h: wrap(chipsHTML(v) + body) };
}
/* 홈 → PEOPLE (To Do List 아래 줄을 누르면) */
function peopleHomeHTML() {
  var r = ppPage('home');
  return (
    '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>' +
    r.t +
    '</h2><span class="sp"></span>' +
    r.btn +
    '</div>' +
    r.h
  );
}
function topBtn(v) {
  /* OKR 추가는 버튼 하나 · 나의·팀·회사는 만들기 화면의 '단계'에서 골라요 (원제님 2026-12-08) */
  if (v === 'okr' || (v === 'tree' && isAdmin()))
    return (
      '<button class="btn sm" data-act="ppokrnew" data-v="' +
      (v === 'tree' ? 'co' : 'me') +
      '">' +
      ic('plus') +
      ' OKR 추가</button>'
    );
  if (v === 'oo' && hrAdm() && !P.ooOpen)
    return '<button class="btn sm" data-act="ppoonew">' + ic('plus') + ' 면담</button>';
  if (v === 'eval' && hrAdm() && !P.evOpen && !P.evf)
    return '<button class="btn sm" data-act="ppevnew">' + ic('plus') + ' 새 평가</button>';
  return '';
}
function cycBar() {
  var c = curCyc(),
    now = cycOf(today(), cfg().unit).id;
  return (
    '<div class="ppcyc"><button class="btn sm ghost" data-act="ppcyc" data-v="-1" aria-label="이전 주기">‹</button><b>' +
    esc(c.n) +
    '</b><span class="small muted">' +
    md(c.from) +
    ' ~ ' +
    md(c.to) +
    '</span><button class="btn sm ghost" data-act="ppcyc" data-v="1" aria-label="다음 주기">›</button>' +
    (c.id !== now ? '<button class="btn sm ghost" data-act="ppcyc" data-v="0">지금</button>' : '') +
    '</div>'
  );
}

/* ── OKR 대시보드 (원제님 2026-12-18, 플로우 OKR 처럼) ──
   숫자 4칸(전체 목표 · 평균 달성률 · 주의 목표 · 이번 주 체크인) + 목표 카드 · [전체 | 회사 | 팀 | 나의] (P.df, 기기에서만) */
var DF = [
  ['all', '전체'],
  ['co', '회사'],
  ['team', '팀'],
  ['me', '나의'],
];
/* 신호등: KR 중 가장 나쁜 것 (빨강 > 노랑 > 초록) */
function okrConf(o) {
  var c = '';
  (o.krs || []).forEach(function (kr) {
    if (kr.conf === 'r' || (kr.conf === 'y' && c !== 'r') || (kr.conf === 'g' && !c)) c = kr.conf;
  });
  return c;
}
/* 주의 = 진행 중인데 빨강·노랑이거나, 지금 주기인데 이번 주 체크인이 없음 */
function okrWarn(o) {
  if (o.st === 'closed') return '';
  var cf = okrConf(o);
  if (cf === 'r' || cf === 'y') return cf;
  var lc = lastCk(o.id);
  if (on('ck') && o.cyc === cycOf(today(), cfg().unit).id && !(lc && lc.wk === wkOf(today()))) return 'ck';
  return '';
}
function myOkrHTML() {
  var c = curCyc(),
    f = P.df || 'all',
    cur = c.id === cycOf(today(), cfg().unit).id,
    wk = wkOf(today());
  loadSales(c);
  var all = okrsOf(c.id),
    L = all.filter((o) => (f === 'me' ? o.owner === S.email : f === 'all' || o.lv === f));
  var h =
    cycBar() +
    '<div class="ppchips okdf" role="tablist">' +
    DF.map(function (x) {
      var n =
        x[0] === 'all' ? all.length : all.filter((o) => (x[0] === 'me' ? o.owner === S.email : o.lv === x[0])).length;
      return (
        '<button class="chip" role="tab" data-act="ppdf" data-v="' +
        x[0] +
        '" aria-pressed="' +
        (f === x[0]) +
        '">' +
        x[1] +
        ' <small class="muted">' +
        n +
        '</small></button>'
      );
    }).join('') +
    '</div>';
  if (!L.length && f === 'me')
    return (
      h +
      '<div class="card ppempty"><h3>이번 ' +
      (cfg().unit === 'm' ? '달' : cfg().unit === 'h' ? '반기' : '분기') +
      ' 나의 OKR이 없어요</h3><p class="small muted" style="margin:0">목표(O) 하나에 결과로 잴 수 있는 핵심 결과(KR) 2~4개를 적어요. 예) O 단골이 늘어나는 매장 · KR 재방문 고객 30% → 40%</p>' +
      '<div class="row"><button class="btn" data-act="ppokrnew" data-v="me">' +
      ic('plus') +
      ' OKR 만들기</button></div></div>'
    );
  var live = L.filter((o) => o.st !== 'closed'),
    avg = L.length ? Math.round((L.reduce((t, o) => t + okrProg(o), 0) / L.length) * 100) : 0,
    warn = live.filter((o) => okrWarn(o)).length,
    ckN = live.filter((o) => (P.ck || []).some((k) => k.okr === o.id && k.wk === wk)).length,
    ckP = live.length ? Math.round((ckN / live.length) * 100) : 0;
  var tile = (k, v, s, cls) =>
    '<div class="oktile' +
    (cls ? ' ' + cls : '') +
    '"><span>' +
    k +
    '</span><b>' +
    v +
    '</b><small class="muted">' +
    s +
    '</small></div>';
  h +=
    '<div class="oktiles">' +
    tile('전체 목표', L.length + '개', '진행 ' + live.length + ' · 마감 ' + (L.length - live.length)) +
    tile('평균 달성률', avg + '%', 'KR 진척 평균') +
    tile('주의 목표', warn + '개', '🔴🟡 또는 체크인 아직', warn ? 'bad' : '') +
    tile(
      '이번 주 체크인',
      on('ck') && cur ? ckP + '%' : '—',
      on('ck') && cur ? live.length + '개 중 ' + ckN + '개' : cur ? '체크인 꺼짐' : '지난·다음 주기',
    ) +
    '</div>';
  if (!L.length) return h + '<p class="muted stempty">이 주기에 보이는 목표가 없어요.</p>';
  var ord = { r: 0, y: 1, ck: 2, '': 3 };
  L = L.slice().sort(function (a, b) {
    return (
      (a.st === 'closed') - (b.st === 'closed') ||
      ord[okrWarn(a)] - ord[okrWarn(b)] ||
      'co team me'.indexOf(a.lv) - 'co team me'.indexOf(b.lv) ||
      String(a.title).localeCompare(String(b.title), 'ko')
    );
  });
  return h + '<div class="okgrid">' + L.map(okrMiniHTML).join('') + '</div>';
}
/* 대시보드 목표 카드: 단계 · 제목 · 담당 · 달성률 · 신호등 · 마지막 체크인 */
function okrMiniHTML(o) {
  var lc = lastCk(o.id),
    w = okrWarn(o),
    cf = okrConf(o),
    cur = o.cyc === cycOf(today(), cfg().unit).id,
    done = lc && lc.wk === wkOf(today()),
    mine = o.owner === S.email && on('ck') && o.st !== 'closed' && cur;
  return (
    '<div class="ocard okmini' +
    (w === 'r' ? ' wr' : w ? ' wy' : '') +
    '" data-act="ppopen" data-v="' +
    esc(o.id) +
    '"><div class="ohd"><b class="pill">' +
    LV[o.lv] +
    (o.lv === 'team' && o.team ? ' · ' + esc(o.team) : '') +
    '</b>' +
    (o.st === 'closed'
      ? '<b class="pill ok">마감' + (o.score != null ? ' ' + (+o.score).toFixed(1) : '') + '</b>'
      : cf
        ? '<span class="okcf" title="신호등">' + CONF[cf] + '</span>'
        : '') +
    '<span class="sp"></span><span class="okown">' +
    pav(o.owner) +
    '<span>' +
    esc(sname(o.owner)) +
    '</span></span></div><p class="oktl">' +
    esc(o.title) +
    '</p><div class="ppprog">' +
    bar(okrProg(o)) +
    '</div><div class="okft small"><span class="' +
    (w === 'ck' ? 'warnt' : 'muted') +
    '">KR ' +
    (o.krs || []).length +
    '개 · ' +
    (lc ? '체크인 ' + md(dk(new Date(msOf(lc.at)))) : '체크인 없음') +
    (w === 'ck' ? ' · 이번 주 아직' : '') +
    '</span>' +
    (mine && !done
      ? '<span class="sp"></span><button class="btn sm" data-act="ppck" data-v="' + esc(o.id) + '">체크인</button>'
      : '') +
    '</div></div>'
  );
}
/* ── 회사·팀 OKR (트리) ── */
function treeHTML() {
  var c = curCyc();
  loadSales(c);
  var L = okrsOf(c.id),
    co = L.filter((o) => o.lv === 'co'),
    tm = L.filter((o) => o.lv === 'team'),
    me = L.filter((o) => o.lv === 'me');
  var h = cycBar();
  if (!co.length && !tm.length)
    h +=
      '<p class="muted stempty">' +
      (isAdmin()
        ? '아직 회사·팀 OKR이 없어요. 오른쪽 위 + 회사 / + 팀 으로 만들어요.'
        : '아직 회사·팀 OKR이 없어요. 관리자가 만들면 여기 보여요.') +
      '</p>';
  var kids = function (pid, lvl) {
    var out = '';
    tm.concat(me)
      .filter((o) => o.parent === pid)
      .forEach(function (o) {
        out += treeRow(o, lvl) + kids(o.id, lvl + 1);
      });
    return out;
  };
  co.forEach(function (o) {
    h += '<div class="pptree">' + treeRow(o, 0) + kids(o.id, 1) + '</div>';
  });
  var loose = tm.filter((o) => !o.parent || !okr(o.parent));
  if (loose.length) {
    h += '<p class="lbl">연결 안 된 팀 OKR</p><div class="pptree">';
    loose.forEach(function (o) {
      h += treeRow(o, 0) + kids(o.id, 1);
    });
    h += '</div>';
  }
  if (isAdmin()) {
    var lm = me.filter((o) => !o.parent || !okr(o.parent));
    if (lm.length) {
      h += '<p class="lbl">연결 안 된 개인 OKR <span class="muted">(관리자만 보여요)</span></p><div class="pptree">';
      lm.forEach(function (o) {
        h += treeRow(o, 0);
      });
      h += '</div>';
    }
  }
  return h;
}
function treeRow(o, lvl) {
  return (
    '<button class="pptrow" style="--lv:' +
    lvl +
    '" data-act="ppopen" data-v="' +
    esc(o.id) +
    '"><b class="pill">' +
    LV[o.lv] +
    (o.lv === 'team' && o.team ? ' · ' + esc(o.team) : '') +
    '</b><span class="pptt">' +
    esc(o.title) +
    '<small class="muted"> · ' +
    esc(sname(o.owner)) +
    '</small></span>' +
    bar(okrProg(o), 'sm') +
    '</button>'
  );
}

/* ── OKR 상세: KR · 체크인 기록 · 댓글·응원 · 마감 ── */
/* ── OKR 상세 (원제님 2026-12-18, 플로우처럼 한 장): 개요 · 핵심 지표 표 · 주별 추이 · 연결 프로젝트 · 체크인 기록 · 마감 · 응원 ── */
function kidsOf(o) {
  return (P.okr || []).filter((x) => x.parent === o.id);
}
function okrOverHTML(o) {
  var c = (function () {
      for (var i = -8; i <= 4; i++) {
        var x = cycShift(cycOf(today(), cfg().unit), i);
        if (x.id === o.cyc) return x;
      }
      return null;
    })(),
    par = o.parent && okr(o.parent),
    kids = kidsOf(o),
    cf = okrConf(o),
    lc = lastCk(o.id),
    kAvg = kids.length ? Math.round((kids.reduce((t, x) => t + okrProg(x), 0) / kids.length) * 100) : 0;
  var row = (k, v) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>';
  return (
    '<div class="ocard okov"><div class="ohd"><b class="pill">' +
    LV[o.lv] +
    (o.lv === 'team' && o.team ? ' · ' + esc(o.team) : '') +
    '</b>' +
    (o.st === 'closed'
      ? '<b class="pill ok">마감' + (o.score != null ? ' ' + (+o.score).toFixed(1) : '') + '</b>'
      : cf
        ? '<span class="okcf">' + CONF[cf] + '</span>'
        : '') +
    '</div><h3 class="okh">' +
    esc(o.title) +
    '</h3><div class="ppprog okbig">' +
    bar(okrProg(o)) +
    '</div><dl class="okdl">' +
    row('기간', esc(c ? c.n + ' · ' + md(c.from) + ' ~ ' + md(c.to) : cycName(o.cyc))) +
    row('담당', '<span class="okown">' + pav(o.owner) + '<span>' + esc(sname(o.owner)) + '</span></span>') +
    row('마지막 체크인', lc ? md(lc.wk) + ' 주' : '없음') +
    ((o.pp || []).length
      ? row(
          '참여자 ' + o.pp.length,
          '<span class="okpps">' +
            o.pp.map((e) => '<span class="okown">' + pav(e) + '<span>' + esc(sname(e)) + '</span></span>').join('') +
            '</span>',
        )
      : '') +
    (par
      ? row(
          '상위 목표',
          '<button class="oklink" data-act="ppopen" data-v="' +
            esc(par.id) +
            '">' +
            esc(par.title) +
            ' · ' +
            Math.round(okrProg(par) * 100) +
            '%</button>',
        )
      : '') +
    (kids.length ? row('하위 목표', kids.length + '개 · 평균 ' + kAvg + '%') : '') +
    '</dl>' +
    (kids.length ? '<div class="okkids">' + kids.map((x) => treeRow(x, 0)).join('') + '</div>' : '') +
    '</div>'
  );
}
/* 핵심 지표 표: KR · 목표 · 실적 · 달성률 · 신호 */
function krTblHTML(o) {
  var L = o.krs || [];
  if (!L.length) return '<p class="small muted">핵심 결과(KR)가 없어요.</p>';
  return (
    '<div class="oktw"><table class="oktbl"><thead><tr><th>핵심 결과</th><th class="r">목표</th><th class="r">실적</th><th class="r">달성률</th><th>신호</th></tr></thead><tbody>' +
    L.map(function (kr) {
      var p = Math.round(krProg(o, kr) * 100);
      return (
        '<tr><td><span class="krt">' +
        esc(kr.t) +
        '</span>' +
        (kr.k !== 'done'
          ? '<small class="muted">시작 ' + fmtV(kr, kr.s) + (kr.auto ? ' · BOARD 자동' : '') + '</small>'
          : '') +
        '</td><td class="r">' +
        (kr.k === 'done' ? '완료' : fmtV(kr, kr.g)) +
        '</td><td class="r"><b>' +
        fmtV(kr, krVal(o, kr)) +
        '</b></td><td class="r">' +
        p +
        '%</td><td class="c">' +
        (kr.conf ? CONF[kr.conf] : '<span class="muted">-</span>') +
        '</td></tr>'
      );
    }).join('') +
    '</tbody></table></div>'
  );
}
/* 주별 추이: 체크인 값(주마다 마지막 것)을 잇고, 목표는 점선 · 한 번에 KR 하나 */
function trendHTML(o) {
  var L = (o.krs || []).filter((k) => k.k !== 'done');
  if (!L.length) return '';
  var kr = L.filter((k) => k.id === P.dkr)[0] || L[0],
    wk = {};
  (P.dck || []).forEach(function (c) {
    var x = (c.vals || []).filter((v) => v.kr === kr.id)[0];
    if (!x) return;
    if (!wk[c.wk] || msOf(c.at) > wk[c.wk].at) wk[c.wk] = { v: +x.v || 0, at: msOf(c.at), conf: x.conf };
  });
  var pts = Object.keys(wk)
    .sort()
    .map((k) => ({ k: k, v: wk[k].v }));
  var h =
    '<section><p class="lbl">주별 추이</p>' +
    (L.length > 1
      ? '<div class="ppchips">' +
        L.map(
          (k) =>
            '<button class="chip" data-act="ppdkr" data-v="' +
            esc(k.id) +
            '" aria-pressed="' +
            (k.id === kr.id) +
            '">' +
            esc(k.t.length > 14 ? k.t.slice(0, 14) + '…' : k.t) +
            '</button>',
        ).join('') +
        '</div>'
      : '');
  if (!pts.length) return h + '<p class="small muted">체크인을 하면 주마다 값이 쌓여 그래프가 그려져요.</p></section>';
  var W = narrow() ? 330 : 600,
    H = 170,
    pl = 8,
    pr = 56,
    pt = 14,
    pb = 26,
    g = +kr.g || 0,
    s = +kr.s || 0,
    vs = pts.map((p) => p.v).concat([g, s]),
    lo = Math.min.apply(null, vs),
    hi = Math.max.apply(null, vs);
  if (hi === lo) hi = lo + 1;
  var pad = (hi - lo) * 0.08;
  lo -= pad;
  hi += pad;
  var X = (i) => pl + (pts.length === 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (pts.length - 1)),
    Y = (v) => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb),
    fv = (v) => fmtV(kr, v),
    last = pts[pts.length - 1];
  var svg =
    '<svg class="oktr" viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" width="' +
    W +
    '" height="' +
    H +
    '" role="img" aria-label="' +
    esc(kr.t) +
    ' 주별 추이"><line class="ax" x1="' +
    pl +
    '" x2="' +
    (W - pr) +
    '" y1="' +
    (H - pb) +
    '" y2="' +
    (H - pb) +
    '"/><line class="gl" x1="' +
    pl +
    '" x2="' +
    (W - pr) +
    '" y1="' +
    Y(g) +
    '" y2="' +
    Y(g) +
    '"/><text class="gt" x="' +
    (W - pr + 4) +
    '" y="' +
    (Y(g) + 4) +
    '">목표 ' +
    esc(fv(g)) +
    '</text>' +
    (pts.length > 1
      ? '<polyline points="' + pts.map((p, i) => X(i).toFixed(1) + ',' + Y(p.v).toFixed(1)).join(' ') + '"/>'
      : '') +
    pts
      .map(
        (p, i) =>
          '<g><circle class="hit" cx="' +
          X(i) +
          '" cy="' +
          Y(p.v) +
          '" r="14"/><circle class="pt" cx="' +
          X(i) +
          '" cy="' +
          Y(p.v) +
          '" r="4.5"/><title>' +
          md(p.k) +
          ' 주 · ' +
          esc(fv(p.v)) +
          '</title></g>',
      )
      .join('') +
    '<text class="lv" x="' +
    (X(pts.length - 1) + 8) +
    '" y="' +
    (Y(last.v) - 8) +
    '">' +
    esc(fv(last.v)) +
    '</text>' +
    pts
      .map((p, i) =>
        pts.length <= 6 || i === 0 || i === pts.length - 1 || i % Math.ceil(pts.length / 5) === 0
          ? '<text class="xl" x="' +
            X(i) +
            '" y="' +
            (H - 8) +
            '" text-anchor="' +
            (i === 0 && pts.length > 1 ? 'start' : 'middle') +
            '">' +
            mdS(p.k) +
            '</text>'
          : '',
      )
      .join('') +
    '</svg>';
  return h + '<div class="oktrw">' + svg + '</div></section>';
}
/* ── 연결된 프로젝트·업무 + 자동 주간 보고 (원제님 2026-12-18, 숫자만 · AI 없음) ──
   KR.pj 로 연결한 프로젝트의 업무를 상세를 여는 동안만 구독 (P.dtk{cid:[업무]}, 참여하지 않은 프로젝트는 규칙이 막아 비어 있어요) */
var TKN = { req: '요청', prog: '진행', fb: '피드백', done: '완료', hold: '보류' };
function linkPj(o) {
  var seen = {};
  return (o.krs || [])
    .map((k) => k.pj)
    .filter((id) => id && !seen[id] && (seen[id] = 1) && S.channels.some((c) => c.id === id))
    .map((id) => S.channels.filter((c) => c.id === id)[0]);
}
function tkRow(t) {
  var st = stOf(t),
    late = t.due && st !== 'done' && t.due < today();
  return (
    '<button class="lkrow pjrow' +
    (st === 'done' ? ' pjd' : '') +
    '" data-act="gotask" data-v="' +
    esc(t.cid + '/' + t.id) +
    '"><span class="pjtx"><b>' +
    (t.no ? '<small class="tkno">#' + t.no + '</small>' : '') +
    esc(t.title || '') +
    '</b><small class="muted">' +
    [
      '<span class="st st-' + st + '">' + TKN[st] + '</span>',
      t.due ? (late ? '<span class="late">지남 ' + md(t.due) + '</span>' : '~' + md(t.due)) : '',
      esc((t.who || []).map(sname).join(', ')),
    ]
      .filter(Boolean)
      .join(' · ') +
    '</small></span></button>'
  );
}
function linkHTML(o) {
  var L = linkPj(o);
  if (!L.length) return '';
  var w0 = wkOf(today()),
    w1 = addD(w0, 6);
  return (
    '<section><p class="lbl">연결된 프로젝트·업무</p>' +
    L.map(function (c) {
      var T = (P.dtk || {})[c.id];
      if (!T)
        return (
          '<div class="ocard oklk"><div class="ohd"><b>▦ ' +
          esc(c.name) +
          '</b><span class="sp"></span><button class="btn sm ghost" data-act="ppproj" data-v="' +
          esc(c.id) +
          '">열기</button></div><p class="small muted" style="margin:0">' +
          ((c.mem || []).indexOf(S.email) >= 0 ? '불러오는 중…' : '참여하지 않은 프로젝트라 업무는 안 보여요.') +
          '</p></div>'
        );
      var d = T.filter((t) => stOf(t) === 'done').length,
        wk = T.filter((t) => stOf(t) !== 'done' && t.due && t.due <= w1).sort((a, b) => a.due.localeCompare(b.due));
      return (
        '<div class="ocard oklk"><div class="ohd"><b>▦ ' +
        esc(c.name) +
        '</b><span class="sp"></span><button class="btn sm ghost" data-act="ppproj" data-v="' +
        esc(c.id) +
        '">열기</button></div><div class="ppprog">' +
        bar(T.length ? d / T.length : 0) +
        '<small class="muted">업무 ' +
        d +
        '/' +
        T.length +
        '</small></div>' +
        (wk.length
          ? '<p class="small muted okmn">이번 주까지 마감 · 지난 것 포함 ' +
            wk.length +
            '</p>' +
            wk.slice(0, 8).map(tkRow).join('')
          : '<p class="small muted okmn">이번 주까지 마감인 업무가 없어요.</p>') +
        '</div>'
      );
    }).join('') +
    '</section>'
  );
}
/* 주간 보고: 체크인한 주마다 자동 · KR 지난 체크인 → 이번 값(▲▼) · 연결 업무(전주 완료·금주 진행·차주 예정) · 담당자별 · 막힌 점·메모
   업무 칸은 지금 업무 상태로 계산해요(예전 주의 그때 상태는 남지 않아요) */
function reportHTML(o) {
  var byWk = {};
  (P.dck || []).forEach(function (c) {
    if (!byWk[c.wk] || msOf(c.at) > msOf(byWk[c.wk].at)) byWk[c.wk] = c;
  });
  var W = Object.keys(byWk).sort().reverse();
  if (!W.length) return '';
  var T = [];
  linkPj(o).forEach((c) => ((P.dtk || {})[c.id] || []).forEach((t) => T.push(t)));
  var h = '<section><p class="lbl">주간 보고 <span class="muted">· 체크인하면 자동으로 만들어져요</span></p>';
  W.slice(0, 8).forEach(function (wk, i) {
    var ck = byWk[wk],
      prev = byWk[W[i + 1]],
      nx = addD(wk, 7),
      pw = addD(wk, -7);
    var krs = (o.krs || [])
      .map(function (kr) {
        var x = (ck.vals || []).filter((v) => v.kr === kr.id)[0];
        if (!x) return '';
        var y = prev && (prev.vals || []).filter((v) => v.kr === kr.id)[0],
          dv = y && kr.k !== 'done' ? (+x.v || 0) - (+y.v || 0) : null;
        return (
          '<tr><td>' +
          (x.conf ? CONF[x.conf] + ' ' : '') +
          esc(kr.t) +
          '</td><td class="r muted">' +
          (y ? fmtV(kr, y.v) : '-') +
          '</td><td class="r"><b>' +
          fmtV(kr, x.v) +
          '</b></td><td class="r ' +
          (dv > 0 ? 'up' : dv < 0 ? 'down' : 'muted') +
          '">' +
          (dv == null ? '' : dv > 0 ? '▲ ' + fmtV(kr, dv) : dv < 0 ? '▼ ' + fmtV(kr, -dv) : '-') +
          '</td></tr>'
        );
      })
      .join('');
    var dIn = (t, a, b) => {
        var k = t.doneAt ? dk(new Date(msOf(t.doneAt))) : '';
        return stOf(t) === 'done' && k >= a && k < b;
      },
      done = T.filter((t) => dIn(t, pw, wk)),
      prog = T.filter((t) => stOf(t) === 'prog' || stOf(t) === 'fb' || dIn(t, wk, nx)),
      next = T.filter(
        (t) =>
          stOf(t) !== 'done' &&
          ((t.start && t.start >= nx && t.start < addD(nx, 7)) || (t.due && t.due >= nx && t.due < addD(nx, 7))),
      ),
      ppl = {};
    T.forEach(function (t) {
      var s = stOf(t),
        k = s === 'done' ? 0 : s === 'prog' || s === 'fb' ? 1 : 2;
      (t.who || []).forEach((e) => ((ppl[e] = ppl[e] || [0, 0, 0])[k] += 1));
    });
    var col = (nm, L) =>
      '<div><b>' +
      nm +
      ' ' +
      L.length +
      '</b>' +
      (L.length ? L.slice(0, 6).map(tkRow).join('') : '<p class="small muted">없음</p>') +
      '</div>';
    h +=
      '<details class="okrep"' +
      (i === 0 ? ' open' : '') +
      '><summary>' +
      md(wk) +
      ' 주' +
      (ck.block ? ' <span class="warnt small">· 막힌 점 있음</span>' : '') +
      '</summary><div class="okrepb">' +
      (krs
        ? '<div class="oktw"><table class="oktbl"><thead><tr><th>핵심 결과</th><th class="r">지난 체크인</th><th class="r">이번</th><th class="r">변화</th></tr></thead><tbody>' +
          krs +
          '</tbody></table></div>'
        : '') +
      (T.length
        ? '<div class="okcols">' +
          col('전주 완료', done) +
          col('금주 진행', prog) +
          col('차주 예정', next) +
          '</div><p class="small muted okmn">담당자별 (지금) · 완료 · 진행 · 대기</p><div class="okppl">' +
          Object.keys(ppl)
            .sort((a, b) => sname(a).localeCompare(sname(b), 'ko'))
            .map(
              (e) =>
                '<span>' +
                pav(e) +
                esc(sname(e)) +
                ' <b>' +
                ppl[e][0] +
                '</b> · ' +
                ppl[e][1] +
                ' · <span class="muted">' +
                ppl[e][2] +
                '</span></span>',
            )
            .join('') +
          '</div>'
        : '') +
      (ck.block ? '<p class="small warnt">막힌 점: ' + esc(ck.block) + '</p>' : '') +
      (ck.note ? '<p class="small">메모: ' + esc(ck.note) + '</p>' : '') +
      '</div></details>';
  });
  return h + '</section>';
}
/* ── 기록 (원제님 2026-12-18): 만듦 · 고침(KR 목표·제목·참여자…) · 체크인 · 마감·다시 열기 — 시간순 ── */
var LOGT = { new: '만듦', edit: '고침', close: '마감', reopen: '다시 열기', ck: '체크인' };
function okrLog(id, t, text) {
  dcol('okr/' + id + '/log')
    .add({ uid: S.u.uid, t: t, text: String(text).slice(0, 300), at: FV.serverTimestamp() })
    .catch(noop);
}
/* 고친 것 한 줄로: 제목 · 상위 목표 · 참여자 · KR 더함·뺌·목표·시작·이름 */
function okrDiff(a, b) {
  var out = [];
  if (a.title !== b.title) out.push('목표 이름 → ' + b.title);
  if ((a.parent || '') !== (b.parent || '')) out.push('상위 목표 ' + (b.parent ? '잇기' : '끊기'));
  if (a.owner !== b.owner) out.push('담당 → ' + sname(b.owner));
  var pa = a.pp || [],
    pb = b.pp || [],
    pin = pb.filter((e) => pa.indexOf(e) < 0),
    pout = pa.filter((e) => pb.indexOf(e) < 0);
  if (pin.length) out.push('참여자 +' + pin.map(sname).join(', '));
  if (pout.length) out.push('참여자 −' + pout.map(sname).join(', '));
  var ka = {};
  (a.krs || []).forEach((k) => (ka[k.id] = k));
  (b.krs || []).forEach(function (k) {
    var x = ka[k.id];
    delete ka[k.id];
    if (!x) return out.push('KR 더함: ' + k.t);
    if (x.t !== k.t) out.push('KR 이름 ' + x.t + ' → ' + k.t);
    if (k.k !== 'done' && +x.g !== +k.g) out.push(k.t + ' 목표 ' + fmtV(k, x.g) + ' → ' + fmtV(k, k.g));
    if (k.k !== 'done' && +x.s !== +k.s) out.push(k.t + ' 시작 ' + fmtV(k, x.s) + ' → ' + fmtV(k, k.s));
    if ((x.pj || '') !== (k.pj || '')) out.push(k.t + ' 프로젝트 ' + (k.pj ? '잇기' : '끊기'));
  });
  Object.keys(ka).forEach((id) => out.push('KR 뺌: ' + ka[id].t));
  return out.join(' · ');
}
function logHTML(o) {
  var L = (P.dlog || []).map((x) => ({ at: msOf(x.at), t: x.t, who: nameOf(x.uid), text: x.text }));
  if (!L.some((x) => x.t === 'new') && o.at) L.push({ at: msOf(o.at), t: 'new', who: '', text: 'OKR 을 만들었어요' });
  (P.dck || []).forEach(function (c) {
    L.push({
      at: msOf(c.at),
      t: 'ck',
      who: sname(c.owner),
      text:
        md(c.wk) +
        ' 주 · ' +
        (c.vals || [])
          .map(function (x) {
            var kr = (o.krs || []).filter((k) => k.id === x.kr)[0];
            return kr ? kr.t + ' ' + fmtV(kr, x.v) : '';
          })
          .filter(Boolean)
          .join(' · '),
    });
  });
  L.sort((a, b) => b.at - a.at);
  if (!L.length) return '';
  var more = P.dlogAll ? L.length : 10;
  return (
    '<section><p class="lbl">기록 ' +
    L.length +
    '</p><div class="oklog">' +
    L.slice(0, more)
      .map(
        (x) =>
          '<div class="okli"><b class="pill' +
          (x.t === 'ck' ? ' info' : x.t === 'close' ? ' ok' : '') +
          '">' +
          LOGT[x.t] +
          '</b><span class="oklt">' +
          esc(x.text || '') +
          '</span><small class="muted">' +
          (x.who ? esc(x.who) + ' · ' : '') +
          (x.at ? md(dk(new Date(x.at))) : '') +
          '</small></div>',
      )
      .join('') +
    '</div>' +
    (L.length > more
      ? '<button class="btn sm ghost" data-act="pplogall">' + (L.length - more) + '개 더 보기</button>'
      : '') +
    '</section>'
  );
}
function okrDetailHTML(o) {
  if (P.dId !== o.id + '|' + S.email) listenDetail(o);
  var ed = canEdit(o),
    cur = o.cyc === cycOf(today(), cfg().unit).id,
    lc0 = lastCk(o.id),
    h =
      '<div class="row"><button class="btn sm ghost" data-act="ppclose">' +
      ic('back') +
      ' 목록</button><span class="sp"></span>' +
      (o.owner === S.email && on('ck') && o.st !== 'closed' && cur
        ? '<button class="btn sm' +
          (lc0 && lc0.wk === wkOf(today()) ? ' ghost' : '') +
          '" data-act="ppck" data-v="' +
          esc(o.id) +
          '">체크인</button>'
        : '') +
      (ed && o.st !== 'closed'
        ? '<button class="btn sm ghost" data-act="ppokred" data-v="' +
          esc(o.id) +
          '">' +
          ic('edit') +
          ' 고치기</button>'
        : '') +
      '</div>';
  h += okrOverHTML(o) + '<section><p class="lbl">핵심 지표</p>' + krTblHTML(o) + '</section>' + trendHTML(o);
  h += linkHTML(o) + reportHTML(o);
  h += logHTML(o);
  /* 체크인 기록 */
  var L = P.dck || [];
  h += '<section><p class="lbl">체크인 기록 ' + L.length + '</p>';
  if (!L.length) h += '<p class="small muted">아직 체크인이 없어요.</p>';
  L.slice(0, 20).forEach(function (c) {
    h +=
      '<div class="ppckh"><b>' +
      md(c.wk) +
      ' 주</b><span class="small muted">' +
      esc(sname(c.owner)) +
      '</span><div class="small">' +
      (c.vals || [])
        .map(function (x) {
          var kr = (o.krs || []).filter((k) => k.id === x.kr)[0];
          return kr ? (x.conf ? CONF[x.conf] + ' ' : '') + esc(kr.t) + ' ' + fmtV(kr, x.v) : '';
        })
        .filter(Boolean)
        .join(' · ') +
      '</div>' +
      (c.note ? '<p>' + esc(c.note) + '</p>' : '') +
      (c.block ? '<p class="warnt small">막힌 점: ' + esc(c.block) + '</p>' : '') +
      '</div>';
  });
  h += '</section>';
  /* 마감 */
  if (o.st === 'closed')
    h +=
      '<section><p class="lbl">마감 · 점수 ' +
      (o.score != null ? (+o.score).toFixed(1) : '-') +
      '</p>' +
      (o.retro
        ? ['good', 'bad', 'next']
            .map(function (k) {
              return o.retro[k]
                ? '<p class="small"><b>' +
                    { good: '잘된 점', bad: '아쉬운 점', next: '다음엔' }[k] +
                    '</b> ' +
                    esc(o.retro[k]) +
                    '</p>'
                : '';
            })
            .join('')
        : '') +
      (isAdmin()
        ? '<button class="btn sm ghost" data-act="ppreopen" data-v="' + esc(o.id) + '">다시 열기</button>'
        : '') +
      '</section>';
  else if (ed)
    h +=
      '<details class="ppclosebox"><summary>마감하기 (점수 · 회고)</summary><div class="ppform">' +
      '<label>점수 (0~1.0, 비우면 진척률) <input class="inp" id="pp-score" type="number" min="0" max="1" step="0.1" placeholder="' +
      okrProg(o).toFixed(1) +
      '"></label><label>잘된 점 <textarea class="inp" id="pp-rg" maxlength="500"></textarea></label><label>아쉬운 점 <textarea class="inp" id="pp-rb" maxlength="500"></textarea></label><label>다음엔 <textarea class="inp" id="pp-rn" maxlength="500"></textarea></label>' +
      '<button class="btn" data-act="ppdone" data-v="' +
      esc(o.id) +
      '">마감</button></div></details>';
  /* 댓글·응원 */
  var C = P.dcm || [],
    cheers = C.filter((x) => x.emo),
    mine = cheers.filter((x) => x.uid === S.u.uid)[0];
  h +=
    '<section><p class="lbl">응원 · 댓글</p><div class="row"><button class="btn sm' +
    (mine ? '' : ' ghost') +
    '" data-act="ppcheer" data-v="' +
    esc(o.id) +
    '" aria-pressed="' +
    !!mine +
    '">👏 ' +
    cheers.length +
    '</button><span class="small muted">' +
    cheers
      .slice(0, 5)
      .map((x) => esc(nameOf(x.uid)))
      .join(', ') +
    '</span></div>';
  C.filter((x) => !x.emo).forEach(function (x) {
    h +=
      '<div class="ppcm"><b>' +
      esc(nameOf(x.uid)) +
      '</b> <span>' +
      esc(x.text) +
      '</span>' +
      (x.uid === S.u.uid || isAdmin()
        ? ' <button class="btn sm ghost" data-act="ppcmdel" data-v="' + esc(o.id + '|' + x.id) + '">지우기</button>'
        : '') +
      '</div>';
  });
  h +=
    '<div class="row"><input class="inp" id="pp-cm" maxlength="300" placeholder="댓글 남기기"><button class="btn sm" data-act="ppcm" data-v="' +
    esc(o.id) +
    '">남기기</button></div></section>';
  if (ed && o.st !== 'closed')
    h +=
      '<div class="row"><span class="sp"></span><button class="btn sm ghost danger" data-act="ppokrdel" data-v="' +
      esc(o.id) +
      '">' +
      (P.del === o.id ? '정말 지우기' : 'OKR 지우기') +
      '</button></div>';
  return h;
}
function listenDetail(o) {
  stopDetail();
  P.dId = o.id + '|' + S.email; /* 계정을 바꾸면 다시 구독 */
  P.dck = null;
  P.dcm = null;
  P.dtk = {};
  linkPj(o).forEach(function (c) {
    if ((c.mem || []).indexOf(S.email) < 0) return;
    DU.push(
      db
        .collection('channels')
        .doc(c.id)
        .collection('tasks')
        .onSnapshot(function (s) {
          P.dtk[c.id] = s.docs.map(function (x) {
            var t = x.data();
            t.id = x.id;
            t.cid = c.id;
            return t;
          });
          soon();
        }, noop),
    );
  });
  var q = dcol('okrck').where('okr', '==', o.id);
  q =
    o.vis === 'all'
      ? q.where('vis', '==', 'all')
      : isAdmin()
        ? q
        : o.owner === S.email
          ? q.where('owner', '==', S.email)
          : q.where('pp', 'array-contains', S.email);
  P.dlog = null;
  P.dlogAll = false;
  DU.push(
    dcol('okr/' + o.id + '/log').onSnapshot(function (s) {
      P.dlog = snap(s);
      soon();
    }, noop),
  );
  DU.push(
    q.onSnapshot(function (s) {
      P.dck = snap(s).sort((a, b) => msOf(b.at) - msOf(a.at));
      soon();
    }, noop),
  );
  DU.push(
    dcol('okr/' + o.id + '/cm').onSnapshot(function (s) {
      P.dcm = snap(s).sort((a, b) => msOf(a.at) - msOf(b.at));
      soon();
    }, noop),
  );
}

/* ── OKR 만들기·고치기 ── */
function newKr() {
  return { id: Math.random().toString(36).slice(2, 8), t: '', k: 'num', s: 0, g: 0, c: 0, conf: '', auto: '' };
}
function okrFormHTML() {
  var f = P.f,
    adm = isAdmin(),
    c = curCyc(),
    parents = okrsOf(f.cyc || c.id).filter((o) => o.id !== f.id && (o.lv === 'co' || o.lv === 'team'));
  var h = '<div class="ppform">';
  if (adm)
    h +=
      '<label>단계 <select class="inp" id="pf-lv">' +
      ['co', 'team', 'me']
        .map(
          (k) =>
            '<option value="' +
            k +
            '"' +
            (f.lv === k ? ' selected' : '') +
            '>' +
            (k === 'me' ? '나의' : LV[k]) +
            ' OKR</option>',
        )
        .join('') +
      '</select></label>';
  if (f.lv === 'team')
    h +=
      '<label>팀 <input class="inp" id="pf-team" list="pf-teams" maxlength="20" value="' +
      esc(f.team || '') +
      '"><datalist id="pf-teams">' +
      teams()
        .map((t) => '<option value="' + esc(t) + '">')
        .join('') +
      '</datalist></label>';
  if (adm)
    h +=
      '<label>담당 <select class="inp" id="pf-owner">' +
      staffList()
        .map(
          (e) =>
            '<option value="' + esc(e) + '"' + (f.owner === e ? ' selected' : '') + '>' + esc(sname(e)) + '</option>',
        )
        .join('') +
      '</select></label>';
  h +=
    '<label>목표 (O) <input class="inp" id="pf-title" maxlength="120" value="' +
    esc(f.title || '') +
    '" placeholder="예) 단골이 늘어나는 매장"></label>';
  if (f.lv !== 'co')
    h +=
      '<label>위 목표와 잇기 <select class="inp" id="pf-parent"><option value="">잇지 않음</option>' +
      parents
        .map(
          (o) =>
            '<option value="' +
            esc(o.id) +
            '"' +
            (f.parent === o.id ? ' selected' : '') +
            '>' +
            LV[o.lv] +
            ' · ' +
            esc(o.title) +
            '</option>',
        )
        .join('') +
      '</select></label>';
  /* 참여자: 같이 보는 사람 (개인 OKR 도 보여요 · 고치기·체크인은 담당만) */
  var pp = f.pp || [],
    own = adm ? f.owner || S.email : S.email;
  h +=
    '<p class="lbl">참여자 <span class="muted">· 같이 보고 응원해요 (고치기·체크인은 담당만)</span></p><div class="chips okpp">' +
    staffList()
      .filter((e) => e !== own)
      .map(
        (e) =>
          '<button class="chip" data-act="pppp" data-v="' +
          esc(e) +
          '" aria-pressed="' +
          (pp.indexOf(e) >= 0) +
          '">' +
          esc(sname(e)) +
          '</button>',
      )
      .join('') +
    '</div>';
  h += '<p class="lbl">핵심 결과 (KR)</p>';
  (f.krs || []).forEach(function (kr, i) {
    h +=
      '<div class="ppkrf" data-i="' +
      i +
      '"><input class="inp kt" maxlength="100" placeholder="예) 재방문 고객 비율" value="' +
      esc(kr.t) +
      '"><div class="row"><select class="inp kk" aria-label="종류">' +
      Object.keys(KK)
        .map((k) => '<option value="' + k + '"' + (kr.k === k ? ' selected' : '') + '>' + KK[k] + '</option>')
        .join('') +
      '</select>' +
      (kr.k === 'done'
        ? ''
        : '<input class="inp ks" type="number" aria-label="시작값" placeholder="시작" value="' +
          esc(kr.s) +
          '"><span>→</span><input class="inp kg" type="number" aria-label="목표값" placeholder="목표" value="' +
          esc(kr.g) +
          '">') +
      '<button class="btn sm ghost" data-act="ppkrdel" data-v="' +
      i +
      '" aria-label="KR 빼기">' +
      ic('x') +
      '</button></div>' +
      (kr.k === 'done'
        ? ''
        : '<label class="small">값 가져오기 <select class="inp ka">' +
          Object.keys(AUTO)
            .map(
              (k) =>
                '<option value="' + k + '"' + ((kr.auto || '') === k ? ' selected' : '') + '>' + AUTO[k] + '</option>',
            )
            .join('') +
          '</select></label>') +
      '<label class="small">프로젝트와 잇기 <select class="inp kp"><option value="">없음</option>' +
      S.channels
        .filter((x) => x.kind === 'proj' && !x.done && (x.mem || []).indexOf(S.email) >= 0)
        .map(
          (x) =>
            '<option value="' +
            esc(x.id) +
            '"' +
            (kr.pj === x.id ? ' selected' : '') +
            '>▦ ' +
            esc(x.name) +
            '</option>',
        )
        .join('') +
      '</select></label></div>';
  });
  if ((f.krs || []).length < 6)
    h += '<button class="btn sm ghost" data-act="ppkradd">' + ic('plus') + ' KR 더하기</button>';
  h +=
    '<div class="row"><button class="btn ghost" data-act="ppfcancel">취소</button><span class="sp"></span><button class="btn" data-act="ppokrsave">저장</button></div></div>';
  return h;
}
/* 입력칸 값을 P.f 로 (다시 그리기 전에) */
function readForm() {
  var f = P.f;
  if (!f) return;
  var g = (id) => document.getElementById(id);
  if (g('pf-lv')) f.lv = g('pf-lv').value;
  if (g('pf-team')) f.team = g('pf-team').value.trim();
  if (g('pf-owner')) f.owner = g('pf-owner').value;
  if (g('pf-title')) f.title = g('pf-title').value;
  if (g('pf-parent')) f.parent = g('pf-parent').value;
  document.querySelectorAll('.ppkrf').forEach(function (el) {
    var kr = f.krs[+el.getAttribute('data-i')];
    if (!kr) return;
    var q = (c) => el.querySelector('.' + c);
    kr.t = q('kt').value;
    kr.k = q('kk').value;
    if (q('ks')) kr.s = q('ks').value === '' ? 0 : +q('ks').value;
    if (q('kg')) kr.g = q('kg').value === '' ? 0 : +q('kg').value;
    kr.auto = q('ka') ? q('ka').value : '';
    kr.pj = q('kp') ? q('kp').value : '';
  });
}
function okrSave() {
  readForm();
  var f = P.f,
    adm = isAdmin();
  var title = String(f.title || '').trim();
  if (!title) return toast('목표를 적어 주세요.');
  var krs = (f.krs || [])
    .filter((k) => String(k.t || '').trim())
    .map(function (k) {
      var o = {
        id: k.id,
        t: String(k.t).trim().slice(0, 100),
        k: KK[k.k] ? k.k : 'num',
        s: +k.s || 0,
        g: +k.g || 0,
        c: k.c == null || k.c === '' ? +k.s || 0 : k.c,
        conf: k.conf || '',
        auto: k.k === 'done' ? '' : k.auto || '',
        pj: k.pj || '',
      };
      if (o.k === 'done') o.c = !!k.c && k.c !== 0;
      return o;
    });
  if (!krs.length) return toast('핵심 결과(KR)를 하나 이상 적어 주세요.');
  if (!adm) f.lv = 'me';
  if (f.lv === 'team' && !f.team) return toast('팀 이름을 적어 주세요.');
  var d = {
    lv: f.lv,
    team: f.lv === 'team' ? f.team : '',
    owner: adm ? f.owner || S.email : S.email,
    vis: f.lv === 'me' ? 'me' : 'all',
    cyc: f.cyc,
    title: title.slice(0, 120),
    parent: f.lv === 'co' ? '' : f.parent || '',
    krs: krs,
  };
  d.pp = (f.pp || []).filter((e) => e !== d.owner).slice(0, 20);
  var old = f.id && okr(f.id),
    nref = f.id ? dref('okr/' + f.id) : dcol('okr').doc();
  var p = f.id ? nref.update(d) : nref.set(Object.assign(d, { st: 'on', by: S.u.uid, at: FV.serverTimestamp() }));
  p.then(function () {
    var why = old ? okrDiff(old, d) : 'OKR 을 만들었어요';
    if (why) okrLog(nref.id, old ? 'edit' : 'new', why);
    toast('저장했어요');
    P.f = null;
    render();
  }, fail);
}

/* ── 체크인 ── */
function ckFormHTML() {
  var o = okr(P.ckf);
  if (!o) return '';
  var h = '<div class="ppform"><p><b>' + esc(o.title) + '</b></p>';
  (o.krs || []).forEach(function (kr) {
    h +=
      '<div class="ppckf" data-kr="' +
      esc(kr.id) +
      '"><span class="ppkt">' +
      esc(kr.t) +
      '</span><div class="row">' +
      (kr.auto
        ? '<span class="small muted">자동 ' + fmtV(kr, krVal(o, kr)) + '</span>'
        : kr.k === 'done'
          ? '<label class="row small"><input type="checkbox" class="cv"' + (kr.c ? ' checked' : '') + '> 완료</label>'
          : '<input class="inp cv" type="number" aria-label="지금 값" value="' +
            esc(kr.c) +
            '"><span class="small muted">/ ' +
            fmtV(kr, kr.g) +
            '</span>') +
      '<span class="sp"></span>' +
      ['g', 'y', 'r']
        .map(
          (c) =>
            '<button class="btn sm ghost ppconf" data-act="ppconf" data-v="' +
            c +
            '" aria-pressed="' +
            ((kr.conf || 'g') === c) +
            '" aria-label="자신감 ' +
            { g: '높음', y: '보통', r: '낮음' }[c] +
            '">' +
            CONF[c] +
            '</button>',
        )
        .join('') +
      '</div></div>';
  });
  h +=
    '<label>이번 주 한 줄 <textarea class="inp" id="ck-note" maxlength="500" placeholder="무엇을 했고, 다음 주엔 무엇을 할지"></textarea></label>' +
    '<label>막힌 점 (선택) <input class="inp" id="ck-block" maxlength="200" placeholder="도움이 필요한 것"></label>' +
    '<div class="row"><button class="btn ghost" data-act="ppfcancel">취소</button><span class="sp"></span><button class="btn" data-act="ppcksave" data-v="' +
    esc(o.id) +
    '">체크인 저장</button></div></div>';
  return h;
}
function ckSave(id) {
  var o = okr(id);
  if (!o) return;
  var vals = [],
    krs = (o.krs || []).map(function (kr) {
      var el = document.querySelector('.ppckf[data-kr="' + kr.id + '"]');
      if (!el) return kr;
      var cv = el.querySelector('.cv'),
        cf = el.querySelector('.ppconf[aria-pressed="true"]'),
        n = Object.assign({}, kr);
      if (cv) n.c = cv.type === 'checkbox' ? cv.checked : cv.value === '' ? 0 : +cv.value;
      n.conf = cf ? cf.getAttribute('data-v') : 'g';
      vals.push({ kr: kr.id, v: kr.auto ? krVal(o, kr) : n.c, conf: n.conf });
      return n;
    });
  var note = ((document.getElementById('ck-note') || {}).value || '').trim().slice(0, 500),
    block = ((document.getElementById('ck-block') || {}).value || '').trim().slice(0, 200);
  var bt = db.batch();
  bt.update(dref('okr/' + id), { krs: krs });
  bt.set(dcol('okrck').doc(), {
    okr: id,
    owner: o.owner,
    vis: o.vis,
    pp: o.pp || [],
    cyc: o.cyc,
    wk: wkOf(today()),
    vals: vals,
    note: note,
    block: block,
    by: S.u.uid,
    at: FV.serverTimestamp(),
  });
  bt.commit().then(function () {
    toast('체크인했어요 👍');
    P.ckf = null;
    render();
  }, fail);
}
/* 체크인 현황 (관리자): 이번 주 OKR 담당자별 */
function ckBoardHTML() {
  var c = cycOf(today(), cfg().unit),
    wk = wkOf(today()),
    L = okrsOf(c.id).filter((o) => o.st !== 'closed'),
    by = {};
  L.forEach(function (o) {
    (by[o.owner] = by[o.owner] || []).push(o);
  });
  var ppl = Object.keys(by).sort((a, b) => sname(a).localeCompare(sname(b), 'ko')),
    doneN = ppl.filter((e) => by[e].every((o) => (P.ck || []).some((k) => k.okr === o.id && k.wk === wk))).length;
  var h =
    '<p class="small muted">' +
    md(wk) +
    ' 주 · ' +
    ppl.length +
    '명 중 <b>' +
    doneN +
    '명</b> 체크인 · 알림 ' +
    WD[cfg().ckDay] +
    '요일 ' +
    cfg().ckTime +
    '</p>';
  if (!ppl.length) return h + '<p class="muted stempty">이번 주기에 OKR이 있는 사람이 없어요.</p>';
  ppl.forEach(function (e) {
    var cks = (P.ck || []).filter((k) => k.wk === wk && by[e].some((o) => o.id === k.okr)),
      ok = by[e].every((o) => cks.some((k) => k.okr === o.id)),
      reds = 0,
      blocks = [];
    cks.forEach(function (k) {
      (k.vals || []).forEach((x) => x.conf === 'r' && reds++);
      if (k.block) blocks.push(k.block);
    });
    h +=
      '<div class="ocard"><div class="ohd"><b>' +
      esc(sname(e)) +
      '</b><span class="small muted">' +
      esc(roleOfEmail(e)) +
      '</span><span class="sp"></span><b class="pill ' +
      (ok ? 'ok' : 'warn') +
      '">' +
      (ok ? '했어요' : '아직') +
      '</b>' +
      (reds ? '<b class="pill bad">🔴 ' + reds + '</b>' : '') +
      '</div>' +
      by[e]
        .map(
          (o) =>
            '<button class="pptrow" data-act="ppopen" data-v="' +
            esc(o.id) +
            '"><span class="pptt">' +
            esc(o.title) +
            '</span>' +
            bar(okrProg(o), 'sm') +
            '</button>',
        )
        .join('') +
      (blocks.length ? '<p class="small warnt" style="margin:0">막힌 점: ' + esc(blocks.join(' / ')) + '</p>' : '') +
      '</div>';
  });
  return h;
}

/* ── 평가 ── 관리자: 주기·항목 → 자기 평가 → 평가자(관리자) → 결과 공유 → 끝 · 직원: 자기 평가 · 공유된 결과 */
var EVST = { self: '자기 평가', mgr: '평가자 평가', share: '결과 공유', done: '끝' };
function evalHTML() {
  if (P.evf) return evFormHTML();
  var L = P.evc || [];
  if (P.evOpen) {
    var c = L.filter((x) => x.id === P.evOpen)[0];
    if (c) return hrAdm() ? evAdmHTML(c) : evMineHTML(c);
  }
  if (!L.length)
    return (
      '<p class="muted stempty">' +
      (hrAdm() ? '아직 평가가 없어요. 오른쪽 위 + 새 평가로 시작해요.' : '진행 중인 평가가 없어요.') +
      '</p>'
    );
  return L.map(function (c) {
    return (
      '<button class="ocard pprow" data-act="ppevopen" data-v="' +
      esc(c.id) +
      '"><div class="ohd"><span class="otl">' +
      esc(c.name) +
      '</span><b class="pill' +
      (c.st === 'done' ? ' ok' : '') +
      '">' +
      EVST[c.st || 'self'] +
      '</b></div><span class="small muted">' +
      md(c.from) +
      ' ~ ' +
      md(c.to) +
      ' · 항목 ' +
      (c.items || []).length +
      '개</span></button>'
    );
  }).join('');
}
function evFormHTML() {
  var f = P.evf;
  return (
    '<div class="ppform"><label>이름 <input class="inp" id="ev-name" maxlength="40" value="' +
    esc(f.name || '') +
    '" placeholder="예) 2026 하반기 평가"></label><div class="row"><label>시작 <input class="inp" type="date" id="ev-from" value="' +
    esc(f.from || '') +
    '"></label><label>끝 <input class="inp" type="date" id="ev-to" value="' +
    esc(f.to || '') +
    '"></label></div><label>평가 항목 (한 줄에 하나 · "항목: 설명") <textarea class="inp" id="ev-items" rows="6">' +
    esc((f.items || []).map((x) => x.l + (x.d ? ': ' + x.d : '')).join('\n')) +
    '</textarea></label><p class="small muted" style="margin:0">점수는 항목마다 1~5점이에요. 그 기간의 OKR 결과가 참고로 같이 보여요.</p>' +
    '<div class="row"><button class="btn ghost" data-act="ppfcancel">취소</button><span class="sp"></span><button class="btn" data-act="ppevsave">저장</button></div></div>'
  );
}
var EVDEF = [
  { l: '업무 성과', d: '맡은 일을 해낸 정도' },
  { l: '고객 응대', d: '친절·응대 품질' },
  { l: '팀워크', d: '동료와 협업' },
  { l: '성장', d: '새로 배우고 나아진 점' },
  { l: '근태', d: '지각·결근 없이 성실하게' },
];
function evSave() {
  var g = (id) => (document.getElementById(id) || {}).value || '';
  var name = g('ev-name').trim(),
    items = g('ev-items')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 15)
      .map(function (s) {
        var i = s.indexOf(':');
        return i > 0
          ? {
              l: s.slice(0, i).trim().slice(0, 30),
              d: s
                .slice(i + 1)
                .trim()
                .slice(0, 80),
            }
          : { l: s.slice(0, 30), d: '' };
      });
  if (!name) return toast('이름을 적어 주세요.');
  if (!items.length) return toast('항목을 하나 이상 적어 주세요.');
  var d = { name: name.slice(0, 40), from: g('ev-from'), to: g('ev-to'), items: items };
  var p = P.evf.id
    ? dref('evc/' + P.evf.id).update(d)
    : dcol('evc')
        .doc()
        .set(Object.assign(d, { st: 'self', by: S.u.uid, at: FV.serverTimestamp() }));
  p.then(function () {
    P.evf = null;
    toast('저장했어요');
    render();
  }, fail);
}
/* 평가 한 주기: 단계 바꾸기 · 사람마다 자기 평가 / 평가자 평가 */
function evListen(c) {
  if (P.evL === c.id) return;
  stopDetail();
  P.evL = c.id;
  P.evSelf = {};
  P.evMgr = {};
  if (hrAdm()) {
    DU.push(
      dcol('evc/' + c.id + '/self').onSnapshot(function (s) {
        P.evSelf = {};
        s.docs.forEach((d) => (P.evSelf[d.id] = d.data()));
        soon();
      }, noop),
    );
    DU.push(
      dcol('evc/' + c.id + '/mgr').onSnapshot(function (s) {
        P.evMgr = {};
        s.docs.forEach((d) => (P.evMgr[d.id] = d.data()));
        soon();
      }, noop),
    );
  } else {
    DU.push(
      dref('evc/' + c.id + '/self/' + S.email).onSnapshot(function (d) {
        P.evSelf = {};
        if (d.exists) P.evSelf[S.email] = d.data();
        soon();
      }, noop),
    );
    DU.push(
      dref('evc/' + c.id + '/mgr/' + S.email).onSnapshot(
        function (d) {
          P.evMgr = {};
          if (d.exists) P.evMgr[S.email] = d.data();
          soon();
        },
        function () {
          P.evMgr = {}; /* 공유 전에는 못 읽어요 */
        },
      ),
    );
  }
}
function scoreSel(cls, item, v, dis) {
  return (
    '<div class="ppscore" role="group" aria-label="' +
    esc(item.l) +
    ' 점수">' +
    [1, 2, 3, 4, 5]
      .map(
        (n) =>
          '<button class="btn sm ghost ' +
          cls +
          '" data-act="ppscore" data-v="' +
          n +
          '" data-l="' +
          esc(item.l) +
          '" aria-pressed="' +
          (+v === n) +
          '"' +
          (dis ? ' disabled' : '') +
          '>' +
          n +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}
function evItemsHTML(c, cls, a, dis) {
  return (c.items || [])
    .map(function (it) {
      return (
        '<div class="ppevi" data-l="' +
        esc(it.l) +
        '"><b>' +
        esc(it.l) +
        '</b>' +
        (it.d ? '<span class="small muted">' + esc(it.d) + '</span>' : '') +
        scoreSel(cls, it, (a || {})[it.l], dis) +
        '</div>'
      );
    })
    .join('');
}
function avgOf(a) {
  var v = Object.keys(a || {})
    .map((k) => +a[k])
    .filter((n) => n > 0);
  return v.length ? (v.reduce((t, n) => t + n, 0) / v.length).toFixed(1) : '-';
}
function okrRef(email, c) {
  /* 그 사람 OKR 중 평가 기간과 같은 해 것 (최근 것부터) */
  var yr = (c.from || today()).slice(0, 4);
  var L = (P.okr || [])
    .filter((o) => o.owner === email && String(o.cyc || '').slice(0, 4) === yr)
    .sort((p, q) => String(q.cyc).localeCompare(String(p.cyc)));
  if (!L.length) return '';
  return (
    '<p class="lbl">참고 · OKR</p>' +
    L.slice(0, 6)
      .map(
        (o) =>
          '<div class="pptrow"><span class="pptt">' +
          esc(o.title) +
          '<small class="muted"> · ' +
          esc(cycName(o.cyc)) +
          (o.st === 'closed' && o.score != null ? ' · 점수 ' + (+o.score).toFixed(1) : '') +
          '</small></span>' +
          bar(okrProg(o), 'sm') +
          '</div>',
      )
      .join('')
  );
}
function evAdmHTML(c) {
  evListen(c);
  var h =
    '<div class="row"><button class="btn sm ghost" data-act="ppevback">' +
    ic('back') +
    ' 목록</button><span class="sp"></span><button class="btn sm ghost" data-act="ppeved" data-v="' +
    esc(c.id) +
    '">' +
    ic('edit') +
    ' 고치기</button></div><h3 style="margin:0">' +
    esc(c.name) +
    '</h3><div class="chips">' +
    Object.keys(EVST)
      .map(
        (k) =>
          '<button class="chip" data-act="ppevst" data-v="' +
          k +
          '" aria-pressed="' +
          ((c.st || 'self') === k) +
          '">' +
          EVST[k] +
          '</button>',
      )
      .join('') +
    '</div><p class="small muted">단계를 누르면 바뀌어요. 자기 평가 단계에서만 직원이 적을 수 있고, 결과 공유 뒤에 직원이 결과를 봐요.</p>';
  if (P.evWho) {
    var e = P.evWho,
      sf = P.evSelf[e] || {},
      mg = P.evMgr[e] || {};
    h +=
      '<div class="card"><div class="row"><b>' +
      esc(sname(e)) +
      '</b><span class="small muted">' +
      esc(roleOfEmail(e)) +
      '</span><span class="sp"></span><button class="btn sm ghost" data-act="ppevwho" data-v="">닫기</button></div>' +
      '<p class="lbl">자기 평가 ' +
      (sf.at ? '· 평균 ' + avgOf(sf.a) : '· 아직') +
      '</p>' +
      (sf.at
        ? (c.items || [])
            .map((it) => '<div class="small">' + esc(it.l) + ' <b>' + ((sf.a || {})[it.l] || '-') + '</b></div>')
            .join('') + (sf.note ? '<p class="small">' + esc(sf.note) + '</p>' : '')
        : '') +
      okrRef(e, c) +
      '<p class="lbl">평가자 평가</p><div class="ppform" id="ev-mgr">' +
      evItemsHTML(c, 'mg', mg.a, false) +
      '<label>의견 <textarea class="inp" id="ev-mnote" maxlength="1000">' +
      esc(mg.note || '') +
      '</textarea></label><label>면담 날짜 <input class="inp" type="date" id="ev-meet" value="' +
      esc(mg.meet || '') +
      '"></label><label class="row small"><input type="checkbox" id="ev-shared"' +
      (mg.shared ? ' checked' : '') +
      '> 직원에게 결과 보여 주기</label><div class="row"><span class="sp"></span><button class="btn" data-act="ppevmsave" data-v="' +
      esc(e) +
      '">저장</button></div></div></div>';
    return h;
  }
  h += '<div class="pplist">';
  staffList().forEach(function (e) {
    var sf = P.evSelf[e],
      mg = P.evMgr[e];
    h +=
      '<button class="pprow2" data-act="ppevwho" data-v="' +
      esc(e) +
      '"><b>' +
      esc(sname(e)) +
      '</b><span class="small muted">' +
      esc(roleOfEmail(e)) +
      '</span><span class="sp"></span><span class="pill' +
      (sf && sf.at ? ' ok' : '') +
      '">자기 ' +
      (sf && sf.at ? avgOf(sf.a) : '-') +
      '</span><span class="pill' +
      (mg && mg.at ? ' ok' : '') +
      '">평가자 ' +
      (mg && mg.at ? avgOf(mg.a) : '-') +
      '</span>' +
      (mg && mg.shared ? '<span class="pill info">공유</span>' : '') +
      '</button>';
  });
  return h + '</div>';
}
function evMineHTML(c) {
  evListen(c);
  var sf = P.evSelf[S.email] || {},
    mg = P.evMgr[S.email],
    canW = (c.st || 'self') === 'self';
  var h =
    '<div class="row"><button class="btn sm ghost" data-act="ppevback">' +
    ic('back') +
    ' 목록</button></div><h3 style="margin:0">' +
    esc(c.name) +
    '</h3><p class="small muted">' +
    md(c.from) +
    ' ~ ' +
    md(c.to) +
    ' · 지금 단계: ' +
    EVST[c.st || 'self'] +
    '</p>';
  h +=
    '<div class="card"><h3>자기 평가</h3><div class="ppform">' +
    evItemsHTML(c, 'sf', sf.a, !canW) +
    '<label>하고 싶은 말 <textarea class="inp" id="ev-snote" maxlength="1000"' +
    (canW ? '' : ' disabled') +
    '>' +
    esc(sf.note || '') +
    '</textarea></label>' +
    (canW
      ? '<div class="row"><span class="small muted">' +
        (sf.at ? '저장했어요 · 이 단계 동안 고칠 수 있어요' : '') +
        '</span><span class="sp"></span><button class="btn" data-act="ppevssave" data-v="' +
        esc(c.id) +
        '">저장</button></div>'
      : '<p class="small muted" style="margin:0">자기 평가 기간이 지났어요.</p>') +
    '</div></div>';
  if (mg && mg.shared)
    h +=
      '<div class="card"><h3>평가 결과 · 평균 ' +
      avgOf(mg.a) +
      '</h3>' +
      (c.items || [])
        .map((it) => '<div class="small">' + esc(it.l) + ' <b>' + ((mg.a || {})[it.l] || '-') + '</b></div>')
        .join('') +
      (mg.note ? '<p>' + esc(mg.note) + '</p>' : '') +
      (mg.meet ? '<p class="small muted">면담 ' + md(mg.meet) + '</p>' : '') +
      '</div>';
  return h;
}
function scoresOf(box) {
  var a = {};
  document.querySelectorAll('#' + box + ' .ppevi, .' + box + ' .ppevi').forEach(function (el) {
    var b = el.querySelector('button[aria-pressed="true"]');
    if (b) a[el.getAttribute('data-l')] = +b.getAttribute('data-v');
  });
  return a;
}

/* ── 1:1 면담 ── 함께 보는 의제·메모·다음 할 일 + 관리자만 보는 메모 */
function ooHTML() {
  var L = (P.oo || []).filter((x) => hrAdm() || x.email === S.email);
  if (P.ooNew)
    return (
      '<div class="ppform"><label>누구와 <select class="inp" id="oo-who">' +
      staffList()
        .filter((e) => e !== S.email)
        .map((e) => '<option value="' + esc(e) + '">' + esc(sname(e)) + '</option>')
        .join('') +
      '</select></label><label>날짜 <input class="inp" type="date" id="oo-date" value="' +
      today() +
      '"></label><div class="row"><button class="btn ghost" data-act="ppfcancel">취소</button><span class="sp"></span><button class="btn" data-act="ppoosave">만들기</button></div></div>'
    );
  var o = P.ooOpen && L.filter((x) => x.id === P.ooOpen)[0];
  if (o) return ooDetailHTML(o);
  if (!L.length)
    return (
      '<p class="muted stempty">' +
      (hrAdm() ? '아직 면담이 없어요. 오른쪽 위 + 면담으로 잡아요.' : '잡힌 면담이 없어요.') +
      '</p>'
    );
  return L.map(function (x) {
    var open = (x.todo || []).filter((t) => !t.done).length;
    return (
      '<button class="ocard pprow" data-act="ppooopen" data-v="' +
      esc(x.id) +
      '"><div class="ohd"><b>' +
      md(x.date) +
      '</b><span class="otl">' +
      esc(hrAdm() ? sname(x.email) : '1:1 면담') +
      '</span>' +
      (x.date >= today() ? '<b class="pill info">예정</b>' : '') +
      '</div><span class="small muted">의제 ' +
      (x.agenda || []).length +
      (open ? ' · 남은 할 일 ' + open : '') +
      '</span></button>'
    );
  }).join('');
}
function ooDetailHTML(o) {
  if (hrAdm() && P.ooL !== o.id) {
    stopDetail();
    P.ooL = o.id;
    P.ooMemo = '';
    DU.push(
      dref('oo/' + o.id + '/px/m').onSnapshot(function (d) {
        P.ooMemo = (d.data() || {}).memo || '';
        soon();
      }, noop),
    );
  }
  var h =
    '<div class="row"><button class="btn sm ghost" data-act="ppooback">' +
    ic('back') +
    ' 목록</button><span class="sp"></span>' +
    (hrAdm()
      ? '<button class="btn sm ghost danger" data-act="ppoodel" data-v="' +
        esc(o.id) +
        '">' +
        (P.del === o.id ? '정말 지우기' : '지우기') +
        '</button>'
      : '') +
    '</div><h3 style="margin:0">' +
    md(o.date) +
    ' · ' +
    esc(sname(o.email)) +
    '</h3>';
  h += '<section><p class="lbl">의제 <span class="muted">(둘 다 적어요)</span></p>';
  (o.agenda || []).forEach(function (a, i) {
    h +=
      '<div class="ppli"><span>' +
      esc(a.t) +
      ' <small class="muted">' +
      esc(a.by ? sname(a.by) : '') +
      '</small></span><button class="btn sm ghost" data-act="ppagdel" data-v="' +
      i +
      '" aria-label="의제 지우기">' +
      ic('x') +
      '</button></div>';
  });
  h +=
    '<div class="row"><input class="inp" id="oo-ag" maxlength="200" placeholder="이야기하고 싶은 것"><button class="btn sm" data-act="ppagadd">더하기</button></div></section>';
  h +=
    '<section><p class="lbl">함께 보는 메모</p><textarea class="inp" id="oo-note" rows="5" maxlength="3000">' +
    esc(o.note || '') +
    '</textarea><div class="row"><span class="sp"></span><button class="btn sm" data-act="ppoonote">메모 저장</button></div></section>';
  h += '<section><p class="lbl">다음 할 일</p>';
  (o.todo || []).forEach(function (t, i) {
    h +=
      '<div class="ppli"><label class="row"><input type="checkbox" data-act="pptdck" data-v="' +
      i +
      '"' +
      (t.done ? ' checked' : '') +
      '> <span' +
      (t.done ? ' class="muted" style="text-decoration:line-through"' : '') +
      '>' +
      esc(t.t) +
      '</span></label><button class="btn sm ghost" data-act="pptddel" data-v="' +
      i +
      '" aria-label="할 일 지우기">' +
      ic('x') +
      '</button></div>';
  });
  h +=
    '<div class="row"><input class="inp" id="oo-td" maxlength="200" placeholder="할 일"><button class="btn sm" data-act="pptdadd">더하기</button></div></section>';
  if (hrAdm())
    h +=
      '<section><p class="lbl">🔒 관리자만 보는 메모</p><textarea class="inp" id="oo-px" rows="3" maxlength="3000">' +
      esc(P.ooMemo || '') +
      '</textarea><div class="row"><span class="sp"></span><button class="btn sm" data-act="ppoopx">저장</button></div></section>';
  return h;
}
function ooUp(d) {
  return dref('oo/' + P.ooOpen)
    .update(d)
    .catch(fail);
}

/* ── 칭찬 ── */
function kudoHTML() {
  var f = P.kf || 'all',
    L = (P.kudo || []).filter(function (k) {
      return f === 'all' || (f === 'in' ? k.to === S.email : k.from === S.u.uid);
    });
  var h =
    '<div class="card ppkudo"><div class="row"><select class="inp" id="kd-to" aria-label="받는 사람">' +
    staffList()
      .filter((e) => e !== S.email)
      .map((e) => '<option value="' + esc(e) + '">' + esc(sname(e)) + '</option>')
      .join('') +
    '</select></div><textarea class="inp" id="kd-text" maxlength="300" rows="2" placeholder="고마운 점, 멋졌던 순간을 적어요"></textarea><div class="row"><span class="sp"></span><button class="btn" data-act="ppkudo">👏 칭찬 보내기</button></div></div>' +
    '<div class="chips">' +
    [
      ['all', '전체'],
      ['in', '받은 칭찬'],
      ['out', '보낸 칭찬'],
    ]
      .map(
        (c) =>
          '<button class="chip" data-act="ppkf" data-v="' +
          c[0] +
          '" aria-pressed="' +
          (f === c[0]) +
          '">' +
          c[1] +
          '</button>',
      )
      .join('') +
    '</div>';
  if (!L.length) return h + '<p class="muted stempty">아직 칭찬이 없어요.</p>';
  return (
    h +
    L.map(function (k) {
      var at = msOf(k.at);
      return (
        '<div class="ocard ppkd"><div class="ohd"><b>' +
        esc(nameOf(k.from)) +
        '</b><span class="small muted">→</span><b>' +
        esc(sname(k.to)) +
        '</b><span class="sp"></span><span class="small muted">' +
        (at ? md(dk(new Date(at))) : '') +
        '</span>' +
        (k.from === S.u.uid || isAdmin()
          ? '<button class="btn sm ghost" data-act="ppkddel" data-v="' +
            esc(k.id) +
            '" aria-label="지우기">' +
            ic('x') +
            '</button>'
          : '') +
        '</div><p>' +
        esc(k.text) +
        '</p></div>'
      );
    }).join('')
  );
}

/* ── 근태: 출퇴근 버튼 · 이번 달 기록 · 지각(기준보다 늦게)·연장(기준보다 30분 넘게) ── */
function attOf(email, ym) {
  return (P.att || [])
    .filter((a) => a.email === email && (!ym || a.date.slice(0, 7) === ym))
    .sort((a, b) => b.date.localeCompare(a.date));
}
function minsOf(a) {
  var i = msOf(a.in),
    o = msOf(a.out);
  return i && o && o > i ? (o - i) / 60000 : 0;
}
function tmin(hm) {
  var p = String(hm || '0:0').split(':');
  return +p[0] * 60 + +p[1];
}
function lateOf(a) {
  var i = msOf(a.in);
  if (!i) return false;
  var d = new Date(i);
  return d.getHours() * 60 + d.getMinutes() > tmin(cfg().inT);
}
function overOf(a) {
  var o = msOf(a.out);
  if (!o) return false;
  var d = new Date(o);
  return d.getHours() * 60 + d.getMinutes() > tmin(cfg().outT) + 30;
}
function ymNow() {
  return P.ym || today().slice(0, 7);
}
function ymBar() {
  var ym = ymNow();
  return (
    '<div class="ppcyc"><button class="btn sm ghost" data-act="ppym" data-v="-1" aria-label="이전 달">‹</button><b>' +
    +ym.slice(0, 4) +
    '년 ' +
    +ym.slice(5) +
    '월</b><button class="btn sm ghost" data-act="ppym" data-v="1" aria-label="다음 달">›</button></div>'
  );
}
function attRows(L, edit) {
  if (!L.length) return '<p class="small muted">기록이 없어요.</p>';
  return L.map(function (a) {
    var m = minsOf(a);
    return (
      '<div class="ppatt"><b>' +
      md(a.date) +
      '</b>' +
      (edit
        ? '<input class="inp" type="time" data-att="' +
          esc(a.id) +
          '" data-k="in" value="' +
          hmOf(msOf(a.in)) +
          '" aria-label="출근"><span>~</span><input class="inp" type="time" data-att="' +
          esc(a.id) +
          '" data-k="out" value="' +
          hmOf(msOf(a.out)) +
          '" aria-label="퇴근">'
        : '<span>' + (hmOf(msOf(a.in)) || '-') + ' ~ ' + (hmOf(msOf(a.out)) || '-') + '</span>') +
      '<span class="small muted">' +
      (m ? hrsTxt(m) : '') +
      '</span>' +
      (lateOf(a) ? '<b class="pill warn">지각</b>' : '') +
      (overOf(a) ? '<b class="pill info">연장</b>' : '') +
      (a.fix ? '<small class="muted">고침</small>' : '') +
      '</div>'
    );
  }).join('');
}
function attHTML() {
  var ym = ymNow();
  if (hrAdm()) {
    var h =
      ymBar() +
      '<div class="row"><span class="small muted">출근 기준 ' +
      cfg().inT +
      ' · 퇴근 기준 ' +
      cfg().outT +
      '</span><span class="sp"></span><button class="btn sm ghost" data-act="ppcsv">' +
      ic('download') +
      ' 엑셀(CSV)</button></div>';
    if (P.attWho)
      return (
        h +
        '<div class="row"><button class="btn sm ghost" data-act="ppattwho" data-v="">' +
        ic('back') +
        ' 모두</button><b>' +
        esc(sname(P.attWho)) +
        '</b></div><p class="small muted">시각을 고치면 바로 저장돼요.</p>' +
        attRows(attOf(P.attWho, ym), true)
      );
    h += '<div class="pplist">';
    staffList().forEach(function (e) {
      var L = attOf(e, ym),
        m = L.reduce((t, a) => t + minsOf(a), 0),
        late = L.filter(lateOf).length;
      h +=
        '<button class="pprow2" data-act="ppattwho" data-v="' +
        esc(e) +
        '"><b>' +
        esc(sname(e)) +
        '</b><span class="sp"></span><span class="small">' +
        L.length +
        '일 · ' +
        hrsTxt(m) +
        '</span>' +
        (late ? '<b class="pill warn">지각 ' + late + '</b>' : '') +
        '</button>';
    });
    return h + '</div>';
  }
  var t = today(),
    me = (P.att || []).filter((a) => a.email === S.email && a.date === t)[0],
    L = attOf(S.email, ym),
    tot = L.reduce((s, a) => s + minsOf(a), 0);
  var h2 =
    '<div class="card ppclock"><b>' +
    md(t) +
    '</b><span class="small muted">' +
    (me ? '출근 ' + hmOf(msOf(me.in)) + (me.out ? ' · 퇴근 ' + hmOf(msOf(me.out)) : '') : '아직 출근 전') +
    '</span>' +
    (!me
      ? '<button class="btn big" data-act="ppin">출근</button>'
      : !me.out
        ? '<button class="btn big" data-act="ppout">퇴근</button>'
        : '<span class="pill ok">오늘 근무 끝 · ' + hrsTxt(minsOf(me)) + '</span>') +
    '</div>' +
    ymBar() +
    '<p class="small muted">' +
    L.length +
    '일 · ' +
    hrsTxt(tot) +
    ' · 잘못 찍었으면 관리자에게 말해 주세요</p>' +
    attRows(L, false);
  return h2;
}
function attCsv() {
  var ym = ymNow(),
    rows = [['이름', '날짜', '출근', '퇴근', '근무(분)', '지각', '연장']];
  staffList().forEach(function (e) {
    attOf(e, ym)
      .slice()
      .reverse()
      .forEach(function (a) {
        rows.push([
          sname(e),
          a.date,
          hmOf(msOf(a.in)),
          hmOf(msOf(a.out)),
          Math.round(minsOf(a)),
          lateOf(a) ? 'O' : '',
          overOf(a) ? 'O' : '',
        ]);
      });
  });
  var csv = '﻿' + rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = '근무시간_' + ym + '.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/* ── 연차: 입사일로 법정 연차(1년 미만 = 다 채운 달마다 1일, 최대 11 · 1년 이상 = 15일 + 2년마다 1일, 최대 25)
   쓴 날 = 이번 연차 기간(입사 기념일부터)의 승인된 휴무(종일 1 · 반차 0.5) · 관리자 조정 al 더함 ── */
function leaveOf(email) {
  var c = (P.hr || {})[email] || {};
  if (!c.hire) return null;
  var t = today(),
    h = pk(c.hire),
    now = pk(t),
    months =
      (now.getFullYear() - h.getFullYear()) * 12 +
      now.getMonth() -
      h.getMonth() -
      (now.getDate() < h.getDate() ? 1 : 0),
    yrs = Math.floor(months / 12),
    from,
    give;
  if (months < 0) return null;
  if (yrs < 1) {
    from = c.hire;
    give = Math.min(11, months);
  } else {
    var a = new Date(h);
    a.setFullYear(h.getFullYear() + yrs);
    from = dk(a);
    give = Math.min(25, 15 + Math.floor((yrs - 1) / 2));
  }
  /* 이번 기간(다음 기념일 전날까지)에 승인된 휴무 · 앞으로 쉴 날도 미리 빼요 */
  var nx = pk(from);
  nx.setFullYear(nx.getFullYear() + 1);
  var until = dk(nx);
  var used = (P.offs || [])
    .filter((o) => o.email === email && o.st === 'ok' && o.date >= from && o.date < until)
    .filter((o) => o.kind !== 'early') /* Off Early 는 연차에서 안 뺌 */
    .reduce((s, o) => s + (o.kind === 'am' || o.kind === 'pm' ? 0.5 : 1), 0);
  var adj = +c.al || 0;
  return { from: from, give: give, adj: adj, used: used, left: give + adj - used, yrs: yrs, months: months };
}
/* 연차·월차 관리가 켜진 사람은 새 계산 하나로 (원제님 2026-12-14) */
function lvArgsP(email) {
  var h = (P.hr || {})[email] || {};
  return { cfg: P.lvc || {}, lv: h.lv || {}, hire: h.hire || '' };
}
function lvBox(email) {
  var a = lvArgsP(email),
    b = lvBal(a.cfg, a.lv, a.hire, P.offs, email, today());
  return { b: b, t: lvType(a.cfg, a.lv) };
}
/* 남은 날 한 줄: '연차 13/15' · '12월 월차 1/1' */
function lvShort(x, full) {
  var b = x.b;
  return x.t === 'mon'
    ? +b.mon.ym.slice(5) + '월 월차 ' + (full ? '<b>' + b.mon.left + '</b>/' + b.mon.q : b.mon.left)
    : '연차 ' + (full ? '<b>' + b.ann.left + '</b>/' + b.ann.q : b.ann.left);
}
function leaveHTML(email, adm) {
  var la = lvArgsP(email);
  if (lvOn(la.cfg, la.lv)) {
    var x = lvBox(email),
      b = x.b;
    if (x.t === 'mon')
      return (
        '<div class="ppleave"><div><b>' +
        b.mon.left +
        '일</b><span class="small muted">' +
        +b.mon.ym.slice(5) +
        '월 월차 남음</span></div><div><b>' +
        b.mon.q +
        '</b><span class="small muted">이번 달 월차</span></div><div><b>' +
        b.mon.u +
        '</b><span class="small muted">쓴 월차</span></div></div><p class="small muted" style="margin:0">달이 바뀌면 새로 생겨요(안 쓴 날은 넘어가지 않아요) · 휴무 신청 때 월차로 고른 날(승인 대기 포함, 반차 0.5일)을 빼요' +
        (adm ? ' · 개수는 인력 관리 → 연차·월차에서' : '') +
        '</p>'
      );
    return (
      '<div class="ppleave"><div><b>' +
      b.ann.left +
      '일</b><span class="small muted">' +
      b.ann.y +
      '년 연차 남음</span></div><div><b>' +
      b.ann.q +
      '</b><span class="small muted">올해 연차</span></div><div><b>' +
      b.ann.u +
      '</b><span class="small muted">쓴 연차</span></div>' +
      '</div><p class="small muted" style="margin:0">1월 1일부터 · 휴무 신청 때 연차로 고른 날(승인 대기 포함, 반차 0.5일)을 빼요' +
      (adm ? ' · 개수는 인력 관리 → 연차·월차에서' : '') +
      '</p>'
    );
  }
  var L = leaveOf(email);
  if (!L) return '<p class="small muted">입사일을 넣으면 연차가 계산돼요.</p>';
  return (
    '<div class="ppleave"><div><b>' +
    L.left +
    '일</b><span class="small muted">남음</span></div><div><b>' +
    L.give +
    '</b><span class="small muted">' +
    (L.yrs < 1 ? '생긴 날 (' + L.months + '개월)' : '올해 생긴 날') +
    '</span></div><div><b>' +
    L.used +
    '</b><span class="small muted">쓴 날</span></div>' +
    (L.adj ? '<div><b>' + (L.adj > 0 ? '+' : '') + L.adj + '</b><span class="small muted">조정</span></div>' : '') +
    '</div><p class="small muted" style="margin:0">' +
    md(L.from) +
    '부터 · 승인된 휴무(앞으로 쉴 날 포함, 반차 0.5일)를 빼요' +
    (adm ? ' · 조정은 아래 칸에서' : '') +
    '</p>'
  );
}

/* ── 연차·월차 관리 (관리자 탭 → 인력 관리, 원제님 2026-12-14) ──
   leave/cfg {on, ann, mon} · 사람별 hr/{email}.lv {no, ann, mon, adj{연도}} · 칸을 바꾸면 바로 저장 */
function leaveAdmHTML() {
  var c = P.lvc || {},
    y = today().slice(0, 4);
  var h =
    '<div class="card lvcard"><div class="row"><h3 style="margin:0">연차·월차 관리</h3><span class="sp"></span>' +
    '<button class="btn sm ' +
    (c.on ? '' : 'ghost') +
    '" data-act="pplvon" aria-pressed="' +
    !!c.on +
    '">' +
    (c.on ? '켜짐' : P.lvAsk ? '한 번 더 눌러 켜기' : '꺼짐') +
    '</button></div>' +
    '<p class="small muted" style="margin:0">직원마다 <b>연차</b> 또는 <b>월차</b> 하나로 관리해요. 켜면 휴무 신청 때 [연차(또는 월차) · 무급]을 골라요. 남은 게 모자라면 무급만 돼요. 연차 = 1월 1일 기준(입사한 해는 남은 달만큼) · 월차 = 달이 바뀌면 새로 생기고 안 쓴 날은 사라져요. 반차 0.5일, Off Early 는 안 빼요. 켜기 전에 쉰 날은 빼지 않아요 → 아래 \'조정\'으로 맞춰요.</p>' +
    '<div class="lvdef"><label>기본 방식 <select class="inp" data-lvc="t">' +
    ['ann', 'mon']
      .map(
        (t) =>
          '<option value="' +
          t +
          '"' +
          (lvType(c, {}) === t ? ' selected' : '') +
          '>' +
          (t === 'ann' ? '연차' : '월차') +
          '</option>',
      )
      .join('') +
    '</select></label><label>기본 연차 <input class="inp" type="number" min="0" max="60" step="0.5" data-lvc="ann" value="' +
    (c.ann === undefined ? DEF.ann : c.ann) +
    '"> 일/년</label><label>기본 월차 <input class="inp" type="number" min="0" max="10" step="0.5" data-lvc="mon" value="' +
    (c.mon === undefined ? DEF.mon : c.mon) +
    '"> 일/달</label></div></div>';
  h +=
    '<div class="card lvcard"><h3 style="margin:0">직원별 · ' +
    y +
    '년</h3><p class="small muted" style="margin:0">비워 두면 기본값 · 조정 = 연차는 올해, 월차는 이번 달에 더하거나 빼요(예: 이미 쓴 3일 → -3)</p>';
  staffList().forEach(function (e) {
    var hr = (P.hr || {})[e] || {},
      lv = hr.lv || {},
      x = lvBox(e),
      off = !!lv.no,
      adjK = x.t === 'ann' ? y : today().slice(0, 7);
    h +=
      '<div class="lvrow' +
      (off ? ' lvoff' : '') +
      '"><div class="lvname"><b>' +
      esc(sname(e)) +
      '</b>' +
      (hr.hire ? '<span class="small muted">' + esc(hr.hire) + ' 입사</span>' : '') +
      '</div><label class="lvck"><input type="checkbox" data-lv="no" data-email="' +
      esc(e) +
      '"' +
      (off ? '' : ' checked') +
      '> 관리</label>' +
      (off
        ? '<span class="small muted">관리 안 함 (휴무 신청에서 고르지 않아요)</span>'
        : '<select class="inp lvt-sel" data-lv="t" data-email="' +
          esc(e) +
          '" aria-label="방식">' +
          ['ann', 'mon']
            .map(
              (t) =>
                '<option value="' +
                t +
                '"' +
                (x.t === t ? ' selected' : '') +
                '>' +
                (t === 'ann' ? '연차' : '월차') +
                '</option>',
            )
            .join('') +
          '</select><label>' +
          (x.t === 'ann' ? '일/년' : '일/달') +
          ' <input class="inp" type="number" min="0" max="' +
          (x.t === 'ann' ? 60 : 10) +
          '" step="0.5" data-lv="' +
          x.t +
          '" data-email="' +
          esc(e) +
          '" placeholder="' +
          (c[x.t] === undefined ? DEF[x.t] : c[x.t]) +
          '" value="' +
          (lv[x.t] === undefined || lv[x.t] === null ? '' : lv[x.t]) +
          '"></label><label>조정 <input class="inp" type="number" min="-60" max="60" step="0.5" data-lv="adj" data-k="' +
          adjK +
          '" data-email="' +
          esc(e) +
          '" placeholder="0" value="' +
          ((lv.adj && lv.adj[adjK]) || '') +
          '"></label><span class="lvleft">' +
          lvShort(x, true) +
          '</span>') +
      '</div>';
  });
  return h + '</div>';
}

/* ── 직원 카드 (관리자) · 내 정보 (직원) ── */
function cardListHTML() {
  var t = today(),
    h = '<div class="pplist">';
  staffList().forEach(function (e) {
    var c = (P.hr || {})[e] || {},
      warn = [];
    if (c.cto && c.cto >= t && ddiff(c.cto) <= 30) warn.push('계약 D-' + ddiff(c.cto));
    if (c.cto && c.cto < t) warn.push('계약 끝남');
    if (c.hcExp && ddiff(c.hcExp) <= 30) warn.push(c.hcExp < t ? '보건증 만료' : '보건증 D-' + ddiff(c.hcExp));
    var L = leaveOf(e),
      cl = (P.cl || {})[e],
      clOpen = cl && (cl.on || []).filter((x) => !x.done).length;
    h +=
      '<button class="pprow2" data-act="ppwho" data-v="' +
      esc(e) +
      '"><b>' +
      esc(sname(e)) +
      '</b><span class="small muted">' +
      esc(roleOfEmail(e)) +
      (c.ctype ? ' · ' + CTYPE[c.ctype] : '') +
      (c.hire ? ' · ' + c.hire.slice(2).replace(/-/g, '.') + ' 입사' : '') +
      '</span><span class="sp"></span>' +
      warn.map((w) => '<b class="pill warn">' + w + '</b>').join('') +
      (clOpen && on('cl') ? '<b class="pill info">입사 할 일 ' + clOpen + '</b>' : '') +
      (on('card') && lvOn(lvArgsP(e).cfg, lvArgsP(e).lv)
        ? '<span class="small">' + lvShort(lvBox(e)) + '</span>'
        : L && on('card')
          ? '<span class="small">연차 ' + L.left + '</span>'
          : '') +
      '</button>';
  });
  return h + '</div>';
}
function personListen(email) {
  if (P.pL === email) return;
  stopDetail();
  P.pL = email;
  P.pdocs = null;
  P.pmemo = '';
  DU.push(
    dcol('hr/' + email + '/docs').onSnapshot(function (s) {
      P.pdocs = snap(s).sort((a, b) => msOf(b.at) - msOf(a.at));
      soon();
    }, noop),
  );
  if (hrAdm())
    DU.push(
      dref('hrx/' + email).onSnapshot(function (d) {
        P.pmemo = (d.data() || {}).memo || '';
        soon();
      }, noop),
    );
}
function personHTML(email) {
  personListen(email);
  var adm = hrAdm(),
    c = (P.hr || {})[email] || {},
    em = c.emerg || {},
    dis = adm ? '' : ' disabled',
    h = '';
  if (adm)
    h +=
      '<div class="row"><button class="btn sm ghost" data-act="ppwho" data-v="">' +
      ic('back') +
      ' 모두</button><b>' +
      esc(sname(email)) +
      '</b><span class="small muted">' +
      esc(roleOfEmail(email)) +
      '</span></div>';
  if (on('card')) {
    h +=
      '<div class="card"><h3>직원 카드</h3><div class="ppform ppgrid">' +
      '<label>입사일 <input class="inp" type="date" id="hr-hire" value="' +
      esc(c.hire || '') +
      '"' +
      dis +
      '></label><label>계약 형태 <select class="inp" id="hr-ctype"' +
      dis +
      '><option value="">-</option>' +
      Object.keys(CTYPE)
        .map((k) => '<option value="' + k + '"' + (c.ctype === k ? ' selected' : '') + '>' + CTYPE[k] + '</option>')
        .join('') +
      '</select></label><label>계약 시작 <input class="inp" type="date" id="hr-cfrom" value="' +
      esc(c.cfrom || '') +
      '"' +
      dis +
      '></label><label>계약 끝 <input class="inp" type="date" id="hr-cto" value="' +
      esc(c.cto || '') +
      '"' +
      dis +
      '></label><label>근무 요일·시간 <input class="inp" id="hr-days" maxlength="60" value="' +
      esc(c.days || '') +
      '" placeholder="예) 화~토 11~20시"' +
      dis +
      '></label><label>보건증 만료 <input class="inp" type="date" id="hr-hc" value="' +
      esc(c.hcExp || '') +
      '"' +
      dis +
      '></label><label>생일 <input class="inp" type="date" id="hr-birth" value="' +
      esc(c.birth || '') +
      '"></label><label>비상 연락 (이름·관계) <input class="inp" id="hr-en" maxlength="30" value="' +
      esc([em.n, em.rel].filter(Boolean).join(' · ')) +
      '" placeholder="예) 김OO · 어머니"></label><label>비상 연락처 <input class="inp" id="hr-ep" maxlength="20" inputmode="tel" value="' +
      esc(em.p || '') +
      '"></label>' +
      (adm
        ? '<label>연차 조정 (일) <input class="inp" type="number" step="0.5" id="hr-al" value="' +
          esc(c.al || '') +
          '"></label>'
        : '') +
      '</div><div class="row"><span class="small muted">' +
      (adm ? '' : '생일·비상 연락만 직접 고쳐요. 나머지는 관리자가 적어요.') +
      '</span><span class="sp"></span><button class="btn" data-act="pphrsave" data-v="' +
      esc(email) +
      '">저장</button></div></div>';
    h += '<div class="card"><h3>연차</h3>' + leaveHTML(email, adm) + '</div>';
    if (adm)
      h +=
        '<div class="card"><h3>🔒 관리자 메모 <small class="muted">(본인에게 안 보여요)</small></h3><textarea class="inp" id="hr-memo" rows="3" maxlength="2000">' +
        esc(P.pmemo || '') +
        '</textarea><div class="row"><span class="sp"></span><button class="btn sm" data-act="ppmemo" data-v="' +
        esc(email) +
        '">저장</button></div></div>';
    /* 서류함 */
    h += '<div class="card"><h3>서류함</h3>';
    var D = P.pdocs || [];
    if (!D.length) h += '<p class="small muted" style="margin:0">올린 서류가 없어요.</p>';
    D.forEach(function (d) {
      var ex = d.exp ? ddiff(d.exp) : null;
      h +=
        '<div class="ppdoc"><a href="' +
        esc(d.u) +
        '" target="_blank" rel="noopener">' +
        ic('file') +
        ' <b>' +
        esc(d.k) +
        '</b> <span class="small muted">' +
        esc(d.n) +
        '</span></a>' +
        (d.exp
          ? '<b class="pill' +
            (ex < 0 ? ' bad' : ex <= 30 ? ' warn' : '') +
            '">' +
            (ex < 0 ? '만료' : '~' + md(d.exp)) +
            '</b>'
          : '') +
        '<span class="sp"></span>' +
        (adm || d.by === S.u.uid
          ? '<button class="btn sm ghost" data-act="ppdocdel" data-v="' +
            esc(d.id) +
            '" aria-label="지우기">' +
            ic('trash') +
            '</button>'
          : '') +
        '</div>';
    });
    h +=
      '<div class="row ppdocadd"><select class="inp" id="dc-k" aria-label="서류 종류">' +
      DOCK.map((k) => '<option>' + k + '</option>').join('') +
      '</select><input class="inp" type="date" id="dc-exp" aria-label="만료일 (선택)" title="만료일 (선택)"><label class="btn sm">' +
      ic('clip') +
      ' 파일 올리기<input type="file" id="dc-file" data-email="' +
      esc(email) +
      '" accept="image/*,application/pdf" hidden></label></div><p class="small muted" style="margin:0">본인과 관리자만 봐요 · 10MB 아래 · 만료일을 넣으면 30일 전부터 표시</p></div>';
  }
  if (on('cl')) h += clHTML(email);
  return h;
}
/* 입사·퇴사 체크리스트: 관리자가 양식으로 시작 · 직원은 입사 체크리스트만 체크 */
function clHTML(email) {
  var adm = hrAdm(),
    c = (P.cl || {})[email] || {},
    h = '<div class="card"><h3>입사·퇴사 체크리스트</h3>';
  [
    ['on', '입사'],
    ['off', '퇴사'],
  ].forEach(function (x) {
    var L = c[x[0]] || [];
    if (!L.length) {
      if (adm)
        h +=
          '<button class="btn sm ghost" data-act="ppclstart" data-v="' +
          esc(email + '|' + x[0]) +
          '">' +
          ic('plus') +
          ' ' +
          x[1] +
          ' 체크리스트 시작</button> ';
      return;
    }
    if (x[0] === 'off' && !adm) return;
    var done = L.filter((t) => t.done).length;
    h += '<p class="lbl">' + x[1] + ' ' + done + '/' + L.length + '</p>';
    L.forEach(function (t, i) {
      var can = adm || x[0] === 'on';
      h +=
        '<label class="ppli row"><input type="checkbox" data-act="ppclck" data-v="' +
        esc(email + '|' + x[0] + '|' + i) +
        '"' +
        (t.done ? ' checked' : '') +
        (can ? '' : ' disabled') +
        '> <span' +
        (t.done ? ' class="muted" style="text-decoration:line-through"' : '') +
        '>' +
        esc(t.t) +
        '</span></label>';
    });
  });
  if (!adm && !(c.on || []).length) h += '<p class="small muted" style="margin:0">아직 없어요.</p>';
  return h + '</div>';
}

/* ── 관리자 탭 → PEOPLE 설정 ── */
function peopleCfgHTML() {
  startPeople();
  var c = cfg();
  return (
    '<div class="page"><div class="card"><h3>👥 PEOPLE 기능 켜고 끄기</h3><p class="small muted" style="margin:0">끈 기능은 메뉴에서 사라져요. 적어 둔 기록은 그대로 남고, 다시 켜면 보여요.</p>' +
    FEAT.map(
      (f) =>
        '<label class="row ppsw"><input type="checkbox" data-act="ppfeat" data-v="' +
        f[0] +
        '"' +
        (on(f[0]) ? ' checked' : '') +
        '> ' +
        f[1] +
        '</label>',
    ).join('') +
    '</div><div class="card"><h3>OKR</h3><label class="row small">주기 <select class="inp" id="pc-unit">' +
    [
      ['q', '분기'],
      ['m', '월'],
      ['h', '반기'],
    ]
      .map((x) => '<option value="' + x[0] + '"' + (c.unit === x[0] ? ' selected' : '') + '>' + x[1] + '</option>')
      .join('') +
    '</select></label><label class="row small">체크인 알림 <select class="inp" id="pc-ckday">' +
    WD.map((d, i) => '<option value="' + i + '"' + (c.ckDay === i ? ' selected' : '') + '>' + d + '요일</option>').join(
      '',
    ) +
    '</select><input class="inp" type="time" id="pc-cktime" value="' +
    esc(c.ckTime) +
    '"></label><p class="small muted" style="margin:0">그 시각에 이번 주 체크인을 안 한 OKR 담당자에게 알림이 가요.</p></div>' +
    '<div class="card"><h3>근태</h3><label class="row small">출근 기준 <input class="inp" type="time" id="pc-in" value="' +
    esc(c.inT) +
    '"></label><label class="row small">퇴근 기준 <input class="inp" type="time" id="pc-out" value="' +
    esc(c.outT) +
    '"></label><p class="small muted" style="margin:0">기준보다 늦게 출근하면 지각, 퇴근 기준보다 30분 넘게 있으면 연장으로 표시해요.</p></div>' +
    '<div class="card"><h3>체크리스트 양식</h3><label>입사 (한 줄에 하나) <textarea class="inp" id="pc-on" rows="5">' +
    esc(c.onT.join('\n')) +
    '</textarea></label><label>퇴사 (한 줄에 하나) <textarea class="inp" id="pc-off" rows="4">' +
    esc(c.offT.join('\n')) +
    '</textarea></label><div class="row"><span class="sp"></span><button class="btn" data-act="ppcfgsave">저장</button></div></div></div>'
  );
}
function cfgSet(d) {
  return dref('people/cfg')
    .set(Object.assign(d, { by: S.u.uid, at: FV.serverTimestamp() }), { merge: true })
    .catch(fail);
}

/* ── 버튼 동작 ── */
function goView(v) {
  P.vm = P.vm || {};
  P.vm[P.mode] = v;
  P.f = P.ckf = P.open = P.evOpen = P.evf = P.evWho = P.ooOpen = P.ooNew = P.who = P.attWho = P.del = null;
  P.dId = P.evL = P.ooL = P.pL = null;
  stopDetail();
  S.tpane = 'conv';
  render();
  var pg = document.querySelector('.stmain');
  if (pg) pg.scrollTop = 0;
}
function two(id) {
  if (P.del === id) return true;
  P.del = id;
  render();
  setTimeout(function () {
    if (P.del === id) {
      P.del = null;
      render();
    }
  }, 3000);
  return false;
}
function peopleActs(a, b, id, v) {
  if (String(a).indexOf('pp') !== 0) return false;
  var g = (x) => document.getElementById(x);
  switch (a) {
    case 'pphome':
      P.mode = 'home';
      S.view = { k: 'people' };
      S.pane = 'conv';
      render();
      return true;
    case 'ppv':
      goView(v);
      return true;
    case 'pplvon': {
      /* 켜기는 두 번 눌러요 (휴무 신청이 바로 바뀌어요) · 끄기는 바로 */
      var lc = P.lvc || {};
      if (!lc.on && !P.lvAsk) {
        P.lvAsk = true;
        render();
        return true;
      }
      P.lvAsk = false;
      dref('leave/cfg')
        .set({ on: !lc.on, by: S.u.uid, at: Date.now() }, { merge: true })
        .then(() => toast(lc.on ? '연차·월차 관리를 껐어요' : '연차·월차 관리를 켰어요'), fail);
      return true;
    }
    case 'ppcyc': {
      var c = +v === 0 ? cycOf(today(), cfg().unit) : cycShift(curCyc(), +v);
      P.cyc = c.id;
      render();
      return true;
    }
    case 'ppokrnew':
      P.vm = P.vm || {};
      P.vm.board = P.vm.board === 'tree' && v !== 'me' ? 'tree' : v === 'me' ? 'okr' : 'tree';
      P.f = {
        lv: isAdmin() ? v : 'me',
        owner: S.email,
        team: v === 'team' ? myTeams()[0] || '' : '',
        cyc: curCyc().id,
        title: '',
        parent: '',
        krs: [newKr(), newKr()],
      };
      P.open = null;
      render();
      return true;
    case 'ppokred': {
      var o = okr(v);
      if (!o) return true;
      P.f = JSON.parse(JSON.stringify(o));
      P.f.krs = P.f.krs || [];
      render();
      return true;
    }
    case 'ppkradd':
      readForm();
      P.f.krs.push(newKr());
      render();
      return true;
    case 'ppkrdel':
      readForm();
      P.f.krs.splice(+v, 1);
      render();
      return true;
    case 'ppokrsave':
      okrSave();
      return true;
    case 'ppfcancel':
      P.f = P.ckf = P.evf = P.ooNew = null;
      render();
      return true;
    case 'pppp': {
      readForm();
      var pl = (P.f.pp = P.f.pp || []),
        pi = pl.indexOf(v);
      pi >= 0 ? pl.splice(pi, 1) : pl.length < 20 && pl.push(v);
      render();
      return true;
    }
    case 'pplogall':
      P.dlogAll = true;
      render();
      return true;
    case 'ppdkr':
      P.dkr = v;
      render();
      return true;
    case 'ppdf':
      P.df = v;
      render();
      return true;
    case 'ppopen':
      P.open = v;
      render();
      return true;
    case 'ppclose':
      P.open = null;
      P.dId = null;
      stopDetail();
      render();
      return true;
    case 'ppproj':
      import('./conv.js').then(function (m) {
        S.tab = 'home';
        m.openConv({ k: 'c', id: v, tab: 'task' });
      });
      return true;
    case 'ppck':
      P.ckf = v;
      render();
      return true;
    case 'ppconf':
      b.parentNode.querySelectorAll('.ppconf').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      return true;
    case 'ppcksave':
      ckSave(v);
      return true;
    case 'ppdone': {
      var sc = g('pp-score') && g('pp-score').value;
      var o2 = okr(v);
      dref('okr/' + v)
        .update({
          st: 'closed',
          score: sc === '' || sc == null ? Math.round(okrProg(o2) * 10) / 10 : Math.max(0, Math.min(1, +sc)),
          retro: {
            good: (g('pp-rg').value || '').trim().slice(0, 500),
            bad: (g('pp-rb').value || '').trim().slice(0, 500),
            next: (g('pp-rn').value || '').trim().slice(0, 500),
          },
        })
        .then(function () {
          toast('마감했어요');
          okrLog(
            v,
            'close',
            '점수 ' + (sc === '' || sc == null ? (Math.round(okrProg(o2) * 10) / 10).toFixed(1) : (+sc).toFixed(1)),
          );
        }, fail);
      return true;
    }
    case 'ppreopen':
      dref('okr/' + v)
        .update({ st: 'on' })
        .then(() => okrLog(v, 'reopen', '마감을 풀었어요'), fail);
      return true;
    case 'ppokrdel':
      if (!two(v)) return true;
      dref('okr/' + v)
        .delete()
        .then(function () {
          P.open = null;
          P.del = null;
          toast('지웠어요');
          render();
        }, fail);
      return true;
    case 'ppcheer': {
      var ref = dref('okr/' + v + '/cm/cheer_' + S.u.uid),
        mine = (P.dcm || []).some((x) => x.emo && x.uid === S.u.uid);
      (mine ? ref.delete() : ref.set({ uid: S.u.uid, emo: '👏', text: '', at: FV.serverTimestamp() })).catch(fail);
      return true;
    }
    case 'ppcm': {
      var t = (g('pp-cm').value || '').trim();
      if (!t) return true;
      dcol('okr/' + v + '/cm')
        .doc()
        .set({ uid: S.u.uid, text: t.slice(0, 300), emo: '', at: FV.serverTimestamp() })
        .catch(fail);
      g('pp-cm').value = '';
      return true;
    }
    case 'ppcmdel': {
      var p2 = v.split('|');
      dref('okr/' + p2[0] + '/cm/' + p2[1])
        .delete()
        .catch(fail);
      return true;
    }
    /* 평가 */
    case 'ppevnew':
      P.evf = { name: '', from: today(), to: addD(today(), 14), items: EVDEF };
      render();
      return true;
    case 'ppeved':
      P.evf = JSON.parse(JSON.stringify((P.evc || []).filter((x) => x.id === v)[0] || {}));
      render();
      return true;
    case 'ppevsave':
      evSave();
      return true;
    case 'ppevopen':
      P.evOpen = v;
      P.evWho = null;
      render();
      return true;
    case 'ppevback':
      P.evOpen = P.evWho = P.evL = null;
      stopDetail();
      render();
      return true;
    case 'ppevst':
      dref('evc/' + P.evOpen)
        .update({ st: v })
        .catch(fail);
      return true;
    case 'ppevwho':
      P.evWho = v || null;
      render();
      return true;
    case 'ppscore':
      b.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      return true;
    case 'ppevssave': {
      var a1 = {};
      document.querySelectorAll('.ppevi').forEach(function (el) {
        var x = el.querySelector('button[aria-pressed="true"]');
        if (x) a1[el.getAttribute('data-l')] = +x.getAttribute('data-v');
      });
      dref('evc/' + v + '/self/' + S.email)
        .set({ a: a1, note: (g('ev-snote').value || '').trim().slice(0, 1000), at: FV.serverTimestamp() })
        .then(() => toast('저장했어요'), fail);
      return true;
    }
    case 'ppevmsave':
      dref('evc/' + P.evOpen + '/mgr/' + v)
        .set({
          a: scoresOf('ev-mgr'),
          note: (g('ev-mnote').value || '').trim().slice(0, 1000),
          meet: g('ev-meet').value || '',
          shared: !!g('ev-shared').checked,
          at: FV.serverTimestamp(),
        })
        .then(() => toast('저장했어요'), fail);
      return true;
    /* 1:1 */
    case 'ppoonew':
      P.ooNew = true;
      render();
      return true;
    case 'ppoosave': {
      var who = g('oo-who').value,
        dt = g('oo-date').value;
      if (!who || !dt) return true;
      var r = dcol('oo').doc();
      r.set({ email: who, date: dt, agenda: [], note: '', todo: [], by: S.u.uid, at: FV.serverTimestamp() }).then(
        function () {
          P.ooNew = null;
          P.ooOpen = r.id;
          render();
        },
        fail,
      );
      return true;
    }
    case 'ppooopen':
      P.ooOpen = v;
      render();
      return true;
    case 'ppooback':
      P.ooOpen = P.ooL = null;
      stopDetail();
      render();
      return true;
    case 'ppoodel':
      if (!two(v)) return true;
      dref('oo/' + v)
        .delete()
        .then(function () {
          P.ooOpen = P.del = null;
          render();
        }, fail);
      return true;
    case 'ppagadd': {
      var t2 = (g('oo-ag').value || '').trim();
      if (t2) ooUp({ agenda: FV.arrayUnion({ t: t2.slice(0, 200), by: S.email }) });
      return true;
    }
    case 'ppagdel':
    case 'pptddel':
    case 'pptdck': {
      var o3 = (P.oo || []).filter((x) => x.id === P.ooOpen)[0];
      if (!o3) return true;
      var key = a === 'ppagdel' ? 'agenda' : 'todo',
        L = (o3[key] || []).slice();
      if (a === 'pptdck') L[+v] = Object.assign({}, L[+v], { done: !!b.checked });
      else L.splice(+v, 1);
      ooUp({ [key]: L });
      return true;
    }
    case 'pptdadd': {
      var t3 = (g('oo-td').value || '').trim();
      if (t3) ooUp({ todo: FV.arrayUnion({ t: t3.slice(0, 200), done: false }) });
      return true;
    }
    case 'ppoonote':
      ooUp({ note: (g('oo-note').value || '').slice(0, 3000) }).then(() => toast('저장했어요'));
      return true;
    case 'ppoopx':
      dref('oo/' + P.ooOpen + '/px/m')
        .set({ memo: (g('oo-px').value || '').slice(0, 3000) })
        .then(() => toast('저장했어요'), fail);
      return true;
    /* 칭찬 */
    case 'ppkf':
      P.kf = v;
      render();
      return true;
    case 'ppkudo': {
      var to = g('kd-to').value,
        tx = (g('kd-text').value || '').trim();
      if (!to || !tx) return (toast('받는 사람과 내용을 적어 주세요'), true);
      /* 두 번 눌러도 한 번만 (검수 C5): 글을 먼저 비우고, 실패하면 되돌려요 */
      g('kd-text').value = '';
      dcol('kudo')
        .doc()
        .set({ from: S.u.uid, to: to, text: tx.slice(0, 300), at: FV.serverTimestamp() })
        .then(
          function () {
            toast('👏 칭찬을 보냈어요');
          },
          function (e) {
            if (g('kd-text')) g('kd-text').value = tx;
            fail(e);
          },
        );
      return true;
    }
    case 'ppkddel':
      dref('kudo/' + v)
        .delete()
        .catch(fail);
      return true;
    /* 근태 */
    case 'ppin':
      dref('att/' + S.email + '_' + today())
        .set({ email: S.email, date: today(), in: FV.serverTimestamp(), by: S.u.uid })
        .then(() => toast('출근했어요 · 오늘도 화이팅'), fail);
      return true;
    case 'ppout':
      dref('att/' + S.email + '_' + today())
        .update({ out: FV.serverTimestamp() })
        .then(() => toast('퇴근했어요 · 수고했어요'), fail);
      return true;
    case 'ppym': {
      var p3 = ymNow().split('-'),
        d = new Date(+p3[0], +p3[1] - 1 + +v, 1);
      P.ym = d.getFullYear() + '-' + pad(d.getMonth() + 1);
      render();
      return true;
    }
    case 'ppattwho':
      P.attWho = v || null;
      render();
      return true;
    case 'ppcsv':
      attCsv();
      return true;
    /* 직원 카드 */
    case 'ppwho':
      P.who = v || null;
      P.pL = null;
      stopDetail();
      render();
      return true;
    case 'pphrsave':
      hrSave(v);
      return true;
    case 'ppmemo':
      dref('hrx/' + v)
        .set({ memo: (g('hr-memo').value || '').slice(0, 2000) })
        .then(() => toast('저장했어요'), fail);
      return true;
    case 'ppdocdel': {
      var dd = (P.pdocs || []).filter((x) => x.id === v)[0];
      if (!dd) return true;
      if (!two(v)) return true;
      dref('hr/' + P.pL + '/docs/' + v)
        .delete()
        .then(function () {
          P.del = null;
          if (dd.p) stor.ref(dd.p).delete().catch(noop);
        }, fail);
      return true;
    }
    case 'ppclstart': {
      var q = v.split('|'),
        tpl = q[1] === 'on' ? cfg().onT : cfg().offT;
      dref('cl/' + q[0])
        .set({ [q[1]]: tpl.map((t) => ({ t: t, done: false })) }, { merge: true })
        .catch(fail);
      return true;
    }
    case 'ppclck': {
      var w = v.split('|'),
        cur = ((P.cl || {})[w[0]] || {})[w[1]] || [],
        nx = cur.slice();
      nx[+w[2]] = Object.assign({}, nx[+w[2]], { done: !!b.checked });
      dref('cl/' + w[0])
        .update({ [w[1]]: nx })
        .catch(fail);
      return true;
    }
    /* 관리자 설정 */
    case 'ppfeat': {
      var off = Object.assign({}, cfg().off);
      if (b.checked) delete off[v];
      else off[v] = true;
      cfgSet({ off: off });
      return true;
    }
    case 'ppcfgsave': {
      var lines = (x) =>
        (g(x).value || '')
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 30)
          .map((s) => s.slice(0, 60));
      cfgSet({
        unit: g('pc-unit').value,
        ckDay: +g('pc-ckday').value,
        ckTime: g('pc-cktime').value || '17:00',
        inT: g('pc-in').value || '11:00',
        outT: g('pc-out').value || '20:00',
        onT: lines('pc-on'),
        offT: lines('pc-off'),
      }).then(() => toast('저장했어요'));
      return true;
    }
  }
  return false;
}
function hrSave(email) {
  var g = (x) => (document.getElementById(x) || {}).value || '';
  var en = g('hr-en').split('·'),
    emerg = {
      n: (en[0] || '').trim().slice(0, 20),
      rel: (en[1] || '').trim().slice(0, 10),
      p: g('hr-ep').trim().slice(0, 20),
    };
  var d = { birth: g('hr-birth'), emerg: emerg };
  if (hrAdm())
    Object.assign(d, {
      hire: g('hr-hire'),
      ctype: g('hr-ctype'),
      cfrom: g('hr-cfrom'),
      cto: g('hr-cto'),
      days: g('hr-days').trim().slice(0, 60),
      hcExp: g('hr-hc'),
      al: g('hr-al') === '' ? 0 : +g('hr-al'),
    });
  dref('hr/' + email)
    .set(d, { merge: true })
    .then(() => toast('저장했어요'), fail);
}
/* 서류 올리기 (hr/{email}/{파일}) · 본인과 관리자만 */
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t || t.id !== 'dc-file' || !t.files || !t.files[0]) return;
  var file = t.files[0],
    email = t.getAttribute('data-email');
  if (file.size > 10 * 1024 * 1024) return toast('10MB 아래 파일만 올려요');
  var k = (document.getElementById('dc-k') || {}).value || '기타',
    exp = (document.getElementById('dc-exp') || {}).value || '',
    p = 'hr/' + email + '/' + Date.now().toString(36) + '_' + file.name.replace(/[^\w.가-힣-]/g, '_').slice(-60),
    ref = stor.ref(p);
  toast('올리는 중…');
  ref
    .put(file, { contentType: file.type || 'application/octet-stream' })
    .then(() => ref.getDownloadURL())
    .then(function (u) {
      var d = { k: k, n: file.name.slice(0, 100), p: p, u: u, exp: exp, by: S.u.uid, at: FV.serverTimestamp() };
      var bt = db.batch();
      bt.set(dcol('hr/' + email + '/docs').doc(), d);
      if (k === '보건증' && exp && hrAdm()) bt.set(dref('hr/' + email), { hcExp: exp }, { merge: true });
      return bt.commit();
    })
    .then(() => toast('올렸어요'), fail);
  t.value = '';
});
/* 연차·월차 관리: 칸을 바꾸면 바로 저장 (원제님 2026-12-14) */
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t || !t.getAttribute || !isAdmin()) return;
  var k = t.getAttribute('data-lvc');
  if (k) {
    var n = k === 't' ? t.value : t.value === '' ? DEF[k] : Math.max(0, +t.value || 0);
    dref('leave/cfg')
      .set({ [k]: n, by: S.u.uid, at: Date.now() }, { merge: true })
      .then(() => toast('저장했어요'), fail);
    return;
  }
  var f = t.getAttribute('data-lv'),
    e = t.getAttribute('data-email');
  if (!f || !e) return;
  var o = {};
  if (f === 'no') o.no = !t.checked;
  else if (f === 't') o.t = t.value;
  else if (f === 'adj')
    o.adj = { [t.getAttribute('data-k') || today().slice(0, 4)]: t.value === '' ? 0 : +t.value || 0 };
  else o[f] = t.value === '' ? null : Math.max(0, +t.value || 0);
  dref('hr/' + e)
    .set({ lv: o }, { merge: true })
    .then(() => toast('저장했어요'), fail);
});
/* 관리자 근태 시각 고치기: 입력칸을 바꾸면 바로 */
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t || !t.getAttribute || !t.getAttribute('data-att') || !hrAdm()) return;
  var id = t.getAttribute('data-att'),
    a = (P.att || []).filter((x) => x.id === id)[0];
  if (!a) return;
  var p = a.date.split('-'),
    hm = (t.value || '').split(':'),
    v = t.value ? new Date(+p[0], +p[1] - 1, +p[2], +hm[0], +hm[1]).getTime() : null;
  dref('att/' + id)
    .update({ [t.getAttribute('data-k')]: v ? firebase.firestore.Timestamp.fromMillis(v) : FV.delete(), fix: S.u.uid })
    .then(() => toast('고쳤어요'), fail);
});
export { ppPage, peopleHomeHTML, peopleActs, peopleCfgHTML, startPeople, ckDue };
/* OKR 만들기 '단계'를 바꾸면 그 단계 칸(팀·담당·위 목표)이 바로 바뀌게 */
document.addEventListener('change', function (ev) {
  if (!ev.target || ev.target.id !== 'pf-lv' || !P.f) return;
  readForm();
  if (P.f.lv === 'me') P.f.owner = S.email;
  if (P.f.lv === 'team' && !P.f.team) P.f.team = myTeams()[0] || '';
  render();
});
