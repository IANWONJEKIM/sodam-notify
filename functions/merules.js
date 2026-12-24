/* 🙂 '나' 페이지 계산 (원제님 2026-12-24 · 화면 web/src/me.js · 테스트 tests/me.test.js) — 다른 모듈을 불러오지 않아요 */
function dn(k) {
  const p = String(k).split('-');
  return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5;
}
/* 급한 정도: 0 지남 · 1 오늘(또는 바로 답할 것 now) · 2 앞으로 · 3 기한 없음 */
export function rankOf(x, today) {
  if (x.now) return 1;
  if (!x.due) return 3;
  return x.due < today ? 0 : x.due === today ? 1 : 2;
}
/* 급한 순: 지난 것(오래된 것부터) → 오늘 → 가까운 날 → 기한 없음 */
export function sortDue(L, today) {
  return L.map((x) => Object.assign({}, x, { r: rankOf(x, today) })).sort(
    (a, b) =>
      a.r - b.r ||
      (b.now ? 1 : 0) - (a.now ? 1 : 0) ||
      String(a.due || '').localeCompare(String(b.due || '')) ||
      String(a.tm || '99').localeCompare(String(b.tm || '99')) ||
      (b.at || 0) - (a.at || 0),
  );
}
export function dueLbl(due, today) {
  if (!due) return '';
  const n = dn(due) - dn(today);
  return n < 0 ? -n + '일 지남' : n === 0 ? '오늘' : 'D-' + n;
}
/* 이번 주(월요일부터)·이번 달 시작일 */
export function periodFrom(today, per) {
  if (per === 'm') return today.slice(0, 8) + '01';
  const d = new Date(dn(today) * 864e5);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
/* 답 안 한 멘션: 나를 부른 활동(men) 중 최근 7일 · 처리함 표시가 없고 · 그 스레드에 그 뒤로 내가 답글을 안 단 것
   acts [{id,t,k,cid,mid,at}] · mens {from, d{id:ms}} · threads [{cid,mid,at(내가 답글 단 시각)}] */
export function openMens(acts, mens, threads, now) {
  const d = (mens && mens.d) || {},
    from = Math.max((mens && mens.from) || 0, now - 7 * 864e5);
  return acts.filter(
    (a) =>
      a.t === 'men' &&
      a.at >= from &&
      !d[a.id] &&
      !threads.some((t) => t.cid === a.cid && t.mid === a.mid && t.at > a.at),
  );
}
