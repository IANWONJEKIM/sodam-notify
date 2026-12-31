/* 🙂 나 — 나만의 대시보드 (원제님 2026-12-24)
   위 칩 [오늘 | To Do List | 내 평가 | 1:1 면담 | 칭찬 카드 | 근태 관리 | 내 정보·서류] — 예전 사이드바 To Do List·PEOPLE 을 여기로 합쳤어요
   - 오늘 = 내 근무·출근 버튼·오늘 일정 → 해야 하는 일(급한 순) → 나의 현황 → 내가 한 일(이번 주·이번 달, 자동)
   - 해야 하는 일 = 답 안 한 멘션 · 내 할 일 · 담당 업무 · OKR 체크인 · 자기 평가 · (발주 담당) 발주 요청
   - 급한 순·답한 멘션 계산 = functions/merules.js (테스트 tests/me.test.js)
   보는 사람은 본인뿐: 새로 만들어 두는 기록이 없고 이미 있는 내 기록을 모아서 보여 주기만 해요
   멘션 '처리함' = users/{uid}/priv/mens {from(ms), d{활동 id: ms}} 본인만 · 답글·같은 대화의 글·반응·✓ 로 처리
   읽기를 아끼려고 내 것만 골라 들어요(구독 열쇠 'me:…') · 한 일은 이 화면을 열 때 한 번(10분 동안 그대로) */
import { onActs } from './acts.js';
import { S, UN, chan, dm, dmName, nameOf, joined } from './state.js';
import { esc, today, addD, ms, msOf, toast, errMsg, WD, pk } from './util.js';
import { db } from './firebase.js';
import { dref, dcol } from './store.js';
import { listen, unlistenAll } from './listen.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { cntHTML } from './unread.js';
import { on as featOn, featCfg } from './feat.js';
import { stopConv } from './conv.js';
import { mark, popStyle } from './motion.js';
import { badgeN, orderer } from './badges.js';
import { attTodayHTML, attMonth } from './att.js';
import { P, cfg, cycOf, wkOf, okrProg, loadSales, startPeople } from './ppcore.js';
import { ppPage, homeMenu, homeGo } from './peopletab.js';
import { pjList } from './calcore.js';
import { stockGo } from './stock.js';
import { lvOn, lvType, lvBal } from '../../functions/leaverules.js';
import { sortDue, dueLbl, openMens, periodFrom } from '../../functions/merules.js';
import { locLb } from '../../functions/vmdrules.js';
import { boardGo } from './boardcore.js';
import { todoHTML } from './pjhome.js';

var M = {},
  SUB = {},
  ON = false,
  T = 0,
  LASTN = '';
