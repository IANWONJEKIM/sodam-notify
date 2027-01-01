/* 화면 위에 뜨는 것: 휴대폰 아래 메뉴(길게 누르기) · 전달 창 */
import { snapFields, picking } from '../formkeep.js';
import { setOverlay } from '../redraw.js';
import { tpHTML } from '../sched.js';
import { plusHTML } from './compose.js';
import { ic } from './icons.js';
import { esc, EMO } from '../util.js';
import { nameOf, typingIn, redoLater, S } from '../state.js';
import { fwdTargets } from '../msgact.js';
import { menuItems, rxList } from '../ui/messages.js';
import { fmt, av } from '../ui/common.js';
import { pickerHTML, gridHTML } from './emoji.js';
import { stSheetHTML, meMenuHTML } from './profile.js';
import { itemMenuHTML, secMenuHTML, secNewHTML } from './sidemenu.js';
import { qsHTML, qsListHTML } from '../search.js';
import { wfSheetHTML } from '../wf.js';
import { pollSheetHTML } from '../poll.js';
import { phoneUI } from '../pop.js';
import { calm } from '../motion.js';
import { findMsg } from '../convcore.js';
import { isSaved } from '../saved.js';
import { calVisSheet, gcalHTML } from '../calgcal.js';

/* PC: 채널·DM·섹션 ⋯ 메뉴는 아래에서 올라오지 않고 누른 자리에 펼쳐져요 (원제님 2026-12-08 · 휴대폰은 그대로 아래 메뉴)
   마지막으로 누른 곳(버튼이면 그 버튼 아래, 오른쪽 클릭이면 마우스 자리)을 기억해 둬요 */
var LASTPT = null;
function notePt(ev) {
  var b = ev.target && ev.target.closest && ev.target.closest('button, .si');
  if (ev.type === 'click' && b && b.closest('#ov')) return; /* 메뉴 안에서 누른 건 자리 그대로 */
  if (ev.type === 'contextmenu' || !b) LASTPT = { x: ev.clientX, y: ev.clientY };
  else {
    var r = b.getBoundingClientRect();
    LASTPT = { x: r.left, y: r.bottom + 2, r: r.right };
  }
}
document.addEventListener('click', notePt, true);
document.addEventListener('contextmenu', notePt, true);
function placePop(o) {
  var sh = o.querySelector('.sheet');
  if (!sh || !S.anc) return;
  var w = sh.offsetWidth,
    hh = sh.offsetHeight,
    x = S.anc.x,
    y = S.anc.y;
  if (x + w > window.innerWidth - 8) x = Math.max(8, (S.anc.r || x) - w);
  if (y + hh > window.innerHeight - 8) y = Math.max(8, window.innerHeight - hh - 8);
  sh.style.left = x + 'px';
  sh.style.top = y + 'px';
}

function ovEl() {
  var o = document.getElementById('ov');
  if (!o) {
    o = document.createElement('div');
    o.id = 'ov';
    document.body.appendChild(o);
  }
  return o;
}
/* 떠오르기·사라지기 (motion.js 원칙): 처음 열 때만 .enter, 닫을 땐 .out 으로 잠깐 내려가며 사라진 뒤 비워요 */
var OUT = 0,
  OPENT = 0;
