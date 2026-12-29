/* 메시지 목록 · 스레드 그리기 */
import { snapFields, syncEdit } from '../formkeep.js';
import { filesHTML, lpHTML } from './files.js';
import { ic } from './icons.js';
import { esc, ms, hm, dayKey, dayLabel, toast, EMO, EMOM } from '../util.js';
import { emoOf } from './emoji.js';
import { stBadge } from '../people.js';
import {
  isAdmin,
  nameOf,
  roleOf,
  userOfEmail,
  chan,
  dm,
  narrow,
  typingIn,
  redoLater,
  roProj,
  gone,
  goneUid,
  rootMsg,
  S,
} from '../state.js';
import { phoneUI } from '../pop.js';
import { av, fmt } from '../ui/common.js';
import { compHTML } from '../ui/compose.js';
import { newIn } from '../motion.js';
import { pollCardHTML } from '../poll.js';

/* 🔔 업무 알림 표 카드 (원제님 2026-12-17, 서버 functions/bizrules.js card · al: l 왼쪽 r 오른쪽 n 빨간 숫자 h 줄 안 바꿈)
   {t, kv[{k,v}]} = 항목|내용 · {t, th[], al, rows[{c[], hot}], more, ft} = 목록 표 */
function bizCardHTML(c, rnh) {
  var h = '<div class="bzc"><div class="bzh">' + esc(c.t || '') + rnh + '</div>';
  if (c.kv && c.kv.length)
    h +=
      '<table class="bzt kv">' +
      c.kv
        .map(function (r) {
          return '<tr><th scope="row">' + esc(r.k) + '</th><td>' + esc(r.v) + '</td></tr>';
        })
        .join('') +
      '</table>';
  if (c.rows && c.rows.length) {
    var al = c.al || '',
      cl = function (i) {
        var a = al[i];
        return a === 'r' ? ' class="r"' : a === 'n' ? ' class="r neg"' : a === 'h' ? ' class="nw"' : '';
      },
      thc = function (i) {
        var a = al[i];
        return a === 'r' || a === 'n' ? ' class="r"' : '';
      };
    h +=
      '<table class="bzt"><tr>' +
      (c.th || [])
        .map(function (t, i) {
          return '<th' + thc(i) + '>' + esc(t) + '</th>';
        })
        .join('') +
      '</tr>' +
      c.rows
        .map(function (r) {
          return (
            '<tr>' +
            (r.c || [])
              .map(function (v, i) {
                return '<td' + (i === 0 && r.hot ? ' class="neg nw"' : cl(i)) + '>' + esc(v) + '</td>';
              })
              .join('') +
            '</tr>'
          );
        })
        .join('') +
      '</table>';
  }
  if (c.more || c.ft)
    h += '<div class="bzf">' + (c.more ? '외 ' + c.more + '개' + (c.ft ? ' · ' : '') : '') + esc(c.ft || '') + '</div>';
  return h + '</div>';
}
import { listenMsgs as listenMore, reachLim } from '../conv.js';
import { convTitle } from './convtitle.js';
import { grow } from './grow.js';
import { isSaved } from '../saved.js';
import { setPart } from '../redraw.js';

