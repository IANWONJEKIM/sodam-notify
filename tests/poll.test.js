import { describe, it, expect } from 'vitest';
import { makePoll, isOpen, cleanSel, applyVote, addOpt, notVoted, topLine } from '../functions/pollrules.js';

const NOW = 1_800_000_000_000;
const mk = (x) => makePoll(Object.assign({ q: '점심 뭐 먹을까', opts: ['김밥', '라면', '떡볶이'] }, x), 'uA', NOW);

describe('투표 규칙', () => {
  it('만들기: 제목·항목 2개 이상 · 같은 항목은 하나로 · 마감은 30일 안', () => {
    const p = mk();
    expect(p.o.map((x) => x.t)).toEqual(['김밥', '라면', '떡볶이']);
    expect(p).toMatchObject({ multi: false, anon: false, add: false, end: 0, done: false, n: 0, by: 'uA', who: {} });
    expect(() => mk({ q: '  ' })).toThrow('제목');
    expect(() => mk({ opts: ['김밥', ' 김밥 ', ''] })).toThrow('2개 이상');
    expect(() => mk({ opts: Array.from({ length: 11 }, (_, i) => 'a' + i) })).toThrow('10개');
    expect(() => mk({ end: NOW + 1000 })).toThrow('뒤로');
    expect(() => mk({ end: NOW + 31 * 864e5 })).toThrow('30일');
    expect(mk({ end: NOW + 3600e3 }).end).toBe(NOW + 3600e3);
    expect(mk({ anon: true }).who).toBeUndefined();
  });
  it('고르기: 범위 · 겹침 · 하나만', () => {
    const p = mk();
    expect(cleanSel(p, [1])).toEqual([1]);
    expect(cleanSel(p, [])).toEqual([]);
    expect(() => cleanSel(p, [0, 1])).toThrow('하나만');
    expect(() => cleanSel(p, [3])).toThrow('없는');
    expect(() => cleanSel(p, ['x'])).toThrow('없는');
    expect(cleanSel(mk({ multi: true }), [2, 0, 2])).toEqual([0, 2]);
  });
  it('투표·바꾸기·취소: 표 수와 참여 인원, 이름(익명이 아니면)', () => {
    let p = mk({ multi: true });
    p = applyVote(p, [], [0, 1], 'uA');
    p = applyVote(p, [], [0], 'uB');
    expect(p.o.map((x) => x.n)).toEqual([2, 1, 0]);
    expect(p.n).toBe(2);
    expect(p.who).toEqual({ 0: ['uA', 'uB'], 1: ['uA'] });
    p = applyVote(p, [0, 1], [2], 'uA');
    expect(p.o.map((x) => x.n)).toEqual([1, 0, 1]);
    expect(p.n).toBe(2);
    expect(p.who).toEqual({ 0: ['uB'], 2: ['uA'] });
    p = applyVote(p, [0], [], 'uB');
    expect(p.n).toBe(1);
    expect(p.who).toEqual({ 2: ['uA'] });
  });
  it('익명: 이름을 남기지 않아요', () => {
    const p = applyVote(mk({ anon: true }), [], [1], 'uB');
    expect(p.o[1].n).toBe(1);
    expect(p.who).toBeUndefined();
    expect(JSON.stringify(p)).not.toContain('uB');
    expect(JSON.stringify(addOpt(Object.assign(p, { add: true }), '짜장', 'uB'))).not.toContain('uB');
  });
  it('항목 더하기: 허용했거나 만든 사람 · 겹침 · 20개까지', () => {
    const p = mk();
    expect(() => addOpt(p, '짜장', 'uB')).toThrow('추가할 수 없어요');
    expect(addOpt(p, '짜장', 'uA').o[3]).toEqual({ t: '짜장', n: 0, by: 'uA' });
    const q = mk({ add: true });
    expect(() => addOpt(q, '김밥', 'uB')).toThrow('이미');
    let r = q;
    for (let i = 0; i < 17; i++) r = addOpt(r, 'x' + i, 'uB');
    expect(() => addOpt(r, 'y', 'uB')).toThrow('20개');
  });
  it('마감·안 한 사람·결과 한 줄', () => {
    expect(isOpen(mk(), NOW)).toBe(true);
    expect(isOpen(mk({ end: NOW + 120e3 }), NOW + 200e3)).toBe(false);
    expect(isOpen(Object.assign(mk(), { done: true }), NOW)).toBe(false);
    expect(notVoted(['uA', 'uB', 'uC', 'uB'], ['uB'])).toEqual(['uA', 'uC']);
    let p = applyVote(mk(), [], [1], 'uA');
    expect(topLine(p)).toBe('라면 1표 · 1명 참여');
    p = applyVote(p, [], [0], 'uB');
    expect(topLine(p)).toBe('김밥, 라면 1표 (같은 표) · 2명 참여');
    expect(topLine(mk())).toBe('아무도 투표하지 않았어요');
  });
});
