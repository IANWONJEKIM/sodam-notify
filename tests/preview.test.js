// 링크 미리보기: 페이지 정보 뽑기 · 링크 찾기 (functions/preview.js)
import { describe, it, expect } from 'vitest';
import { parseMeta, findUrls } from '../functions/preview.js';

describe('링크 미리보기', () => {
  it('og 태그에서 제목·설명·사진·사이트', () => {
    const p = parseMeta(
      `<html><head><meta property="og:title" content="겨울 신상 &amp; 소품">
       <meta property="og:description" content="소담상회 12월 입고">
       <meta property="og:image" content="/img/a.jpg"><meta property="og:site_name" content="소담"></head></html>`,
      'https://shop.example.com/p/1',
    );
    expect(p).toEqual({
      u: 'https://shop.example.com/p/1',
      t: '겨울 신상 & 소품',
      d: '소담상회 12월 입고',
      i: 'https://shop.example.com/img/a.jpg',
      s: '소담',
    });
  });
  it('og가 없으면 <title>과 description, 사이트는 주소에서', () => {
    const p = parseMeta(
      `<title>  매장 안내 </title><meta name="description" content='영업 시간'>`,
      'https://www.example.kr/a',
    );
    expect(p.t).toBe('매장 안내');
    expect(p.d).toBe('영업 시간');
    expect(p.s).toBe('example.kr');
    expect(p.i).toBe('');
  });
  it('제목이 없으면 미리보기 안 해요 · http 사진은 빼요', () => {
    expect(parseMeta('<p>hi</p>', 'https://a.com')).toBeNull();
    expect(
      parseMeta('<title>a</title><meta property="og:image" content="http://x.com/i.jpg">', 'https://a.com').i,
    ).toBe('');
    expect(
      parseMeta('<title>a</title><meta property="og:image" content="javascript:alert(1)">', 'https://a.com').i,
    ).toBe('');
  });
  it('글에서 링크 찾기 (최대 2개, 끝 문장부호 빼고)', () => {
    expect(findUrls('이거 봐요 https://a.com/x, 그리고 https://b.com.')).toEqual(['https://a.com/x', 'https://b.com']);
    expect(findUrls('https://a.com https://a.com https://b.com https://c.com')).toEqual([
      'https://a.com',
      'https://b.com',
    ]);
    expect(findUrls('링크 없음')).toEqual([]);
  });
});
