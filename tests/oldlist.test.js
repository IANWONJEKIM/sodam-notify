/* 예전 대시보드 날(9/30~11/3) 상품 판매가 채우기 · functions/sheetparse.js fillList·priceBook (원제님 2026-12-10) */
import { describe, it, expect } from 'vitest';
import { fillList, priceBook, parseSales, INV_COLS } from '../functions/sheetparse.js';

const inv = (o) => INV_COLS.map((k) => (o[k] == null ? '' : o[k]));

describe('예전 날 판매가', () => {
  it('같은 날 API 주문 정가를 쓰고, 없으면 포스 → 상품 DB 가격, 그것도 없으면 0', () => {
    const old = {
      '머그 컵': [9000, 2, 'LIVING'],
      전액할인: [0, 1, 'F&B'],
      지운상품: [5000, 1, 'DESK'],
      옛이름: [3000, 3, 'DESK'],
      모름: [1000, 1, 'X'],
      이미있음: [100, 1, 'X', 777],
    };
    const api = { 머그컵: [9000, 2, 'LIVING', 20000], 전액할인: [0, 2, 'F&B', 8000] };
    const price = priceBook(
      [inv({ id: 'p1', n: '새이름', p: 1500 }), inv({ id: 'p2', n: '전액할인', p: 99999 })],
      { cols: ['상품 ID', '상품이름', '기본가격 (원)'], rows: [['p9', '지운 상품', '6,000']] },
      { 옛이름: 'p1' },
    );
    const r = fillList(old, api, price);
    expect(r.prods['머그 컵']).toEqual([9000, 2, 'LIVING', 20000]); // API, 이름 띄어쓰기 달라도
    expect(r.prods['전액할인'][3]).toBe(4000); // API 한 개 값 × 예전 수량 (지금 포스 가격보다 먼저)
    expect(r.prods['지운상품'][3]).toBe(6000); // 상품 DB
    expect(r.prods['옛이름'][3]).toBe(4500); // 옛 이름 → 상품 ID → 포스 가격
    expect(r.prods['모름'][3]).toBe(0);
    expect(r.prods['이미있음'][3]).toBe(777);
    expect(r.prods['머그 컵'][0]).toBe(9000); // 매출·수량·카테고리는 그대로
    expect(r.n).toEqual({ api: 2, est: 2, none: 1 });
  });
  it('API 와 수량이 같은 날이면 판매가 합계 = 그날 할인 포함 매출', () => {
    const apiDay = { a: [1000, 1, 'C', 1200], b: [0, 3, 'C', 4500] };
    const old = { a: [1000, 1, 'C'], b: [0, 3, 'C'] };
    const r = fillList(old, apiDay, () => 0);
    const sum = Object.values(r.prods).reduce((s, p) => s + p[3], 0);
    expect(sum).toBe(1200 + 4500);
  });
  it('검산: 판매가 합계 = 할인 포함 매출 (0원·전액 할인 주문도 할인 포함·할인에) · 매출 = 할인 포함 − 할인', () => {
    const o = (id, k, gross, disc, s, q) => [
      id,
      '',
      '',
      k,
      '',
      '',
      '',
      gross,
      disc,
      s,
      q,
      0,
      '',
      '',
      '2026-12-10 13:00',
      '2026-12-10',
    ];
    const l = (id, n, q, list, dc) => [id, '', '', '', n, '', 'C', q, list, dc];
    const D = parseSales(
      [
        o('a', '판매', 10000, 1000, 9000, 1),
        o('b', '판매', 5000, 5000, 0, 1),
        o('d', '0원', 2000, 0, 0, 1),
        o('c', '내부출고', 3000, 0, 0, 1),
        o('e', '취소', 4000, 0, 0, 1),
      ],
      [
        l('a', '머그', 1, 10000, 1000),
        l('b', '머그', 1, 5000, 5000),
        l('d', '컵', 1, 2000, 0),
        l('c', '컵', 1, 3000, 0),
        l('e', '컵', 1, 4000, 0),
      ],
    )['2026-12-10'];
    const sum = Object.values(D.prods).reduce((s, p) => s + p[3], 0);
    expect(D.gross).toBe(17000);
    expect(D.disc).toBe(8000);
    expect(D.gross - D.disc).toBe(D.sales);
    expect(D.xl).toBe(0);
    expect(sum).toBe(D.gross);
    expect(D.orders).toBe(1); /* 구매 건수는 결제된 주문만 */
  });
});
