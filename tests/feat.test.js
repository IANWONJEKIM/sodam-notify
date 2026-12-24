/* 🔌 기능 켜고 끄기: 모든 기능을 하나씩 껐다 켜 봐요 (원제님 2026-12-24 '켜기가 안 되던 때가 많았으니 각별히') */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import {
  FEATS,
  isOn,
  swOn,
  blockedBy,
  stopsWith,
  offPatch,
  tabOn,
  TAB_FEATS,
  BIZ_FEAT,
  ACT_FEAT,
} from '../functions/featrules.js';
import { BIZ } from '../functions/bizrules.js';

/* Firestore set(…, {merge:true}) 와 같은 합치기 (지도 안쪽까지, 안 적은 칸은 남음) */
const merge = (a, b) => {
  const o = { ...a };
  for (const k in b)
    o[k] =
      b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])
        ? merge(o[k] && typeof o[k] === 'object' ? o[k] : {}, b[k])
        : b[k];
  return o;
};
const KEYS = FEATS.map((f) => f.k);

describe('기능 켜고 끄기', () => {
  it('이름이 겹치지 않고, 필요한 기능은 모두 목록에 있어요 (서로 물리지 않음)', () => {
    expect(new Set(KEYS).size).toBe(KEYS.length);
    const walk = (k, seen) => {
      expect(seen).not.toContain(k);
      (FEATS.find((f) => f.k === k).need || []).forEach((n) => {
        expect(KEYS).toContain(n);
        walk(n, [...seen, k]);
      });
    };
    KEYS.forEach((k) => walk(k, []));
  });
  it('처음(아무것도 안 적힘)엔 모두 켜짐', () => {
    KEYS.forEach((k) => {
      expect(isOn({}, k)).toBe(true);
      expect(isOn(undefined, k)).toBe(true);
    });
  });
  it.each(KEYS)('%s: 끄면 꺼지고, 다시 켜면 반드시 켜져요 (저장 방식 그대로 세 번)', (k) => {
    let doc = { unit: 'q', geo: { on: true } };
    for (let i = 0; i < 3; i++) {
      doc = merge(doc, offPatch(k, false));
      expect(isOn(doc.off, k)).toBe(false);
      doc = merge(doc, offPatch(k, true));
      expect(isOn(doc.off, k)).toBe(true);
    }
    /* 다른 설정·다른 기능은 그대로 */
    expect(doc.unit).toBe('q');
    expect(doc.geo.on).toBe(true);
    KEYS.forEach((x) => expect(isOn(doc.off, x)).toBe(true));
  });
  it('전부 끄고 전부 켜도 모두 돌아와요 (순서 상관없이)', () => {
    for (const order of [KEYS, [...KEYS].reverse()]) {
      let doc = {};
      order.forEach((k) => (doc = merge(doc, offPatch(k, false))));
      KEYS.forEach((k) => expect(isOn(doc.off, k)).toBe(false));
      order.forEach((k) => (doc = merge(doc, offPatch(k, true))));
      KEYS.forEach((k) => expect(isOn(doc.off, k)).toBe(true));
    }
  });
  it('이어진 기능: 발주를 끄면 입고/검수도 쉬고, 다시 켜면 예전 상태 그대로', () => {
    expect(stopsWith({}, 'order')).toEqual(['입고/검수']);
    expect(isOn({ order: true }, 'rcv')).toBe(false);
    expect(swOn({ order: true }, 'rcv')).toBe(true);
    expect(blockedBy({ order: true }, 'rcv')).toEqual(['발주']);
    expect(isOn({ order: false }, 'rcv')).toBe(true);
    /* 입고를 따로 꺼 둔 채면 발주를 다시 켜도 입고는 꺼진 그대로 */
    expect(isOn({ order: false, rcv: true }, 'rcv')).toBe(false);
    expect(stopsWith({ rcv: true }, 'order')).toEqual([]);
    expect(stopsWith({}, 'cal')).toEqual(['휴무 신청', '휴게조', '출퇴근']);
  });
  it('예전 PEOPLE 기능 8개의 이름을 그대로 써요 (저장해 둔 값이 이어지게)', () => {
    ['okr', 'ck', 'eval', 'oo', 'kudo', 'att', 'card', 'cl'].forEach((k) => expect(KEYS).toContain(k));
  });
  it('탭은 안의 기능이 하나라도 켜져 있으면 보여요', () => {
    const all = (t) => Object.fromEntries(TAB_FEATS[t].map((k) => [k, true]));
    Object.keys(TAB_FEATS).forEach((t) => {
      expect(tabOn({}, t)).toBe(true);
      expect(tabOn(all(t), t)).toBe(false);
      TAB_FEATS[t].forEach((k) => expect(KEYS).toContain(k));
    });
    expect(tabOn({ inv: true, order: true, mv: true }, 'stock')).toBe(true);
    expect(tabOn({ board: true }, 'board')).toBe(true);
    ['home', 'act', 'admin'].forEach((t) =>
      expect(tabOn(Object.fromEntries(KEYS.map((k) => [k, true])), t)).toBe(true),
    );
  });
  it('업무 알림 종류마다 기능이 정해져 있고, 버튼 표의 이름도 목록에 있어요', () => {
    BIZ.forEach((b) => expect(KEYS).toContain(BIZ_FEAT[b[0]]));
    Object.values(ACT_FEAT).forEach((k) => expect(KEYS).toContain(k));
  });
  it('people/cfg.off 를 직접 읽는 곳은 없어요 (모두 featrules 로)', () => {
    const bad = [];
    for (const dir of ['web/src', 'functions'])
      for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js') && x !== 'featrules.js' && x !== 'feat.js')) {
        const s = fs.readFileSync(dir + '/' + f, 'utf8');
        if (/cfg\(\)\.off\b|\((?:cfg|c)\.off \|\| \{\}\)|= cfg\.off\b/.test(s)) bad.push(f);
      }
    expect(bad).toEqual([]);
  });
});
