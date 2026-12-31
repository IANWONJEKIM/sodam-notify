/* 상품 ↔ 블록 등록 · 플라노그램 전 DP 기록 잇기 (functions/vmdlinkrules.js) */
import { describe, it, expect } from 'vitest';
import * as L from '../functions/vmdlinkrules.js';
import { normMap, snapOf, daySnap } from '../functions/vmdmaprules.js';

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
/* 예전 방식(기록을 하나씩 연결)으로 저장된 모양 */
const old = (l, bl, at, o) => ({
  ...l,
  v: 3,
  to: snapOf(map, bl),
  keep: false,
  lk: { by: 'u', at, v0: l.v, to0: l.to, from0: null, it0: l.items, b0: l.brand, here: true, pl: bl, ...o },
});
const c = (b, n, id) => ({ b, x: { n, b: '', id: id === undefined ? 'p' + n : id } });
/* 저장하고 난 뒤의 모든 데이터 */
const save = (D, p, at) => {
  const r = L.regSave(map, { m: D.m }, { m: D.reg }, D.logs, p, 'u', at);
  return {
    m: r.m,
    reg: r.reg,
    logs: D.logs.map((l) => {
      const q = r.recs[l.id] && { ...l, ...r.recs[l.id] };
      if (!q) return l;
      if (q.off) (delete q.lk, delete q.off);
      return q;
    }),
  };
};
const at = (D, bl) => (L.itemsAt(D.logs, { m: D.m }, { m: D.reg })[bl] || {})['가']?.map((x) => x.n);

