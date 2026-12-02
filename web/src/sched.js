/* 예약 보내기 · 나중에 알려줘 (리마인더)
   - 저장만 앱이 하고, 정한 시각에 보내는 건 서버(Functions tick, 1분마다)가 해요
   - users/{uid}/sched/{id} {k, cid, th, text, men, files, at, st:'wait', made}
   - users/{uid}/rem/{id}   {k, cid, mid, rid, text, from, at, st:'wait', made}
   PC: 보내기 옆 ▾ · 휴대폰: 보내기 길게 누르기 · 메시지 메뉴 '나중에 알려줘' */
import { db, FV } from './firebase.js';
import { toast, errMsg, esc } from './util.js';
import { S, UN } from './state.js';
import { mentions, send } from './messages.js';
import { busy, takeFiles, hasPend } from './files.js';
import { findMsg } from './msgact.js';
import { render } from './ui/render.js';
import { renderOverlay } from './ui/overlay.js';
import { grow } from './ui/common.js';

function col(n) {
  return db.collection('users').doc(S.u.uid).collection(n);
}
/* 내 예약·리마인더 듣기 (data.js start에서) */
function listenSched() {
  S.sched = [];
  S.rems = [];
  UN.push(
    col('sched')
      .where('st', 'in', ['wait', 'sending', 'fail'])
      .onSnapshot(
        function (s) {
          S.sched = s.docs
            .map(function (d) {
              var o = d.data();
              o.id = d.id;
              return o;
            })
            .sort(function (a, b) {
              return a.at - b.at;
            });
          render();
        },
        function () {},
      ),
  );
  UN.push(
    col('rem')
      .where('st', '==', 'wait')
      .onSnapshot(
        function (s) {
          S.rems = s.docs
            .map(function (d) {
              var o = d.data();
              o.id = d.id;
              return o;
            })
            .sort(function (a, b) {
              return a.at - b.at;
            });
          if (S.actf === 'sch') render();
        },
        function () {},
      ),
  );
}
/* 지금 대화(·스레드)의 예약 수 */
function schedHere(w) {
  var v = S.view;
  if (!v) return [];
  return (S.sched || []).filter(function (x) {
    return x.k === v.k && x.cid === v.id && (w === 'tta' ? x.th === S.thread : !x.th) && x.st !== 'fail';
  });
}

/* ── 시각 고르기 ── */
function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
function at(dayPlus, h, m) {
  var d = new Date();
  d.setDate(d.getDate() + dayPlus);
  d.setHours(h, m || 0, 0, 0);
  return d.getTime();
}
function nextMon(h) {
  var d = new Date(),
    add = (8 - d.getDay()) % 7 || 7;
  return at(add, h);
}
function label(ms) {
  var d = new Date(ms),
    now = new Date(),
    t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(),
    days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - t0) / 864e5),
    h = d.getHours(),
    hm = (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + ':' + pad(d.getMinutes());
  var day =
    days === 0
      ? '오늘'
      : days === 1
        ? '내일'
        : d.getMonth() + 1 + '월 ' + d.getDate() + '일 (' + '일월화수목금토'[d.getDay()] + ')';
  return day + ' ' + hm;
}
function presets(m) {
  var now = Date.now(),
    L = [];
  if (m === 'rem') {
    L.push(['20분 뒤', now + 20 * 6e4], ['1시간 뒤', now + 36e5], ['3시간 뒤', now + 3 * 36e5]);
  } else {
    if (at(0, 14) - now > 15 * 6e4) L.push(['오늘 오후 2:00', at(0, 14)]);
    if (at(0, 18) - now > 15 * 6e4) L.push(['오늘 오후 6:00', at(0, 18)]);
  }
  L.push(['내일 오전 11:00', at(1, 11)], ['다음 주 월요일 오전 11:00', nextMon(11)]);
  return L;
}
function tpHTML() {
  var tp = S.tp,
    tomorrow = new Date(at(1, 11)),
    dv = tomorrow.getFullYear() + '-' + pad(tomorrow.getMonth() + 1) + '-' + pad(tomorrow.getDate());
  var title = tp.m === 'rem' ? '언제 알려 드릴까요?' : tp.m === 'move' ? '언제로 바꿀까요?' : '언제 보낼까요?';
  return (
    '<div class="ovbg" data-act="ovclose"></div><div class="sheet tp" role="dialog" aria-label="' +
    title +
    '"><div class="grab"></div><div class="sheet-q"><b>' +
    title +
    '</b></div><div class="sheet-list">' +
    presets(tp.m === 'rem' ? 'rem' : 'sched')
      .map(function (p) {
        return (
          '<button data-act="tpgo" data-v="' +
          p[1] +
          '"><span>⏰</span>' +
          esc(p[0]) +
          (/^(오늘|내일)/.test(p[0]) ? '' : '<small class="muted">' + esc(label(p[1])) + '</small>') +
          '</button>'
        );
      })
      .join('') +
    '</div><div class="tpc"><p class="lbl">직접 고르기</p><div class="row"><input class="inp" type="date" id="tp-d" value="' +
    dv +
    '" aria-label="날짜"><input class="inp" type="time" id="tp-t" value="11:00" step="300" aria-label="시각"><button class="btn" data-act="tpcustom">확인</button></div></div><button class="btn ghost sheet-x" data-act="ovclose">닫기</button></div>'
  );
}
function openTp(o) {
  S.sheet = S.menu = null;
  S.tp = o;
  renderOverlay();
}
function chosen(ms) {
  var tp = S.tp;
  if (!tp) return;
  if (!ms || ms < Date.now() + 30000) return toast('지금보다 뒤의 시각을 골라 주세요');
  S.tp = null;
  renderOverlay();
  if (tp.m === 'sched') makeSched(tp.w, ms);
  else if (tp.m === 'rem') makeRem(tp.id, tp.rid, ms);
  else if (tp.m === 'move')
    col('sched')
      .doc(tp.sid)
      .update({ at: ms })
      .then(function () {
        toast(label(ms) + '에 보낼게요');
      }, fail);
}
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}

