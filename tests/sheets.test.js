// 시트 연동: 링크 → ID, 표 머리글, 실시간 매출 하루 요약 (functions/sheetparse.js)
import { describe, it, expect } from 'vitest';
import { sheetIdOf, tableOf, parseSales, cellDate, hashOf } from '../functions/sheetparse.js';

describe('시트 연동', () => {
  it('시트 링크에서 ID를 뽑아요', () => {
    const id = '1d2Pgcqbzd1VPB_pBpbkBTIWItr2C4dzDnbQ7NdD7hsA';
    expect(sheetIdOf('https://docs.google.com/spreadsheets/d/' + id + '/edit#gid=0')).toBe(id);
    expect(sheetIdOf(id)).toBe(id);
    expect(sheetIdOf('https://example.com')).toBe('');
  });
  it('표: 머리글 줄을 찾고 빈 줄은 빼고 1,000줄씩 나눠요', () => {
    const V = [['재고 현황'], ['바코드', '상품명', '재고'], ['111', '사과잼', '3'], [], ['222', '배잼']];
    const t = tableOf(V);
    expect(t.cols).toEqual(['바코드', '상품명', '재고']);
    expect(t.n).toBe(2);
    expect(t.chunks[0][1]).toEqual(['222', '배잼', '']);
    const big = [['a', 'b']].concat(Array.from({ length: 2500 }, (_, i) => [String(i), 'x']));
    expect(tableOf(big).chunks.map((c) => c.length)).toEqual([1000, 1000, 500]);
    expect(tableOf([['상품이름', '제조사']], ['상품이름']).cols).toEqual(['상품이름', '제조사']);
  });
  it('날짜 칸: 글자·엑셀 숫자 모두', () => {
    expect(cellDate('2026.11.3')).toBe('2026-11-03');
    expect(cellDate(46329)).toBe('2026-11-03');
    expect(hashOf({ a: 1 })).toBe(hashOf({ a: 1 }));
  });
  it('실시간 매출: 주문·주문상품 → 하루 요약 (취소·내부출고 따로)', () => {
    const O = [
      // A id, B, C, D 구분, E,F,G, H 할인전, I 할인, J 매출, K 수량, L 취소금액, M,N, O 시각, P 영업일
      ['o1', '', '', '판매', '', '', '', 12000, 2000, 10000, 2, 0, '', '', '2026-11-30 14:05', '2026-11-30'],
      ['o2', '', '', '취소', '', '', '', 0, 0, -5000, 0, 5000, '', '', '2026-11-30 15:00', '2026-11-30'],
      ['o3', '', '', '내부출고', '', '', '', 3000, 0, 0, 1, 0, '', '', '2026-11-30 16:00', '2026-11-30'],
    ];
    const Ls = [
      ['o1', '', '', '', '사과잼', '', '잼', 1, 8000, 0],
      ['o1', '', '', '', '컵', '', '밸리곰', 1, 4000, 0],
    ];
    const d = parseSales(O, Ls)['2026-11-30'];
    expect(d.sales).toBe(5000);
    expect(d.orders).toBe(1);
    expect(d.cancelN).toBe(1);
    expect(d.internal.n).toBe(1);
    expect(d.prods['사과잼'][0] + d.prods['컵'][0]).toBe(10000);
    expect(d.cats['벨리곰']).toBeTruthy();
    expect(d.hours[14]).toEqual([10000, 1]);
    expect(d.multi).toBe(1);
  });
});
