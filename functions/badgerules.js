/* 🔴 앱 아이콘 배지 숫자 (원제님 2026-12-31) — 앱(web/src/appbadge.js)과 서버(badge.js)가 같이 써요 · 테스트 tests/badge.test.js
   숫자 = 안 읽은 DM 메시지 수 + 아직 안 본 활동 수 (홈·활동 탭의 숫자와 같은 기준)
   채널의 일반 대화 · OPS·VMD 숫자는 세지 않아요 (늘 커서 금방 안 보게 됨) */
/* 이 활동을 보여 줄까: 꺼 둔 기능에서 온 활동은 숨겨요 · on(기능) · isProj(채널 id) */
export function actLive(a, on, isProj) {
  if (a.t === 'kudo') return on('kudo');
  if (on('proj')) return true;
  return a.t !== 'proj' && a.t !== 'tk' && !(a.k === 'c' && isProj(a.cid));
}
/* 배지에 셀 활동 수 · acts [{t, k, cid, rid, ms}] · seen 활동을 마지막으로 본 시각
   DM 에서 나를 부른 메시지는 안 읽은 DM 으로 이미 세서 빼요 (한 메시지가 2로 보이지 않게 · 음소거한 DM 은 DM 으로 안 세니 여기서) */
export function badgeActs(acts, seen, o) {
  return acts.filter(
    (a) =>
      a.ms > seen && actLive(a, o.on, o.isProj) && !(a.t === 'men' && a.k === 'd' && !a.rid && !o.muted('d_' + a.cid)),
  ).length;
}
/* 이 DM 이 안 읽음인지 (앱 unread.js 와 같은 기준) · d {last, lastMs} · read 읽은 시각(없으면 0) */
export function dmNew(d, read, uid) {
  return !!d.lastMs && !(d.last && d.last.by === uid) && d.lastMs > read;
}
/* 남이 보낸, 삭제되지 않은 메시지 수 */
export function othersN(msgs, uid) {
  return msgs.filter((m) => m.uid !== uid && !m.del).length;
}