function msgHTML(x, prev, rid, root) {
  /* 알림 줄 (그룹 DM 나가기 등) */
  if (x.sys === 'left') return '<div class="sysm">' + esc(nameOf(x.uid)) + '님이 나갔어요 · ' + hm(x.at) + '</div>';
  var cont =
      prev &&
      prev.uid === x.uid &&
      !prev.del &&
      !prev.sys &&
      ms(x.at) - ms(prev.at) < 5 * 6e4 &&
      dayKey(prev.at) === dayKey(x.at),
    mine = x.uid === S.u.uid,
    men = (x.men || []).indexOf(S.u.uid) >= 0 && !mine,
    ids = ' data-id="' + esc(rid ? S.thread : x.id) + '"' + (rid ? ' data-rid="' + esc(x.id) + '"' : ''),
    /* 답글 목록에서 rid 는 true(답글 표시)라서, 열림 상태 비교는 늘 이 글의 id로 해요 */
    key = x.id,
    pin = !rid && x.pinAt && !x.del,
    sv = !x.del && S.view && (S.view.k === 'c' || S.view.k === 'd') && isSaved(rid ? S.thread : x.id, rid ? x.id : ''),
    hl = S.jump && (rid ? S.jump.rid === x.id : !S.jump.rid && S.jump.mid === x.id);
  if (pin || sv) cont = false;
  var h =
    '<div class="m' +
    (cont ? ' cont' : '') +
    (men ? ' men' : '') +
    (pin ? ' pinned' : '') +
    (hl ? ' hl' : '') +
    (S.emo === key || S.menu === key ? ' act' : '') +
    '"' +
    ids +
    '>' +
    (pin || sv
      ? '<div class="mtag">' +
        (pin ? '<span>📌 ' + esc(nameOf(x.pinBy)) + '님이 고정함</span>' : '') +
        (sv ? '<span class="sv">🔖 나중에 보기</span>' : '') +
        '</div>'
      : '') +
    (x.bot
      ? x.bot.k === 'biz'
        ? '<span class="avb"><span class="av bot biz" aria-hidden="true">SODAM</span></span>'
        : '<span class="avb"><span class="av bot" aria-hidden="true">' +
          (x.bot.k === 'hook' ? '🔗' : '⚡') +
          '</span></span>'
      : '<button class="avb" data-act="prof" data-v="' +
        esc(x.uid) +
        '" aria-label="' +
        esc(nameOf(x.uid)) +
        ' 프로필">' +
        av(x.uid) +
        '</button>') +
    '<div>';
  if (!cont)
    h +=
      '<div class="hd">' +
      (x.bot
        ? '<b class="nmb">' +
          esc(x.bot.k === 'biz' ? 'SODAM STORE' : x.bot.n) /* 예전 업무 알림 글도 새 이름으로 (원제님 2026-12-17) */ +
          '</b><span class="pill">' +
          (x.bot.k === 'hook' ? '웹훅' : x.bot.k === 'biz' ? '자동' : '워크플로') +
          '</span>'
        : '<button class="nmb" data-act="prof" data-v="' +
          esc(x.uid) +
          '">' +
          esc(nameOf(x.uid)) +
          '</button>' +
          stBadge(x.uid) +
          /* 팀 · 직급 (원제님 2026-12-10: 이름 오른쪽에 작고 연하게) */
          (roleOf(x.uid) ? '<span class="mrole">' + esc(roleOf(x.uid)) + '</span>' : '')) +
      '<time>' +
      hm(x.at) +
      '</time></div>';
  if (S.edit === x.id)
    h +=
      '<div class="cbox" style="margin:4px 0"><textarea id="eta" rows="2">' +
      esc(x.text) +
      '</textarea></div><div class="row" style="margin-bottom:4px"><button class="btn sm ghost" data-act="edcancel">취소</button><button class="btn sm" data-act="edsave"' +
      ids +
      '>저장</button><span class="small muted">Enter 저장 · Esc 취소</span></div>';
  else {
    /* 읽음 숫자(카카오톡처럼): 보낸 사람 빼고 아직 안 읽은 사람 수 · 글 바로 뒤에, 모두 읽으면 안 보여요 */
    var rn = !rid && !root && !x.del ? unreadBy(x) : 0,
      rnh = rn
        ? ' <span class="rdn" title="읽지 않은 사람 ' +
          rn +
          '명" aria-label="읽지 않은 사람 ' +
          rn +
          '명">' +
          rn +
          '</span>'
        : '';
    h += x.del
      ? '<div class="tx del">삭제된 메시지예요</div>'
      : x.card
        ? bizCardHTML(x.card, rnh)
        : x.poll
          ? pollCardHTML(x, rnh)
          : (x.text || !x.fwd
              ? '<div class="tx">' + fmt(x.text) + (x.ed ? ' <span class="ed">(수정됨)</span>' : '') + rnh + '</div>'
              : '') + (x.fwd ? fwdHTML(x.fwd) + (x.text ? '' : '<div class="tx">' + rnh + '</div>') : '');
    if (!x.del && x.files) h += filesHTML(x.files, x.id);
    if (!x.del && x.lp && x.lp.length && !x.lpOff) h += lpHTML(x.lp, x.uid === S.u.uid ? ids : '');
  }
  var re = x.re || {},
    rk = rxList(x);
  if (rk.length)
    h +=
      '<div class="rx">' +
      rk
        .map(function (e) {
          var L = re[e[0]];
          return (
            '<button data-act="react" data-k="' +
            esc(e[0]) +
            '"' +
            ids +
            ' class="' +
            (L.indexOf(S.u.uid) >= 0 ? 'mine' : '') +
            '" data-who="' +
            esc(whoLine(L)) +
            '" aria-label="' +
            esc(whoLine(L)) +
            '">' +
            e[1] +
            ' ' +
            L.length +
            '</button>'
          );
        })
        .join('') +
      (x.del
        ? ''
        : '<button class="rxadd" data-act="epre"' +
          ids +
          ' title="반응 추가" aria-label="반응 추가">' +
          ic('smile') +
          '+</button>') +
      '</div>';
  if (!rid && !root && x.rc > 0)
    h +=
      '<button class="trl" data-act="thread" data-id="' +
      esc(x.id) +
      '">' +
      (x.ru || [])
        .slice(0, 3)
        .map(function (u) {
          return av(u, 1);
        })
        .join('') +
      '답글 ' +
      x.rc +
      '개 <small>' +
      (x.lastReplyAt ? dayLabel(x.lastReplyAt) + ' ' + hm(x.lastReplyAt) : '') +
      '</small></button>';
  /* PC: 마우스를 올리면 도구 막대 · 휴대폰은 길게 누르면 아래 메뉴(.acts는 숨김) */
  if (!x.del && !phoneUI())
    h +=
      '<div class="acts"><button data-act="emo"' +
      ids +
      ' title="반응" aria-label="반응">' +
      ic('smile') +
      '</button>' +
      (rid
        ? ''
        : '<button data-act="thread" data-id="' +
          esc(x.id) +
          '" title="답글" aria-label="답글">' +
          ic('reply') +
          '</button>') +
      '<button data-act="save"' +
      ids +
      ' title="' +
      (sv ? '저장 취소' : '나중에 보기') +
      '" aria-label="나중에 보기"' +
      (sv ? ' class="on"' : '') +
      '>' +
      ic('bookmark') +
      '</button><button data-act="menu"' +
      ids +
      ' title="더 보기" aria-label="더 보기">' +
      ic('more') +
      '</button></div>';
  if (S.menu === key && !phoneUI() && !!root === !!S.menuRoot)
    h += '<div class="mmenu" role="menu">' + menuItems(x, rid, ids) + '</div>';
  if (S.emo === x.id && !!root === !!S.emoRoot)
    h +=
      '<div class="emo">' +
      EMO.map(function (e) {
        return '<button data-act="react" data-k="' + e[0] + '"' + ids + '>' + e[1] + '</button>';
      }).join('') +
      '<button data-act="epre"' +
      ids +
      ' title="다른 이모지" aria-label="다른 이모지" class="more">➕</button></div>';
  return h + '</div></div>';
}
/* 반응: 예전 6개 먼저, 그 밖의 이모지는 그 뒤에 → [[열쇠, 이모지, uid 목록]] */
function rxList(x) {
  var re = (x && x.re) || {};
  return EMO.map(function (e) {
    return e[0];
  })
    .concat(
      Object.keys(re).filter(function (k) {
        return !EMOM[k];
      }),
    )
    .filter(function (k) {
      /* 반응 열쇠는 정해진 모양만 (이상한 열쇠는 안 그려요 · 화면에 넣는 글 보호) */
      return (EMOM[k] || /^e[0-9A-Fa-f_]{1,40}$/.test(k)) && Array.isArray(re[k]) && re[k].length;
    })
    .map(function (k) {
      return [k, emoOf(k), re[k]];
    });
}
/* 반응한 사람 한 줄 (PC 마우스 올리면 바로 보여요 · 원제님 2026-12-14) */
function whoLine(L) {
  var n = L.map(nameOf);
  return n.length > 10 ? n.slice(0, 10).join(', ') + ' 외 ' + (n.length - 10) + '명' : n.join(', ');
}
/* ⋯ 메뉴 · 휴대폰 아래 메뉴에 같이 쓰는 항목 */
function menuItems(x, rid, ids) {
  var mine = x.uid === S.u.uid,
    it = function (act, icon, label, cls) {
      return (
        '<button role="menuitem" data-act="' +
        act +
        '"' +
        ids +
        (cls ? ' class="' + cls + '"' : '') +
        '><span>' +
        icon +
        '</span>' +
        label +
        '</button>'
      );
    };
  /* 완료된 프로젝트: 고정·고치기·지우기 없음 */
  var ro = roProj();
  return (
    (rid || ro ? '' : it('pin', ic('pin'), x.pinAt ? '고정 해제' : '채널에 고정')) +
    it('remind', ic('clock'), '리마인더') +
    it('totodo', ic('check'), '할 일로 만들기') +
    it('fwd', ic('fwd'), '전달하기') +
    it('link', ic('link'), '링크 복사') +
    (rxList(x).length ? it('rxwho', ic('smile'), '반응한 사람 보기') : '') +
    (x.text ? it('copy', ic('copy'), '글 복사') : '') +
    (mine && !x.fwd && !x.poll && !ro ? it('edit', ic('edit'), '수정') : '') +
    (!ro && (mine || (isAdmin() && S.view.k === 'c')) ? it('del', ic('trash'), '삭제', 'bad') : '')
  );
}
function fwdHTML(f) {
  return (
    '<div class="fwdq"><div class="small muted">↪ ' +
    esc(nameOf(f.uid)) +
    '님 메시지 전달' +
    (f.at ? ' · ' + dayLabel(f.at) + ' ' + hm(f.at) : '') +
    '</div><div class="tx">' +
    fmt(f.text || '') +
    '</div><button class="lk small" data-act="gomsg" data-v="' +
    esc([f.k, f.cid, f.mid, f.rid || ''].join('/')) +
    '">원래 메시지 보기</button></div>'
  );
}
/* 이 대화의 멤버(uid): 채널은 들어간 사람(mem, Gmail → uid), DM은 m */
function convMembers() {
  var v = S.view;
  if (!v) return [];
  if (v.k === 'd') {
    var d = dm(v.id);
    return ((d && d.m) || []).filter(function (u) {
      return !goneUid(u);
    });
  }
  var c = chan(v.id);
  return ((c && c.mem) || [])
    .filter(function (e) {
      return !gone(e);
    })
    .map(function (e) {
      return userOfEmail(e);
    })
    .filter(Boolean);
}
function unreadBy(x) {
  if (!S.rd || x.sys) return 0;
  var t = ms(x.at);
  return convMembers().filter(function (u) {
    return u !== x.uid && !((S.rd[u] || 0) >= t);
  }).length;
}
function listHTML(L, rid) {
  var h = '',
    pd = '',
    nl = !rid && S.divAt;
  L.forEach(function (x, i) {
    var dk = dayKey(x.at);
    if (dk !== pd) {
      h += '<div class="day">' + dayLabel(x.at) + '</div>';
      pd = dk;
    }
    /* 마지막으로 읽은 뒤 처음 온 남의 메시지 앞에 '새 메시지' 줄 */
    if (nl && x.uid !== S.u.uid && ms(x.at) > S.divAt) {
      h += '<div class="newline" id="newline"><span>새 메시지</span></div>';
      nl = false;
    }
    h += msgHTML(x, i && dayKey(L[i - 1].at) === dk ? L[i - 1] : null, rid);
  });
  return h;
}
function threadHTML() {
  var root = rootMsg(S.thread);
  return (
    '<div class="top"><button class="back" data-act="tclose" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>스레드 <small>' +
    convTitle(S.view).replace(/<small>.*<\/small>/, '') +
    '</small></h2><button class="btn sm ghost" data-act="tclose" style="' +
    (narrow() ? 'display:none' : '') +
    '">닫기</button></div><div class="msgs" id="tmsgs">' +
    (root ? '<div class="troot">' + msgHTML(root, null, null, 1) + '</div>' : '') +
    '</div>' +
    compHTML('tta', '답글 달기')
  );
}
/* 화면 전체를 다시 그리면 채팅 칸이 새로 만들어져 스크롤이 0 → '맨 아래 근처'로 잘못 보고 맨 아래로 내려가던 것
   (원제님 2026-12-07: 두 번 톡톡 반응 뒤 가끔 맨 아래로) → 다시 그리기 전 자리를 적어 두고 그대로 되돌려요 */
