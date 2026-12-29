/* 📤 일별 매출 → 구글 시트 규칙 (원제님 2026-12-05) */
import { describe, it, expect } from 'vitest';
import {
  dayoutRows,
  patchRows,
  readFor,
  writeOk,
  NO_WRITE,
  DAYOUT_HEAD,
  formCols,
  findForm,
  formWrites,
  colName,
} from '../functions/dayoutrules.js';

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
  it('영업 안 한 12/28 매출·건수는 12/29 줄에 더해요 (다음 날 이후 다시 써도 그대로)', () => {
    const S = {
        '2026-12-28': { orders: 2, gross: 1000 },
        '2026-12-29': { orders: 3, gross: 500 },
      },
      E = { '2026-12-28': { orders: 1, sales: 70 }, '2026-12-29': { orders: 1, sales: 30 } },
      want = [
        ['2026-12-28', 0, 0, 0, 0],
        ['2026-12-29', 5, 1500, 2, 100],
      ];
    expect(dayoutRows(S, E, '2026-12-29')).toEqual(want);
    /* 12/30 에 '어제·오늘'만 고쳐 쓸 때도 12/28 을 같이 읽어요 */
    const days = ['2026-12-29', '2026-12-30'];
    expect(readFor(days)).toEqual(['2026-12-29', '2026-12-30', '2026-12-28']);
    expect(patchRows(want, S, E, days)).toEqual([...want, ['2026-12-30', 0, 0, 0, 0]]);
    expect(readFor(['2026-12-30', '2026-12-31'])).toEqual(['2026-12-30', '2026-12-31']);
  });
  it('읽기만 하는 시트·연동 원본 시트엔 안 써요', () => {
    NO_WRITE.forEach((id) => expect(writeOk(id, [])).toBe(false));
    expect(
      writeOk('1cbS8c9f7zPaRhSnNfiHI2YgbCGnWGT-ZK9W0FnsKULY', ['1cbS8c9f7zPaRhSnNfiHI2YgbCGnWGT-ZK9W0FnsKULY']),
    ).toBe(false);
    expect(writeOk('abcdefghijklmnopqrstuvwxyz123', [])).toBe(true);
    expect(writeOk('짧음', [])).toBe(false);
  });
  /* 원제님 시트 '매출 기입' 탭 모양 그대로 */
  const HEAD = ['날짜', '요일', '소담상회 결제건수', '소담상회 매출(할인제외)', '소담이츠 결제건수', '소담이츠 매출'];
  it('양식 머리글 찾기 (띄어쓰기·괄호 상관없이)', () => {
    expect(formCols(HEAD)).toEqual({ date: 0, sc: 2, ss: 3, ec: 4, es: 5 });
    expect(formCols(['날짜', '매출'])).toBe(null);
    const f = findForm([
      { title: '메모', rows: [['아무거나']] },
      { title: '매출 기입', rows: [HEAD, ['2026-12-01', '화']] },
    ]);
    expect(f).toEqual({ tab: '매출 기입', hr: 1, cols: { date: 0, sc: 2, ss: 3, ec: 4, es: 5 } });
    expect(colName(0)).toBe('A');
    expect(colName(25)).toBe('Z');
    expect(colName(26)).toBe('AA');
  });
  it('양식에 쓰기: 오늘까지 날짜 줄만 · 날짜 없는 줄·오늘 뒤 줄은 안 써요 · 월요일 빠진 줄도 날짜로 맞춰요', () => {
    const f = { tab: '매출 기입', hr: 1, cols: { date: 0, sc: 2, ss: 3, ec: 4, es: 5 } };
    const below = [
      ['2026-12-01', '화', '10', '364400'],
      ['2026-12-02', '수'],
      ['', '', '메모 줄'],
      ['2026-12-04', '금'],
      ['2026-12-05', '토'],
    ];
    const rows = [
      ['2026-12-01', 10, 364400, 7, 109000],
      ['2026-12-02', 7, 165200, 10, 80500],
      ['2026-12-04', 13, 286300, 4, 36000],
    ];
    const w = formWrites(f, below, rows, '2026-12-04');
    expect(w.map((x) => x.range)).toEqual(['C2:C3', 'D2:D3', 'E2:E3', 'F2:F3', 'C5:C5', 'D5:D5', 'E5:E5', 'F5:F5']);
    expect(w[1].values).toEqual([[364400], [165200]]);
    expect(w[7].values).toEqual([[36000]]);
    expect(formWrites(f, below, rows, '2026-11-30')).toEqual([]);
  });
});
