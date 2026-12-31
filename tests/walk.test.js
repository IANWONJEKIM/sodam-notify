/* 👣 고객 동선 기록 계산 (functions/walkrules.js) */
import { describe, it, expect } from 'vitest';
import * as W from '../functions/walkrules.js';
const T = 1_800_000_000_000,
  s = (n) => T + n * 1000,
  A = { id: 'a', no: 'A' },
  B = { id: 'b', no: 'B' },
  F = { id: 'f', no: 'F' },
  mk = () => W.newWalk({ party: 2, fr: true }, T);

describe('동선 기록', () => {
  it('입장 → 구역 → 해제 → 2층 → 상품 들고 1층 → 퇴장: 길과 머문 시간', () => {
    const w = mk();
    expect(W.nowAt(w)).toEqual({ fl: '1F', cur: '', since: T });
    W.tapZone(w, A, '1F', s(10));
    W.tapZone(w, B, '1F', s(40)); /* 다른 구역 = 앞 구역은 여기까지 */
    W.tapZone(w, B, '1F', s(100)); /* 같은 구역 = 해제 */
    expect(W.nowAt(w)).toEqual({ fl: '1F', cur: '', since: s(100) });
    W.goFloor(w, false, s(130));
    W.tapZone(w, F, '2F', s(140));
    W.goFloor(w, true, s(200));
    W.tapZone(w, A, '1F', s(210));
    const d = W.walkDoc(w, 'buy', s(230), '2027-01-15', 'u1');
    expect(W.steps(d, d.end).map((x) => (x.t === 'z' ? [x.n, x.ms / 1000] : [x.t, x.b]))).toEqual([
      ['A', 30],
      ['B', 60],
      ['up', false],
      ['F', 60],
      ['dn', true],
      ['A', 20],
    ]);
    expect(W.visits(d)).toEqual({ a: 2, b: 1, f: 1 });
    expect(d).toMatchObject({ start: T, end: s(230), party: 2, fr: true, st: false, out: 'buy', by: 'u1' });
    expect(d.z).toEqual({ a: { n: 'A', fl: '1F' }, b: { n: 'B', fl: '1F' }, f: { n: 'F', fl: '2F' } });
    expect(JSON.stringify(d)).not.toContain('undefined');
  });
  it('손이 떨려 두 번 눌린 것은 한 번으로 · 층을 옮기자마자 눌린 것도 무시', () => {
    const w = mk();
    W.tapZone(w, A, '1F', s(1));
    expect(W.tapZone(w, A, '1F', s(1) + 200)).toBe(false);
    expect(W.nowAt(w).cur).toBe('a');
    expect(W.goFloor(w, false, s(5))).toBe(true);
    expect(W.goFloor(w, true, s(5) + 150)).toBe(false);
    expect(W.nowAt(w).fl).toBe('2F');
    expect(W.tapZone(w, A, '1F', s(9))).toBe(false); /* 다른 층 구역 */
  });
  it('마지막 취소는 하나씩, 해제·층 이동도 되돌아가요', () => {
    const w = mk();
    W.tapZone(w, A, '1F', s(1));
    W.tapZone(w, A, '1F', s(9));
    W.goFloor(w, false, s(12));
    W.undo(w);
    expect(W.nowAt(w).fl).toBe('1F');
    W.undo(w);
    expect(W.nowAt(w)).toEqual({ fl: '1F', cur: 'a', since: s(1) });
    W.undo(w);
    expect(W.undo(w)).toBe(false);
    expect(W.walkDoc(w, 'lost', s(20), 'd', 'u').z).toEqual({}); /* 취소한 구역 이름은 안 남아요 */
  });
  it('멈출 수 있는 칸: 진열대와 이름 있는 구조물 (기둥·창고·이름 없는 칸은 뺌)', () => {
    const ok = (no, ob) => W.canStop({ no, ob });
    expect([ok('A'), ok('계산대', true), ok('테라스', true)]).toEqual([true, true, true]);
    expect([ok('', true), ok('기둥', true), ok('창고A', true), ok('계단', true)]).toEqual([false, false, false, false]);
    expect(ok('벽면 진열')).toBe(true); /* 진열대면 이름과 상관없이 */
  });
  it('오래 안 누른 기록 · 시간 글자', () => {
    const w = mk();
    expect(W.isStale(w, s(60))).toBe(false);
    expect(W.isStale(w, T + W.STALE + 1)).toBe(true);
    expect([W.dur(48000), W.dur(60000), W.dur(372000)]).toEqual(['48초', '1분', '6분 12초']);
    expect(W.whoTxt({ party: 4, st: true })).toBe('4명 이상 · 유모차');
  });
});

