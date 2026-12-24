import { describe, it, expect } from 'vitest';
import { sortDue, dueLbl, periodFrom, openMens } from '../functions/merules.js';

describe("'나' 페이지 계산", () => {
  it('급한 순: 지난 것 → 바로 답할 것·오늘 → 가까운 날 → 기한 없음', () => {
    const L = sortDue(
      [
        { id: 'none' },
        { id: 'd3', due: '2026-12-27' },
        { id: 'late1', due: '2026-12-23' },
        { id: 'today', due: '2026-12-24' },
        { id: 'men', now: true },
        { id: 'late9', due: '2026-12-15' },
      ],
      '2026-12-24',
    );
    expect(L.map((x) => x.id)).toEqual(['late9', 'late1', 'men', 'today', 'd3', 'none']);
    expect(L.filter((x) => x.r <= 1).length).toBe(4);
  });
  it('기한 말', () => {
    expect(dueLbl('2026-12-24', '2026-12-24')).toBe('오늘');
    expect(dueLbl('2027-01-01', '2026-12-30')).toBe('D-2');
    expect(dueLbl('2026-12-20', '2026-12-24')).toBe('4일 지남');
    expect(dueLbl('', '2026-12-24')).toBe('');
  });
  it('이번 주는 월요일부터 · 해가 바뀌어도', () => {
    expect(periodFrom('2026-12-24', 'w')).toBe('2026-12-21');
    expect(periodFrom('2026-12-27', 'w')).toBe('2026-12-21');
    expect(periodFrom('2027-01-01', 'w')).toBe('2026-12-28');
    expect(periodFrom('2027-01-01', 'm')).toBe('2027-01-01');
  });
  it('답 안 한 멘션: 처리함·답글 단 스레드·오래된 것은 빼요', () => {
    const now = 1e12,
      h = 36e5,
      a = (id, at, x) => ({ id, t: 'men', cid: 'c1', mid: id, at, ...x });
    const acts = [
      a('new', now - h),
      a('done', now - h),
      a('replied', now - 5 * h),
      a('again', now - h),
      a('old', now - 8 * 864e5),
      a('react', now - h, { t: 're' }),
      a('before', now - 3 * 864e5),
    ];
    const got = openMens(
      acts,
      { from: now - 2 * 864e5, d: { done: now } },
      [
        { cid: 'c1', mid: 'replied', at: now - h },
        { cid: 'c1', mid: 'again', at: now - 3 * h },
      ],
      now,
    );
    expect(got.map((x) => x.id)).toEqual(['new', 'again']);
  });
});
