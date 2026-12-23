import { describe, it, expect } from 'vitest';
import { vmdCalc, perfOf, guessZone, locOf, wonK, pct, DISP } from '../functions/vmdrules.js';
import { addDay } from '../functions/calrules.js';
import * as P from '../functions/vmdmaprules.js';

/* VMD 계산 (web/src/vmd.js 화면이 그대로 씀) — 오늘 = 2026-12-20, 상품 한 개 1,000원, 매장 다른 매출은 하루 10만 원 고정 */
const T = '2026-12-20';
const day = (n) => addDay(T, n);
const nn = (s) =>
  String(s || '')
    .replace(/\s+/g, '')
    .toLowerCase();
const CFG = {
  zones: { '1F': ['Z1', 'Z2', 'Z3'], '2F': [] },
  ex: { c: [], m: [], n: [] },
  rule: { cool: 14, newd: 14, down: -0.4, up: 0.5, over: 60, daily: 5 },
};
/* brands: 브랜드 이름들 · qty(브랜드, 며칠 전(음수)) = 그날 판매 수량 · stock{브랜드: 재고} · cats{브랜드: 카테고리}(기본 잡화)
   np = 브랜드마다 상품 수(기본 1) — 그날 수량을 상품마다 1개씩 나눠 팔아서 판매 건수 = min(수량, np) (DP 판정은 건수로) */
function mk({ brands, qty, logs = [], stock = {}, cfg = CFG, cats = {}, map, place, np = 1 }) {
  const items = [];
  brands.forEach((b) => {
    for (let i = 0; i < np; i++) {
      const n = b + ' 상품' + (i ? i + 1 : '');
      items.push({ n, nn: nn(n), br: b, c: cats[b] || '잡화', m: true, q: i ? 0 : (stock[b] ?? 99), p: 1000, i });
    }
  });
  const sd = {};
  for (let o = -90; o <= -1; o++) {
    const p = {};
    let t = 100000;
    items.forEach((it) => {
      const Q = qty(it.br, o) || 0,
        q = Math.floor(Q / np) + (it.i < Q % np ? 1 : 0);
      if (q) {
        p[it.nn] = [q * 1000, q, it.c];
        t += q * 1000;
      }
    });
    sd[day(o)] = { t, p };
  }
  return vmdCalc({ cfg, items, sd, logs, today: T, nn, map, place });
}
const B10 = Array.from({ length: 11 }, (_, i) => 'B' + i);

