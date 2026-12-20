/* 설정의 '알림' 칸 · 💤 표시 · 알림 잠깐 끄기 · DM '그래도 알리기'
   규칙은 functions/decide.js (서버와 같은 것)를 그대로 써요 */
import { onActs } from '../acts.js';
import { esc, toast } from '../util.js';
import { nameOf, dmOthers, S } from '../state.js';
import { setPref } from '../people.js';
import { render } from '../redraw.js';
import { ntOf, ntState, spanMin, spanOk, MIN_HOURS } from '../../../functions/decide.js';
import { pushState, enablePush, disablePush } from '../push.js';

var WD7 = ['일', '월', '화', '수', '목', '금', '토'];

function myNt() {
  var u = S.users[S.u.uid] || {};
  return ntOf(u.prefs);
}
function hhmm(ms) {
  var d = new Date(ms + 9 * 3600000);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}
/* 이 사람이 지금 알림을 안 받으면 💤 와 이유 */
function zz(uid) {
  var u = S.users[uid];
  if (!u) return null;
  var st = ntState(u.prefs, Date.now());
  if (st.on) return null;
  var n = ntOf(u.prefs);
  return {
    why: st.why,
    text:
      st.why === 'off'
        ? '알림을 꺼 두었어요'
        : st.why === 'pause'
          ? hhmm(st.until) + '까지 알림을 잠깐 꺼 두었어요'
          : st.why === 'dayoff'
            ? '오늘은 휴무일이라 알림을 안 받아요'
            : '알림 시간(' + n.from + '~' + n.to + ')이 아니에요',
  };
}
function zzBadge(uid) {
  var z = zz(uid);
  return z ? ' <span class="zz" title="' + esc(z.text) + '" aria-label="' + esc(z.text) + '">💤</span>' : '';
}

function timeOpts(cur) {
  var h = '';
  for (var m = 0; m < 1440; m += 30) {
    var v = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    h += '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + v + '</option>';
  }
  return h;
}
function deviceRow() {
  var st = pushState(),
    txt = {
      on: '이 기기에서 알림을 받고 있어요',
      off: '이 기기는 아직 알림이 꺼져 있어요',
      denied: '브라우저·휴대폰 설정에서 이 사이트 알림이 막혀 있어요',
      nosupport: '이 브라우저는 알림을 받을 수 없어요',
      ios: '아이폰은 사파리 공유 버튼 → "홈 화면에 추가"로 설치한 앱에서 알림을 켤 수 있어요',
    }[st];
  return (
    '<div class="ntdev"><span class="small">' +
    esc(txt) +
    '</span>' +
    (st === 'on'
      ? '<button class="btn sm ghost" data-act="ntdev" data-v="off">이 기기 끄기</button>'
      : st === 'off'
        ? '<button class="btn sm" data-act="ntdev" data-v="on">알림 켜기</button>'
        : '') +
    '</div>'
  );
}
function ntCardHTML(seg) {
  var n = myNt(),
    st = zz(S.u.uid),
    span = spanMin(n.from, n.to);
  var h = '<div class="card ntcard"><h3>알림</h3>' + deviceRow();
  h +=
    '<p class="lbl">무엇을 받을까요</p>' +
    seg('nt.mode', n.mode, [
      ['all', '모든 새 메시지'],
      ['men', '멘션·DM·내 스레드만'],
      ['off', '끄기'],
    ]);
  h +=
    '<p class="lbl">키워드 알림 <span class="muted">(이 단어가 들어간 메시지가 오면 알려 드려요 · 음소거한 채널 빼고)</span></p><div class="chips kwl">' +
    n.kw
      .map(function (k, i) {
        return (
          '<span class="chip kwc">' +
          esc(k) +
          '<button data-act="kwdel" data-v="' +
          i +
          '" aria-label="' +
          esc(k) +
          ' 빼기">×</button></span>'
        );
      })
      .join('') +
    '</div><div class="kwadd"><input class="inp" id="nt-kw" maxlength="20" placeholder="예: 입고, 재고, 포스" autocomplete="off"><button class="btn sm" data-act="kwadd">더하기</button></div>';
  h +=
    '<p class="lbl">알림 받는 시간 <span class="muted">(최소 ' +
    MIN_HOURS +
    '시간 · 지금 ' +
    Math.floor(span / 60) +
    '시간' +
    (span % 60 ? ' ' + (span % 60) + '분' : '') +
    ')</span></p><div class="ntt"><select class="inp" id="nt-from" data-k="from" aria-label="시작">' +
    timeOpts(n.from) +
    '</select><span class="muted">~</span><select class="inp" id="nt-to" data-k="to" aria-label="끝">' +
    timeOpts(n.to) +
    '</select></div>';
  h += '<p class="lbl">내 휴무 요일</p><div class="chips">';
  WD7.forEach(function (d, i) {
    h +=
      '<button class="chip" data-act="ntoff" data-v="' +
      i +
      '" aria-pressed="' +
      (n.off.indexOf(i) >= 0) +
      '">' +
      d +
      '</button>';
  });
  h += '</div>';
  h +=
    '<label class="row small ntck"><input type="checkbox" data-act="prefck" data-k="nt.offOK"' +
    (n.offOK ? ' checked' : '') +
    '><span>휴무일에도 알림 받기</span></label>' +
    '<label class="row small ntck"><input type="checkbox" data-act="prefck" data-k="nt.urgOK"' +
    (n.urgOK ? ' checked' : '') +
    '><span>급한 DM(보낸 사람이 "그래도 알리기")은 알림 시간 밖에도 받기</span></label>';
  h +=
    '<p class="lbl">알림 잠깐 끄기</p><div class="chips">' +
    [
      ['30', '30분'],
      ['60', '1시간'],
      ['tmr', '내일 ' + n.from + '까지'],
    ]
      .map(function (x) {
        return '<button class="chip" data-act="ntpause" data-v="' + x[0] + '">' + x[1] + '</button>';
      })
      .join('') +
    (n.pause > Date.now()
      ? '<button class="chip" data-act="ntpause" data-v="0" aria-pressed="true">다시 켜기</button>'
      : '') +
    '</div>';
  h +=
    '<p class="small ntnow">' +
    (st ? '💤 ' + esc(st.text) + '. 그동안 온 메시지는 안 읽음으로 쌓여요.' : '🔔 지금 알림을 받고 있어요.') +
    '</p></div>';
  return h;
}

