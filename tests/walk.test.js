/* 👣 고객 동선 기록 계산 (functions/walkrules.js) */
import { describe, it, expect } from 'vitest';
import * as W from '../functions/walkrules.js';
const T = 1_800_000_000_000,
  s = (n) => T + n * 1000,
  A = { id: 'a', no: 'A' },
  B = { id: 'b', no: 'B' },
  F = { id: 'f', no: 'F' },
  mk = () => W.newWalk({ party: 2, fr: true }, T);

describe('동선 기록', () => {
  it('입장 → 구역 → 해제 → 2층 → 상품 들고 1층 → 퇴장: 길과 머문 시간', () => {
    const w = mk();
    expect(W.nowAt(w)).toEqual({ fl: '1F', cur: '', since: T });
    W.tapZone(w, A, '1F', s(10));
    W.tapZone(w, B, '1F', s(40)); /* 다른 구역 = 앞 구역은 여기까지 */
    W.tapZone(w, B, '1F', s(100)); /* 같은 구역 = 해제 */
    expect(W.nowAt(w)).toEqual({ fl: '1F', cur: '', since: s(100) });
    W.goFloor(w, false, s(130));
    W.tapZone(w, F, '2F', s(140));
    W.goFloor(w, true, s(200));
    W.tapZone(w, A, '1F', s(210));
    const d = W.walkDoc(w, 'buy', s(230), '2027-01-15', 'u1');
    expect(W.steps(d, d.end).map((x) => (x.t === 'z' ? [x.n, x.ms / 1000] : [x.t, x.b]))).toEqual([
      ['A', 30],
      ['B', 60],
      ['up', false],
      ['F', 60],
      ['dn', true],
      ['A', 20],
    ]);
    expect(W.visits(d)).toEqual({ a: 2, b: 1, f: 1 });
    expect(d).toMatchObject({ start: T, end: s(230), party: 2, fr: true, st: false, out: 'buy', by: 'u1' });
    expect(d.z).toEqual({ a: { n: 'A', fl: '1F' }, b: { n: 'B', fl: '1F' }, f: { n: 'F', fl: '2F' } });
    expect(JSON.stringify(d)).not.toContain('undefined');
  });
  it('손이 떨려 두 번 눌린 것은 한 번으로 · 층을 옮기자마자 눌린 것도 무시', () => {
    const w = mk();
    W.tapZone(w, A, '1F', s(1));
    expect(W.tapZone(w, A, '1F', s(1) + 200)).toBe(false);
    expect(W.nowAt(w).cur).toBe('a');
    expect(W.goFloor(w, false, s(5))).toBe(true);
    expect(W.goFloor(w, true, s(5) + 150)).toBe(false);
    expect(W.nowAt(w).fl).toBe('2F');
    expect(W.tapZone(w, A, '1F', s(9))).toBe(false); /* 다른 층 구역 */
  });
  it('마지막 취소는 하나씩, 해제·층 이동도 되돌아가요', () => {
    const w = mk();
    W.tapZone(w, A, '1F', s(1));
    W.tapZone(w, A, '1F', s(9));
    W.goFloor(w, false, s(12));
    W.undo(w);
    expect(W.nowAt(w).fl).toBe('1F');
    W.undo(w);
    expect(W.nowAt(w)).toEqual({ fl: '1F', cur: 'a', since: s(1) });
    W.undo(w);
    expect(W.undo(w)).toBe(false);
    expect(W.walkDoc(w, 'lost', s(20), 'd', 'u').z).toEqual({}); /* 취소한 구역 이름은 안 남아요 */
  });
  it('멈출 수 있는 칸: 진열대와 이름 있는 구조물 (기둥·창고·이름 없는 칸은 뺌)', () => {
    const ok = (no, ob) => W.canStop({ no, ob });
    expect([ok('A'), ok('계산대', true), ok('테라스', true)]).toEqual([true, true, true]);
    expect([ok('', true), ok('기둥', true), ok('창고A', true), ok('계단', true)]).toEqual([false, false, false, false]);
    expect(ok('벽면 진열')).toBe(true); /* 진열대면 이름과 상관없이 */
  });
  it('오래 안 누른 기록 · 시간 글자', () => {
    const w = mk();
    expect(W.isStale(w, s(60))).toBe(false);
    expect(W.isStale(w, T + W.STALE + 1)).toBe(true);
    expect([W.dur(48000), W.dur(60000), W.dur(372000)]).toEqual(['48초', '1분', '6분 12초']);
    expect(W.whoTxt({ party: 4, st: true })).toBe('4명 이상 · 유모차');
  });
});
