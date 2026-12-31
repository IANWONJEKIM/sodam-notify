/* 🔴 앱 아이콘 배지 (원제님 2026-12-31) — 알림 받는 파일(sw.js)이 불러요
   숫자를 정하는 곳은 여기 하나: 앱이 닫혀 있으면 알림에 담긴 수, 열려 있으면 앱이 보낸 수(web/src/appbadge.js)
   한 기기에 여러 계정이 있을 수 있어서 계정마다 기억해 두고 더해요 (기억 = 캐시 'sodam-badge') */
var BQ = Promise.resolve();
function iconBadge(uid, n) {
  if (!self.navigator.setAppBadge) return BQ;
  /* 알림이 겹쳐 와도 차례대로 */
  BQ = BQ.then(async function () {
    var c = await caches.open('sodam-badge'),
      key = 'badge/' + encodeURIComponent(uid);
    n = Math.max(0, Math.floor(+n) || 0);
    if (n) await c.put(key, new Response(String(n)));
    else await c.delete(key);
    var sum = 0;
    for (var q of await c.keys()) sum += +(await (await c.match(q)).text()) || 0;
    await (sum ? self.navigator.setAppBadge(sum) : self.navigator.clearAppBadge());
  }).catch(function () {});
  return BQ;
}
self.addEventListener('message', function (e) {
  var d = e.data || {};
  if (d.type === 'badge' && d.uid) e.waitUntil(iconBadge(d.uid, d.n));
});
