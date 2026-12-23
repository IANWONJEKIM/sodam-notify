/* 🆕 새 버전 안내 (web/src/newver.js · 원제님 2026-12-23) */
import { describe, expect, it } from 'vitest';
import { isNew, verOf } from '../web/src/newver.js';

const page = (js, css) =>
  `<script type="module" crossorigin src="./assets/index-${js}.js"></script><link rel="stylesheet" crossorigin href="./assets/index-${css}.css">`;

describe('새 버전 안내', () => {
  it('파일 이름이 같으면 같은 버전 (순서·다른 글자가 달라도)', () => {
    const live = page('COxvzKvp', 'BiaY4rjm');
    const mine = `<link rel="stylesheet" href="./assets/index-BiaY4rjm.css"><p>그린 화면</p><script src="./assets/index-COxvzKvp.js"></script>`;
    expect(isNew(verOf(mine), verOf(live))).toBe(false);
  });
  it('코드나 모양 파일이 바뀌면 새 버전', () => {
    expect(isNew(verOf(page('aaa', 'bbb')), verOf(page('ccc', 'bbb')))).toBe(true);
    expect(isNew(verOf(page('aaa', 'bbb')), verOf(page('aaa', 'c-_c')))).toBe(true);
  });
  it('못 받았거나 다른 페이지(오류 화면)거나 개발 서버면 안내하지 않아요', () => {
    expect(isNew(verOf(page('aaa', 'bbb')), verOf(''))).toBe(false);
    expect(isNew(verOf(page('aaa', 'bbb')), verOf('<h1>404</h1>'))).toBe(false);
    expect(isNew(verOf('<script src="/app/src/main.js"></script>'), verOf(page('a', 'b')))).toBe(false);
  });
});
