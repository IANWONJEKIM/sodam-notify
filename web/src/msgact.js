/* 메시지 다루기: 고정 · 나중에 보기 · 전달 · 링크 · 내 활동 기록 */
import { openTask } from './tasks.js';
import { stockGo } from './stock.js';
import { attGo } from './peopletab.js';
import { kudoGo } from './me.js';
import { db, FV } from './firebase.js';
import { toast, errMsg } from './util.js';
import { convRef, chan, dm, dmName, joined, S } from './state.js';
import { openConv, openThread } from './conv.js';
import { render } from './redraw.js';
import { on as featOn } from './feat.js';
import { boardGo } from './boardcore.js';
import { findMsg } from './convcore.js';

/* ── 고정 (대화방 멤버 누구나) ── */
function togglePin(id) {
  var x = findMsg(id);
  if (!x) return;
  var on = !x.pinAt;
  convRef()
    .collection('msgs')
    .doc(id)
    .update(on ? { pinAt: FV.serverTimestamp(), pinBy: S.u.uid } : { pinAt: FV.delete(), pinBy: FV.delete() })
    .then(
      function () {
        toast(on ? '📌 고정했어요' : '고정을 해제했어요');
      },
      function (e) {
        toast(errMsg(e));
      },
    );
}

/* ── 링크 · 글 복사 ── */
function msgLink(k, cid, mid, rid) {
  return location.origin + location.pathname + '#m/' + k + '/' + cid + '/' + mid + (rid ? '/' + rid : '');
}
function copy(text, done) {
  function ok() {
    toast(done);
  }
  if (navigator.clipboard && window.isSecureContext)
    return navigator.clipboard.writeText(text).then(ok, function () {
      fallback();
    });
  fallback();
  function fallback() {
    var t = document.createElement('textarea');
    t.value = text;
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.select();
    try {
      document.execCommand('copy');
      ok();
    } catch {
      toast('복사하지 못했어요');
    }
    t.remove();
  }
}
function copyLink(id, rid) {
  copy(msgLink(S.view.k, S.view.id, id, rid), '🔗 링크를 복사했어요');
}
function copyText(id, rid) {
  var x = findMsg(id, rid);
  if (x) copy(x.text || '', '글을 복사했어요');
}

