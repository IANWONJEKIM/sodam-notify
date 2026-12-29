/* 프로젝트 업무 보드 (Flow 참고) · 업무 목록 + 업무 카드(글 = 제목·내용 + 속성 + 세부업무 + 댓글)
   PC: 업무 줄을 누르면 그 자리에서 아래로 펼쳐요(원제님 2026-12-19, 오른쪽 칸 안 씀) · 휴대폰: 누르면 카드 한 화면 */
import { ic } from './icons.js';
import { esc, num, ms, hm, dayLabel, today, md, mdS, ST5, PRI } from '../util.js';
import { isAdmin, nameOf, chan, memOf, gone, sname, narrow, typingIn, redoLater, roProj, S } from '../state.js';
import { ganttHTML, pjMonthHTML, onDayOf } from './pjviews.js';
import { av, fmt, pav } from '../ui/common.js';
import { compHTML } from '../ui/compose.js';
import { filesHTML } from './files.js';
import { newIn, popStyle } from '../motion.js';
import { tk, stOf, progOf, numMap } from '../taskcore.js';
import { setPart } from '../redraw.js';

var STL = {},
  PRL = {};
ST5.forEach(function (s) {
  STL[s[0]] = s[1];
});
PRI.forEach(function (p) {
  PRL[p[0]] = p[1];
});
/* 보여 주는 순서: 진행 · 피드백 · 요청 · 보류 · 완료 */
var SORD = { prog: 0, fb: 1, req: 2, hold: 3, done: 4 },
  PORD = { urg: 0, high: 1, mid: 2, low: 3 };

