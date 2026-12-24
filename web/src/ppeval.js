/* 📝 평가 (검수 3단계 2026-12-20, peopletab.js 에서 나눔) */
import { held, hold } from './once.js';
import { listen } from './listen.js';
import { S, sname, roleOfEmail } from './state.js';
import { esc, toast, today, md } from './util.js';
import { dref, dcol } from './store.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { P, hrAdm, FV, fail, stopDetail, soon, noop, cycName, bar, okrProg, staffList } from './ppcore.js';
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
  { l: '업무 성과', d: '맡은 업무의 달성도' },
  { l: '고객 응대', d: '친절·응대 품질' },
  { l: '팀워크', d: '동료와 협업' },
  { l: '성장', d: '학습과 개선' },
  { l: '근태', d: '근태 성실도' },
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
  if (!name) return toast('이름을 입력해 주세요.');
  if (!items.length) return toast('항목을 하나 이상 입력해 주세요.');
  var d = { name: name.slice(0, 40), from: g('ev-from'), to: g('ev-to'), items: items };
  if (held('evc')) return;
  var p = P.evf.id
    ? dref('evc/' + P.evf.id).update(d)
    : dcol('evc')
        .doc()
        .set(Object.assign(d, { st: 'self', by: S.u.uid, at: FV.serverTimestamp() }));
  hold('evc', p).then(function () {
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
    listen(
      'ppd:evself',
      dcol('evc/' + c.id + '/self'),
      function (s) {
        P.evSelf = {};
        s.docs.forEach((d) => (P.evSelf[d.id] = d.data()));
        soon();
      },
      noop,
    );
    listen(
      'ppd:evmgr',
      dcol('evc/' + c.id + '/mgr'),
      function (s) {
        P.evMgr = {};
        s.docs.forEach((d) => (P.evMgr[d.id] = d.data()));
        soon();
      },
      noop,
    );
  } else {
    listen(
      'ppd:evself',
      dref('evc/' + c.id + '/self/' + S.email),
      function (d) {
        P.evSelf = {};
        if (d.exists) P.evSelf[S.email] = d.data();
        soon();
      },
      noop,
    );
    listen(
      'ppd:evmgr',
      dref('evc/' + c.id + '/mgr/' + S.email),
      function (d) {
        P.evMgr = {};
        if (d.exists) P.evMgr[S.email] = d.data();
        soon();
      },
      function () {
        P.evMgr = {}; /* 공유 전에는 못 읽어요 */
      },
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
    ' 수정</button></div><h3 style="margin:0">' +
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

export { evalHTML, EVDEF, evSave, scoresOf };
