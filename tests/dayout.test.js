/* 📤 일별 매출 → 구글 시트 규칙 (원제님 2026-12-05) */
import { describe, it, expect } from 'vitest';
import { dayoutRows, patchRows, writeOk, NO_WRITE, DAYOUT_HEAD } from '../functions/dayoutrules.js';

const sang = {
  '2026-12-01': { orders: 3, sales: 90000, disc: 1000, gross: 91000 },
  '2026-12-03': { orders: 2, sales: 50000, disc: 500 } /* 예전 기록: gross 없으면 매출+할인 */,
};
const eats = { '2026-12-02': { orders: 4, sales: 36000, disc: 0, gross: 36000 } };

describe('일별 매출 시트', () => {
  it('머리글 5칸', () => expect(DAYOUT_HEAD.length).toBe(5));
  it('첫 기록 날부터 날마다 · 없는 날 0 · 할인 포함 매출 = gross (없으면 매출+할인)', () => {
    expect(dayoutRows(sang, eats, '2026-12-04')).toEqual([
      ['2026-12-01', 3, 91000, 0, 0],
      ['2026-12-02', 0, 0, 4, 36000],
      ['2026-12-03', 2, 50500, 0, 0],
      ['2026-12-04', 0, 0, 0, 0],
    ]);
    expect(dayoutRows({}, {}, '2026-12-04')).toEqual([]);
  });
  it('최근 날만 고쳐 넣고 날짜 순', () => {
    const rows = dayoutRows(sang, eats, '2026-12-03');
    const p = patchRows(rows, { '2026-12-04': { orders: 1, sales: 1000, gross: 1000 } }, {}, [
      '2026-12-03',
      '2026-12-04',
    ]);
    expect(p.map((r) => r[0])).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    expect(p[2]).toEqual(['2026-12-03', 0, 0, 0, 0]);
    expect(p[3]).toEqual(['2026-12-04', 1, 1000, 0, 0]);
  });
  it('읽기만 하는 시트·연동 원본 시트엔 안 써요', () => {
    NO_WRITE.forEach((id) => expect(writeOk(id, [])).toBe(false));
    expect(
      writeOk('1cbS8c9f7zPaRhSnNfiHI2YgbCGnWGT-ZK9W0FnsKULY', ['1cbS8c9f7zPaRhSnNfiHI2YgbCGnWGT-ZK9W0FnsKULY']),
    ).toBe(false);
    expect(writeOk('abcdefghijklmnopqrstuvwxyz123', [])).toBe(true);
    expect(writeOk('짧음', [])).toBe(false);
  });
});
