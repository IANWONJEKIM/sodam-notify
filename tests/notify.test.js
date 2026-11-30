// 알림 받을 사람 규칙 테스트 (functions/decide.js · 서버와 앱이 같이 씀)
import { describe, it, expect } from 'vitest';
import { ntState, shouldNotify, spanOk, seoul } from '../functions/decide.js';

/* 한국 시각으로 2026-12-01(화) hh:mm 의 ms */
const at = (hh, mm = 0, day = 1) => Date.UTC(2026, 11, day, hh - 9, mm);
const me = 'uMe';
const msg = (extra = {}) => ({ kind: 'c', men: [], uid: 'uOther', ...extra });

describe('알림 시간', () => {
  it('기본은 매일 11:00~20:00', () => {
    expect(seoul(at(10, 59)).day).toBe(2);
    expect(ntState({}, at(10, 59)).on).toBe(false);
    expect(ntState({}, at(11, 0)).on).toBe(true);
    expect(ntState({}, at(19, 59)).on).toBe(true);
    expect(ntState({}, at(20, 0)).on).toBe(false);
  });
  it('최소 9시간', () => {
    expect(spanOk('11:00', '20:00')).toBe(true);
    expect(spanOk('12:00', '20:00')).toBe(false);
    expect(spanOk('22:00', '07:00')).toBe(true);
  });
  it('밤을 넘기는 시간대', () => {
    const p = { nt: { from: '22:00', to: '07:00' } };
    expect(ntState(p, at(23)).on).toBe(true);
    expect(ntState(p, at(3)).on).toBe(true);
    expect(ntState(p, at(12)).on).toBe(false);
  });
  it('휴무 요일: 휴무일에도 받기를 끄면 안 받고, 켜면 받아요', () => {
    expect(ntState({ nt: { off: [2] } }, at(12)).why).toBe('dayoff');
    expect(ntState({ nt: { off: [2], offOK: true } }, at(12)).on).toBe(true);
    expect(ntState({ nt: { off: [3] } }, at(12)).on).toBe(true);
  });
  it('잠깐 끄기 · 끄기', () => {
    expect(ntState({ nt: { pause: at(13) } }, at(12)).why).toBe('pause');
    expect(ntState({ nt: { pause: at(11) } }, at(12)).on).toBe(true);
    expect(ntState({ nt: { mode: 'off' } }, at(12)).why).toBe('off');
  });
});

describe('받을 사람', () => {
  const r = (prefs = {}, mute = false) => ({ prefs, mute });
  it('보낸 사람에게는 안 보내요', () => {
    expect(shouldNotify(r(), msg({ uid: me }), me, at(12))).toBe(false);
  });
  it('모든 새 메시지 / 멘션·DM만', () => {
    expect(shouldNotify(r(), msg(), me, at(12))).toBe(true);
    expect(shouldNotify(r({ nt: { mode: 'men' } }), msg(), me, at(12))).toBe(false);
    expect(shouldNotify(r({ nt: { mode: 'men' } }), msg({ men: [me] }), me, at(12))).toBe(true);
    expect(shouldNotify(r({ nt: { mode: 'men' } }), msg({ men: ['*'] }), me, at(12))).toBe(true);
    expect(shouldNotify(r({ nt: { mode: 'men' } }), msg({ kind: 'd' }), me, at(12))).toBe(true);
  });
  it('음소거한 채널은 나를 직접 부를 때만', () => {
    expect(shouldNotify(r({}, true), msg(), me, at(12))).toBe(false);
    expect(shouldNotify(r({}, true), msg({ men: ['*'] }), me, at(12))).toBe(false);
    expect(shouldNotify(r({}, true), msg({ men: [me] }), me, at(12))).toBe(true);
  });
  it('스레드는 참여한 사람·부른 사람만', () => {
    expect(shouldNotify(r(), msg({ kind: 'thread' }), me, at(12))).toBe(false);
    expect(shouldNotify(r(), msg({ kind: 'thread', mine: true }), me, at(12))).toBe(true);
    expect(shouldNotify(r(), msg({ kind: 'thread', men: [me] }), me, at(12))).toBe(true);
  });
  it('알림 시간 밖에는 안 보내요 · DM 그래도 알리기는 허용한 사람에게만', () => {
    expect(shouldNotify(r(), msg(), me, at(22))).toBe(false);
    expect(shouldNotify(r(), msg({ kind: 'd' }), me, at(22))).toBe(false);
    expect(shouldNotify(r(), msg({ kind: 'd', urg: true }), me, at(22))).toBe(true);
    expect(shouldNotify(r({ nt: { urgOK: false } }), msg({ kind: 'd', urg: true }), me, at(22))).toBe(false);
    expect(shouldNotify(r(), msg({ urg: true }), me, at(22))).toBe(false);
    expect(shouldNotify(r({ nt: { mode: 'off' } }), msg({ kind: 'd', urg: true }), me, at(12))).toBe(false);
  });
});

describe('키워드 · 업무 댓글', () => {
  const r = (prefs = {}, mute = false) => ({ prefs, mute });
  const kw = { nt: { mode: 'men', kw: ['입고', 'POS'] } };
  it('멘션·DM만이어도 키워드가 들어 있으면 받아요 (대소문자 상관없이)', () => {
    expect(shouldNotify(r(kw), msg({ text: '오늘 입고 3박스' }), me, at(12))).toBe(true);
    expect(shouldNotify(r(kw), msg({ text: 'pos 켜 주세요' }), me, at(12))).toBe(true);
    expect(shouldNotify(r(kw), msg({ text: '점심 뭐 먹지' }), me, at(12))).toBe(false);
  });
  it('음소거한 채널은 키워드로도 안 받아요 · 알림 시간 밖도 안 받아요', () => {
    expect(shouldNotify(r(kw, true), msg({ text: '입고' }), me, at(12))).toBe(false);
    expect(shouldNotify(r(kw), msg({ text: '입고' }), me, at(22))).toBe(false);
  });
  it('업무 댓글은 담당자·만든 사람(mine)과 부른 사람만', () => {
    expect(shouldNotify(r(), msg({ kind: 'thread', mine: true, text: '확인했어요' }), me, at(12))).toBe(true);
    expect(shouldNotify(r(), msg({ kind: 'thread', text: '확인했어요' }), me, at(12))).toBe(false);
  });
});
