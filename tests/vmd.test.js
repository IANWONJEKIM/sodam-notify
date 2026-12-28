import { describe, it, expect } from 'vitest';
import {
  vmdCalc,
  dayProds,
  guessZone,
  locOf,
  wonK,
  pct,
  qty1,
  per10,
  dpEvents,
  dpTxt,
  dpSum,
  dpFind,
} from '../functions/vmdrules.js';
import { addDay } from '../functions/calrules.js';
import * as P from '../functions/vmdmaprules.js';

/* VMD 계산 (화면·주간 알림이 그대로 씀) — 오늘 = 2026-12-20, 상품 한 개 1,000원 */
const T = '2026-12-20';
const day = (n) => addDay(T, n);
const nn = (s) =>
  String(s || '')
    .replace(/\s+/g, '')
    .toLowerCase();
const CFG = { ex: { c: [], m: [], n: [] }, rule: { cool: 14, newd: 14, daily: 5 } };
/* qty(브랜드, 며칠 전(음수)) = 그날 판매 수량 · np = 브랜드마다 상품 수 (수량을 상품마다 1개씩 나눠 팔아 건수 = min(수량, np)) */
function mk({ brands, qty, logs = [], cfg = CFG, cats = {}, np = 1, stock = 99, ...rest }) {
  const items = [];
  brands.forEach((b) => {
    for (let i = 0; i < np; i++) {
      const n = b + ' 상품' + (i ? i + 1 : '');
      items.push({ n, nn: nn(n), br: b, c: cats[b] || '잡화', m: true, q: i ? 0 : stock, p: 1000, i });
    }
  });
  const sd = {};
  for (let o = -120; o <= -1; o++) {
    const p = {};
    items.forEach((it) => {
      const Q = qty(it.br, o) || 0,
        q = Math.floor(Q / np) + (it.i < Q % np ? 1 : 0);
      if (q) p[it.nn] = [q * 1000, q];
    });
    sd[day(o)] = { t: 100000, p };
  }
  return vmdCalc({ cfg, items, sd, logs, today: T, nn, ...rest });
}
const B10 = Array.from({ length: 11 }, (_, i) => 'B' + i);

describe('브랜드 평소 판매', () => {
  it('데이터가 없으면 계산하지 않음', () => {
    expect(vmdCalc({ cfg: CFG, items: [], sd: {}, logs: [], today: T, nn }).ok).toBe(false);
    expect(vmdCalc({ cfg: CFG, items: [{ br: 'A', nn: 'a' }], sd: null, logs: [], today: T, nn }).ok).toBe(false);
  });
  it('최근 30일 하루 평균 (건수·수량·금액) · 상품별 · 재고 일수', () => {
    const b = mk({ brands: ['가'], qty: () => 4, np: 2, stock: 40 }).brands.가;
    expect([b.nd, b.qd, b.rd]).toEqual([2, 4, 4000]);
    expect(b.sdays).toBe(10);
    expect(b.prods.map((p) => [p.n, p.c, p.q])).toEqual([
      ['가 상품', 30, 60],
      ['가 상품2', 30, 60],
    ]);
  });
  it('대량 구매 = 1건', () => {
    const b = mk({ brands: ['가'], qty: (x, o) => (o === -3 ? 50 : 0) }).brands.가;
    expect([b.n30, b.q30]).toEqual([1, 50]);
  });
  it('판매 등급 ABC = 같은 카테고리 안 건수 상위 20% · 다음 30% · 나머지, 안 팔린 브랜드는 등급 없음', () => {
    const R = mk({ brands: B10, qty: (b) => 10 - +b.slice(1), np: 10 });
    expect(B10.map((b) => R.brands[b].grade || '-').join('')).toBe('AABBBCCCCC-');
  });
  it('팔린 브랜드가 5개 미만인 카테고리는 매장 전체 순위로', () => {
    const cats = { X: '꽃', Y: '꽃' };
    const R = mk({ brands: B10.concat(['X', 'Y']), qty: (b) => (b === 'X' ? 2 : b === 'Y' ? 1 : 9), np: 9, cats });
    expect([R.brands.X.grade, R.brands.Y.grade]).toEqual(['C', 'C']);
  });
  it('VMD 제외(브랜드·카테고리·상품)는 계산에서 빠짐', () => {
    const R = mk({ brands: B10, qty: () => 1, cfg: { ...CFG, ex: { c: [], m: ['B3'], n: ['B4 상품'] } } });
    expect([R.brands.B3, R.brands.B4]).toEqual([undefined, undefined]);
    expect(R.brands.B5).toBeDefined();
    const R2 = mk({ brands: B10, qty: () => 1, cfg: { ...CFG, ex: { c: ['잡화'], m: [], n: [] } } });
    expect(Object.keys(R2.brands).length).toBe(0);
  });
  it('하루 매출 문서 → 옛 이름은 지금 이름으로 합침', () => {
    expect(dayProds({ sales: 9, prods: { '옛 것': [1, 2], '새 것': [3, 4] } }, { 옛것: '새것' }, nn)).toEqual({
      t: 9,
      p: { 새것: [4, 6] },
    });
  });
});

