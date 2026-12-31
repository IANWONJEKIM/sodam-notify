/* 알림 켜기 (이 기기) · 토큰 저장 · 알림 눌렀을 때 그 메시지로
   토큰: users/{uid}/tokens/{id} {t, at, dev} — 본인만 쓰고 읽어요(규칙) · 서버(Functions)가 이걸로 보내요
   아이폰은 '홈 화면에 추가'한 앱에서만 알림이 돼요(iOS 16.4+). */
import { db, FV, app, APP_NAME } from './firebase.js';
import { openFor } from './accounts.js';

/* 알림 켬 표시는 계정(칸)마다 따로 · 예전 키(sodam.push)는 기본 칸 것 */
var PK = 'sodam.push.' + APP_NAME;
function pkGet() {
  try {
    return localStorage.getItem(PK) || (APP_NAME === '[DEFAULT]' ? localStorage.getItem('sodam.push') : null);
  } catch {
    return null;
  }
}
function othersOn() {
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf('sodam.push.') === 0 && k !== PK) return true;
    }
  } catch {}
  return false;
}
import { toast, errMsg } from './util.js';
import { S } from './state.js';

var EMU = import.meta.env.VITE_EMU === '1';

function devName() {
  var ua = navigator.userAgent || '';
  return /iPhone|iPad/.test(ua) ? '아이폰' : /Android/.test(ua) ? '안드로이드' : /Mac/.test(ua) ? 'Mac' : 'PC';
}
function standalone() {
  return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
}
/* 이 기기 상태: on(켜짐) · off(아직) · denied(막힘) · nosupport(안 됨) · ios(홈 화면에 추가 필요) */
function pushState() {
  var ios = /iPhone|iPad/.test(navigator.userAgent || '');
  if (!('serviceWorker' in navigator) || !('Notification' in window) || !('PushManager' in window))
    return ios && !standalone() ? 'ios' : 'nosupport';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'granted' && S.pushOn) return 'on';
  return 'off';
}
function hash(s) {
  var h = 0;
  for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return 't' + (h >>> 0).toString(36) + s.length.toString(36);
}
var msgMod = null;
function messaging() {
  if (msgMod) return Promise.resolve(msgMod);
  return import('firebase/compat/messaging').then(function () {
    msgMod = app.messaging();
    return msgMod;
  });
}
function register() {
  return navigator.serviceWorker.register('sw.js', { scope: './' });
}
/* 권한 받고 토큰 저장 (버튼을 눌렀을 때만 · 처음 한 번) */
function enablePush(quiet) {
  if (EMU) {
    if (!quiet) toast('에뮬레이터에서는 알림 켜기를 테스트할 수 없어요 (진짜 앱에서 켜요)');
    return Promise.resolve(false);
  }
  var st = pushState();
  if (st === 'ios') {
    if (!quiet) toast('아이폰은 사파리 공유 버튼 → "홈 화면에 추가"로 설치한 앱에서 알림을 켤 수 있어요');
    return Promise.resolve(false);
  }
  if (st === 'nosupport') {
    if (!quiet) toast('이 브라우저는 알림을 받을 수 없어요');
    return Promise.resolve(false);
  }
  return (Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission())
    .then(function (p) {
      if (p !== 'granted') {
        if (!quiet) toast('알림이 허용되지 않았어요. 브라우저·휴대폰 설정에서 허용해 주세요');
        return false;
      }
      return Promise.all([register(), messaging()]).then(function (r) {
        return r[1].getToken({ vapidKey: SODAM_CFG.vapidKey, serviceWorkerRegistration: r[0] }).then(function (t) {
          if (!t) throw new Error('토큰을 받지 못했어요');
          S.pushOn = true;
          S.pushTok = t;
          foreground(r[1], r[0]);
          try {
            localStorage.setItem(PK, hash(t));
          } catch {}
          return db
            .collection('users')
            .doc(S.u.uid)
            .collection('tokens')
            .doc(hash(t))
            .set({ t: t, at: FV.serverTimestamp(), dev: devName() })
            .then(function () {
              if (!quiet) toast('이 기기에서 알림을 받아요');
              return true;
            });
        });
      });
    })
    .catch(function (e) {
      if (!quiet) toast('알림을 켜지 못했어요 · ' + (e && e.message ? e.message : errMsg(e)));
      return false;
    });
}
/* 🔴 아이콘 배지 (appbadge.js): 이 계정으로 알림을 켠 아이폰인지 · 숫자를 알림 받는 파일(sw.js)에 보내기 */
function badgeOk() {
  return devName() === '아이폰' && 'serviceWorker' in navigator && !!pkGet();
}
function tellBadge(n) {
  if (devName() !== '아이폰' || !('serviceWorker' in navigator) || !S.u) return;
  var m = { type: 'badge', uid: S.u.uid, n: n };
  navigator.serviceWorker
    .getRegistration('./')
    .then(function (r) {
      if (r && r.active) r.active.postMessage(m);
    })
    .catch(function () {});
}
/* 이 기기에서 알림 끄기: 토큰 지우기 */
function disablePush() {
  tellBadge(0);
  var id = (S.pushTok ? hash(S.pushTok) : null) || pkGet();
  try {
    localStorage.removeItem(PK);
    if (APP_NAME === '[DEFAULT]') localStorage.removeItem('sodam.push');
  } catch {}
  S.pushOn = false;
  /* 기기 토큰은 한 기기에 하나라서, 다른 계정이 알림을 켜 두었으면 토큰은 두고 내 계정 연결만 끊어요 */
  var p = msgMod && !othersOn() ? msgMod.deleteToken().catch(function () {}) : Promise.resolve();
  return p.then(function () {
    if (id)
      return db
        .collection('users')
        .doc(S.u.uid)
        .collection('tokens')
        .doc(id)
        .delete()
        .catch(function () {});
  });
}
/* 앱을 열 때: 이미 허용한 기기면 조용히 토큰을 새로 고쳐 둬요 */
function refreshPush() {
  var had = pkGet();
  if (!had || EMU || pushState() === 'nosupport' || Notification.permission !== 'granted') return;
  S.pushOn = true;
  enablePush(true);
}
/* 알림을 누르면 서비스 워커가 알려 줘요 → 그 메시지로 */
if ('serviceWorker' in navigator)
  navigator.serviceWorker.addEventListener('message', function (ev) {
    var d = ev.data || {};
    if (d.type !== 'open' || !d.link) return;
    if (openFor(d.link)) return;
    var i = d.link.indexOf('#');
    if (i >= 0) location.hash = d.link.slice(i);
  });

