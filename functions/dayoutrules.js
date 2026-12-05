/* 📤 일별 매출 → 구글 시트 (원제님 2026-12-05) — 규칙만 (다른 모듈을 쓰지 않아요 · CI 는 functions 패키지를 안 깔아요)
   한 줄에 하루: 날짜 | 소담상회 결제 건수 | 소담상회 할인 포함 매출 | 소담이츠 결제 건수 | 소담이츠 매출
   상회 = sales/{날짜} (BOARD 와 같은 값) · 이츠 = pos/eats/days/{날짜} (토스 API) · 테스트 tests/dayout.test.js */
export const DAYOUT_TAB = '일별 매출';
export const DAYOUT_HEAD = [
  '날짜',
  '소담상회 결제 건수',
  '소담상회 할인 포함 매출',
  '소담이츠 결제 건수',
  '소담이츠 매출',
];
/* 절대 쓰면 안 되는 시트 (읽기만 · CLAUDE.md '지켜야 할 것') */
export const NO_WRITE = [
  '1xTOONXaAHew5cVgk6V5j_ABLiTWB3dbVhu60cwvEbkU',
  '1_Gq8Vm8xY_farkQm6HNFOLUAJFLVgxynuzEXRzlSE3Y',
];
/* 쓸 수 있는 시트인지: 금지 목록·데이터 연동에서 읽어 오는 시트(원본)는 안 돼요 */
export function writeOk(id, srcIds) {
  id = String(id || '');
  if (!/^[A-Za-z0-9_-]{20,}$/.test(id)) return false;
  return NO_WRITE.indexOf(id) < 0 && (srcIds || []).indexOf(id) < 0;
}
const gross = (p) => Math.round(p.gross || (p.sales || 0) + (p.disc || 0));
function addDay(d, n) {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
/* sang·eats: {날짜: 하루 요약} → 시트 줄 (첫 기록 날부터 to 까지 날마다 · 기록 없는 날은 0) */
export function dayoutRows(sang, eats, to) {
  const ds = Object.keys(sang || {})
    .concat(Object.keys(eats || {}))
    .filter((d) => /^\d{4}-\d\d-\d\d$/.test(d) && d <= to)
    .sort();
  if (!ds.length) return [];
  const out = [];
  for (let d = ds[0]; d <= to; d = addDay(d, 1)) {
    const s = (sang || {})[d],
      e = (eats || {})[d];
    out.push([d, s ? s.orders || 0 : 0, s ? gross(s) : 0, e ? e.orders || 0 : 0, e ? Math.round(e.sales || 0) : 0]);
    if (out.length > 4000) break;
  }
  return out;
}
/* 저장해 둔 줄에 최근 날만 고쳐 넣기 (날짜 순 유지) */
export function patchRows(rows, sang, eats, days) {
  const M = {};
  (rows || []).forEach((r) => (M[r[0]] = r));
  days.forEach(function (d) {
    const s = (sang || {})[d],
      e = (eats || {})[d];
    M[d] = [d, s ? s.orders || 0 : 0, s ? gross(s) : 0, e ? e.orders || 0 : 0, e ? Math.round(e.sales || 0) : 0];
  });
  return Object.keys(M)
    .sort()
    .map((d) => M[d]);
}
