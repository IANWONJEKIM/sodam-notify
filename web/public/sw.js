/* 소담상회 새 앱 · 알림 받기 (서비스 워커, 범위 /app/)
   서버는 data만 보내고, 앱이 화면에 떠 있지 않을 때 여기서 알림을 띄워요.
   알림을 누르면: 열린 앱이 있으면 그 창에서 그 메시지로, 없으면 새로 열어요. */
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
importScripts('../config.js');
importScripts('badge.js');

firebase.initializeApp(self.SODAM_CFG.firebase);
var messaging = firebase.messaging();

messaging.onBackgroundMessage(function (p) {
  var d = (p && p.data) || {};
  var shown = self.registration.showNotification(d.title || '소담', {
    body: d.body || '',
    icon: 'sodam-192.png',
    badge: 'sodam-192.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { link: d.link || './' },
  });
  /* 아이콘 숫자 (서버가 센 확인할 것 수 · badge.js) */
  return d.uid && d.n != null ? Promise.all([shown, iconBadge(d.uid, d.n)]) : shown;
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var link = (e.notification.data && e.notification.data.link) || './';
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.url.indexOf(self.registration.scope) === 0 && 'focus' in c) {
          c.postMessage({ type: 'open', link: link });
          return c.focus();
        }
      }
      return clients.openWindow(link);
    }),
  );
});
self.addEventListener('install', function () {
  self.skipWaiting();
});
self.addEventListener('activate', function (e) {
  e.waitUntil(clients.claim());
});