function ovOpen(o, cls) {
  var was = o.classList.contains('on') && !o.classList.contains('out');
  clearTimeout(OUT);
  if (!was) OPENT = Date.now();
  /* 여는 중(0.26초 안)에 다시 그려도 움직임이 처음부터 다시 돌지 않게 지난 시간만큼 앞당겨요 */
  var d = Date.now() - OPENT;
  o.className = cls + (d < 260 && !calm() ? ' enter' : '');
  o.style.setProperty('--od', -d + 'ms');
}
function renderOverlay() {
  var o = ovEl(),
    h = '';
  /* 손가락으로 끌어 닫는 중이면 손을 뗀 뒤에 (gesture.js · 끌던 것이 풀리지 않게) */
  if (o.classList.contains('grab')) return void (o._redo = true);
  if (S.ep) {
    /* 이모지 창: 떠 있으면 검색칸은 두고 목록만 바꿔요 */
    ovOpen(o, 'ov on');
    var g = o.querySelector('#ep-grid');
    if (g && o.querySelector('#ep-q')) g.innerHTML = gridHTML();
    else o.innerHTML = pickerHTML();
    return;
  }
  /* 상태 창: 적던 문구가 지워지지 않게, 떠 있으면 다시 그리지 않아요 (버튼을 누를 때만 새로) */
  if (S.stp && !S.stp.redraw && o.querySelector('#st-t')) return;
  /* 섹션 이름 적는 중이면 그대로 */
  if ((S.secnew && o.querySelector('#sec-new')) || (S.secm && !S.secm_redraw && o.querySelector('#sec-name'))) return;
  /* 워크플로 양식: 적던 답이 지워지지 않게, 떠 있으면 다시 그리지 않아요 */
  if (S.wff && o.querySelector('#wff-err')) return;
  /* 투표 만들기: 떠 있으면 다시 그리지 않아요 (버튼을 누를 땐 poll.js 가 적던 값을 챙기고 redraw 를 켠 뒤) */
  if (S.pmk && !S.pmk.redraw && o.querySelector('#pmk-q')) return;
  if (S.pmk) S.pmk.redraw = false;
  S.secm_redraw = false;
  if (S.stp) S.stp.redraw = false;
  /* 빠른 이동: 떠 있으면 목록만 바꿔요 */
  if (S.qs) {
    var ql = o.querySelector('#qs-l');
    ovOpen(o, 'ov on');
    if (ql && o.querySelector('#qs-q')) ql.innerHTML = qsListHTML();
    else o.innerHTML = qsHTML();
    return;
  }
  if (S.delc) h = delHTML();
  else if (S.lvc) h = leaveHTML();
  else if (S.fwd) h = fwdHTML();
  else if (S.stp) h = stSheetHTML();
  else if (S.mem) h = meMenuHTML();
  else if (S.secnew) h = secNewHTML();
  else if (S.secm) h = secMenuHTML();
  else if (S.sim) h = itemMenuHTML();
  else if (S.tp) h = tpHTML();
  else if (S.calVis) h = calVisSheet();
  else if (S.gcal) h = gcalHTML();
  else if (S.wfp || S.wff) h = wfSheetHTML();
  else if (S.pmk || S.pvw) h = pollSheetHTML();
  else if (S.rxw) h = rxwHTML();
  else if (S.sheet) h = S.sheet.plus ? plusHTML(S.sheet.plus) : sheetHTML();
  var pop =
    !!h &&
    !phoneUI() &&
    !S.secnew &&
    !!(S.sim || S.secm || S.rxw || S.pvw) &&
    !S.delc &&
    !S.lvc &&
    !S.fwd &&
    !S.stp &&
    !S.mem;
  if (pop && !S.anc) S.anc = LASTPT || { x: 240, y: 120 };
  if (!S.sim && !S.secm && !S.rxw && !S.pvw) S.anc = null;
  if (!h) {
    /* 닫기: 떠 있던 것을 잠깐 사라지게 한 뒤 비워요 (그동안 누름은 통과) */
    if (o.classList.contains('on') && !o.classList.contains('out') && !calm() && o.innerHTML) {
      o.classList.add('out');
      clearTimeout(OUT);
      OUT = setTimeout(function () {
        o.className = 'ov';
        o.innerHTML = '';
      }, 170);
    } else if (!o.classList.contains('out')) {
      o.className = 'ov';
      o.innerHTML = '';
    }
    return;
  }
  ovOpen(o, 'ov on' + (S.fwd ? ' fw' : '') + (pop ? ' popm' : ''));
  /* 전달 창이 이미 떠 있으면 입력칸은 그대로 두고 목록만 바꿔요 (한글 입력이 끊기지 않게) */
  if (S.fwd && o.querySelector('#fw-q')) {
    var l = o.querySelector('#fw-list');
    if (l) l.innerHTML = fwdList();
    var go = o.querySelector('[data-act="fwgo"]');
    if (go) go.disabled = !S.fwd.to;
    return;
  }
  /* 떠 있는 창의 입력칸에서 글을 치는 중이면 다 친 뒤에 (한글 조합이 끊기지 않게 · 버튼을 누른 건 바로) */
  if (h && (typingIn(o) || picking(o))) return redoLater('ov', renderOverlay);
  /* 뒤에서 데이터가 와서 다시 그릴 때 적던 것 그대로 (formkeep.js) */
  var kf = snapFields(o);
  o.innerHTML = h;
  kf();
  if (pop) placePop(o);
}
/* 반응한 사람 (원제님 2026-12-14): 이모지마다 한 묶음 · 누른 이모지를 맨 위로
   휴대폰 = 반응 칸 길게 누르기·메시지 메뉴 → 아래에서 · PC = 메시지 ⋯ → 누른 자리에 */
