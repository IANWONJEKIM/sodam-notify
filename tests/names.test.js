/* 상품 이름 바뀜 기록 (sheetparse.nameLog) — 포스에서 이름을 고쳐도 예전 매출을 지금 상품에 잇기 */
import { describe, it, expect } from 'vitest';
import { nameLog } from '../functions/sheetparse.js';

const row = (id, n) => [id, n, '', '', '', 0, 0, 1, '', '', ''];

describe('상품 이름 바뀜', () => {
  it('처음엔 기록만 하고 옛 이름은 없음', () => {
    const r = nameLog(null, [row('1', '모공 포어 패트 (60매)'), row('2', '디퓨저')]);
    expect(r.last).toEqual({ 1: '모공 포어 패트 (60매)', 2: '디퓨저' });
    expect(r.al).toEqual({});
  });
  it('같은 ID 이름이 바뀌면 옛 이름 → ID', () => {
    const a = nameLog(null, [row('1', '모공 포어 패트 (60매)')]);
    const b = nameLog(a, [row('1', '모공 포어 패드 (60매)')]);
    expect(b.al).toEqual({ '모공 포어 패트 (60매)': '1' });
    expect(b.last['1']).toBe('모공 포어 패드 (60매)');
    /* 한 번 더 바꿔도 처음 이름까지 남음 */
    const c = nameLog(b, [row('1', '포어 패드 60매')]);
    expect(c.al).toEqual({ '모공 포어 패트 (60매)': '1', '모공 포어 패드 (60매)': '1' });
  });
  it('띄어쓰기·대소문자만 다르면 안 남김 (화면이 원래 그렇게 맞춰요)', () => {
    const a = nameLog(null, [row('1', 'Tea Bag')]);
    expect(nameLog(a, [row('1', 'teabag')]).al).toEqual({});
  });
  it('옛 이름을 다른 상품이 지금 쓰고 있으면 지움', () => {
    const a = nameLog(null, [row('1', 'A'), row('2', 'B')]);
    const b = nameLog(a, [row('1', 'A2'), row('2', 'B')]);
    expect(b.al).toEqual({ A: '1' });
    const c = nameLog(b, [row('1', 'A2'), row('2', 'B'), row('3', 'A')]);
    expect(c.al).toEqual({});
  });
  it('손으로 넣은 옛 이름은 그대로, ID 없는 줄은 건너뜀', () => {
    const r = nameLog({ last: {}, al: { 패트: '9' } }, [row('', '이름만'), row('9', '패드')]);
    expect(r.al).toEqual({ 패트: '9' });
    expect(r.last).toEqual({ 9: '패드' });
  });
});