/* 예약 만들기: 입력창 글 + 붙인 사진·파일 */
function makeSched(w, ms) {
  var t = document.getElementById(w),
    text = ((t && t.value) || '').replace(/\s+$/, '');
  if (!text.trim() && !hasPend(w)) return toast('보낼 글을 먼저 적어 주세요');
  if (busy(w)) return toast('사진·파일을 올리는 중이에요. 다 올라간 뒤에 예약해 주세요');
  var fs = takeFiles(w) || [],
    v = S.view,
    o = {
      k: v.k,
      cid: v.id,
      th: w === 'tta' ? S.thread || '' : '',
      text: text.slice(0, 4000),
      men: mentions(text),
      at: ms,
      st: 'wait',
      made: FV.serverTimestamp(),
    };
  if (fs.length) o.files = fs;
  col('sched')
    .add(o)
    .then(function () {
      toast(label(ms) + '에 보낼게요 ⏰');
    }, fail);
  if (t) {
    t.value = '';
    grow(t);
  }
}
function makeRem(id, rid, ms) {
  var x = findMsg(id, rid),
    v = S.view;
  if (!x || !v) return;
  var text = String(x.text || (x.files ? '사진·파일' : x.fwd ? '전달한 메시지' : ''))
    .replace(/\s+/g, ' ')
    .slice(0, 120);
  col('rem')
    .add({
      k: v.k,
      cid: v.id,
      mid: id,
      rid: rid || '',
      text: text,
      from: x.uid,
      at: ms,
      st: 'wait',
      made: FV.serverTimestamp(),
    })
    .then(function () {
      toast(label(ms) + '에 알려 드릴게요 ⏰');
    }, fail);
}
/* 예약 목록에서 '지금 보내기': 예약을 지우고 바로 보내요 */
function sendNow(sid) {
  var x = (S.sched || []).filter(function (s) {
    return s.id === sid;
  })[0];
  if (!x) return;
  var ref = col('sched').doc(sid);
  /* 서버가 이미 보내는 중이면 손대지 않아요 (같은 글이 두 번 가지 않게) */
  db.runTransaction(function (tx) {
    return tx.get(ref).then(function (d) {
      if (!d.exists || d.data().st !== 'wait') throw new Error('이미 보내는 중이에요');
      tx.delete(ref);
    });
  }).then(function () {
    /* 지금 보고 있는 대화면 그 대화로 (멘션 활동도 남게) */
    var v = S.view && S.view.k === x.k && S.view.id === x.cid ? S.view : { k: x.k, id: x.cid };
    send(x.text || '', x.th ? 'tta' : 'ta', x.files || [], { v: v, th: x.th || '', tk: null });
    toast('보냈어요');
  }, fail);
}

/* 클릭 처리 (events.js) */
function schedActs(a, b, id, v) {
  if (a === 'schopen') {
    var t = document.getElementById(v);
    if (!t || (!t.value.trim() && !hasPend(v))) {
      toast('보낼 글을 먼저 적어 주세요');
      return true;
    }
    openTp({ m: 'sched', w: v });
    return true;
  }
  if (a === 'remind') {
    openTp({ m: 'rem', id: id, rid: b.getAttribute('data-rid') || '' });
    return true;
  }
  if (a === 'schmove') {
    openTp({ m: 'move', sid: id });
    return true;
  }
  if (a === 'tpgo') {
    chosen(+v);
    return true;
  }
  if (a === 'tpcustom') {
    var d = document.getElementById('tp-d'),
      tm = document.getElementById('tp-t');
    if (!d || !d.value || !tm || !tm.value) return true;
    chosen(new Date(d.value + 'T' + tm.value).getTime());
    return true;
  }
  if (a === 'schdel' || a === 'remdel') {
    col(a === 'schdel' ? 'sched' : 'rem')
      .doc(id)
      .delete()
      .then(function () {
        toast('취소했어요');
      }, fail);
    return true;
  }
  if (a === 'schnow') {
    sendNow(id);
    return true;
  }
  if (a === 'schlist') {
    S.tab = 'act';
    S.actf = 'sch';
    S.pane = 'list';
    render();
    return true;
  }
  return false;
}