/* 앱 탭이 화면에 떠 있을 때 온 알림 (PC에서 탭을 열어 둔 채 다른 창을 쓰는 경우)
   - 앱 창을 보고 있지 않으면(다른 창·다른 프로그램) → 알림을 띄워요 (슬랙 PC 앱처럼)
   - 앱 창을 보고 있으면서 바로 그 대화를 보는 중이면 → 생략
   - 앱 창을 보고 있지만 다른 대화면 → 띄워요 */
var FG = false;
function sameConv(link) {
  var m = /#m\/(c|d)\/([^/]+)/.exec(link || '');
  return !!(m && S.view && S.view.k === m[1] && S.view.id === m[2]);
}
function foreground(msg, reg) {
  if (FG) return;
  FG = true;
  msg.onMessage(function (p) {
    var d = (p && p.data) || {};
    /* 아이콘 숫자는 열려 있는 앱이 직접 맞춰요 (appbadge.js) */
    if (document.hasFocus() && !document.hidden && sameConv(d.link)) return;
    reg.showNotification(d.title || '소담', {
      body: d.body || '',
      icon: 'sodam-192.png',
      badge: 'sodam-192.png',
      tag: d.tag || undefined,
      renotify: !!d.tag,
      data: { link: d.link || './' },
    });
  });
}

export { badgeOk, tellBadge, pushState, enablePush, disablePush, refreshPush };