function mineOpen() {
  return !!(S.view && S.view.k === 'mine');
}
/* 나 페이지이거나, 홈 목록의 숫자가 바뀌었을 때만 다시 그려요 */
function soon() {
  clearTimeout(T);
  T = setTimeout(function () {
    if (!S.u) return;
    if (mineOpen() && S.tab === 'home') return render();
    if (S.tab !== 'home') return;
    var L = dueRows();
    if (sig(L) !== LASTN) render();
  }, 60);
}
function sig(L) {
  var n = urgent(L);
  return n + '|' + (L[0] ? L[0].t : '');
}
function sub(k, q, fn) {
  /* 권한이 바뀌어 끊긴 구독은 1분 뒤 다시 (예: 프로젝트에 다시 초대됨) */
  if (SUB[k] === true || (SUB[k] && Date.now() - SUB[k] < 60000)) return;
  SUB[k] = true;
  listen(
    'me:' + k,
    q,
    function (s) {
      fn(s);
      soon();
    },
    function () {
      SUB[k] = Date.now();
    },
  );
}
function rows(s) {
  return s.docs.map(function (d) {
    return Object.assign({}, d.data({ serverTimestamps: 'estimate' }), { id: d.id });
  });
}
function begin() {
  if (ON) return;
  ON = true;
  UN.push(function () {
    unlistenAll('me:');
    clearTimeout(T);
    M = {};
    SUB = {};
    ON = false;
    LASTN = '';
  });
}
/* 숫자에 필요한 것 (홈 목록이 보일 때) */
function startMe() {
  begin();
  var me = db.collection('users').doc(S.u.uid);
  sub('todo', me.collection('todo'), (s) => (M.todo = rows(s)));
  sub('mens', me.collection('priv').doc('mens'), function (d) {
    M.mens = d.data() || {};
    /* 처음 쓰는 날: 하루 전부터의 멘션만 (예전에 이미 답한 것이 쏟아지지 않게) */
    if (!M.mens.from && !d.metadata.fromCache) {
      M.mens.from = Date.now() - 864e5;
      me.collection('priv')
        .doc('mens')
        .set({ from: M.mens.from }, { merge: true })
        .catch(function () {});
    }
  });
  /* 최근 활동 60개가 반응 등으로 가득 차면 며칠 전 멘션이 밀려나요 → 그때만 7일 치를 따로 */
  if (S.acts.length >= 60 && ms(S.acts[S.acts.length - 1].at) > Date.now() - 7 * 864e5)
    sub('acts', me.collection('act').where('at', '>=', new Date(Date.now() - 7 * 864e5)), (s) => (M.acts = rows(s)));
  if (featOn('proj'))
    pjList().forEach(function (c) {
      sub(
        'pj:' + c.id,
        db.collection('channels').doc(c.id).collection('tasks').where('who', 'array-contains', S.email),
        function (s) {
          M.tk = M.tk || {};
          M.tk[c.id] = rows(s);
        },
      );
    });
  if (featOn('okr')) {
    sub('okr', dcol('okr').where('owner', '==', S.email), (s) => (M.okr = rows(s)));
    if (featOn('ck')) {
      var wk = wkOf(today());
      sub('ck:' + wk, dcol('okrck').where('owner', '==', S.email).where('wk', '==', wk), function (s) {
        M.ck = { wk: wk, L: rows(s) };
      });
    }
  }
  if (featOn('eval')) {
    /* 평가가 오면 바로 이어서 들어요 (다시 그려질 때까지 기다리면 숫자가 늦게 떴어요) */
    sub('evc', dcol('evc').where('st', '==', 'self'), function (s) {
      M.evc = rows(s);
      M.evc.forEach(function (e) {
        sub('self:' + e.id, dref('evc/' + e.id + '/self/' + S.email), function (d) {
          M.self = M.self || {};
          M.self[e.id] = d.exists;
        });
      });
    });
  }
}
/* 나 페이지를 열었을 때만 필요한 것 */
function startFull() {
  var me = db.collection('users').doc(S.u.uid);
  if (featOn('cal')) {
    sub('ev', dref('cal/events'), (d) => (M.ev = (d.data() || {}).list || []));
    sub('gc', me.collection('priv').doc('gcalev'), (d) => (M.gc = (d.data() || {}).list || []));
  }
  sub('mycal', me.collection('cal'), (s) => (M.cal = rows(s)));
  if (featOn('leave')) {
    sub('lvc', dref('leave/cfg'), (d) => (M.lvc = d.data() || {}));
    sub('hr', dref('hr/' + S.email), (d) => (M.hr = d.data() || {}));
    sub('off', dcol('offreq').where('email', '==', S.email), (s) => (M.off = rows(s)));
  }
  if (featOn('kudo')) sub('kudo', dcol('kudo').where('to', '==', S.email), (s) => (M.kudo = rows(s)));
  if (featOn('kudo')) sub('kudos', dcol('kudo').where('tos', 'array-contains', S.email), (s) => (M.kudos = rows(s)));
  loadDone();
}
/* 내가 한 일: 검수·진열 기록은 이번 주·이번 달 시작일부터만 한 번 읽어요 */
function loadDone() {
  if (M.dn && (M.dn.busy || Date.now() - M.dn.at < 6e5)) return;
  var t = today(),
    f = [periodFrom(t, 'w'), periodFrom(t, 'm')].sort()[0],
    old = M.dn || {},
    d = (M.dn = { busy: true, at: Date.now(), po: old.po, dp: old.dp, gal: old.gal }),
    J = [];
  if (featOn('rcv'))
    J.push(
      dcol('po')
        .where('chkAt', '>=', pk(f).getTime())
        .get()
        .then((s) => (d.po = rows(s).filter((x) => x.chkBy === S.u.uid))),
    );
  if (featOn('vmd'))
    J.push(
      dcol('dplog')
        .where('date', '>=', f)
        .get()
        .then((s) => (d.dp = rows(s).filter((x) => x.by === S.u.uid && (x.v !== 4 || (x.ch || []).length)))),
      dcol('gal')
        .where('date', '>=', f)
        .get()
        .then((s) => (d.gal = rows(s).filter((x) => x.by === S.u.uid))),
    );
  Promise.all(J.map((p) => p.catch(function () {}))).then(function () {
    d.busy = false;
    if (M.dn === d) soon();
  });
}