function soonDay(n) {
  var d = new Date();
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function late(due, done) {
  return !!due && !done && due < today();
}
function stPill(st) {
  if (!STL[st]) st = 'req';
  return '<span class="st st-' + st + '">' + STL[st] + '</span>';
}
function priTag(p) {
  p = PRL[p] ? p : 'mid';
  return '<span class="pri pri-' + p + '">' + PRL[p] + '</span>';
}
function progBar(t) {
  var p = num(progOf(t));
  return (
    '<span class="pg"><span class="pgb"><i style="width:' +
    p +
    '%"></i></span><span class="pgn">' +
    (t.subN > 0 ? num(t.subD) + '/' + num(t.subN) : p + '%') +
    '</span></span>'
  );
}
function dueTag(t) {
  if (!t.due) return '<span class="due muted">-</span>';
  var l = late(t.due, stOf(t) === 'done');
  return '<span class="due' + (l ? ' late' : '') + '">' + (l ? '지남 ' : '') + mdS(t.due) + '</span>';
}
function people(who) {
  return (
    '<span class="ppl">' +
    (who || [])
      .slice(0, 4)
      .map(function (e) {
        return pav(e);
      })
      .join('') +
    ((who || []).length > 4 ? '<span class="more">+' + (who.length - 4) + '</span>' : '') +
    '</span>'
  );
}

function filtered() {
  var me = S.email,
    f = S.tkf || 'all',
    s = S.tks || '',
    soon = soonDay(7);
  return S.tasks
    .filter(function (t) {
      var st = stOf(t);
      if (s && st !== s) return false;
      if (f === 'me') return (t.who || []).indexOf(me) >= 0;
      if (f === 'soon') return !!t.due && st !== 'done' && t.due <= soon;
      return true;
    })
    .sort(function (a, b) {
      /* 정렬 (원제님 2026-12-23): 최신순·오래된순 = 등록한 때만 봐요 · 방금 등록해 시각이 아직 없으면 가장 최신 */
      var o = pjv() === 'list' ? tko() : '';
      if (o) return (o === 'new' ? 1 : -1) * ((ms(b.at) || Infinity) - (ms(a.at) || Infinity) || 0);
      var x = SORD[stOf(a)] - SORD[stOf(b)];
      if (x) return x;
      if (stOf(a) === 'done') return ms(b.doneAt) - ms(a.doneAt);
      var da = a.due || '9999',
        dbb = b.due || '9999';
      if (da !== dbb) return da < dbb ? -1 : 1;
      x = (PORD[a.pri || 'mid'] || 2) - (PORD[b.pri || 'mid'] || 2);
      return x || ms(a.at) - ms(b.at);
    });
}
function chip(act, v, on, label) {
  return '<button data-act="' + act + '" data-v="' + v + '" aria-pressed="' + on + '">' + label + '</button>';
}
/* 새 업무 쓰기: 제목 + 내용 + 우선순위·담당자·기간 (원제님 2026-12-23) · 상태는 늘 '요청'으로 시작
   고른 값은 S.tkn {pri, who[], start, due} — 칩은 다시 그리지 않고 그 자리에서 켜고 꺼요(events.js) */
function newFormHTML() {
  var N = S.tkn || (S.tkn = { pri: 'mid', who: [], start: '', due: '' });
  return (
    '<div class="tknew"><input class="inp" id="tk-title" placeholder="업무 제목" maxlength="200" aria-label="업무 제목"><textarea class="inp" id="tk-memo" rows="4" maxlength="4000" placeholder="내용 (선택) · 할 일·배경·링크를 적어요" aria-label="업무 내용"></textarea><dl class="tkv"><dt>우선순위</dt><dd class="chips">' +
    PRI.map(
      (p) =>
        '<button class="chip pri-' +
        p[0] +
        '" data-act="tknpri" data-v="' +
        p[0] +
        '" aria-pressed="' +
        (N.pri === p[0]) +
        '">' +
        p[1] +
        '</button>',
    ).join('') +
    '</dd><dt>담당자</dt><dd class="chips">' +
    memOf(chan(S.view.id))
      .map(
        (e) =>
          '<button class="chip who" data-act="tknwho" data-v="' +
          esc(e) +
          '" aria-pressed="' +
          (N.who.indexOf(e) >= 0) +
          '">' +
          esc(sname(e)) +
          '</button>',
      )
      .join('') +
    '</dd><dt>기간</dt><dd class="tdates"><input class="inp' +
    (N.start ? '' : ' nod') +
    '" id="tn-start" type="date" value="' +
    esc(N.start) +
    '" aria-label="시작일"><span class="muted">~</span><input class="inp' +
    (N.due ? '' : ' nod') +
    '" id="tn-due" type="date" value="' +
    esc(N.due) +
    '" aria-label="마감일"></dd></dl><div class="row"><span class="small muted">' +
    (narrow() ? '' : 'Ctrl+Enter 등록 · Esc 닫기 · ') +
    '상태는 ‘요청’으로 시작해요' +
    '</span><span class="sp"></span><button class="btn sm ghost" data-act="tknew">취소</button><button class="btn sm" data-act="tkadd">등록</button></div></div>'
  );
}

/* 보기 (원제님 2026-12-17, 플로우처럼): [목록 | 간트차트 | 캘린더] · 목록 묶기 [안 묶음 | 상태 | 담당자 | 우선순위] — 기기에 기억 */
function lsGet(k, d) {
  try {
    return localStorage.getItem(k) || d;
  } catch {
    return d;
  }
}
function pjv() {
  return S.pjv || (S.pjv = lsGet('sodam_pjv', 'list'));
}
function tkg() {
  return S.tkg !== undefined ? S.tkg : (S.tkg = lsGet('sodam_tkg', ''));
}
/* 목록 정렬: '' 기본(상태 → 마감 → 우선순위) · new 최신순 · old 오래된순 — 기기에 기억 */
function tko() {
  return S.tko !== undefined ? S.tko : (S.tko = lsGet('sodam_tko', ''));
}
var NO = {};
function noTag(t) {
  return NO[t.id] ? '<small class="tkno">#' + NO[t.id] + '</small>' : '';
}
function viewBar() {
  var v = pjv();
  return (
    '<div class="pjvb"><div class="seg" role="group" aria-label="업무 보기">' +
    [
      ['list', '목록'],
      ['gantt', '간트차트'],
      ['cal', '캘린더'],
    ]
      .map(function (x) {
        return '<button data-act="pjv" data-v="' + x[0] + '" aria-pressed="' + (v === x[0]) + '">' + x[1] + '</button>';
      })
      .join('') +
    '</div>' +
    (v === 'list'
      ? '<label class="tkgl"><select class="inp" id="tko" aria-label="정렬">' +
        [
          ['', '상태·마감순'],
          ['new', '최신순'],
          ['old', '오래된순'],
        ]
          .map((x) => '<option value="' + x[0] + '"' + (tko() === x[0] ? ' selected' : '') + '>' + x[1] + '</option>')
          .join('') +
        '</select></label><label class="tkgl"><select class="inp" id="tkg" aria-label="목록 그룹">' +
        [
          ['', '그룹 없음'],
          ['st', '상태별'],
          ['who', '담당자별'],
          ['pri', '우선순위별'],
        ]
          .map(function (x) {
            return '<option value="' + x[0] + '"' + (tkg() === x[0] ? ' selected' : '') + '>' + x[1] + '</option>';
          })
          .join('') +
        '</select></label>'
      : '') +
    '</div>'
  );
}
/* 묶은 목록: 담당자가 여럿이면 사람마다 한 번씩 보여요 (플로우처럼) */
function groupsHTML(L, g) {
  var G;
  if (g === 'st')
    G = ST5.map(function (s) {
      return [s[1], L.filter((t) => stOf(t) === s[0])];
    });
  else if (g === 'pri')
    G = PRI.slice()
      .reverse()
      .map(function (p) {
        return [p[1], L.filter((t) => (PRL[t.pri] ? t.pri : 'mid') === p[0])];
      });
  else {
    var who = {};
    L.forEach(function (t) {
      (t.who || []).forEach(function (e) {
        who[e] = 1;
      });
    });
    G = Object.keys(who)
      .sort(function (a, b) {
        return a === S.email ? -1 : b === S.email ? 1 : sname(a).localeCompare(sname(b));
      })
      .map(function (e) {
        return [sname(e), L.filter((t) => (t.who || []).indexOf(e) >= 0)];
      });
    G.push(['담당 없음', L.filter((t) => !(t.who || []).length)]);
  }
  return G.filter((x) => x[1].length)
    .map(function (x) {
      return (
        '<div class="bdg"><b>' +
        esc(x[0]) +
        '</b> <span class="muted">' +
        x[1].length +
        '</span></div><div class="bdl">' +
        x[1].map(rowHTML).join('') +
        '</div>'
      );
    })
    .join('');
}
/* 프로젝트 캘린더: 달 이동 + 달력 + 고른 날 업무 */
function pjCalHTML(L) {
  var ym = S.pjym || (S.pjym = today().slice(0, 7)),
    y = +ym.slice(0, 4),
    m = +ym.slice(5);
  var h =
    '<div class="pjcal"><div class="calnav pjcn"><button class="ib" data-act="pjym" data-v="-1" aria-label="지난달">' +
    ic('back') +
    '</button><b>' +
    y +
    '년 ' +
    m +
    '월</b><button class="ib" data-act="pjym" data-v="1" aria-label="다음 달">' +
    ic('chev') +
    '</button><button class="chip" data-act="pjym" data-v="0">오늘</button></div>' +
    pjMonthHTML(L, ym, S.pjday, narrow());
  if (S.pjday) {
    var D = onDayOf(L)(S.pjday);
    h +=
      '<div class="bdg"><b>' +
      md(S.pjday) +
      '</b> <span class="muted">' +
      D.length +
      '</span></div>' +
      (D.length
        ? '<div class="bdl">' + D.map(rowHTML).join('') + '</div>'
        : '<p class="small muted">이날 걸친 업무가 없어요.</p>');
  }
  return h + '</div>';
}
function boardHTML() {
  var all = S.tasks,
    me = S.email,
    mine = all.filter(function (t) {
      return (t.who || []).indexOf(me) >= 0 && stOf(t) !== 'done';
    }).length,
    soon = soonDay(7),
    nsoon = all.filter(function (t) {
      return t.due && stOf(t) !== 'done' && t.due <= soon;
    }).length,
    f = S.tkf || 'all',
    s = S.tks || '',
    L = filtered();
  NO = numMap(all);
  var ro = roProj();
  var h =
    '<div class="page wide bdpage">' +
    (ro ? '<div class="robar">✅ 완료된 프로젝트예요 · 업무는 읽기만 할 수 있어요</div>' : '') +
    (ro
      ? ''
      : S.tknew
        ? newFormHTML()
        : '<button class="tkcompose" data-act="tknew">' +
          ic('edit') +
          '<span>새 업무 작성하기</span><small>제목 · 내용 · 담당 · 기간</small></button>');
  /* 거르기·보기를 한 줄에 (원제님 2026-12-19: 칩 두 줄 + 보기 줄이 무거웠음) */
  h +=
    '<div class="bdbar"><div class="seg bdfs" role="group" aria-label="업무 거르기">' +
    chip('tkf', 'all', f === 'all', '전체 <small>' + all.length + '</small>') +
    chip('tkf', 'me', f === 'me', '내 담당 <small>' + mine + '</small>') +
    chip('tkf', 'soon', f === 'soon', '마감 임박 <small>' + nsoon + '</small>') +
    '</div><select class="inp bdsel" id="tks" aria-label="상태"><option value="">상태 전체</option>' +
    ST5.map(function (st) {
      var n = all.filter(function (t) {
        return stOf(t) === st[0];
      }).length;
      return '<option value="' + st[0] + '"' + (s === st[0] ? ' selected' : '') + '>' + st[1] + ' ' + n + '</option>';
    }).join('') +
    '</select>' +
    (all.length ? viewBar() : '') +
    '</div>';
  if (!all.length)
    return (
      h +
      '<div class="bdempty"><b>아직 업무가 없어요</b><p class="small muted">‘업무 작성’에서 제목과 내용을 적고, 업무를 눌러 담당자·기간·세부업무·댓글로 함께 진행해요.</p></div></div>'
    );
  if (!L.length) return h + '<p class="small muted bdempty">조건에 맞는 업무가 없어요.</p></div>';
  if (pjv() === 'gantt')
    return h + ganttHTML(L, NO, { nw: narrow(), sel: S.task, key: S.view && S.view.id }) + '</div>';
  if (pjv() === 'cal') return h + pjCalHTML(L) + '</div>';
  if (!narrow())
    h +=
      '<div class="bdh"><span></span><span>업무</span><span>상태</span><span>우선순위</span><span>담당</span><span>진척</span><span>마감</span></div>';
  h += tkg() ? groupsHTML(L, tkg()) : '<div class="bdl">' + L.map(rowHTML).join('') + '</div>';
  return h + '</div>';
}
function rowHTML(t) {
  var st = stOf(t),
    nw = narrow(),
    sel = S.task === t.id,
    open = nw ? S.tkx === t.id : sel;
  var h =
    '<div class="bdi' +
    (open && !nw ? ' open' : '') +
    '"><div class="bdr' +
    (sel ? ' sel' : '') +
    (st === 'done' ? ' done' : '') +
    '"' +
    (nw ? '' : ' data-act="tkopen" data-id="' + esc(t.id) + '"') +
    '>' +
    (nw
      ? '<button class="bdx" data-act="tkx" data-id="' +
        esc(t.id) +
        '" aria-expanded="' +
        open +
        '" aria-label="세부업무 ' +
        (open ? '접기' : '펼치기') +
        '">' +
        ic('chev', open ? 'rot' : '') +
        '</button>'
      : '<span class="bdx" aria-hidden="true">' + ic('chev', open ? 'rot' : '') + '</span>') +
    '<button class="bdt" data-act="tkopen" data-id="' +
    esc(t.id) +
    '"' +
    (nw ? '' : ' aria-expanded="' + open + '"') +
    '>' +
    noTag(t) +
    '<span class="tt">' +
    esc(t.title) +
    '</span>' +
    (t.cc ? '<span class="cc">' + ic('reply') + num(t.cc) + '</span>' : '') +
    '</button>' +
    stPill(st) +
    priTag(t.pri) +
    people(t.who) +
    progBar(t) +
    dueTag(t) +
    '</div>';
  if (open && nw) h += '<div class="bdsub">' + subsHTML(t, true) + '</div>';
  /* PC: 그 자리에서 아래로 펼친 업무 카드 (처음 열 때만 펼치는 움직임) */
  if (open && !nw)
    h += '<div class="tkin' + (S.tkAnim === t.id ? ' anim' : '') + '"><div>' + cardHTML(t, true) + '</div></div>';
  return h + '</div>';
}
/* 그린 뒤: 펼친 카드가 화면 밖이면 보이게 · 펼치는 움직임은 한 번만 */
function tkAfter() {
  var el = document.querySelector('.bdi.open');
  if (!el) return;
  if (el.querySelector('.tkin.anim')) S.tkAnim = null;
  if (!S.tkScroll) return;
  S.tkScroll = null;
  var p = el.closest('.page');
  if (!p) return;
  var pr = p.getBoundingClientRect(),
    r = el.getBoundingClientRect();
  if (r.top < pr.top || r.top > pr.bottom - 160)
    p.scrollTo({ top: p.scrollTop + r.top - pr.top - 8, behavior: 'smooth' });
}
/* 세부업무 목록 (목록에서 펼칠 때·상세에서 같이 써요) */
function subsHTML(t, inList) {
  var L = (S.subs && S.subs[t.id]) || null,
    c = chan(S.view.id),
    mem = memOf(c);
  if (!L) return '<p class="small muted" style="margin:6px 0">불러오는 중…</p>';
  var h = '';
  L.forEach(function (x) {
    var l = late(x.due, x.done);
    h +=
      '<div class="sb' +
      (inList ? '' : ' ed') +
      (x.done ? ' done' : '') +
      '"><button class="sbck' +
      popStyle('sb' + x.id) +
      '" data-act="sbck" data-id="' +
      esc(t.id) +
      '" data-v="' +
      esc(x.id) +
      '" role="checkbox" aria-checked="' +
      !!x.done +
      '" aria-label="' +
      esc(x.title) +
      ' 완료"' +
      (roProj() ? ' disabled' : '') +
      '><span>' +
      (x.done ? ic('check') : '') +
      '</span></button>' +
      (inList
        ? '<span class="sbt">' + esc(x.title) + '</span>'
        : '<input class="inp sbt" data-id="' +
          esc(t.id) +
          '" data-v="' +
          esc(x.id) +
          '" value="' +
          esc(x.title) +
          '" maxlength="200" aria-label="세부업무 이름">') +
      (inList
        ? (x.who ? '<span class="sbw">' + pav(x.who) + esc(sname(x.who)) + '</span>' : '') +
          (x.due ? '<span class="due' + (l ? ' late' : '') + '">' + mdS(x.due) + '</span>' : '')
        : '<select class="inp sbw" data-id="' +
          esc(t.id) +
          '" data-v="' +
          esc(x.id) +
          '" aria-label="담당자"><option value="">담당 없음</option>' +
          mem
            .map(function (e) {
              return (
                '<option value="' + esc(e) + '"' + (x.who === e ? ' selected' : '') + '>' + esc(sname(e)) + '</option>'
              );
            })
            .join('') +
          '</select><input class="inp sbd' +
          (l ? ' late' : '') +
          (x.due ? '' : ' nod') +
          '" type="date" data-id="' +
          esc(t.id) +
          '" data-v="' +
          esc(x.id) +
          '" value="' +
          esc(x.due || '') +
          '" aria-label="마감일"><button class="sbdel" data-act="sbdel" data-id="' +
          esc(t.id) +
          '" data-v="' +
          esc(x.id) +
          '" aria-label="세부업무 삭제">' +
          ic('trash') +
          '</button>') +
      '</div>';
  });
  if (!L.length && inList)
    h += '<p class="small muted" style="margin:6px 0">세부업무가 없어요. 업무를 눌러 추가해요.</p>';
  if (!inList && !roProj())
    h +=
      '<div class="sbnew"><input class="inp" id="sb-new" data-id="' +
      esc(t.id) +
      '" placeholder="세부업무 추가 (Enter)" maxlength="200" aria-label="새 세부업무"><select class="inp" id="sb-new-who" aria-label="담당자"><option value="">담당 없음</option>' +
      mem
        .map(function (e) {
          return '<option value="' + esc(e) + '">' + esc(sname(e)) + '</option>';
        })
        .join('') +
      '</select><input class="inp nod" id="sb-new-due" type="date" aria-label="마감일"><button class="btn sm" data-act="sbadd" data-id="' +
      esc(t.id) +
      '">추가</button></div>';
  return h;
}
/* 업무 카드 한 장: 글(쓴 사람·제목·내용) → 상태·우선순위·담당·기간 → 세부업무 → 댓글
   inline = PC 목록 안에 펼친 것(댓글 입력칸도 카드 안) · 아니면 휴대폰 한 화면(입력칸은 맨 아래) */
function cardHTML(t, inline) {
  var c = chan(S.view.id),
    st = stOf(t),
    ro = roProj(),
    canDel = !ro && (isAdmin() || t.by === S.u.uid),
    edit = !ro && S.tked === t.id;
  var h =
    '<div class="tkd' +
    (inline ? ' inl' : '') +
    '"><div class="tkpost"><div class="tkmeta">' +
    av(t.by, 1) +
    '<b>' +
    esc(nameOf(t.by)) +
    '</b><span class="muted">' +
    dayLabel(t.at) +
    '</span><span class="sp"></span>' +
    (!ro && !edit
      ? '<button class="btn sm ghost" data-act="tked" data-id="' + esc(t.id) + '">' + ic('edit') + ' 수정</button>'
      : '') +
    (canDel && !edit
      ? '<button class="btn sm ' +
        (S.tkdel === t.id ? 'danger' : 'ghost') +
        '" data-act="tkdel" data-id="' +
        esc(t.id) +
        '">' +
        (S.tkdel === t.id ? '삭제 확인' : ic('trash')) +
        '</button>'
      : '') +
    '</div>';
  if (edit)
    h +=
      '<input class="inp tdt" id="td-title" maxlength="200" value="' +
      esc(t.title) +
      '" aria-label="업무 제목"><textarea class="inp tdm" id="td-memo" rows="5" maxlength="4000" placeholder="내용 (선택)" aria-label="업무 내용">' +
      esc(t.memo || '') +
      '</textarea><div class="row tkedb"><span class="small muted">' +
      (narrow() ? '' : 'Ctrl+Enter 저장 · Esc 취소') +
      '</span><span class="sp"></span><button class="btn sm ghost" data-act="tkedx">취소</button><button class="btn sm" data-act="tkeds" data-id="' +
      esc(t.id) +
      '">저장</button></div>';
  else
    h +=
      (inline ? '' : '<h3 class="tkh">' + esc(t.title) + '</h3>') +
      (t.memo
        ? '<div class="tkbody">' + fmt(t.memo) + '</div>'
        : '<p class="tkbody muted small">' +
          (ro ? '내용이 없어요.' : '내용이 없어요 · ‘수정’을 눌러 적어요.') +
          '</p>');
  h += '</div>' + (ro ? '<fieldset class="rofs" disabled>' : '');
  h += '<dl class="tkv"><dt>상태</dt><dd class="chips">';
  h += ST5.map(function (s2) {
    return (
      '<button class="chip st-' +
      s2[0] +
      '" data-act="tkst" data-id="' +
      esc(t.id) +
      '" data-v="' +
      s2[0] +
      '" aria-pressed="' +
      (st === s2[0]) +
      '">' +
      s2[1] +
      '</button>'
    );
  }).join('');
  h += '</dd><dt>우선순위</dt><dd class="chips">';
  h += PRI.map(function (p) {
    return (
      '<button class="chip pri-' +
      p[0] +
      '" data-act="tkpri" data-id="' +
      esc(t.id) +
      '" data-v="' +
      p[0] +
      '" aria-pressed="' +
      ((t.pri || 'mid') === p[0]) +
      '">' +
      p[1] +
      '</button>'
    );
  }).join('');
  h += '</dd><dt>담당자</dt><dd class="chips">';
  h += memOf(c)
    .concat(
      (t.who || []).filter(function (e) {
        return gone(e);
      }),
    )
    .map(function (e) {
      var on = (t.who || []).indexOf(e) >= 0;
      return (
        '<button class="chip who" data-act="tkwho" data-id="' +
        esc(t.id) +
        '" data-v="' +
        esc(e) +
        '" aria-pressed="' +
        on +
        '">' +
        (on ? pav(e) : '') +
        esc(sname(e)) +
        '</button>'
      );
    })
    .join('');
  h +=
    '</dd><dt>기간</dt><dd class="tdates"><input class="inp' +
    (t.start ? '' : ' nod') +
    '" id="td-start" type="date" value="' +
    esc(t.start || '') +
    '" aria-label="시작일"><span class="muted">~</span><input class="inp' +
    (late(t.due, st === 'done') ? ' late' : '') +
    (t.due ? '' : ' nod') +
    '" id="td-due" type="date" value="' +
    esc(t.due || '') +
    '" aria-label="마감일"></dd><dt>진척</dt><dd>' +
    progBar(t) +
    '</dd></dl>';
  h +=
    '<div class="tsec"><p class="lbl">세부업무 ' +
    (t.subN ? num(t.subD) + '/' + num(t.subN) : '') +
    '</p><div class="sbl">' +
    subsHTML(t, false) +
    '</div></div>';
  if (ro) h += '</fieldset>';
  return (
    h +
    '<div class="tsec tkcms"><p class="lbl">댓글 ' +
    (t.cc ? num(t.cc) : '') +
    '</p><div id="tkcm"></div>' +
    (inline ? compHTML('tkc', '댓글 달기 · @이름으로 멘션') : '') +
    '</div></div>'
  );
}
/* 휴대폰: 업무 카드 한 화면 */
function taskHTML() {
  var t = tk(S.task);
  if (!t || !S.view) return '';
  var no = numMap(S.tasks)[t.id];
  return (
    '<div class="top"><button class="back" data-act="tclose" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>업무' +
    (no ? ' <span class="muted">#' + no + '</span>' : '') +
    '</h2></div><div class="msgs" id="tkd">' +
    cardHTML(t, false) +
    '</div>' +
    compHTML('tkc', '댓글 달기')
  );
}
function renderCmts() {
  var el = document.getElementById('tkcm');
  if (!el) return;
  if (typingIn(el)) return redoLater('cmts', renderCmts);
  var box = document.getElementById('tkd'),
    near = box && box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  el.innerHTML = S.tcm.length
    ? S.tcm
        .map(function (x) {
          return (
            '<div class="cm" data-cid="' +
            esc(x.id) +
            '">' +
            av(x.uid, 1) +
            '<div><div class="hd"><b>' +
            esc(nameOf(x.uid)) +
            '</b><time>' +
            dayLabel(x.at) +
            ' ' +
            hm(x.at) +
            '</time>' +
            (!roProj() && (x.uid === S.u.uid || isAdmin())
              ? '<button class="x" data-act="cmdel" data-id="' +
                esc(x.id) +
                '">' +
                (S.cmdel === x.id ? '삭제 확인' : '삭제') +
                '</button>'
              : '') +
            '</div><div class="tx">' +
            fmt(x.text) +
            '</div>' +
            filesHTML(x.files, 'cm_' + x.id) +
            '</div></div>'
          );
        })
        .join('')
    : '<p class="small muted tkcm0">아직 댓글이 없어요. 진행 상황·질문을 남겨요.</p>';
  newIn(el, '.cm', 'data-cid', 'c:' + S.task);
  if (near && S.cmScroll) {
    box.scrollTop = box.scrollHeight;
  }
}

setPart('cmts', renderCmts);
export { boardHTML, taskHTML, renderCmts, tkAfter };
