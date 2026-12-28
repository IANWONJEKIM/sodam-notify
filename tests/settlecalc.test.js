/* 정산 화면(settle.html) 계산·안전장치 — 첫 정산 전 검수 2026-12-24 (docs/audit-settle-2026-12-24.md) */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { HOLI } from '../functions/holidays.js';
import { mixRT, RT_ORD } from '../functions/settlerules.js';

const html = readFileSync(new URL('../web/public/settle.html', import.meta.url), 'utf8');
/* 화면 코드에서 함수 묶음을 그대로 꺼내요 */
const cut = (a, b) => {
  const i = html.indexOf(a),
    j = html.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error('못 찾음: ' + a);
  return html.slice(i, j);
};
const base = `function n0(x){x=+x;return isFinite(x)?x:0} function pad(n){return (n<10?'0':'')+n}
  function dkey(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
  function parseK(k){var p=k.split('-');return new Date(+p[0],+p[1]-1,+p[2])} function r2(x){return Math.round(x*100)/100}`;
const payLines = new Function(
  base +
    cut('function payLines(v)', '/* 매입가 비율') +
    cut('function stK(v)', 'function makeSnap') +
    'return payLines',
)();
const sum = (L) => L.reduce((a, x) => a + x, 0);
const V = (rate, items) => {
  const amt = sum(items.map((p) => (p.nb ? p.net : p.g)));
  return { rate, items, amt, pay: amt - Math.round((amt * rate) / 100) };
};

describe('정산서 줄 합계 = 최종 정산 금액', () => {
  it('판매가 정산(10원 단위)은 줄마다 90% 그대로', () => {
    expect(payLines(V(10, [{ g: 28000 }, { g: 9380 }]))).toEqual([25200, 8442]);
  });
  it('실결제·소수 요율도 1원까지 같아요 (무작위 2,000번)', () => {
    let s = 7;
    const rnd = (m) => (s = (s * 1103515245 + 12345) & 0x7fffffff) % m;
    for (let k = 0; k < 2000; k++) {
      const v = V(
        [10, 12.5, 7.7, 33.3, 0][rnd(5)],
        Array.from({ length: 1 + rnd(40) }, () => ({ nb: true, net: rnd(90000) })),
      );
      const L = payLines(v);
      expect(sum(L)).toBe(v.pay);
      expect(L.every(Number.isInteger)).toBe(true);
    }
  });
});

describe('지급일·세금계산서 기한', () => {
  const D = new Function(
    'window',
    'cfg',
    base + cut('var KR_HOLI=', '/* ---------- 화면 ---------- */') + 'return {invDue:invDue,payDate:payDate}',
  )({ claude: { holi: HOLI } }, () => ({ payDay: 15 }));
  it('12월분: 기한 1/11(월, 10일이 일요일) · 지급 1/15(금)', () => {
    expect(D.invDue({ to: '2026-12-31' })).toBe('2027-01-11');
    expect(D.payDate('2026-12-31')).toBe('2027-01-15');
  });
  it('주말·공휴일이면 기한은 다음, 지급은 직전 영업일', () => {
    expect(D.payDate('2027-04-30')).toBe('2027-05-14');
    expect(D.payDate('2027-07-31')).toBe('2027-08-13');
    expect(D.invDue({ to: '2027-09-30' })).toBe('2027-10-12');
  });
});

describe('두 번 정산·빠짐 막기', () => {
  it('확정한 정산과 하루라도 겹치면 찾아요 (같은 기간 다시 확정은 됨)', () => {
    const f = new Function('D', cut('function overlapOf(', '/* 정산 기간의 마지막') + 'return overlapOf')({
      hist: [{ from: '2026-11-01', to: '2026-11-30', snap: {} }],
    });
    expect(f('2026-11-30', '2026-12-31').length).toBe(1);
    expect(f('2026-12-01', '2026-12-31').length).toBe(0);
    expect(f('2026-11-01', '2026-11-30').length).toBe(0);
  });
  it('가격은 있는데 업체가 없는 상품도 연결 목록에 나와요', () => {
    const f = new Function(cut('function needLink(', 'function umHTML(') + 'return needLink')();
    const L = f({ noPrice: [{ n: '가', v: '업체', pos: 9 }], unmatched: [{ n: '나', cat: '', q: 2, amt: 5 }] });
    expect(L.map((x) => [x.n, x.v])).toEqual([
      ['나', ''],
      ['가', '업체'],
    ]);
  });
  it('서버가 주문 취소 금액(12번째 칸)까지 넘겨요', () => {
    const row = Array.from({ length: 16 }, (_, i) => i);
    expect(mixRT(RT_ORD, [], [{ row, lines: [] }], '')[0][11]).toBe(11);
  });
});

describe('이전 정산 앱 기록 맞추기', () => {
  const diff = new Function('monthLabel', 'dtShort', cut('function canon(', 'function oldLoad(') + 'return oldDiff')(
    (a) => a.slice(5, 7) + '월',
    (x) => x.slice(5, 10),
  );
  const P = '2026-11-01_2026-11-30',
    inv = { at: '2026-12-07T00:00:00Z' },
    paid = { at: '2026-12-15T00:00:00Z', amt: 10 };
  const F = {
    since: '2026-12-04',
    settlements: { [P]: { from: '2026-11-01', to: '2026-11-30', at: '2026-12-02' } },
    tax: {
      [P]: {
        from: '2026-11-01',
        to: '2026-11-30',
        v: { a: { name: '가', inv, paid }, b: { name: '나', inv: null }, c: { name: '다', inv, paid } },
      },
    },
    dlog: { [P]: { from: '2026-11-01', to: '2026-11-30', e: { x: { k: 'mail' }, y: { k: 'mail' } } } },
    vendors: [
      { id: 'v1', u: '2026-12-08', d: { name: '가', account: '새 계좌' } },
      { id: 'v2', u: '2026-11-08', d: { name: '나', account: '옛 계좌', phone: '1' } },
      { id: 'v3', u: '2026-12-14', d: { name: '다' } },
    ],
  };
  const now = () => ({
    hist: [{ id: P, from: '2026-11-01', to: '2026-11-30', at: '2026-12-02' }],
    tax: { [P]: { v: { a: { name: '가', inv: null }, b: { name: '나', inv }, c: { name: '다', inv, paid } } } },
    dlog: { [P]: { e: { x: { k: 'mail' } } } },
    vendors: [
      { id: 'v1', name: '가', account: '옛 계좌' },
      { id: 'v2', name: '나', account: '새 앱에서 바꾼 계좌', phone: '' },
    ],
  });
  it('이전 앱에서 더 진행된 것만 가져오고, 새 앱에서 한 것은 그대로 둬요', () => {
    const q = diff(F, now());
    expect(q.hist.length).toBe(0);
    expect(q.tax.map((x) => x.name)).toEqual(['가']);
    expect(q.keep.length).toBe(1);
    expect(Object.keys(q.dlog[0].e)).toEqual(['y']);
    expect(q.vend.map((x) => [x.id, x.d])).toEqual([
      ['v1', { account: '새 계좌' }],
      ['v2', { phone: '1' }],
      ['v3', { name: '다' }],
    ]);
  });
  it('새 앱에서 마감한 정산 기록은 덮어쓰지 않아요', () => {
    const n = now();
    n.hist[0].closed = { at: '2026-12-20' };
    const q = diff(F, n);
    expect(q.hist.length).toBe(0);
    expect(q.keep.length).toBe(2);
  });
});
