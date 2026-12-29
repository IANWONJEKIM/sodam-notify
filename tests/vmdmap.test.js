/* 🗺 VMD 플라노그램 계산 (functions/vmdmaprules.js · 원제님 2026-12-21) */
import { describe, it, expect } from 'vitest';
import * as P from '../functions/vmdmaprules.js';

function mk() {
  const m = P.emptyMap();
  expect(P.addFx(m, '1F', { x: 0, y: 0, w: 3, h: 1 }, { no: 'a' }, 'a')).toBe('');
  expect(P.addFx(m, '1F', { x: 5, y: 5, w: 2, h: 2 }, { no: ' 7 ' }, 'b')).toBe('');
  return m;
}

describe('구역 (탑뷰)', () => {
  it('기호는 직접 입력(안 적으면 안 됨) · 두 층 통틀어 하나 · 면 기본 = 앞', () => {
    const m = mk();
    const [a, b] = m.fl['1F'].fx;
    expect([a.no, b.no]).toEqual(['A', '7']);
    expect(a.faces.map((f) => f.id)).toEqual(['f']);
    expect([P.fxName(a), P.fxName(b)]).toEqual(['A 구역', '7 구역']);
    expect(P.addFx(m, '2F', { x: 0, y: 0, w: 1, h: 1 }, { no: ' ' }, 'q')).toContain('입력해');
    expect(P.setFx(m, 'b', { no: 'a' })).toContain('이미 사용 중인');
    expect(P.addFx(m, '2F', { x: 0, y: 0, w: 1, h: 1 }, { no: 'A' }, 'q')).toContain('이미 사용 중인');
    /* - _ 도 됨 · 6자까지 (원제님 2026-12-28) */
    ['A-1', 'a_12', 'ABC-12', '가_나'].forEach((no) => expect(P.setFx(m, 'b', { no })).toBe(''));
    expect(b.no).toBe('가_나');
    ['ABC-123', '-', '_-', 'A 1', 'A/1', 'A.1'].forEach((no) => expect(P.setFx(m, 'b', { no })).toContain('6자까지'));
    expect(P.setFx(m, 'b', { no: 'b' })).toBe('');
    expect(b.no).toBe('B');
  });
  it('구조물(진열대 아님): 이름은 비워도·겹쳐도 됨 · 진열대 목록에서 빠짐 · 블록 못 만듦', () => {
    const m = mk();
    expect(P.addFx(m, '1F', { x: 8, y: 0, w: 1, h: 1 }, { no: ' 기둥 ', ob: true }, 'o1')).toBe('');
    expect(P.addFx(m, '1F', { x: 9, y: 0, w: 1, h: 1 }, { no: '기둥', ob: true }, 'o2')).toBe('');
    expect(P.addFx(m, '1F', { x: 10, y: 0, w: 1, h: 1 }, { no: '', ob: true }, 'o3')).toBe('');
    expect(P.addFx(m, '1F', { x: 9, y: 0, w: 2, h: 1 }, { no: 'Z' }, 'z')).toBe('다른 것과 겹쳐요');
    expect(m.fl['1F'].fx.map((f) => P.fxName(f))).toEqual(['A 구역', '7 구역', '기둥', '기둥', '구조물']);
    expect(P.allFx(m).map((q) => q.fx.id)).toEqual(['a', 'b']);
    expect(Object.keys(P.daySnap(m, { m: {} })?.fx || { a: 1, b: 1 })).toEqual(['a', 'b']);
    expect(P.addBlock(m, 'o1', 'f', { x: 0, y: 0, w: 1, h: 1 }, 'n', 'k')).toContain('진열대가 아니에요');
    /* 구조물 ↔ 진열대: 진열대로 바꾸면 기호를 확인, 블록이 있으면 구조물로 못 바꿈 */
    expect(P.setFx(m, 'o3', { no: 'A', ob: false })).toContain('이미 사용 중인');
    expect(P.setFx(m, 'o3', { no: 'B', ob: false })).toBe('');
    expect(P.addBlock(m, 'o3', 'f', { x: 0, y: 0, w: 1, h: 1 }, 'n', 'k')).toBe('');
    expect(P.setFx(m, 'o3', { no: 'B', ob: true })).toContain('블록이 있어서');
    /* 예전에 만든 구역(ob 없음) = 진열대 */
    const n = P.normMap(JSON.parse(JSON.stringify(m)));
    expect(P.allFx(n).map((q) => q.fx.id)).toEqual(['a', 'b', 'o3']);
    expect(P.normMap({ fl: { '1F': { fx: [{ id: 'q', no: '로컬존' }] } } }).fl['1F'].fx[0].ob).toBe(false);
  });
  it('겹치거나 판 밖이면 못 만듦', () => {
    const m = mk();
    expect(P.addFx(m, '1F', { x: 2, y: 0, w: 2, h: 1 }, {}, 'c')).toBe('다른 것과 겹쳐요');
    expect(P.addFx(m, '1F', { x: 15, y: 0, w: 2, h: 1 }, {}, 'c')).toBe('판 밖으로 나가요');
    expect(P.addFx(m, '2F', { x: 0, y: 0, w: 3, h: 1 }, { no: 'C' }, 'c')).toBe(''); /* 층이 다르면 됨 */
  });
  it('바닥은 가로·세로 100칸까지 (원제님 2026-12-23)', () => {
    const m = P.normMap({});
    P.setFloor(m, '1F', 15, 60);
    expect(P.normMap(JSON.parse(JSON.stringify(m))).fl['1F']).toMatchObject({ w: 15, h: 60 });
    P.setFloor(m, '1F', 101, 101);
    expect(m.fl['1F']).toMatchObject({ w: 100, h: 100 });
  });
  it('고른 두 칸 → 네모 (거꾸로 골라도)', () => {
    expect(P.rectOf({ x: 4, y: 3 }, { x: 1, y: 5 })).toEqual({ x: 1, y: 3, w: 4, h: 3 });
  });
  it('바닥을 구역 밖으로 못 줄임', () => {
    const m = mk();
    expect(P.setFloor(m, '1F', 6, 10)).not.toBe('');
    expect(P.setFloor(m, '1F', 7, 7)).toBe('');
  });
  it('면은 구역마다 하나 · 면을 골라 만든 예전 구역은 옆으로 이어서 한 판 (블록은 그대로)', () => {
    const f = (id, x, bid) => ({
      id,
      w: 4,
      h: id === 'b' ? 6 : 5,
      eye: [1],
      bl: [{ id: bid, no: bid, x, y: 0, w: 2, h: 1, t: 'n' }],
    });
    const n = P.normMap({
      fl: {
        '1F': {
          fx: [
            { id: 'q', no: 'A', faces: [f('f', 0, '1'), f('b', 1, '2')] },
            { id: 'z', no: 'B' },
          ],
        },
      },
    });
    const [a, z] = n.fl['1F'].fx;
    expect(a.faces.map((q) => [q.id, q.w, q.h, q.eye])).toEqual([['f', 8, 6, [1]]]);
    expect(a.faces[0].bl.map((b) => [b.id, b.x])).toEqual([
      ['1', 0],
      ['2', 5],
    ]);
    expect(z.faces).toEqual([{ id: 'f', w: 6, h: 5, eye: [1, 2], bl: [] }]);
    expect(P.normMap(n)).toEqual(n);
  });
});