function rxwHTML() {
  var w = S.rxw,
    x = findMsg(w.id, w.rid);
  var L = x ? rxList(x) : [];
  if (!L.length) return '';
  if (w.k)
    L.sort(function (a, b) {
      return (b[0] === w.k) - (a[0] === w.k);
    });
  return (
    '<div class="ovbg" data-act="ovclose"></div><div class="sheet rxw" role="dialog" aria-label="반응한 사람"><div class="grab"></div>' +
    '<p class="rxw-h">반응한 사람</p><div class="rxw-l">' +
    L.map(function (e) {
      return (
        '<div class="rxw-g"><div class="rxw-e">' +
        e[1] +
        ' <span class="muted">' +
        e[2].length +
        '</span></div>' +
        e[2]
          .map(function (u) {
            return (
              '<div class="rxw-p">' +
              av(u, 1) +
              '<span>' +
              esc(nameOf(u)) +
              (u === S.u.uid ? ' (나)' : '') +
              '</span></div>'
            );
          })
          .join('') +
        '</div>'
      );
    }).join('') +
    '</div><button class="btn ghost sheet-x" data-act="ovclose">닫기</button></div>'
  );
}
/* 휴대폰: 메시지를 길게 누르면 아래에서 올라오는 메뉴 */
function sheetHTML() {
  var sh = S.sheet,
    x = findMsg(sh.id, sh.rid);
  if (!x) return '';
  var ids = ' data-id="' + esc(sh.id) + '"' + (sh.rid ? ' data-rid="' + esc(sh.rid) + '"' : ''),
    sv = isSaved(sh.id, sh.rid);
  return (
    '<div class="ovbg" data-act="ovclose"></div><div class="sheet" role="dialog" aria-label="메시지 메뉴"><div class="grab"></div>' +
    '<div class="sheet-q"><b>' +
    esc(nameOf(x.uid)) +
    '</b> ' +
    esc(String(x.text || (x.fwd ? '↪ 전달한 메시지' : '')).slice(0, 60)) +
    '</div><div class="sheet-emo">' +
    EMO.map(function (e) {
      return (
        '<button data-act="react" data-k="' + e[0] + '"' + ids + ' aria-label="' + e[0] + '">' + e[1] + '</button>'
      );
    }).join('') +
    '<button data-act="epre"' +
    ids +
    ' aria-label="다른 이모지">' +
    ic('plus') +
    '</button></div><div class="sheet-list">' +
    (sh.rid
      ? ''
      : '<button data-act="thread" data-id="' + esc(sh.id) + '"><span>' + ic('reply') + '</span>답글 달기</button>') +
    '<button data-act="save"' +
    ids +
    '><span>' +
    ic('bookmark') +
    '</span>' +
    (sv ? '저장 취소' : '나중에 보기') +
    '</button>' +
    menuItems(x, sh.rid, ids) +
    '</div><button class="btn ghost sheet-x" data-act="ovclose">닫기</button></div>'
  );
}
/* 전달: 보낼 곳 고르기 + 한마디 */
function fwdList() {
  var L = fwdTargets(S.fwd.q),
    to = S.fwd.to;
  if (!L.length) return '<p class="muted small" style="margin:8px 4px">일치하는 대화가 없어요.</p>';
  return L.slice(0, 50)
    .map(function (t) {
      var on = to && to.k === t.k && to.id === t.id;
      return (
        '<button data-act="fwto" data-k="' +
        t.k +
        '" data-id="' +
        esc(t.id) +
        '" aria-pressed="' +
        !!on +
        '"><span class="ck" aria-hidden="true">' +
        (on ? '✓' : '') +
        '</span><span class="nm">' +
        esc(t.name) +
        '</span></button>'
      );
    })
    .join('');
}
function fwdHTML() {
  var f = S.fwd;
  return (
    '<div class="ovbg" data-act="ovclose"></div><div class="dlg" role="dialog" aria-label="메시지 전달"><div class="dlg-hd"><h3>메시지 전달</h3><button class="btn sm ghost" data-act="ovclose">닫기</button></div>' +
    '<div class="fwdq"><div class="small muted">↪ ' +
    esc(nameOf(f.x.uid)) +
    '님 메시지</div><div class="tx">' +
    fmt(String(f.x.text || '').slice(0, 300)) +
    '</div></div>' +
    '<input class="inp" id="fw-q" type="search" placeholder="채널이나 사람 이름으로 찾기" autocomplete="off" value="' +
    esc(f.q || '') +
    '"><div class="plist fwl" id="fw-list">' +
    fwdList() +
    '</div><textarea class="inp" id="fw-note" rows="2" placeholder="한마디 덧붙이기 (선택)"></textarea>' +
    '<div class="row"><span class="sp"></span><button class="btn ghost" data-act="ovclose">취소</button><button class="btn" data-act="fwgo"' +
    (f.to ? '' : ' disabled') +
    '>전달하기</button></div></div>'
  );
}

