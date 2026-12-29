import { describe, it, expect } from 'vitest';
import { offBlock, workN, weDay } from '../functions/offrules.js';

/* 2027-01-05 = 화요일 · 2027-01-09 = 토요일 · 2027-01-01 = 신정(금) */
const TUE = '2027-01-05',
  SAT = '2027-01-09';
const crew = [1, 2, 3, 4, 5, 6].map((i) => ({ id: 'k' + i, name: '직원' + i, email: `p${i}@x.com` }));
const work = (n) => Object.fromEntries(crew.slice(0, n).map((c) => [c.id, '종일']));
const off = (i, o = {}) => ({ crew: 'k' + i, name: '직원' + i, date: TUE, st: 'ok', ...o });
const chk = (o) => offBlock({ k: TUE, kind: '', me: 'k1', crew, a: work(6), offs: [], ...o });

describe('휴무 신청 제한', () => {
  it('휴무·반차는 서로 겹치면 안 돼요 (승인 대기도) · 반려와 다른 날은 괜찮아요', () => {
    expect(chk({})).toBe('');
    expect(chk({ offs: [off(2)] })).toBe('직원2 님 휴무와 겹쳐요');
    expect(chk({ kind: 'am', offs: [off(2, { kind: 'pm', st: 'wait' })] })).toBe(
      '직원2 님 오후 반차(승인 대기)와 겹쳐요',
    );
    expect(chk({ offs: [off(2, { st: 'no' }), off(3, { date: SAT })] })).toBe('');
  });
  it('Early Off 는 Early Off 끼리만 겹쳐요', () => {
    expect(chk({ offs: [off(2, { kind: 'early' })] })).toBe('');
    expect(chk({ kind: 'early', offs: [off(2, { kind: 'am' })] })).toBe('');
    expect(chk({ kind: 'early', offs: [off(2, { kind: 'early' })] })).toBe('직원2 님 Early Off와 겹쳐요');
  });
  it('Early Off 근무 인원: 평일 5명 · 주말·공휴일 6명', () => {
    expect(chk({ kind: 'early', a: work(5) })).toBe('');
    expect(chk({ kind: 'early', a: work(4) })).toBe('근무 인원이 4명이에요 (평일 5명 이상 가능)');
    expect(chk({ kind: 'early', k: SAT, a: work(6) })).toBe('');
    expect(chk({ kind: 'early', k: SAT, a: work(5) })).toContain('주말·공휴일 6명');
    expect(chk({ kind: 'early', a: {} })).toContain('근무 배치가 없어');
    expect(chk({ a: {} })).toBe('');
    expect(weDay('2027-01-01')).toBe(true);
  });
  it('인원: 휴무(대기 포함)는 빼고 반차는 세요 · 같은 Gmail 두 줄은 한 명', () => {
    const d = { k: TUE, crew, a: work(6), offs: [off(2, { st: 'wait' }), off(3, { kind: 'am' })] };
    expect(workN(d)).toBe(5);
    const two = [...crew, { id: 'k9', name: '직원1', email: 'p1@x.com' }];
    expect(workN({ ...d, crew: two, a: { ...work(6), k9: '종일' }, offs: [] })).toBe(6);
  });
  it('내 신청(옛 줄 포함)과 퇴사자는 겹침이 아니에요', () => {
    const two = [...crew, { id: 'k9', email: 'p1@x.com' }];
    expect(chk({ crew: two, offs: [off(9), off(1)] })).toBe('');
    expect(chk({ crew: crew.map((c) => (c.id === 'k2' ? { ...c, gone: TUE } : c)), offs: [off(2)] })).toBe('');
  });
});