describe('블록 (정면)', () => {
  it("번호는 자동 '줄-칸' · 가장 아래·가장 왼쪽 = 1-1 (원제님 2026-12-29)", () => {
    const m = mk(),
      no = () => Object.fromEntries(P.allBlocks(m).map((x) => [x.id, x.label]));
    const add = (id, x, y, w, h, t) => P.addBlock(m, 'b', 'f', { x, y, w, h }, t || 'n', id);
    /* 위에서부터, 오른쪽부터 만들어도 자리로 매겨요 (판은 6×5칸, 줄 4 = 맨 아래) */
    expect(add('top', 0, 0, 6, 1, 'led')).toBe('');
    expect(no()).toEqual({ top: '7-1-1' });
    add('r', 3, 3, 3, 2);
    add('l', 0, 4, 3, 1);
    expect(no()).toEqual({ top: '7-2-1', r: '7-1-2', l: '7-1-1' });
    add('m', 0, 2, 2, 2); /* 밑변이 가운데 줄 */
    expect(no()).toEqual({ top: '7-3-1', m: '7-2-1', r: '7-1-2', l: '7-1-1' });
    expect(add('x', 1, 0, 1, 1)).toBe('다른 것과 겹쳐요');
    P.delBlock(m, 'l');
    expect(no()).toEqual({ top: '7-3-1', m: '7-2-1', r: '7-1-1' });
    expect(P.allBlocks(m)[0].t).toBe('led');
    /* 같은 이름은 절대 없음 · 예전에 직접 적은 번호도 읽을 때 새로 매김 */
    expect(new Set(Object.values(no())).size).toBe(3);
    const old = JSON.parse(JSON.stringify(m));
    old.fl['1F'].fx[1].faces[0].bl.forEach((b, i) => (b.no = 'Q' + i));
    expect(P.allBlocks(P.normMap(old)).map((x) => x.label)).toEqual(['7-3-1', '7-1-1', '7-2-1']);
  });
  it('DP 기록 속 위치 이름표는 지금 번호로 · 없어진 블록은 그때 이름', () => {
    const m = mk();
    P.addBlock(m, 'a', 'f', { x: 0, y: 4, w: 1, h: 1 }, 'n', 'k1');
    const L = [{ loc: { bl: ['k1', 'zz'], lb: ['A-7', 'A-8'] }, ch: [{ fr: null, to: { bl: ['k1'], lb: ['A-7'] } }] }];
    P.relabel(L, m);
    expect(L[0].loc.lb).toEqual(['A-1-1', 'A-8']);
    expect(L[0].ch[0].to.lb).toEqual(['A-1-1']);
    expect(() => P.relabel([{ from: { fl: '1F' }, to: null }, {}], m)).not.toThrow();
  });
  it('높이 = 눈높이 줄과 겹치면 눈높이 · 위 · 아래 · 줄이 없으면 없음', () => {
    const fc = { eye: [1, 2] };
    expect(P.heightOf(fc, { y: 0, h: 1 })).toBe('up');
    expect(P.heightOf(fc, { y: 0, h: 2 })).toBe('eye');
    expect(P.heightOf(fc, { y: 3, h: 2 })).toBe('down');
    expect(P.heightOf({ eye: [] }, { y: 0, h: 1 })).toBe('');
  });
  it('면 크기 줄이면 눈높이 줄도 정리 · 블록 밖이면 못 줄임', () => {
    const m = mk();
    P.addBlock(m, 'a', 'f', { x: 0, y: 3, w: 1, h: 1 }, 'n', 'x');
    expect(P.setFace(m, 'a', 'f', 6, 3)).not.toBe('');
    P.delBlock(m, 'x');
    expect(P.setFace(m, 'a', 'f', 6, 2)).toBe('');
    expect(P.faceOf(m.fl['1F'].fx[0], 'f').eye).toEqual([1]);
  });
});

