/* 🗺 VMD 플라노그램 계산 (functions/vmdmaprules.js · 원제님 2026-12-21) */
import { describe, it, expect } from 'vitest';
import * as P from '../functions/vmdmaprules.js';

function mk() {
  const m = P.emptyMap();
  expect(P.addFx(m, '1F', { x: 0, y: 0, w: 3, h: 1 }, { name: '벽면', cats: ['F&B'] }, 'a')).toBe('');
  expect(P.addFx(m, '1F', { x: 5, y: 5, w: 2, h: 2 }, { kind: 'pub', cats: ['X'], faces: ['f', 'b'] }, 'b')).toBe('');
  return m;
}

describe('진열대 (탑뷰)', () => {
  it('번호는 이어서 · 공용은 카테고리 없음 · 면 기본 = 앞', () => {
    const m = mk();
    const [a, b] = m.fl['1F'].fx;
    expect([a.no, b.no, m.n]).toEqual([1, 2, 3]);
    expect(a.faces.map((f) => f.id)).toEqual(['f']);
    expect(b.kind).toBe('pub');
    expect(b.cats).toEqual([]);
    expect(P.fxName(a)).toBe('1 벽면');
    expect(P.fxName(b)).toBe('진열대 2');
  });
  it('겹치거나 판 밖이면 못 만듦', () => {
    const m = mk();
    expect(P.addFx(m, '1F', { x: 2, y: 0, w: 2, h: 1 }, {}, 'c')).toBe('다른 것과 겹쳐요');
    expect(P.addFx(m, '1F', { x: 15, y: 0, w: 2, h: 1 }, {}, 'c')).toBe('판 밖으로 나가요');
    expect(P.addFx(m, '2F', { x: 0, y: 0, w: 3, h: 1 }, {}, 'c')).toBe(''); /* 층이 다르면 됨 */
  });
  it('고른 두 칸 → 네모 (거꾸로 골라도)', () => {
    expect(P.rectOf({ x: 4, y: 3 }, { x: 1, y: 5 })).toEqual({ x: 1, y: 3, w: 4, h: 3 });
  });
  it('바닥을 진열대 밖으로 못 줄임 · 면 바꾸기는 순서 앞·뒤·왼쪽·오른쪽', () => {
    const m = mk();
    expect(P.setFloor(m, '1F', 6, 10)).not.toBe('');
    expect(P.setFloor(m, '1F', 7, 7)).toBe('');
    P.setFx(m, 'a', { faces: ['r', 'f'] });
    expect(m.fl['1F'].fx[0].faces.map((f) => f.id)).toEqual(['f', 'r']);
  });
});

describe('블록 (정면)', () => {
  it('번호는 진열대 안에서 면을 통틀어 이어서 · 겹치면 못 만듦', () => {
    const m = mk();
    expect(P.addBlock(m, 'b', 'f', { x: 0, y: 0, w: 2, h: 1 }, 'led', 'b1')).toBe('');
    expect(P.addBlock(m, 'b', 'b', { x: 0, y: 0, w: 2, h: 1 }, 'n', 'b2')).toBe('');
    expect(P.addBlock(m, 'b', 'f', { x: 1, y: 0, w: 1, h: 1 }, 'n', 'b3')).toBe('다른 것과 겹쳐요');
    const B = P.allBlocks(m);
    expect(B.map((x) => x.label)).toEqual(['2-1', '2-2']);
    expect(B[0].t).toBe('led');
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
    expect(P.brandLoc(m, place, '가')).toEqual({ show: ['1-1'], st: ['1-2'] });
  });
  it('저장 문서를 같은 모양으로 (빈 칸·이상한 종류)', () => {
    const n = P.normMap({ fl: { '1F': { fx: [{ id: 'q', faces: [{ id: 'f', bl: [{ id: 'z', t: '??' }] }] }] } } });
    expect(n.fl['2F'].fx).toEqual([]);
    expect(n.fl['1F'].fx[0].faces[0].bl[0].t).toBe('n');
    expect(n.fl['1F'].fx[0].kind).toBe('cat');
  });
});