describe('DP 전/후 (판정 없이 숫자만)', () => {
  const run = (d0, before, after, other = () => 3) =>
    mk({
      brands: ['P', '다른'],
      qty: (b, o) => (b === '다른' ? other(o) : o < d0 ? before : o > d0 ? after : 9),
      logs: [{ id: 'p', brand: 'P', date: day(d0), v: 2, rs: [] }],
      np: 10,
    }).perf.p;
  it('전 14일·후 14일 하루 건수, DP 당일은 안 셈', () => {
    const p = run(-20, 2, 4);
    expect([p.nb, p.na, p.bn, p.an, p.fin]).toEqual([14, 14, 28, 56, true]);
    expect(p.rel).toBeCloseTo(1, 6);
    expect(p.st).toBeUndefined();
  });
  it('같은 카테고리 다른 브랜드들의 변화는 따로 보여 줌 (이 브랜드는 뺌)', () => {
    const p = run(-20, 2, 2, (o) => (o < -20 ? 4 : 6));
    expect(p.rel).toBeCloseTo(0, 6);
    expect(p.cf).toBeCloseTo(0.5, 6);
    expect(run(-20, 2, 2, () => 1).cf).toBe(null);
  });
  it('14일이 안 지났으면 쌓이는 중 · 전에 안 팔렸으면 변화 없음 · 10건 미만은 적음', () => {
    const p = run(-5, 2, 4);
    expect([p.fin, p.dn, p.na]).toEqual([false, 5, 4]);
    expect(run(-20, 0, 4).rel).toBe(null);
    expect(run(-20, 0, 0).few).toBe(true);
    expect(run(0, 2, 2).rel).toBe(null);
  });
});

describe('자리 지키기', () => {
  it('처음 팔린 지 14일 안 · 옮긴 지 14일 안 → 그날까지 그대로', () => {
    const R = mk({
      brands: ['새것', '옮김', '오래'],
      qty: (b, o) => (b === '새것' ? (o >= -5 ? 2 : 0) : 2),
      logs: [
        { id: 'a', brand: '옮김', date: day(-3), v: 2 },
        { id: 'b', brand: '오래', date: day(-14), v: 2 },
      ],
    });
    expect(R.brands.새것.keep).toEqual({ until: day(9), why: 'new', d: day(-5) });
    expect(R.brands.옮김.keep).toEqual({ until: day(11), why: 'moved', d: day(-3) });
    expect(R.brands.오래.keep).toBeUndefined();
    expect(R.keep).toEqual(['새것', '옮김']);
  });
});

