import { describe, it, expect } from 'vitest';
import { seoulNow, schedDue, fill, newReacts } from '../functions/wfrules.js';

describe('워크플로 규칙', () => {
  it('서울 시각으로 날짜·요일·시각을 계산해요', () => {
    /* 2026-12-01 01:30 UTC = 서울 10:30 화요일 */
    const n = seoulNow(Date.UTC(2026, 11, 1, 1, 30));
    expect(n).toEqual({ date: '2026-12-01', dow: 2, hm: '10:30', min: 630 });
    /* 2026-11-30 15:05 UTC = 서울 12/1 00:05 */
    expect(seoulNow(Date.UTC(2026, 10, 30, 15, 5)).date).toBe('2026-12-01');
  });
  it('정해진 시각: 그 요일·시각이 지나고 10분 안, 오늘 안 돌렸을 때만', () => {
    const now = { date: '2026-12-01', dow: 2, hm: '10:03', min: 603 },
      trig = { k: 'sched', days: [2, 5], time: '10:00' };
    expect(schedDue(trig, '', now)).toBe('2026-12-01 10:00');
    expect(schedDue(trig, '2026-12-01 10:00', now)).toBe('');
    expect(schedDue({ ...trig, days: [1] }, '', now)).toBe('');
    expect(schedDue(trig, '', { ...now, min: 599 })).toBe('');
    expect(schedDue(trig, '', { ...now, min: 611 })).toBe('');
    expect(schedDue({ k: 'react' }, '', now)).toBe('');
  });
  it('글 속 {바꾸기}: 사람·채널·날짜·답변·질문 이름', () => {
    const t = fill('{사람}님 {채널} {날짜}\n{답변}\n품목: {품목} {없는칸}', {
      pname: '김민아',
      cname: '전체',
      date: '2026-12-01',
      dow: 2,
      ans: { 품목: '종이백', 수량: '3', 메모: '' },
    });
    expect(t).toBe('@김민아님 #전체 12/1 (화)\n• 품목: 종이백\n• 수량: 3\n품목: 종이백 {없는칸}');
  });
  it('글 속 {toString} 같은 이름은 그대로 둬요', () => {
    expect(fill('{toString} {constructor}', { ans: {} })).toBe('{toString} {constructor}');
  });
  it('반응: 새로 단 사람만', () => {
    expect(newReacts({ re: { ok: ['a'] } }, { re: { ok: ['a', 'b'], like: ['c'] } })).toEqual({
      ok: ['b'],
      like: ['c'],
    });
    expect(newReacts({ re: { ok: ['a', 'b'] } }, { re: { ok: ['a'] } })).toEqual({});
  });
});
