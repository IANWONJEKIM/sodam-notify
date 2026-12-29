import { describe, it, expect } from 'vitest';
import {
  stockSt,
  invCalc,
  passF,
  hit,
  invList,
  xid,
  orderMarks,
  lossLines,
  lossQty,
  lossTitle,
  lossKv,
} from '../functions/opsrules.js';
import { stockAlerts } from '../functions/bizrules.js';

/* OPS 상품 목록 (web/src/stock.js 화면) · 상태는 매일 11시 업무 알림과 같은 함수 */
const T = '2026-12-20';

describe('상품 상태', () => {
  it('판매 중단 > 품절(재고 관리 + 0 이하) > 최소 재고 미만', () => {
    expect(stockSt(true, 0, { stop: true, min: 5 })).toBe('stop');
    expect(stockSt(true, 0, {})).toBe('out');
    expect(stockSt(true, -2, { min: 5 })).toBe('out');
    /* 재고 관리 안 하는 상품은 품절이 아님 */
    expect(stockSt(false, 0, {})).toBe('');
    expect(stockSt(true, 2, { min: 3 })).toBe('min');
    /* '미만'일 때만 */
    expect(stockSt(true, 3, { min: 3 })).toBe('');
    expect(stockSt(true, 3, null)).toBe('');
  });
  it('매일 11시 알림도 같은 기준 (판매 중단은 빼고, 품절이면 재고 부족에 안 넣음)', () => {
    const items = [
      { id: 'a', n: '품절', m: true, q: 0 },
      { id: 'b', n: '부족', m: true, q: 1 },
      { id: 'c', n: '중단', m: true, q: 0 },
      { id: 'd', n: '품절+최소', m: true, q: 0 },
    ];
    const xs = { b: { min: 3 }, c: { stop: true }, d: { min: 3 } };
    const A = stockAlerts(items, xs, T);
    expect(A.out).toEqual(['품절', '품절+최소']);
    expect(A.low).toEqual(['부족 1/3']);
    const rows = items.map((it) => invCalc(it, xs[it.id], {}, T).st);
    expect(rows).toEqual(['out', 'min', 'stop', 'out']);
  });
  it('stockx 문서 id = 상품 키의 / 를 _ 로', () => {
    expect(xid('n_사과/배')).toBe('n_사과_배');
  });
});

describe('상품 한 줄 계산', () => {
  it('최근 7일·30일 판매, 30일 그래프', () => {
    const by = { '2026-12-20': 2, '2026-12-14': 1, '2026-12-13': 4, '2026-11-21': 5, '2026-11-20': 9 };
    const c = invCalc({ m: true, q: 5 }, {}, by, T);
    expect(c.s7).toBe(3);
    expect(c.s30).toBe(12);
    expect(c.days.length).toBe(30);
    expect(c.days[0]).toEqual(['2026-11-21', 5]);
    expect(c.days[29]).toEqual([T, 2]);
  });
  it('유통기한 = 가장 가까운 날 · 남은 날(지난 건 음수) · 빈 칸은 무시', () => {
    const c = invCalc({ m: true, q: 5 }, { exp: [{ d: '2027-01-10' }, { d: '' }, { d: '2026-12-18' }] }, {}, T);
    expect(c.exp).toBe('2026-12-18');
    expect(c.expD).toBe(-2);
    expect(invCalc({ m: true, q: 5 }, {}, {}, T).expD).toBe(null);
    /* 나눠 입고된 유통기한 모두, 가까운 순 (원제님 2026-12-24) */
    expect(invCalc({ m: true, q: 5 }, { exp: [{ d: '2027-01-10', q: 4 }, { d: '2026-12-18' }] }, {}, T).exps).toEqual([
      { d: '2026-12-18', dd: -2, q: 0 },
      { d: '2027-01-10', dd: 21, q: 4 },
    ]);
  });
});

