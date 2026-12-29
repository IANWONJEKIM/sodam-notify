import { describe, it, expect } from 'vitest';
import {
  typeOf,
  planOf,
  halfOfType,
  renameShifts,
  judge,
  missOf,
  dayMark,
  distM,
  geoCheck,
  okHM,
  hmToMs,
  outToMs,
  kstMin,
  kstDay,
} from '../functions/attrules.js';

const T = [
  { id: '종일', from: '10:30', to: '19:30' },
  { id: '오픈', from: '10:30', to: '15:00' },
];
/* 2026-12-20 한국 시각 h:m → ms */
const at = (h, m, k) => hmToMs(k || '2026-12-20', String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'));

describe('출퇴근 규칙', () => {
  it('한국 시각', () => {
    expect(kstMin(at(10, 31))).toBe(631);
    expect(kstDay(at(0, 10))).toBe('2026-12-20');
    expect(kstDay(at(23, 59))).toBe('2026-12-20');
  });
  it('근무 종류: 배치 값 → 명단 기본 → 첫 종류 · 예전 "근무"는 기본', () => {
    expect(typeOf({}, '오픈', T)).toBe('오픈');
    expect(typeOf({ dt: '오픈' }, '근무', T)).toBe('오픈');
    expect(typeOf({}, '근무', T)).toBe('종일');
    expect(typeOf({ dt: '없는 종류' }, '', T)).toBe('종일');
    expect(typeOf({}, '', [])).toBe('');
  });
  it('근무 계획: 근무 아님·종일 휴무는 없음 · 반차·Early Off는 시각을 옮겨요', () => {
    expect(planOf({}, '', false, T, null)).toBe(null);
    expect(planOf({}, '', true, T, { kind: '' })).toBe(null);
    expect(planOf({}, '', true, T, null)).toEqual({ t: '종일', from: '10:30', to: '19:30', kind: '' });
    expect(planOf({}, '오픈', true, T, null).to).toBe('15:00');
    expect(planOf({}, '', true, T, { kind: 'am' }).from).toBe('15:00');
    expect(planOf({}, '', true, T, { kind: 'pm' }).to).toBe('15:00');
    expect(planOf({}, '', true, T, { kind: 'early' }).to).toBe('17:30');
    expect(planOf({}, '', true, T, { kind: 'am' }, { amT: '14:00' }).from).toBe('14:00');
    expect(planOf({}, '', true, [{ id: 'x' }], null).from).toBe('');
  });
  it('반차 시각은 근무 종류마다 · 안 적은 종류는 예전 공통 값 (원제님 2026-12-23)', () => {
    const T2 = [{ id: '종일', from: '10:30', to: '19:30', am: '15:30', pm: '14:30' }, T[1]];
    const old = { amT: '14:00', pmT: '13:00' };
    expect(planOf({}, '', true, T2, { kind: 'am' }, old)).toMatchObject({ from: '15:30', to: '19:30' });
    expect(planOf({}, '', true, T2, { kind: 'pm' }, old)).toMatchObject({ from: '10:30', to: '14:30' });
    expect(planOf({}, '오픈', true, T2, { kind: 'am' }, old).from).toBe('14:00');
    expect(planOf({}, '오픈', true, T2, { kind: 'pm' }, old).to).toBe('13:00');
    expect(halfOfType({}, null)).toEqual({ am: '15:00', pm: '15:00', early: '' });
  });
  it('Early Off 시각도 근무 종류마다 · 안 적으면 2시간 일찍 (원제님 2026-12-23)', () => {
    const T3 = [Object.assign({ early: '18:00' }, T[0]), T[1]];
    expect(planOf({}, '', true, T3, { kind: 'early' })).toMatchObject({ from: '10:30', to: '18:00' });
    expect(planOf({}, '오픈', true, T3, { kind: 'early' }).to).toBe('13:00');
    expect(planOf({}, '', true, T3, { kind: 'pm' }).to).toBe('15:00');
    expect(halfOfType(T3[0]).early).toBe('18:00');
    expect(halfOfType(T3[1]).early).toBe('13:00');
  });
  it('종류 이름을 바꾸면 그 이름으로 넣은 칸만 같이', () => {
    const d = {
      '2026-12-01': { a: { a1: '오픈', a2: '종일', a3: 'x' }, b: { a1: 'A' } },
      '2026-12-02': { a: { a2: '근무' } },
      '2026-12-03': {},
    };
    expect(renameShifts(d, '오픈', '오전')).toEqual({ '2026-12-01': { a: { a1: '오전' } } });
    expect(renameShifts(d, '마감', '저녁')).toBe(null);
    expect(renameShifts(undefined, '오픈', '오전')).toBe(null);
  });
  it('지각·조퇴: 유예 5분 · 일찍 퇴근', () => {
    const p = planOf({}, '', true, T, null);
    expect(judge({ in: at(10, 35) }, p).late).toBe(0);
    expect(judge({ in: at(10, 36) }, p).late).toBe(6);
    expect(judge({ in: at(10, 40) }, p, 0).late).toBe(10);
    expect(judge({ in: at(10, 20), out: at(19, 0) }, p).early).toBe(30);
    expect(judge({ in: at(10, 20), out: at(19, 40) }, p).early).toBe(0);
    expect(judge({ in: at(11, 0) }, null)).toEqual({ late: 0, early: 0 });
    expect(judge({ in: at(10, 0), out: at(0, 30, '2026-12-21') }, p).early).toBe(0);
  });
  it('누락: 지난 근무일만', () => {
    const p = planOf({}, '', true, T, null);
    expect(missOf(p, null, '2026-12-19', '2026-12-20')).toBe('in');
    expect(missOf(p, { in: 1 }, '2026-12-19', '2026-12-20')).toBe('out');
    expect(missOf(p, { in: 1, out: 2 }, '2026-12-19', '2026-12-20')).toBe('');
    expect(missOf(p, null, '2026-12-20', '2026-12-20')).toBe('');
    expect(missOf(null, null, '2026-12-19', '2026-12-20')).toBe('');
  });
  it('거리·GPS 확인', () => {
    const shop = { lat: 37.5446, lng: 127.0559 };
    expect(distM(shop, shop)).toBe(0);
    expect(distM(shop, { lat: 37.5455, lng: 127.0559 })).toBeGreaterThan(95);
    expect(distM(shop, { lat: 37.5455, lng: 127.0559 })).toBeLessThan(105);
    const geo = Object.assign({ on: true, r: 100 }, shop);
    expect(geoCheck({ on: false }, null).ok).toBe(true);
    expect(geoCheck({ on: true }, shop).why).toBe('unset');
    expect(geoCheck(geo, null).why).toBe('nopos');
    expect(geoCheck(geo, Object.assign({ acc: 500 }, shop)).why).toBe('acc');
    expect(geoCheck(geo, Object.assign({ acc: 30 }, shop))).toEqual({ ok: true, d: 0, why: '' });
    const far = geoCheck(geo, { lat: 37.548, lng: 127.0559, acc: 20 });
    expect(far.ok).toBe(false);
    expect(far.why).toBe('far');
    expect(far.d).toBeGreaterThan(300);
  });
  it('고치기 시각', () => {
    expect(okHM('09:05')).toBe(true);
    expect(okHM('')).toBe(true);
    expect(okHM('24:00')).toBe(false);
    expect(okHM('9:05')).toBe(false);
    expect(kstMin(hmToMs('2026-12-20', '19:30'))).toBe(1170);
  });
  it('퇴근 시각 수정: 새벽 6시 전은 다음 날 (예전엔 출근보다 앞이라 0시간·조퇴로 셌음)', () => {
    const k = '2026-12-20',
      p = planOf({}, '', true, T, null),
      a = { in: hmToMs(k, '10:25'), out: outToMs(k, '00:30') };
    expect(a.out).toBe(at(0, 30, '2026-12-21'));
    expect(judge(a, p)).toEqual({ late: 0, early: 0 });
    expect(outToMs(k, '05:59')).toBe(at(5, 59, '2026-12-21'));
    expect(outToMs(k, '06:00')).toBe(at(6, 0));
    expect(outToMs(k, '19:30')).toBe(at(19, 30));
    expect(outToMs(k, '')).toBe(0);
  });
});
describe('직원별 근태 한 칸', () => {
  const p = { t: '종일', from: '10:30', to: '19:30', kind: '' },
    j0 = { late: 0, early: 0 },
    T0 = '2026-12-28',
    a = { in: 1, out: 2 };
  const m = (d, k) => dayMark({ p, a: null, j: j0, m: '', off: false, ...d }, k, T0);
  it('기록이 있는 날', () => {
    expect(m({ a }, '2026-12-20')).toBe('o');
    expect(m({ a, j: { late: 9, early: 0 } }, '2026-12-20')).toBe('l');
    expect(m({ a, j: { late: 0, early: 9 } }, '2026-12-20')).toBe('e');
    expect(m({ a, j: { late: 9, early: 9 } }, '2026-12-20')).toBe('le');
    expect(m({ a: { in: 1 } }, T0)).toBe('n');
    expect(m({ a: { in: 1 }, j: { late: 9, early: 0 } }, T0)).toBe('l');
    expect(m({ a, p: null }, '2026-12-20')).toBe('o');
    expect(m({ a, p: null, off: true }, '2026-12-20')).toBe('o');
  });
  it('기록이 없는 날', () => {
    expect(m({ m: 'in' }, '2026-12-20')).toBe('m');
    expect(m({}, '2026-12-20')).toBe('u');
    expect(m({}, T0)).toBe('f');
    expect(m({}, '2026-12-30')).toBe('f');
    expect(m({ p: null, off: true }, '2026-12-20')).toBe('v');
    expect(m({ p: null }, '2026-12-20')).toBe('');
  });
});
