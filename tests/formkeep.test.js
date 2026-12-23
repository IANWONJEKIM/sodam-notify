/* ⌨️ 적던 값 지키기 (web/src/formkeep.js · 원제님 2026-12-23) */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { keepIt } from '../web/src/formkeep.js';

describe('다시 그릴 때 적던 값을 되살릴까', () => {
  it('데이터가 와서 그릴 땐 늘 그대로 — 앞서 버튼을 눌렀어도(저장 실패 안내 등)', () => {
    expect(keepIt({ click: false, acted: false, d0: '', d1: '' })).toBe(true);
    expect(keepIt({ click: false, acted: true, d0: '', d1: '' })).toBe(true);
  });
  it('적는 중에 남이 같은 값을 바꿔도 내가 적던 것이 먼저', () => {
    expect(keepIt({ click: false, acted: false, d0: '3', d1: '5' })).toBe(true);
  });
  it('저장 등을 누른 뒤 앱의 값이 바뀌었으면 새 값', () => {
    expect(keepIt({ click: false, acted: true, d0: '3', d1: '5' })).toBe(false);
  });
  it('버튼을 눌러 그릴 땐 새 화면대로 (다른 상품으로 옮겨 적히지 않게)', () => {
    expect(keepIt({ click: true, away: false, d0: '', d1: '' })).toBe(false);
  });
  it('다른 칸(목록·스레드·창)을 눌렀을 땐 그대로, 값이 바뀌었으면 새 값', () => {
    expect(keepIt({ click: true, away: true, d0: '', d1: '' })).toBe(true);
    expect(keepIt({ click: true, away: true, d0: 'a', d1: 'b' })).toBe(false);
  });
});

it('버튼을 누르면 기억을 통째로 비우던 예전 방식이 돌아오지 않게', () => {
  const dir = new URL('../web/src/ui/', import.meta.url);
  const src = readFileSync(new URL('render.js', dir), 'utf8');
  expect(src).not.toMatch(/DIRTY/);
  /* 메시지·스레드·떠 있는 창처럼 따로 다시 그리는 곳도 같은 장치를 써요 */
  for (const f of ['render.js', 'messages.js', 'overlay.js']) {
    expect(readdirSync(dir)).toContain(f);
    expect(readFileSync(new URL(f, dir), 'utf8')).toMatch(/snapFields\(/);
  }
});
