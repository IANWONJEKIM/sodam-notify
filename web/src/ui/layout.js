/* 사이드바 · 가운데 화면 */
import { calHTML, todoHTML, pjHomeHTML } from '../cal.js';
import { menuPanelHTML } from './sidemenu.js';
import { urgBarHTML, zzBadge } from './notify.js';
import { ic } from './icons.js';
import { db } from '../firebase.js';
import { esc, mdS, ms } from '../util.js';
import {
  isAdmin,
  nameOf,
  convRef,
  dmOther,
  dmOthers,
  dmName,
  joined,
  chan,
  dm,
  vis,
  sname,
  narrow,
  roleOf,
  roleOfEmail,
  S,
} from '../state.js';
import { ucount, cntHTML } from '../unread.js';
import { threadList } from '../threads.js';
import { av, pav, gav } from '../ui/common.js';
import { compHTML } from '../ui/compose.js';
import { boardHTML } from '../ui/board.js';
import { pjSplit } from '../resize.js';
import { botHTML, actTabHTML } from '../ui/tabs.js';
import { infoBtn, infoBox } from '../tabinfo.js';
import { homeOn } from '../ppcore.js';
import { adminSide } from '../admintab.js';
import { stockSide } from '../stock.js';
import { vmdSide } from '../vmd.js';
import { boardSide } from '../board.js';
import { peopleHomeHTML } from '../peopletab.js';
import { wfEditHTML, wfBtnHTML } from '../wf.js';
import { meEditHTML, setHTML } from './profile.js';
import { stBadge, stOf, stUntilLabel } from '../people.js';
import { side, ordered, isClosed } from '../side.js';
import { searchHTML } from '../search.js';
import { adminHTML, newdmHTML, csetHTML } from '../admin.js';

function convTitle(v) {
  if (!v) return '';
  if (v.k === 'c') {
    var c = chan(v.id);
    return (
      '<span class="muted">' +
      (c && c.kind === 'proj' ? '▦' : c && c.priv ? '🔒' : '#') +
      '</span> ' +
      esc(c ? c.name : '') +
      (c && c.kind === 'proj' && (c.start || c.end)
        ? '<small>' + mdS(c.start) + ' ~ ' + mdS(c.end) + (c.done ? ' · 완료' : '') + '</small>'
        : '') +
      (c && c.topic ? '<small>' + esc(c.topic) + '</small>' : '')
    );
  }
  var d = dm(v.id);
  if (d && d.g) return esc(dmName(d)) + '<small>그룹 DM · ' + (d.m || []).length + '명</small>';
  return d
    ? esc(nameOf(dmOther(d))) +
        zzBadge(dmOther(d)) +
        (dmOther(d) === S.u.uid
          ? ' <small>나에게 메모</small>'
          : roleOf(dmOther(d))
            ? '<small>' + esc(roleOf(dmOther(d))) + '</small>'
            : '')
    : 'DM';
}
/* 나 (사진·이름·로그아웃) */
/* 나: 누르면 '나' 메뉴 (상태·프로필·설정·로그아웃) */
function meHTML() {
  var st = stOf(S.u.uid);
  return (
    '<button class="me" data-act="memenu" aria-label="나 · 상태·프로필·설정">' +
    av(S.u.uid) +
    '<span class="nm"><b>' +
    esc(nameOf(S.u.uid)) +
    stBadge(S.u.uid) +
    '</b><br><span style="color:var(--side-muted);font-size:12px">' +
    (st ? esc(st.t || '') + (st.until ? ' · ' + esc(stUntilLabel(st)) : '') : '상태 설정') +
    '</span></span><span class="mechev">⋯</span></button>'
  );
}
/* 📁 프로젝트 (원제님 2026-12-18): 홈 목록 캘린더 아래 · 누르면 프로젝트 페이지 · 안 읽은 프로젝트 수 */
function pjSideHTML() {
  var L = S.channels.filter((c) => c.kind === 'proj' && joined(c) && vis(c));
  if (!L.length && !isAdmin()) return '';
  var sd = side(),
    n = L.filter(
      (c) =>
        c.done !== true &&
        sd.mute.indexOf('c_' + c.id) < 0 &&
        !(S.view && S.view.k === 'c' && S.view.id === c.id) &&
        ucount('c_' + c.id, c, db.collection('channels').doc(c.id)),
    ).length,
    on = S.view && (S.view.k === 'pjs' || (S.view.k === 'c' && (chan(S.view.id) || {}).kind === 'proj'));
  return (
    '<button class="si' +
    (on ? ' on' : '') +
    (n ? ' un' : '') +
    '" data-act="pjhome"><span class="hash">📁</span><span class="nm">프로젝트</span>' +
    cntHTML(n) +
    '</button>'
  );
}
/* 묶음별 지금 순서 (순서 바꾸기·끌어 놓기에서 써요) */
var GK = {};
/* 왼쪽 목록: 홈(즐겨찾기·내 섹션·채널·프로젝트·DM) / 활동.
   휴대폰은 아래 탭 막대를 붙이고, '나'는 홈 목록 맨 아래에 둬요 */