/* 1F: a(카테고리 잡화) · b(공용) · c(카테고리 잡화) · d(뷰티) */
function map() {
  const m = P.emptyMap();
  P.addFx(m, '1F', { x: 0, y: 0, w: 2, h: 1 }, { no: 'A' }, 'a');
  P.addFx(m, '1F', { x: 3, y: 0, w: 2, h: 1 }, { no: 'B' }, 'b');
  P.addFx(m, '1F', { x: 6, y: 0, w: 2, h: 1 }, { no: 'C' }, 'c');
  P.addFx(m, '1F', { x: 9, y: 0, w: 2, h: 1 }, { no: 'D' }, 'd');
  m.fl['1F'].fx[0].faces[0].eye = [1];
  P.addBlock(m, 'a', 'f', { x: 0, y: 1, w: 2, h: 1 }, 'led', 'a1', '1');
  P.addBlock(m, 'a', 'f', { x: 0, y: 3, w: 2, h: 1 }, 'n', 'a2', '2');
  P.addBlock(m, 'a', 'f', { x: 0, y: 4, w: 2, h: 1 }, 'st', 'a3', '3');
  P.addBlock(m, 'b', 'f', { x: 0, y: 0, w: 2, h: 1 }, 'n', 'b1', '1');
  P.addBlock(m, 'c', 'f', { x: 0, y: 0, w: 2, h: 1 }, 'n', 'c1', '1');
  P.addBlock(m, 'd', 'f', { x: 0, y: 0, w: 2, h: 1 }, 'n', 'd1', '1');
  return m;
}
/* 며칠 치 하루 배치 at(며칠 전) = {브랜드: [구역]} */
const snaps = (from, to, at) => {
  const o = {};
  for (let d = from; d <= to; d++)
    o[day(d)] = { b: at(d), fx: { a: { fl: '1F', name: 'A 구역' }, z: { fl: '2F', name: '옛것' } } };
  return o;
};

describe('하루 배치 기록', () => {
  it('한 장 = 브랜드마다 구역 (적재는 뺌) · LED·눈높이 있는 구역 · 배치가 없으면 null', () => {
    const s = P.daySnap(map(), { m: { X: ['a1', 'a2', 'b1'], Y: ['a3'] } });
    expect(s.b).toEqual({ X: ['a', 'b'] });
    expect(s.fx.a).toMatchObject({ fl: '1F', name: 'A 구역', led: true, eye: true });
    expect(s.fx.c.led).toBe(false);
    expect(P.daySnap(map(), { m: {} })).toBe(null);
    expect(P.daySnap(P.emptyMap(), undefined)).toBe(null);
  });
  it('남길 날: 밤 11시 50분부터 오늘 · 자정 뒤 30분까지 어제 · 깨진 날은 건너뜀', () => {
    expect(P.snapDay('2026-12-23', 1429, '2026-12-22')).toBe('');
    expect(P.snapDay('2026-12-23', 1430, '2026-12-22')).toBe('2026-12-23');
    expect(P.snapDay('2026-12-24', 10, '2026-12-23')).toBe('2026-12-23');
    expect(P.snapDay('2026-12-24', 30, '2026-12-23')).toBe('');
    expect(P.snapsOf([{ d: { x: '{"b":{}}', y: '{' } }, undefined])).toEqual({ x: { b: {} } });
  });
});

