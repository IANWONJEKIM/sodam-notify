import { describe, it, expect } from 'vitest';
import { hookKey, readBody, rateNext, HOOK_LIMIT } from '../functions/hookrules.js';

const K = 'a'.repeat(32);
describe('들어오는 웹훅 규칙', () => {
  it('주소 열쇠: 경로 끝 또는 ?k=, 모양이 맞을 때만', () => {
    expect(hookKey('/' + K, {})).toBe(K);
    expect(hookKey('/hook/' + K, {})).toBe(K);
    expect(hookKey('/', { k: K })).toBe(K);
    expect(hookKey('/short', {})).toBe('');
    expect(hookKey('/' + 'a'.repeat(30) + '../x', {})).toBe('');
    expect(hookKey('', {})).toBe('');
  });
  it('받은 내용: JSON · 폼(객체) · 글 · 버퍼', () => {
    expect(readBody({ text: ' 안녕 ', n: 3, o: { a: 1 } })).toEqual({
      text: '안녕',
      fields: { text: ' 안녕 ', n: '3', o: '{"a":1}' },
    });
    expect(readBody({ message: '재고 부족' }).text).toBe('재고 부족');
    expect(readBody('그냥 글').text).toBe('그냥 글');
    expect(readBody(Buffer.from('{"text":"버퍼"}')).text).toBe('버퍼');
    expect(readBody(undefined, '{"content":"raw"}').text).toBe('raw');
    expect(readBody([1, 2]).text).toBe('');
    expect(readBody({ text: 'x'.repeat(5000) }).text.length).toBe(4000);
    /* 형식 표시 없이 보낸 글·JSON 은 폼으로 잘못 읽혀 와요 → 원래 바이트로 다시 읽기 */
    expect(readBody({ '{"text":"x"}': '' }, Buffer.from('{"text":"x"}')).text).toBe('x');
    expect(readBody({ 안녕: '' }, Buffer.from('안녕')).text).toBe('안녕');
    expect(readBody({}, Buffer.from('그냥 글')).text).toBe('그냥 글');
    /* 진짜 폼(a=1&b=2)은 그대로 칸으로 */
    expect(readBody({ a: '1', b: '2' }, Buffer.from('a=1&b=2')).fields).toEqual({ a: '1', b: '2' });
  });
  it('1분에 30번까지', () => {
    const t = 60000 * 100;
    let p = null;
    for (let i = 0; i < HOOK_LIMIT; i++) {
      p = rateNext(p, t + i);
      expect(p.ok).toBe(true);
    }
    expect(rateNext(p, t + 100).ok).toBe(false);
    expect(rateNext(p, t + 60000).ok).toBe(true);
  });
});