describe('찾기·거르기·정렬', () => {
  const it1 = { n: '사과 잼', br: '농장', c: '식품', v: '', b: '8801234567890', m: true, q: 0 },
    it2 = { n: '유리 컵', br: '공방', c: '리빙', v: '대', b: '1111,8809999000123', m: true, q: 7 },
    it3 = { n: '사과 칩', br: '농장', c: '식품', b: '', m: true, q: 3 };
  it('바코드 끝자리 · 8자리 이상은 통째로도 · 글은 낱말이 모두 들어 있어야', () => {
    expect(hit(it1, '7890')).toBe(true);
    expect(hit(it2, '000123')).toBe(true);
    expect(hit(it2, '1111')).toBe(true);
    expect(hit(it1, '12')).toBe(false);
    expect(hit(it1, '잼 농장')).toBe(true);
    expect(hit(it2, '컵 대')).toBe(true);
    expect(hit(it1, '사과 컵')).toBe(false);
    expect(hit(it1, '')).toBe(true);
  });
  it('거르기', () => {
    const c = (st, stop, expD) => ({ st, stop, expD });
    expect(passF(c('', false, null), 'live')).toBe(true);
    expect(passF(c('stop', true, null), 'live')).toBe(false);
    expect(passF(c('out', false, null), 'out')).toBe(true);
    expect(passF(c('out', false, null), 'min')).toBe(false);
    expect(passF(c('', false, 3), 'exp')).toBe(true);
    expect(passF(c('stop', true, 3), 'exp')).toBe(false);
    expect(passF(c('stop', true, null), 'stop')).toBe(true);
    expect(passF(c('stop', true, null), 'all')).toBe(true);
  });
  it('목록: 카테고리·찾기 → 거르기별 수 · 정렬', () => {
    const rows = [it1, it2, it3].map((it, i) => ({
      it,
      c: invCalc(it, i === 2 ? { min: 5, exp: [{ d: '2026-12-25' }] } : {}, { [T]: i }, T),
    }));
    const L = invList(rows, { cat: '식품', q: '', f: 'live', sort: 'qa' });
    expect(L.out.map((x) => x.it.n)).toEqual(['사과 잼', '사과 칩']);
    expect(L.cnt).toMatchObject({ live: 2, all: 2, out: 1, min: 1, exp: 1, stop: 0 });
    expect(invList(rows, { f: 'all', sort: 'qd' }).out.map((x) => x.it.q)).toEqual([7, 3, 0]);
    expect(invList(rows, { f: 'all', sort: 'sd' }).out.map((x) => x.it.n)).toEqual(['사과 칩', '유리 컵', '사과 잼']);
    expect(invList(rows, { f: 'exp' }).out.map((x) => x.it.n)).toEqual(['사과 칩']);
  });
});
describe('로스 한 건에 상품 여러 개', () => {
  const l = (n, br, q) => ({ id: n, n, b: '', br, q });
  it('예전 한 개 기록도 같은 모양으로', () => {
    const o = { pid: '7', n: '크림', b: '880', q: 2 };
    expect(lossLines(o)).toEqual([{ id: '7', n: '크림', b: '880', br: '', q: 2 }]);
    expect(lossTitle(o)).toBe('크림');
    expect(lossKv(o)).toEqual([
      ['상품', '크림'],
      ['수량', '2개'],
    ]);
    expect(lossLines(null)).toEqual([]);
    expect(lossTitle({})).toBe('');
  });
  it('여러 개: 브랜드가 같으면 브랜드로, 섞이면 첫 상품으로', () => {
    const a = { n: '크림 외 1품목', q: 5, lines: [l('크림', '가', 2), l('토너', '가', 3)] };
    expect(lossQty(a)).toBe(5);
    expect(lossTitle(a)).toBe('가 2품목');
    expect(lossTitle({ lines: [l('크림', '가', 1), l('토너', '나', 1)] })).toBe('크림 외 1품목');
    expect(lossTitle({ lines: [l('크림', '', 1), l('토너', '', 1)] })).toBe('크림 외 1품목');
    expect(lossKv(a)).toEqual([
      ['크림', '2개'],
      ['토너', '3개'],
      ['합계', '2품목 5개'],
    ]);
  });
  it('알림 표는 20품목까지', () => {
    const L = Array.from({ length: 23 }, (_, i) => l('p' + i, '가', 1));
    const kv = lossKv({ lines: L });
    expect(kv.length).toBe(22);
    expect(kv[20]).toEqual(['그 밖에', '3품목']);
  });
});

