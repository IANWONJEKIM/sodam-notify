/* 토스플레이스 주문 → 시트와 같은 줄 → parseSales (시트 '안내' 탭 기준) · 웹훅 서명 */
import { describe, it, expect } from 'vitest';
import { createHmac } from 'crypto';
import { orderRows, sigOk, storeOf, kst, tsMs, kstDayStart } from '../functions/tossrules.js';
import { parseSales } from '../functions/sheetparse.js';

function order(x = {}) {
  return Object.assign(
    {
      id: '775300656031764806',
      merchantId: 668938,
      source: 'POS',
      orderState: 'COMPLETED',
      orderNumber: '020',
      createdAt: '2026-11-10T10:08:00Z' /* 한국 19:08 */,
      updatedAt: '2026-11-10T10:09:00Z',
      chargePrice: { listPrice: 50000, discountAmount: -2000, totalAmount: 48000 },
      discounts: [{ title: '단골 할인', amount: 2000 }],
      lineItems: [
        {
          item: { title: '디퓨저', code: 'A1', category: { title: 'FRAGRANCE' } },
          itemPrice: { priceValue: 20000 },
          optionChoices: [{ title: '큰 병', priceValue: 5000, quantity: 1 }],
          appliedDiscounts: [],
          quantity: 2,
        },
      ],
      payments: [{ state: 'APPROVED', sourceType: 'CARD', amount: 48000 }],
    },
    x,
  );
}
const one = (o) => {
  const r = orderRows(o);
  return parseSales([r.row], r.lines)[r.d];
};

describe('토스 주문 → 매출 줄', () => {
  it('판매: 영업일·시각은 한국 시간, 금액·수량·카테고리', () => {
    const r = orderRows(order());
    expect(r.d).toBe('2026-11-10');
    expect(r.row[3]).toBe('판매');
    expect(r.row[14]).toBe('2026-11-10 19:08');
    expect(r.row.slice(7, 13)).toEqual([50000, 2000, 48000, 2, 0, 'CARD']);
    expect(r.lines[0].slice(4, 10)).toEqual(['디퓨저', 'A1', 'FRAGRANCE', 2, 50000, 0]);
    const D = one(order());
    expect(D.sales).toBe(48000);
    expect(D.orders).toBe(1);
    expect(D.gross).toBe(50000);
    expect(D.disc).toBe(2000);
    expect(D.hours[19]).toEqual([48000, 1, 50000]);
    expect(D.cats.FRAGRANCE).toEqual([48000, 2]);
  });
  it('자정 넘은 한국 시간은 다음 날 영업일 (주문 시작 시각 기준)', () => {
    const r = orderRows(order({ createdAt: '2026-11-10T15:30:00Z', updatedAt: '2026-11-11T16:00:00Z' }));
    expect(r.d).toBe('2026-11-11');
  });
  it('취소: 주문 취소 · 전부 취소된 결제 → 취소 건수·금액만', () => {
    const c1 = order({ orderState: 'CANCELLED', payments: [{ state: 'CANCELLED', amount: 48000 }] });
    expect(orderRows(c1).row[3]).toBe('취소');
    const D = one(c1);
    expect(D.sales).toBe(0);
    expect(D.orders).toBe(0);
    expect(D.cancelN).toBe(1);
    expect(D.cancelAmt).toBe(48000);
    const c2 = order({ payments: [{ state: 'CANCELLED', amount: 48000 }] });
    expect(orderRows(c2).row[3]).toBe('취소');
  });
  it('부분 취소: 남은 승인 결제만 매출', () => {
    const r = orderRows(
      order({
        payments: [
          { state: 'APPROVED', amount: 30000, sourceType: 'CASH' },
          { state: 'CANCELLED', amount: 18000, sourceType: 'CARD' },
        ],
      }),
    );
    expect(r.row[3]).toBe('판매');
    expect(r.row[9]).toBe(30000);
    expect(r.row[11]).toBe(18000);
    expect(r.row[12]).toBe('CASH');
  });
  it('내부출고: 할인 이름에 재고이동·폐기·파손 (주문 할인·상품 할인 모두) → 매출·구매 건수에서 빠짐', () => {
    const z = { chargePrice: { listPrice: 40000, discountAmount: -40000, totalAmount: 0 }, payments: [] };
    expect(orderRows(order({ ...z, discounts: [{ title: '소담이츠 재고이동', amount: 40000 }] })).row[3]).toBe(
      '내부출고',
    );
    const li = order().lineItems.map((l) => ({ ...l, appliedDiscounts: [{ title: '파손', amount: 1 }] }));
    expect(orderRows(order({ ...z, discounts: [], lineItems: li })).row[3]).toBe('내부출고');
    const D = one(order({ ...z, discounts: [{ title: '폐기', amount: 40000 }] }));
    expect(D.orders).toBe(0);
    expect(D.sales).toBe(0);
    expect(D.internal).toEqual({ n: 1, q: 2, v: 40000 });
  });
  it('0원: 그 밖의 매출 0원 주문은 어디에도 안 들어가요', () => {
    const o = order({
      chargePrice: { listPrice: 1000, discountAmount: -1000, totalAmount: 0 },
      discounts: [{ title: '서비스', amount: 1000 }],
      payments: [],
    });
    expect(orderRows(o).row[3]).toBe('0원');
    const D = one(o);
    expect(D.orders + D.cancelN + D.internal.n).toBe(0);
  });
  it('시각 글자: 시간대 없으면 UTC · 한국 날짜 0시', () => {
    expect(tsMs('2026-11-10T10:08:00')).toBe(Date.UTC(2026, 10, 10, 10, 8));
    expect(tsMs('2026-11-10T19:08:00+09:00')).toBe(Date.UTC(2026, 10, 10, 10, 8));
    expect(kst(Date.UTC(2026, 10, 10, 15, 0)).d).toBe('2026-11-11');
    expect(kstDayStart('2026-11-11')).toBe(Date.UTC(2026, 10, 10, 15, 0));
  });
  it('매장: 연결한 두 곳만', () => {
    expect(storeOf(668938)).toBe('sang');
    expect(storeOf('645347')).toBe('eats');
    expect(storeOf(1)).toBe('');
  });
});

describe('토스 웹훅 서명', () => {
  const sec = 'test-secret';
  const raw = Buffer.from('{"id":"w1","type":"order.order.completed.v1"}');
  const now = 1765000000000;
  const sign = (ts, body, s = sec) =>
    'v1=' +
    createHmac('sha256', s)
      .update(ts + '.' + body.toString('utf8'))
      .digest('hex');
  it('맞는 서명은 통과', () => {
    expect(sigOk(sec, String(now), raw, sign(now, raw), now + 1000)).toBe(true);
  });
  it('다른 비밀값·바뀐 본문·5분 넘은 시각·빈 값은 거절', () => {
    expect(sigOk(sec, String(now), raw, sign(now, raw, 'other'), now)).toBe(false);
    expect(sigOk(sec, String(now), Buffer.from(raw.toString() + ' '), sign(now, raw), now)).toBe(false);
    expect(sigOk(sec, String(now), raw, sign(now, raw), now + 6 * 60000)).toBe(false);
    expect(sigOk('', String(now), raw, sign(now, raw), now)).toBe(false);
    expect(sigOk(sec, String(now), raw, '', now)).toBe(false);
  });
});