describe('자리별 판매', () => {
  /* a = 하루 4·3·3·2건 (평균 3), c = 모두 1건, d = 뷰티만 */
  const at = {
    가: ['a'],
    나: ['a'],
    다: ['a'],
    라: ['a'],
    마: ['c'],
    바: ['c'],
    사: ['c'],
    아: ['c'],
    뷰: ['d'],
    뷰2: ['d'],
  };
  const Q = { 가: 4, 나: 3, 다: 3, 라: 2, 뷰: 5, 뷰2: 5 };
  const spots = (qty) =>
    mk({
      brands: Object.keys(at),
      cats: { 뷰: '뷰티', 뷰2: '뷰티' },
      qty,
      np: 20,
      map: map(),
      place: { m: { 가: ['a1', 'a3'], 나: ['a2'], 마: ['c1'] } },
      snaps: snaps(-20, -1, () => at),
    });
  it('판매 밀도 = 브랜드 하나당 하루 건수 · 비교 = 같은 카테고리의 다른 자리', () => {
    const R = spots((b) => Q[b] || 1);
    expect(R.nrec).toBe(20);
    expect([R.fx.a.nd, R.fx.a.days, R.fx.a.nb, R.fx.a.rel, R.fx.a.lv]).toEqual([3, 20, 4, 2, 'hi']);
    expect(R.fx.c.rel).toBeCloseTo(1 / 3 - 1, 6);
    expect(R.fx.c.lv).toBe('lo');
    /* 뷰티는 다른 자리가 없어서 비교 안 함 (카테고리마다 원래 팔리는 양이 다름) */
    expect([R.fx.d.nd, R.fx.d.rel, R.fx.d.lv]).toEqual([5, null, '']);
    expect(R.brands.가.st).toEqual(['A-3']);
    expect(R.fx.a.now.sort()).toEqual(['가', '나']);
  });
  it('한 브랜드가 혼자 끌어올린 차이는 우연일 수 있음 → 잘 팔리는 자리라고 안 함', () => {
    const R = spots((b) => (b === '가' ? 9 : 1));
    expect(R.fx.a.rel).toBe(2);
    expect([R.fx.a.enough, R.fx.a.sure, R.fx.a.lv]).toEqual([true, false, 'mid']);
  });
  it('기록이 14일이 안 되면 잘 팔리는·덜 팔리는 자리라고 안 함', () => {
    const R = mk({
      brands: ['가', '나', '다', '라'],
      qty: (b) => (b === '가' || b === '나' ? 4 : 1),
      np: 10,
      map: map(),
      place: { m: {} },
      snaps: snaps(-10, -1, () => ({ 가: ['a'], 나: ['a'], 다: ['c'], 라: ['c'] })),
    });
    expect([R.fx.a.lv, R.fx.a.days]).toEqual(['', 10]);
  });
  it('지나온 자리: 옮긴 날은 안 셈 · 같은 브랜드끼리 비교', () => {
    const R = mk({
      brands: ['가'],
      qty: (b, o) => (o < -10 ? 2 : o > -10 ? 4 : 9),
      np: 10,
      map: map(),
      place: { m: {} },
      snaps: snaps(-20, -1, (d) => ({ 가: [d < -10 ? 'z' : 'a'] })),
    });
    expect(R.brands.가.path.map((x) => [x.name, x.days, x.nd])).toEqual([
      ['2F 옛것', 10, 2],
      ['1F A 구역', 9, 4],
    ]);
    expect(R.fx.a.same).toEqual({ n: 1, rel: 1, sure: false });
  });
  it('하루 배치 전 날은 DP 기록 v3 로 (옮긴 다음 날부터 · 원래 자리도 둠)', () => {
    const m = map();
    const log = { id: 'x', v: 3, brand: '가', date: day(-10), to: P.snapOf(m, ['b1']), from: P.snapOf(m, ['a1']) };
    const go = (l) => mk({ brands: ['가'], qty: () => 1, map: m, place: { m: {} }, logs: [l] }).brands.가.path;
    expect(go(log).map((x) => [x.fx, x.days, x.a])).toEqual([['b', 9, day(-9)]]);
    expect(go({ ...log, keep: true }).map((x) => x.fx)).toEqual(['b', 'a']);
    expect(go({ ...log, to: null, out: true })).toBeUndefined();
  });
});

