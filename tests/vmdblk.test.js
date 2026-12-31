/* 🧱 블록별 진열 기록·판매추이 · 🏅 종합 레벨 (functions/vmdblkrules.js · vmdlevel.js) */
import { describe, it, expect } from 'vitest';
import * as K from '../functions/vmdblkrules.js';
import * as P from '../functions/vmdmaprules.js';
import { vmdCalc } from '../functions/vmdrules.js';
import { outAt } from '../functions/vmdlinkrules.js';
import { levelOf } from '../functions/vmdlevel.js';
import { walkMix } from '../functions/walkrules.js';
import { addDay } from '../functions/calrules.js';

const nn = (s) => String(s).replace(/\s/g, '');
function map() {
  const m = P.emptyMap();
  ['a', 'b'].forEach((id, i) =>
    m.fl['1F'].fx.push({
      id,
      no: id.toUpperCase(),
      x: 20 * i,
      y: 0,
      w: 9,
      h: 9,
      faces: [{ id: 'f', name: '정면', w: 4, h: 5, bl: [] }],
    }),
  );
  P.addBlock(m, 'a', 'f', { x: 0, y: 0, w: 2, h: 1 }, 'n', 'a1');
  P.addBlock(m, 'a', 'f', { x: 2, y: 0, w: 2, h: 1 }, 'n', 'a2');
  P.addBlock(m, 'a', 'f', { x: 0, y: 4, w: 2, h: 1 }, 'st', 'a3');
  P.addBlock(m, 'b', 'f', { x: 0, y: 0, w: 2, h: 1 }, 'n', 'b1');
  return m;
}
const q = (n, id) => ({ n, b: '', id: id || '' }),
  live = (it, bb) => ({ it, bb });

describe('밤마다 남기는 블록 기록', () => {
  const s = K.blkSnap(
    map(),
    live({ a1: { 가: [q('컵', '1'), q('접시', '2')] } }, { a1: ['가'], a3: ['가'], b1: ['나'] }),
  );
  it('블록마다 상품 · 상품이 없으면 브랜드만 · 적재는 뺌 · 빈 매장은 안 남김', () => {
    expect(s.b).toEqual({
      a1: [
        ['가', '컵', '1'],
        ['가', '접시', '2'],
      ],
      b1: [['나', '', '']],
    });
    expect(s.m.a1.slice(0, 3)).toEqual(['1F', 'a', 'A 구역']);
    expect(K.blkSnap(map(), live({}, {}))).toBe(null);
  });
  it('달 문서에 더해도 앞날은 그대로, 상품 이름은 한 번만 · 깨진 날은 건너뜀', () => {
    let d = K.blkPut(undefined, '2026-12-30', s);
    d = K.blkPut(d, '2026-12-31', K.blkSnap(map(), live({ b1: { 가: [q('컵', '1')] } }, { b1: ['가'] })));
    expect(JSON.parse(d.t).x).toHaveLength(3);
    d.d['2026-12-29'] = '{';
    const R = K.blkRead([d, undefined]);
    expect(Object.keys(R.d).sort()).toEqual(['2026-12-30', '2026-12-31']);
    expect(R.d['2026-12-30'].a1[1]).toEqual(['가', '접시', '2']);
    expect(R.d['2026-12-31']).toEqual({ b1: [['가', '컵', '1']] });
  });
});

