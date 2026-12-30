import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
vi.mock('../web/src/util.js', () => ({ toast: () => {} }));
const { held, hold } = await import('../web/src/once.js');
describe('저장 한 번만 (once.js)', () => {
  it('끝날 때까지 막고, 끝나거나 실패하면 풀려요', async () => {
    let ok, no;
    expect(held('a')).toBe(false);
    const p = hold('a', new Promise((r) => (ok = r)));
    expect(held('a')).toBe(true);
    expect(held('b')).toBe(false);
    ok();
    await p;
    expect(held('a')).toBe(false);
    const q = hold('a', new Promise((_, r) => (no = r)));
    no(new Error('x'));
    await q.catch(() => {});
    expect(held('a')).toBe(false);
  });
  it('새 기록을 만드는 저장은 모두 감싸져 있어요', () => {
    const want = {
      rcvform: ['iss', 'loss'],
      rcv: ['rdp'],
      order: ['oreq'],
      orderxls: ['po'],
      move: ['mv'],
      vmdform: ['dplog'],
      vmddp: ['dplog'],
      vmdreg: ['vreg'],
      walkold: ['wolink', 'wkold'],
      hooks: ['hook'],
      wf: ['wf'],
      ppokred: ['okr', 'okrck'],
      ppeval: ['evc'],
      peopletab: ['oo'],
      att: ['attfix'],
      offadd: ['offadd'],
      manualed: ['mansave'],
      manualimp: ['manimp'],
    };
    for (const f in want) {
      const s = readFileSync('web/src/' + f + '.js', 'utf8');
      for (const k of want[f]) {
        expect(s, f + ' held ' + k).toContain("held('" + k + "')");
        expect(s, f + ' hold ' + k).toMatch(new RegExp("hold\\(\\s*'" + k + "'"));
      }
    }
  });
});