describe('추천', () => {
  it('같은 자리를 다르게 적은 글을 하나로', () => {
    const k = (s) => L.placeKey({ fl: '1F', z: '로컬렉', s });
    expect(k('로컬렉 세 번째 단 우측')).toBe(k('3단 우측'));
    expect(k('두/세 번째 단 중간')).toBe(k('2/3단 중앙'));
    expect(k('3단 우측')).not.toBe(k('3단 좌측'));
  });
  it('같은 글 → 그 블록 · 같은 구역 이름 → 가장 많이 고른 구역 · 이름이 같은 구역', () => {
    const A = rec('1', '2026-11-01', '가', '1단', ['컵']),
      done = old(A, ['a0', 'a1'], 9e12);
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

describe('블록에 상품 등록', () => {
  const A = rec('1', '2026-11-01', '가', '1단', ['컵', '접시']),
    D0 = { m: {}, reg: {}, logs: [A] };
  it('기록 하나의 상품을 서로 다른 구역에 등록 → 지도·기록에 상품마다 따로', () => {
    const D1 = save(D0, { bl: 'a0', add: [c('가', '컵')] }, 100);
    expect([D1.m, at(D1, 'a0')]).toEqual([{ 가: ['a0'] }, ['컵']]);
    expect(D1.logs[0]).toMatchObject({
      v: 3,
      to: { fx: 'a', bl: ['a0'] },
      lk: { v0: 2, to0: A.to, im: { p컵: ['a'] } },
    });
    const D2 = save(D1, { bl: 'b1', add: [c('가', '접시')] }, 200);
    expect([at(D2, 'a0'), at(D2, 'b1')]).toEqual([['컵'], ['접시']]);
    expect(D2.logs[0].lk.im).toEqual({ p컵: ['a'], p접시: ['b'] });
    expect(D2.logs[0].lk.to0).toEqual(A.to);
    /* 위치 분석: 접시를 등록하기 전엔 모르는 상품이 있어서 안 셈 */
    expect([D1, D2].map((D) => L.trackBrand(D.logs)[0].fx)).toEqual([null, ['a', 'b']]);
  });
  it('같은 상품을 여러 블록에 · 하나만 빼면 나머지는 그대로 · 모두 빼면 원래 기록으로', () => {
    let D = save(D0, { bl: 'a0', add: [c('가', '컵')] }, 100);
    D = save(D, { bl: 'b0', add: [c('가', '컵')] }, 200);
    expect([D.m.가, D.logs[0].lk.im.p컵]).toEqual([
      ['a0', 'b0'],
      ['a', 'b'],
    ]);
    D = save(D, { bl: 'a0', del: [c('가', '컵')] }, 300);
    expect([D.m, at(D, 'a0'), at(D, 'b0')]).toEqual([{ 가: ['b0'] }, undefined, ['컵']]);
    D = save(D, { bl: 'b0', del: [c('가', '컵')] }, 400);
    expect([D.m, D.logs[0].v, D.logs[0].to, D.logs[0].lk]).toEqual([{}, 2, A.to, undefined]);
  });
  it('다른 상품이 남아 있으면 브랜드는 배치에 남음 · 상품 없이 브랜드만 있던 것은 따로 뺌', () => {
    let D = save({ ...D0, m: { 나: ['a0'] } }, { bl: 'a0', add: [c('가', '컵'), c('가', '접시')] }, 100);
    D = save(D, { bl: 'a0', del: [c('가', '컵')] }, 200);
    expect(D.m).toEqual({ 가: ['a0'], 나: ['a0'] });
    expect(save(D, { bl: 'a0', drop: ['나'] }, 300).m).toEqual({ 가: ['a0'] });
  });
  it('마지막 기록에만 이어요 · 기록이 없거나 위치 기준 기록이면 지도만', () => {
    const B = rec('2', '2026-11-05', '가', '2단', ['컵']),
      v4 = {
        id: '9',
        v: 4,
        date: '2026-12-28',
        at: 5,
        loc: { bl: ['a0'] },
        ch: [{ b: '가', k: 'in', items: [c('가', '접시').x] }],
      };
    expect(L.recsOf([A, B], [c('가', '컵')])).toEqual(['2']);
    expect(L.recsOf([A, B, v4], [c('가', '접시')])).toEqual([]);
    const D = save({ m: {}, reg: {}, logs: [] }, { bl: 'a0', add: [c('가', '꽃병')] }, 100);
    expect(at(D, 'a0')).toEqual(['꽃병']);
  });
  it('상품 번호 없이 적힌 기록·상품을 안 적은 기록도 이어요', () => {
    const N = rec('3', '2026-11-05', '가', '2단', []),
      M = { ...A, items: [{ n: '컵', b: '', id: '' }] };
    expect(save({ m: {}, reg: {}, logs: [M] }, { bl: 'a0', add: [c('가', '컵')] }, 100).logs[0].lk.im).toEqual({
      컵: ['a'],
    });
    const D = save({ m: {}, reg: {}, logs: [N] }, { bl: 'b0', add: [c('가', '컵')] }, 100);
    expect([D.logs[0].lk.im, L.trackBrand(D.logs)[0].fx]).toEqual([{ '*': ['b'] }, ['b']]);
  });
  it('예전 방식으로 연결한 기록: 하나만 정정해도 다른 상품 위치는 그대로', () => {
    let D = { m: { 가: ['a0', 'a1'] }, reg: {}, logs: [old(A, ['a0', 'a1'], 50, { auto: true })] };
    D = save(D, { bl: 'a0', del: [c('가', '컵')] }, 100);
    expect([at(D, 'a0'), at(D, 'a1')]).toEqual([['접시'], ['컵', '접시']]);
    expect(D.m).toEqual({ 가: ['a0', 'a1'] });
  });
  it('등록한 뒤 DP 기록으로 옮기면 따라가고, 다른 상품을 더 등록해도 되돌아가지 않음', () => {
    let D = save(D0, { bl: 'a0', add: [c('가', '컵')] }, 100);
    const v4 = {
      id: '9',
      v: 4,
      date: '2026-12-28',
      at: 200,
      loc: { bl: ['a0'] },
      ch: [{ b: '가', k: 'out', items: [A.items[0]], to: { bl: ['b0'] } }],
    };
    D = { m: { 가: ['b0'] }, reg: D.reg, logs: [...D.logs, v4] };
    expect(at(D, 'b0')).toEqual(['컵']);
    D = save(D, { bl: 'a1', add: [c('가', '접시')] }, 300);
    expect([at(D, 'b0'), at(D, 'a1'), at(D, 'a0')]).toEqual([['컵'], ['접시'], undefined]);
  });
  it('두 사람이 다른 블록을 같이 저장해도 둘 다 남음 (새로 읽은 값에 바뀐 것만)', () => {
    const D = save(save(D0, { bl: 'a0', add: [c('가', '컵')] }, 100), { bl: 'a0', add: [c('나', '병')] }, 101);
    expect(D.m).toEqual({ 가: ['a0'], 나: ['a0'] });
  });
  it('미등록 목록 · 진열 안 함 · 다시 미등록', () => {
    const items = ['컵', '접시', '병'].map((n) => ({ id: 'p' + n, n, br: '가' })),
      list = (D) => L.regList(items, D.logs, { m: D.m }, { m: D.reg }).map((r) => (r.no ? '안함' : r.bl.join()));
    let D = save(D0, { bl: 'a0', add: [c('가', '컵')] }, 100);
    expect(list(D)).toEqual(['a0', '', '']);
    D = save(D, { no: [c('가', '접시')] }, 200);
    expect(list(D)).toEqual(['a0', '안함', '']);
    /* 진열 안 하는 상품은 위치 분석을 막지 않아요 */
    expect(L.trackBrand(D.logs)[0].fx).toEqual(['a']);
    expect(list(save(D, { back: [c('가', '접시')] }, 300))).toEqual(['a0', '', '']);
    expect(list({ ...D0, logs: [{ ...A, lk: { at: 1, no: true } }] })).toEqual(['안함', '안함', '']);
  });
  it('저장할 값에 undefined 가 없어요 (Firestore 가 거절해요)', () => {
    const r = L.regSave(
      map,
      null,
      null,
      [A, { ...A, id: '7', to: undefined, brand: '나' }],
      { bl: 'a0', add: [c('가', '컵'), c('나', '컵')] },
      'u',
      1,
    );
    const bad = (o) => o === undefined || (o && typeof o === 'object' && Object.values(o).some(bad));
    expect(bad(r)).toBe(false);
  });
});

describe('블록 → 브랜드 → 상품 (예전 방식으로 연결한 기록)', () => {
  const A = rec('1', '2026-11-01', '가', '1단', ['컵', '접시']),
    A1 = old(A, ['a0', 'a1'], 9e12);
  it('연결한 상품이 블록마다 · 배치에서 빠진 브랜드는 안 보임', () => {
    expect(L.itemsAt([A1], { m: { 가: ['a0', 'a1'] } }).a0.가.map((x) => x.n)).toEqual(['컵', '접시']);
    expect(L.itemsAt([A1], { m: { 가: ['a1'] } }).a0).toBeUndefined();
  });
  it('자동 표시: 그 뒤 기록으로 옮긴 상품은 앞 기록의 블록에 안 보임 (연결한 순서와 상관없이)', () => {
    const B1 = old(rec('2', '2026-11-05', '가', '2단', ['컵']), ['b0'], 100, { auto: true }),
      o = L.itemsAt([old(A, ['a0'], 200, { auto: true }), B1], { m: { 가: ['a0', 'b0'] } });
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

describe('이동 기록 (상품 등록에서 블록이 바뀌면 자동)', () => {
  const T = Date.parse('2026-12-20T03:00:00Z'),
    day = (n) => T + n * 864e5,
    cup = c('가', '컵'),
    step = (D, p, t) => {
      const r = L.regSave(map, { m: D.m }, { m: D.reg }, D.logs, p, 'u', t);
      return { m: r.m, reg: r.reg, logs: D.logs.map((l) => ({ ...l, ...r.recs[l.id] })), mv: r.mv };
    },
    D0 = { m: {}, reg: {}, logs: [] },
    first = step(D0, { bl: 'a0', add: [cup] }, day(0)),
    show = (D) => D.mv.map((x) => x.doc && [x.doc.ch[0].fr.bl, x.doc.loc.bl]);
  it('처음 등록한 날의 등록·정정은 이동이 아님', () => {
    expect(show(first)).toEqual([null]);
    let D = step(first, { bl: 'b0', add: [cup] }, day(0) + 1);
    D = step(D, { bl: 'a0', del: [cup] }, day(0) + 2);
    expect(show(D)).toEqual([null]);
  });
  it('새 블록 추가 → 기존 해제 · 순서를 바꾸거나 날이 달라도 이동 한 건', () => {
    let D = step(first, { bl: 'b0', add: [cup] }, day(3));
    expect(show(D)).toEqual([null]); /* 여러 곳 진열 */
    D = step(D, { bl: 'a0', del: [cup] }, day(3) + 1);
    expect(show(D)).toEqual([[['a0'], ['b0']]]);
    expect(D.mv[0].id).toBe('mv-2026-12-23-가');
    expect(D.mv[0].doc).toMatchObject({ v: 4, auto: true, date: '2026-12-23' });
    expect(D.mv[0].doc.ch[0]).toMatchObject({ b: '가', k: 'in', items: [{ n: '컵' }], pl: [{ fx: 'b' }] });
    let E = step(first, { bl: 'a0', del: [cup] }, day(3));
    expect(show(E)).toEqual([null]);
    E = step(E, { bl: 'b0', add: [cup] }, day(5));
    expect([show(E), E.mv[0].doc.date]).toEqual([[[['a0'], ['b0']]], '2026-12-25']);
    /* 이동이 끝난 뒤 다른 날 또 옮기면 그날의 위치부터 */
    E = step(step(E, { bl: 'b0', del: [cup] }, day(9)), { bl: 'a1', add: [cup] }, day(9));
    expect(show(E)).toEqual([[['b0'], ['a1']]]);
  });
  it('같은 날 되돌리면 이동이 없어짐 · 같은 날 여러 상품은 브랜드마다 한 건', () => {
    let D = step(first, { bl: 'a0', add: [c('가', '접시')] }, day(0));
    D = step(step(D, { bl: 'b0', add: [cup] }, day(2)), { bl: 'a0', del: [cup] }, day(2));
    const p = c('가', '접시');
    const two = step(step(D, { bl: 'b1', add: [p] }, day(2)), { bl: 'a0', del: [p] }, day(2));
    expect(show(two)).toEqual([[['a0'], ['b0', 'b1']]]);
    expect(two.mv[0].doc.ch[0].items.map((x) => x.n)).toEqual(['컵', '접시']);
    D = step(step(D, { bl: 'a0', add: [cup] }, day(2)), { bl: 'b0', del: [cup] }, day(2));
    expect(show(D)).toEqual([null]);
  });
  it('이동 기록은 블록의 상품을 바꾸지 않고(vmd/items 가 앎), 옛 기록엔 그때 위치가 남음', () => {
    const A = rec('1', '2026-11-01', '가', '1단', ['컵']);
    let D = step({ ...D0, logs: [A] }, { bl: 'a0', add: [cup] }, day(0));
    D = step(step(D, { bl: 'b0', add: [cup] }, day(4)), { bl: 'a0', del: [cup] }, day(4));
    expect(D.logs[0].lk.im.p컵).toContain('a');
    const logs = [...D.logs, { id: D.mv[0].id, ...D.mv[0].doc }];
    expect(at({ ...D, logs }, 'b0')).toEqual(['컵']);
    /* 그 뒤 다른 상품을 등록해도 이동 기록이 있는 상품의 옛 기록은 그대로 */
    const E = step({ ...D, logs }, { bl: 'a1', add: [c('가', '병')] }, day(6));
    expect(E.logs[0].lk.im.p컵).toEqual(D.logs[0].lk.im.p컵);
    const bad = (o) => o === undefined || (o && typeof o === 'object' && Object.values(o).some(bad));
    expect(bad(D.mv)).toBe(false);
  });
});

describe('판매 중단 · 사진 없는 상품', () => {
  const inv = (br, n, stop) => ({ br, n, id: n.length > 1 ? 'i' + n : '', stop: !!stop }),
    it0 = (br, n) => ({ n, b: '', id: n.length > 1 ? 'i' + n : '' }),
    place = { m: { 가: ['a0', 'a1'], 나: ['a0'], 다: ['a0'] } },
    at0 = { a0: { 가: [it0('가', '컵받침'), it0('가', '접시')], 나: [it0('나', '잼병')] } };
  it('판매 중단한 상품만 지도에서 빠지고, 남은 상품이 없는 브랜드도 빠짐', () => {
    let o = L.liveAt(at0, map, place, [
      inv('가', '컵받침', 1),
      inv('가', '접시'),
      inv('나', '잼병'),
      inv('다', '쿠키'),
    ]);
    expect(o.it.a0.가.map((x) => x.n)).toEqual(['접시']);
    expect(o.bb).toEqual({ a0: ['가', '나', '다'], a1: ['가'] });
    expect(o.place.m).toEqual({ 가: ['a0', 'a1'], 나: ['a0'], 다: ['a0'] });
    o = L.liveAt(at0, map, place, [inv('가', '컵받침'), inv('가', '접시'), inv('나', '잼병', 1), inv('다', '쿠키', 1)]);
    expect(o.bb.a0).toEqual(['가']);
    expect(o.it.a0.나).toBeUndefined();
    /* 다시 판매하면 그대로 · 재고 목록에 없는 상품(정보 없음)은 숨기지 않음 */
    expect(L.liveAt(at0, map, place, []).bb.a0).toEqual(['가', '나', '다']);
  });
  it('두 곳 중 한 곳의 상품이 모두 중단되면 위치 계산도 한 곳으로 (둘로 나눠 세지 않음)', () => {
    const at1 = { a0: { 가: [it0('가', '접시')] }, b0: { 가: [it0('가', '컵받침')] } },
      p = { m: { 가: ['a0', 'b0'] } };
    expect(L.liveAt(at1, map, p, [inv('가', '접시'), inv('가', '컵받침')]).place).toEqual(p);
    const o = L.liveAt(at1, map, p, [inv('가', '접시'), inv('가', '컵받침', 1)]);
    expect(o.place.m).toEqual({ 가: ['a0'] });
    expect(daySnap(map, p).b.가.length).toBe(2);
    expect(daySnap(map, o.place).b.가.length).toBe(1);
  });
  it('이름이 같은 다른 상품(중단)이 있어도 판매 중인 상품은 남음', () => {
    const o = L.liveAt({ a0: { 가: [{ n: '컵', b: '', id: '2' }] } }, map, { m: { 가: ['a0'] } }, [
      { br: '가', n: '컵', id: '1', stop: true },
      { br: '가', n: '컵', id: '2', stop: false },
    ]);
    expect(o.it.a0.가.length).toBe(1);
  });
  it('적재 블록의 브랜드는 그대로', () => {
    expect(L.liveAt({}, map, { m: { 가: ['a0', 'a3'] } }, [inv('가', '접시', 1)]).bb).toEqual({ a0: [], a3: ['가'] });
  });
  it('사진 없는 상품: 사진이 없거나 옮긴 뒤 새 사진이 없는 것 · 브랜드만 적은 사진도 셈', () => {
    const r = (b, n, bl = ['a0']) => ({ x: { br: b, n, id: '' }, bl }),
      ph = (date, b, items, o) => ({ id: date + b, v: 4, date, at: 1, af: [{ u: 'u' }], ch: [{ b, items }], ...o }),
      mv = (date, b, n) => ({
        id: 'm' + date,
        v: 4,
        auto: true,
        date,
        ch: [{ b, k: 'in', items: [{ n }], fr: { bl: ['a1'] } }],
      }),
      got = (photos, logs, rows) => L.noPhoto(photos, logs, rows).map((o) => [o.r.x.n, o.mv]);
    const rows = [r('가', '컵'), r('가', '접시'), r('나', '잼'), r('다', '쿠키', [])];
    expect(got([], [], rows)).toEqual([
      ['컵', ''],
      ['접시', ''],
      ['잼', ''],
    ]);
    const P1 = [ph('2026-12-05', '가', []), ph('2026-12-06', '나', [{ n: '잼' }])];
    expect(got(P1, [], rows)).toEqual([]);
    expect(got(P1, [mv('2026-12-08', '가', '컵')], rows)).toEqual([['컵', '2026-12-08']]);
    /* 옮긴 날 올린 사진은 새 사진 · 되돌린 이동(ch 비움)은 안 셈 */
    expect(got([...P1, ph('2026-12-08', '가', [{ n: '컵' }])], [mv('2026-12-08', '가', '컵')], rows)).toEqual([]);
    expect(got(P1, [{ id: 'm', v: 4, auto: true, date: '2026-12-08', ch: [] }], rows)).toEqual([]);
  });
});

describe('이전 진열 사진', () => {
  const af = [{ u: 'https://x/1.jpg' }],
    x = (n) => ({ n, id: 'p' + n }),
    ids = (logs, by) => L.lastPhoto(logs)(by).map((l) => l.id);
  it('마지막 기록에 사진이 없으면 그 앞의 사진 기록', () => {
    const logs = [
      rec('1', '2026-12-01', '가', '1단', ['컵'], { af }),
      rec('2', '2026-12-05', '가', '2단', ['컵', '접시'], { af }),
      rec('3', '2026-12-08', '가', '3단', ['컵'], { af: [] }),
    ];
    expect(ids(logs, { 가: [x('컵')] })).toEqual(['2']);
    expect(ids(logs, { 가: [x('없음')] })).toEqual([]);
  });
  it('제외한 기록의 사진은 안 나옴', () => {
    const logs = [
      rec('1', '2026-12-01', '가', '1단', ['컵'], { af, out: true }),
      { id: '2', v: 4, date: '2026-12-09', at: 9, af, ch: [{ k: 'out', b: '가', items: [x('컵')] }] },
      { id: '3', v: 4, date: '2026-12-08', at: 8, af, ch: [{ k: 'in', b: '나', items: [x('잼')] }] },
    ];
    expect(ids(logs, { 가: [x('컵')], 나: [x('잼')] })).toEqual(['3']);
  });
  it('갤러리: 브랜드만 적은 사진도 그 브랜드 상품의 사진 · 다른 상품의 더 새 사진에 가려지지 않음', () => {
    const g = (id, date, items) => ({ id, v: 4, date, at: 1, af, ch: [{ b: '가', items }] }),
      logs = [g('1', '2026-12-01', []), g('2', '2026-12-09', [x('접시')])];
    expect(ids(logs, { 가: [x('컵')] })).toEqual(['1']);
    expect(ids(logs, { 가: [x('접시')] })).toEqual(['2']);
  });
});
