// 시트 연동: 링크 → ID, 표 머리글, 실시간 매출 하루 요약 (functions/sheetparse.js)
import { describe, it, expect } from 'vitest';
import { sheetIdOf, tableOf, parseSales, cellDate, hashOf, normStock } from '../functions/sheetparse.js';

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
    expect(d.hours[14]).toEqual([10000, 1, 12000]);
    expect(d.multi).toBe(1);
    expect(d.size).toEqual([0, 1, 0, 0, 0]);
    expect(d.aovb).toEqual([0, 1, 0, 0, 0, 0]);
    expect(d.maxOrder).toBe(10000);
    /* 판매가(정가 합계)도 남겨요 */
    expect(d.prods['사과잼'][3]).toBe(8000);
    expect(d.prods['컵'][3]).toBe(4000);
  });
  it('전액 할인(0원) 주문도 상품 수량·판매가는 남아요 (원제님 2026-12-08)', () => {
    const O = [['f1', '', '', '0원', '', '', '', 9000, 9000, 0, 1, 0, '', '', '2026-12-01 13:00', '2026-12-01']];
    const Ls = [['f1', '', '', '', '포어 패드', '', 'BEAUTY', 1, 9000, 9000]];
    const d = parseSales(O, Ls)['2026-12-01'];
    expect(d.sales).toBe(0);
    expect(d.prods['포어 패드']).toEqual([0, 1, 'BEAUTY', 9000]);
    /* 시간대: 건수는 결제된 주문만, 할인 포함 금액엔 넣어요 → 더하면 그날 할인 포함 매출 */
    expect(d.hours[13]).toEqual([0, 0, 9000]);
    expect(d.gross).toBe(9000);
  });
});

describe('재고 → 정해진 모양', () => {
  it('브랜드(상품 DB 제조사)·업체(셀러관리)를 붙이고 숫자로 바꿔요', () => {
    const stock = {
      cols: [
        '상품 ID',
        '상품명',
        '바코드',
        '옵션',
        '카테고리',
        '현재 재고',
        '판매가',
        '재고 관리',
        '재고 최종 변경 시각',
        '갱신 시각',
      ],
      rows: [
        ['11', '머그컵 그린', '880123', '', 'LIVING', '3', '12,000', 'Y', '2026-11-29 10:00', '2026-11-30 23:01:54'],
        ['12', '키링', '880456', '', 'ACC', '0', '5000', 'N', '', '2026-11-30 23:01:54'],
      ],
    };
    const pdb = { cols: ['상품 ID', '상품이름', '제조사'], rows: [['11', '머그컵 그린', '소담공방']] };
    const seller = { cols: ['업체명', '브랜드명', '상품명'], rows: [['배추상회', '복온당', '키링']] };
    const r = normStock(stock, pdb, seller);
    expect(r.upd).toBe('2026-11-30 23:01:54');
    expect(r.rows[0]).toEqual([
      '11',
      '머그컵 그린',
      '880123',
      '',
      'LIVING',
      3,
      12000,
      1,
      '2026-11-29 10:00',
      '소담공방',
      '',
    ]);
    expect(r.rows[1].slice(5, 8)).toEqual([0, 5000, 0]);
    expect(r.rows[1].slice(9)).toEqual(['복온당', '배추상회']);
  });
  it('필요한 칸이 없으면 알려 줘요', () => {
    expect(() => normStock({ cols: ['a'], rows: [] })).toThrow();
  });
});
