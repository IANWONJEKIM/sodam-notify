/* 이전 DP 기록 ↔ 블록 연결 (functions/vmdlinkrules.js) */
import { describe, it, expect } from 'vitest';
import * as L from '../functions/vmdlinkrules.js';
import { normMap } from '../functions/vmdmaprules.js';

const fx = (id, no, x) => ({
  id,
  no,
  x,
  y: 0,
  w: 2,
  h: 1,
  faces: [
    {
      id: 'f',
      w: 2,
      h: 2,
      eye: [],
      bl: [0, 1, 2, 3].map((i) => ({
        id: id + i,
        no: '',
        x: i % 2,
        y: i < 2 ? 1 : 0,
        w: 1,
        h: 1,
        t: i === 3 ? 'st' : 'n',
      })),
    },
  ],
});
const map = normMap({ v: 1, fl: { '1F': { w: 10, h: 5, fx: [fx('a', 'A', 0), fx('b', 'LIVING', 4)] } } });
const rec = (id, date, brand, s, items, o) => ({
  id,
  v: 2,
  date,
  at: Date.parse(date),
  brand,
  items: items.map((n) => ({ n, id: 'p' + n })),
  from: null,
  to: { fl: '1F', z: 'FANCY', s },
  out: false,
  ...o,
});
const link = (place, l, bl, others, o) =>
  L.linkSave(map, place, l, { bl, items: l.items, here: true, ...o }, others || [], 'u', 9e12);
const after = (l, r) => ({ ...l, ...r.rec });

describe('목록', () => {
  const A = rec('1', '2026-11-01', '가', '1단', ['컵', '접시']),
    B = rec('2', '2026-11-05', '가', '2단', ['컵']),
    C = rec('3', '2026-11-03', '가', '3단', ['접시'], { out: true }),
    D = rec('4', '2026-11-02', '나', '1단', ['컵']);
  it('현재 진열 = 그 뒤 다른 기록에 안 나온 상품이 있는 기록 (브랜드가 여러 곳이어도 상품마다)', () => {
    const Q = L.linkQueue([A, B, C, D]);
    expect(Q.now.map((l) => l.id)).toEqual(['4', '2']);
    expect(Q.old.map((l) => l.id)).toEqual(['1']);
    expect(Q.here[2].map((x) => x.n)).toEqual(['컵']);
  });
  it('판매 중단 상품뿐이면 지난 기록', () => {
    expect(L.linkQueue([D], () => false).old.length).toBe(1);
  });
  it('상품을 안 적은 기록은 그 브랜드의 마지막 기록일 때만 현재 진열', () => {
    const E = rec('5', '2026-11-01', '다', '1단', []),
      F = rec('6', '2026-11-09', '다', '2단', []);
    const Q = L.linkQueue([E, F]);
    expect([Q.now.map((l) => l.id), Q.old.map((l) => l.id)]).toEqual([['6'], ['5']]);
  });
  it('위치 기준 새 기록에 나온 상품은 지난 기록', () => {
    const v4 = { id: '9', v: 4, date: '2026-12-28', at: 1, ch: [{ b: '나', k: 'in', items: D.items, pl: [] }] };
    expect(L.linkQueue([D, v4]).old.map((l) => l.id)).toEqual(['4']);
  });
});

describe('추천', () => {
  it('같은 자리를 다르게 적은 글을 하나로', () => {
    const k = (s) => L.placeKey({ fl: '1F', z: '로컬렉', s });
    expect(k('로컬렉 세 번째 단 우측')).toBe(k('3단 우측'));
    expect(k('두/세 번째 단 중간')).toBe(k('2/3단 중앙'));
    expect(k('3단 우측')).not.toBe(k('3단 좌측'));
  });
  it('같은 글 → 그 블록 · 같은 구역 이름 → 가장 많이 고른 구역 · 이름이 같은 구역', () => {
    const A = rec('1', '2026-11-01', '가', '1단', ['컵']),
      done = after(A, link({ m: {} }, A, ['a0', 'a1']));
    expect(L.suggest([done], rec('2', '2026-11-02', '나', '1단', []), map)).toMatchObject({
      fx: 'a',
      bl: ['a0', 'a1'],
      why: 'same',
    });
    expect(L.suggest([done], rec('2', '2026-11-02', '나', '5단', []), map)).toMatchObject({ fx: 'a', bl: [] });
    const liv = rec('3', '2026-11-02', '나', '5단', [], { to: { fl: '1F', z: 'LIVING', s: '5단' } });
    expect(L.suggest([], liv, map).fx).toBe('b');
  });
});

