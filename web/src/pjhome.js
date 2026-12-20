/* 📁 프로젝트 페이지 · 📋 전체 업무 · ✅ To Do List (검수 3단계 2026-12-20, cal.js 에서 나눔) */
import { db } from './firebase.js';
import { esc, pk, today, md, WD } from './util.js';
import { stOf, numMap } from './tasks.js';
import { S, isAdmin, chan, joined, sname, vis as chVis, gone } from './state.js';
import { popStyle } from './motion.js';
import { ucount, cntHTML } from './unread.js';
import { pav } from './ui/common.js';
import { ic } from './ui/icons.js';
import { pjCol, startCal, C, pjList, hm24, ALARMS } from './calcore.js';
/* ── ✅ 할 일 ── */
/* ── 📋 전체 업무 (원제님 2026-12-17, 플로우처럼): 참여한 프로젝트(완료 뺌) 업무를 한 목록에 ──
   [내 담당 | 전체] · 완료 포함 · 묶기 [프로젝트 | 상태 | 담당자] → 누르면 그 프로젝트의 업무 상세 */
var STN = { req: '요청', prog: '진행', fb: '피드백', done: '완료', hold: '보류' },
  STO = { prog: 0, fb: 1, req: 2, hold: 3, done: 4 };
function allTkRow(t, NO) {
  var c = chan(t.cid),
    st = stOf(t),
    late = t.due && st !== 'done' && t.due < today();
  return (
    '<button class="lkrow pjrow' +
    (st === 'done' ? ' pjd' : '') +
    '" data-act="gotask" data-v="' +
    esc(t.cid + '/' + t.id) +
    '"><i class="pjdot" style="background:' +
    pjCol(t.cid) +
    '"></i><span class="pjtx"><b>' +
    (NO[t.cid][t.id] ? '<small class="tkno">#' + NO[t.cid][t.id] + '</small>' : '') +
    esc(t.title || '') +
    '</b><small class="muted">' +
    [
      c ? esc(c.name) : '',
      '<span class="st st-' + st + '">' + STN[st] + '</span>',
      t.due ? '<span' + (late ? ' class="late"' : '') + '>' + (late ? '지남 ' : '~') + md(t.due) + '</span>' : '',
      esc((t.who || []).map(sname).join(', ')),
    ]
      .filter(Boolean)
      .join(' · ') +
    '</small></span></button>'
  );
}
function allTkHTML() {
  startCal();
  var f = C.atf || 'me',
    g = C.atg || 'pj',
    L = [],
    NO = {};
  pjList().forEach(function (c) {
    var T = C.pall[c.id] || [];
    NO[c.id] = numMap(T);
    T.forEach(function (t) {
      if (f === 'me' && (t.who || []).indexOf(S.email) < 0) return;
      if (!C.atd && stOf(t) === 'done') return;
      L.push(t);
    });
  });
  L.sort(function (a, b) {
    return (
      STO[stOf(a)] - STO[stOf(b)] ||
      (a.due || '9').localeCompare(b.due || '9') ||
      (a.title || '').localeCompare(b.title || '')
    );
  });
  var chip = (act, v, on, label) =>
    '<button class="chip" data-act="' + act + '" data-v="' + v + '" aria-pressed="' + on + '">' + label + '</button>';
  var h =
    pjTop('tk') +
    '<div class="page tdpage"><div class="atf"><div class="chips">' +
    chip('atf', 'me', f === 'me', '내 담당') +
    chip('atf', 'all', f === 'all', '전체') +
    chip('atd', '1', !!C.atd, '완료 포함') +
    '</div><label class="tkgl">그룹 <select class="inp" id="atg" aria-label="그룹">' +
    [
      ['pj', '프로젝트'],
      ['st', '상태'],
      ['who', '담당자'],
    ]
      .map((x) => '<option value="' + x[0] + '"' + (g === x[0] ? ' selected' : '') + '>' + x[1] + '</option>')
      .join('') +
    '</select></label></div>';
  if (!pjList().length) return h + '<p class="small muted tdempty">참여한 프로젝트가 없어요.</p></div>';
  if (!L.length) return h + '<p class="small muted tdempty">조건에 맞는 업무가 없어요.</p></div>';
  var G;
  if (g === 'pj') G = pjList().map((c) => [c.name, L.filter((t) => t.cid === c.id)]);
  else if (g === 'st') G = ['prog', 'fb', 'req', 'hold', 'done'].map((s) => [STN[s], L.filter((t) => stOf(t) === s)]);
  else {
    var who = {};
    L.forEach((t) => (t.who || []).forEach((e) => (who[e] = 1)));
    G = Object.keys(who)
      .sort((a, b) => (a === S.email ? -1 : b === S.email ? 1 : sname(a).localeCompare(sname(b))))
      .map((e) => [sname(e), L.filter((t) => (t.who || []).indexOf(e) >= 0)]);
    G.push(['담당 없음', L.filter((t) => !(t.who || []).length)]);
  }
  G.filter((x) => x[1].length).forEach(function (x) {
    h += '<p class="lbl">' + esc(x[0]) + ' ' + x[1].length + '</p>' + x[1].map((t) => allTkRow(t, NO)).join('');
  });
  return h + '</div>';
}
/* ── 📁 프로젝트 페이지 (원제님 2026-12-18, 플로우 프로젝트 홈처럼) ──
   홈 목록 캘린더 아래 '프로젝트' → [프로젝트 | 전체 업무] · 카드 = 색 · 이름 · 기간 · 진척(업무 완료/전체) · 내 업무 · 멤버 · 안 읽음
   사이드바엔 프로젝트 칸이 없어요 (DM·채널과 따로 운영) · 프로젝트 화면 ‹ = 이 페이지로 */
