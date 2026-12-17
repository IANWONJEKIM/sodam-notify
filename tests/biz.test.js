import { describe, it, expect } from 'vitest';
import {
  stockAlerts,
  stoppedBrands,
  dailyText,
  dailyCard,
  kvCard,
  oreqBrands,
  poChange,
  oreqChange,
  names,
  addDay,
  BIZ,
} from '../functions/bizrules.js';

describe('업무 알림 규칙', () => {
  it('품절·재고 부족(미만)·유통기한 D-30/14/7/3/당일', () => {
    const items = [
      { id: 'a', n: '사과잼', q: 0, m: 1 },
      { id: 'b', n: '배즙', q: 2, m: 1 },
      { id: 'c', n: '꿀', q: 3, m: 1 },
      { id: 'd', n: '안관리', q: 0, m: 0 },
      { id: 'e/1', n: '쿠키', q: 9, m: 1 },
    ];
    const xs = {
      a: { min: 3 },
      b: { min: 3, exp: [{ d: '2026-12-10' }] },
      c: { min: 3, exp: [{ d: '2026-12-03' }, { d: '2026-12-05' }] },
      e_1: { exp: [{ d: '2027-01-02' }] },
    };
    const r = stockAlerts(items, xs, '2026-12-03');
    expect(r.out).toEqual(['사과잼']);
    expect(r.low).toEqual(['배즙 2/3']);
    expect(r.exp[7]).toEqual(['배즙']);
    expect(r.exp[0]).toEqual(['꿀']);
    expect(r.exp[30]).toEqual(['쿠키']);
    expect(r.exp[3]).toEqual([]);
    expect(dailyText('exp', r)).toBe('⏳ 유통기한 알림\nD-30: 쿠키\nD-7: 배즙\n오늘 만료: 꿀');
    expect(dailyText('out', r)).toBe('🚫 품절 1개 · 사과잼');
  });
  it('판매 중단한 상품은 품절·재고 부족에서 빠져요', () => {
    const r = stockAlerts(
      [
        { id: 'a', n: '단종잼', q: 0, m: 1 },
        { id: 'b', n: '단종꿀', q: 1, m: 1 },
      ],
      { a: { stop: true }, b: { stop: true, min: 3 } },
      '2026-12-04',
    );
    expect(r.out).toEqual([]);
    expect(r.low).toEqual([]);
  });
  it('보낼 게 없으면 빈 글 · 휴무일엔 VMD 오늘 할 일 안 보냄', () => {
    const d = { out: [], low: [], exp: { 30: [], 14: [], 7: [], 3: [], 0: [] }, perf: [], closed: true };
    for (const k of ['out', 'low', 'exp', 'vmdt', 'vmdp']) expect(dailyText(k, d)).toBe('');
    expect(dailyText('vmdt', { ...d, closed: false })).toMatch(/오늘 VMD/);
  });
  it('발주서 상태: 입고 완료 대기 → 작업 → 입고 완료', () => {
    expect(poChange({ st: 'issue' }, { st: 'wait' })).toBe('wait');
    expect(poChange({ st: 'checking' }, { st: 'done' })).toBe('work');
    expect(poChange({ st: 'done' }, { st: 'done', tasks: { dp: { at: 1 } } })).toBe('rcv');
    expect(poChange({ st: 'done', tasks: { reg: 1 } }, { st: 'done', tasks: { reg: 1, pos: 1 } })).toBe('');
  });
  it('발주 요청: 불가·수량 변경', () => {
    expect(oreqChange({ st: 'open' }, { st: 'rejected' })).toBe('oreqr');
    expect(oreqChange({ st: 'checked', changes: [] }, { st: 'checked', changes: [{}] })).toBe('oreqq');
    expect(oreqChange({ st: 'open' }, { st: 'checked' })).toBe('');
  });
  it('표 카드 (원제님 2026-12-17): 품절·재고 부족·유통기한·빈 칸 빼기·20줄', () => {
    const items = [
      { id: 'a', n: '사과잼', q: 0, m: 1, br: '과수원' },
      { id: 'b', n: '배즙', q: 2, m: 1, br: '과수원' },
      { id: 'c', n: '꿀', q: 9, m: 1 },
    ];
    const xs = { b: { min: 3, exp: [{ d: '2026-12-06', q: 4 }] }, c: { exp: [{ d: '2026-12-03' }] } };
    const r = stockAlerts(items, xs, '2026-12-03');
    const out = dailyCard('out', r);
    expect(out.t).toBe('🚫 품절 1개');
    expect(out.rows).toEqual([{ c: ['사과잼', '과수원', '0'] }]);
    expect(dailyCard('low', r).rows[0].c).toEqual(['배즙', '과수원', '2', '3']);
    const ex = dailyCard('exp', r);
    expect(ex.rows.map((x) => x.c[0])).toEqual(['오늘 만료', 'D-3']);
    expect(ex.rows[1]).toEqual({ c: ['D-3', '배즙', '12/6', '4'], hot: true });
    expect(dailyCard('vmdp', { perf: [] })).toBe(null);
    const many = { outL: Array.from({ length: 25 }, (_, i) => ({ n: 'p' + i, br: '', q: 0 })) };
    const m = dailyCard('out', many);
    expect(m.rows.length).toBe(20);
    expect(m.more).toBe(5);
    expect(
      kvCard('x', [
        ['a', '1'],
        ['b', ''],
        ['c', null],
      ]).kv,
    ).toEqual([{ k: 'a', v: '1' }]);
    expect(oreqBrands({ lines: [{ br: 'A' }, { br: 'B' }, { br: 'A' }, { br: 'C' }] })).toBe('A, B 외');
  });
  it('기타', () => {
    expect(names(['a', 'b', 'c'], 2)).toBe('a, b 외 1개');
    expect(addDay('2026-12-03', -14)).toBe('2026-11-19');
    expect(BIZ.length).toBe(16);
  });
});

describe('판매 중단 브랜드 (VMD 성과 알림에서 빼기)', () => {
  it('상품이 전부 판매 중단인 브랜드만', () => {
    const items = [
      { id: 'a', n: 'A1', br: '가' },
      { id: 'b', n: 'B1', br: '나' },
      { id: 'c', n: 'B2', br: '나' },
      { n: 'C1', br: '다' },
    ];
    const xs = { a: { stop: true }, b: { stop: true }, n_C1: { stop: true } };
    expect(stoppedBrands(items, xs).sort()).toEqual(['가', '다']);
  });
});