/* 그룹 DM 나가기 확인 창 */
function leaveHTML() {
  return (
    '<div class="ovbg" data-act="ovclose"></div><div class="dlg delc" role="alertdialog" aria-label="그룹 DM 나가기"><h3>그룹 DM에서 나갈까요?</h3>' +
    '<p class="small muted" style="margin:0">나가면 이 대화를 더 볼 수 없어요. 남은 사람들에게 "' +
    esc(nameOf(S.u.uid)) +
    '님이 나갔어요"가 보여요. 다시 들어오려면 다른 사람이 새 그룹 DM을 만들어야 해요.</p>' +
    '<div class="row"><span class="sp"></span><button class="btn ghost" data-act="ovclose">취소</button><button class="btn danger" data-act="dmleaveok">나가기</button></div></div>'
  );
}
/* 지우기 확인 창 */
function delHTML() {
  var d = S.delc,
    x = findMsg(d.id, d.rid);
  return (
    '<div class="ovbg" data-act="ovclose"></div><div class="dlg delc" role="alertdialog" aria-label="메시지 삭제"><h3>삭제할까요?</h3>' +
    (x && x.text ? '<div class="fwdq"><div class="tx">' + fmt(String(x.text).slice(0, 200)) + '</div></div>' : '') +
    '<p class="small muted" style="margin:0">삭제하면 되돌릴 수 없어요.' +
    (!d.rid && x && x.rc > 0 ? ' 답글이 있어서 "삭제된 메시지예요"로 남아요.' : '') +
    '</p><div class="row"><span class="sp"></span><button class="btn ghost" data-act="ovclose">취소</button><button class="btn danger" data-act="delok">삭제</button></div></div>'
  );
}

setOverlay(renderOverlay);