function sideHTML() {
  var ws =
      '<div class="ws"><img src="sodam-192.png" alt=""><b>소담</b><span class="sp"></span>' +
      infoBtn(S.tab === 'act' ? 'act' : 'home') +
      (narrow() ? '<button class="wsq" data-act="search" aria-label="검색">' + ic('search') + '</button>' : '') +
      '</div>' +
      infoBox(S.tab === 'act' ? 'act' : 'home'),
    foot = narrow() ? botHTML() : ''; /* PC 는 세로 막대 아래 내 사진 하나만 (사이드바 아래 '나' 줄은 겹쳐서 뺌) */
  if (S.tab === 'act') return ws + '<div class="slist tab">' + actTabHTML() + '</div>' + foot;
  var sd = side(),
    h =
      ws +
      '<div class="slist"><button class="si' +
      (S.view && S.view.k === 'cal' ? ' on' : '') +
      '" data-act="cal"><span class="hash">📅</span><span class="nm">캘린더</span></button>' +
      pjSideHTML() +
      '<button class="si' +
      (S.view && S.view.k === 'todo' ? ' on' : '') +
      '" data-act="todoopen"><span class="hash">✅</span><span class="nm">To Do List</span></button>' +
      /* 👥 직원 PEOPLE (원제님 2026-12-08: 탭 대신 To Do List 아래) */
      (homeOn()
        ? '<button class="si' +
          (S.view && S.view.k === 'people' ? ' on' : '') +
          '" data-act="pphome"><span class="hash">👥</span><span class="nm">PEOPLE</span></button>'
        : '');
  GK = {};
  /* 보일 수 있는 것들: 들어간 채널·프로젝트, 글이 있는 DM */
  var V = S.channels.filter(function (c) {
      return vis(c) && joined(c);
    }),
    INFO = {};
  V.forEach(function (c) {
    /* 프로젝트는 사이드바에 두지 않아요 → 홈 목록 '프로젝트' 페이지 (원제님 2026-12-18) */
    if (c.kind !== 'proj') INFO['c_' + c.id] = { t: 'ch', c: c };
  });
  S.dms.forEach(function (d) {
    var on = S.view && S.view.k === 'd' && S.view.id === d.id;
    /* 닫아 둔 DM은 새 메시지가 올 때까지 숨겨요 */
    if ((d.lastAt || on) && (on || !isClosed('d_' + d.id, ms(d.lastAt)))) INFO['d_' + d.id] = { t: 'dm', d: d };
  });
  /* 내가 참여한 스레드(내 글 포함)에 새 답글이 온 대화 → 줄에 🧵 (누르면 그 스레드, 원제님 2026-12-23) */
  var TN = {};
  threadList().forEach(function (x) {
    if (!x.nw) return;
    var tk = (x.t.k === 'c' ? 'c_' : 'd_') + x.t.cid;
    if (!TN[tk]) TN[tk] = { n: 0, v: [x.t.k, x.t.cid, x.t.mid].join('/') };
    TN[tk].n++;
  });
  function itemHTML(key, g) {
    var x = INFO[key],
      mu = sd.mute.indexOf(key) >= 0,
      on,
      n,
      icon,
      name;
    if (x.c) {
      var c = x.c;
      on = S.view && S.view.k === 'c' && S.view.id === c.id;
      n = (on && (!narrow() || S.pane === 'conv')) || mu ? 0 : ucount(key, c, db.collection('channels').doc(c.id));
      icon = '<span class="hash">' + (c.kind === 'proj' ? '▦' : c.priv ? '🔒' : '#') + '</span>';
      name = esc(c.name);
    } else {
      var d = x.d,
        os = dmOthers(d),
        o = os[0];
      on = S.view && S.view.k === 'd' && S.view.id === d.id;
      n = (on && (!narrow() || S.pane === 'conv')) || mu ? 0 : ucount(key, d, db.collection('dms').doc(d.id));
      icon = d.g ? gav(os) : av(o, 1);
      name = esc(d.g ? dmName(d) : nameOf(o)) + (d.g ? '' : stBadge(o)) + (!d.g && o === S.u.uid ? ' (나)' : '');
    }
    var re = S.reord === g,
      tn = TN[key];
    return (
      '<div class="si' +
      (on ? ' on' : '') +
      (n || tn ? ' un' : '') +
      (mu ? ' mu' : '') +
      '" role="button" tabindex="0" data-act="open" data-k="' +
      (x.c ? 'c' : 'd') +
      '" data-id="' +
      esc(x.c ? x.c.id : x.d.id) +
      '" data-sk="' +
      esc(key) +
      '" data-g="' +
      esc(g) +
      '"' +
      (!narrow() && !re ? ' draggable="true"' : '') +
      '>' +
      icon +
      '<span class="nm">' +
      name +
      '</span>' +
      (mu ? '<span class="mui" aria-label="음소거">🔕</span>' : '') +
      (tn
        ? '<button class="thn" data-act="gothread" data-v="' +
          esc(tn.v) +
          '" aria-label="새 스레드 답글 ' +
          tn.n +
          '개 보기" title="새 스레드 답글"><span>🧵' +
          (tn.n > 1 ? tn.n : '') +
          '</span></button>'
        : '') +
      cntHTML(n) +
      (re
        ? '<span class="mv"><button data-act="mvup" data-v="' +
          esc(key) +
          '" data-g="' +
          esc(g) +
          '" aria-label="위로">↑</button><button data-act="mvdn" data-v="' +
          esc(key) +
          '" data-g="' +
          esc(g) +
          '" aria-label="아래로">↓</button></span>'
        : '<button class="sim" data-act="simenu" data-v="' + esc(key) + '" aria-label="메뉴" title="메뉴">⋯</button>') +
      '</div>'
    );
  }
  /* 묶음 머리 + 항목들. 접어 두면 지금 보는 것·안 읽은 것만 보여요 */
  function group(g, title, keys, tools, empty) {
    keys = ordered(g, keys);
    GK[g] = keys;
    var shut = sd.shut.indexOf(g) >= 0,
      out =
        '<div class="sh" data-g="' +
        esc(g) +
        '"><button class="shb" data-act="shut" data-v="' +
        esc(g) +
        '" aria-expanded="' +
        !shut +
        '"><i>' +
        (shut ? '▸' : '▾') +
        '</i>' +
        title +
        '</button>' +
        (S.reord === g ? '<button class="done" data-act="reord" data-v="">완료</button>' : tools || '') +
        '</div>';
    keys.forEach(function (k) {
      var it = itemHTML(k, g);
      if (!shut || / on| un/.test(it.slice(0, 40))) out += it;
    });
    if (!keys.length && empty && !shut) out += empty;
    return out;
  }
  var used = {};
  sd.fav.forEach(function (k) {
    used[k] = 1;
  });
  sd.secs.forEach(function (x) {
    x.keys.forEach(function (k) {
      used[k] = 1;
    });
  });
  var favKeys = sd.fav.filter(function (k) {
    return INFO[k];
  });
  if (favKeys.length) h += group('fav', '⭐ 즐겨찾기', favKeys);
  sd.secs.forEach(function (x) {
    h += group(
      x.id,
      esc(x.name),
      x.keys.filter(function (k) {
        return INFO[k];
      }),
      '<button data-act="secmenu" data-v="' + esc(x.id) + '" title="섹션 메뉴" aria-label="섹션 메뉴">⋯</button>',
      '<p class="shint">' +
        (narrow() ? '채널·DM을 길게 눌러' : '채널·DM의 ⋯ (또는 끌어다 놓기)') +
        " → '섹션으로 옮기기'로 넣어요</p>",
    );
  });
  function rest(t) {
    return Object.keys(INFO).filter(function (k) {
      return INFO[k].t === t && !used[k];
    });
  }
  h += group(
    'ch',
    '채널',
    rest('ch'),
    '<button data-act="cset" data-v="pub" title="채널 만들기" aria-label="채널 만들기">+</button>',
  );
  /* 들어가지 않은 공개 채널을 미리 보는 중이면 잠깐 목록에 보여요 */
  var cv = S.view && S.view.k === 'c' && chan(S.view.id);
  if (cv && !joined(cv) && vis(cv) && cv.kind !== 'proj') {
    INFO['c_' + cv.id] = { t: 'ch', c: cv };
    h += itemHTML('c_' + cv.id, 'ch')
      .replace('class="si', 'class="si pv')
      .replace(' draggable="true"', '');
  }
  /* '채널 찾아보기' 줄은 뺐어요 (원제님 2026-12-02 · 처음 들어오면 공개 채널에 모두 자동으로 들어가요) */
  /* DM은 원래 최근 대화 순 (직접 순서를 바꾸면 그 순서) */
  h += group(
    'dm',
    '다이렉트 메시지',
    rest('dm'),
    '<button data-act="newdm" title="새 DM" aria-label="새 DM">+</button>',
  );
  h +=
    '<button class="si snew" data-act="secnew"><span class="hash">＋</span><span class="nm">섹션 만들기</span></button>';
  /* 관리 화면은 '관리자' 탭으로 옮겼어요 (원제님 2026-12-03) */
  return h + (narrow() ? meHTML() + '</div>' : '</div>') + foot;
}
function mainHTML() {
  var v = S.view;
  if (!v) return '<div class="top"><h2>소담</h2></div><div class="empty">왼쪽에서 채널이나 DM을 골라 주세요.</div>';
  if (v.k === 'admin')
    return (
      '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
      ic('back') +
      '</button><h2>관리</h2></div>' +
      adminHTML()
    );
  if (v.k === 'wfed')
    return (
      '<div class="top"><button class="back" data-act="admin" aria-label="관리로">' +
      ic('back') +
      '</button><h2>⚡ 워크플로' +
      (S.wfe && S.wfe.id ? ' 수정' : ' 만들기') +
      '</h2></div>' +
      wfEditHTML()
    );
  if (v.k === 'newdm')
    return (
      '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
      ic('back') +
      '</button><h2>새 DM</h2><button class="btn sm" data-act="dmgo"' +
      ((S.nd || []).length ? '' : ' disabled') +
      '>대화하기</button></div>' +
      newdmHTML()
    );
  if (v.k === 'cset') return csetHTML();
  if (v.k === 'browse')
    return (
      '<div class="top"><button class="back" data-act="back" aria-label="뒤로">' +
      ic('back') +
      '</button><h2>채널 찾아보기</h2></div>' +
      browseHTML()
    );
  if (v.k === 'cinfo') return cinfoHTML(chan(v.id));
  if (v.k === 'pins') return pinsHTML(v);
  if (v.k === 'me') return meEditHTML();
  if (v.k === 'search') return searchHTML();
  if (v.k === 'set') return setHTML();
  if (v.k === 'cal') return calHTML();
  if (v.k === 'todo') return todoHTML();
  if (v.k === 'pjs') return pjHomeHTML();
  if (v.k === 'people') return peopleHomeHTML();
  var c = v.k === 'c' ? chan(v.id) : null,
    d0 = v.k === 'd' ? dm(v.id) : null,
    ph =
      v.k === 'c'
        ? ((c || {}).name || '') + '에 메시지'
        : d0 && d0.g
          ? dmName(d0) + '에게 메시지'
          : nameOf(d0 ? dmOther(d0) : '') + '님에게 메시지';
  var pinb =
    '<button class="btn sm ghost' +
    (S.sp === 'pins' ? ' on' : '') +
    '" data-act="pins" title="고정된 메시지"' +
    (S.pins.length ? '' : ' hidden') +
    '>' +
    ic('pin') +
    ' <span class="n">' +
    S.pins.length +
    '</span></button>';
  /* 📝 캔버스: 이 대화에서 같이 쓰는 문서 (휴대폰은 그림만) */
  var cvb =
    v.k === 'c' || v.k === 'd'
      ? '<button class="btn sm ghost' +
        (S.cv ? ' on' : '') +
        '" data-act="' +
        (S.cv ? 'tclose' : 'cvopen') +
        '" aria-label="캔버스" title="캔버스 · 같이 쓰는 문서">' +
        ic('doc') +
        (narrow() ? '' : ' 캔버스') +
        '</button>'
      : '';
  /* 휴대폰은 ⚡ 와 ⋯ 만 (캔버스·고정·멤버·설정은 ⋯ 메뉴 안) → 채널 이름이 잘리지 않게 */
  var mob = narrow() && (v.k === 'c' || v.k === 'd');
  var tool =
    wfBtnHTML(c) +
    (mob ? '' : cvb + pinb) +
    (c && !mob
      ? '<button class="btn sm ghost' +
        (S.sp === 'cinfo' ? ' on' : '') +
        '" data-act="cinfo" data-id="' +
        esc(c.id) +
        '" title="멤버 · 채널 정보">' +
        ic('users') +
        ' ' +
        (c.mem || []).length +
        '</button>' +
        (isAdmin()
          ? '<button class="btn sm ghost' +
            (S.sp === 'cset' ? ' on' : '') +
            '" data-act="cset" data-id="' +
            esc(c.id) +
            '">설정</button>'
          : '')
      : '') +
    /* ⋯ 대화 메뉴 (즐겨찾기·섹션·음소거·나가기·DM 닫기) */
    (v.k === 'c' || v.k === 'd'
      ? '<button class="btn sm ghost' +
        (S.sp === 'menu' ? ' on' : '') +
        '" data-act="convmenu" data-v="' +
        esc(v.k + '_' + v.id) +
        '" aria-label="대화 메뉴" title="대화 메뉴">' +
        ic('more') +
        '</button>'
      : '');
  var h =
    '<div class="top"><button class="back' +
    (v.tab ? ' pjback' : '') +
    '" data-act="back" aria-label="' +
    (v.tab ? '프로젝트 목록으로' : '목록으로') +
    '" title="' +
    (v.tab ? '프로젝트 목록' : '') +
    '">' +
    ic('back') +
    '</button><h2>' +
    convTitle(v) +
    '</h2>' +
    tool +
    '</div>';
  if (v.tab) {
    var open = S.tasks.filter(function (t) {
        return t.st !== 'done';
      }).length,
      n = ucount('c_' + v.id, c, convRef(v));
    /* PC 넓은 화면: 탭 없이 왼쪽 업무 | 오른쪽 대화 (원제님 2026-12-07) */
    if (pjSplit())
      return (
        h +
        '<div class="pjsplit"><div class="pjt"><div class="pjh">업무 <b>' +
        open +
        '</b></div>' +
        boardHTML(c) +
        '</div><div class="pjc"><div class="pjh">대화' +
        (n ? ' ' + cntHTML(n) : '') +
        '</div><div class="msgs" id="msgs"></div>' +
        compHTML('ta', ph) +
        '</div></div>'
      );
    h +=
      '<div class="tabs" role="tablist"><button role="tab" data-act="tab" data-v="task" aria-selected="' +
      (v.tab === 'task') +
      '">업무 ' +
      open +
      '</button><button role="tab" data-act="tab" data-v="chat" aria-selected="' +
      (v.tab === 'chat') +
      '">대화' +
      (v.tab !== 'chat' && n ? ' ' + cntHTML(n) : '') +
      '</button></div>';
    if (v.tab === 'task') return h + boardHTML(c);
  }
  /* 들어가지 않은 공개 채널: 읽기만 하고 아래에 '들어가기' */
  if (c && !joined(c))
    return (
      h +
      '<div class="msgs" id="msgs"></div><div class="joinbar"><p><b># ' +
      esc(c.name) +
      '</b> 채널을 미리 보는 중이에요</p><div class="row"><button class="btn ghost" data-act="browse">채널 목록으로</button><button class="btn" data-act="cjoin" data-id="' +
      esc(c.id) +
      '">참여하기</button></div></div>'
    );
  return h + '<div class="msgs" id="msgs"></div>' + (d0 ? urgBarHTML(d0) : '') + compHTML('ta', ph);
}
/* 공개 채널 전체 목록 · 검색 (검색할 땐 아래 목록만 바꿔요: 한글 입력이 끊기지 않게) */
function browseHTML() {
  return (
    '<div class="page"><div class="card"><input class="inp" id="br-q" type="search" placeholder="채널 이름이나 설명으로 찾기" value="' +
    esc(S.bq || '') +
    '" autocomplete="off"><div id="br-list" class="stack">' +
    browseList() +
    '</div></div></div>'
  );
}
function browseList() {
  var q = String(S.bq || '')
      .trim()
      .toLowerCase(),
    L = S.channels.filter(function (c) {
      return !c.priv && c.kind !== 'proj';
    }),
    F = L.filter(function (c) {
      return !q || (String(c.name) + ' ' + String(c.topic || '')).toLowerCase().indexOf(q) >= 0;
    });
  return (
    '<p class="small muted" style="margin:0">공개 채널 ' +
    L.length +
    '개' +
    (q ? ' · 찾은 것 ' + F.length + '개' : '') +
    ' · 비공개 채널은 초대받아야 보여요</p>' +
    (F.length
      ? F.map(function (c) {
          var j = joined(c);
          return (
            '<div class="srow"><button class="who lk" data-act="open" data-k="c" data-id="' +
            esc(c.id) +
            '"><b># ' +
            esc(c.name) +
            (j ? ' <span class="pill ok">참여 중</span>' : '') +
            '</b><span class="small muted">멤버 ' +
            (c.mem || []).length +
            '명' +
            (c.topic ? ' · ' + esc(c.topic) : '') +
            '</span></button>' +
            (j
              ? '<button class="btn sm ghost" data-act="cleave" data-id="' + esc(c.id) + '">나가기</button>'
              : '<button class="btn sm" data-act="cjoin" data-id="' + esc(c.id) + '">참여하기</button>') +
            '</div>'
          );
        }).join('')
      : '<p class="muted" style="margin:0">' + (q ? '찾는 채널이 없어요.' : '아직 채널이 없어요.') + '</p>')
  );
}
/* PC 오른쪽 칸 (원제님 2026-12-08): 고정 · 멤버·채널 정보 · 채널 설정 · ⋯ 메뉴 — 대화는 그대로 두고 옆에 */
function spHTML() {
  var v = S.view || {};
  if (S.sp === 'pins') return pinsHTML({ ck: v.k, id: v.id }, true);
  if (S.sp === 'cinfo') return cinfoHTML(chan(v.id), true);
  if (S.sp === 'cset' && S.cf) return csetHTML();
  if (S.sp === 'menu') return menuPanelHTML();
  return '';
}
/* 고정된 메시지 목록 */
function pinsHTML(v, panel) {
  if (panel)
    return (
      '<div class="top"><h2>📌 고정된 메시지</h2><span class="sp"></span><button class="btn sm ghost" data-act="tclose">닫기</button></div><div class="page">' +
      pinsBody(v) +
      '</div>'
    );
  var back =
    '<button class="back" data-act="open" data-k="' +
    v.ck +
    '" data-id="' +
    esc(v.id) +
    '" aria-label="대화로">' +
    ic('back') +
    '</button>';
  var h =
    '<div class="top">' +
    back +
    '<h2>📌 고정된 메시지 <small>' +
    convTitle({ k: v.ck, id: v.id }).replace(/<small>.*<\/small>/, '') +
    '</small></h2><button class="btn sm ghost" data-act="open" data-k="' +
    v.ck +
    '" data-id="' +
    esc(v.id) +
    '">대화로</button></div><div class="page">';
  return h + pinsBody(v) + '</div>';
}
function pinsBody(v) {
  var h = '<div class="card">';
  if (!S.pins.length)
    h += '<p class="muted" style="margin:0">고정된 메시지가 없어요. 메시지 메뉴에서 📌 채널에 고정을 눌러요.</p>';
  S.pins.forEach(function (x) {
    h +=
      '<div class="srow"><button class="who lk" data-act="gomsg" data-v="' +
      esc([v.ck, v.id, x.id, ''].join('/')) +
      '"><b>' +
      av(x.uid, 1) +
      ' ' +
      esc(nameOf(x.uid)) +
      '</b><span class="pintx">' +
      esc(String(x.text || (x.fwd ? '↪ ' + (x.fwd.text || '') : '')).slice(0, 140)) +
      '</span><span class="small muted pinby">📌 ' +
      esc(nameOf(x.pinBy)) +
      '님이 고정</span></button></div>';
  });
  return h + '</div>';
}
/* 채널 정보 · 멤버 목록 · 나가기 */
function cinfoHTML(c, panel) {
  if (!c) return '<div class="top"><h2>채널</h2></div><div class="empty">채널을 찾을 수 없어요.</div>';
  var j = joined(c),
    proj = c.kind === 'proj',
    mem = (c.mem || []).slice().sort(function (a, b) {
      return String(sname(a)).localeCompare(String(sname(b)), 'ko');
    });
  var h =
    '<div class="top">' +
    (panel
      ? ''
      : '<button class="back" data-act="open" data-k="c" data-id="' +
        esc(c.id) +
        '" aria-label="채널로">' +
        ic('back') +
        '</button>') +
    '<h2>' +
    (proj ? '▦' : c.priv ? '🔒' : '#') +
    ' ' +
    esc(c.name) +
    '</h2>' +
    (panel ? '<span class="sp"></span><button class="btn sm ghost" data-act="tclose">닫기</button>' : '') +
    '</div><div class="page"><div class="card"><h3>' +
    (proj ? '프로젝트' : c.priv ? '비공개 채널' : '공개 채널') +
    '</h3>' +
    (c.topic ? '<p style="margin:0">' + esc(c.topic) + '</p>' : '') +
    '<p class="small muted" style="margin:0">' +
    (c.priv
      ? '멤버만 보고 쓸 수 있어요. 나가면 관리자가 다시 넣어 줘야 들어올 수 있어요.'
      : '모든 직원이 찾아서 들어올 수 있어요.') +
    '</p><div class="row"><span class="sp"></span>' +
    (isAdmin() ? '<button class="btn ghost" data-act="cset" data-id="' + esc(c.id) + '">설정</button>' : '') +
    (j
      ? S.cleave === c.id
        ? '<button class="btn danger" data-act="cleave" data-id="' + esc(c.id) + '">정말 나가기</button>'
        : '<button class="btn ghost" data-act="cleave" data-id="' + esc(c.id) + '">채널 나가기</button>'
      : !c.priv
        ? '<button class="btn" data-act="cjoin" data-id="' + esc(c.id) + '">참여하기</button>'
        : '') +
    '</div></div><div class="card"><h3>멤버 ' +
    mem.length +
    '명</h3><div class="plist">' +
    mem
      .map(function (e) {
        return (
          '<button disabled style="opacity:1">' +
          pav(e) +
          '<span><b>' +
          esc(sname(e)) +
          (e === S.email ? ' (나)' : '') +
          '</b><br><span class="small muted">' +
          esc(roleOfEmail(e)) +
          '</span></span></button>'
        );
      })
      .join('') +
    '</div></div></div>';
  return h;
}