function pjTop(t) {
  var all = S.channels.filter((c) => c.kind === 'proj' && joined(c) && chVis(c));
  return (
    '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>프로젝트</h2><span class="sp"></span>' +
    (isAdmin() ? '<button class="btn sm" data-act="cset" data-v="proj">' + ic('plus') + ' 프로젝트</button>' : '') +
    '</div><div class="pjtabs" role="tablist"><button role="tab" data-act="pjhome" data-v="list" aria-selected="' +
    (t === 'list') +
    '">프로젝트 <small>' +
    all.filter((c) => c.done !== true).length +
    '</small></button><button role="tab" data-act="pjhome" data-v="tk" aria-selected="' +
    (t === 'tk') +
    '">전체 업무</button></div>'
  );
}
function pjCard(c) {
  var T = C.pall[c.id],
    n = T ? T.length : 0,
    d = T ? T.filter((t) => stOf(t) === 'done').length : 0,
    td = today(),
    mine = T ? T.filter((t) => stOf(t) !== 'done' && (t.who || []).indexOf(S.email) >= 0) : [],
    late = T ? T.filter((t) => stOf(t) !== 'done' && t.due && t.due < td).length : 0,
    u = ucount('c_' + c.id, c, db.collection('channels').doc(c.id)),
    mem = (c.mem || []).filter((e) => !gone(e)),
    p = n ? Math.round((d / n) * 100) : 0,
    left = c.end && !c.done ? Math.round((pk(c.end) - pk(td)) / 86400000) : null;
  return (
    '<button class="pjcard' +
    (c.done ? ' done' : '') +
    (u ? ' un' : '') +
    '" style="--c:' +
    (c.done ? 'var(--muted)' : pjCol(c.id)) +
    '" data-act="open" data-k="c" data-id="' +
    esc(c.id) +
    '"><span class="pjch"><b class="pjnm">' +
    esc(c.name) +
    '</b>' +
    cntHTML(u) +
    '</span><span class="pjper small muted">' +
    (c.start || c.end ? (c.start ? md(c.start) : '') + ' ~ ' + (c.end ? md(c.end) : '') : '기간 없음') +
    (left != null
      ? ' · ' + (left < 0 ? '<b class="late">' + -left + '일 지남</b>' : left === 0 ? '오늘 끝' : 'D-' + left)
      : '') +
    (c.done ? ' · 완료' : '') +
    '</span>' +
    (c.done
      ? ''
      : '<span class="pjpg"><span class="ppbar"><i style="width:' +
        p +
        '%"></i></span><b class="pppct">' +
        p +
        '%</b></span><span class="pjst small"><span>업무 ' +
        d +
        '/' +
        n +
        '</span>' +
        (mine.length ? '<span class="mine">내 업무 ' + mine.length + '</span>' : '') +
        (late ? '<span class="late">지남 ' + late + '</span>' : '') +
        '</span>') +
    '<span class="pjmem">' +
    mem
      .slice(0, 5)
      .map((e) => pav(e))
      .join('') +
    (mem.length > 5 ? '<small class="muted">+' + (mem.length - 5) + '</small>' : '') +
    '</span></button>'
  );
}
function pjHomeHTML() {
  startCal();
  if (S.view.t === 'tk') return allTkHTML();
  var all = S.channels.filter((c) => c.kind === 'proj' && joined(c) && chVis(c)),
    lm = (c) => (c.lastAt && c.lastAt.toMillis ? c.lastAt.toMillis() : +c.lastAt || 0),
    /* 최근에 대화가 있었던 프로젝트부터 */
    on = all
      .filter((c) => c.done !== true)
      .sort((a, b) => lm(b) - lm(a) || (a.name || '').localeCompare(b.name || '', 'ko')),
    dn = all.filter((c) => c.done === true).sort((a, b) => (b.end || '').localeCompare(a.end || ''));
  var h = pjTop('list') + '<div class="page pjhome">';
  if (!all.length)
    return (
      h +
      '<p class="small muted tdempty">' +
      (isAdmin()
        ? '참여한 프로젝트가 없어요. 오른쪽 위 + 프로젝트 로 만들어요.'
        : '참여한 프로젝트가 없어요. 관리자가 초대하면 여기 보여요.') +
      '</p>' +
      pjOtherHTML() +
      '</div>'
    );
  h += '<p class="lbl">진행 중 ' + on.length + '</p>';
  h += on.length
    ? '<div class="pjgrid">' + on.map(pjCard).join('') + '</div>'
    : '<p class="small muted">진행 중인 프로젝트가 없어요.</p>';
  if (dn.length)
    h +=
      '<button class="tg pjdone" data-act="showdone" aria-expanded="' +
      !!S.showDone +
      '">' +
      (S.showDone ? '▾' : '▸') +
      ' 완료된 프로젝트 ' +
      dn.length +
      '</button>' +
      (S.showDone ? '<div class="pjgrid">' + dn.map(pjCard).join('') + '</div>' : '');
  return h + pjOtherHTML() + '</div>';
}
/* 관리자: 내가 멤버가 아닌 프로젝트 (예전 관리자 탭 '채널 · 프로젝트'에서 옮김 · 원제님 2026-12-20)
   비공개라 내용은 못 보고 이름·멤버 수만 → 설정(멤버·완료·지우기) */
