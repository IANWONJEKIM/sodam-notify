import { describe, it, expect } from 'vitest';
import { ckDueKey, wkOf, cycId, seoulOf, kudoTo, kudoDoc } from '../functions/peoplerules.js';

/* 서울 시각 → ms */
const at = (k, hm) => Date.parse(k + 'T' + hm + ':00+09:00');
describe('PEOPLE 체크인 알림 시각', () => {
  it('정한 요일·시각부터 10분 안에 하루 한 번', () => {
    const c = { ckDay: 5, ckTime: '17:00' };
    expect(ckDueKey(c, at('2026-12-11', '17:03'))).toBe('2026-12-11'); /* 금 */
    expect(ckDueKey(c, at('2026-12-11', '16:59'))).toBe('');
    expect(ckDueKey(c, at('2026-12-11', '17:11'))).toBe('');
    expect(ckDueKey(c, at('2026-12-10', '17:03'))).toBe('');
    expect(ckDueKey({ ...c, lastCk: '2026-12-11' }, at('2026-12-11', '17:03'))).toBe('');
    expect(ckDueKey({ ...c, off: { ck: true } }, at('2026-12-11', '17:03'))).toBe('');
  });
  it('주·주기 계산', () => {
    expect(wkOf('2026-12-13')).toBe('2026-12-07');
    expect(wkOf('2026-12-07')).toBe('2026-12-07');
    expect(cycId('2026-12-08', 'q')).toBe('2026-Q4');
    expect(cycId('2026-05-08', 'h')).toBe('2026-H1');
    expect(cycId('2026-05-08', 'm')).toBe('2026-05');
    expect(seoulOf(at('2026-12-08', '00:30')).k).toBe('2026-12-08');
  });
});
describe('칭찬 받는 사람', () => {
  it('한 명 · 여러 명 · 모두 (예전 칭찬도 그대로)', () => {
    expect(kudoDoc(['a'], 3)).toEqual({ to: 'a' });
    expect(kudoDoc(['a', 'b'], 3)).toEqual({ to: '', tos: ['a', 'b'] });
    expect(kudoDoc(['a', 'b', 'c'], 3)).toEqual({ to: '', tos: ['a', 'b', 'c'], all: true });
    expect(kudoDoc(['a'], 1)).toEqual({ to: 'a' });
    expect(kudoTo({ to: 'a' })).toEqual(['a']);
    expect(kudoTo({ to: '', tos: ['a', 'b', 'a', 3, ''] })).toEqual(['a', 'b']);
    expect(kudoTo({ to: '' })).toEqual([]);
    expect(kudoTo(null)).toEqual([]);
  });
});
