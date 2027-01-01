/* 🔴 앱 아이콘 배지 (원제님 2026-12-31): 앱이 열려 있는 동안 확인할 것 수를 아이콘에 맞춰요
   숫자 = 내가 있는 채널·DM 의 안 읽은 메시지 + 안 본 활동 (functions/badgerules.js, 닫혀 있을 때 세는 서버와 같은 계산)
   알림을 켠 아이폰만 (안드로이드는 앱이 숫자를 정할 수 없어요) · 실제로 표시하는 곳 = web/public/badge.js */
import { S, chan, joined } from './state.js';
import { db } from './firebase.js';
import { ms } from './util.js';
import { ucount } from './unread.js';
import { isMuted } from './side.js';
import { on } from './feat.js';
import { POP } from './pop.js';
import { badgeOk, tellBadge } from './push.js';
import { badgeActs, chLive } from '../../functions/badgerules.js';

var T = null,
  LAST = '';
function countNow() {
  if (!on('icn')) return 0;
  var n = 0,
    conv = {}; /* 안 읽은 메시지를 세는 대화 */
  function add(k, c, col) {
    if (isMuted(k)) return;
    conv[k] = 1;
    n += ucount(k, c, db.collection(col).doc(c.id));
  }
  S.dms.forEach((d) => add('d_' + d.id, d, 'dms'));
  S.channels.forEach((c) => joined(c) && chLive(c, on('proj')) && add('c_' + c.id, c, 'channels'));
  var r = S.reads.act;
  return (
    n +
    badgeActs(
      S.acts.map((a) => ({ t: a.t, k: a.k, cid: a.cid, rid: a.rid, ms: a.at ? ms(a.at) : 0 })),
      r && r.at ? ms(r.at) : 0,
      { on: on, isProj: (cid) => (chan(cid) || {}).kind === 'proj', counted: (k) => !!conv[k] },
    )
  );
}
/* 그릴 때마다 불러요 · 데이터가 다 온 뒤, 1초 모아서, 바뀐 때만 보내요 (켜자마자 숫자가 튀지 않게) */
function iconBadge() {
  if (POP || !badgeOk()) return;
  clearTimeout(T);
  T = setTimeout(function () {
    if (!S.u || !S.loaded.dm || !S.loaded.ch || !S.loaded.act || !S.loaded.reads) return;
    var n = countNow(),
      k = S.u.uid + ':' + n;
    if (k === LAST || !badgeOk()) return;
    LAST = k;
    tellBadge(n);
  }, 1000);
}
/* 다시 열면: 닫혀 있는 동안 알림이 바꾼 숫자를 지금 수로 */
document.addEventListener('visibilitychange', function () {
  if (document.hidden) return;
  LAST = '';
  iconBadge();
});

export { iconBadge };
