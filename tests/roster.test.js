/* 📋 보고용 근무자 명단: 앱 캘린더와 같은 근무자가 나오는지 (functions/calrules.js 한 곳) */
import { describe, it, expect } from 'vitest';
import { crewFor, twins, rosterDays, dayIds, workDays, addDay } from '../functions/calrules.js';

/* 비교용: 공통 파일로 옮기기 전 앱 캘린더(cal.js)의 workers() 계산을 그대로 옮긴 것 */
function oldWorkers(crew, sh, offs, k) {
  const byId = (id) => crew.filter((c) => c.id === id)[0];
  const dayData = (((sh[k.slice(0, 7)] || {}).d || {})[k] || {}).a || {};
  const p = k.split('-').map(Number);
  const fixedOn = (c, kk) => {
    if (!c || !c.dh || !c.dh.length) return false;
    if ((c.ce && kk > c.ce) || (c.gone && kk >= c.gone)) return false;
    let r = null;
    c.dh.forEach((x) => {
      if (x.f <= kk) r = x;
    });
    return !!(r && r.d && r.d.indexOf(new Date(p[0], p[1] - 1, p[2]).getDay()) >= 0);
  };
  const onDay = (id) => {
    const v = dayData[id];
    if (v === 'x') return false;
    if (v) return true;
    return fixedOn(byId(id), k);
  };
  const ids = Object.keys(dayData);
  crew.forEach((c) => {
    if (ids.indexOf(c.id) < 0 && fixedOn(c, k)) ids.push(c.id);
  });
  const offOk = offs.filter((o) => o.date === k && o.st === 'ok').map((o) => o.crew);
  return ids.filter((id) => onDay(id) && offOk.indexOf(id) < 0);
}

/* 정해진 씨앗으로 섞은 가짜 근무표 */
function rand(seed) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}
function fake(seed) {
  const R = rand(seed),
    names = ['김민아', '이수아', '박준', '최다은', '정하늘', '강서윤', '윤도현', '한지우'];
  const crew = names.map((n, i) => ({
    id: 'c' + i,
    name: n,
    rk: i === 3 ? 'm' : i === 5 || i === 6 ? 'l' : '',
    email: n + '@x.test',
    phone: '010',
    dh:
      R() < 0.8
        ? [
            { f: '2026-10-01', d: [0, 1, 2, 3, 4, 5, 6].filter(() => R() < 0.5) },
            ...(R() < 0.4 ? [{ f: '2026-12-10', d: [0, 1, 2, 3, 4, 5, 6].filter(() => R() < 0.5) }] : []),
          ]
        : [],
    ce: R() < 0.2 ? '2026-12-20' : '',
    gone: R() < 0.15 ? '2026-12-15' : '',
  }));
  const sh = {},
    offs = [];
  for (let k = '2026-11-01'; k <= '2027-01-31'; k = addDay(k, 1)) {
    const a = {};
    crew.forEach((c) => {
      const x = R();
      if (x < 0.08) a[c.id] = '근무';
      else if (x < 0.14) a[c.id] = 'x';
      if (R() < 0.05) offs.push({ crew: c.id, date: k, st: R() < 0.6 ? 'ok' : R() < 0.5 ? 'wait' : 'no' });
    });
    /* 명단에 없는 id 가 배치에 남아 있어도 앱과 같게 */
    if (R() < 0.03) a.ghost = '근무';
    const m = k.slice(0, 7);
    (sh[m] = sh[m] || { d: {} }).d[k] = { a, b: { c0: 1 } };
  }
  return { crew, sh, offs };
}

