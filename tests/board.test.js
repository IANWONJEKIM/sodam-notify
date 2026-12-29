import { describe, it, expect } from 'vitest';
import * as BR from '../functions/boardrules.js';
import { HOLI } from '../functions/holidays.js';

/* BOARD 계산 (web/src/board.js·boardkpi.js 화면이 그대로 씀) — 오늘 = 2026-12-20(일) */
const TD = '2026-12-20';
const md = (k) => k;
const nn = (s) =>
  String(s || '')
    .replace(/\s+/g, '')
    .toLowerCase();

describe('날짜·공휴일', () => {
  it('요일·달 끝·달 빼기', () => {
    expect(BR.wday('2026-12-20')).toBe(0);
    expect(BR.mEnd('2027-02')).toBe('2027-02-28');
    expect(BR.mEnd('2028-02')).toBe('2028-02-29');
    expect(BR.monBack('2026-02-01', 3)).toBe('2025-11-01');
    expect(BR.prevMon('2027-01')).toBe('2026-12');
    expect(BR.nextMon('2026-12')).toBe('2027-01');
    expect(BR.addDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(BR.dDiff('2026-12-01', '2026-12-20')).toBe(19);
  });
  it('주말·공휴일 = we · 평일 공휴일은 요일 비중 묶음 H', () => {
    expect(BR.dtype('2026-12-25')).toBe('we');
    expect(BR.bkt('2026-12-25')).toBe('H');
    expect(BR.bkt('2026-12-19')).toBe('6');
    expect(BR.dtype('2026-12-21')).toBe('wd');
    /* 관리자가 넣은 임시 공휴일 */
    expect(BR.dtype('2026-12-21', ['2026-12-21'])).toBe('we');
  });
  it('영업일 = 그 달에서 정기 휴무 요일 뺌', () => {
    expect(BR.openDays('2026-12', [1]).length).toBe(31 - 4);
    expect(BR.openDays('2026-12', []).length).toBe(31);
    expect(BR.openDays('2026-12', ['1']).length).toBe(27);
  });
});

describe('공휴일 한 표 · 오늘 비교', () => {
  it('2026년부터 노동절·제헌절도 공휴일 (캘린더와 같은 표)', () => {
    ['2026-05-01', '2026-07-17', '2027-05-03', '2027-07-19', '2025-10-08'].forEach((d) => {
      expect(HOLI[d]).toBeTruthy();
      expect(BR.dtype(d)).toBe('we');
    });
    expect(HOLI['2025-05-01']).toBeUndefined();
    Object.keys(HOLI).forEach((d) => expect(d).toMatch(/^202\d-\d\d-\d\d$/));
  });
  it('전날 같은 시각까지: 지난 시간은 전부 · 지금 시간대는 지난 분만큼 · 뒤 시간은 뺌', () => {
    const p = { hours: { 11: [10000, 1], 12: [60000, 2], 13: [30000, 3], '?': [999, 9] } };
    expect(BR.cutDay(p, 12, 30)).toEqual({ gross: 40000, orders: 2, aov: 20000 });
    expect(BR.cutDay(p, 23, 0)).toMatchObject({ gross: 100000, orders: 6 });
    expect(BR.cutDay(p, 9, 0)).toEqual({ gross: 0, orders: 0, aov: null });
    expect(BR.cutDay(undefined, 12, 0)).toEqual({ gross: 0, orders: 0, aov: null });
  });
});

describe('기간', () => {
  const P = (pre, cf, ct) => BR.periodOf(pre, cf, ct, TD, '2025-09-30', md);
  it('기간 고르기', () => {
    expect(P('today')).toMatchObject({ f: TD, t: TD, lbl: '오늘' });
    expect(P('yday')).toMatchObject({ f: '2026-12-19', t: '2026-12-19' });
    expect(P('month')).toMatchObject({ f: '2026-12-01', t: TD });
    expect(P('last')).toMatchObject({ f: '2026-11-01', t: '2026-11-30' });
    expect(P('7')).toMatchObject({ f: '2026-12-14', t: TD });
    expect(P('28')).toMatchObject({ f: '2026-11-23', t: TD });
    expect(P('all')).toMatchObject({ f: '2025-09-30', t: TD });
    /* 직접: 오늘 뒤는 오늘까지, 앞뒤가 바뀌면 같은 날 */
    expect(P('cus', '2026-12-10', '2027-01-05')).toMatchObject({ f: '2026-12-10', t: TD });
    expect(P('cus', '2026-12-30', '2026-12-05')).toMatchObject({ f: '2026-12-05', t: '2026-12-05' });
    expect(BR.periodOf('last', '', '', '2027-01-15', '', md)).toMatchObject({ f: '2026-12-01', t: '2026-12-31' });
  });
  it('비교 기간', () => {
    expect(BR.prevOf('month', { f: '2026-12-01', t: TD })).toMatchObject({ f: '2026-11-01', t: '2026-11-20' });
    expect(BR.prevOf('month', { f: '2026-03-01', t: '2026-03-31' })).toMatchObject({
      f: '2026-02-01',
      t: '2026-02-28',
    });
    expect(BR.prevOf('last', { f: '2026-11-01', t: '2026-11-30' })).toMatchObject({ f: '2026-10-01', t: '2026-10-31' });
    expect(BR.prevOf('7', { f: '2026-12-14', t: TD })).toMatchObject({
      f: '2026-12-07',
      t: '2026-12-13',
      lbl: '직전 7일',
    });
    expect(BR.prevOf('yday', { f: '2026-12-19', t: '2026-12-19' }).lbl).toBe('전날');
  });
});

describe('기간 집계', () => {
  const day = (sales, orders, prods, extra) => ({
    sales,
    orders,
    disc: 1000,
    cancelN: 1,
    hours: { 12: [sales, orders] },
    prods,
    ...extra,
  });
  const POS = {
    '2026-12-18': day(100000, 10, { '사과 잼': [9000, 3, '식품', 9000], 컵: [0, 1, '리빙', 5000] }, { gross: 101000 }),
    '2026-12-19': day(200000, 20, { '사과 잼': [6000, 2, '식품'] }),
    '2026-12-20': day(50000, 5, {}),
  };
  const SH = { '2026-12-18': { vis: 100 }, '2026-12-19': { vis: 0 } };
  const M = { 사과잼: 3000 };
  const T = BR.aggDays(BR.datesIn('2026-12-18', TD), POS, SH, TD, { prods: (p) => BR.normProds(p, M, nn) });

  it('합계·하루 평균(오늘은 빼고)·객단가·구매율', () => {
    expect(T.sales).toBe(350000);
    expect(T.orders).toBe(35);
    expect(T.posDays).toBe(3);
    expect(T.cDays).toBe(2);
    /* 일매출·객단가 = 할인 포함 (원제님 2026-12-29) */
    expect(T.daily).toBe(151000);
    expect(T.aov).toBe(353000 / 35);
    /* 할인 포함 매출: gross 가 없으면 매출 + 할인 */
    expect(T.gross).toBe(101000 + 201000 + 51000);
    /* 구매율 = 방문자가 있는 날만 */
    expect(T.conv).toBe(10 / 100);
    expect(T.cancelRate).toBe(3 / 38);
    /* 시간대 할인 포함이 없는 기록은 그날 할인율로 어림 → 합계는 할인 포함 매출 */
    expect(T.hours['12']).toEqual([350000, 35, 353000]);
    expect(T.hEst).toBe(3);
    expect(T.wd[5]).toEqual({ n: 1, gross: 101000, orders: 10 });
  });
  it('상품: 판매가가 없는 예전 기록은 지금 판매가 × 수량 · 0원(전액 할인)도 판매', () => {
    expect(T.prods['사과 잼']).toEqual([15000, 5, '식품', 9000 + 3000 * 2]);
    expect(BR.totQ(T)).toBe(6);
    expect(BR.totS(T)).toBe(15000 + 5000);
    expect(BR.catRows(T)).toEqual({ 식품: { c: '식품', q: 5, s: 15000 }, 리빙: { c: '리빙', q: 1, s: 5000 } });
    expect(BR.prodRows(T).map((p) => p.n)).toEqual(['사과 잼', '컵']);
  });
  it('평일·주말만', () => {
    const W = BR.aggDays(BR.datesIn('2026-12-18', TD), POS, SH, TD, {
      only: (d) => BR.dtype(d) === 'we',
      prods: (p) => p,
    });
    expect(W.sales).toBe(250000);
  });
  it('브랜드 묶기 (못 찾은 상품은 따로)', () => {
    const Bx = BR.brAgg(T, { 사과잼: '농장' }, nn, '?');
    expect(Bx.농장).toMatchObject({ s: 15000, q: 5, np: 1, cat: '식품' });
    expect(Bx['?']).toMatchObject({ s: 5000, q: 1 });
  });
  it('상회 + 이츠 같은 날 더하기', () => {
    const a = { sales: 10, orders: 1, prods: { x: [10, 1, 'c', 12] }, size: [1], maxOrder: 9 },
      b = { sales: 5, orders: 2, disc: 1, prods: { x: [5, 1, 'c', 6] }, size: [0, 2], maxOrder: 20 };
    const o = BR.mergeDay(a, b, (p) => p);
    expect(o).toMatchObject({ sales: 15, orders: 3, disc: 1, gross: 16, maxOrder: 20 });
    expect(o.prods.x).toEqual([15, 2, 'c', 18]);
    expect(o.size).toEqual([1, 2, 0, 0, 0]);
    expect(BR.mergeDay(a, null, (p) => p)).toBe(a);
  });
});

describe('날씨 보정', () => {
  it('비 > 추위 > 보통', () => {
    expect(BR.wxCls({ bmm: 1 })).toBe('rain');
    expect(BR.wxCls({ bmm: 0, bh: 3 })).toBe('rain');
    expect(BR.wxCls({ bmm: 0, fmax: 2 })).toBe('cold');
    expect(BR.wxCls({ bmm: 0, fmax: 3 })).toBe('ok');
    expect(BR.wxCls({})).toBe(null);
  });
  it('12월 전 목표·날씨 모르는 날은 보정 없음', () => {
    const fac = () => {
      throw new Error('안 불러야 함');
    };
    expect(BR.wxMul('2026-11-10', { '2026-11-10': { bmm: 5 } }, [], fac)).toBe(1);
    expect(BR.wxMul('2026-12-10', {}, [], fac)).toBe(1);
  });
  it('비 오는 날 매출이 보통 날의 절반이면 → 비 오는 날 목표는 낮고 보통 날은 조금 높게 (월 목표는 그대로)', () => {
    const pos = {},
      wx = {};
    BR.datesIn('2026-09-01', '2026-11-30').forEach((d, i) => {
      if (BR.dtype(d) !== 'wd') return;
      const rain = i % 5 === 0;
      pos[d] = { sales: rain ? 50 : 100 };
      wx[d] = { bmm: rain ? 5 : 0 };
    });
    const F = BR.wxFactors(pos, wx, '2026-12', []);
    const g = F.g.WD;
    /* 중앙값 0.5 를 표본 수만큼 믿음(k=3) */
    const nR = Object.keys(pos).filter((d) => wx[d].bmm).length;
    expect(g.f.rain).toBeCloseTo((nR * 0.5 + 3) / (nR + 3), 9);
    wx['2026-12-10'] = { bmm: 5 };
    wx['2026-12-11'] = { bmm: 0 };
    const fac = () => F;
    const r = BR.wxMul('2026-12-10', wx, [], fac),
      o = BR.wxMul('2026-12-11', wx, [], fac);
    expect(r).toBeLessThan(1);
    expect(o).toBeGreaterThan(1);
    /* 기대값 = 1 (비 비율만큼 섞으면) */
    expect(g.p.ok * o + g.p.rain * r).toBeCloseTo(1, 9);
  });
});

describe('KPI', () => {
  it('목표 반올림·수준별 목표 (낮을수록 좋은 지표는 나눔)', () => {
    expect(BR.kRound({ u: '원' }, 1234567)).toBe(1230000);
    expect(BR.kRound({ u: '원' }, 9876)).toBe(9800);
    expect(BR.kRound({ pctv: true }, 0.123456)).toBe(0.1235);
    expect(BR.kRound({ u: '건' }, 12.34)).toBe(12.3);
    expect(BR.kOpts({ u: '원', dir: 1 }, 1000000).map((o) => o.v)).toEqual([1000000, 1100000, 1200000, 1500000]);
    expect(BR.kOpts({ pctv: true, dir: -1 }, 0.06).map((o) => o.v)).toEqual([0.06, 0.0545, 0.05, 0.04]);
  });
  it('수준 바꾸기: 지난달 하루 목표 70% 이상 달성 올림 · 50~70% 그대로 · 50% 아래 내림 (맨 위·아래에서 멈춤)', () => {
    expect(BR.levelStep(1, 0.7)).toBe(2);
    expect(BR.levelStep(1, 0.69)).toBe(1);
    expect(BR.levelStep(1, 0.5)).toBe(1);
    expect(BR.levelStep(1, 0.49)).toBe(0);
    expect(BR.levelStep(3, 1)).toBe(3);
    expect(BR.levelStep(0, 0)).toBe(0);
    expect(BR.lvIdx('chal')).toBe(2);
  });
  it('자동 목표 표본 = 직전 3달 + 작년 같은 달 (매출 있는 날만)', () => {
    const pos = {
      '2026-08-31': { sales: 1 },
      '2026-09-01': { sales: 1 },
      '2026-11-30': { sales: 1 },
      '2026-12-01': { sales: 1 },
      '2025-12-05': { sales: 1 },
      '2026-10-01': { sales: 0 },
    };
    const S = BR.kSample(pos, '2026-12');
    expect(S.days).toEqual(['2025-12-05', '2026-09-01', '2026-11-30']);
    expect(S.lyN).toBe(1);
  });
  it('구매율·할인율·취소율 기준은 합으로 나눔 · 나머지는 하루 평균', () => {
    const pos = {
      a: { orders: 10, disc: 10, gross: 100, cancelN: 0 },
      b: { orders: 30, disc: 30, gross: 100, cancelN: 10 },
    };
    const sh = { a: { vis: 100 }, b: { vis: 100 } };
    expect(BR.kBase({ k: 'convWD', grp: 'conv' }, ['a', 'b'], pos, sh, [])).toBe(0.2);
    expect(BR.kBase({ k: 'disc' }, ['a', 'b'], pos, sh, [])).toBe(0.2);
    expect(BR.kBase({ k: 'cancel' }, ['a', 'b'], pos, sh, [])).toBe(0.2);
    expect(BR.kBase({ k: 'salesWD', grp: 'sales' }, ['a', 'b'], pos, sh, [1, 3])).toBe(2);
  });
  it('하루 목표: 월 목표 × 그 요일 비중 (만 원 아래 버림) · 휴무 요일은 없음', () => {
    /* 요일 비중: 토요일 2배 */
    const lv = (d) => (BR.wday(d) === 6 ? 200 : 100);
    const o = { closed: [1], hol: [], wm: () => 1, lv: () => lv, od: () => BR.openDays('2026-12', [1]) };
    const sum = BR.openDays('2026-12', [1]).reduce((a, d) => a + lv(d), 0);
    expect(BR.dayTargetOf({ salesM: 30000000 }, '2026-12-19', 'sales', o)).toBe(
      Math.floor((30000000 * 200) / sum / 1e4) * 1e4,
    );
    expect(BR.dayTargetOf({ salesM: 30000000 }, '2026-12-21', 'sales', o)).toBe(null);
    /* 월 목표가 없으면 평일·주말 하루 목표 (날씨 보정 곱함) */
    const o2 = { ...o, wm: () => 1.05 };
    expect(BR.dayTargetOf({ salesWE: 1000000, ordersWE: 50, convWE: 0.3 }, '2026-12-19', 'sales', o2)).toBe(1050000);
    expect(BR.dayTargetOf({ ordersWE: 50 }, '2026-12-19', 'orders', o2)).toBe(52.5);
    expect(BR.dayTargetOf({ convWE: 0.3 }, '2026-12-19', 'conv', o2)).toBe(0.3);
    expect(BR.dayTargetOf({}, '2026-12-22', 'conv', o2)).toBe(null);
  });
  it('달성 합계 (오늘부터는 안 셈)', () => {
    const t = {
      '2026-12-18': { s: 100, o: 10, c: 0.1 },
      '2026-12-19': { s: 100, o: 10, c: 0.2 },
      '2026-12-20': { s: 100, o: 10, c: 0.1 },
    };
    const a = {
      '2026-12-18': { s: 120, o: 8, v: 100 },
      '2026-12-19': { s: 80, o: 12, v: 0 },
      '2026-12-20': { s: 999, o: 99, v: 9 },
    };
    const R = BR.achSum(
      Object.keys(t),
      TD,
      (d) => t[d],
      (d) => a[d] || null,
    );
    expect(R).toMatchObject({ hit: 1, hitN: 2, sT: 200, sA: 200, sR: 1, oR: 1, cT: 0.1, cA: 0.08 });
    expect(R.cR).toBeCloseTo(0.8, 9);
  });
});

describe('비교하기 차이 줄', () => {
  const day = (sales, orders) => ({ sales, orders, disc: 0, prods: { 비누: [sales, orders, '리빙', sales] } });
  const POS = {
    '2026-12-16': day(100, 2),
    '2026-12-17': day(300, 4),
    '2026-12-18': day(200, 2),
    '2026-12-19': day(400, 4),
  };
  const SH = { '2026-12-18': { vis: 20 }, '2026-12-19': { vis: 40 } };
  const X = (...ds) => {
    const T = BR.aggDays(ds, POS, SH, TD, { prods: (p) => p });
    return { T, n: ds.length, open: ds.filter((d) => POS[d]).length };
  };
  const by = (R, k) => R.rows.find((r) => r.k === k);
  it('날 수가 같으면 합계로, A − B', () => {
    const R = BR.cmpDiff('sales', X('2026-12-18', '2026-12-19'), X('2026-12-16', '2026-12-17'));
    expect(R.avg).toBe(false);
    expect(by(R, '매출')).toMatchObject({ a: 600, b: 400, d: 200, p: 0.5 });
    expect(by(R, '객단가')).toMatchObject({ a: 100, d: 100 - 400 / 6 });
    expect(by(R, '할인율')).toMatchObject({ dir: -1, p: null });
  });
  it('날 수가 다르면 매출 있던 날의 하루 평균으로 (쉬는 날은 안 셈)', () => {
    const R = BR.cmpDiff('sales', X('2026-12-19'), X('2026-12-15', '2026-12-16', '2026-12-17'));
    expect(R.avg).toBe(true);
    expect(by(R, '매출')).toMatchObject({ a: 400, b: 200, d: 200, p: 1 });
  });
  it('방문 기록이 없으면 0명이 아니라 비교 없음', () => {
    const R = BR.cmpDiff('home', X('2026-12-19'), X('2026-12-17'));
    expect(by(R, '방문자')).toMatchObject({ a: 40, b: null, d: null });
    expect(by(R, '구매율').d).toBe(null);
  });
  it('카테고리·브랜드 = 판매 수량과 판매가', () => {
    const R = BR.cmpDiff('brand', X('2026-12-19'), X('2026-12-18'));
    expect(R.rows.map((r) => [r.k, r.d])).toEqual([
      ['판매 수량', 2],
      ['매출', 200],
    ]);
  });
});

describe('시간대 할인 포함 금액 (원제님 2026-12-29)', () => {
  const old = { sales: 9000, gross: 10000, hours: { 11: [6000, 2], 12: [3000, 1] } },
    now = { sales: 9000, gross: 12000, hours: { 11: [6000, 2, 6000], 13: [3000, 1, 6000] } };
  it('저장된 값이 있으면 그대로 · 없는 예전 기록은 그날 할인율로 어림', () => {
    expect(BR.dayHours(now)[13]).toEqual([3000, 1, 6000]);
    expect(BR.dayHours(old)).toEqual({ 11: [6000, 2, 6667], 12: [3000, 1, 3333] });
    expect([BR.hoursEst(old), BR.hoursEst(now), BR.hoursEst(undefined)]).toEqual([true, false, false]);
    /* 할인이 없던 날은 어림이 아니에요 */
    expect(BR.hoursEst({ sales: 100, gross: 100, hours: { 11: [100, 1] } })).toBe(false);
    expect(BR.dayHours(undefined)).toEqual({});
  });
  it('통합(상회 + 이츠)도 시간대 합계 = 할인 포함 매출', () => {
    const m = BR.mergeDay(old, now, (p) => p);
    expect(m.hours[11]).toEqual([12000, 4, 12667]);
    expect(Object.values(m.hours).reduce((a, h) => a + h[2], 0)).toBe(m.gross);
    expect(BR.hoursEst(m)).toBe(true);
  });
});

describe('날짜 × 브랜드 표 (일별 성과표 · 원제님 2026-12-29)', () => {
  const pos = {
    '2026-12-01': {
      sales: 9001 /* 반올림 1원 */,
      gross: 10000,
      prods: { 컵: [5000, 1, '리빙', 6000], 비누: [4000, 2, '뷰티', 4000] },
    },
    '2026-12-02': { sales: 0, gross: 6000, prods: { 컵: [0, 1, '리빙', 6000], 빈칸: [0, 0, '리빙', 0] } },
    /* 상품 줄에 없는 매출 700원이 있는 날 */
    '2026-12-04': { sales: 6700, gross: 6000, prods: { 접시: [6000, 1, '리빙', 6000] } },
  };
  const BM = { 컵: '가', 접시: '가', 비누: '나' };
  const M = BR.dayMatrix(
    BR.datesIn('2026-12-01', '2026-12-04'),
    pos,
    (p) => p,
    (n) => BM[n] || '?',
    '나머지',
  );
  it('기록이 있는 날만 · 같은 브랜드는 하루에 하나로', () => {
    expect(M.ds).toEqual(['2026-12-01', '2026-12-02', '2026-12-04']);
    expect(M.rows.map((r) => r.k)).toEqual(['가', '나', '나머지']);
    expect(M.rows[0].t).toEqual([11001, 3, 18000]);
    /* 전액 할인으로 나간 날 = 0원 칸 · 안 팔린 날 = 칸 없음 */
    expect(M.rows[0].d['2026-12-02']).toEqual([0, 1, 6000]);
    expect(M.rows[1].d['2026-12-02']).toBeUndefined();
  });
  it('날짜별 합계 = 그날 매출 · 전체 = 기간 매출 · 브랜드 합계는 brAgg 와 같음', () => {
    M.ds.forEach((d) => {
      expect(M.tot[d][0]).toBe(pos[d].sales);
      expect(M.rows.reduce((a, r) => a + (r.d[d] || [0])[0], 0)).toBe(pos[d].sales);
    });
    expect(M.sum[0]).toBe(15701);
    /* 할인 포함도 똑같이 맞아요 */
    M.ds.forEach((d) => expect(M.rows.reduce((a, r) => a + (r.d[d] || [0, 0, 0])[2], 0)).toBe(pos[d].gross));
    expect(M.sum[2]).toBe(22000);
    const T = BR.aggDays(M.ds, pos, {}, '2026-12-20', { prods: (p) => p }),
      A = BR.brAgg(T, BM, (n) => n, '?');
    M.rows.filter((r) => A[r.k]).forEach((r) => expect(r.t.slice(1)).toEqual([A[r.k].q, A[r.k].s]));
  });
});
