/* 정산 매출 12월부터 API (원제님 2026-12-05) — 정산 화면 계산과 똑같은지, 시트·API 섞기, 비교 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { cellDay, mixRT, settleOut, settleCmp, RT_LINES, RT_ORD, SETTLE_CUT } from '../functions/settlerules.js';
import { orderRows } from '../functions/tossrules.js';

/* 정산 화면(settle.html loadRT)의 계산 부분을 그대로 꺼내 돌려요 → 서버 비교가 화면과 어긋나지 않게 */
const html = readFileSync(new URL('../web/public/settle.html', import.meta.url), 'utf8');
const a = html.indexOf('var L=res[0]'),
  b = html.indexOf('if(!out.length)', a);
const body = html.slice(a, b);
const screenOut = new Function(
  'res',
  String.raw`function n0(x){x=+x;return isFinite(x)?x:0}
   function pad(n){return (n<10?'0':'')+n}
   function rtDay(v){var m=String(v||'').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);return m?m[1]+'-'+pad(+m[2])+'-'+pad(+m[3]):''}
   function nc(x){return n0(String(x==null?'':x).replace(/[,\s원]/g,''))}
   ${body}; return out;`,
);
const strip = (L) => L.map(({ d, n, cat, q, g, net }) => ({ d, n, cat, q, g, net }));

/* 시트 모양 (글자·쉼표·'2026. 12. 1') */
const SL = [
  ['1', '2026. 12. 1', '2026. 12. 1', '판매', '머그컵', '', 'LIVING', '2', '24,000', '0'],
  ['1', '2026. 12. 1', '2026. 12. 1', '판매', '수저', '', 'LIVING', '1', '9,900', '900'],
  ['2', '2026. 12. 1', '2026. 12. 1', '0원', '도넛', '', 'F&B', '1', '3,000', '0'],
  ['3', '2026. 12. 1', '2026. 12. 1', '취소', '향초', '', 'SCENT', '1', '15,000', '0'],
  ['4', '2026. 11. 30', '2026. 11. 30', '판매', '엽서', '', 'PAPER', '3', '6,000', '0'],
];
const SO = [
  ['1', '2026. 12. 1', '', '판매', 'COMPLETED', 'POS', '1', '33,900', '2,900'],
  ['2', '2026. 12. 1', '', '0원', 'COMPLETED', 'POS', '2', '3,000', '3,000'],
  ['3', '2026. 12. 1', '', '취소', 'CANCELLED', 'POS', '3', '15,000', '0'],
  ['4', '2026. 11. 30', '', '판매', 'COMPLETED', 'POS', '4', '6,000', '0'],
];

describe('정산 매출 API', () => {
  it('날짜 칸: 시트·API 모양 모두', () => {
    expect(cellDay('2026. 12. 1')).toBe('2026-12-01');
    expect(cellDay('2026-12-01 13:24')).toBe('2026-12-01');
    expect(cellDay('')).toBe('');
  });
  it('서버 계산 = 정산 화면 계산 (주문 할인 나누기·올림, 취소 빼기, 0원 넣기)', () => {
    const scr = strip(screenOut([SL, SO]));
    const srv = strip(settleOut(SL, SO));
    expect(srv).toEqual(scr);
    /* 주문 1: 주문 할인 2,900 − 상품 할인 900 = 2,000 을 정가 비율로 · 올림 */
    const mug = srv.find((x) => x.n === '머그컵');
    expect(mug.net).toBe(24000 - Math.ceil((2000 * 24000) / 33900));
    expect(srv.find((x) => x.n === '향초')).toBeUndefined();
    expect(srv.find((x) => x.n === '도넛').net).toBe(0);
  });
  it('주문 탭이 없으면 실판매금액 없음 (화면과 같음)', () => {
    expect(strip(settleOut(SL, null))).toEqual(strip(screenOut([SL, null])));
  });
  it('섞기: 기준일 전은 시트, 그날부터는 API 만', () => {
    const api = [
      {
        row: ['9', '2026-12-01', 'x', '판매', 'COMPLETED', 'POS', '9', 5000, 0, 5000, 1, 0, 'CARD', '', '', ''],
        lines: [['9', '2026-12-01', 'x', '판매', '컵', '', 'LIVING', 1, 5000, 0]],
      },
    ];
    const L = mixRT(RT_LINES, SL, api, SETTLE_CUT);
    expect(L.map((r) => r[0])).toEqual(['4', '9']);
    const O = mixRT(RT_ORD, SO, api, SETTLE_CUT);
    expect(O.map((r) => r[0])).toEqual(['4', '9']);
    expect(O[1].length).toBe(9);
  });
  it('API 주문(orderRows) → 같은 주문의 시트 줄과 정산 결과가 같아요', () => {
    /* 토스 주문 하나: 상품 두 개, 상품 할인 900, 주문 할인 2,000 */
    const o = {
      id: '1',
      orderState: 'COMPLETED',
      createdAt: '2026-12-01T03:00:00Z',
      chargePrice: { listPrice: 33900, discountAmount: -2900, totalAmount: 31000 },
      payments: [{ state: 'APPROVED', amount: 31000, sourceType: 'CARD' }],
      lineItems: [
        { quantity: 2, item: { title: '머그컵', category: { title: 'LIVING' } }, itemPrice: { priceValue: 12000 } },
        {
          quantity: 1,
          item: { title: '수저', category: { title: 'LIVING' } },
          itemPrice: { priceValue: 9900 },
          appliedDiscounts: [{ amount: -900 }],
        },
      ],
    };
    const r = orderRows(o);
    const apiOut = strip(settleOut(r.lines, [r.row.slice(0, 9)]));
    const sheetOut = strip(settleOut(SL.slice(0, 2), SO.slice(0, 1)));
    expect(apiOut.map((x) => [x.d, x.q, x.g, x.net])).toEqual(sheetOut.map((x) => [x.d, x.q, x.g, x.net]));
  });
  it('비교: 같음·다름·한쪽에만', () => {
    const aL = SL.map((r) => r.slice());
    aL[0][7] = '3'; /* 머그컵 수량 다름 */
    aL.push(['5', '2026. 12. 1', '', '판매', '새 상품', '', 'X', '1', '1,000', '0']);
    const c = settleCmp(SL, SO, aL, SO, '2026-12-01', '2026-12-01');
    expect(c.same).toBe(2);
    expect(c.diff).toBe(1);
    expect(c.onlyApi).toBe(1);
    expect(c.onlySheet).toBe(0);
    expect(c.ok).toBe(false);
    expect(settleCmp(SL, SO, SL, SO, '2026-12-01', '2026-12-01').ok).toBe(true);
  });
});