describe('블록별 판매추이', () => {
  const rec = (days) => ({
    d: days,
    b: {
      a1: ['1F', 'a', 'A 구역', 'A-1-1'],
      a2: ['1F', 'a', 'A 구역', 'A-1-2'],
      b1: ['1F', 'b', 'B 구역', 'B-1-1'],
    },
  });
  const items = [
      { id: '1', nn: '새컵', br: '가' },
      { id: '2', nn: '접시', br: '가' },
      { id: '3', nn: '잼', br: '나' },
    ],
    day = (p) => ({ t: 1, p }),
    run = (days, sd, o) => K.blkTrend({ rec: rec(days), sd, items, today: '2026-12-10', nn, ...o });
  it('블록을 더하면 구역, 구역 + 위치 미등록 = 매장 전체 · 여러 블록은 나눠 셈 · 바뀐 이름도 이어짐', () => {
    const R = run(
      {
        '2026-12-01': {
          a1: [['가', '컵', '1']],
          a2: [
            ['가', '컵', '1'],
            ['나', '', ''],
          ],
          b1: [['가', '접시', '2']],
        },
      },
      {
        '2026-11-30': day({ 새컵: [900, 9] }) /* 기록 전 */,
        '2026-12-01': day({ 새컵: [300, 3], 접시: [100, 1], 잼: [50, 5], 우산: [70, 7] }),
        '2026-12-10': day({ 새컵: [900, 9] }) /* 오늘 */,
      },
    );
    const sum = (id) => Object.values(R.B[id].d).reduce((a, x) => a + x[0], 0);
    expect([sum('a1'), sum('a2'), sum('b1')]).toEqual([1.5, 6.5, 1]);
    expect(R.un).toEqual([7, 70]);
    expect(R.all[0]).toBe(sum('a1') + sum('a2') + sum('b1') + R.un[0]);
    expect(R.B.a1.its[0]).toMatchObject({ n: '컵', q: 1.5, k: 2 });
    const A = K.blkBars(R, [R.B.a1, R.B.a2], 'w', 12);
    expect(A[0]).toMatchObject({ k: '2026-11-30', q: 8 });
    expect(A.map((x) => x.q)).toEqual([8, 0]);
    expect(K.blkBars(R, [R.B.b1], 'm', 5)).toEqual([{ k: '2026-12', q: 1, a: 100 }]);
  });
  it('상품이 바뀌어도 블록의 지난 판매는 그대로, 상품마다 기간이 남음 · 못 남긴 날은 앞 기록으로', () => {
    const R = run(
      { '2026-12-01': { a1: [['가', '컵', '1']] }, '2026-12-04': { a1: [['나', '잼', '3']], b1: [['가', '컵', '1']] } },
      {
        '2026-12-01': day({ 새컵: [1, 2] }),
        '2026-12-03': day({ 새컵: [1, 1] }),
        '2026-12-04': day({ 새컵: [1, 4], 잼: [1, 6] }),
      },
    );
    expect(R.B.a1.d).toEqual({ '2026-12-01': [2, 1], '2026-12-03': [1, 1], '2026-12-04': [6, 1] });
    expect(R.B.a1.its.map((x) => [x.n, x.a, x.z, x.q])).toEqual([
      ['잼', '2026-12-04', '2026-12-04', 6],
      ['컵', '2026-12-01', '2026-12-01', 3],
    ]);
    expect(R.B.a1.chg).toEqual(['2026-12-04']);
  });
  it('VMD 제외 상품은 합계에서도 뺌 · 기록이 없으면 빈 값', () => {
    const R = run({ '2026-12-01': {} }, { '2026-12-01': day({ 잼: [1, 1] }) }, { skip: (n) => n === '잼' });
    expect([R.all[0], R.un[0]]).toEqual([0, 0]);
    expect(run({}, {}).from).toBe('');
    expect(K.blkBars(run({}, {}), [], 'w', 12)).toEqual([]);
  });
});

describe('브랜드가 여러 구역에 있을 때 상품으로 나눔', () => {
  const T = '2026-12-20',
    items = [1, 2, 3, 4].map((i) => ({
      id: 'p' + i,
      n: '상품' + i,
      nn: '상품' + i,
      br: '가',
      c: '잡화',
      m: false,
      q: 0,
    })),
    calc = (p) => {
      const sd = {},
        snaps = {};
      for (let i = 1; i < 20; i++) {
        const d = addDay(T, -i);
        sd[d] = { t: 1, p: { 상품1: [10, 1], 상품2: [10, 1] } };
        snaps[d] = { b: { 가: ['a', 'b'] }, fx: {}, ...(p ? { p: { 가: p } } : {}) };
      }
      return vmdCalc({
        cfg: { ex: { c: [], m: [], n: [] } },
        items,
        sd,
        logs: [],
        today: T,
        nn,
        map: map(),
        place: { m: {} },
        snaps,
      });
    };
  it('팔린 상품이 있던 구역에만 · 합은 그대로 · 한 구역이라도 상품을 모르면 똑같이 나눔', () => {
    const pz = [
      ['p1', '상품1', ['a']],
      ['p2', '상품2', ['a']],
      ['p3', '상품3', ['b']],
      ['p4', '상품4', ['b']],
    ];
    let R = calc(pz);
    const n = R.fx.a.n;
    expect(n).toBeGreaterThan(0);
    expect(R.fx.b.n).toBe(0);
    expect(R.fx.a.brs[0].k).toBe(1);
    R = calc(pz.slice(0, 2));
    expect([R.fx.a.n, R.fx.b.n]).toEqual([n / 2, n / 2]);
    expect(R.fx.a.brs[0].k).toBe(2);
    expect(calc().fx.a.n).toBe(n / 2);
  });
  it('하루 배치에 여러 구역 브랜드의 상품 위치를 같이 남김', () => {
    const it0 = { a1: { 가: [q('컵', '1')] }, a2: { 가: [q('컵', '1')] }, b1: { 가: [q('컵', '1'), q('접시')] } };
    expect(P.daySnap(map(), { m: { 가: ['a1', 'a2', 'b1'] } }, it0).p).toEqual({
      가: [
        ['1', '컵', ['a', 'b']],
        ['', '접시', ['b']],
      ],
    });
    expect(P.daySnap(map(), { m: { 가: ['a1', 'a2'] } }, it0).p).toBeUndefined();
  });
});

