import { describe, it, expect } from 'vitest';
import {
  stockAlerts,
  bizCh,
  weekFirst,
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
  it('판매 중단한 상품은 품절·재고 부족·유통기한에서 빠져요', () => {
    const r = stockAlerts(
      [
        { id: 'a', n: '단종잼', q: 0, m: 1 },
        { id: 'b', n: '단종꿀', q: 1, m: 1 },
      ],
      { a: { stop: true, exp: [{ d: '2026-12-07' }] }, b: { stop: true, min: 3 } },
      '2026-12-04',
    );
    expect(r.out).toEqual([]);
    expect(r.low).toEqual([]);
    expect(r.expL).toEqual([]);
    expect(r.exp[3]).toEqual([]);
  });
  it('보낼 게 없으면 빈 글', () => {
    const d = { out: [], low: [], exp: { 30: [], 14: [], 7: [], 3: [], 0: [] }, vmd: null };
    for (const k of ['out', 'low', 'exp', 'vmdw']) expect(dailyText(k, d)).toBe('');
    for (const k of ['out', 'low', 'exp', 'vmdw']) expect(dailyCard(k, d)).toBe(null);
  });
  it('이번 주 VMD 생각거리: 매주 첫 영업일 한 번 · 자리·제안·지키는 브랜드 · 예전 채널 이어 받기', () => {
    /* 2026-12-21 월(정기 휴무) → 22 화가 첫 영업일 */
    expect(['21', '22', '23', '27'].map((x) => weekFirst('2026-12-' + x, [1], []))).toEqual([
      false,
      true,
      false,
      false,
    ]);
    expect(weekFirst('2026-12-23', [1], ['2026-12-22'])).toBe(true);
    expect(weekFirst('2026-12-21', [], [])).toBe(true);
    expect(bizCh({ vmdt: 'c1', vmdp: 'c2', out: 'c3' })).toEqual({ vmdw: 'c1', out: 'c3' });
    expect(bizCh({ vmdp: 'c2', vmdw: '' })).toEqual({ vmdw: '' });
    const f = (name, rel, lv) => ({ fl: '1F', name, rel, lv, days: 20 });
    const R = {
      ok: true,
      nrec: 20,
      fx: { a: f('벽', 0.3, 'hi'), b: f('창가', 0.5, 'hi'), c: f('섬', -0.4, 'lo'), d: f('문', 0, 'mid') },
      hints: [{ hd: '가', t: '근거', q: '어떨까요?' }],
      keep: ['나', '다'],
    };
    const c = dailyCard('vmdw', { vmd: R });
    expect(c.rows.map((x) => x.c[0])).toEqual([
      '잘 팔리는 자리 · 1F 창가',
      '잘 팔리는 자리 · 1F 벽',
      '덜 팔리는 자리 · 1F 섬',
      '가',
      '자리 지키는 중 2개',
    ]);
    expect(c.ft).toContain('20일째');
    expect(dailyText('vmdw', { vmd: R })).toMatch(/이번 주 VMD 생각거리/);
    expect(dailyCard('vmdw', { vmd: { ok: true, fx: {}, hints: [], keep: [] } })).toBe(null);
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
    expect(BIZ.length).toBe(15);
  });
});