describe('발주대기·입고예정 (상품 목록 상태)', () => {
  const nn = (s) =>
    String(s || '')
      .replace(/\s+/g, '')
      .toLowerCase();
  const I = [
    { key: 'a', id: 'a', n: '컵', nn: '컵', b: '111' },
    { key: 'b', id: 'b', n: '노 트', nn: '노트', b: '222, 333' },
  ];
  const ln = (id, o) => ({ id, n: id === 'a' ? '컵' : '노트', q: 5, ...o });
  const po = (o) => ({ ch: '소담상회', lines: [ln('a')], ...o });
  const mk = (r, p) => orderMarks(I, r, p, nn);
  it('요청(확인 전·확인함) = 발주대기, 발주서 = 입고예정, 둘 다면 입고예정', () => {
    expect(
      mk(
        [
          { st: 'open', lines: [ln('a')] },
          { st: 'checked', lines: [ln('b')] },
        ],
        [],
      ),
    ).toEqual({ a: 'wait', b: 'wait' });
    expect(
      mk(
        [
          { st: 'ordered', lines: [ln('a')] },
          { st: 'rejected', lines: [ln('b')] },
        ],
        null,
      ),
    ).toEqual({});
    expect(mk([{ st: 'open', lines: [ln('a')] }], [po({ st: 'open' })])).toEqual({ a: 'in' });
    expect(mk([{ st: 'open', lines: [ln('a', { q: 0, q0: 5 })] }], [])).toEqual({});
  });
  it('POS 재고 작업을 마치거나 입고 완료면 풀림', () => {
    for (const st of ['open', 'checking', 'wait', 'issue', 'done']) expect(mk([], [po({ st })])).toEqual({ a: 'in' });
    expect(mk([], [po({ st: 'done', tasks: { reg: {} } })])).toEqual({ a: 'in' });
    expect(mk([], [po({ st: 'done', tasks: { pos: {} } })])).toEqual({});
    expect(mk([], [po({ st: 'done', tasks: { dp: {} } })])).toEqual({});
  });
  it('다른 곳으로 가는 물량은 빼고, 상품 ID 가 없으면 바코드·이름으로', () => {
    expect(mk([{ st: 'open', ch: '로컬팝업', lines: [ln('b')] }], [po({ st: 'open', ch: '소담이츠' })])).toEqual({});
    expect(
      mk(
        [],
        [
          po({
            st: 'open',
            lines: [
              { n: '다른 이름', b: '333', q: 1 },
              { n: ' 컵 ', q: 1 },
            ],
          }),
        ],
      ),
    ).toEqual({ a: 'in', b: 'in' });
    expect(mk(null, null)).toEqual({});
  });
  it('발주서 상품명이 우리 상품과 다르면, 그 발주서로 발주된 요청의 상품을 입고예정으로', () => {
    const odd = { id: 'p1', st: 'open', lines: [{ id: '', n: '업체가 쓴 이름', b: '자체 바코드', q: 5 }] },
      r = (o) => [{ st: 'ordered', lines: [ln('a', { po: 'p1' }), ln('b')], ...o }];
    expect(mk(r(), [po(odd)])).toEqual({ a: 'in' });
    expect(mk(r({ st: 'checked' }), [po(odd)])).toEqual({ a: 'in', b: 'wait' });
    /* 모두 이어진 발주서는 발주서에 적힌 상품만 */
    expect(mk(r(), [po({ id: 'p1', st: 'open', lines: [ln('b')] })])).toEqual({ b: 'in' });
    /* 입고가 끝났거나 · 거절 · 0개 · 다른 곳 물량이면 아니에요 */
    expect(mk(r(), [po({ ...odd, st: 'done', tasks: { pos: {} } })])).toEqual({});
    expect(mk(r({ st: 'rejected' }), [po(odd)])).toEqual({});
    expect(mk([{ st: 'ordered', lines: [ln('a', { po: 'p1', q: 0 })] }], [po(odd)])).toEqual({});
    expect(mk(r({ ch: '로컬팝업' }), [po(odd)])).toEqual({});
  });
});
