import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { listen, unlisten, unlistenAll, listening, listenKeys } from '../web/src/listen.js';

/* 가짜 쿼리: onSnapshot 이 끄기 함수를 돌려줘요 */
function fakeQ(log, name) {
  return {
    onSnapshot(...a) {
      log.push(['on', name, a.length, typeof a[0]]);
      return () => log.push(['off', name]);
    },
  };
}

describe('구독 한 곳 (listen.js)', () => {
  it('같은 열쇠로 다시 켜면 예전 것을 먼저 끔', () => {
    const log = [];
    listen('t:a', fakeQ(log, 1), () => {});
    listen('t:a', fakeQ(log, 2), () => {});
    expect(log).toEqual([
      ['on', 1, 2, 'function'],
      ['off', 1],
      ['on', 2, 2, 'function'],
    ]);
    expect(listening('t:a')).toBe(true);
    unlisten('t:a');
    unlisten('t:a');
    expect(log.filter((x) => x[0] === 'off').length).toBe(2);
    expect(listening('t:a')).toBe(false);
  });
  it('옵션은 맨 앞에 넣어 줌 (includeMetadataChanges)', () => {
    const log = [];
    listen('t:o', fakeQ(log, 1), () => {}, null, { includeMetadataChanges: true });
    expect(log[0]).toEqual(['on', 1, 3, 'object']);
    unlisten('t:o');
  });
  it('앞글자로 한꺼번에 · 다른 기능은 그대로', () => {
    const log = [];
    listen('cal:a', fakeQ(log, 'a'), () => {});
    listen('cal:b', fakeQ(log, 'b'), () => {});
    listen('pp:c', fakeQ(log, 'c'), () => {});
    unlistenAll('cal:');
    expect(listenKeys()).toEqual(['pp:c']);
    unlistenAll();
    expect(listenKeys()).toEqual([]);
    expect(log.filter((x) => x[0] === 'off').map((x) => x[1])).toEqual(['a', 'b', 'c']);
  });
});

/* 앱 코드는 onSnapshot 을 직접 부르지 않고 listen() 만 써요 (검수 5단계) — 예외: listen.js 자신, 정산 iframe 다리(settle.js) */
describe('구조', () => {
  it('web/src 에 onSnapshot 직접 호출이 없음', () => {
    const dir = path.join(__dirname, '../web/src');
    const files = [];
    const walk = (d) =>
      fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (p.endsWith('.js')) files.push(p);
      });
    walk(dir);
    const bad = [];
    files.forEach((f) => {
      const rel = path.relative(dir, f).replace(/\\/g, '/');
      if (rel === 'listen.js') return;
      fs.readFileSync(f, 'utf8')
        .split('\n')
        .forEach((l, i) => {
          if (!/\.onSnapshot\(/.test(l)) return;
          if (rel === 'settle.js' && /return (ref|q)\.onSnapshot\(/.test(l)) return;
          bad.push(rel + ':' + (i + 1));
        });
    });
    expect(bad).toEqual([]);
  });
});
