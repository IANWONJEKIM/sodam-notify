import { describe, it, expect, vi } from 'vitest';
import { render, setRenderer, fromData } from '../web/src/redraw.js';
import { listen, unlisten } from '../web/src/listen.js';

describe('모아서 그리기 (redraw.js · 검수 2026-12-29)', () => {
  it('데이터가 여러 개 와도 한 번 · 버튼은 바로 · 버튼으로 그렸으면 또 안 그림', () => {
    vi.useFakeTimers();
    let n = 0;
    setRenderer(() => n++);
    const got = fromData(() => render());
    for (let i = 0; i < 10; i++) got();
    expect(n).toBe(0);
    vi.advanceTimersByTime(60);
    expect(n).toBe(1);
    got();
    render();
    expect(n).toBe(2);
    vi.advanceTimersByTime(200);
    expect(n).toBe(2);
    vi.useRealTimers();
  });
  it('받기가 오류를 내도 다음 버튼은 바로 그림', () => {
    let n = 0;
    setRenderer(() => n++);
    expect(() =>
      fromData(() => {
        throw new Error('x');
      })(),
    ).toThrow('x');
    render();
    expect(n).toBe(1);
  });
  it('listen 으로 받은 데이터는 모아서', () => {
    vi.useFakeTimers();
    let n = 0,
      send;
    setRenderer(() => n++);
    listen('t:r', { onSnapshot: (f) => ((send = f), () => {}) }, () => render());
    send({});
    send({});
    vi.advanceTimersByTime(60);
    expect(n).toBe(1);
    unlisten('t:r');
    vi.useRealTimers();
  });
});
