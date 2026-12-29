/* 🔔 업무 알림 규칙 (원제님 2026-12-03) — 서버(functions/biz.js)와 관리 화면(web/src/bizn.js)이 같이 써요.
   다른 규칙 파일(calrules·opsrules)만 써요 (CI 는 functions 패키지를 깔지 않아요). 테스트 tests/biz.test.js
   설정: bizn/cfg {ch: {종류: 채널 id}} — 비워 둔 종류는 보내지 않아요. */
import { addDay } from './calrules.js';
import { xid, stockSt } from './opsrules.js';
export { xid };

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
  ['work', '작업 (검수 완료)', '입고'],
  ['rcv', '입고 완료', '입고'],
  ['dp', 'DP 요청', 'VMD'],
  ['vmdw', '이번 주 인사이트 (매주 첫 영업일 11시)', 'VMD'],
  ['exp', '유통기한 (매일 11시)', '재고'],
  ['out', '품절 (매일 11시)', '재고'],
  ['low', '재고 부족 (매일 11시)', '재고'],
];
export const DAILY_AT = 11 * 60; /* 오전 11시 (서울) */
const EXP_DAYS = [30, 14, 7, 3, 0];
/* 예전 두 알림(vmdt 오늘 할 일 · vmdp VMD 성과)은 '이번 주 생각거리' 하나로 (원제님 2026-12-23) — 골라 둔 채널을 이어 받아요 */
export function bizCh(ch) {
  const o = Object.assign({}, ch || {});
  if (!('vmdw' in o) && (o.vmdt || o.vmdp)) o.vmdw = o.vmdt || o.vmdp;
  delete o.vmdt;
  delete o.vmdp;
  return o;
}
/* 이번 주(월~일) 첫 영업일인가 · closed 정기 휴무 요일 · hol 임시 휴무 날짜 */
export function weekFirst(date, closed, hol) {
  const dow = (k) => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10))).getUTCDay(),
    open = (k) => closed.indexOf(dow(k)) < 0 && hol.indexOf(k) < 0;
  if (!open(date)) return false;
  for (let i = (dow(date) + 6) % 7; i > 0; i--) if (open(addDay(date, -i))) return false;
  return true;
}

/* 날짜 차이 (YYYY-MM-DD, b - a 일) */
function dayDiff(a, b) {
  const p = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((p(b) - p(a)) / 86400000);
}
/* 날짜 더하기는 calrules 한 곳 (검수 2026-12-20) */
export { addDay };
/* 이름 몇 개 + '외 n개' */
export function names(L, n = 8) {
  const a = L.slice(0, n).join(', ');
  return L.length > n ? a + ' 외 ' + (L.length - n) + '개' : a;
}

/* 재고 목록 + 상품별 설정(stockx) → 품절·재고 부족·유통기한 (상품 목록 화면과 같은 기준 = opsrules.stockSt)
   items: [{id, n, q, m}] · xs: {xid: {min, exp[{d}]}} · today 'YYYY-MM-DD' */
export function stockAlerts(items, xs, today) {
  const out = [],
    low = [],
    exp = {},
    outL = [] /* 표용 (원제님 2026-12-17): {n, br, q} */,
    lowL = [] /* {n, br, q, min} */,
    expL = []; /* {dd 남은 날, n, d 유통기한, q 그 날짜 수량} */
  EXP_DAYS.forEach((d) => (exp[d] = []));
  for (const it of items || []) {
    if (!it || !it.n) continue;
    const key = it.id || 'n_' + it.n,
      x = (xs || {})[xid(key)] || {},
      q = +it.q || 0;
    /* 판매 중단한 상품은 품절·재고 부족·유통기한으로 알리지 않아요 (상품 목록과 같은 함수 opsrules.stockSt) */
    const st = stockSt(it.m, q, x);
    if (st === 'out') {
      out.push(it.n);
      outL.push({ n: it.n, br: it.br || '', q });
    } else if (st === 'min') {
      low.push(it.n + ' ' + q + '/' + x.min);
      lowL.push({ n: it.n, br: it.br || '', q, min: +x.min });
    }
    /* 유통기한도 판매 중단이면 안 알려요 (원제님 2026-12-24) */
    for (const e of (st !== 'stop' && x.exp) || []) {
      if (!e || !/^\d{4}-\d\d-\d\d$/.test(e.d || '')) continue;
      const dd = dayDiff(today, e.d);
      if (exp[dd] && exp[dd].indexOf(it.n) < 0) {
        exp[dd].push(it.n);
        expL.push({ dd, n: it.n, d: e.d, q: +e.q || 0 });
      }
    }
  }
  expL.sort((a, b) => a.dd - b.dd || (a.n < b.n ? -1 : 1));
  return { out, low, exp, outL, lowL, expL };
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
  if (k === 'vmdw') {
    const L = vmdRows(d.vmd);
    return L.length
      ? '🧭 이번 주 VMD 인사이트 · ' +
          names(
            L.map((r) => r.c[0]),
            3,
          ) +
          ' (VMD → 진열 제안)'
      : '';
  }
  return '';
}

