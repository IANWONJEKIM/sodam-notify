import { describe, it, expect } from 'vitest';
import { sheetOk, pinHash, pinOk, mailCheck, mailOk } from '../functions/settlerules.js';

describe('정산 규칙', () => {
  it('예전 앱이 읽던 시트·범위만 읽어요', () => {
    expect(sheetOk('1_Gq8Vm8xY_farkQm6HNFOLUAJFLVgxynuzEXRzlSE3Y', "'상품 리스트(토스 포스 양식)'!A1:I3000")).toBe(
      true,
    );
    expect(sheetOk('1cbS8c9f7zPaRhSnNfiHI2YgbCGnWGT-ZK9W0FnsKULY', "'주문상품'!A2:J")).toBe(true);
    expect(sheetOk('1_Gq8Vm8xY_farkQm6HNFOLUAJFLVgxynuzEXRzlSE3Y', "'다른탭'!A1:Z9")).toBe(false);
    expect(sheetOk('someoneelse', "'주문상품'!A2:J")).toBe(false);
  });
  it('PIN: 숫자 4자리 · 소금이 다르면 해시도 달라요', () => {
    expect(pinOk('0526')).toBe(true);
    expect(pinOk('12a4')).toBe(false);
    expect(pinHash('a', '1234')).not.toBe(pinHash('b', '1234'));
  });
  it('메일 확인', () => {
    expect(mailOk('a@b.com')).toBe(true);
    expect(mailOk('a@b.ccom')).toBe(false);
    expect(
      mailCheck({
        to: ['a@b.com'],
        subject: '정산',
        body: '본문',
        attachments: [{ filename: 'x.xlsx', content: 'QUJD' }],
      }),
    ).toBe('');
    expect(mailCheck({ to: [], subject: 'x' })).toMatch(/받는 사람/);
    expect(mailCheck({ to: ['bad'], subject: 'x' })).toMatch(/형식/);
  });
});