var HOLD = {};
function posOf(id, key) {
  var el = document.getElementById(id);
  return el
    ? {
        key: key,
        top: el.scrollTop,
        h: el.scrollHeight,
        near: el.scrollHeight - el.scrollTop - el.clientHeight < 80,
      }
    : null;
}
function holdScroll(clear) {
  if (clear) return (HOLD = {}); /* 다 그린 뒤 남은 건 버려요 (나중에 엉뚱하게 쓰이지 않게) */
  HOLD.msgs = posOf('msgs', S.view ? S.view.k + '_' + S.view.id : '');
  HOLD.tmsgs = posOf('tmsgs', S.thread || '');
}
function takeHold(id, key) {
  var h = HOLD[id];
  HOLD[id] = null;
  return h && h.key === key ? h : null;
}
/* 같은 메시지를 고치는 중이면 버튼을 눌러 그릴 때도 지켜요 */
function keepEdit(el) {
  var ed = el.dataset.ed || '',
    kf = snapFields(el);
  el.dataset.ed = S.edit || '';
  S.lastEd = S.edit; /* 지금 그려진 수정칸 (render.js keepFields 도 같은 기준) */
  return function () {
    kf(
      (k) => k !== '#eta' || ed === (S.edit || ''),
      () => true,
    );
    syncEdit();
    var e = el.querySelector('#eta');
    if (e) grow(e);
  };
}
function renderMsgs() {
  var el = document.getElementById('msgs');
  if (!el) return;
  /* 메시지 고치는 칸에서 글을 치는 중이면 다 친 뒤에 (한글 조합이 끊기지 않게) */
  if (typingIn(el)) return redoLater('msgs', renderMsgs);
  var hold = takeHold('msgs', S.view ? S.view.k + '_' + S.view.id : '');
  var near = (hold ? hold.near : el.scrollHeight - el.scrollTop - el.clientHeight < 80) || S.atBottom;
  var h = S.more ? '<button class="more" data-act="more">이전 메시지 더 보기</button>' : '';
  h += S.msgs.length
    ? listHTML(S.msgs)
    : '<div class="empty">' + (S.view.k === 'c' ? '첫 메시지를 남겨 보세요.' : '아직 나눈 대화가 없어요.') + '</div>';
  var oh = hold ? hold.h : el.scrollHeight,
    ot = hold ? hold.top : el.scrollTop;
  /* 고치던 글·투표 항목 칸은 새 메시지가 와도 그대로 (formkeep.js) */
  var kf = keepEdit(el);
  el.innerHTML = h;
  kf();
  /* ⋯ 메뉴를 열고 닫을 때는 채팅을 움직이지 않아요 */
  if (S.menuKeep) {
    el.scrollTop = ot;
    fitMenu(el);
    doJump(el, false);
    jumpBtn();
    return;
  }
  var nlEl = document.getElementById('newline');
  if (S.divScroll && nlEl && S.msgs.length) {
    /* 처음 열 때 안 읽은 곳부터 보여요 */
    S.divScroll = false;
    S.atBottom = false;
    nlEl.scrollIntoView({ block: 'start' });
    el.scrollTop -= 8;
  } else if (near) {
    el.scrollTop = el.scrollHeight;
    S.atBottom = false;
  } else if (S.keepTop) {
    el.scrollTop = el.scrollHeight - oh + ot;
    S.keepTop = false;
  } else if (hold) {
    el.scrollTop = ot;
  }
  doJump(el, false);
  jumpBtn();
  /* 새로 온 메시지만 살짝 떠오르게 (motion.js) */
  newIn(el, '.m[data-id]:not([data-rid])', 'data-id', 'm:' + (S.view ? S.view.k + S.view.id : ''));
  if (S.thread) renderThread();
}
/* '안 읽은 메시지 ↑' 버튼: 구분선이 화면 위로 지나가 있으면 보여요 */
function jumpBtn() {
  var el = document.getElementById('msgs'),
    nlEl = document.getElementById('newline'),
    b = document.getElementById('jumpnew');
  if (!el) return;
  var show = nlEl && nlEl.offsetTop < el.scrollTop;
  if (!b && show) {
    b = document.createElement('button');
    b.id = 'jumpnew';
    b.className = 'jumpnew';
    b.setAttribute('data-act', 'jumpnew');
    b.textContent = '↑ 안 읽은 메시지';
    el.parentNode.insertBefore(b, el);
  }
  if (b) b.hidden = !show;
}
/* 링크·활동·고정에서 온 메시지로 스크롤하고 잠깐 밝게 */
function doJump(el, inThread) {
  var j = S.jump;
  if (!j || !!j.rid !== inThread || j.done) return;
  var t = el.querySelector('.m.hl');
  if (!t) {
    /* 오래된 메시지라 아직 안 불러왔으면 알려 줘요 (한 번만) */
    if (!inThread && S.msgs.length && !S.more && !j.told) {
      j.told = true;
      toast('메시지를 찾지 못했어요 (삭제됐을 수 있어요)');
    } else if (!inThread && S.more && Date.now() - j.at < 8000 && !S.loadingMore) {
      /* 더 위에 있으면 그 글이 있는 데까지 한 번에 불러와요 */
      S.loadingMore = true;
      S.keepTop = true;
      reachLim(j.mid).then(function (n) {
        S.loadingMore = false;
        if (S.jump !== j) return;
        if (!n) {
          j.told = j.done = true;
          return toast('메시지를 찾지 못했어요 (삭제됐거나 너무 오래됐어요)');
        }
        j.at = Date.now();
        S.lim = Math.max(S.lim, n);
        listenMore();
      });
    }
    return;
  }
  j.done = true;
  t.scrollIntoView({ block: 'center' });
  setTimeout(function () {
    if (S.jump === j) S.jump = null;
    t.classList.remove('hl');
  }, 2600);
}
function renderThread() {
  var el = document.getElementById('tmsgs');
  if (!el) return;
  if (typingIn(el)) return redoLater('thread', renderThread);
  var hold = takeHold('tmsgs', S.thread || '');
  var root = rootMsg(S.thread),
    near = (hold ? hold.near : el.scrollHeight - el.scrollTop - el.clientHeight < 80) && !S.menuKeep,
    ot = hold ? hold.top : el.scrollTop;
  var kf = keepEdit(el);
  el.innerHTML =
    (root ? '<div class="troot">' + msgHTML(root, null, null, 1) + '</div>' : '') +
    (S.replies.length
      ? '<div class="tcnt">답글 ' + S.replies.length + '개</div>' + listHTML(S.replies, true)
      : '<div class="empty" style="padding:20px">첫 답글을 달아 보세요.</div>');
  kf();
  if (near) el.scrollTop = el.scrollHeight;
  else if (S.menuKeep || hold) el.scrollTop = ot;
  fitMenu(el);
  doJump(el, true);
  newIn(el, '.m[data-rid]', 'data-rid', 'r:' + S.thread);
}
/* 메뉴가 화면 아래로 넘치면 위로 열어요 (채팅을 밀어 올리지 않게) */
function fitMenu(el) {
  var mn = el.querySelector('.mmenu');
  if (!mn) return;
  if (mn.getBoundingClientRect().bottom > el.getBoundingClientRect().bottom - 4) mn.classList.add('up');
}

setPart('msgs', renderMsgs);
setPart('thread', renderThread);
export { rxList, menuItems, listHTML, threadHTML, renderMsgs, renderThread, jumpBtn, holdScroll };
