/* 토스플레이스 Open API 주문 → 실시간 매출 시트와 같은 줄 모양 (원제님 2026-12-05)
   시트 '안내' 탭과 같은 기준:
   - 판매 = 결제 완료, 매출 > 0, 내부 출고 아님
   - 취소 = 주문 상태 CANCELLED, 또는 전부 취소돼 매출 0
   - 내부출고 = 할인 이름에 재고이동·폐기·파손 (소담이츠 재고이동 등) → 매출·구매 건수에서 빠짐
   - 0원 = 그 밖의 매출 0원 주문
   - 영업일 = 주문 시작 시각(한국 시간)의 날짜
   줄 모양이 시트와 같아서 sheetparse.parseSales 를 그대로 써요 → BOARD 계산이 시트 때와 똑같아요
   서버(toss.js)와 테스트가 같이 써요 · node 기본 모듈(crypto)만 써요 */
import { createHmac, timingSafeEqual } from 'crypto';

/* 연결한 매장 (이 둘 말고는 웹훅·조회 모두 무시) */
export const MERCHANTS = { 668938: 'sang', 645347: 'eats' };
export const STORE_ID = { sang: '668938', eats: '645347' };
export const STORE_NAME = { sang: '소담상회', eats: '소담이츠' };
export function storeOf(merchantId) {
  return MERCHANTS[String(merchantId == null ? '' : merchantId).trim()] || '';
}

const INTERNAL = /재고이동|폐기|파손/;
function num(v) {
  const x = typeof v === 'number' ? v : parseFloat(v);
  return isFinite(x) ? x : 0;
}
function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
/* 시각 글자 → ms. 시간대가 없으면 UTC 로 봐요 (공통 가이드: ISO 8601, 예 2025-09-01T00:00:00Z) */
export function tsMs(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  let s = String(v).trim();
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(s)) s += 'Z';
  const t = Date.parse(s);
  return isFinite(t) ? t : 0;
}
/* ms → 한국 시각 {d:'YYYY-MM-DD', hm:'YYYY-MM-DD HH:MM'} */
export function kst(ms) {
  const d = new Date(ms + 9 * 3600e3);
  const day = d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  return { d: day, hm: day + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) };
}
/* 한국 날짜 'YYYY-MM-DD' 0시 → ms */
export function kstDayStart(day) {
  const p = String(day).split('-').map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2]) - 9 * 3600e3;
}

/* 주문 하나 → {row: 주문 탭 16칸, lines: 주문상품 탭 10칸씩, d: 영업일} · 영업일을 모르면 null
   주문 탭: 주문ID · 영업일 · 주문 시각 · 집계 구분 · 주문 상태 · 채널 · 주문번호 · 할인 전 금액 · 할인 금액 · 매출 · 판매 수량 · 취소 금액 · 결제 수단 · 갱신 시각 · 주문 시각(대시보드용) · 영업일(대시보드용)
   주문상품 탭: 주문ID · 영업일 · 주문 시각 · 집계 구분 · 상품명 · 상품 코드 · 카테고리 · 수량 · 정가 금액 · 상품 할인 */
export function orderRows(o) {
  if (!o || !o.id) return null;
  const start = tsMs(o.createdAt) || tsMs(o.openedAt);
  if (!start) return null;
  const T = kst(start);
  const cp = o.chargePrice || {},
    pays = Array.isArray(o.payments) ? o.payments : [],
    lines = Array.isArray(o.lineItems) ? o.lineItems : [],
    discs = Array.isArray(o.discounts) ? o.discounts : [];
  const state = String(o.orderState || '');
  const approved = pays.filter((p) => p && p.state === 'APPROVED').reduce((a, p) => a + num(p.amount), 0),
    cancelled = pays.filter((p) => p && p.state === 'CANCELLED').reduce((a, p) => a + num(p.amount), 0);
  let sales, cancelAmt;
  if (state === 'CANCELLED') {
    sales = 0;
    cancelAmt = cancelled || num(cp.totalAmount);
  } else {
    /* 결제가 하나도 없는 완료 주문(0원 등)은 청구 금액 그대로 */
    sales = pays.length ? approved : state === 'COMPLETED' ? num(cp.totalAmount) : 0;
    cancelAmt = cancelled;
  }
  const allDiscTitles = discs
    .map((x) => (x && x.title) || '')
    .concat(...lines.map((l) => ((l && l.appliedDiscounts) || []).map((x) => (x && x.title) || '')));
  const internal = allDiscTitles.some((t) => INTERNAL.test(String(t)));
  const qty = lines.reduce((a, l) => a + num(l && l.quantity), 0);
  let k;
  if (internal) k = '내부출고';
  else if (state === 'CANCELLED' || (sales <= 0 && cancelAmt > 0)) k = '취소';
  else if (state === 'COMPLETED' && sales > 0) k = '판매';
  else k = '0원';
  const pay = pays.filter((p) => p && p.state === 'APPROVED')[0] || pays[0] || {};
  const upd = kst(tsMs(o.updatedAt) || tsMs(o.completedAt) || tsMs(o.cancelledAt) || start).hm;
  const row = [
    String(o.id),
    T.d,
    T.hm,
    k,
    state,
    String(o.source || ''),
    String(o.orderNumber || o.orderKey || ''),
    num(cp.listPrice),
    Math.abs(num(cp.discountAmount)),
    sales,
    qty,
    cancelAmt,
    String(pay.sourceType || ''),
    upd,
    T.hm,
    T.d,
  ];
  const L = lines.map((l) => {
    const it = (l && l.item) || {},
      q = num(l && l.quantity),
      unit =
        num(l && l.itemPrice && l.itemPrice.priceValue) +
        ((l && l.optionChoices) || []).reduce((a, c) => a + num(c && c.priceValue) * (num(c && c.quantity) || 1), 0),
      ld = ((l && l.appliedDiscounts) || []).reduce((a, x) => a + Math.abs(num(x && x.amount)), 0);
    return [
      String(o.id),
      T.d,
      T.hm,
      k,
      String(it.title || '').trim(),
      String(it.code || ''),
      String((it.category && it.category.title) || '').trim(),
      q,
      unit * q,
      ld,
    ];
  });
  return { row, lines: L, d: T.d };
}

/* 웹훅 서명 확인: x-toss-signature = 'v1=' + hex(HMAC-SHA256(웹훅 비밀값, 시각 + '.' + 받은 그대로의 본문))
   시각(x-toss-timestamp, ms)이 지금과 5분 넘게 차이 나면 거절 (다시 보내기 공격 막기) */
export function sigOk(secret, ts, raw, sig, now) {
  if (!secret || !ts || !sig || raw == null) return false;
  const t = Number(ts);
  if (!isFinite(t) || Math.abs(now - t) > 5 * 60000) return false;
  const want =
    'v1=' +
    createHmac('sha256', secret)
      .update(String(ts) + '.')
      .update(raw)
      .digest('hex');
  const got = String(sig).trim();
  /* 여러 개가 쉼표로 올 수도 있어서 하나라도 맞으면 통과 */
  return got.split(/\s*,\s*/).some((g) => {
    const a = Buffer.from(g),
      b = Buffer.from(want);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}
