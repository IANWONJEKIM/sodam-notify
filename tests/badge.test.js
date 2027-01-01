/* 🔴 아이콘 배지 숫자 · 음소거한 대화 알림 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import vm from 'node:vm';
import { actLive, badgeActs, chLive, convNew, othersN } from '../functions/badgerules.js';

const O = { on: () => true, isProj: () => false, counted: () => false };
const A = (t, x = {}) => ({ t, k: 'c', cid: 'a', rid: '', ms: 100, ...x });
describe('아이콘 배지 숫자', () => {
  it('마지막으로 본 뒤의 활동만', () => {
    expect(badgeActs([A('men'), A('rp', { ms: 50 }), A('re', { ms: 51 })], 50, O)).toBe(2);
  });
  it('안 읽은 메시지를 세는 대화에서 나를 부르면 한 번만 (스레드 답글·음소거한 대화는 활동으로)', () => {
    const o = { ...O, counted: (k) => k === 'd_x' || k === 'c_x' };
    for (const k of ['c', 'd']) {
      const m = A('men', { k, cid: 'x' });
      expect(badgeActs([m], 0, o)).toBe(0);
      expect(badgeActs([{ ...m, rid: 'r' }], 0, o)).toBe(1);
      expect(badgeActs([{ ...m, cid: 'y' }], 0, o)).toBe(1);
      expect(badgeActs([{ ...m, t: 're' }], 0, o)).toBe(1);
    }
  });
  it('채널은 모두, 꺼 둔·완료된 프로젝트는 빼요', () => {
    expect(chLive({}, false)).toBe(true);
    expect(chLive({ kind: 'proj' }, true)).toBe(true);
    expect(chLive({ kind: 'proj' }, false)).toBe(false);
    expect(chLive({ kind: 'proj', done: true }, true)).toBe(false);
  });
  it('꺼 둔 기능에서 온 활동은 빼요', () => {
    const off = (k) => (x) => x !== k;
    expect(actLive(A('kudo'), off('kudo'), O.isProj)).toBe(false);
    expect(actLive(A('tk'), off('proj'), O.isProj)).toBe(false);
    expect(actLive(A('men'), off('proj'), () => true)).toBe(false);
    expect(actLive(A('men'), off('proj'), () => false)).toBe(true);
  });
  it('안 읽은 대화: 내가 마지막에 보냈거나 이미 읽었으면 아니에요', () => {
    expect(convNew({ last: { by: 'me' }, lastMs: 9 }, 0, 'me')).toBe(false);
    expect(convNew({ last: { by: 'you' }, lastMs: 9 }, 9, 'me')).toBe(false);
    expect(convNew({ last: { by: 'you' }, lastMs: 9 }, 8, 'me')).toBe(true);
    expect(othersN([{ uid: 'me' }, { uid: 'you' }, { uid: 'you', del: true }], 'me')).toBe(1);
  });
});
describe('아이콘에 표시 (web/public/badge.js)', () => {
  const load = () => {
    const C = new Map(),
      seen = [];
    const cache = {
      put: async (k, r) => C.set(k, r),
      delete: async (k) => C.delete(k),
      keys: async () => [...C.keys()],
      match: async (k) => C.get(k) && new Response(await C.get(k).clone().text()),
    };
    const navigator = { setAppBadge: async (n) => seen.push(n), clearAppBadge: async () => seen.push(0) };
    const box = { caches: { open: async () => cache }, Response, Promise, String, Math, encodeURIComponent };
    box.self = { navigator, addEventListener() {} };
    vm.createContext(box);
    vm.runInContext(fs.readFileSync('web/public/badge.js', 'utf8'), box);
    return { box, seen };
  };
  it('계정마다 기억해 더하고, 다 보면 지워요', async () => {
    const { box, seen } = load();
    box.iconBadge('a', '5');
    box.iconBadge('b', 2);
    box.iconBadge('a', 1);
    box.iconBadge('b', 0);
    await box.iconBadge('a', 0);
    expect(seen).toEqual([5, 7, 3, 1, 0]);
  });
  it('숫자를 표시할 수 없는 기기에서는 아무것도 안 해요', async () => {
    const { box, seen } = load();
    delete box.self.navigator.setAppBadge;
    await box.iconBadge('a', 5);
    expect(seen).toEqual([]);
  });
});
it('음소거한 대화 = 목록(배열)으로 저장 → 서버도 목록으로 읽어요', () => {
  /* 예전: 서버가 {대화: true} 모양으로 읽어서 음소거해도 휴대폰 알림이 갔어요 */
  const s = fs.readFileSync('functions/fn_base.js', 'utf8');
  expect(s).toContain('.mute || []).indexOf(info.key) >= 0');
});
