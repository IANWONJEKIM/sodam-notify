/* 🟦 포스 플러그인 재고 → 재고 시트와 같은 표 → normStock (STOCK 화면은 그대로) */
import { describe, it, expect } from 'vitest';
import { cleanPush, pluginTable, keyHash, keyOk, compareInv, stampOf, SHEET_COLS } from '../functions/stockrules.js';
import { normStock } from '../functions/sheetparse.js';

const push = (items, mid = '668938') => ({ mid, v: '1.0.0', items });
const it1 = {
  i: 18585082,
  n: '[925 Silver] VASE Flute Earring',
  b: '201183105135',
  c: 'ACCESSORY',
  q: 2,
  p: 99000,
  m: 1,
  t: '2026-11-21T18:24:39',
};

describe('포스 플러그인 재고', () => {
  it('시트와 같은 줄 모양 → normStock 이 같은 결과', () => {
    const c = cleanPush(push([it1]));
    const T = pluginTable(c.items, Date.UTC(2026, 11, 5, 4, 31, 54));
    expect(T.cols).toEqual(SHEET_COLS);
    const sheet = {
      cols: SHEET_COLS,
      rows: [
        [
          '18585082',
          '[925 Silver] VASE Flute Earring',
          '201183105135',
          '',
          'ACCESSORY',
          '2',
          '99000',
          'Y',
          '2026-11-21 18:24:39',
          '2026-12-05 13:31:54',
        ],
      ],
    };
    expect(normStock(T, null, null)).toEqual(normStock(sheet, null, null));
  });
  it('다른 매장·이상한 본문·지운 상품·같은 ID 두 번은 걸러요', () => {
    expect(cleanPush(push([it1], '645347')).err).toBeTruthy();
    expect(cleanPush(null).err).toBeTruthy();
    expect(cleanPush({ mid: '668938' }).err).toBeTruthy();
    const c = cleanPush(
      push([
        it1,
        { ...it1 },
        { ...it1, i: 'x1' },
        { ...it1, i: 5, s: 'DELETED' },
        { i: 7, n: '재고 안 셈', m: 0, q: null },
      ]),
    );
    expect(c.items.map((x) => x.i)).toEqual(['18585082', '7']);
    expect(c.items[1].q).toBeNull();
    const T = pluginTable(c.items, 0);
    expect(T.rows[1][5]).toBe('');
    expect(T.rows[1][7]).toBe('N');
  });
  it('시각: 시간대 있으면 한국 시각, 없으면 그대로', () => {
    expect(stampOf('2026-11-21T09:24:39Z')).toBe('2026-11-21 18:24:39');
    expect(stampOf('2026-11-21T18:24:39+09:00')).toBe('2026-11-21 18:24:39');
    expect(stampOf('2026-11-21 18:24')).toBe('2026-11-21 18:24:00');
    expect(stampOf('')).toBe('');
  });
  it('연결 열쇠: 원문 없이 지문으로만 확인', () => {
    const h = keyHash('abc');
    expect(h).not.toContain('abc');
    expect(keyOk('abc', h)).toBe(true);
    expect(keyOk('abd', h)).toBe(false);
    expect(keyOk('', h)).toBe(false);
    expect(keyOk('abc', '')).toBe(false);
  });
  it('비교: 같음·다름·한쪽에만', () => {
    const r = (id, q, m = 1) => [id, 'n' + id, '', '', '', q, 0, m, '', '', ''];
    const c = compareInv(
      [r('1', 2), r('2', 3), r('3', 1), r('5', 0, 0)],
      [r('1', 2), r('2', 1), r('4', 9), r('5', 7, 0)],
    );
    expect(c).toMatchObject({ same: 2, diff: 1, onlySheet: 1, onlyPlug: 1 });
    expect(c.ex[0]).toMatchObject({ s: 3, p: 1 });
  });
});