describe('VMD 계산', () => {
  it('데이터가 없으면 계산하지 않음', () => {
    expect(vmdCalc({ cfg: CFG, items: [], sd: {}, logs: [], today: T, nn }).ok).toBe(false);
    expect(vmdCalc({ cfg: CFG, items: [{ br: 'A', nn: 'a' }], sd: null, logs: [], today: T, nn }).ok).toBe(false);
  });

  it('판매 등급 ABC = 같은 카테고리 안 최근 30일 수량 상위 20% · 다음 30% · 나머지, 안 팔린 브랜드는 등급 없음', () => {
    const R = mk({ brands: B10, qty: (b) => 10 - +b.slice(1) });
    const g = B10.map((b) => R.brands[b].grade || '-').join('');
    expect(g).toBe('AABBBCCCCC-');
    expect(R.brands.B0.r30).toBe(10 * 30 * 1000);
    expect(R.brands.B0.q30).toBe(300);
  });

  it('VMD 제외(제조사·카테고리·상품)는 계산에서 빠짐', () => {
    const R = mk({ brands: B10, qty: () => 1, cfg: { ...CFG, ex: { c: [], m: ['B3'], n: ['B4 상품'] } } });
    expect(R.brands.B3).toBeUndefined();
    expect(R.brands.B4).toBeUndefined();
    expect(R.brands.B5).toBeDefined();
    const R2 = mk({ brands: B10, qty: () => 1, cfg: { ...CFG, ex: { c: ['잡화'], m: [], n: [] } } });
    expect(Object.keys(R2.brands).length).toBe(0);
  });

  it('추세 = 최근 7일 vs 8~35일 전 하루 수량 (같은 카테고리 다른 브랜드 흐름 보정) → 급락·급증 할 일', () => {
    const R = mk({
      brands: ['내림', '오름', '보통'],
      qty: (b, o) => (b === '내림' ? (o >= -7 ? 1 : 4) : b === '오름' ? (o >= -7 ? 4 : 1) : 2),
    });
    expect(R.brands.내림.rel).toBeLessThan(-0.7);
    expect(R.brands.오름.rel).toBeGreaterThan(2.5);
    expect(Math.abs(R.brands.보통.rel)).toBeLessThan(0.05);
    const k = (b) => R.todo.filter((x) => x.b === b).map((x) => x.k);
    expect(k('내림')).toContain('down');
    expect(R.todo.find((x) => x.b === '내림').t).toBe('판매 급락 · 같은 자리에서 진열 손보기');
    expect(k('오름')).toContain('up');
    expect(k('보통')).toEqual([]);
  });

  it('급락인데 28일 안에 진열을 손봤으면 2차 = 자리 옮기기', () => {
    const R = mk({
      brands: ['내림'],
      qty: (b, o) => (o >= -7 ? 1 : 4),
      logs: [{ id: 'a', brand: '내림', date: day(-20), v: 2, to: { fl: '1F', z: 'Z1' }, rs: ['진열 손봄'] }],
    });
    expect(R.todo[0].t).toBe('판매 급락 · 자리 옮기기 (2차)');
  });

  it('DP 한 지 14일 안(쉬는 중)이면 재고 말고는 할 일을 안 냄', () => {
    const R = mk({
      brands: ['내림'],
      qty: (b, o) => (o >= -7 ? 1 : 4),
      logs: [{ id: 'a', brand: '내림', date: day(-5), v: 2, to: { fl: '1F', z: 'Z1' }, rs: [] }],
    });
    expect(R.brands.내림.cool).toBe(true);
    expect(R.todo).toEqual([]);
  });

  it('재고: 잘 팔리는 브랜드가 3일 안에 떨어지면 맨 먼저 · 안 팔리는 재고는 재고 과다', () => {
    const R = mk({
      brands: B10.concat(['남음']),
      qty: (b) => (b === '남음' ? 0 : 10 - +b.slice(1)),
      stock: { B0: 0, 남음: 50 },
    });
    expect(R.todo[0]).toMatchObject({ k: 'stock', b: 'B0', t: '품절 · 보충·발주 먼저' });
    expect(R.todo.find((x) => x.b === '남음').k).toBe('over');
    expect(R.brands.남음.sdays).toBe(Infinity);
  });

  it('신상 = 이전 4주 판매 없이 최근 7일에 팔림 → 노출', () => {
    const R = mk({ brands: ['새것', '예전'], qty: (b, o) => (b === '예전' ? 2 : o >= -7 ? 2 : 0) });
    expect(R.brands.새것.isNew).toBe(true);
    expect(R.brands.예전.isNew).toBe(false);
    expect(R.todo.find((x) => x.b === '새것').k).toBe('new');
  });
});