/* 휴대폰: 보내기 버튼을 길게 누르면 예약 */
var LPS = { t: null, fired: 0 };
document.addEventListener(
  'touchstart',
  function (ev) {
    var b = ev.target.closest && ev.target.closest('.cbox .send');
    if (!b) return;
    var w = b.getAttribute('data-v');
    if (w === 'tkc') return;
    clearTimeout(LPS.t);
    LPS.t = setTimeout(function () {
      LPS.fired = Date.now();
      var t = document.getElementById(w);
      if (t && (t.value.trim() || hasPend(w))) openTp({ m: 'sched', w: w });
      else toast('보낼 글을 먼저 적고 길게 눌러 주세요');
    }, 550);
  },
  { passive: true },
);
['touchend', 'touchmove', 'touchcancel'].forEach(function (n) {
  document.addEventListener(
    n,
    function () {
      clearTimeout(LPS.t);
    },
    { passive: true },
  );
});
/* 길게 눌러 예약 창을 연 직후의 '보내기' 클릭은 무시 */
function lpSendFired() {
  return Date.now() - LPS.fired < 800;
}

/* 예약·리마인더 목록 (활동 탭 ⏰ 칸) */
function schedListHTML(whereName) {
  var S1 = S.sched || [],
    R = S.rems || [];
  if (!S1.length && !R.length)
    return '<p class="tempty">예약한 메시지·리마인더가 없어요.<br>보내기 옆 ▾(휴대폰은 보내기 길게 누르기)로 예약하고,<br>메시지 메뉴의 "나중에 알려줘"로 리마인더를 만들어요.</p>';
  var h = '';
  if (S1.length)
    h +=
      '<p class="lbl schh">예약 메시지 ' +
      S1.length +
      '</p>' +
      S1.map(function (x) {
        return (
          '<div class="schrow' +
          (x.st === 'fail' ? ' fail' : '') +
          '"><div class="tb"><span class="t1"><b>' +
          esc(whereName(x.k, x.cid)) +
          (x.th ? ' · 스레드' : '') +
          '</b><time>' +
          (x.st === 'fail' ? '보내지 못했어요' : x.st === 'sending' ? '보내는 중' : esc(label(x.at))) +
          '</time></span><span class="t2">' +
          esc(x.text || '') +
          (x.files && x.files.length ? ' 📎' + x.files.length : '') +
          '</span></div><div class="row schbtns">' +
          (x.st === 'wait'
            ? '<button class="btn sm ghost" data-act="schnow" data-id="' +
              esc(x.id) +
              '">지금 보내기</button><button class="btn sm ghost" data-act="schmove" data-id="' +
              esc(x.id) +
              '">시간 바꾸기</button>'
            : '') +
          '<button class="btn sm ghost" data-act="schdel" data-id="' +
          esc(x.id) +
          '">' +
          (x.st === 'fail' ? '지우기' : '취소') +
          '</button></div></div>'
        );
      }).join('');
  if (R.length)
    h +=
      '<p class="lbl schh">나중에 알려줘 ' +
      R.length +
      '</p>' +
      R.map(function (x) {
        return (
          '<div class="schrow"><button class="tb lk" data-act="gomsg" data-v="' +
          esc([x.k, x.cid, x.mid, x.rid || ''].join('/')) +
          '"><span class="t1"><b>' +
          esc(whereName(x.k, x.cid)) +
          '</b><time>' +
          esc(label(x.at)) +
          '</time></span><span class="t2">' +
          esc(x.text || '') +
          '</span></button><div class="row schbtns"><button class="btn sm ghost" data-act="remdel" data-id="' +
          esc(x.id) +
          '">취소</button></div></div>'
        );
      }).join('');
  return h;
}
/* 입력창 위: 이 대화의 예약 수 */
function schedBarHTML(w) {
  var n = schedHere(w).length;
  return n ? '<button class="schbar" data-act="schlist">⏰ 이 대화에 예약 메시지 ' + n + '개 · 보기</button>' : '';
}

export { listenSched, schedActs, tpHTML, schedListHTML, schedBarHTML, lpSendFired, label as schedLabel };