function pjOtherHTML() {
  if (!isAdmin()) return '';
  var L = S.channels
    .filter((c) => c.kind === 'proj' && !joined(c))
    .sort((a, b) => !!a.done - !!b.done || (a.name || '').localeCompare(b.name || '', 'ko'));
  if (!L.length) return '';
  return (
    '<button class="tg pjdone" data-act="pjother" aria-expanded="' +
    !!C.pjOther +
    '">' +
    (C.pjOther ? '▾' : '▸') +
    ' 참여하지 않은 프로젝트 ' +
    L.length +
    '</button>' +
    (C.pjOther
      ? '<div class="pjoth">' +
        L.map(function (c) {
          return (
            '<div class="srow"><div class="who"><b>' +
            esc(c.name) +
            (c.done ? ' <span class="pill">완료</span>' : '') +
            '</b><span class="small muted">멤버 ' +
            (c.mem || []).length +
            '명</span></div><button class="btn sm ghost" data-act="cset" data-id="' +
            esc(c.id) +
            '">설정</button></div>'
          );
        }).join('') +
        '<p class="small muted" style="margin:0">비공개라 내용은 멤버만 봐요. 설정에서 나를 멤버로 넣으면 들어갈 수 있어요.</p></div>'
      : '')
  );
}
function todoHTML() {
  startCal();
  var t = today(),
    open = (C.todo || []).filter((x) => !x.done),
    done = (C.todo || [])
      .filter((x) => x.done)
      .sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0))
      .slice(0, 20),
    sorted = open
      .slice()
      .sort(
        (a, b) =>
          ((a.due || '9') + (a.dueT || '')).localeCompare((b.due || '9') + (b.dueT || '')) || (a.at || 0) - (b.at || 0),
      ),
    proj = [];
  Object.keys(C.ptask || {})
    .filter((cid) => !(chan(cid) || {}).done)
    .forEach((cid) => (C.ptask[cid] || []).forEach((x) => proj.push(x)));
  var h =
    '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>To Do List</h2></div><div class="page tdpage"><div class="tdadd"><input class="inp" id="td-new" maxlength="120" placeholder="할 일 적기 (Enter)"><label class="tddue"><span>기한</span><input class="inp" type="date" id="td-new-due" aria-label="기한"></label><button class="btn" data-act="tdadd" aria-label="추가">' +
    ic('plus') +
    '</button></div>';
  /* 기한이 급한 것부터 (지난 것 → 오늘 → 가까운 날 → 기한 없음) */
  h += sorted.map(todoRow).join('');
  if (!open.length)
    h +=
      '<p class="small muted tdempty">할 일이 없어요. 위 입력란에 적고 Enter를 눌러요.<br>메시지 메뉴의 "할 일로 만들기"로도 추가할 수 있어요.</p>';
  if (proj.length)
    h +=
      '<p class="lbl">내 프로젝트 업무 ' +
      proj.length +
      '</p>' +
      proj
        .sort((a, b) => a.due.localeCompare(b.due))
        .map(function (x) {
          var c = chan(x.cid);
          return (
            '<button class="lkrow" data-act="gotask" data-v="' +
            esc(x.cid + '/' + x.id) +
            '">▦ ' +
            esc(x.title) +
            ' <small class="' +
            (x.due < t ? 'late' : 'muted') +
            '">' +
            md(x.due) +
            (c ? ' · ' + esc(c.name) : '') +
            '</small></button>'
          );
        })
        .join('');
  if (done.length)
    h +=
      '<details class="tddone"><summary class="lbl">완료 ' +
      done.length +
      '</summary>' +
      done.map(todoRow).join('') +
      '</details>';
  return h + '</div>';
}
/* 왼쪽 끝 기한 칸: 날짜 + D-n */
function dueCell(x) {
  if (!x.due) return '<span class="tdd none">기한 없음</span>';
  var n = Math.round((pk(x.due) - pk(today())) / 86400000),
    lab = x.done ? '' : n < 0 ? n * -1 + '일 지남' : n === 0 ? '오늘' : 'D-' + n;
  return (
    '<span class="tdd' +
    (!x.done && n < 0 ? ' late' : !x.done && n <= 1 ? ' soon' : '') +
    '"><b>' +
    md(x.due).replace(/ \(.\)/, '') +
    '</b><small>' +
    (lab || WD[pk(x.due).getDay()]) +
    '</small></span>'
  );
}
function todoRow(x) {
  var ed = C.tdEdit === x.id;
  var h =
    '<div class="tdr' +
    (x.done ? ' done' : '') +
    '">' +
    dueCell(x) +
    '<button class="sbck' +
    popStyle('td' + x.id) +
    '" data-act="tdck" data-v="' +
    esc(x.id) +
    '" role="checkbox" aria-checked="' +
    !!x.done +
    '" aria-label="' +
    esc(x.title) +
    ' 완료"><span>' +
    (x.done ? ic('check') : '') +
    '</span></button><button class="tdt" data-act="tdedit" data-v="' +
    esc(x.id) +
    '"><span>' +
    esc(x.title) +
    '</span>' +
    (x.dueT || x.rem
      ? '<small class="muted">' + (x.dueT ? hm24(x.dueT) : '') + (x.rem ? ' 🔔' : '') + '</small>'
      : '') +
    (x.link ? '<small class="muted">💬 메시지</small>' : '') +
    '</button></div>';
  if (ed)
    h +=
      '<div class="tded"><input class="inp" id="tde-title" maxlength="120" aria-label="내용" value="' +
      esc(x.title) +
      '"><div class="row"><label class="tddue"><span>기한</span><input class="inp" type="date" id="tde-due" value="' +
      esc(x.due || '') +
      '" aria-label="기한"></label><input class="inp" type="time" id="tde-t" value="' +
      esc(x.dueT || '') +
      '" aria-label="시각"><select class="inp" id="tde-rem" aria-label="알림">' +
      ALARMS.map(
        (a) => '<option value="' + a[0] + '"' + (+x.rem === a[0] ? ' selected' : '') + '>' + a[1] + '</option>',
      ).join('') +
      '</select></div><textarea class="inp" id="tde-memo" rows="2" maxlength="500" placeholder="메모">' +
      esc(x.memo || '') +
      '</textarea><div class="row"><button class="btn" data-act="tdsave" data-v="' +
      esc(x.id) +
      '">저장</button>' +
      (x.link
        ? '<button class="btn ghost" data-act="gomsg" data-v="' +
          esc([x.link.k, x.link.cid, x.link.mid, x.link.rid || ''].join('/')) +
          '">메시지 보기</button>'
        : '') +
      '<span class="sp"></span><button class="btn ghost" data-act="tddel" data-v="' +
      esc(x.id) +
      '">삭제</button></div></div>';
  return h;
}

export { todoHTML, pjHomeHTML };