describe('DP 전후 14일 성과', () => {
  const run = (d0, before, after) =>
    mk({
      brands: ['P', '다른'],
      qty: (b, o) => (b === '다른' ? 3 : o < d0 ? before : o > d0 ? after : 0),
      logs: [{ id: 'p', brand: 'P', date: day(d0), v: 2, to: { fl: '1F', z: 'Z1' }, rs: [] }],
      np: 10,
    }).perf.p;

  it('하루 판매 건수가 두 배가 되면 +100% · 오름', () => {
    const p = run(-20, 2, 4);
    expect(p.fin).toBe(true);
    expect(p.st).toBe('up');
    expect(p.rel).toBeCloseTo(1, 6);
    expect(p.bq).toBe(28);
    expect(p.aq).toBe(56);
    expect(p.bn).toBe(28);
    expect(p.an).toBe(56);
  });
  it('그대로면 보합 · 반으로 줄면 내림 · 판매가 적으면 반으로 줄어도 내림 경향', () => {
    expect(run(-20, 2, 2).st).toBe('flat');
    expect(run(-20, 4, 2).st).toBe('down');
    expect(run(-20, 2, 1).st).toBe('downish');
  });
  it('대량 구매 = 1건: 상품 하나가 하루 10개씩 팔려도 하루 1건이라 두 배 수량이 효과로 안 잡힘', () => {
    const p = mk({
      brands: ['P', '다른'],
      qty: (b, o) => (b === '다른' ? 3 : o < -20 ? 5 : o > -20 ? 10 : 0),
      logs: [{ id: 'p', brand: 'P', date: day(-20), v: 2, to: { fl: '1F', z: 'Z1' }, rs: [] }],
    }).perf.p;
    expect(p.aq).toBe(2 * p.bq);
    expect(p.bn).toBe(14);
    expect(p.an).toBe(14);
    expect(p.st).toBe('flat');
  });
  it('후 14일에 하나도 안 팔림 = 판매 멈춤(품절·종료일 수 있음) → 판정·표에서 빠짐', () => {
    expect(run(-20, 2, 0).st).toBe('gone');
  });
  it('14일이 안 지났으면 기다림 · 전에 안 팔렸으면 신상 · 너무 적으면 판단 보류', () => {
    expect(run(-5, 2, 4).st).toBe('wait');
    expect(run(-20, 0, 4).st).toBe('new');
    const D6 = [day(-23), day(-22), day(-21), day(-19), day(-18), day(-17)];
    const few = perfOf({
      brand: 'P',
      cat: '잡화',
      d0: day(-20),
      days: D6,
      BC: Object.fromEntries(D6.map((d) => [d, { 'P\u0001잡화': [1000, 1, 1] }])),
      BD: {
        [day(-23)]: { P: [1000, 1] },
        [day(-22)]: { P: [1000, 1] },
        [day(-21)]: { P: [1000, 1] },
        [day(-19)]: { P: [1000, 1] },
        [day(-18)]: { P: [1000, 1] },
        [day(-17)]: { P: [1000, 1] },
      },
      CN: Object.fromEntries(D6.map((d) => [d, { 잡화: 1 }])),
      moved: ['P'],
      overlap: false,
      T,
    });
    expect(few.st).toBe('few');
  });
});

describe('구역 효과·등급', () => {
  /* 브랜드 15개를 같은 날 Z1·Z2·Z3 에 5개씩 옮김: Z1 두 배 · Z2 그대로 · Z3 반 */
  const moved = Array.from({ length: 15 }, (_, i) => 'K' + i);
  const brands = moved.concat(['고정']); /* 옮기지 않은 브랜드 = 비교 흐름 */
  const zoneOf = (b) => ['Z1', 'Z2', 'Z3'][Math.floor(+b.slice(1) / 5)];
  const logs = moved.map((b) => ({ id: b, brand: b, date: day(-20), v: 2, to: { fl: '1F', z: zoneOf(b) }, rs: [] }));
  const qty = (b, o) => (b === '고정' ? 10 : o <= -20 ? 2 : zoneOf(b) === 'Z1' ? 4 : zoneOf(b) === 'Z2' ? 2 : 1);

  it('5표 이상인 구역 3곳 → A·B·C (효과 순)', () => {
    const R = mk({ brands, qty, logs, np: 10 });
    const Z = R.zones;
    expect([Z['1F Z1'].grade, Z['1F Z2'].grade, Z['1F Z3'].grade]).toEqual(['A', 'B', 'C']);
    expect(Z['1F Z1'].n).toBe(5);
    expect(Z['1F Z1'].conf).toBe('참고');
    /* 표 무게 = 1 ÷ 오차² = 1 ÷ (배수² × (1/전 건수 + 1/후 건수)): Z1 28·56 · Z2 28·28 · Z3 28·14 */
    const D2 = DISP * DISP,
      w1 = 1 / D2 / (1 / 28 + 1 / 56),
      w2 = 14 / D2,
      w3 = 1 / D2 / (1 / 28 + 1 / 14),
      L2 = Math.log(2),
      M = (5 * w1 * L2 - 5 * w3 * L2) / (5 * (w1 + w2 + w3));
    expect(Math.log(1 + R.zmean)).toBeCloseTo(M, 6);
    /* 당기기 세기 = 무게 중간값(w2) × 3 · 로그 평균 */
    expect(R.K).toBeCloseTo(3 * w2, 6);
    expect(Z['1F Z1'].eff).toBeCloseTo(Math.exp((5 * w1 * L2 + R.K * M) / (5 * w1 + R.K)) - 1, 6);
    expect(R.brands.K0.zg).toBe('A');
  });

  it('이유가 진열 손봄인 이동·같은 구역 안 이동은 표에서 빠짐 → 표가 모자라면 등급 없음', () => {
    const L2 = logs.map((l, i) =>
      i === 0 ? { ...l, rs: ['진열 손봄'] } : i === 1 ? { ...l, from: { fl: '1F', z: 'Z1' } } : l,
    );
    const R = mk({ brands, qty, logs: L2, np: 10 });
    expect(R.skip.why).toBe(1);
    expect(R.skip.same).toBe(1);
    expect(R.zones['1F Z1'].n).toBe(3);
    expect(R.zones['1F Z1'].grade).toBeUndefined();
  });
});