describe('모아 보기 (고객 분석·발길)', () => {
  const Z = ['a', 'b', 'c', 'd', 'e'].map((x) => ({ id: x, n: x.toUpperCase(), fl: '1F', ob: false }));
  Z.push({ id: 'f', n: 'F', fl: '2F', ob: false });
  /* L = [구역 id | 'up' | 'dn', 초] */
  const doc = (out, end, L, party = 1) => ({
    out,
    party,
    start: T,
    end: s(end),
    ev: [
      { t: 'in', at: T },
      ...L.map(([x, n]) => (x === 'up' || x === 'dn' ? { t: x, at: s(n) } : { t: 'z', z: x, at: s(n) })),
    ],
    z: Object.fromEntries([...Z, { id: 'old', n: '옛구역', fl: '1F' }].map((z) => [z.id, { n: z.n, fl: z.fl }])),
  });
  it('팀 기준 비율 · 시간은 중앙값 · 놓침은 빼고 · 모름은 빈손 비율에서 빼기', () => {
    const R = W.walkAgg(
      [
        doc(
          'buy',
          100,
          [
            ['a', 10],
            ['b', 30],
            ['a', 50],
          ],
          2,
        ),
        doc('none', 300, [
          ['a', 0],
          ['up', 100],
          ['f', 150],
        ]),
        doc('unk', 200, [['old', 20]]),
        doc('lost', 9999, [['c', 10]]),
      ],
      Z,
    );
    expect(R).toMatchObject({
      n: 3,
      lost: 1,
      ppl: 4,
      ms: 200000,
      buy: 1,
      none: 1,
      empty: 0.5,
      fl: { '1F': 3, '2F': 1 },
    });
    const z = (n) => R.zs.find((x) => x.n === n);
    /* 두 번 멈춰도 한 팀, 시간은 더해서: 70초·100초 → 85초 */
    expect(z('A')).toMatchObject({ t: 2, N: 3, ms: 85000, lv: '' });
    expect(z('F')).toMatchObject({ t: 1, N: 1, r: 1 }); /* 2층은 2층에 간 팀 중 */
    expect(z('C').t).toBe(0);
    expect(z('옛구역')).toMatchObject({ gone: true, t: 1 });
    expect(R.paths).toEqual([{ a: null, b: { n: 'A', fl: '1F' }, n: 2 }]);
  });
  it('기록이 없으면 비율은 없음(0% 아님)', () => {
    expect(W.walkAgg([], Z)).toMatchObject({ n: 0, ms: null, up: null, empty: null });
  });
  it('30팀부터, 우연이 아닐 만한 차이만 색을 붙여요 · 판매가 적은 곳만 인사이트', () => {
    const mk = (n) =>
      Array.from({ length: n }, (_, i) =>
        doc('none', 60, [
          ['a', 1],
          ...(i % 5
            ? []
            : [
                ['b', 9],
                ['c', 20],
              ]),
        ]),
      );
    expect(W.walkAgg(mk(29), Z).zs.every((z) => !z.lv)).toBe(true);
    /* 새로 만든 구역: 만들기 전에 다녀간 팀은 분모에서 뺌 */
    const late = 'xzzzzzzzzabcd',
      N = (z) => W.walkAgg(mk(40), Z.concat({ id: z, n: '새', fl: '1F' })).zs.find((q) => q.id === z);
    expect([N(late).N, N(late).lv]).toEqual([0, '']);
    expect(N('x00000000abcd').N).toBe(40);
    const R = W.walkAgg(mk(40), Z),
      lv = Object.fromEntries(R.zs.map((z) => [z.id, z.lv]));
    /* 다섯 팀 중 한 팀만 잠깐 멈춘 b 는 팀당 체류시간이 평균보다 뚜렷하게 짧음 */
    expect(lv).toMatchObject({ a: 'hi', b: 'lo', d: 'lo', f: '' });
    expect(R.zs.find((z) => z.id === 'b').pt).toBeCloseTo((8 / 40) * 11000, 6);
    const f = (lv) => ({ a: { lv, rel: -0.4, now: ['가', '나'] } });
    expect(W.walkHints(R, f(''), () => 1)).toEqual([]);
    const H = W.walkHints(R, f('lo'), (b) => (b === '나' ? 3 : 1));
    expect(H).toHaveLength(1);
    expect(H[0].t).toContain('40팀 중 40팀(100%)');
    expect(H[0].t).toContain('나 3곳은 판매를 나눠 계산');
    expect(H[0].t).not.toContain('가 1곳');
  });
  it('비교하기 차이: 한쪽 기록이 없으면 비교 없음', () => {
    const X = W.walkAgg([doc('buy', 60, [['a', 1]])], Z),
      R = W.walkDiff(X, W.walkAgg([], Z));
    expect(R.map((r) => r.d)).toEqual([1, null, null, null]);
  });

  /* 이전 관찰 기록 (구역 id o1… = 그때 이름) */
  const od = (L, end = 100) => ({
    ...doc('none', end, L),
    old: true,
    z: { o1: { n: 'FAN', fl: '1F' }, o2: { n: 'HOM', fl: '1F' }, o3: { n: 'TOP', fl: '2F' } },
  });
  const zz = (R, id) => R.zs.find((z) => z.id === id);
  it('이전 기록: 지금 여러 곳이면 나눠 세고, 이어지지 않은 구역은 분모에서도 빼요', () => {
    const L = [
        od([
          ['o1', 10],
          ['o2', 40],
        ]),
        od([
          ['o1', 0],
          ['o1', 50],
        ]),
        doc('buy', 60, [['c', 0]]),
      ],
      R = W.walkAgg(L, Z, { o1: { fx: ['a', 'b'] }, o2: { fx: ['a'] } });
    expect(R).toMatchObject({ n: 3, old: 2, fl: { '1F': 3, '2F': 0 } });
    /* 첫 팀: 'a'에 확실히(HOM) → 1, 둘째 팀: 반 */
    expect(zz(R, 'a')).toMatchObject({ t: 1.5, N: 3, sp: 2 });
    expect(zz(R, 'b')).toMatchObject({ t: 1, N: 3, sp: 2 });
    /* 이전 구역과 안 이어진 c 는 새 기록 1팀만 놓고 봐요 (3팀 중 1팀이 아니라) */
    expect(zz(R, 'c')).toMatchObject({ t: 1, N: 1, r: 1, sp: 1 });
    expect(R.paths).toEqual([{ a: null, b: { n: 'A·B', fl: '1F' }, n: 2 }]);
  });
  it("이전 기록: '지금은 없음'·지도에서 지운 구역은 그때 이름으로 · 비율은 이전 기록만 놓고", () => {
    const L = [
        od([
          ['o1', 0],
          ['o2', 9],
        ]),
        doc('buy', 60, [['a', 0]]),
      ],
      R = W.walkAgg(L, Z, { o1: { fx: [], no: true }, o2: { fx: ['zz'] } });
    expect(
      R.zs
        .filter((z) => z.gone)
        .map((z) => [z.n, z.t, z.N])
        .sort(),
    ).toEqual([
      ['FAN', 1, 1],
      ['HOM', 1, 1],
    ]);
    expect(zz(R, 'a')).toMatchObject({ t: 1, N: 1 });
  });
  it('이전 기록만 볼 땐 그때 구역 그대로', () => {
    const O = W.linkList({ z: { o1: { n: 'FAN', fl: '1F', c: 1 }, o2: { n: 'HOM', fl: '1F', c: 1 } } }, Z),
      R = W.walkAgg([od([['o1', 0]]), od([['o2', 0]])], O.L);
    expect(R.zs.map((z) => [z.n, z.t, z.N, !!z.gone])).toEqual([
      ['FAN', 1, 2, false],
      ['HOM', 1, 2, false],
    ]);
  });
  it('구역 연결: 이름이 같고 층도 같으면 자동 · 다 정하면 ready · 지도에서 사라지면 다시 선택', () => {
    const oz = { o1: { n: ' a', fl: '1F', c: 2 }, o2: { n: 'HOM', fl: '1F', c: 5 }, o3: { n: 'A', fl: '2F', c: 1 } },
      m = W.autoLink(oz, Z, 'u', 1);
    expect(Object.keys(m)).toEqual(['o1']);
    expect(W.linkList({ z: oz, m }, Z)).toMatchObject({ left: 2, ready: false });
    m.o2 = { fx: ['b', 'zz'] };
    m.o3 = { fx: [], no: true };
    expect(W.linkList({ z: oz, m }, Z)).toMatchObject({ left: 0, ready: true });
    m.o2 = { fx: ['zz'] };
    const Q = W.linkList({ z: oz, m }, Z);
    expect([Q.left, Q.ready, Q.L[0].st]).toEqual([1, true, 'lost']);
    expect(W.linkList(null, Z)).toMatchObject({ left: 0, ready: false });
  });
  it('가져올 파일 확인', () => {
    const x = { id: 'old_a', d: { ...od([['o1', 5]]), v: 1, date: '2027-01-01', at: T } },
      f = { kind: 'sodam-walk-old', z: { o1: { n: 'FAN', fl: '1F' } }, L: [x] };
    expect(W.oldBad(f)).toBe('');
    expect(W.oldBad(null)).toContain('아니에요');
    expect(W.oldBad({ ...f, kind: 'x' })).toContain('아니에요');
    expect(W.oldBad({ ...f, z: {} })).toContain('1건'); /* 구역 이름이 없는 기록 */
    expect(W.oldBad({ ...f, L: [{ ...x, id: 'w1' }] })).toContain('1건');
    expect(W.oldBad({ ...f, L: [{ ...x, d: { ...x.d, end: 0 } }] })).toContain('1건');
  });
});
