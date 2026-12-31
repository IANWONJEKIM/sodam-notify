/* 📱 앱과 함께 배포되는 사용설명서(web/public/manual) · 공개 저장소라 개인정보도 여기서 막아요 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { impBad, mark, withGuide, SCREENS } from '../functions/manualrules.js';

const DIR = 'web/public/manual/',
  RAW = fs.readFileSync(DIR + 'app.json', 'utf8'),
  P = JSON.parse(RAW).pages,
  B = P.flatMap((p) => p.b),
  hits = (re) => [...RAW.matchAll(re)].map((m) => m[1]);

describe('사용설명서 파일', () => {
  it('모양이 맞고 페이지가 겹치지 않아요', () => {
    const files = Object.fromEntries(B.filter((b) => b.f).map((b) => [b.f, 1]));
    expect(impBad({ kind: 'sodam-manual', pages: P.map((p) => ({ ...p, g: 'app', h: 'x' })), files })).toBe('');
    expect(new Set(P.map((p) => p.id)).size).toBe(P.length);
    P.forEach((p) => expect(p.at).toMatch(/^\d{4}-\d\d-\d\d$/));
  });
  it('링크가 있는 페이지·화면으로 가요', () => {
    const ids = P.map((p) => p.id);
    expect(hits(/\]\(m:([\w-]+)\)/g).filter((x) => !ids.includes(x))).toEqual([]);
    expect(hits(/\]\(a:([\w-]+)\)/g).filter((x) => !(x in SCREENS))).toEqual([]);
  });
  it('쓰는 사진은 모두 있고, 안 쓰는 사진은 없어요', () => {
    const use = [...new Set(B.map((b) => b.f).filter(Boolean))].sort();
    expect(
      fs
        .readdirSync(DIR)
        .filter((f) => f !== 'app.json')
        .sort(),
    ).toEqual(use);
  });
  it('전화번호·메일·긴 번호가 없어요', () => {
    const T = JSON.stringify(P.map((p) => [p.t, p.b.map((b) => [b.x, b.r])]));
    expect(T.match(/\d{2,4}-\d{3,4}-\d{4}|[\w.]+@[\w-]+\.\w+|\d{7,}/g)).toBe(null);
  });
});

describe('사용설명서 합치기 (withGuide)', () => {
  const g = (t) => {
      const p = { id: 'app-1', g: 'app', ord: 10, t, b: [{ t: 'p', x: t }] };
      return { ...p, mk: mark(p) };
    },
    one = (D, G) => withGuide(D, G).filter((p) => p.id === 'app-1');
  it('예전에 가져온 설명서 대신 앱과 함께 온 것을 보여요', () => {
    const D = [
      { id: 'app-1', g: 'app', t: '옛', imp: 'x', ed: false, rev: 'r1' },
      { id: 'app-9', g: 'app', t: '없어진 페이지', imp: 'x', ed: false },
      { id: 'my', g: 'app', t: '직접 추가' },
      { id: 's', g: 'shop', t: '매장', imp: 'x' },
    ];
    expect(one(D, [g('새')])).toMatchObject([{ t: '새', auto: true, rev: 'r1' }]);
    expect(
      withGuide(D, [g('새')])
        .map((p) => p.id)
        .sort(),
    ).toEqual(['app-1', 'my', 's']);
  });
  it('직접 수정한 페이지는 그대로, 그 뒤 바뀐 때만 알려요', () => {
    const D = [{ id: 'app-1', g: 'app', t: '내 글', imp: g('가').mk, ed: true }];
    expect(one(D, [g('가')])).toMatchObject([{ t: '내 글', stale: false }]);
    expect(one(D, [g('나')])).toMatchObject([{ t: '내 글', stale: true }]);
  });
  it('설명서를 못 읽으면 저장된 페이지 그대로', () => {
    const D = [{ id: 'app-1', g: 'app', t: '옛', imp: 'x' }];
    expect(withGuide(D, [])).toBe(D);
    expect(withGuide(D, null)).toBe(D);
  });
});