describe('배치', () => {
  const place = { m: { 가: ['b1', 'b2'], 나: ['b1'], 다: ['b3'] } };
  it('블록마다 브랜드 · 진행률', () => {
    expect(P.byBlock(place)).toEqual({ b1: ['가', '나'], b2: ['가'], b3: ['다'] });
    const m = mk();
    P.addBlock(m, 'b', 'f', { x: 0, y: 0, w: 1, h: 1 }, 'n', 'b1');
    P.addBlock(m, 'b', 'f', { x: 1, y: 0, w: 1, h: 1 }, 'n', 'b9');
    expect(P.placeStats(m, place)).toEqual({ total: 2, done: 1 });
  });
  it('한 블록 브랜드 통째로 바꾸기 (다른 블록 자리는 그대로)', () => {
    const M = P.setBlockBrands(place, 'b1', ['나', '라']);
    expect(M).toEqual({ 가: ['b2'], 나: ['b1'], 다: ['b3'], 라: ['b1'] });
  });
  it('블록을 지우면 거기서 빠지고 자리가 다 없어진 브랜드를 셈', () => {
    expect(P.brandsOn(place, ['b1'])).toBe(2);
    const r = P.dropBlocks(place, ['b1']);
    expect(r.m).toEqual({ 가: ['b2'], 다: ['b3'] });
    expect(r.gone).toBe(1);
  });
  it('브랜드 자리 = 진열 · 적재 따로', () => {
    const m = mk();
    P.addBlock(m, 'a', 'f', { x: 0, y: 0, w: 1, h: 1 }, 'n', 'b1');
    P.addBlock(m, 'a', 'f', { x: 1, y: 0, w: 1, h: 1 }, 'st', 'b2');
    expect(P.brandLoc(m, place, '가')).toEqual({ show: ['A-1-1'], st: ['A-1-2'] });
  });
  it('저장 문서를 같은 모양으로 (빈 칸·이상한 종류)', () => {
    const n = P.normMap({ fl: { '1F': { fx: [{ id: 'q', faces: [{ id: 'f', bl: [{ id: 'z', t: '??' }] }] }] } } });
    expect(n.fl['2F'].fx).toEqual([]);
    expect(n.fl['1F'].fx[0].faces[0].bl[0].t).toBe('n');
  });
});
