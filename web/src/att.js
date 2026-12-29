/* 🕘 출퇴근 (원제님 2026-12-20, 시프티 참고) — 홈 → 👥 PEOPLE → 내 근태 (직원) · 관리자 탭 → 인력 관리 → 근태 (관리자)
   계산은 functions/attrules.js 한 곳 (서버 attPunch·누락 알림과 같음 · 테스트 tests/att.test.js)
   - 그날 내 근무 = 근무 배치 + 근무 종류 시간(cal/cfg.types) → 지각(유예 분 넘게 늦게) · 조퇴(끝보다 일찍) · 누락(지난 근무일에 기록 없음)
   - GPS 확인(people/cfg.geo {on, lat, lng, r}): 켜면 매장 반경 안에서만 찍혀요 · 출근·퇴근은 늘 서버 attPunch 로 (GPS 를 켜면 보안 규칙이 직접 쓰기도 막아요)
     처음 한 번 위치 확인 동의(이 기기 localStorage sodam_geook) · 좌표는 저장하지 않고 거리(m)만
   - 고치기 요청 attfix/{id} {email, date, in, out('HH:MM'|''), why, st wait|ok|no, by, at, dec, decAt, decMemo}
     → 관리자가 승인하면 그 날 기록(att)을 고쳐요(fix 표시) · 알림은 서버 onAttFix·onAttFixDecided
   데이터: att/{email}_{날짜} {email, date, in, out, dIn, dOut(거리 m), fix, by} · people/cfg {grace, amT, pmT, geo} */
import { held, hold } from './once.js';
import { S, isAdmin } from './state.js';
import { esc, toast, errMsg, pad, today, addD, md, msOf, mEnd } from './util.js';
import { dref, dcol } from './store.js';
import { firebase, fns } from './firebase.js';
import { render } from './redraw.js';
import { onDayOf } from '../../functions/calrules.js';
import { DEF, hmToMs, outToMs } from '../../functions/attrules.js';
import {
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
} from './attcore.js';
import { admHTML, attCsv } from './attadm.js';

var FV = firebase.firestore.FieldValue;
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
function watchSh(ym) {
  if (MUN[ym]) return;
  MUN[ym] = 1;
  hearAtt('att:shifts:' + ym, dref('shifts/' + ym), function (d) {
    A.sh = A.sh || {};
    A.sh[ym] = (d.exists && d.data().d) || {};
  });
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
/* 근무일인데 종일 휴무가 승인된 날 */
function offFull(e, k) {
  var c = crewOf(e, k),
    o = c && offOf(c, k);
  return !!(o && !o.kind && onDayOf(c, (dayA(k).a || {})[c.id], k));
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
  unset: '관리자가 매장 위치를 아직 설정하지 않았어요',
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
function attHTML(adm, pc) {
  startAtt(isAdmin()); /* 관리자는 처음부터 모두 들어요 (직원 화면을 먼저 열어도) */
  if (!ready()) return '<p class="muted stempty">불러오는 중…</p>';
  var c0 = ac(pc);
  return adm ? admHTML(c0) : meHTML(c0);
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
          pcSet({ geo: g3 }).then(() =>
            toast('매장 위치를 설정했어요 · 오차 약 ' + Math.round(p.coords.accuracy) + 'm'),
          );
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
export { attHTML, attActs, attReset, attWaitN, attTodayHTML, attMonth };