describe('새 기준 (원제님 2026-12-21 · docs/vmd-formulas.md)', () => {
  const one = (d0, qb, qa, extra = {}) =>
    mk({
      brands: ['P', '다른'],
      qty: (b, o) => (b === '다른' ? 3 : o < d0 ? qb(o) : o > d0 ? qa(o) : 0),
      logs: [{ id: 'p', brand: 'P', date: day(d0), v: 2, to: { fl: '1F', z: 'Z1' }, rs: [] }],
      np: 10,
      ...extra,
    });
  it('판매가 적으면 같은 +100% 라도 오차 안 → 오름 경향(참고)', () => {
    const p = one(
      -20,
      (o) => (o % 2 === 0 ? 1 : 0),
      (o) => (o % 2 === 0 ? 2 : 0),
    ).perf.p;
    expect(p.bq).toBe(7);
    expect(p.aq).toBe(14);
    expect(p.rel).toBeCloseTo(1, 6);
    expect(p.e).toBeCloseTo(DISP * Math.sqrt(1 / 7 + 1 / 14), 6);
    expect(p.st).toBe('upish');
    expect(
      one(
        -20,
        () => 2,
        () => 4,
      ).perf.p.st,
    ).toBe('up');
  });
  it('카테고리 전체가 오르면 그만큼 빼요 (다른 카테고리는 상관없음)', () => {
    const R = mk({
      brands: ['P', '뷰티2', '식품'],
      cats: { P: '뷰티', 뷰티2: '뷰티', 식품: '식품' },
      qty: (b, o) => (b === '식품' ? 3 : o < -20 ? 3 : o > -20 ? 6 : 0),
      logs: [{ id: 'p', brand: 'P', date: day(-20), v: 2, to: { fl: '1F', z: 'Z1' }, rs: [] }],
      np: 10,
    });
    expect(R.perf.p.fb).toBe(false);
    expect(R.perf.p.rel).toBeCloseTo(0, 6);
    expect(R.perf.p.st).toBe('flat');
  });
  it('같은 카테고리 비교 건수가 30건 미만이면 보정 없이 (매장 전체 흐름 안 씀 · fb 표시)', () => {
    const R = mk({
      brands: ['P', '식품'],
      cats: { P: '뷰티', 식품: '식품' },
      qty: (b, o) => (b === '식품' ? (o > -20 ? 9 : 3) : o < -20 ? 2 : o > -20 ? 4 : 0),
      logs: [{ id: 'p', brand: 'P', date: day(-20), v: 2, to: { fl: '1F', z: 'Z1' }, rs: [] }],
      np: 10,
    });
    expect(R.perf.p.fb).toBe(true);
    expect(R.perf.p.rel).toBeCloseTo(1, 6);
    expect(R.brands.P.fb).toBe(true);
  });
  it('팔린 브랜드가 5개 미만인 카테고리는 매장 전체 수량 순위로 등급', () => {
    const R = mk({
      brands: B10.concat(['작은1', '작은2']),
      cats: { 작은1: '작은', 작은2: '작은' },
      qty: (b) => (b === '작은1' ? 20 : b === '작은2' ? 1 : 10 - +b.slice(1)),
    });
    expect(R.brands.작은1.gs).toBe('all');
    expect(R.brands.작은1.grade).toBe('A');
    expect(R.brands.작은2.grade).toBe('C');
    expect(R.brands.B0.gs).toBe('cat');
    expect(R.brands.B0.grade).toBe('A');
  });
  it('신상 = 처음 팔린 날이 신상 기간(설정) 안', () => {
    const q = (b, o) => (b === '예전' ? 2 : o >= -10 ? 2 : 0);
    expect(mk({ brands: ['새것', '예전'], qty: q }).brands.새것.isNew).toBe(true);
    const c7 = { ...CFG, rule: { ...CFG.rule, newd: 7 } };
    expect(mk({ brands: ['새것', '예전'], qty: q, cfg: c7 }).brands.새것.isNew).toBe(false);
  });
  it('재고 보충 기준 일수는 설정(stk)', () => {
    const base = { brands: B10, qty: (b) => 10 - +b.slice(1), stock: { B0: 40 } };
    expect(mk(base).todo.some((x) => x.k === 'stock' && x.b === 'B0')).toBe(false);
    const c5 = { ...CFG, rule: { ...CFG.rule, stk: 5 } };
    expect(mk({ ...base, cfg: c5 }).todo.some((x) => x.k === 'stock' && x.b === 'B0')).toBe(true);
  });
});

