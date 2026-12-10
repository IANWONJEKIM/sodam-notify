/* 🔔 업무 알림 규칙 (원제님 2026-12-03) — 서버(functions/biz.js)와 관리 화면(web/src/bizn.js)이 같이 써요.
   다른 모듈을 쓰지 않아요 (CI 는 functions 패키지를 깔지 않아요). 테스트 tests/biz.test.js
   설정: bizn/cfg {ch: {종류: 채널 id}} — 비워 둔 종류는 보내지 않아요. */

/* [열쇠, 이름, 묶음] · 매일 = 오전 11시에 한 번 */
export const BIZ = [
  ['oreq', '발주 요청', '발주'],
  ['oreqx', '발주 요청 취소', '발주'],
  ['oreqq', '수량 변경', '발주'],
  ['oreqr', '발주 불가', '발주'],
  ['po', '발주서 등록', '발주'],
  ['iss', '이슈 등록', '입고'],
  ['wait', '입고 완료 대기', '입고'],
  ['loss', '로스 등록', '입고'],
  ['work', '작업 (검수 끝)', '입고'],
  ['rcv', '입고 완료', '입고'],
  ['dp', 'DP 요청', 'VMD'],
  ['vmdt', '오늘 할 일 (매일 11시)', 'VMD'],
  ['vmdp', 'VMD 성과 (매일 11시)', 'VMD'],
  ['exp', '유통기한 (매일 11시)', '재고'],
  ['out', '품절 (매일 11시)', '재고'],
  ['low', '재고 부족 (매일 11시)', '재고'],
];
export const DAILY_AT = 11 * 60; /* 오전 11시 (서울) */
export const EXP_DAYS = [30, 14, 7, 3, 0];
export const PERF_DAYS = 14; /* DP 성과는 14일 지나면 판정 (vmd.js 와 같음) */

/* 날짜 차이 (YYYY-MM-DD, b - a 일) */
export function dayDiff(a, b) {
  const p = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((p(b) - p(a)) / 86400000);
}
export function addDay(d, n) {
  const x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n));
  return x.toISOString().slice(0, 10);
}
/* 이름 몇 개 + '외 n개' */
export function names(L, n = 8) {
  const a = L.slice(0, n).join(', ');
  return L.length > n ? a + ' 외 ' + (L.length - n) + '개' : a;
}

/* 재고 목록 + 상품별 설정(stockx) → 품절·재고 부족·유통기한 (STOCK 화면과 같은 기준)
   items: [{id, n, q, m}] · xs: {xid: {min, exp[{d}]}} · today 'YYYY-MM-DD' */
export function xid(key) {
  return String(key).replace(/\//g, '_');
}
/* 상품이 전부 판매 중단인 브랜드 (VMD 성과 알림에서 빼요 · 원제님 2026-12-10) · 재고 목록에 없는 브랜드는 모름 → 안 뺌 */
export function stoppedBrands(items, xs) {
  const live = {},
    seen = {};
  for (const it of items || []) {
    if (!it || !it.br) continue;
    seen[it.br] = 1;
    const x = (xs || {})[xid(it.id || 'n_' + it.n)] || {};
    if (!x.stop) live[it.br] = 1;
  }
  return Object.keys(seen).filter((b) => !live[b]);
}
export function stockAlerts(items, xs, today) {
  const out = [],
    low = [],
    exp = {};
  EXP_DAYS.forEach((d) => (exp[d] = []));
  for (const it of items || []) {
    if (!it || !it.n) continue;
    const key = it.id || 'n_' + it.n,
      x = (xs || {})[xid(key)] || {},
      q = +it.q || 0;
    /* 판매 중단한 상품은 품절·재고 부족으로 알리지 않아요 */
    if (!x.stop && it.m && q <= 0) out.push(it.n);
    else if (!x.stop && x.min && q < x.min) low.push(it.n + ' ' + q + '/' + x.min);
    for (const e of x.exp || []) {
      if (!e || !/^\d{4}-\d\d-\d\d$/.test(e.d || '')) continue;
      const dd = dayDiff(today, e.d);
      if (exp[dd] && exp[dd].indexOf(it.n) < 0) exp[dd].push(it.n);
    }
  }
  return { out, low, exp };
}

/* 매일 11시 글 (보낼 게 없으면 '') */
export function dailyText(k, d) {
  if (k === 'out') return d.out.length ? '🚫 품절 ' + d.out.length + '개 · ' + names(d.out) : '';
  if (k === 'low') return d.low.length ? '📦 재고 부족 ' + d.low.length + '개 · ' + names(d.low) : '';
  if (k === 'exp') {
    const L = EXP_DAYS.filter((n) => d.exp[n].length).map(
      (n) => (n === 0 ? '오늘 만료' : 'D-' + n) + ': ' + names(d.exp[n], 5),
    );
    return L.length ? '⏳ 유통기한 알림\n' + L.join('\n') : '';
  }
  if (k === 'vmdt') return d.closed ? '' : '🧭 오늘 VMD 할 일을 확인해 주세요 (VMD → 오늘 할 일)';
  if (k === 'vmdp') return d.perf.length ? '📈 DP 성과가 나왔어요 · ' + names(d.perf, 5) + ' (VMD → 성과)' : '';
  return '';
}

/* 발주 요청 한 줄 이름 (브랜드 2개까지 · n품목) */
export function oreqTitle(o) {
  const bs = [];
  (o.lines || []).forEach((l) => {
    const b = l.br || l.m || '';
    if (b && bs.indexOf(b) < 0) bs.push(b);
  });
  return (
    (bs.slice(0, 2).join(', ') || '발주 요청') + (bs.length > 2 ? ' 외' : '') + ' · ' + (o.lines || []).length + '품목'
  );
}
/* 발주서 상태 바뀜 → 알림 종류 ('' = 없음) · a 전, b 후 */
export function poChange(a, b) {
  if (!a || !b) return '';
  const dpA = !!(a.tasks && a.tasks.dp),
    dpB = !!(b.tasks && b.tasks.dp);
  if (!dpA && dpB && b.st === 'done') return 'rcv';
  if (a.st !== b.st && b.st === 'wait') return 'wait';
  if (a.st !== b.st && b.st === 'done' && !dpB) return 'work';
  return '';
}
/* 발주 요청 바뀜 → 알림 종류 */
export function oreqChange(a, b) {
  if (!a || !b) return '';
  if (a.st !== b.st && b.st === 'rejected') return 'oreqr';
  if ((b.changes || []).length > (a.changes || []).length) return 'oreqq';
  return '';
}
