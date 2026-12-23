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
   - kudo/{id} {from(uid), to(Gmail), text, at} · kudocm/{id} {k 칭찬 id, uid, text, ph[{u,p}], at} 댓글 · cl/{email} {on[{t,done}], off[{t,done}]} */
import { onActs } from './acts.js';
import { S, isAdmin } from './state.js';
import { esc, toast, today, addD, WD } from './util.js';
import { dref, dcol } from './store.js';
import { db, stor } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { DEF } from '../../functions/leaverules.js';
import { boardGo } from './board.js';
import { attHTML, attCfgHTML, attActs, attReset } from './att.js';
import {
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
} from './ppcore.js';
import {
  okrFormHTML,
  ckFormHTML,
  okrDetailHTML,
  myOkrHTML,
  treeHTML,
  ckBoardHTML,
  newKr,
  readForm,
  okrSave,
  ckSave,
  okrLog,
} from './ppokr.js';
import { evalHTML, EVDEF, evSave, scoresOf } from './ppeval.js';
import { ooHTML, kudoHTML, ooUp, kudoDel, kcAdd, kcDel, kcPick, kcPhDel, kcAll } from './ppoo.js';
import { personHTML, cardListHTML, leaveAdmHTML } from './pphr.js';
/* ── 메뉴 (원제님 2026-12-08: PEOPLE 탭을 셋으로 나눔) ──
   P.mode = 'board' BOARD → OKR (내 OKR · 회사·팀 · 체크인 현황)
          | 'admin' 관리자 탭 → 인력 관리 (직원 카드 · 근태 · 평가 · 1:1 면담)
          | 'home'  홈 → PEOPLE (내 평가 · 1:1 면담 · 칭찬 · 내 근태 · 내 정보·서류) — 관리자도 여기선 직원 화면 */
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
function ppPage(mode, nochip, extra) {
  P.mode = mode;
  startPeople();
  var v = curV(),
    nm = mode === 'board' ? 'OKR' : mode === 'admin' ? '인력 관리' : 'PEOPLE';
  if (!v) return { t: nm, btn: '', h: wrap('<p class="muted stempty">관리자가 이 기능을 모두 꺼 두었어요.</p>') };
  if (!P.cfg || !P.okr) return { t: nm, btn: '', h: wrap('<p class="muted stempty">불러오는 중…</p>') };
  if (v === 'okr' || v === 'tree' || v === 'ck') {
    if (P.f) return { t: P.f.id ? 'OKR 수정' : '새 OKR', btn: '', h: wrap(okrFormHTML()) };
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
  else if (v === 'att') body = attHTML(hrAdm(), P.cfg);
  else if (v === 'card') body = P.who ? personHTML(P.who) : cardListHTML();
  else if (v === 'me') body = personHTML(S.email);
  else if (v === 'leave') body = leaveAdmHTML();
  return { t: nm, btn: topBtn(v), h: wrap((nochip ? '' : chipsHTML(v)) + body + (extra || '')) };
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

/* ── 관리자 탭 → PEOPLE 설정 ── */
/* 관리자 탭의 PEOPLE 칸 (원제님 2026-12-20 관리자 기능 한곳에): 칩 대신 관리자 탭 왼쪽 메뉴로 · 설정은 그 칸 아래에 */
var ADM_T = { card: '직원 카드', att: '근태', eval: '평가', oo: '1:1 면담', leave: '연차·월차' };
function ppAdmin(v) {
  P.mode = 'admin';
  P.vm = P.vm || {};
  P.vm.admin = v;
  startPeople();
  if (P.cfg && !menu().some((m) => m[0] === v))
    return {
      t: ADM_T[v],
      btn: '',
      h: wrap('<p class="muted stempty">이 기능은 꺼져 있어요. 관리자 탭 → 기능 켜고 끄기에서 켜요.</p>'),
    };
  var extra = '';
  if (P.cfg && v === 'att' && !P.who)
    extra =
      '<details class="admcfg" data-k="att"' +
      ((S.admOpen || {}).att ? ' open' : '') +
      '><summary>근태 설정</summary>' +
      attCfgHTML(P.cfg) +
      '</details>';
  if (P.cfg && v === 'card' && !P.who && on('cl'))
    extra =
      '<details class="admcfg" data-k="cl"' +
      ((S.admOpen || {}).cl ? ' open' : '') +
      '><summary>입사·퇴사 체크리스트 양식</summary>' +
      clCfgHTML() +
      '</details>';
  var r = ppPage('admin', true, extra);
  r.t = ADM_T[v] || r.t;
  return r;
}
function featHTML() {
  startPeople();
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
    '</div></div>'
  );
}
function okrCfgHTML() {
  startPeople();
  var c = cfg();
  return (
    '<div class="page"><div class="card"><h3>OKR 설정</h3><label class="row small">주기 <select class="inp" id="pc-unit">' +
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
    '"></label><p class="small muted" style="margin:0">그 시각에 이번 주 체크인을 안 한 OKR 담당자에게 알림이 가요.</p><div class="row"><button class="btn ghost" data-act="ppckgo">체크인 현황 보기</button><span class="sp"></span><button class="btn" data-act="ppcfgsave">저장</button></div></div></div>'
  );
}
function clCfgHTML() {
  var c = cfg();
  return (
    '<div class="card"><label>입사 (한 줄에 하나) <textarea class="inp" id="pc-on" rows="5">' +
    esc(c.onT.join('\n')) +
    '</textarea></label><label>퇴사 (한 줄에 하나) <textarea class="inp" id="pc-off" rows="4">' +
    esc(c.offT.join('\n')) +
    '</textarea></label><div class="row"><span class="sp"></span><button class="btn" data-act="ppcfgsave">저장</button></div></div>'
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
  if (String(a).indexOf('ppat') === 0) return attActs(a, v, P.cfg || {});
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
          toast('삭제했어요');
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
      g('oo-ag').value = ''; /* 추가한 뒤 비워요 (formkeep.js 가 적던 값을 지켜서) */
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
      g('oo-td').value = '';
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
      g('kd-to').selectedIndex = 0;
      dcol('kudo')
        .doc()
        .set({ from: S.u.uid, to: to, text: tx.slice(0, 300), at: FV.serverTimestamp() })
        .then(
          function () {
            toast('👏 칭찬을 보냈어요');
          },
          function (e) {
            if (g('kd-text')) g('kd-text').value = tx;
            if (g('kd-to')) g('kd-to').value = to;
            fail(e);
          },
        );
      return true;
    }
    case 'ppkddel':
      kudoDel(v);
      return true;
    case 'ppkc':
      kcAdd(v);
      return true;
    case 'ppkcdel':
      kcDel(v);
      return true;
    case 'ppkcph':
      kcPick(v);
      return true;
    case 'ppkcphx':
      kcPhDel(v);
      return true;
    case 'ppkcall':
      kcAll(v);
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
      /* 켤 때도 false 로 적어요 — 칸을 지우면 merge 저장이 예전 '끔'을 그대로 남겨서 다시 켜지지 않았어요 (원제님 2026-12-23) */
      cfgSet({ off: { [v]: !b.checked } });
      return true;
    }
    case 'ppckgo':
      /* OKR 체크인 현황 = BOARD → OKR → 체크인 현황 */
      P.vm = P.vm || {};
      P.vm.board = 'ck';
      boardGo('okr');
      render();
      return true;
    case 'ppcfgsave': {
      var lines = (x) =>
        (g(x).value || '')
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 30)
          .map((s) => s.slice(0, 60));
      /* 화면에 있는 칸만 (OKR 설정 · 체크리스트 양식이 다른 칸에 있어요) */
      var d0 = {};
      if (g('pc-unit'))
        Object.assign(d0, {
          unit: g('pc-unit').value,
          ckDay: +g('pc-ckday').value,
          ckTime: g('pc-cktime').value || '17:00',
        });
      if (g('pc-on')) Object.assign(d0, { onT: lines('pc-on'), offT: lines('pc-off') });
      cfgSet(d0).then(() => toast('저장했어요'));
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
  if (document.getElementById('dc-exp')) document.getElementById('dc-exp').value = '';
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
/* 알림으로 들어올 때: #att = 홈 → PEOPLE → 내 근태 · #att/adm = 관리자 탭 → 인력 관리 → 근태 */
function attGo(adm) {
  P.vm = P.vm || {};
  attReset();
  if (adm && isAdmin()) {
    S.tab = 'admin';
    S.admt = 'att';
    P.vm.admin = 'att';
    return;
  }
  S.tab = 'home';
  P.mode = 'home';
  P.vm.home = 'att';
  S.view = { k: 'people' };
  S.pane = 'conv';
}
onActs('people', 90, peopleActs);
export { ppPage, peopleHomeHTML, startPeople, ckDue, attGo, ppAdmin, featHTML, okrCfgHTML };
/* OKR 만들기 '단계'를 바꾸면 그 단계 칸(팀·담당·위 목표)이 바로 바뀌게 */
document.addEventListener('change', function (ev) {
  if (!ev.target || ev.target.id !== 'pf-lv' || !P.f) return;
  readForm();
  if (P.f.lv === 'me') P.f.owner = S.email;
  if (P.f.lv === 'team' && !P.f.team) P.f.team = myTeams()[0] || '';
  render();
});