describe('포스 플러그인 코드 → 서버', () => {
  it('포스 상품 목록을 서버가 그대로 받아요 (재고 관리 안 하는 상품은 재고 칸 비움)', async () => {
    const { toItems, sig } = await import('../plugin/src/items.ts');
    const list = [
      {
        id: 18585082,
        title: '귀걸이',
        state: 'ON_SALE',
        category: { title: 'ACCESSORY' },
        price: {
          barcode: '2011',
          priceValue: 99000,
          isStockable: true,
          stockQuantity: { remainQuantity: 2, lastChangeDateTime: '2026-11-21T18:24:39' },
        },
      },
      {
        id: 7,
        title: '커피',
        state: 'SOLD_OUT',
        category: { title: 'F&B' },
        price: { priceValue: 4000, isStockable: false },
      },
      { id: 8, title: '지움', state: 'DELETED', price: {} },
    ];
    const items = toItems(list);
    expect(items.map((x) => x.i)).toEqual([18585082, 7]);
    const c = cleanPush({ mid: '668938', v: '1.0.0', items });
    expect(c.items[0]).toMatchObject({ i: '18585082', q: 2, m: 1, b: '2011', t: '2026-11-21 18:24:39' });
    expect(c.items[1]).toMatchObject({ i: '7', q: null, m: 0 });
    expect(sig(items)).toBe(sig(toItems(list)));
    expect(sig(items)).not.toBe(
      sig(
        toItems([
          { ...list[0], price: { ...list[0].price, stockQuantity: { remainQuantity: 1, lastChangeDateTime: '' } } },
        ]),
      ),
    );
  });
  it('제조사(1.0.9): 포스 provenance → r · 서버가 받고 상품 DB 와 상품 ID 로 맞춰 봄', async () => {
    const { toItems, sig } = await import('../plugin/src/items.ts');
    const { makerCmp } = await import('../functions/stockrules.js');
    const base = { state: 'ON_SALE', category: { title: 'A' }, price: { priceValue: 1000 } };
    const list = [
      { ...base, id: 1, title: '가', provenance: { displayProvenance: ' 스튜디오배추 ' } },
      { ...base, id: 2, title: '나', provenance: { displayProvenance: '오브제랩' } },
      { ...base, id: 3, title: '다', provenance: null },
      { ...base, id: 4, title: '라' },
      { ...base, id: 5, title: '마', provenance: { displayProvenance: '종이가게' } },
    ];
    const items = toItems(list);
    expect(items.map((x) => x.r)).toEqual(['스튜디오배추', '오브제랩', '', '', '종이가게']);
    expect(sig(items)).not.toBe(
      sig(toItems([{ ...list[0], provenance: { displayProvenance: '다른' } }, ...list.slice(1)])),
    );
    const c = cleanPush({ mid: '668938', v: '1.0.9', items });
    expect(c.items[0].r).toBe('스튜디오배추');
    const pdb = {
      cols: ['상품 ID', '상품이름', '제조사'],
      rows: [
        ['1', '가', '스튜디오 배추'],
        ['2', '나', '세라믹하우스'],
        ['3', '다', '없던곳'],
        ['4', '라', ''],
      ],
    };
    const m = makerCmp(c.items, pdb);
    expect(m).toMatchObject({ tot: 5, has: 3, same: 1, diff: 1, posOnly: 1, dbOnly: 1, none: 1 });
    expect(m.ex).toEqual([{ n: '나', pos: '오브제랩', db: '세라믹하우스' }]);
    expect(makerCmp(c.items, null)).toMatchObject({ has: 3, posOnly: 3, none: 2 });
    /* 예전 플러그인(r 없음)도 그대로 받음 */
    expect(cleanPush({ mid: '668938', v: '1.0.6', items: [{ i: 9, n: 'x', p: 1 }] }).items[0].r).toBe('');
  });
});

describe('포스 연결 요청', () => {
  it('열쇠 모양 · 지문 · 요청 문서', async () => {
    const { pairKeyOk, pairNext, fpOf, keyHash } = await import('../functions/stockrules.js');
    expect(pairKeyOk('a'.repeat(32))).toBe(true);
    expect(pairKeyOk('a'.repeat(31))).toBe(false);
    expect(pairKeyOk('a'.repeat(31) + '!')).toBe(false);
    expect(pairKeyOk(undefined)).toBe(false);
    const h1 = keyHash('k1'),
      h2 = keyHash('k2'),
      c = { items: [1, 2, 3], v: '1.0.1' };
    expect(fpOf(h1)).toHaveLength(6);
    const p1 = pairNext(null, h1, c, 1000);
    expect(p1.d[fpOf(h1)]).toMatchObject({ h: h1, at: 1000, first: 1000, n: 3, v: '1.0.1' });
    const p2 = pairNext(p1, h1, c, 5000);
    expect(p2.d[fpOf(h1)].first).toBe(1000);
    expect(Object.keys(p2.d)).toHaveLength(1);
    /* 다른 기기(테스트 단말기 2대) = 따로 */
    const p3 = pairNext(p2, h2, c, 9000);
    expect(Object.keys(p3.d)).toHaveLength(2);
    expect(p3.d[fpOf(h2)].first).toBe(9000);
    /* 하루 넘게 소식 없는 기기는 빠짐 */
    const p4 = pairNext(p3, h2, c, 5000 + 25 * 3600e3);
    expect(Object.keys(p4.d)).toEqual([fpOf(h2)]);
    /* 많아야 5대 */
    let p = null;
    for (let i = 0; i < 8; i++) p = pairNext(p, keyHash('d' + i), c, 1000 + i);
    expect(Object.keys(p.d)).toHaveLength(5);
  });
  it('승인된 기기 여러 대 · 예전 한 개짜리도', async () => {
    const { keyOkAny, approvedHashes, keyHash } = await import('../functions/stockrules.js');
    const a = 'A'.repeat(32),
      b = 'B'.repeat(32),
      c = 'C'.repeat(32);
    const sec = { hs: [keyHash(a), keyHash(b)] };
    expect(keyOkAny(a, sec)).toBe(true);
    expect(keyOkAny(b, sec)).toBe(true);
    expect(keyOkAny(c, sec)).toBe(false);
    expect(keyOkAny(c, { h: keyHash(c) })).toBe(true);
    expect(keyOkAny(a, null)).toBe(false);
    expect(approvedHashes({ h: 'x', hs: ['y'] })).toEqual(['y', 'x']);
  });
});

describe('포스 소식', () => {
  it('소담상회만 · 모양 확인', async () => {
    const { diagOf } = await import('../functions/stockrules.js');
    expect(diagOf({ mid: '668938', v: '1.0.2', diag: { ev: 'start' } })).toEqual({
      ev: 'start',
      err: '',
      v: '1.0.2',
      mid: '668938',
    });
    expect(diagOf({ mid: '668938', diag: { ev: 'catalog', err: 'x'.repeat(900) } }).err).toHaveLength(500);
    expect(diagOf({ mid: '645347', diag: { ev: 'start' } }).mid).toBe('645347');
    expect(diagOf({ mid: 'x', diag: { ev: 'start' } })).toBeNull();
    expect(diagOf({ mid: '668938', diag: { ev: 'bad ev!' } })).toBeNull();
    expect(diagOf({ mid: '668938' })).toBeNull();
  });
});
