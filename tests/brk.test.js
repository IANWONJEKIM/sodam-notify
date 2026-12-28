/* ☕ 휴게조 자동 배정 (functions/brkrules.js) */
import { describe, it, expect } from 'vitest';
import { brkRule, brkNext, brkTarget, brkAssign } from '../functions/brkrules.js';

const NONE = { q: null, apart: [] };
const ids = (n) => Array.from({ length: n }, (_, i) => 'p' + i);
const cnt = (r) => [1, 2, 3].map((g) => Object.values(r.m).filter((x) => x === g).length);
/* 설정이 생기기 전 calcore.brkOf 계산 그대로 */
function old(L, fix) {
  const m = {},
    g = { 1: 0, 2: 0, 3: 0 };
  L.forEach((id) => {
    if (fix[id]) {
      m[id] = fix[id];
      g[fix[id]]++;
    }
  });
  L.forEach((id) => {
    if (m[id]) return;
    const b = [1, 2, 3].sort((p, q) => g[p] - g[q] || p - q)[0];
    m[id] = b;
    g[b]++;
  });
  return m;
}
let sd = 7;
const rnd = (n) => (sd = (sd * 48271) % 2147483647) % n;

describe('휴게조', () => {
  it('설정이 없으면 예전과 똑같아요', () => {
    for (let i = 0; i < 400; i++) {
      const L = ids(rnd(16)),
        fix = {};
      L.forEach((id) => rnd(3) || (fix[id] = 1 + rnd(3)));
      expect(brkAssign(L, fix, NONE).m).toEqual(old(L, fix));
    }
  });
  it('적정 인원: 딱 맞으면 그대로, 많고 적으면 비율로', () => {
    expect(cnt(brkAssign(ids(5), {}, { q: [2, 2, 1], apart: [] }))).toEqual([2, 2, 1]);
    expect(cnt(brkAssign(ids(5), { p4: 3, p0: 2 }, { q: [2, 2, 1], apart: [] }))).toEqual([2, 2, 1]);
    expect(brkTarget([2, 2, 1], 10)).toEqual([4, 4, 2]);
    expect(brkTarget([2, 2, 1], 4)).toEqual([2, 1, 1]);
    expect(brkTarget([2, 2, 0], 6)).toEqual([3, 3, 0]);
    expect(brkTarget(null, 7)).toEqual([3, 2, 2]);
    for (let i = 0; i < 300; i++) {
      const n = rnd(20),
        q = [rnd(5), rnd(5), 1 + rnd(5)];
      expect(brkTarget(q, n).reduce((a, b) => a + b, 0)).toBe(n);
      expect(cnt(brkAssign(ids(n), {}, { q, apart: [] }))).toEqual(brkTarget(q, n));
    }
  });
  it('겹치지 않을 사람은 다른 조로, 적정 인원도 지켜요', () => {
    const r = brkAssign(
      ids(5),
      {},
      {
        q: [3, 1, 1],
        apart: [
          { a: 'p0', b: 'p1' },
          { a: 'p0', b: 'p9' },
        ],
      },
    );
    expect(r.m.p0).not.toBe(r.m.p1);
    expect(cnt(r)).toEqual([3, 1, 1]);
    expect(r.hit).toEqual([]);
  });
  it('작은 근무표는 모든 경우를 다 해 본 답과 같아요', () => {
    for (let i = 0; i < 150; i++) {
      const n = 2 + rnd(5),
        L = ids(n),
        fix = {},
        apart = [];
      L.forEach((id) => rnd(4) || (fix[id] = 1 + rnd(3)));
      for (let j = rnd(8); j > 0; j--) {
        const a = rnd(n),
          b = rnd(n);
        if (a < b && !apart.some((p) => p.a === 'p' + a && p.b === 'p' + b)) apart.push({ a: 'p' + a, b: 'p' + b });
      }
      const q = rnd(3) ? [1 + rnd(3), rnd(3), rnd(3)] : null,
        t = brkTarget(q, n);
      let best = Infinity;
      for (let c = 0; c < 3 ** n; c++) {
        const m = {};
        L.forEach((id, x) => (m[id] = 1 + (Math.floor(c / 3 ** x) % 3)));
        if (Object.keys(fix).some((id) => m[id] !== fix[id])) continue;
        const ov = cnt({ m }).reduce((s, x, y) => s + Math.max(0, x - t[y]), 0);
        best = Math.min(best, apart.filter((p) => m[p.a] === m[p.b]).length * 1000 + ov);
      }
      const r = brkAssign(L, fix, { q, apart });
      expect(r.hit.length * 1000 + r.over.reduce((a, b) => a + b, 0)).toBe(best);
      Object.keys(fix).forEach((id) => expect(r.m[id]).toBe(fix[id]));
    }
  });
  it('고정 휴게조끼리 겹치면 그대로 두고 알려 줘요', () => {
    const r = brkAssign(ids(3), { p0: 1, p1: 1 }, { q: null, apart: [{ a: 'p0', b: 'p1' }] });
    expect(r.hit).toEqual([['p0', 'p1']]);
    expect(r.over).toEqual([1, 0, 0]);
  });
  it('짝이 아주 많아도 멈추지 않아요', () => {
    const L = ids(18),
      apart = [];
    L.forEach((a, i) => L.slice(i + 1).forEach((b) => apart.push({ a, b })));
    const t0 = Date.now(),
      r = brkAssign(L, {}, { q: [2, 2, 1], apart });
    expect(Object.keys(r.m).length).toBe(18);
    expect(Date.now() - t0).toBeLessThan(1500);
  });
  it('저장한 날부터 적용, 지난 날은 그대로 · 평일과 주말·공휴일은 따로', () => {
    let L = brkNext([], '2026-12-10', { wd: [2, 2, 1] });
    L = brkNext(L, '2026-12-20', { we: [3, 3, 2] });
    L = brkNext(L, '2026-12-20', { apart: [{ a: 'x', b: 'y' }] });
    expect(L.length).toBe(2);
    expect(brkRule(L, '2026-12-09', false)).toEqual(NONE);
    expect(brkRule(L, '2026-12-19', true).q).toBe(null);
    expect(brkRule(L, '2026-12-21', false)).toEqual({ q: [2, 2, 1], apart: [{ a: 'x', b: 'y' }] });
    expect(brkRule(L, '2026-12-26', true).q).toEqual([3, 3, 2]);
    expect(brkRule(brkNext(L, '2026-12-28', { wd: [0, 0, 0] }), '2026-12-28', false).q).toBe(null);
  });
});