describe('진열 제안 (생각거리)', () => {
  const brands = ['상', '중1', '중2', '중3', '하'];
  const q = { 상: 9, 중1: 6, 중2: 5, 중3: 5, 하: 1 };
  /* a = 중1·중2·하 , c = 상·중3 : 자리 힘은 qty 로 직접 흉내 */
  const run = (extra) =>
    mk({
      brands,
      qty: (b) => q[b],
      np: 10,
      map: map(),
      place: { m: { 상: ['c1'], 중1: ['a1'], 중2: ['a1'], 중3: ['c1'], 하: ['a2'] } },
      snaps: snaps(-20, -1, () => ({ 상: ['c'], 중3: ['c'], 중1: ['a'], 중2: ['a'], 하: ['a'] })),
      ...extra,
    });
  it('덜 팔리는 자리의 판매 A → 다른 자리는 어떨까요 (잘 팔리는 자리로)', () => {
    /* 두 달 동안 a 가 잘 팔렸고, 요즘 30일은 c 의 상이 가장 잘 팔림 */
    const R = run({
      qty: (b, o) => (o < -30 ? (b === '상' || b === '중3' ? 1 : 10) : { 상: 6, 중1: 5, 중2: 4, 중3: 1, 하: 4 }[b]),
      place: { m: { 상: ['c1'], 중1: ['a1'] } },
      snaps: snaps(-80, -1, () => ({ 상: ['c'], 중3: ['c'], 중1: ['a'], 중2: ['a'], 하: ['a'] })),
    });
    expect([R.fx.a.lv, R.fx.c.lv]).toEqual(['hi', 'lo']);
    const h = R.hints.find((x) => x.k === 'try');
    expect([h.b, h.fx, h.mv]).toEqual(['상', 'c', { b: '상', to: 'a' }]);
    expect(R.hints.every((x) => x.t && x.q && x.key && x.hd)).toBe(true);
  });
  it('잘 팔리는 자리에 판매 C 가 있으면 → 자리 밖 판매 A 를 놓아 볼까요 · 자리 지키는 브랜드는 안 건드림', () => {
    const place = { m: { 하: ['a1'], 중1: ['a1'], 상: ['c1'], 중2: ['c1'], 중3: ['c1'] } };
    const at = (d) =>
      d < -25
        ? { 상: ['a'], 중1: ['a'], 중2: ['c'], 중3: ['c'] }
        : { 하: ['a'], 중1: ['a'], 상: ['c'], 중2: ['c'], 중3: ['c'] };
    const qty = (b, o) => (b === '상' ? (o < -25 ? 10 : 9) : b === '중1' ? 8 : b === '하' ? 1 : 2);
    const base = { qty, place, snaps: snaps(-80, -1, at) };
    const R = run(base);
    expect(R.fx.a.lv).toBe('hi');
    const h = R.hints.find((x) => x.k === 'lift');
    expect([h.b, h.fx, h.mv]).toEqual(['하', 'a', { b: '상', to: 'a' }]);
    const R2 = run({ ...base, logs: [{ id: 'k', brand: '상', date: day(-2), v: 2 }] });
    expect(R2.hints.find((x) => x.k === 'lift').mv).toBe(null);
    const R3 = run({ ...base, logs: [{ id: 'k', brand: '하', date: day(-2), v: 2 }] });
    expect(R3.hints.find((x) => x.k === 'lift')).toBeUndefined();
  });
  it('옮긴 뒤 14~28일, 30% 넘게 달라졌으면 까닭을 물어봄 (10건 미만은 빼고)', () => {
    const go = (d0, before, after) =>
      mk({
        brands: ['P'],
        qty: (b, o) => (o < d0 ? before : after),
        np: 10,
        logs: [{ id: 'p', brand: 'P', date: day(d0), v: 2 }],
      }).hints.filter((h) => h.k === 'after');
    expect(go(-20, 2, 4)[0].t).toContain('전 14일 28건 → 뒤 14일 56건 (+100%)');
    expect(go(-20, 2, 0)[0].q).toContain('품절');
    expect(go(-20, 2, 2)).toEqual([]);
    expect(go(-10, 2, 4)).toEqual([]);
    expect(go(-40, 2, 4)).toEqual([]);
  });
  it('같은 자리에 60일 넘게 → 다른 자리에서 비교해 볼까요', () => {
    const one = (from) =>
      mk({
        brands: ['P'],
        qty: () => 2,
        np: 10,
        map: map(),
        place: { m: { P: ['a1'] } },
        snaps: snaps(from, -1, () => ({ P: ['a'] })),
      }).hints.map((h) => h.k);
    expect(one(-70)).toEqual(['long']);
    expect(one(-40)).toEqual([]);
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
  it('금액·퍼센트·하루 평균 글', () => {
    expect(wonK(123456)).toBe('12.3만원');
    expect(wonK(9500)).toBe('9,500원');
    expect([pct(0.153), pct(-0.4)]).toEqual(['+15%', '-40%']);
    expect(per10(0.08)).toBe('10일에 0.8건');
    expect([qty1(0.234), qty1(2.34), qty1(0)]).toEqual(['0.23', '2.3', '0']);
  });
  it('사본 = 구역·LED·가장 좋은 높이 (적재는 뺌)', () => {
    const m = map();
    const s = P.snapOf(m, ['a2', 'a1', 'a3']);
    expect([s.fx, s.t, s.h, s.bl]).toEqual(['a', 'led', 'eye', ['a2', 'a1']]);
    expect(P.snapOf(m, ['a3'])).toBe(null);
  });
});

/* 원제님 2026-12-28: DP 기록은 위치 기준 · 한 브랜드가 여러 군데에 나뉘어 있을 수 있음 */
describe('위치 기준 DP 기록 (v4)', () => {
  const m = map();
  const loc = P.snapOf(m, ['a1']);
  const pl = (...ids) => ids.map((fx) => ({ fx, fl: '1F', name: fx }));
  const log = (d, ch, o) => ({ id: 'L', v: 4, date: day(d), at: 1, loc, ch, ...o });
  it('배치: 고른 블록에서만 바뀌고 같은 브랜드의 다른 위치·적재는 그대로', () => {
    const p = { m: { 가: ['a1', 'b1', 'a3'], 나: ['c1', 'd1'], 다: ['a1'], 라: ['a1'] } };
    const M = P.dpPlace(
      p,
      ['a1'],
      [
        { b: '가', k: 'out', to: null },
        { b: '나', k: 'in', fr: ['c1'] },
        { b: '다', k: 'out', to: ['b1'] },
        { b: '라', k: 'stay' },
        { b: '마', k: 'in', fr: [] },
      ],
    );
    expect(M).toEqual({ 가: ['b1', 'a3'], 나: ['d1', 'a1'], 다: ['b1'], 라: ['a1'], 마: ['a1'] });
    expect(p.m.가).toEqual(['a1', 'b1', 'a3']);
    expect(P.dpPlace({ m: { 가: ['a1'] } }, ['a1'], [{ b: '가', k: 'out' }])).toEqual({});
    /* 이미 있는 곳으로 옮겨도 두 번 안 들어감 */
    expect(P.dpPlace({ m: { 가: ['a1', 'b1'] } }, ['a1'], [{ b: '가', k: 'out', to: ['b1'] }])).toEqual({ 가: ['b1'] });
  });
  it('브랜드마다 한 건으로 풀림 · 다른 곳에 남아 있으면 진열 제외가 아님 · 예전 기록은 그대로', () => {
    const E = dpEvents(
      log(-20, [
        { b: '가', k: 'out', pl: pl('b') },
        { b: '나', k: 'out', pl: [] },
        { b: '다', k: 'stay', pl: [] },
      ]),
    );
    expect(E.map((e) => [e.id, e.lid, e.brand, e.out])).toEqual([
      ['L|가', 'L', '가', false],
      ['L|나', 'L', '나', true],
      ['L|다', 'L', '다', false],
    ]);
    const old = { id: 'o', v: 3, brand: '가' };
    expect(dpEvents(old)).toEqual([old]);
  });
  it('글: 옮김 · 추가 · 뺌 · 정리', () => {
    const c1 = P.snapOf(m, ['c1']);
    const ch = [
      { b: '가', k: 'out', to: null },
      { b: '나', k: 'in', fr: c1 },
      { b: '다', k: 'in' },
      { b: '라', k: 'out', to: c1 },
    ];
    expect(dpEvents(log(-1, ch)).map(dpTxt)).toEqual([
      '1F A-1에서 뺌',
      '1F C-1 → 1F A-1',
      '1F A-1에 추가',
      '1F A-1 → 1F C-1',
    ]);
    expect(dpSum(log(-1, ch))).toBe('나 (1F C-1에서 옮김) · 다 추가 · 가 뺌 · 라 → 1F C-1');
    expect(dpSum(log(-1, [{ b: '가', k: 'stay' }]))).toBe('가 진열 정리');
  });
  it('검색: 브랜드 · 상품(옛 이름·지금 이름) · 위치 · 섞어서 — 띄어쓰기 상관없이', () => {
    const l = log(
      -1,
      [
        {
          b: '모공 연구소',
          k: 'in',
          items: [
            { n: '포어 패트', id: '7' },
            { n: '토너', id: '8' },
          ],
        },
      ],
      {
        why: '눈높이로',
      },
    );
    const cur = { 7: '포어 패드' };
    const f = (q, x = l) => dpFind(x, q, nn, cur, '');
    expect(f('모공연구소')).toEqual([]);
    expect(f('포어패트')).toEqual(['포어 패트']);
    expect(f('패드')).toEqual(['포어 패트']);
    expect(f('a-1 모공')).toEqual([]);
    expect(f('눈높이')).toEqual([]);
    expect(f('')).toEqual([]);
    expect([f('향수'), f('모공 향수')]).toEqual([null, null]);
    /* 예전 기록(v3·v2)도 같은 검색 */
    const old = { id: 'o', v: 3, brand: '가', items: [{ n: '비누' }] };
    expect(dpFind(old, '비누', nn, {}, '1F A 구역')).toEqual(['비누']);
    expect(dpFind(old, '가 a구역', nn, {}, '1F A 구역')).toEqual([]);
  });
  it('전/후는 브랜드마다 · 옮긴 브랜드만 자리 지키기 (진열 정리는 아님)', () => {
    const R = mk({
      brands: ['가', '나'],
      qty: (b, o) => (b === '가' ? (o < -5 ? 2 : 4) : 1),
      np: 10,
      logs: [
        log(-5, [
          { b: '가', k: 'in', pl: pl('a', 'b') },
          { b: '나', k: 'stay', pl: pl('a') },
        ]),
      ],
    });
    expect(R.perf['L|가'].bn).toBe(28);
    expect(R.perf['L|나'].bn).toBe(14);
    expect(R.brands.가.keep.why).toBe('moved');
    expect(R.brands.나.keep).toBeUndefined();
  });
  it('하루 배치 전 날은 v4 의 바꾼 뒤 위치 모두로', () => {
    const l = log(-10, [{ b: '가', k: 'in', pl: pl('a', 'b') }]);
    const R = mk({ brands: ['가'], qty: () => 2, np: 2, map: m, place: { m: {} }, logs: [l] });
    expect(R.brands.가.path.map((x) => [x.fx, x.days, x.n, x.k])).toEqual([
      ['a', 9, 9, 2],
      ['b', 9, 9, 2],
    ]);
  });
  it('그 구역 전체의 전/후 (나눈 판매)', () => {
    const R = mk({
      brands: ['가', '나'],
      qty: (b) => (b === '가' ? 4 : 1),
      np: 10,
      map: m,
      place: { m: {} },
      snaps: snaps(-30, -1, (d) => (d < -15 ? { 나: ['a'] } : { 나: ['a'], 가: ['a', 'b'] })),
      logs: [log(-15, [{ b: '가', k: 'in', pl: pl('a', 'b') }])],
    });
    /* 전 = 나 1건 · 뒤 = 나 1건 + 가 4건의 절반 */
    expect([R.lperf.L.bn, R.lperf.L.an]).toEqual([14, 42]);
    /* 비교는 브랜드 하나당: 1건 → 2건 */
    expect(R.lperf.L.rel).toBeCloseTo(1, 6);
  });
  it('그 구역 전/후: 브랜드를 더 놓거나 다른 곳에 나눠 놓기만 해서는 안 변함', () => {
    const run = (at) =>
      mk({
        brands: ['가', '나'],
        qty: () => 2,
        np: 10,
        map: m,
        place: { m: {} },
        snaps: snaps(-30, -1, at),
        logs: [log(-15, [{ b: '가', k: 'in', pl: pl('a', 'b') }])],
      }).lperf.L.rel;
    expect(run((d) => (d < -15 ? { 나: ['a'] } : { 나: ['a'], 가: ['a'] }))).toBeCloseTo(0, 6);
    expect(run((d) => (d < -15 ? { 가: ['a'] } : { 가: ['a', 'b'] }))).toBeCloseTo(0, 6);
  });
  it('일부 상품만 빼면 브랜드는 그 위치에 남음', () => {
    const p = { m: { 가: ['a1'], 나: ['a1'] } };
    const M = P.dpPlace(
      p,
      ['a1'],
      [
        { b: '가', k: 'out', to: ['c1'], rem: true },
        { b: '나', k: 'out', to: null, rem: true },
      ],
    );
    expect(M).toEqual({ 가: ['a1', 'c1'], 나: ['a1'] });
    /* 위치가 그대로인 '일부 뺌'은 이동으로 안 셈 · 다른 곳에도 놓았으면 셈 */
    const R = mk({
      brands: ['가', '나'],
      qty: () => 2,
      np: 2,
      logs: [
        log(-5, [
          { b: '가', k: 'out', rem: true, to: loc, pl: pl('a', 'c') },
          { b: '나', k: 'out', rem: true, to: null, pl: pl('a') },
        ]),
      ],
    });
    expect(R.brands.가.keep.why).toBe('moved');
    expect(R.brands.나.keep).toBeUndefined();
  });
  it('잘못 남긴 기록 되돌리기: 그사이 바뀌었으면 안 되돌림', () => {
    const ch = [
      { b: '가', k: 'out', p0: ['a1', 'b1'], p1: ['b1'] },
      { b: '나', k: 'in', p0: [], p1: ['a1'] },
      { b: '다', k: 'stay', p0: ['a1'], p1: ['a1'] },
    ];
    expect(P.dpUndo({ m: { 가: ['b1'], 나: ['a1'], 라: ['c1'] } }, ch)).toEqual({ 가: ['a1', 'b1'], 라: ['c1'] });
    expect(P.dpUndo({ m: { 가: ['b1', 'c1'], 나: ['a1'] } }, ch)).toBeNull();
    expect(P.dpUndo({ m: {} }, [{ b: '가', k: 'out' }])).toBeNull();
  });
  it('며칠 뒤에 적은 기록: 그 사이 날은 새 위치로 셈', () => {
    const l = log(-10, [{ b: '가', k: 'in', pl: pl('b') }], { at: Date.parse(day(-5) + 'T03:00:00Z') });
    const R = mk({
      brands: ['가'],
      qty: () => 2,
      np: 2,
      map: m,
      place: { m: {} },
      snaps: snaps(-20, -1, (d) => ({ 가: [d < -5 ? 'a' : 'b'] })),
      logs: [l],
    });
    /* a = -20~-11 · b = -9~-6 (적기 전) + -4~-1 (배치가 바뀐 -5 는 뺌) */
    expect(R.brands.가.path.map((x) => [x.fx, x.days])).toEqual([
      ['a', 10],
      ['b', 8],
    ]);
  });
});

describe('여러 구역에 나뉘어 진열한 브랜드', () => {
  const run = (at, qty, from = -20) =>
    mk({ brands: ['가', '나', '다', '라'], qty, np: 20, map: map(), place: { m: {} }, snaps: snaps(from, -1, at) });
  it('판매를 구역 수로 나눔 → 합계는 실제 판매 그대로', () => {
    const R = run(
      () => ({ 가: ['a', 'c'], 나: ['a'], 다: ['c'], 라: ['c'] }),
      () => 10,
    );
    expect(R.brands.가.path.map((x) => [x.fx, x.n])).toEqual([
      ['a', 100],
      ['c', 100],
    ]);
    expect(R.fx.a.n + R.fx.c.n).toBe(800);
  });
  it('모두 똑같이 팔리면 여러 곳에 있는 브랜드가 놓인 구역도 똑같음 (부풀지도 꺼지지도 않음)', () => {
    const R = run(
      () => ({ 가: ['a', 'c'], 나: ['a'], 다: ['c'], 라: ['c'] }),
      () => 10,
    );
    expect(R.fx.a.rel).toBeCloseTo(0, 6);
    expect(R.fx.c.rel).toBeCloseTo(0, 6);
    expect(R.fx.a.nd).toBeCloseTo(10, 6);
  });
  it('같은 브랜드끼리 비교는 한 곳에만 있던 날로만', () => {
    /* 처음 10일은 a 만, 다음 10일은 a·c 같이 → c 에만 있던 날이 없어 비교 못 함 */
    expect(
      run(
        (d) => ({ 가: d < -10 ? ['a'] : ['a', 'c'] }),
        () => 10,
      ).fx.a.same,
    ).toBe(null);
    const R = run(
      (d) => ({ 가: d < -20 ? ['a'] : d < -10 ? ['a', 'c'] : ['c'] }),
      (b, o) => (o < -20 ? 10 : 5),
      -30,
    );
    expect(R.fx.a.same.rel).toBeCloseTo(1, 6);
  });
});