/* ── 표 카드 (원제님 2026-12-17: 글 대신 표로) ──
   메시지 card = {t 제목, kv[{k,v}] 항목|내용 표, th[] 칸 이름, al 칸 맞춤('l' 왼쪽 'r' 오른쪽 'n' 빨간 숫자 'h' 줄 안 바꿈), rows[{c[], hot}], more 남은 줄 수, ft 아래 한 줄}
   (Firestore 는 목록 안 목록이 안 돼서 줄은 {c:[...]}) · 글(text)은 휴대폰 알림·검색·예전 앱용으로 그대로 */
const CARD_ROWS = 20;
export function kvCard(t, pairs) {
  const kv = pairs
    .filter((p) => p && p[1] != null && String(p[1]).trim() !== '')
    .map((p) => ({ k: String(p[0]), v: String(p[1]).slice(0, 300) }));
  return { t, kv };
}
function tblCard(t, th, al, rows, ft) {
  const c = { t, th, al, rows: rows.slice(0, CARD_ROWS) };
  if (rows.length > CARD_ROWS) c.more = rows.length - CARD_ROWS;
  if (ft) c.ft = ft;
  return c;
}
export const mdS = (d) => (/^\d{4}-\d\d-\d\d$/.test(d || '') ? +d.slice(5, 7) + '/' + +d.slice(8, 10) : d || '');
/* 이번 주 VMD 생각거리 줄: 잘 팔리는 자리 2 · 덜 팔리는 자리 2 · 진열 제안 3 · 자리 지키는 브랜드 (R = vmdCalc 결과) */
export function vmdRows(R) {
  if (!R || !R.ok) return [];
  const F = Object.keys(R.fx).map((k) => R.fx[k]),
    pc = (v) => (v > 0 ? '+' : '') + Math.round(v * 100) + '%',
    spot = (lv, ttl, dir) =>
      F.filter((f) => f.lv === lv)
        .sort((a, b) => (b.rel - a.rel) * dir)
        .slice(0, 2)
        .map((f) => ({
          c: [
            ttl + ' · ' + f.fl + ' ' + f.name,
            '같은 카테고리 다른 위치보다 ' + pc(f.rel) + ' (' + f.days + '일 기록)',
          ],
        })),
    rows = spot('hi', '판매 우수 위치', 1).concat(spot('lo', '판매 저조 위치', -1));
  R.hints.slice(0, 3).forEach((h) => rows.push({ c: [h.hd, h.t + ' ' + h.q] }));
  if (R.keep.length)
    rows.push({
      c: ['배치 유지 중 ' + R.keep.length + '개', names(R.keep, 4) + ' · 데이터가 쌓일 때까지 배치 유지를 권장해요'],
    });
  return rows;
}
/* 매일 11시 표 (보낼 게 없으면 null) */
export function dailyCard(k, d) {
  if (k === 'out' && (d.outL || []).length)
    return tblCard(
      '🚫 품절 ' + d.outL.length + '개',
      ['상품', '브랜드', '재고'],
      'lln',
      d.outL.map((x) => ({ c: [x.n, x.br, String(x.q)] })),
      'OPS → 상품에서 보기',
    );
  if (k === 'low' && (d.lowL || []).length)
    return tblCard(
      '📦 재고 부족 ' + d.lowL.length + '개',
      ['상품', '브랜드', '재고', '최소'],
      'llnr',
      d.lowL.map((x) => ({ c: [x.n, x.br, String(x.q), String(x.min)] })),
      'OPS → 상품에서 보기',
    );
  if (k === 'exp' && (d.expL || []).length)
    return tblCard(
      '⏳ 유통기한 알림 ' + d.expL.length + '개',
      ['남은 날', '상품', '유통기한', '수량'],
      'hlrr',
      d.expL.map((x) => ({
        c: [x.dd === 0 ? '오늘 만료' : 'D-' + x.dd, x.n, mdS(x.d), x.q ? String(x.q) : ''],
        hot: x.dd <= 3,
      })),
      'OPS → 상품 → 유통기한에서 보기',
    );
  if (k === 'vmdw') {
    const L = vmdRows(d.vmd);
    return L.length
      ? tblCard(
          '🧭 이번 주 VMD 인사이트',
          ['위치·브랜드', '지금까지의 데이터로 보면'],
          'll',
          L,
          (d.vmd.nrec ? '배치 기록 ' + d.vmd.nrec + '일째' : '배치 기록은 매장 지도에 배치를 등록하면 쌓여요') +
            ' · VMD → 진열 제안에서 보기',
        )
      : null;
  }
  return null;
}
/* 발주 요청 브랜드 (2개까지 + 외) */
export function oreqBrands(o) {
  const bs = [];
  (o.lines || []).forEach((l) => {
    const b = l.br || l.m || '';
    if (b && bs.indexOf(b) < 0) bs.push(b);
  });
  return bs.slice(0, 2).join(', ') + (bs.length > 2 ? ' 외' : '');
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
