/* 🧵 파일끼리 서로 물리지 않는지 (코드 정리 3단계 2026-12-29)
   A 가 B 를, B 가(다른 파일을 거쳐서라도) A 를 가져오면 실패해요. 푸는 법:
   같이 쓰는 도우미 → 아래층 파일(*core.js 등)로 · 위층이 할 일 → 아래층에 등록(redraw.js setPart · invdb.js withStock 처럼) */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const ROOT = 'web/src';
const G = {};
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js'))
      G[p] = [...fs.readFileSync(p, 'utf8').matchAll(/^(?:import|export)\s+(?:[^;]*?\sfrom\s+)?'(\.[^']+\.js)'/gm)].map(
        (m) => path.join(path.dirname(p), m[1]),
      );
  }
})(ROOT);

/* 처음 찾은 고리 하나: [a, b, …, a] */
function loop(g) {
  const st = {};
  const go = (f, way) => {
    if (st[f] === 2 || !g[f]) return null;
    if (st[f] === 1) return way.slice(way.indexOf(f)).concat(f);
    st[f] = 1;
    for (const t of g[f]) {
      const r = go(t, way.concat(f));
      if (r) return r;
    }
    st[f] = 2;
    return null;
  };
  for (const f of Object.keys(g)) {
    const r = go(f, []);
    if (r) return r;
  }
  return null;
}

describe('파일 연결', () => {
  it('고리를 찾을 수 있어요', () => {
    expect(loop({ a: ['b'], b: ['c'], c: ['b'] })).toEqual(['b', 'c', 'b']);
    expect(loop({ a: ['b', 'c'], b: ['c'], c: [] })).toBe(null);
  });
  it('앱 파일끼리 서로 물리지 않아요', () => {
    expect(Object.values(G).flat().length).toBeGreaterThan(500);
    expect((loop(G) || []).join(' → ')).toBe('');
  });
});

/* 정리된 상태 유지 (원제님 2026-12-29): 숫자를 올리지 말고 파일을 기능별로 나눠요 */
describe('파일 크기', () => {
  const big = (files, max) =>
    files.map((f) => [f, fs.readFileSync(f, 'utf8').split('\n').length]).filter((x) => x[1] > max);
  const dir = (d, ext) =>
    fs
      .readdirSync(d)
      .filter((f) => f.endsWith(ext))
      .map((f) => path.join(d, f));
  it('앱·서버 코드는 한 파일에 1,000줄까지', () => {
    expect(big([...Object.keys(G), ...dir('functions', '.js')], 1000)).toEqual([]);
  });
  it('디자인은 한 파일에 1,600줄까지', () => {
    expect(big(dir(ROOT + '/css', '.css'), 1600)).toEqual([]);
  });
});

describe('안내 문서', () => {
  it('앱 파일은 모두 CLAUDE.md 파일 지도에 있어요', () => {
    const doc = fs.readFileSync('CLAUDE.md', 'utf8');
    expect(Object.keys(G).filter((f) => !doc.includes(path.basename(f)))).toEqual([]);
  });
});

describe('디자인 파일', () => {
  it('css/ 의 파일은 모두 style.css 에서 한 번씩 불러요', () => {
    const L = [...fs.readFileSync(ROOT + '/style.css', 'utf8').matchAll(/@import '\.\/css\/([^']+)'/g)].map(
      (m) => m[1],
    );
    expect([...L].sort()).toEqual(fs.readdirSync(ROOT + '/css').sort());
  });
});