describe('저장·해제', () => {
  const A = rec('1', '2026-11-01', '가', '1단', ['컵']);
  it('기록은 블록 사본으로, 배치엔 더하기만 · 해제하면 모두 원래대로', () => {
    const place = { m: { 가: ['b0'], 나: ['a0'] } },
      r = link(place, A, ['a0']);
    expect(r.rec).toMatchObject({ v: 3, to: { fx: 'a', bl: ['a0'], lb: ['A-1-1'] } });
    expect(r.m).toEqual({ 가: ['b0', 'a0'], 나: ['a0'] });
    const u = L.linkUndo({ m: r.m }, after(A, r), [], 1);
    expect(u.m).toEqual(place.m);
    expect(u.rec).toMatchObject({ v: 2, brand: '가', to: A.to, items: A.items });
  });
  it('직접 넣은 배치는 해제해도 그대로 · 지금은 없으면 배치에 안 넣음', () => {
    const place = { m: { 가: ['a0'] } },
      r = link(place, A, ['a0']);
    expect(L.linkUndo({ m: r.m }, after(A, r), [], 1).m).toEqual(place.m);
    expect(link({ m: {} }, A, ['a0'], [], { here: false }).m).toEqual({});
  });
  it('두 기록이 같은 블록이면 하나를 해제해도 남음', () => {
    const B = rec('2', '2026-11-02', '가', '1단', ['접시']),
      r1 = link({ m: {} }, A, ['a0']),
      A1 = after(A, r1),
      r2 = link({ m: r1.m }, B, ['a0'], [A1]),
      B1 = after(B, r2);
    const u = L.linkUndo({ m: r2.m }, A1, [B1], 1);
    expect(u.m).toEqual({ 가: ['a0'] });
    expect(L.linkUndo({ m: u.m }, B1, [], 1).m).toEqual({});
  });
  it('다시 고르면 앞서 넣은 블록은 빠지고 원래 글은 그대로 남음', () => {
    const r = link({ m: {} }, A, ['a0']),
      r2 = link({ m: r.m }, after(A, r), ['b1']);
    expect(r2.m).toEqual({ 가: ['b1'] });
    expect(r2.rec.lk).toMatchObject({ v0: 2, to0: A.to });
  });
  it('적재 블록·없어진 블록만 고르면 저장 안 함 · 브랜드 없는 기록은 고른 브랜드로', () => {
    expect(link({ m: {} }, A, ['a3'])).toBeNull();
    const N = rec('5', '2026-11-01', '', '1단', []),
      r = link({ m: {} }, N, ['a0'], [], { brand: '다' });
    expect([r.rec.brand, r.m]).toEqual(['다', { 다: ['a0'] }]);
    expect(L.linkUndo({ m: r.m }, after(N, r), [], 1)).toMatchObject({ m: {}, rec: { brand: '' } });
  });
});

describe('블록 → 브랜드 → 상품', () => {
  const A = rec('1', '2026-11-01', '가', '1단', ['컵', '접시']);
  const r = link({ m: {} }, A, ['a0', 'a1']),
    A1 = after(A, r);
  it('연결한 상품이 블록마다 · 배치에서 빠진 브랜드는 안 보임', () => {
    expect(L.itemsAt([A1], { m: r.m }).a0.가.map((x) => x.n)).toEqual(['컵', '접시']);
    expect(L.itemsAt([A1], { m: { 가: ['a1'] } }).a0).toBeUndefined();
  });
  it('자동 표시: 그 뒤 기록으로 옮긴 상품은 앞 기록의 블록에 안 보임 (연결한 순서와 상관없이)', () => {
    const B = rec('2', '2026-11-05', '가', '2단', ['컵']),
      rb = link({ m: r.m }, B, ['b0'], [A1], { auto: true }),
      B1 = after(B, rb),
      ra = link({ m: rb.m }, A, ['a0'], [B1], { auto: true }),
      o = L.itemsAt([after(A, ra), B1], { m: ra.m });
    expect(ra.rec.lk.auto).toBe(true);
    expect(o.a0.가.map((x) => x.n)).toEqual(['접시']);
    expect(o.b0.가.map((x) => x.n)).toEqual(['컵']);
  });
  it('그 뒤 위치 기준 기록으로 일부 상품을 옮기면 따라감', () => {
    const v4 = {
      id: '9',
      v: 4,
      at: 9.1e12,
      loc: { bl: ['a0', 'a1'] },
      ch: [{ b: '가', k: 'out', rem: true, items: [A.items[0]], to: { bl: ['b0'] } }],
    };
    const o = L.itemsAt([A1, v4], { m: { 가: ['a0', 'b0'] } });
    expect(o.a0.가.map((x) => x.n)).toEqual(['접시']);
    expect(o.b0.가.map((x) => x.n)).toEqual(['컵']);
  });
});

describe('날마다 있던 구역 (상품마다 따라감)', () => {
  const to = (id) => ({ v: 3, to: { fx: id } }),
    ev = (date, items, o) => ({ date, brand: '가', items: items.map((n) => ({ n })), ...o });
  it('다른 상품을 다른 구역에 두면 두 구역 · 같은 상품을 옮기면 새 구역만', () => {
    const t = L.trackBrand([ev('1', ['컵'], to('a')), ev('2', ['접시'], to('b')), ev('3', ['컵'], to('b'))]);
    expect(t.map((x) => x.fx)).toEqual([['a'], ['a', 'b'], ['b']]);
  });
  it('아직 연결 안 한 기록이 섞이면 모름 → 그 상품을 옮긴 기록이 연결되면 다시 앎', () => {
    const t = L.trackBrand([
      ev('1', ['컵'], { v: 2 }),
      ev('2', ['접시'], to('b')),
      ev('3', ['컵'], to('a')),
      ev('4', ['컵'], { v: 3, out: true }),
    ]);
    expect(t.map((x) => x.fx)).toEqual([null, null, ['a', 'b'].sort().reverse().sort(), ['b']]);
  });
  it('자동 표시한 기록의 상품을 옮기면 새 구역만', () => {
    const lk = { lk: { here: true, auto: true } };
    const t = L.trackBrand([ev('1', ['컵'], { ...to('a'), ...lk }), ev('2', ['컵'], { ...to('b'), ...lk })]);
    expect(t[1].fx).toEqual(['b']);
  });
  it('위치 기준 기록부터는 그때 적힌 위치 모두', () => {
    const t = L.trackBrand([ev('1', ['컵'], { v: 2 }), { v: 4, date: '2', k: 'in', pl: [{ fx: 'a' }, { fx: 'c' }] }]);
    expect(t[1].fx).toEqual(['a', 'c']);
  });
});
