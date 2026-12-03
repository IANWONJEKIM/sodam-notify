import { describe, it, expect } from 'vitest';
import { workDays, buildIcs, feedKey, fixedOn, addDay } from '../functions/calrules.js';

describe('내 캘린더 구독 주소(.ics)', () => {
  const me = { id: 'c1', dh: [{ f: '2026-12-01', d: [2, 4] }] }; /* 화·목 고정 */
  it('근무일: 고정 요일 + 배치(근무) − 뺌(x) − 승인된 휴무', () => {
    const sh = { '2026-12': { d: { '2026-12-03': { a: { c1: 'x' } }, '2026-12-05': { a: { c1: '근무' } } } } };
    /* 12/1 화 · 12/3 목(뺌) · 12/5 토(넣음) · 12/8 화(휴무 승인) · 12/10 목 */
    expect(workDays(me, sh, ['2026-12-08'], '2026-12-01', '2026-12-10')).toEqual([
      '2026-12-01',
      '2026-12-05',
      '2026-12-10',
    ]);
    expect(workDays(null, sh, [], '2026-12-01', '2026-12-10')).toEqual([]);
  });
  it('계약 종료·퇴사 뒤에는 고정 근무가 없어요', () => {
    expect(fixedOn({ ...me, ce: '2026-12-02' }, '2026-12-03')).toBe(false);
    expect(fixedOn({ ...me, gone: '2026-12-01' }, '2026-12-01')).toBe(false);
    expect(fixedOn(me, '2026-11-26')).toBe(false); /* 규칙 시작 전 */
  });
  it('.ics: 종일·시각 일정, 글자 이스케이프, 75바이트 접기', () => {
    const t = buildIcs(
      {
        name: '김민아',
        work: ['2026-12-01'],
        offs: ['2026-12-08'],
        mine: [{ id: 'm1', title: '병원, 치과; 예약', s: '2026-12-02', t1: '14:30', memo: '줄1\n줄2' }],
        events: [{ id: 'e1', title: '연말 행사 '.repeat(8), s: '2026-12-20', e: '2026-12-21' }],
      },
      Date.UTC(2026, 11, 1),
    );
    expect(t).toContain('DTSTART;VALUE=DATE:20261201\r\nDTEND;VALUE=DATE:20261202\r\nSUMMARY:🏪 근무');
    expect(t).toContain('SUMMARY:🌴 휴무');
    expect(t).toContain('DTSTART:20261202T053000Z'); /* 서울 14:30 = UTC 05:30 */
    expect(t).toContain('SUMMARY:병원\\, 치과\\; 예약');
    expect(t).toContain('DESCRIPTION:줄1\\n줄2');
    expect(t).toContain('DTEND;VALUE=DATE:20261222'); /* 이틀짜리 이벤트 */
    t.split('\r\n').forEach((l) => expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75));
    expect(t.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
  it('여러 날 내 일정은 종일로 끝나는 날까지 (시간이 있어도)', () => {
    const t = buildIcs(
      {
        name: '',
        work: [],
        offs: [],
        mine: [{ id: 'm2', title: '여행', s: '2026-12-10', e: '2026-12-12', t1: '09:00' }],
        events: [],
      },
      Date.UTC(2026, 11, 1),
    );
    expect(t).toContain('DTSTART;VALUE=DATE:20261210\r\nDTEND;VALUE=DATE:20261213\r\nSUMMARY:여행');
  });
  it('주소 열쇠 · 날짜 더하기', () => {
    const k = 'A'.repeat(32);
    expect(feedKey('/ical/' + k + '.ics')).toBe(k);
    expect(feedKey('/' + k)).toBe(k);
    expect(feedKey('/short.ics')).toBe('');
    expect(addDay('2026-12-31', 1)).toBe('2027-01-01');
  });
});
