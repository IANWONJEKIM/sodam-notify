/* 🔴 앱 아이콘 배지 숫자 (원제님 2026-12-31) — 앱(web/src/appbadge.js)과 서버(badge.js)가 같이 써요 · 테스트 tests/badge.test.js
   숫자 = 내가 있는 채널·DM 의 안 읽은 메시지 수 + 아직 안 본 활동 수 (원제님 2027-01-01: 숫자가 커져도 채널까지 모두)
   음소거한 대화 · OPS·VMD 숫자는 세지 않아요 */
/* 이 활동을 보여 줄까: 꺼 둔 기능에서 온 활동은 숨겨요 · on(기능) · isProj(채널 id) */
export function actLive(a, on, isProj) {
  if (a.t === 'kudo') return on('kudo');
  if (on('proj')) return true;
  return a.t !== 'proj' && a.t !== 'tk' && !(a.k === 'c' && isProj(a.cid));
}
/* 배지에 셀 활동 수 · acts [{t, k, cid, rid, ms}] · seen 활동을 마지막으로 본 시각
   counted(대화 키) = 안 읽은 메시지를 세는 대화인지 → 거기서 나를 부른 메시지는 이미 세서 빼요 (한 메시지가 2로 보이지 않게)
   음소거했거나 내가 없는 대화에서 부른 것 · 스레드 답글에서 부른 것은 여기서 세요 */
export function badgeActs(acts, seen, o) {
  return acts.filter(
    (a) => a.ms > seen && actLive(a, o.on, o.isProj) && !(a.t === 'men' && !a.rid && o.counted(a.k + '_' + a.cid)),
  ).length;
}
/* 이 대화가 안 읽음인지 (앱 unread.js 와 같은 기준) · d {last, lastMs} · read 읽은 시각(없으면 0) */
export function convNew(d, read, uid) {
  return !!d.lastMs && !(d.last && d.last.by === uid) && d.lastMs > read;
}
/* 남이 보낸, 삭제되지 않은 메시지 수 */
export function othersN(msgs, uid) {
  return msgs.filter((m) => m.uid !== uid && !m.del).length;
}
/* 배지에 셀 채널인지: 꺼 둔 프로젝트 · 완료된 프로젝트(읽기 전용)는 빼요 · 내가 있는 채널만 넘겨줘요 */
export function chLive(c, projOn) {
  return c.kind !== 'proj' || (projOn && !c.done);
}
