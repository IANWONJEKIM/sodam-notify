import { describe, it, expect } from 'vitest';
import fs from 'fs';
import * as R from '../functions/manualrules.js';
import { feat } from '../functions/featrules.js';

const P = [
  { id: 'a', g: 'shop', ord: 10, t: '시작하기', b: [{ t: 'p', x: '**유니폼**을 착용해요' }] },
  {
    id: 'b',
    g: 'shop',
    ord: 20,
    t: '캐셔',
    b: [
      { t: 'tg', x: '취소 방법' },
      { t: 'ol', d: 1, x: '여권을 스캔해요' },
    ],
  },
  { id: 'b2', g: 'shop', up: 'b', ord: 10, t: '택스리펀', b: [] },
  {
    id: 'c',
    g: 'app',
    ord: 10,
    t: 'OPS',
    b: [{ t: 'tb', r: [{ c: ['메뉴', '용도'] }, { c: ['발주', '요청 보내기'] }] }],
  },
];

describe('매뉴얼 (manualrules)', () => {
  it('접는 칸·강조·목록은 더 안쪽 블록을 담고, 글은 담지 않아요', () => {
    const T = R.tree([
      { t: 'tg', x: '1' },
      { t: 'ul', d: 1, x: '2' },
      { t: 'ul', d: 2, x: '3' },
      { t: 'p', d: 1, x: '4' },
      { t: 'p', x: '5' },
      { t: 'p', d: 2, x: '6' },
    ]);
    expect(T.map((n) => n.b.x)).toEqual(['1', '5', '6']);
    expect(T[0].k.map((n) => n.b.x)).toEqual(['2', '4']);
    expect(T[0].k[0].k[0].b.x).toBe('3');
  });
  it('검색한 자리가 들어 있는 접는 칸을 찾아요', () => {
    const L = [{ t: 'tg' }, { t: 'tg', d: 1 }, { t: 'ul', d: 2 }, { t: 'p', d: 3 }, { t: 'p' }];
    expect(R.holders(L, 3)).toEqual([1, 0]);
    expect(R.holders(L, 4)).toEqual([]);
  });
  it('목차 순서: 하위 페이지는 상위 바로 아래, 상위가 없어진 페이지도 보여요', () => {
    expect(R.flat(P, 'shop').map(([p, d]) => p.id + d)).toEqual(['a0', 'b0', 'b21']);
    expect(R.flat([{ id: 'x', g: 'app', up: '없음', t: 'x' }], 'app').length).toBe(1);
  });
  it('순서 값은 고른 페이지 바로 다음 자리', () => {
    const L = R.kids(P, 'shop', '');
    expect(R.ordAfter(L, '')).toBe(0);
    expect(R.ordAfter(L, 'a')).toBe(15);
    expect(R.ordAfter(L, 'b')).toBe(30);
    expect(R.ordAfter([], '')).toBe(10);
  });
  it('두 묶음을 함께 검색해요 (목차 순서대로 · 꾸밈 기호는 빼고 · 표 안도)', () => {
    expect(R.find(P, '유니폼을').map((r) => [r.p.id, r.i])).toEqual([['a', 0]]);
    expect(R.find(P, '여권 스캔').map((r) => [r.p.id, r.i])).toEqual([['b', 1]]);
    expect(R.find(P, '요청').map((r) => r.p.id)).toEqual(['c']);
    expect(R.find(P, 'ops')[0].i).toBe(-1);
    expect(R.find(P, '캐셔 여권')[0].p.id).toBe('b');
    /* 제목에 있는 A to Z 보다 매장·앱 매뉴얼이 먼저 */
    const Q = [
      { id: 'z', g: 'az', ord: 1, t: '플라노그램', b: [] },
      { id: 'v', g: 'app', ord: 20, t: '플라노그램 보기', b: [] },
      { id: 'u', g: 'app', ord: 10, t: 'VMD', b: [{ t: 'p', x: '플라노그램' }] },
      { id: 's2', g: 'shop', up: 's', ord: 1, t: '하위', b: [{ t: 'p', x: '플라노그램' }] },
      { id: 's', g: 'shop', ord: 1, t: 'VMD', b: [{ t: 'p', x: '플라노그램' }] },
    ];
    expect(R.find(Q, '플라노그램').map((r) => r.p.id)).toEqual(['s', 's2', 'u', 'v', 'z']);
    expect(R.find(P, '없는말')).toEqual([]);
    expect(R.find(P, '  ')).toEqual([]);
  });
  it('수정 화면으로 폈다가 그대로 저장하면 내용이 같아요', () => {
    const L = [
      { t: 'h2', x: '제목' },
      { t: 'ul', x: '하나' },
      { t: 'ul', x: '둘' },
      { t: 'ol', x: '셋' },
      { t: 'ol', d: 1, x: '안쪽' },
      { t: 'tb', r: [{ c: ['가', '나'] }, { c: ['다', ''] }] },
      { t: 'im', u: 'https://x/y', p: 'manual/a/1.jpg', w: 10, h: 20 },
      { t: 'hr' },
    ];
    const E = R.toEdit(L);
    expect(E.length).toBe(L.length - 1);
    expect(E[1].x).toBe('하나\n둘');
    expect(R.fromEdit(E)).toEqual(L);
  });
  it('빈 블록은 저장하지 않고, 표의 칸 수를 맞춰요', () => {
    expect(R.fromEdit([{ t: 'p', x: ' ' }, { t: 'im' }, { t: 'ul', x: '\n' }, { t: 'tb', x: '' }])).toEqual([]);
    expect(R.textRows('가 | 나 | 다\n\n라')).toEqual([{ c: ['가', '나', '다'] }, { c: ['라', '', ''] }]);
  });
  it('가져오기: 새·그대로·바뀜·앱에서 수정함', () => {
    expect(R.impState(null, { h: '1' })).toBe('new');
    expect(R.impState({ imp: '1', ed: true }, { h: '1' })).toBe('same');
    expect(R.impState({ imp: '1' }, { h: '2' })).toBe('chg');
    expect(R.impState({ imp: '1', ed: true }, { h: '2' })).toBe('ed');
    expect(R.impState({}, { h: '2' })).toBe('chg');
  });
  it('가져오기 파일 확인', () => {
    const ok = {
      kind: 'sodam-manual',
      pages: [{ id: 'a', g: 'shop', t: '가', h: '1', b: [{ t: 'im', f: 'k' }] }],
      files: { k: {} },
    };
    expect(R.impBad(ok)).toBe('');
    expect(R.impBad({ ...ok, files: {} })).toBeTruthy();
    expect(R.impBad({ ...ok, pages: [{ ...ok.pages[0], id: '../x' }] })).toBeTruthy();
    expect(R.impBad(null)).toBeTruthy();
  });
  it('A to Z 는 고른 가이드만 펼쳐요', () => {
    const Z = [
        { id: 'z1', g: 'az', ord: 1, t: '가' },
        { id: 'z1a', g: 'az', up: 'z1', ord: 1, t: '나' },
        { id: 'z2', g: 'az', ord: 2, t: '다' },
        { id: 'z2a', g: 'az', up: 'z2', ord: 1, t: '라' },
      ],
      ids = (id, fold) => {
        const L = R.flat(Z, 'az');
        return R.shown(L, R.opened(L, 'az', id, fold)).map((x) => x[0].id);
      };
    expect(ids('')).toEqual(['z1', 'z2']);
    expect(ids('z1')).toEqual(['z1', 'z1a', 'z2']);
    expect(ids('z2a')).toEqual(['z1', 'z2', 'z2a']);
    /* 이름을 다시 누르거나 화살표로 접고 펼친 것이 먼저 */
    expect(ids('z1', { z1: false })).toEqual(['z1', 'z2']);
    expect(ids('z1', { z2: true })).toEqual(['z1', 'z1a', 'z2', 'z2a']);
    const S = R.flat(P, 'shop'),
      up = S.find((x) => x[1])[0].up;
    expect(R.shown(S, R.opened(S, 'shop', '')).length).toBe(S.length);
    expect(R.shown(S, R.opened(S, 'shop', '', { [up]: false })).some((x) => x[0].up === up)).toBe(false);
  });
  it('앱 화면 링크: 이동할 곳이 모두 있고, 검색 글에는 이름만 남아요', () => {
    const src = fs.readFileSync('web/src/manualgo.js', 'utf8');
    for (const k of Object.keys(R.SCREENS)) expect(src, k).toMatch(new RegExp('\\b' + k + ": |'" + k + "'"));
    for (const f of Object.values(R.SCREENS)) if (f) expect(feat(f), f).toBeTruthy();
    expect(R.plain('[OPS → 발주](a:order)에서 요청')).toBe('OPS → 발주에서 요청');
  });
});
