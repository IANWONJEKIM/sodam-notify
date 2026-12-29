import { describe, it, expect } from 'vitest';
import { lvOn, lvCost, annQuota, monQuota, lvBal, lvCheck, lvType, offWord, offBack } from '../functions/leaverules.js';

const cfg = { on: true, ann: 15, mon: 1 };
const M = { t: 'mon' };
const E = 'a@x.com';
const off = (date, lt, kind, st) => ({ email: E, date, lt, kind: kind || '', st: st || 'ok' });

describe('연차·월차 계산', () => {
  it('켜기·관리 안 함', () => {
    expect(lvOn({ on: false }, {})).toBe(false);
    expect(lvOn(cfg, { no: true })).toBe(false);
    expect(lvOn(cfg, undefined)).toBe(true);
  });
  it('하루 쓰는 양: 종일 1 · 반차 0.5 · Early Off 0', () => {
    expect(lvCost({})).toBe(1);
    expect(lvCost({ kind: 'am' })).toBe(0.5);
    expect(lvCost({ kind: 'pm' })).toBe(0.5);
    expect(lvCost({ kind: 'early' })).toBe(0);
  });
  it('연차: 기본값 · 사람별 · 입사한 해는 남은 달만큼 · 조정', () => {
    expect(annQuota(cfg, {}, '', 2026)).toBe(15);
    expect(annQuota(cfg, { ann: 10 }, '', 2026)).toBe(10);
    expect(annQuota(cfg, {}, '2026-07-20', 2026)).toBe(7.5);
    expect(annQuota(cfg, {}, '2026-12-01', 2026)).toBe(1);
    expect(annQuota(cfg, {}, '2027-01-02', 2026)).toBe(0);
    expect(annQuota(cfg, {}, '2020-03-01', 2026)).toBe(15);
    expect(annQuota(cfg, { adj: { 2026: -2 } }, '', 2026)).toBe(13);
    expect(annQuota({ on: true }, {}, '', 2026)).toBe(15);
  });
  it('월차: 입사 전 달은 0', () => {
    expect(monQuota(cfg, M, '2026-07-20', '2026-06')).toBe(0);
    expect(monQuota(cfg, M, '2026-07-20', '2026-07')).toBe(1);
    expect(monQuota(cfg, { t: 'mon', mon: 2 }, '', '2026-07')).toBe(2);
    expect(monQuota(cfg, { t: 'mon', adj: { '2026-07': -1 } }, '', '2026-07')).toBe(0);
    expect(monQuota(cfg, { t: 'mon', adj: { '2026-07': -1 } }, '', '2026-08')).toBe(1);
  });
  it('한 사람은 연차 또는 월차 하나만', () => {
    expect(lvType(cfg, {})).toBe('ann');
    expect(lvType({ ...cfg, t: 'mon' }, {})).toBe('mon');
    expect(lvType({ ...cfg, t: 'mon' }, { t: 'ann' })).toBe('ann');
    expect(monQuota(cfg, {}, '', '2026-07')).toBe(0);
    expect(annQuota(cfg, M, '', 2026)).toBe(0);
    expect(lvCheck(cfg, M, '', [], E, ['2026-03-20'], '', 'ann')).toMatch('대상이 아니에요');
    expect(lvCheck(cfg, {}, '', [], E, ['2026-03-20'], '', 'mon')).toMatch('대상이 아니에요');
  });
  it('남은 날: 반려는 빼고 · 대기는 미리 빼요 · 무급은 안 셈', () => {
    const offs = [
      off('2026-03-02', 'ann'),
      off('2026-03-03', 'ann', 'am', 'wait'),
      off('2026-03-04', 'ann', '', 'no'),
      off('2026-03-05', 'free'),
      off('2026-03-06', 'mon'),
      off('2025-12-30', 'ann'),
      { ...off('2026-03-09', 'ann'), email: 'b@x.com' },
    ];
    const b = lvBal(cfg, {}, '', offs, E, '2026-03-20');
    expect(b.ann).toMatchObject({ q: 15, u: 1.5, left: 13.5 });
    expect(lvBal(cfg, M, '', offs, E, '2026-03-20').mon).toMatchObject({ q: 1, u: 1, left: 0 });
  });
  it('신청 막기: 월차는 달마다 · 연차는 해마다', () => {
    const offs = [off('2026-03-06', 'mon')];
    expect(lvCheck(cfg, M, '', offs, E, ['2026-03-20'], '', 'mon')).toMatch('3월 월차가 부족해요');
    expect(lvCheck(cfg, M, '', offs, E, ['2026-04-20'], '', 'mon')).toBe('');
    expect(lvCheck(cfg, M, '', offs, E, ['2026-04-20', '2026-04-21'], '', 'mon')).toMatch('4월');
    expect(lvCheck(cfg, M, '', offs, E, ['2026-04-20', '2026-04-21'], 'am', 'mon')).toBe('');
    expect(lvCheck(cfg, M, '', offs, E, ['2026-03-20'], 'early', 'mon')).toBe('');
    expect(lvCheck(cfg, {}, '', offs, E, ['2026-03-20'], '', 'free')).toBe('');
    expect(lvCheck(cfg, { ann: 1 }, '', [], E, ['2026-03-20', '2026-03-21'], '', 'ann')).toMatch('2026년 연차');
    expect(lvCheck(cfg, { ann: 1 }, '', [], E, ['2026-12-31', '2027-01-02'], '', 'ann')).toBe('');
    expect(lvCheck({ on: false }, {}, '', [], E, ['2026-03-20'], '', 'ann')).toBe('');
    expect(lvCheck(cfg, {}, '', [], E, ['2026-03-20'], '', '')).toMatch('선택해');
  });
});

describe('알림에 쓰는 종류 이름 (원제님 2026-12-29)', () => {
  it('반차·Early Off 는 휴무라고 하지 않아요', () => {
    expect(['am', 'pm', 'early', ''].map((kind) => offWord({ kind }))).toEqual([
      '오전 반차',
      '오후 반차',
      'Early Off',
      '휴무',
    ]);
    expect(offWord({})).toBe('휴무');
    expect(offBack({ kind: 'early' })).toBe('원래 근무 시간으로 돌아와요');
    expect(offBack({})).toBe('근무로 돌아와요');
  });
});
