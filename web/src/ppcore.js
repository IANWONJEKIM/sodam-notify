/* 👥 PEOPLE 공통 (검수 3단계 2026-12-20, peopletab.js 에서 나눔): 상태 P · 설정 · 데이터 구독 · 날짜·주기 · OKR 계산 · 공용 도우미 */
import { S, UN, isAdmin, sname } from './state.js';
import { esc, toast, errMsg, pad, dk, pk, today, addD, md, msOf } from './util.js';
import { dref, dcol } from './store.js';
import { needSales, salesDays, salesReady } from './salesdb.js';
import { firebase } from './firebase.js';
import { render } from './redraw.js';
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
function wkOf(k) {
  var d = pk(k),
    w = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - w);
  return dk(d);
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

function hrAdm() {
  return isAdmin() && P.mode === 'admin';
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
export {
  P,
  on,
  cycOf,
  cfg,
  wkOf,
  okrsOf,
  startPeople,
  okr,
  hrAdm,
  FEAT,
  FV,
  fail,
  stopDetail,
  cycShift,
  curCyc,
  myTeams,
  okrProg,
  noop,
  lastCk,
  loadSales,
  cycBar,
  LV,
  CONF,
  bar,
  cycName,
  krProg,
  fmtV,
  krVal,
  canEdit,
  DU,
  soon,
  snap,
  teams,
  staffList,
  KK,
  AUTO,
  CTYPE,
  DOCK,
};