/* 링크(#m/c/채널/메시지[/답글])로 들어오면 그 메시지로 가요 */
function readHash() {
  var h = location.hash || '',
    t = /^#t\/([^/]+)\/([^/]+)$/.exec(h); /* 업무 댓글 알림: #t/프로젝트/업무 */
  var st = /^#stock(?:\/(order|rcv|mv))?$/.exec(h); /* STOCK 알림: #stock/order · #stock/rcv · #stock/mv */
  if (st) return { k: 'tool', tab: 'stock', sub: st[1] || '' };
  if (h === '#people') return { k: 'tool', tab: 'people' }; /* OKR 체크인 알림 → BOARD → OKR */
  if (h === '#att' || h === '#att/adm') return { k: 'tool', tab: 'att', adm: h === '#att/adm' }; /* 출퇴근 알림 */
  if (h === '#kudo') return { k: 'tool', tab: 'kudo' }; /* 칭찬 알림 → 나 → 칭찬 */
  if (t) return { k: 'c', id: t[1], task: t[2] };
  var p = /^#p\/([^/]+)$/.exec(h); /* 프로젝트 초대 알림: #p/프로젝트 → 업무 */
  if (p) return { k: 'c', id: p[1], proj: true };
  var m = /^#m\/(c|d)\/([^/]+)\/([^/]+)(?:\/([^/]+))?$/.exec(h);
  return m ? { k: m[1], id: m[2], mid: m[3], rid: m[4] || '' } : null;
}
function jump(t) {
  if (!t) return;
  if (t.k === 'tool') {
    S.pendJump = null;
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    /* 알림을 눌렀는데 그 기능이 꺼져 있으면 알려만 줘요 */
    var fk = t.tab === 'people' ? 'okr' : t.tab === 'att' || t.tab === 'kudo' ? t.tab : t.sub || 'inv';
    if (!featOn(fk)) {
      toast('현재 사용하지 않는 기능이에요');
      return render();
    }
    if (t.tab === 'people') boardGo('okr');
    else if (t.tab === 'att') attGo(t.adm);
    else if (t.tab === 'kudo') kudoGo();
    else stockGo(t.sub);
    render();
    return;
  }
  var c = t.k === 'c' ? chan(t.id) : dm(t.id);
  if (!c && !(t.k === 'd' ? S.loaded.dm : S.loaded.ch)) {
    S.pendJump = t; /* 목록이 아직 안 왔으면 오면 다시 */
    return;
  }
  S.pendJump = null;
  if (!c) return toast('이 대화를 볼 수 없어요');
  if (c.kind === 'proj' && !featOn('proj')) {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    return toast('현재 사용하지 않는 기능이에요 · 프로젝트');
  }
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  /* 활동 탭에서 왔으면 활동 목록을 그대로 두고, 그 밖(도구 탭 등)에서는 홈으로 */
  if (S.tab !== 'act') S.tab = 'home';
  if (t.task) {
    /* 업무: 프로젝트의 업무 탭을 열고 그 업무 상세 */
    if (!(S.view && S.view.k === 'c' && S.view.id === t.id && S.view.tab === 'task'))
      openConv({ k: 'c', id: t.id, tab: 'task' });
    openTask(t.task);
    return;
  }
  if (t.proj) {
    openConv({ k: 'c', id: t.id, tab: 'task' });
    return;
  }
  if (t.mid) S.jump = { mid: t.mid, rid: t.rid, at: Date.now() };
  if (!(S.view && S.view.k === t.k && S.view.id === t.id))
    openConv({ k: t.k, id: t.id, tab: c.kind === 'proj' ? 'chat' : undefined });
  else {
    /* 이미 그 대화면 (휴대폰은 목록에서 대화 화면으로) 넘어가기만 */
    if (S.view.tab === 'task') S.view.tab = 'chat';
    S.pane = 'conv';
    render();
  }
  if (t.rid) openThread(t.mid);
}
window.addEventListener('hashchange', function () {
  var t = readHash();
  if (t && S.u) jump(t);
});

/* ── 전달: 다른 채널·DM으로 인용해서 보내요 ── */
function fwdTargets(q) {
  q = String(q || '')
    .trim()
    .toLowerCase();
  var L = [];
  S.channels.forEach(function (c) {
    if (joined(c)) L.push({ k: 'c', id: c.id, name: (c.kind === 'proj' ? '▦ ' : c.priv ? '🔒 ' : '# ') + c.name });
  });
  S.dms.forEach(function (d) {
    if (!d.lastAt) return;
    L.push({ k: 'd', id: d.id, name: '💬 ' + dmName(d) });
  });
  return L.filter(function (x) {
    return !q || x.name.toLowerCase().indexOf(q) >= 0;
  });
}
function forward(target, note) {
  var f = S.fwd;
  if (!f || !target) return;
  var src = f.x,
    ref = db.collection(target.k === 'c' ? 'channels' : 'dms').doc(target.id),
    m = {
      uid: S.u.uid,
      text: String(note || '')
        .trim()
        .slice(0, 4000),
      at: FV.serverTimestamp(),
      men: [],
      fwd: {
        uid: src.uid,
        text: String(src.text || '').slice(0, 1000),
        k: f.k,
        cid: f.cid,
        mid: f.mid,
        rid: f.rid || '',
        at: src.at || null,
      },
    };
  /* 사진·파일도 같이 전달 (같은 파일을 가리켜요) */
  if (src.files && src.files.length) {
    m.files = src.files;
    m.hasF = true;
  }
  S.fwd = null;
  ref
    .collection('msgs')
    .add(m)
    .then(function () {
      return ref.update({
        last:
          target.k === 'c' ? { by: S.u.uid } : { text: m.text ? m.text.slice(0, 80) : '↪ 전달한 메시지', by: S.u.uid },
        lastAt: FV.serverTimestamp(),
      });
    })
    .then(
      function () {
        toast('↪ ' + target.name.replace(/^\S+ /, '') + '에 전달했어요');
      },
      function (e) {
        toast('전달하지 못했어요 · ' + errMsg(e));
      },
    );
  render();
}

export { togglePin, copyLink, copyText, readHash, jump, fwdTargets, forward };
