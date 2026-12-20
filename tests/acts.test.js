/* 🔘 버튼 동작 이름이 두 파일에서 처리되지 않는지 (검수 2단계 2026-12-20)
   화면의 data-act="이름" 을 처리하는 곳(a === '이름' · case '이름': · getAttribute('data-act') === '이름')을 파일마다 모아,
   같은 이름을 두 파일이 처리하면 실패해요 — 예전 cfsave 처럼 한쪽만 동작하고 다른 쪽은 죽은 코드가 되는 것을 막아요. */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const ROOT = 'web/src';
function walk(d, out) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.js')) out.push(p);
  }
  return out;
}
const files = walk(ROOT, []);
const src = Object.fromEntries(files.map((f) => [f, fs.readFileSync(f, 'utf8')]));
const emitted = new Set();
for (const s of Object.values(src)) for (const m of s.matchAll(/data-act=\\?["']([A-Za-z0-9_]+)/g)) emitted.add(m[1]);

describe('버튼 동작 등록', () => {
  it('같은 동작 이름을 두 파일이 처리하지 않아요', () => {
    const by = {};
    for (const [f, s] of Object.entries(src))
      for (const m of s.matchAll(
        /\ba === '([A-Za-z0-9_]+)'|\bcase '([A-Za-z0-9_]+)':|getAttribute\('data-act'\) === '([A-Za-z0-9_]+)'/g,
      )) {
        const n = m[1] || m[2] || m[3];
        if (!emitted.has(n)) continue;
        (by[n] = by[n] || new Set()).add(path.relative(ROOT, f));
      }
    const dup = Object.entries(by)
      .filter(([, s]) => s.size > 1)
      .map(([n, s]) => n + ': ' + [...s].join(', '));
    expect(dup).toEqual([]);
  });
  it('기능 파일 등록 이름이 겹치지 않아요', () => {
    const names = [];
    for (const s of Object.values(src)) for (const m of s.matchAll(/\nonActs\('([^']+)'/g)) names.push(m[1]);
    expect(names.length).toBeGreaterThan(10);
    expect(new Set(names).size).toBe(names.length);
  });
});