describe('작은 도우미', () => {
  it('예전 기록(v1) 글 위치 → 구역', () => {
    expect(guessZone('2F', '향수 앞')).toEqual({ fl: '2F', z: '프레그런스' });
    expect(guessZone('1F 어딘가', '')).toEqual({ fl: '1F', z: '' });
    expect(guessZone('', '')).toBe(null);
    expect(locOf({ out: true, to: { fl: '1F', z: 'Z1' } })).toBe(null);
    expect(locOf({ v: 2, to: { fl: '1F', z: 'Z1' } })).toEqual({ fl: '1F', z: 'Z1' });
  });
  it('금액·퍼센트 글', () => {
    expect(wonK(123456)).toBe('12.3만원');
    expect(wonK(9500)).toBe('9,500원');
    expect(pct(0.153)).toBe('+15%');
    expect(pct(-0.4)).toBe('-40%');
  });
});

describe('지도 연결 (3단계 · 원제님 2026-12-21)', () => {
  /* 1F: 진열대 a(카테고리 잡화, 블록 a1 LED·눈높이 / a2 일반·아래 / a3 적재) · b(공용, b1) · c(공용, c1) · d(뷰티, d1) */
  function map() {
    const m = P.emptyMap();
    P.addFx(m, '1F', { x: 0, y: 0, w: 2, h: 1 }, { name: '벽', cats: ['잡화'] }, 'a');
    P.addFx(m, '1F', { x: 3, y: 0, w: 2, h: 1 }, { kind: 'pub' }, 'b');
    P.addFx(m, '1F', { x: 6, y: 0, w: 2, h: 1 }, { kind: 'pub' }, 'c');
    P.addFx(m, '1F', { x: 9, y: 0, w: 2, h: 1 }, { cats: ['뷰티'] }, 'd');
    const fa = m.fl['1F'].fx[0].faces[0];
    fa.eye = [1];
    P.addBlock(m, 'a', 'f', { x: 0, y: 1, w: 2, h: 1 }, 'led', 'a1');
    P.addBlock(m, 'a', 'f', { x: 0, y: 3, w: 2, h: 1 }, 'n', 'a2');
    P.addBlock(m, 'a', 'f', { x: 0, y: 4, w: 2, h: 1 }, 'st', 'a3');
    P.addBlock(m, 'b', 'f', { x: 0, y: 0, w: 2, h: 1 }, 'n', 'b1');
    P.addBlock(m, 'c', 'f', { x: 0, y: 0, w: 2, h: 1 }, 'n', 'c1');
    P.addBlock(m, 'd', 'f', { x: 0, y: 0, w: 2, h: 1 }, 'n', 'd1');
    return m;
  }
  it('사본 = 진열대·LED·가장 좋은 높이 (적재는 뺌) · 옮기면 적재는 남음', () => {
    const m = map();
    const s = P.snapOf(m, ['a2', 'a1', 'a3']);
    expect([s.fx, s.t, s.h, s.bl]).toEqual(['a', 'led', 'eye', ['a2', 'a1']]);
    expect(P.snapOf(m, ['a3'])).toBe(null);
    const pl = { m: { X: ['a2', 'a3'] } };
    expect(P.moveBrand(m, pl, 'X', ['b1'])).toEqual({ X: ['a3', 'b1'] });
    expect(P.moveBrand(m, pl, 'X', ['b1'], true)).toEqual({ X: ['a3', 'a2', 'b1'] });
    expect(P.moveBrand(m, { m: { Y: ['b1'] } }, 'Y', [])).toEqual({});
  });
  it('지도가 있으면 v3 기록만 진열대 표 · 예전 구역은 따로 · 자리 효과(LED·높이)', () => {
    const m = map();
    const moved = Array.from({ length: 10 }, (_, i) => 'K' + i);
    const brands = moved.concat(['고정', '예전']);
    const to = (b) => (+b.slice(1) < 5 ? P.snapOf(m, ['b1']) : P.snapOf(m, ['c1']));
    const logs = moved
      .map((b) => ({ id: b, brand: b, date: day(-20), v: 3, to: to(b), rs: [] }))
      .concat([{ id: 'old', brand: '예전', date: day(-60), v: 2, to: { fl: '1F', z: 'Z1' }, rs: [] }]);
    const qty = (b, o) => (b === '고정' || b === '예전' ? 10 : o <= -20 ? 2 : +b.slice(1) < 5 ? 4 : 2);
    const R = mk({ brands, qty, logs, map: m, place: { m: { K0: ['b1', 'a3'] } }, np: 10 });
    expect(R.hasMap).toBe(true);
    expect(R.zones['fx:b'].n).toBe(5);
    expect(R.zones['fx:c'].n).toBe(5);
    expect(R.zones['1F Z1']).toBeUndefined();
    expect(R.ozones['1F Z1']).toBeDefined();
    expect(R.zones['fx:b'].eff).toBeGreaterThan(R.zones['fx:c'].eff);
    expect(R.pos[''].n.n).toBe(10);
    expect(R.pos[''].led).toBeUndefined();
    expect(R.brands.K0.loc.fx).toBe('b');
    expect(R.brands.K0.st).toEqual(['1-3']);
    /* 같은 진열대 안에서 일반 → LED 로 옮기면 진열대 표에선 빠지고 자리 효과로만 */
    const L3 = logs.map((l) => (l.id === 'K0' ? { ...l, from: P.snapOf(m, ['b1']), to: P.snapOf(m, ['b1']) } : l));
    const R2 = mk({ brands, qty, logs: L3, map: m, np: 10 });
    expect(R2.skip.same).toBe(1);
    expect(R2.zones['fx:b'].n).toBe(4);
    const L4 = logs.map((l) =>
      l.id === 'K0' ? { ...l, from: { ...P.snapOf(m, ['b1']), t: 'led' }, to: P.snapOf(m, ['b1']) } : l,
    );
    const R3 = mk({ brands, qty, logs: L4, map: m, np: 10 });
    expect(R3.skip.same).toBe(1);
    expect(R3.zones['fx:b'].n).toBe(4);
    expect(R3.pos[''].n.n).toBe(10);
  });
  it('같은 진열대 안: 판매 A 가 LED·눈높이 아닌 자리 ↔ 판매 C 가 LED·눈높이 자리 → 자리 바꾸기', () => {
    const m = map();
    const qty = (b, o) => (o > -30 ? { 상: 20, 중1: 8, 중2: 7, 중3: 6, 하: 1 }[b] : 0);
    const R = mk({
      brands: ['상', '중1', '중2', '중3', '하'],
      qty,
      map: m,
      place: { m: { 상: ['a2'], 하: ['a1'] } },
    });
    const x = R.todo.filter((t) => t.k === 'spot')[0];
    expect([x.b, x.b2, x.to, x.toN]).toEqual(['상', '하', 'fx:a', '1F 1 벽']);
  });
  it('옮길 자리 = 그 카테고리 진열대 + 공용 · 시험 진열은 공용 진열대에서만 · 재고 보충에 적재 위치', () => {
    const m = map();
    const qty = (b, o) => (o > -30 ? { 상: 20, 중1: 8, 중2: 7, 중3: 6, 하: 1 }[b] : 0);
    const R = mk({
      brands: ['상', '중1', '중2', '중3', '하'],
      qty,
      stock: { 상: 10 },
      map: m,
      place: { m: { 상: ['a1', 'a3'] } },
    });
    const s = R.todo.filter((t) => t.k === 'stock')[0];
    expect(s.t).toContain('적재 1-3 에 있음');
    const t = R.todo.filter((x) => x.k === 'test')[0];
    expect(['fx:b', 'fx:c']).toContain(t.to);
  });
});