describe('보고용 근무자 명단', () => {
  it('앱 캘린더(예전 workers 계산)와 날마다 같은 사람', () => {
    for (const seed of [1, 7, 42, 2026, 99991]) {
      const { crew, sh, offs } = fake(seed);
      const ok = offs.filter((o) => o.st === 'ok');
      const R = rosterDays(crew, sh, ok, '2026-11-01', '2027-01-31');
      for (let k = '2026-11-01'; k <= '2027-01-31'; k = addDay(k, 1)) {
        const want = oldWorkers(crew, sh, offs, k);
        const a = (((sh[k.slice(0, 7)] || {}).d || {})[k] || {}).a;
        const offIds = ok.filter((o) => o.date === k).map((o) => o.crew);
        expect(dayIds(crew, a, offIds, k)).toEqual(want);
        /* 예전 앱 순서(sortW): 매니저 → 리더 → 스탭, 같은 직급은 가나다 */
        const rk = (c) => (c && c.rk === 'm' ? 0 : c && c.rk === 'l' ? 1 : 2);
        const names = want
          .map((id) => crew.filter((c) => c.id === id)[0])
          .filter(Boolean)
          .sort((p, q) => rk(p) - rk(q) || (p.name || '').localeCompare(q.name || '', 'ko'))
          .map((c) => c.name);
        expect(R[k] || []).toEqual(names);
      }
    }
  });
  it('구독 주소(workDays)와도 같은 근무일', () => {
    const { crew, sh, offs } = fake(5);
    const ok = offs.filter((o) => o.st === 'ok');
    const R = rosterDays(crew, sh, ok, '2026-11-01', '2027-01-31');
    crew.forEach((c) => {
      const mine = workDays(
        c,
        sh,
        ok.filter((o) => o.crew === c.id).map((o) => o.date),
        '2026-11-01',
        '2027-01-31',
      );
      const fromRoster = Object.keys(R)
        .filter((k) => R[k].indexOf(c.name) >= 0)
        .sort();
      expect(fromRoster).toEqual(mine);
    });
  });
  it('규칙 하나하나: 고정 요일 · 넣음 · 뺌 · 계약 종료 · 퇴사 · 승인 휴무', () => {
    const crew = [
      { id: 'a', name: '이수아', dh: [{ f: '2026-12-01', d: [2] }] } /* 화 */,
      { id: 'b', name: '김민아', dh: [{ f: '2026-12-01', d: [2] }], ce: '2026-12-07' },
      { id: 'c', name: '박준', dh: [{ f: '2026-12-01', d: [2] }], gone: '2026-12-08' },
      { id: 'd', name: '최다은', dh: [] },
    ];
    const sh = {
      '2026-12': {
        d: {
          '2026-12-01': { a: { a: 'x' } },
          '2026-12-02': { a: { d: '근무' } },
          '2026-12-15': { a: { b: '근무' } },
        },
      },
    };
    const R = rosterDays(crew, sh, [{ crew: 'c', date: '2026-12-01' }], '2026-12-01', '2026-12-15');
    expect(R['2026-12-01']).toEqual(['김민아']); /* 수아 뺌 · 준 휴무 */
    expect(R['2026-12-02']).toEqual(['최다은']); /* 넣음 */
    expect(R['2026-12-08']).toEqual(['이수아']); /* 민아 계약 끝 · 준 퇴사 */
    expect(R['2026-12-15']).toEqual(['김민아', '이수아']); /* 계약 뒤라도 직접 넣으면 (앱과 같게) · 가나다 */
    expect(R['2026-12-03']).toBeUndefined();
  });
  it('순서는 앱과 같게: 매니저 → 리더 → 스탭, 같은 직급은 가나다', () => {
    const crew = [
      { id: 'a', name: '가스탭', dh: [{ f: '2026-12-01', d: [2] }] },
      { id: 'b', name: '하매니저', rk: 'm', dh: [{ f: '2026-12-01', d: [2] }] },
      { id: 'c', name: '나리더', rk: 'l', dh: [{ f: '2026-12-01', d: [2] }] },
      { id: 'd', name: '다매니저', rk: 'm', dh: [{ f: '2026-12-01', d: [2] }] },
    ];
    expect(rosterDays(crew, {}, [], '2026-12-01', '2026-12-01')['2026-12-01']).toEqual([
      '다매니저',
      '하매니저',
      '나리더',
      '가스탭',
    ]);
  });
  it('이름 말고는 아무것도 안 담아요', () => {
    const { crew, sh, offs } = fake(3);
    const R = rosterDays(crew, sh, offs, '2026-12-01', '2026-12-31');
    const txt = JSON.stringify(R);
    expect(txt).not.toMatch(/@|010|근무|"c\d"/);
    Object.values(R).forEach((L) => L.forEach((n) => expect(typeof n).toBe('string')));
  });
});

describe('보고용 명단 페이지', () => {
  it('이름에 태그가 있어도 페이지가 깨지지 않고, 검색에 안 잡히게', async () => {
    const { rosterHtml } = await import('../functions/rosterpage.js');
    const h = rosterHtml({
      days: { '2026-12-04': ['</script><img src=x onerror=alert(1)>'] },
      from: '2026-10-01',
      to: '2027-03-31',
      today: '2026-12-04',
      closed: [1],
      hol: [],
      stamp: '12/04 10:00',
    });
    expect(h).not.toContain('</script><img');
    expect(h).toContain('noindex');
    expect(h.match(/<\/script>/g).length).toBe(1);
  });
});

describe('내 근무 명단 줄 (근태)', () => {
  it('퇴사한 줄은 빼고 · 같은 Gmail 이 두 줄이면 그날 근무인 줄 · 연결 안 됐으면 null', () => {
    const crew = [
      { id: 'o', email: 'a@x.com', gone: '2026-12-01', dh: [{ f: '2026-01-01', d: [2] }] },
      { id: 'p', email: 'a@x.com' },
      { id: 'q', email: ' A@x.com ', dh: [{ f: '2026-01-01', d: [2] }] }, // 화요일
      { id: 'n', name: '연결 안 함' },
    ];
    expect(crewFor(crew, 'a@x.com', '2026-12-29', {}).id).toBe('q');
    expect(crewFor(crew, 'a@x.com', '2026-12-30', { p: '종일' }).id).toBe('p');
    expect(crewFor(crew, 'a@x.com', '2026-12-30', {}).id).toBe('p');
    expect(crewFor(crew, 'a@x.com', '2026-11-24', {}).id).toBe('o');
    expect(crewFor(crew, 'b@x.com', '2026-12-29', {})).toBe(null);
    expect(crewFor(null, 'a@x.com', '2026-12-29')).toBe(null);
  });
  it('계약을 새로 해서 줄이 둘이면: 쉬는 날에도 끝나지 않은 줄 · 옛 줄로 낸 휴무도 새 줄 근무에서 빠짐', () => {
    const crew = [
      { id: 'o', name: '가', email: 'a@x.com', ce: '2026-12-20', dh: [{ f: '2026-01-01', d: [2] }] },
      { id: 'n', name: '가', email: 'A@x.com', dh: [{ f: '2026-01-01', d: [3] }] }, // 수요일
      { id: 'z', name: '나', dh: [{ f: '2026-01-01', d: [3] }] },
      { id: 'y', name: '다', dh: [{ f: '2026-01-01', d: [3] }] },
    ];
    expect(crewFor(crew, 'a@x.com', '2026-12-29', {}).id).toBe('n');
    expect(twins(crew, 'o')).toEqual(['o', 'n']);
    expect(twins(crew, 'z')).toEqual(['z']); // Gmail 이 없는 줄끼리는 남남
    expect(dayIds(crew, {}, ['o'], '2026-12-30')).toEqual(['z', 'y']);
    expect(dayIds(crew, {}, ['z'], '2026-12-30')).toEqual(['n', 'y']);
  });
});
