import { describe, it, expect } from 'vitest';
import { healthStep, healthState, OK_EVERY, WARN_AFTER } from '../functions/healthrules.js';

const T = 1_800_000_000_000;
describe('서버 작업 상태 (검수 A3)', () => {
  it('성공은 30분마다 한 번만 써요', () => {
    expect(healthStep({}, { ok: true }, T, 'd').patch).toEqual({ ok: T, fails: 0 });
    expect(healthStep({ ok: T, fails: 0 }, { ok: true }, T + 60000, 'd').patch).toBe(null);
    expect(healthStep({ ok: T, fails: 0 }, { ok: true }, T + OK_EVERY, 'd').patch.ok).toBe(T + OK_EVERY);
  });
  it('실패하면 바로 쓰고, 다시 성공하면 실패 수를 0으로', () => {
    const f = healthStep({ ok: T }, { ok: false, err: '시트 오류' }, T + 60000, 'd');
    expect(f.patch).toMatchObject({ ok: T, err: '시트 오류', fails: 1 });
    expect(f.warn).toBe(false);
    const r = healthStep(f.patch, { ok: true }, T + 120000, 'd');
    expect(r.patch).toMatchObject({ ok: T + 120000, fails: 0 });
  });
  it('하루 넘게 성공이 없으면 그날 한 번만 알려요', () => {
    const p = { ok: T, fails: 5, err: 'x' };
    const a = healthStep(p, { ok: false, err: 'x' }, T + WARN_AFTER, '2027-01-02');
    expect(a.warn).toBe(true);
    const b = healthStep(a.patch, { ok: false, err: 'x' }, T + WARN_AFTER + 60000, '2027-01-02');
    expect(b.warn).toBe(false);
    const c = healthStep(b.patch, { ok: false, err: 'x' }, T + 2 * WARN_AFTER, '2027-01-03');
    expect(c.warn).toBe(true);
  });
  it('성공한 적이 없으면 처음 실패한 때부터 하루', () => {
    const a = healthStep({}, { ok: false, err: 'x' }, T, 'd1');
    expect(a.warn).toBe(false);
    expect(healthStep(a.patch, { ok: false, err: 'x' }, T + WARN_AFTER, 'd2').warn).toBe(true);
  });
  it('화면 표시: 정상·실패 중·오래 소식 없음', () => {
    expect(healthState({ ok: T, fails: 0 }, T + 60000)).toBe('ok');
    expect(healthState({ ok: T, fails: 2 }, T + 60000)).toBe('err');
    expect(healthState({ ok: T, fails: 0 }, T + 4 * OK_EVERY)).toBe('old');
    expect(healthState(undefined, T)).toBe('old');
  });
});