/* 매장 도구 탭(STOCK·VMD·BOARD) 왼쪽 메뉴: 홈·활동과 같은 자리 */
var TOOLN = { stock: 'OPS', vmd: 'VMD', board: 'BOARD', admin: '관리자' };
function toolList(t) {
  return t === 'stock' ? stockSide() : t === 'vmd' ? vmdSide() : t === 'admin' ? adminSide() : boardSide();
}
/* 휴대폰: 매장 도구 화면 맨 위의 칸 이동 칩 (메뉴 목록을 거치지 않고 바로 내용 · 플로우처럼) */
function toolChipsHTML(t) {
  var list = toolList(t);
  /* ⓘ 는 칩 줄 밖 오른쪽에 붙여 둬요 (칩을 옆으로 밀어도 늘 보이게) */
  return (
    '<div class="tchipwrap"><nav class="tchipbar" aria-label="' +
    TOOLN[t] +
    ' 메뉴">' +
    list +
    '</nav>' +
    infoBtn(t) +
    '</div>' +
    infoBox(t)
  );
}
function toolSideHTML(t) {
  var ws =
      '<div class="ws"><img src="sodam-192.png" alt=""><b>' +
      TOOLN[t] +
      '</b><span class="sp"></span>' +
      infoBtn(t) +
      '</div>' +
      infoBox(t),
    foot = narrow() ? botHTML() : '',
    list = toolList(t);
  return ws + '<div class="slist">' + list + '</div>' + foot;
}
export { convTitle, sideHTML, mainHTML, browseList, GK, toolSideHTML, toolChipsHTML, spHTML };
