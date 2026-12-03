import { describe, it, expect } from 'vitest';
import { parseIcs, expand, seoulOf, gcalUrlOk } from '../functions/icsparse.js';

const wrap = (s) => 'BEGIN:VCALENDAR\r\n' + s.trim().split('\n').join('\r\n') + '\r\nEND:VCALENDAR\r\n';

describe('구글 캘린더 가져오기 (ics)', () => {
  it('구글 비공개 주소만 받아요', () => {
    expect(gcalUrlOk('https://calendar.google.com/calendar/ical/abc%40gmail.com/private-123/basic.ics')).toBe(true);
    expect(gcalUrlOk('http://calendar.google.com/calendar/ical/a/b/basic.ics')).toBe(false);
    expect(gcalUrlOk('https://evil.com/calendar/ical/a/b/basic.ics')).toBe(false);
    expect(gcalUrlOk('https://calendar.google.com.evil.com/calendar/ical/a/b/basic.ics')).toBe(false);
    expect(gcalUrlOk('https://calendar.google.com:8443/calendar/ical/a/b/basic.ics')).toBe(false);
  });
  it('시각 → 서울: UTC(Z)·서울·다른 시간대·종일', () => {
    expect(seoulOf('20261203T010000Z')).toEqual({ d: '2026-12-03', t: '10:00' });
    expect(seoulOf('20261203T235000Z')).toEqual({ d: '2026-12-04', t: '08:50' });
    expect(seoulOf('20261203T100000', { TZID: 'Asia/Seoul' })).toEqual({ d: '2026-12-03', t: '10:00' });
    expect(seoulOf('20261203T100000', { TZID: 'America/New_York' })).toEqual({ d: '2026-12-04', t: '00:00' });
    expect(seoulOf('20261203', { VALUE: 'DATE' })).toEqual({ d: '2026-12-03', t: '' });
  });
  it('반복: 매주 화·목 4번 · 매월 둘째 월요일 · 매월 마지막 날 · 2주마다', () => {
    expect(expand('2026-12-01', 'FREQ=WEEKLY;BYDAY=TU,TH;COUNT=4', '2027-12-31')).toEqual([
      '2026-12-01',
      '2026-12-03',
      '2026-12-08',
      '2026-12-10',
    ]);
    expect(expand('2026-12-14', 'FREQ=MONTHLY;BYDAY=2MO', '2027-02-28')).toEqual([
      '2026-12-14',
      '2027-01-11',
      '2027-02-08',
    ]);
    expect(expand('2026-12-31', 'FREQ=MONTHLY;BYMONTHDAY=-1', '2027-02-28')).toEqual([
      '2026-12-31',
      '2027-01-31',
      '2027-02-28',
    ]);
    expect(expand('2026-12-02', 'FREQ=WEEKLY;INTERVAL=2;UNTIL=20270101T000000Z', '2027-12-31')).toEqual([
      '2026-12-02',
      '2026-12-16',
      '2026-12-30',
    ]);
  });
  it('오래전에 시작한 매일 반복도 지금 기간 회차가 나와요', () => {
    const ics = wrap(`
BEGIN:VEVENT
UID:z
SUMMARY:아침 운동
DTSTART;TZID=Asia/Seoul:20200101T070000
RRULE:FREQ=DAILY
END:VEVENT
`);
    const L = parseIcs(ics, '2026-12-01', '2026-12-03');
    expect(L.map((x) => x.s)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
  });
  it('일정 목록: 종일 여러 날·빠진 회차·바뀐 회차·취소·기간 밖', () => {
    const ics = wrap(`
BEGIN:VEVENT
UID:a
SUMMARY:가족 여행
DTSTART;VALUE=DATE:20261210
DTEND;VALUE=DATE:20261213
END:VEVENT
BEGIN:VEVENT
UID:b
SUMMARY:필라테스
DTSTART;TZID=Asia/Seoul:20261201T190000
DTEND;TZID=Asia/Seoul:20261201T200000
RRULE:FREQ=WEEKLY;BYDAY=TU
EXDATE;TZID=Asia/Seoul:20261208T190000
END:VEVENT
BEGIN:VEVENT
UID:b
RECURRENCE-ID;TZID=Asia/Seoul:20261215T190000
SUMMARY:필라테스 (시간 바뀜)
DTSTART;TZID=Asia/Seoul:20261216T200000
DTEND;TZID=Asia/Seoul:20261216T210000
END:VEVENT
BEGIN:VEVENT
UID:c
SUMMARY:취소된 약속
STATUS:CANCELLED
DTSTART:20261205T030000Z
END:VEVENT
BEGIN:VEVENT
UID:d
SUMMARY:옛날 일
DTSTART:20250101T030000Z
END:VEVENT
`);
    expect(parseIcs(ics, '2026-12-01', '2026-12-22')).toEqual([
      { s: '2026-12-01', e: '', t1: '19:00', t2: '20:00', title: '필라테스' },
      { s: '2026-12-10', e: '2026-12-12', t1: '', t2: '', title: '가족 여행' },
      { s: '2026-12-16', e: '', t1: '20:00', t2: '21:00', title: '필라테스 (시간 바뀜)' },
      { s: '2026-12-22', e: '', t1: '19:00', t2: '20:00', title: '필라테스' },
    ]);
  });
  it('긴 줄 이어 붙이기·특수 글자', () => {
    const ics = wrap('BEGIN:VEVENT\nSUMMARY:회의\\, 매장\n  준비\nDTSTART:20261203T010000Z\nEND:VEVENT');
    expect(parseIcs(ics, '2026-12-01', '2026-12-31')[0].title).toBe('회의, 매장 준비');
  });
});
