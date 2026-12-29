/* 🔗 발주서 상품 연결 (functions/porules.js) · 이름은 모두 지어낸 것 */
import { describe, it, expect } from 'vitest';
import { exact, guess, linked, left, badSum, hitter, codes, bcOf, pastOf, brandKey } from '../functions/porules.js';

const I = [
  { id: 'a', n: '예시 머그컵 (블루)', b: '8800000000011', br: '예시도예' },
  { id: 'b', n: '예시 머그컵 (화이트)', b: '8800000000028', br: '예시도예' },
  { id: 'c', n: '예시 비누 라벤더', b: '8800000000035,200000000001', br: '예시비누' },
  { id: 'd', n: '예시 비누 로즈', b: '8800000000042', br: '예시비누' },
  { id: 'e', n: '[예시티] 녹차', b: '', br: '예시티' },
];
const l = (o) => ({ k: '1', id: '', n: '', b: '', o: '', m: '', q: 6, ...o });
const byId = (id) => I.find((x) => x.id === id);

describe('일치하는 상품', () => {
  it('바코드(대시·여러 개 중 하나) 또는 이름이 같으면 묻지 않아요', () => {
    expect(exact(l({ n: '다른 이름', b: '88000-000000-11' }), I).id).toBe('a');
    expect(exact(l({ n: '다른 이름', b: '200000000001' }), I).id).toBe('c');
    expect(exact(l({ n: '예시머그컵(화이트)', b: '자체 바코드' }), I).id).toBe('b');
    expect(exact(l({ n: '예시 머그' }), I)).toBe(null);
  });
  it('한 칸에 바코드가 여럿이거나 같은 바코드의 상품이 여럿이면 물어봐요', () => {
    expect(codes('라벤더: 8800000000035 로즈: 8800000000042')).toEqual(['8800000000035', '8800000000042']);
    expect(exact(l({ n: '비누 2종', b: '라벤더: 8800000000035 로즈: 8800000000042' }), I)).toBe(null);
    const two = [I[0], { ...I[1], b: I[0].b }];
    expect(exact(l({ n: '머그컵', b: I[0].b }), two)).toBe(null);
    expect(exact(l({ n: I[1].n, b: I[0].b }), two).id).toBe('b');
  });
});
describe('바코드 채우기', () => {
  it('상품을 찾았는데 발주서에 바코드가 없으면 우리 상품 바코드로', () => {
    expect(bcOf('', I[0])).toBe('8800000000011');
    expect(bcOf('자체 바코드', I[2])).toBe('8800000000035');
    expect(bcOf('88000-000000-28', I[1])).toBe('88000-000000-28');
    expect([bcOf('', null), bcOf('', I[4])]).toEqual(['', '']);
  });
});
describe('추정 상품', () => {
  it('순서·괄호·옵션이 달라도 찾아요', () => {
    expect(guess(l({ n: '머그컵 예시 화이트' }), I, { vendor: '예시도예' })[0].id).toBe('b');
    expect(guess(l({ n: '예시 머그컵', o: '블루' }), I)[0].id).toBe('a');
    expect(guess(l({ n: '녹차', m: '(주)예시티' }), I)[0].id).toBe('e');
  });
  it('바코드 여러 개면 그 상품들이 앞에', () => {
    const g = guess(l({ n: '예시 비누 2종', b: '8800000000035 / 8800000000042' }), I).map((x) => x.id);
    expect(g.slice(0, 2).sort()).toEqual(['c', 'd']);
  });
  it('요청에 있는 상품·예전에 연결한 상품이 먼저, 판매 중단은 빼요', () => {
    const x = l({ n: '예시 머그컵' });
    expect(guess(x, I, { req: { b: 1 } })[0].id).toBe('b');
    expect(guess(x, I, { req: { b: 1 }, stop: (it) => it.id === 'b' })[0].id).toBe('a');
    const past = pastOf([
      {
        at: 1,
        lines: [
          { xn: '머그 신형', id: 'a' },
          { xn: '세트', id: 'c', xs: 1 },
        ],
      },
    ]);
    expect(past).toEqual({ 머그신형: 'a' });
    expect(guess(l({ n: '머그 신형' }), I, { past })[0].id).toBe('a');
  });
  it('비슷한 게 없으면 빈 목록', () => {
    expect(guess(l({ n: '전혀 다른 양말' }), I)).toEqual([]);
    expect(brandKey('㈜ 예시티')).toBe(brandKey('예시티(주)'));
  });
});
describe('저장할 줄', () => {
  const L = [
    l({ k: '1', id: 'd', n: '예시 비누 로즈' }),
    l({ k: '2', n: '비누 2종', b: 'x' }),
    l({ k: '3', n: '양말' }),
  ];
  it('확인 안 한 줄·수량 합', () => {
    expect(left(L, {}).map((x) => x.k)).toEqual(['2', '3']);
    expect(left(L, { 2: [{ id: 'c' }], 3: 'new' })).toEqual([]);
    expect(
      badSum(L, {
        2: [
          { id: 'c', q: 2 },
          { id: 'd', q: 3 },
        ],
      }),
    ).toHaveLength(1);
    expect(
      badSum(L, {
        2: [
          { id: 'c', q: 6 },
          { id: 'd', q: 0 },
        ],
      }),
    ).toHaveLength(1);
    expect(
      badSum(L, {
        2: [
          { id: 'c', q: 2 },
          { id: 'd', q: 4 },
        ],
      }),
    ).toEqual([]);
  });
  it('우리 상품명·바코드로, 발주서 이름은 xn 에', () => {
    const o = linked(
      L,
      {
        2: [
          { id: 'c', q: 2 },
          { id: 'd', q: 4 },
        ],
        3: 'new',
      },
      byId,
    );
    expect(o.map((x) => [x.id, x.n, x.q, x.xn])).toEqual([
      ['d', '예시 비누 로즈', 6, undefined],
      ['c', '예시 비누 라벤더', 2, '비누 2종'],
      ['d', '예시 비누 로즈', 4, '비누 2종'],
      ['', '양말', 6, undefined],
    ]);
    expect(o[1].b).toBe('8800000000035');
    expect(o.every((x) => !('k' in x))).toBe(true);
    expect(linked(L, { 2: [{ id: 'c', q: 1 }] }, byId)[1].q).toBe(6);
  });
});
it('요청 줄 겹침: 모두 연결됐으면 브랜드만 같은 상품은 빼요', () => {
  const A = hitter('예시비누', [l({ id: 'c', n: '예시 비누 라벤더' })]);
  expect(A({ id: 'c' })).toBe(true);
  expect(A({ id: 'd', br: '예시비누' })).toBe(false);
  expect(A({ id: '', n: '신상', br: '예시비누' })).toBe(true);
  const B = hitter('예시비누', [l({ n: '이름 다름' })]);
  expect(B({ id: 'd', br: '예시비누' })).toBe(true);
});