/* ── 해야 하는 일 ── */
function mensOpen() {
  if (!M.mens) return [];
  return openMens(
    (M.acts || S.acts)
      .map((a) => ({ id: a.id, t: a.t, k: a.k, cid: a.cid, mid: a.mid, rid: a.rid, at: ms(a.at), a: a }))
      .filter((a) => (a.k === 'c' ? joined(chan(a.cid)) : dm(a.cid))),
    M.mens,
    (S.threads || []).map((t) => ({ cid: t.cid, mid: t.mid, at: ms(t.at) })),
    Date.now(),
  ).map((x) => x.a);
}
function myTasks() {
  var L = [];
  if (featOn('proj')) pjList().forEach((c) => ((M.tk || {})[c.id] || []).forEach((t) => L.push({ t: t, c: c })));
  return L;
}
function ckLeft() {
  if (!featOn('okr') || !featOn('ck') || !M.okr || !M.ck || M.ck.wk !== wkOf(today())) return 0;
  var cyc = cycOf(today(), cfg().unit).id;
  return M.okr.filter((o) => o.cyc === cyc && o.st !== 'closed' && !M.ck.L.some((k) => k.okr === o.id)).length;
}
function dueRows() {
  var t = today(),
    L = [];
  mensOpen().forEach(function (a) {
    var o = a.k === 'c' ? chan(a.cid) : dm(a.cid);
    L.push({
      id: 'men:' + a.id,
      ic: '💬',
      now: true,
      at: ms(a.at),
      t: nameOf(a.from) + '님이 멘션 · ' + String(a.text || '사진').replace(/\s+/g, ' '),
      s: a.k === 'c' ? '# ' + o.name : dmName(o),
      act: 'gomsg',
      v: [a.k, a.cid, a.mid, a.rid || ''].join('/'),
      ck: 'memen',
      cv: a.id,
    });
  });
  (M.todo || []).forEach(function (x) {
    if (!x.done)
      L.push({
        id: 'td:' + x.id,
        ic: '✅',
        due: x.due || '',
        tm: x.dueT || '',
        t: x.title,
        s: '',
        act: 'mego',
        v: 'todo',
        ck: 'metd',
        cv: x.id,
      });
  });
  myTasks().forEach(function (x) {
    if (x.t.st === 'done' || x.t.st === 'hold') return;
    L.push({
      id: 'tk:' + x.t.id,
      ic: '▦',
      due: x.t.due || '',
      t: x.t.title,
      s: x.c.name,
      act: 'gotask',
      v: x.c.id + '/' + x.t.id,
    });
  });
  var ck = ckLeft();
  if (ck)
    L.push({
      id: 'ck',
      ic: '🎯',
      due: addD(wkOf(t), (cfg().ckDay + 6) % 7),
      t: 'OKR 주간 체크인 ' + ck + '개',
      s: '',
      act: 'mego',
      v: 'okr',
    });
  if (featOn('eval'))
    (M.evc || []).forEach(function (e) {
      if ((M.self || {})[e.id] === false)
        L.push({ id: 'ev:' + e.id, ic: '📝', due: e.to || '', t: '자기 평가 쓰기', s: e.name, act: 'mego', v: 'eval' });
    });
  var rq = featOn('order') && orderer() ? badgeN().req : 0;
  if (rq) L.push({ id: 'req', ic: '🛒', now: true, t: '발주 요청 ' + rq + '건', s: '미발주', act: 'mego', v: 'order' });
  return sortDue(L, t);
}
/* 오늘 할 일 = 지났거나 오늘까지이거나 바로 답할 것 */
function urgent(L) {
  return L.filter((x) => x.r <= 1).length;
}
function dueHTML() {
  var L = dueRows(),
    N = M.all ? 200 : 7;
  LASTN = sig(L);
  if (!M.todo) return '<p class="small muted mee">불러오는 중…</p>';
  if (!L.length) return '<p class="small muted mee">모든 할 일을 완료했어요</p>';
  return (
    L.slice(0, N)
      .map(function (x) {
        var d = x.now ? '' : dueLbl(x.due, today());
        return (
          '<div class="mer">' +
          (x.ck
            ? '<button class="mebx' +
              popStyle(x.id) +
              '" data-act="' +
              x.ck +
              '" data-v="' +
              esc(x.cv) +
              '" role="checkbox" aria-checked="false" aria-label="완료: ' +
              esc(x.t) +
              '">' +
              ic('check') +
              '</button>'
            : '<span class="mei" aria-hidden="true">' + x.ic + '</span>') +
          '<button class="meg" data-act="' +
          x.act +
          '" data-v="' +
          esc(x.v) +
          '"><b>' +
          esc(x.t) +
          '</b>' +
          (x.s ? '<small class="muted">' + esc(x.s) + '</small>' : '') +
          (d ? '<i class="med' + (x.r === 0 ? ' late' : x.r === 1 ? ' now' : '') + '">' + d + '</i>' : '') +
          '</button></div>'
        );
      })
      .join('') +
    (L.length > N
      ? '<button class="btn sm ghost meall" data-act="meall">' + (L.length - N) + '개 더 보기</button>'
      : M.all && L.length > 7
        ? '<button class="btn sm ghost meall" data-act="meall">접기</button>'
        : '')
  );
}
/* ── 오늘 ── */
function todayLines() {
  var t = today(),
    has = (e) => e.s <= t && (e.e || e.s) >= t,
    L = [];
  if (featOn('cal')) {
    (M.ev || []).filter(has).forEach((e) => L.push({ t1: e.s === t ? e.t1 : '', n: e.title, w: '매장' }));
    (M.gc || []).filter(has).forEach((e) => L.push({ t1: e.s === t ? e.t1 : '', n: e.title, w: '구글' }));
  }
  (M.cal || []).filter(has).forEach((e) => L.push({ t1: e.s === t ? e.t1 : '', n: e.title, w: '나' }));
  return L.sort((a, b) => String(a.t1 || '').localeCompare(String(b.t1 || '')));
}
function todayHTML() {
  if (!featOn('cal')) return '';
  var L = todayLines();
  return (
    '<section class="mes">' +
    attTodayHTML(featCfg(), featOn('att')) +
    (L.length
      ? '<button class="mesch" data-act="cal">' +
        L.map(
          (x) =>
            '<span><b>' +
            esc(x.t1 ? String(x.t1).padStart(5, '0') : '하루') +
            '</b>' +
            esc(x.n) +
            '<small class="muted">' +
            x.w +
            '</small></span>',
        ).join('') +
        '</button>'
      : '<p class="small muted mee0">오늘 일정이 없어요</p>') +
    '</section>'
  );
}
/* ── 나의 현황 ── */
function tile(k, v, u, act, val) {
  return (
    '<button class="btile" data-act="' +
    act +
    '"' +
    (val ? ' data-v="' + val + '"' : '') +
    '><span class="k">' +
    k +
    '</span><span class="v">' +
    v +
    '<small>' +
    u +
    '</small></span></button>'
  );
}
function statHTML() {
  var t = today(),
    h = '';
  if (featOn('cal')) {
    var m = attMonth(featCfg());
    if (m && m.all) h += tile('이번 달 근무', m.past, ' / ' + m.all + '일', 'cal');
  }
  if (featOn('leave') && M.lvc && M.hr) {
    var lv = M.hr.lv || {},
      off = M.off;
    if (off && lvOn(M.lvc, lv)) {
      var b = lvBal(M.lvc, lv, M.hr.hire || '', off, S.email, t),
        ty = lvType(M.lvc, lv);
      h += tile(
        ty === 'ann' ? '남은 연차' : +t.slice(5, 7) + '월 남은 월차',
        ty === 'ann' ? b.ann.left : b.mon.left,
        '일',
        featOn('card') ? 'mego' : 'cal',
        featOn('card') ? 'me' : '',
      );
    }
  }
  if (featOn('okr') && M.okr) {
    var cyc = cycOf(t, cfg().unit),
      L = M.okr.filter((o) => o.cyc === cyc.id);
    /* 매출과 이어진 핵심 지표가 있을 때만 매출을 불러와요 */
    if (L.some((o) => (o.krs || []).some((k) => k.auto)) && !P.sales && !M.sal) {
      M.sal = true;
      loadSales(cyc);
    }
    if (L.length)
      h += tile(
        '내 OKR 달성률',
        Math.round((L.reduce((s, o) => s + okrProg(o), 0) / L.length) * 100),
        '% · ' + L.length + '개',
        'mego',
        'okr',
      );
  }
  return h ? '<section class="mes"><h3>내 현황</h3><div class="btiles met">' + h + '</div></section>' : '';
}
/* ── 내가 한 일 ── */
function doneRows() {
  var per = M.per || 'w',
    f = periodFrom(today(), per),
    f0 = pk(f).getTime(),
    L = [];
  myTasks().forEach(function (x) {
    var d = ms(x.t.doneAt);
    if (x.t.st === 'done' && d >= f0)
      L.push({ g: '업무 완료', at: d, t: x.t.title, s: x.c.name, act: 'gotask', v: x.c.id + '/' + x.t.id });
  });
  (M.todo || []).forEach(function (x) {
    if (x.done && msOf(x.doneAt) >= f0)
      L.push({ g: '할 일 완료', at: msOf(x.doneAt), t: x.title, act: 'mego', v: 'todo' });
  });
  if (featOn('rcv'))
    ((M.dn || {}).po || []).forEach(function (x) {
      if (x.chkAt >= f0) L.push({ g: '검수', at: x.chkAt, t: x.title || x.vendor || '발주서', act: 'mego', v: 'rcv' });
    });
  if (featOn('vmd')) {
    ((M.dn || {}).dp || []).forEach(function (x) {
      if (x.date >= f)
        L.push({ g: '진열 이동', at: pk(x.date).getTime(), t: (x.v === 4 ? locLb(x.loc) : x.brand) || '진열 이동' });
    });
    ((M.dn || {}).gal || []).forEach(function (x) {
      if (x.date >= f) L.push({ g: '진열 사진', at: pk(x.date).getTime(), t: (x.ch || []).map((c) => c.b).join(', ') });
    });
  }
  if (featOn('kudo'))
    (M.kudo || []).concat(M.kudos || []).forEach(function (x) {
      if (ms(x.at) >= f0)
        L.push({ g: '받은 칭찬', at: ms(x.at), t: x.text, s: nameOf(x.from), act: 'mego', v: 'kudo' });
    });
  return L.sort((a, b) => b.at - a.at);
}
function dayOf(at) {
  var d = new Date(at);
  return d.getMonth() + 1 + '/' + d.getDate() + ' ' + WD[d.getDay()];
}
function doneHTML() {
  var L = doneRows(),
    n = {},
    N = M.allD ? 100 : 5;
  L.forEach((x) => (n[x.g] = (n[x.g] || 0) + 1));
  return (
    '<section class="mes"><div class="meh"><h3>완료한 업무</h3><span class="seg">' +
    [
      ['w', '이번 주'],
      ['m', '이번 달'],
    ]
      .map(
        (p) =>
          '<button class="chip" data-act="meper" data-v="' +
          p[0] +
          '" aria-pressed="' +
          ((M.per || 'w') === p[0]) +
          '">' +
          p[1] +
          '</button>',
      )
      .join('') +
    '</span></div>' +
    (L.length
      ? '<p class="small mesum">' +
        Object.keys(n)
          .map((g) => g + ' <b>' + n[g] + '</b>')
          .join(' · ') +
        '</p>' +
        L.slice(0, N)
          .map(function (x) {
            var tag = x.act ? 'button' : 'span';
            return (
              '<div class="mer dn"><span class="mew">' +
              dayOf(x.at) +
              '</span><' +
              tag +
              ' class="meg"' +
              (x.act ? ' data-act="' + x.act + '" data-v="' + esc(x.v) + '"' : '') +
              '><b>' +
              esc(x.t) +
              '</b><small class="muted">' +
              esc(x.g + (x.s ? ' · ' + x.s : '')) +
              '</small></' +
              tag +
              '></div>'
            );
          })
          .join('') +
        (L.length > 5
          ? '<button class="btn sm ghost meall" data-act="mealld">' +
            (M.allD ? '접기' : L.length - N + '개 더 보기') +
            '</button>'
          : '')
      : '<p class="small muted mee">' +
        ((M.dn || {}).busy ? '불러오는 중…' : '아직 기록이 없어요. 업무를 완료하면 자동으로 집계돼요.') +
        '</p>') +
    '<p class="small muted menote">본인만 볼 수 있어요.</p></section>'
  );
}
/* ── 화면 ── */
function chips(cur) {
  var n = urgent(dueRows());
  return (
    '<div class="ppchips mechips" role="tablist">' +
    [
      ['day', '오늘'],
      ['todo', 'To Do List'],
    ]
      .concat(homeMenu())
      .map(function (m) {
        return (
          '<button class="chip" role="tab" data-act="mego" data-v="' +
          m[0] +
          '" aria-pressed="' +
          (cur === m[0]) +
          '">' +
          m[1] +
          (m[0] === 'day' && n ? ' <b>' + n + '</b>' : '') +
          '</button>'
        );
      })
      .join('') +
    '</div>'
  );
}
function top(btn) {
  return (
    '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>마이페이지</h2><span class="sp"></span>' +
    (btn || '') +
    '</div>'
  );
}
/* S.view.k = mine 오늘 · todo 할 일 · people 평가·면담·칭찬·근태·내 정보 */
function mePage() {
  startMe();
  var k = S.view.k;
  if (k === 'todo') return top() + chips('todo') + todoHTML();
  if (k === 'people') {
    var r = ppPage('home', true);
    return top(r.btn) + chips(r.v) + r.h;
  }
  startFull();
  return (
    top() +
    chips('day') +
    '<div class="page mepage"><div class="mecol">' +
    todayHTML() +
    '<section class="mes"><h3>처리할 업무</h3>' +
    dueHTML() +
    '</section></div><div class="mecol">' +
    statHTML() +
    doneHTML() +
    '</div></div>'
  );
}
/* 홈 목록 맨 위 '마이페이지' 한 줄 + 오늘 할 일 수 (PC·휴대폰 같게, 원제님 2026-12-29) */
function meSideHTML() {
  startMe();
  var L = dueRows(),
    n = urgent(L),
    on = S.view && ['mine', 'todo', 'people'].indexOf(S.view.k) >= 0;
  if (!mineOpen()) LASTN = sig(L);
  return (
    '<button class="si' +
    (on ? ' on' : '') +
    (n ? ' un' : '') +
    '" data-act="meopen"><span class="hash">🙂</span><span class="nm">마이페이지</span>' +
    cntHTML(n) +
    '</button>'
  );
}
/* ── 멘션 처리함 ── */
function menSave(ids) {
  if (!ids.length || !M.mens) return;
  var now = Date.now(),
    d = {};
  ids.forEach((i) => (d[i] = now));
  var all = Object.assign({}, M.mens.d, d),
    big = Object.keys(all).length > 200;
  /* 오래된 표시는 지워요 (멘션은 7일만 보여서 14일 지난 표시는 필요 없어요) */
  if (big) Object.keys(all).forEach((i) => all[i] < now - 14 * 864e5 && delete all[i]);
  M.mens = Object.assign({}, M.mens, { d: all });
  db.collection('users')
    .doc(S.u.uid)
    .collection('priv')
    .doc('mens')
    .set({ from: M.mens.from, d: big ? all : d }, big ? {} : { merge: true })
    .catch((e) => toast(errMsg(e)));
}
/* 그 대화에 글을 남겼거나(mid 없음) 그 메시지에 답글·반응을 했을 때 (messages.js 가 불러요) */
function menDone(cid, mid) {
  if (!ON) return;
  menSave(
    mensOpen()
      .filter((a) => a.cid === cid && (!mid || a.mid === mid || a.rid === mid))
      .map((a) => a.id),
  );
  soon();
}
function show(k) {
  stopConv();
  S.tab = 'home';
  S.calDay = false;
  S.view = { k: k };
  S.pane = 'conv';
}
/* 칭찬 알림·활동을 누르면: 나 → 칭찬 → 받은 칭찬 */
function kudoGo() {
  show('people');
  startPeople();
  homeGo('kudo', 'in');
}
onActs('me', 40, function (a, b, id, v) {
  if (a === 'gokudo') {
    kudoGo();
    render();
    return true;
  }
  if (a === 'meopen') {
    show('mine');
    render();
    return true;
  }
  if (a === 'mego') {
    if (v === 'okr') return (boardGo('okr'), render(), true);
    if (v === 'order' || v === 'rcv') return (stockGo(v), render(), true);
    if (v === 'day' || v === 'todo') {
      show(v === 'day' ? 'mine' : 'todo');
      render();
      return true;
    }
    show('people');
    startPeople();
    homeGo(v);
    return true;
  }
  if (a === 'meall' || a === 'mealld') {
    var key = a === 'meall' ? 'all' : 'allD';
    M[key] = !M[key];
    render();
    return true;
  }
  if (a === 'meper') {
    M.per = v;
    M.allD = false;
    render();
    return true;
  }
  if (a === 'memen') {
    mark('men:' + v);
    menSave([v]);
    render();
    return true;
  }
  if (a === 'metd') {
    var x = (M.todo || []).filter((q) => q.id === v)[0];
    if (!x) return true;
    var me = db.collection('users').doc(S.u.uid);
    me.collection('todo')
      .doc(v)
      .update({ done: true, doneAt: Date.now() })
      .then(() => toast('완료했어요 · To Do List에서 되돌릴 수 있어요'))
      .catch((e) => toast(errMsg(e)));
    me.collection('rem')
      .doc('td_' + v)
      .delete()
      .catch(function () {});
    return true;
  }
});
export { kudoGo, mePage, meSideHTML, menDone };