describe('품절', () => {
  const inv = [
      { br: '가', n: '컵', id: '1', out: true },
      { br: '가', n: '접시', id: '2', out: false },
      { br: '나', n: '잼', id: '3', out: true },
      { br: '다', n: '초', id: '4', out: true },
      { br: '다', n: '향', id: '5', out: false },
    ],
    it0 = { a1: { 가: [q('컵', '1')] }, a2: { 가: [q('접시', '2')] }, b1: { 가: [q('컵', '1')] } };
  it('밤 기록에 거기 있는 상품이 모두 품절인 구역 · 브랜드만 등록했으면 그 브랜드가 모두 품절일 때', () => {
    const pl = { m: { 가: ['a1', 'a2', 'b1'], 나: ['a1'], 다: ['b1'] } };
    expect(P.daySnap(map(), pl, it0, outAt(inv)).z).toEqual({ 가: ['b'], 나: ['a'] });
    expect(P.daySnap(map(), pl, it0).z).toBeUndefined();
  });
  it('하루 종일 품절이던 날만 뺌 · 품절된 날 팔렸으면 셈', () => {
    const T = '2026-12-20',
      sd = {},
      snaps = {};
    for (let i = 1; i < 11; i++) {
      const d = addDay(T, -i);
      sd[d] = { t: 1, p: i > 5 ? { 컵: [10, 1] } : i === 5 ? { 컵: [10, 1] } : {} };
      snaps[d] = { b: { 가: ['a'] }, fx: {}, ...(i <= 5 ? { z: { 가: ['a'] } } : {}) };
    }
    const f = vmdCalc({
      cfg: { ex: { c: [], m: [], n: [] } },
      items: [{ id: '1', n: '컵', nn: '컵', br: '가', c: '잡화', m: true, q: 0 }],
      sd,
      logs: [],
      today: T,
      nn,
      map: map(),
      place: { m: { 가: ['a1'] } },
      snaps,
    }).fx.a;
    expect([f.days, f.n]).toEqual([6, 6]);
  });
});

describe('종합 레벨', () => {
  it('판매를 체류보다 2배 · 한쪽을 모르면 레벨 없음', () => {
    const g = (s) => ['hi', 'mid', 'lo'].map((d) => levelOf(s, d).g).join('');
    expect([g('hi'), g('mid'), g('lo')]).toEqual(['AAB', 'BBC', 'CDD']);
    expect(levelOf('', 'hi')).toBe(null);
    expect(levelOf('hi', '')).toBe(null);
  });
  it('체류: 층마다 새 기록이 30팀을 넘으면 새 기록만', () => {
    const w = (n1, n2, t) => ({
      n: n1,
      fl: { '1F': n1, '2F': n2 },
      avg: {},
      avp: { '1F': t, '2F': t },
      of: { '1F': t, '2F': t },
      zs: ['1F', '2F'].map((fl) => ({ fl, id: fl, t })),
    });
    const M = walkMix(w(140, 60, 1), w(32, 12, 0));
    expect(M.fl).toEqual({ '1F': 32, '2F': 60 });
    expect(M.zs.map((z) => z.t)).toEqual([0, 1]);
    expect(walkMix(null, null)).toBe(null);
  });
});