/* 내일 알림 시작 시각 (한국 시각) */
function tomorrowAt(hm) {
  var now = Date.now(),
    d = new Date(now + 9 * 3600000),
    p = hm.split(':');
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, +p[0] - 9, +p[1] || 0);
}
function ntActs(a, b, id, v) {
  if (a === 'ntdev') {
    (v === 'on' ? enablePush(false) : disablePush()).then(function () {
      render();
    });
    return true;
  }
  if (a === 'ntoff') {
    var off = myNt().off.slice(),
      i = off.indexOf(+v);
    i >= 0 ? off.splice(i, 1) : off.push(+v);
    setPref('nt.off', off.sort());
    return true;
  }
  if (a === 'ntpause') {
    var until = v === '0' ? 0 : v === 'tmr' ? tomorrowAt(myNt().from) : Date.now() + +v * 60000;
    setPref('nt.pause', until);
    toast(until ? hhmm(until) + '까지 알림을 꺼요' : '알림을 다시 켰어요');
    return true;
  }
  if (a === 'kwadd') {
    addKw();
    return true;
  }
  if (a === 'kwdel') {
    var L = myNt().kw.slice();
    L.splice(+v, 1);
    setPref('nt.kw', L);
    return true;
  }
  if (a === 'urg') {
    S.urg = !S.urg;
    render();
    return true;
  }
  return false;
}
/* 키워드 더하기 (쉼표로 여러 개 · 20개까지 · 같은 단어는 한 번) */
function addKw() {
  var el = document.getElementById('nt-kw');
  if (!el) return;
  var L = myNt().kw.slice();
  el.value.split(/[,，]/).forEach(function (k) {
    k = k.trim().slice(0, 20);
    if (
      k &&
      L.length < 20 &&
      !L.some(function (x) {
        return x.toLowerCase() === k.toLowerCase();
      })
    )
      L.push(k);
  });
  el.value = '';
  setPref('nt.kw', L);
}
document.addEventListener('keydown', function (ev) {
  if (ev.target && ev.target.id === 'nt-kw' && ev.key === 'Enter' && !ev.isComposing) {
    ev.preventDefault();
    addKw();
  }
});
/* 알림 시간 고르기: 최소 9시간이 안 되면 되돌려요 */
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (t.id !== 'nt-from' && t.id !== 'nt-to') return;
  var n = myNt(),
    from = t.id === 'nt-from' ? t.value : n.from,
    to = t.id === 'nt-to' ? t.value : n.to;
  if (!spanOk(from, to)) {
    toast('알림 받는 시간은 최소 ' + MIN_HOURS + '시간이에요');
    t.value = t.id === 'nt-from' ? n.from : n.to;
    return;
  }
  setPref('nt.' + t.getAttribute('data-k'), t.value);
});

/* DM: 상대가 지금 알림을 안 받으면 입력창 위에 안내 + '그래도 알리기' */
function urgBarHTML(d) {
  if (!d) return '';
  var off = dmOthers(d).filter(function (u) {
    var z = u !== S.u.uid && zz(u);
    return z && z.why !== 'off';
  });
  if (!off.length) {
    S.urg = false;
    return '';
  }
  var who = off.length === 1 ? nameOf(off[0]) + '님은' : off.length + '명은';
  return (
    '<div class="urgbar"><span>💤 ' +
    esc(who) +
    ' 지금 알림을 안 받아요</span><button class="chip" data-act="urg" aria-pressed="' +
    !!S.urg +
    '">' +
    (S.urg ? '🔔 그래도 알리기 켜짐' : '그래도 알리기') +
    '</button></div>'
  );
}

onActs('notify', 30, ntActs);
export { ntCardHTML, zzBadge, urgBarHTML };
