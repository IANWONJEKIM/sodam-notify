/* 예전 '소담상회' 알림 앱의 알림 담당(서비스 워커)은 정리했어요 (2026-12-02).
   예전 앱을 깔아 둔 휴대폰에서 이 파일을 다시 받으면 스스로 꺼져서, 예전 알림이 더 오지 않아요.
   새 앱의 알림은 /app/sw.js 가 맡아요. */
self.addEventListener('install', function () {
  self.skipWaiting();
});
self.addEventListener('activate', function (e) {
  e.waitUntil(
    self.registration.unregister().then(function () {
      return self.clients.matchAll({ type: 'window' }).then(function (cs) {
        cs.forEach(function (c) {
          c.navigate(c.url);
        });
      });
    }),
  );
});
