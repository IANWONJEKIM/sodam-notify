/* 화면 검사용 가짜 데이터 ② 상품·매출·발주·입고·로스·플라노그램·OKR (상품·브랜드는 모두 '예시') */
import * as MR from '../../functions/vmdmaprules.js';
import * as BK from '../../functions/vmdblkrules.js';
import { ADMIN, MINA } from './who.mjs';
import * as SP from '../../functions/sheetparse.js';

/* 직접 수정한 사용설명서 페이지: 그 뒤 설명서가 새로 나온 상태 (flows.mjs 도 다시 할 때 이 상태로 되돌려요) */
export const oldGuide = (id) => ({
  g: 'app',
  up: '',
  ic: '',
  ord: 70,
  t: '예시 수정 페이지 ' + id,
  b: [{ t: 'p', x: '직접 수정한 글' }],
  ed: true,
  imp: 'old',
  at: Date.now(),
});
export function store(put, { A, M, S }) {
  const now = Date.now(),
    D = 864e5,
    k = (n) => new Date(now + 9 * 36e5 + n * D).toISOString().slice(0, 10),
    ym = k(0).slice(0, 7);
  let sd = 7;
  const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const BR = [
    ['예시공방', '리빙', ['머그컵', 18000], ['접시', 24000], ['유리잔', 15000], ['수저받침', 7000]],
    ['예시과자점', '식품', ['쿠키', 6500], ['드립백', 12000], ['잼', 11000], ['카라멜', 8000]],
    ['예시뷰티', '뷰티', ['핸드크림', 21000], ['립밤', 9000], ['토너', 26000]],
    ['예시문구', '문구', ['노트', 8500], ['엽서', 3000], ['스티커', 4500]],
    ['예시농장', '식품', ['배즙', 19000], ['사과칩', 7500]],
    ['예시다원', '식품', ['녹차', 16000], ['유자차', 14000]],
    ['예시도예', '리빙', ['화병', 42000], ['향꽂이', 22000]],
    ['예시비누', '뷰티', ['비누', 9500], ['샤워볼', 6000]],
    ['예시제지', '문구', ['달력', 13000], ['편지지', 5500]],
  ];
  const I = [];
  BR.forEach((b, bi) =>
    b.slice(2).forEach(([n, p]) =>
      I.push({
        id: 'i' + I.length,
        n: '예시 ' + n,
        p,
        br: b[0],
        c: b[1],
        bi,
        q: [23, 2, 14, 31, 0, 18, 9, 26, 12, 1, 16, 40, 2, 55, 20, 17, 33, 8, 6, 11, 28, 19, 24, 37][I.length],
        b: '880000000' + (1000 + I.length),
      }),
    ),
  );
  put('inv/meta/rows/0', { j: JSON.stringify(I.map((x) => [x.id, x.n, x.b, '', x.c, x.q, x.p, true, '', x.br, ''])) });
  put('inv/meta', { cols: SP.INV_COLS, n: I.length, chunks: 1, hash: 'm' + now, upd: k(0) + ' 14:20:00', at: now });
  const by = { by: M, at: now };
  put('stockx/i6', {
    ...by,
    min: 3,
    exp: [
      { d: k(12), q: 4 },
      { d: k(75), q: 5 },
    ],
    memo: '선물 세트용으로 따로 빼 둔 것 2개',
  });
  put('stockx/i14', { ...by, min: 3, exp: [{ d: k(25), q: 8 }] });
  for (const x of I) if (!['i6', 'i14'].includes(x.id)) put('stockx/' + x.id, { ...by, min: 3 });
  // 매출
  const W = {
    예시공방: 1.2,
    예시과자점: 2.4,
    예시뷰티: 1.1,
    예시문구: 1.3,
    예시농장: 1,
    예시다원: 0.8,
    예시도예: 1,
    예시비누: 0.8,
    예시제지: 0.7,
  };
  const V = [];
  for (let d = 0; d < 115; d++) {
    const day = k(-d),
      wd = new Date(day + 'T00:00Z').getUTCDay();
    if (wd === 2) continue;
    const we = wd === 0 || wd === 6,
      f = (we ? 1.7 : 1) * (1 + (115 - d) / 500) * (d ? 1 : 0.45);
    const prods = {},
      ct = {},
      hours = {};
    let sales = 0,
      disc = 0,
      q = 0;
    for (const x of I) {
      const base = W[x.br] * (x.p > 20000 ? 0.7 : 1.5) * f,
        n = Math.floor(base * (0.4 + rnd() * 1.3) + rnd() * 0.5);
      if (!n) continue;
      const a = x.p * n;
      /* 할인은 몇 상품에만 */
      const pay = d && x.p > 15000 ? Math.round(a * 0.9) : a;
      prods[x.n] = [pay, n, x.c, a];
      const c = ct[x.c] || (ct[x.c] = [0, 0]);
      c[0] += pay;
      disc += a - pay;
      c[1] += n;
      sales += a;
      q += n;
    }
    const orders = Math.max(1, Math.round(q / 1.7));
    const hs = d ? [11, 12, 13, 14, 15, 16, 17, 18, 19] : [11, 12, 13, 14],
      w = [0.05, 0.1, 0.14, 0.16, 0.17, 0.15, 0.11, 0.08, 0.04].slice(0, hs.length),
      wt = w.reduce((a, b) => a + b);
    hs.forEach((h, i) => {
      const g = Math.round((sales * w[i]) / wt / 100) * 100;
      hours[h] = [Math.round((g * (sales - disc)) / sales), Math.round((orders * w[i]) / wt)];
      /* 오래된 날엔 시간대 할인 포함 금액이 없어요 (어림 안내) */
      if (d < 40) hours[h].push(g);
    });
    put('sales/' + day, {
      d: day,
      sales: sales - disc,
      gross: sales,
      disc,
      xl: 0,
      orders,
      qty: q,
      cancelN: 1,
      cancelAmt: 9000,
      hours,
      cats: ct,
      prods,
      size: [
        Math.round(orders * 0.5),
        Math.round(orders * 0.3),
        Math.round(orders * 0.15),
        Math.round(orders * 0.05),
        0,
      ],
      aovb: [2, 6, 8, 9, 5, 2],
      maxOrder: 96000,
      pv: 5,
    });
    /* 소담이츠 매출은 몇 날만 (엑셀 이츠 시트 · 매장 고르기) */
    if (d && d < 8)
      put('pos/eats/days/' + day, {
        d: day,
        sales: 24000,
        gross: 24000,
        disc: 0,
        orders: 2,
        qty: 2,
        hours: { 13: [24000, 2, 24000] },
        cats: { 식품: [24000, 2] },
        prods: { '예시 도시락': [24000, 2, '식품', 24000] },
      });
    if (d)
      V.push([
        day,
        '',
        Math.round(orders * (we ? 5.2 : 4.6)),
        orders,
        sales - disc,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        day === ym + '-24' ? '크리스마스 행사' : '',
      ]);
  }
  put('tables/sales', { last: k(0), days: 115, h: 'z' + now });
  put('tables/visit/rows/0', { j: JSON.stringify(V) });
  put('tables/visit', { cols: [], n: V.length, chunks: 1, hash: 'v' });
  put('board/cfg', { closed: [2], hol: [] });
  put('kpi/' + ym, { t: {}, auto: 'grow', lvSrc: 'rule', why: '지난달 일일 목표 달성 62%' });
  // 발주·입고
  const ln = (i, q) => ({ id: I[i].id, n: I[i].n, b: I[i].b, br: I[i].br, q }),
    pl = (i, q, o = {}) => ({
      id: I[i].id,
      n: I[i].n,
      b: I[i].b,
      o: '',
      m: I[i].br,
      e: '',
      p: I[i].p,
      q,
      got: '',
      st: '',
      ...o,
    }),
    z = { by: M, byN: '김민아' };
  put('oreq/r1', {
    ch: '소담상회',
    lines: [ln(4, 20), ln(1, 10)],
    memo: '주말 행사 전에 필요해요',
    st: 'open',
    by: S,
    byN: '이수아',
    at: now - 3 * 36e5,
  });
  const po = (id, o) =>
    put('po/' + id, {
      ch: '소담상회',
      vendor: '',
      file: '',
      memo: '',
      phone: '',
      email: '',
      ...z,
      at: now - 2 * D,
      date: k(-4),
      eta: k(0),
      ...o,
    });
  po('p1', {
    title: '예시과자점 입고',
    vendor: '예시과자점',
    st: 'checking',
    lines: [pl(4, 20, { got: 20, st: 'ok' }), pl(5, 12, { got: 10 })],
  });
  po('p3', {
    title: '예시문구 입고',
    vendor: '예시문구',
    st: 'done',
    doneAt: now - 36e5,
    doneBy: M,
    doneByN: '김민아',
    lines: [pl(11, 20, { got: 20, st: 'ok' }), pl(13, 50, { got: 50, st: 'ok' })],
    tasks: { reg: { ...z, at: now - 3e6 }, pos: { ...z, at: now - 2e6 } },
  });
  put('loss/l1', {
    type: '불량/파손',
    lines: [{ ...ln(0, 2) }, { ...ln(1, 1) }],
    n: '예시 머그컵 외 1품목',
    q: 3,
    date: k(0),
    why: '진열 중 낙하 파손',
    ph: [],
    by: S,
    byN: '이수아',
    at: now - 9e6,
    vc: { ...z, at: now - 1e6 },
  });
  put('mv/mv1', {
    pack: k(-2),
    date: k(-1),
    br: '예시문구',
    n: '예시 엽서',
    pid: 'i12',
    q: 20,
    smp: false,
    from: '소담상회',
    to: '예시 팝업 행사장',
    why: '주말 팝업',
    by: S,
    at: now - D,
  });
  put('mv/mv2', {
    pack: k(-2),
    date: k(-1),
    br: '예시문구',
    n: '예시 노트',
    pid: 'i11',
    q: 10,
    smp: false,
    from: '소담상회',
    to: '예시 팝업 행사장',
    why: '주말 팝업',
    by: S,
    at: now - D,
  });
  put('dpreq/d1', {
    poId: 'p9',
    title: '예시제지 입고',
    vendor: '예시제지',
    ch: '소담상회',
    rcvAt: now - D,
    lines: [
      { n: '예시 달력', o: '', b: I[22].b, id: 'i22', q: 20 },
      { n: '예시 편지지', o: '', b: I[23].b, id: 'i23', q: 15 },
    ],
    memo: '신년 상품이라 입구 쪽이 좋아요',
    st: 'open',
    by: S,
    at: now - D,
  });
  put('dpreq/d2', {
    poId: 'p9',
    title: '예시다원 입고',
    vendor: '예시다원',
    ch: '소담상회',
    rcvAt: now - 2 * D,
    lines: [{ n: I.find((x) => x.br === '예시다원').n, o: '', b: '', id: '', q: 6 }],
    memo: '',
    st: 'open',
    by: S,
    at: now - 2 * D,
  });
  // 지도
  const bl = (id, no, x, y, w, h, t = 'n') => ({ id, no, x, y, w, h, t }),
    fx = (id, no, x, y, w, h, L, ob) => ({
      id,
      no,
      ob: !!ob,
      x,
      y,
      w,
      h,
      faces: ob ? [] : [{ id: 'f', w: 8, h: 4, eye: [1], bl: L }],
    });
  const f4 = (p) => [
    bl(p + '1', '1', 0, 0, 4, 2, 'led'),
    bl(p + '2', '2', 4, 0, 4, 2),
    bl(p + '3', '3', 0, 2, 4, 2),
    bl(p + '4', '4', 4, 2, 4, 2),
  ];
  const map = {
    v: 1,
    fl: {
      '1F': {
        w: 18,
        h: 11,
        fx: [
          fx('xa', 'A', 1, 1, 5, 2, f4('a')),
          fx('xb', 'B', 8, 1, 5, 2, f4('b')),
          fx('xc', 'C', 1, 5, 4, 3, f4('c')),
          fx('xd', 'D', 7, 5, 4, 3, f4('d')),
          fx('xe', 'E', 13, 5, 4, 3, f4('e')),
          fx('o1', '계산대', 13, 9, 4, 1, 0, 1),
          fx('o2', '입구', 7, 10, 3, 1, 0, 1),
          fx('o3', '계단', 15, 1, 2, 2, 0, 1),
        ],
      },
      '2F': { w: 18, h: 11, fx: [fx('xf', 'F', 2, 2, 5, 2, f4('f'))] },
    },
    log: [],
    ...by,
  };
  put('vmd/map', map);
  const P1 = {
      예시과자점: ['a1', 'a2'],
      예시농장: ['b1'],
      예시다원: ['b2'],
      예시공방: ['c1', 'c2'],
      예시도예: ['d3'],
      예시뷰티: ['d1', 'd2'],
      예시비누: ['e1'],
      예시문구: ['e2', 'e3'],
      예시제지: ['f1'],
    },
    P0 = { ...P1, 예시문구: ['c3'], 예시농장: ['a3'], 예시다원: ['a4', 'b1'], 예시비누: ['d4'], 예시도예: ['c4'] };
  put('vmd/place', { m: P1, ...by });
  // 며칠 전에 블록에 등록한 상품 (다른 블록으로 옮기면 이동 기록이 남는지)
  const reg = (n, bl) => {
    const x = I.find((q) => q.n === n);
    return [x.id, { b: x.br, n, id: x.id, bl: [bl], at: now - 5 * D, by: M, f: k(-5) }];
  };
  put('vmd/items', { m: Object.fromEntries([reg('예시 카라멜', 'a2'), reg('예시 향꽂이', 'd3')]), ...by });
  // 갤러리
  put('gal/g1', {
    date: k(-2),
    ch: [{ b: '예시뷰티', items: [] }],
    ph: [1, 2].map(() => ({ u: 'http://127.0.0.1:5174/app/sodam-180.png' })),
    memo: '컬러 순서로 정리했어요',
    reqId: '',
    by: M,
    at: now - 2 * D,
  });
  put('vmd/cfg', {});
  // 고객 동선
  const walk = (id, t, party, out, L, ago = 1, D = ago * 864e5) =>
    put('walk/' + id, {
      v: 1,
      date: k(-ago),
      start: now - D + t,
      end: now - D + t + 400000,
      party,
      fr: party === 2,
      st: false,
      pet: false,
      out,
      ev: [
        { t: 'in', at: now - D + t },
        ...L.map(([x, s, z]) => ({ t: x, at: now - D + t + s * 1000, ...(z ? { z } : {}) })),
      ],
      z: { xa: { n: 'A', fl: '1F' }, xb: { n: 'B', fl: '1F' }, xf: { n: 'F', fl: '2F' } },
      by: S,
      at: now - D + t + 400000,
    });
  walk('w1', 0, 2, 'buy', [
    ['z', 20, 'xa'],
    ['up', 90],
    ['z', 110, 'xf'],
    ['dn', 300],
  ]);
  walk('w2', 900000, 1, 'none', [['z', 15, 'xa']]);
  /* 고객 분석·발길: 구역 비교가 시작되는 30팀 넘게 */
  for (let i = 0; i < 34; i++)
    walk(
      'wm' + i,
      i * 1000,
      (i % 2) + 1,
      i % 11 === 5 ? 'lost' : i % 4 ? 'none' : 'buy',
      [
        ['z', 10, 'xa'],
        ...(i % 3 ? [] : [['z', 60, 'xb']]),
        ...(i % 2
          ? [
              ['up', 100],
              ['z', 120, 'xf'],
              ['dn', 200],
            ]
          : []),
      ],
      2 + (i % 20),
    );
  /* 이전 관찰 기록 + 이전 구역 연결 (지어낸 이름·자리) */
  const oz = { o1: ['A', '1F', 4], o2: ['예시코너', '1F', 30], o3: ['예시선반', '1F', 60], o4: ['예시창가', '2F', 20] };
  for (let i = 0; i < 6; i++) {
    const t = now - 40 * 864e5 + i * 1e6;
    put('walk/old_e' + i, {
      v: 1,
      old: true,
      byN: '이수아',
      date: k(-40),
      start: t,
      end: t + 300000,
      party: 2,
      fr: false,
      st: false,
      pet: false,
      out: i % 3 ? 'none' : 'buy',
      ev: [
        { t: 'in', at: t },
        { t: 'z', z: 'o1', at: t + 9000 },
        { t: 'z', z: 'o2', at: t + 40000 },
        { t: 'up', at: t + 90000 },
        { t: 'z', z: 'o4', at: t + 99000 },
        { t: 'dn', b: false, at: t + 200000 },
      ],
      z: { o1: { n: 'A', fl: '1F' }, o2: { n: '예시코너', fl: '1F' }, o4: { n: '예시창가', fl: '2F' } },
      by: S,
      at: t + 300000,
    });
  }
  put('vmd/wkold', {
    z: Object.fromEntries(
      Object.entries(oz).map(([id, [n, fl, x]]) => [
        id,
        { n, fl, r: [{ x, y: 10, w: 18, h: 40 }], c: id === 'o3' ? 0 : 6 },
      ]),
    ),
    f: { '1F': 40, '2F': 35 },
    m: { o1: { fx: ['xa'], no: false, auto: true, ...by } },
    ...by,
  });
  const days = {};
  for (let d = 1; d < 62; d++) {
    const day = k(-d),
      m = day.slice(0, 7);
    (days[m] = days[m] || {})[day] = JSON.stringify(MR.daySnap(MR.normMap(map), { m: d > 20 ? P0 : P1 }));
  }
  for (const m in days) put('vmdday/' + m, { d: days[m] });
  // 블록마다 있던 상품 (45일 전부터 · 20일 전에 진열을 바꿈)
  const blk = {};
  for (let d = 45; d > 0; d--) {
    const day = k(-d),
      m = day.slice(0, 7),
      bb = {},
      it = {},
      PM = d > 20 ? P0 : P1;
    Object.keys(PM).forEach((br) =>
      PM[br].forEach(function (id, i) {
        (bb[id] = bb[id] || []).push(br);
        const L = I.filter((x) => x.br === br && br !== '예시제지').filter((_, j) => j % PM[br].length === i);
        if (L.length) (it[id] = it[id] || {})[br] = L.map((x) => ({ n: x.n, id: x.id }));
      }),
    );
    const s = BK.blkSnap(MR.normMap(map), { bb, it });
    if (s) blk[m] = BK.blkPut(blk[m], day, s);
  }
  for (const m in blk) put('vmdblk/' + m, blk[m]);
  const sn = (id, no, b) => ({
    fx: id,
    fl: '1F',
    name: no,
    bl: b.map((x) => x[0]),
    lb: b.map((x) => x[1]),
    t: 'n',
    h: '',
  });
  put('dplog/x1', {
    v: 3,
    date: k(-20),
    brand: '예시문구',
    items: [
      { n: '예시 노트', b: '', id: 'i11' },
      { n: '예시 엽서', b: '', id: 'i12' },
    ],
    from: sn('xc', 'C', [['c3', '3']]),
    fromNew: false,
    to: sn('xe', 'E', [
      ['e2', '2'],
      ['e3', '3'],
    ]),
    out: false,
    rs: ['시즌·행사'],
    why: '연말 카드 수요에 맞춰 계산대 가까이 옮겼어요',
    bf: [],
    af: [],
    byN: '김민아',
    by: M,
    at: now - 20 * D,
  });
  // 플라노그램 전 기록 (블록에 상품 등록 화면)
  [
    ['v1', '예시도예', 'C', 'C 2단 좌측', [['예시 접시', 'i9']], 40],
    ['v2', '예시비누', 'E', 'E 1단', [['예시 비누', '']], 45],
    ['v3', '예시문구', 'E', 'E 두 번째 단 우측', [['예시 노트', 'i11']], 50],
    ['v4', '예시농장', '옛 코너', '입구 옆 선반', [['예시 잼', '']], 55],
  ].forEach(([id, brand, z, s, it, d], i) =>
    put('dplog/' + id, {
      v: i % 2 ? 1 : 2,
      ...(i % 2 ? { zone: '1F', spot: s } : {}),
      date: k(-d),
      brand,
      items: it.map(([n, pid]) => ({ n, b: '', id: pid })),
      from: null,
      fromNew: true,
      to: { fl: '1F', z, s },
      out: false,
      rs: ['신상 입고'],
      why: '',
      bf: [],
      af: [],
      byN: '김민아',
      by: M,
      at: now - d * D,
    }),
  );
  // 그 앞의 기록에만 사진이 있는 상품 (블록 상세 '진열 사진')
  put('dplog/v2p', {
    v: 2,
    date: k(-60),
    brand: '예시비누',
    items: [{ n: '예시 비누', b: '', id: '' }],
    from: null,
    fromNew: true,
    to: { fl: '1F', z: 'E', s: 'E 2단' },
    out: false,
    rs: [],
    why: '',
    bf: [],
    af: [{ u: 'http://127.0.0.1:5174/app/sodam-180.png' }],
    byN: '김민아',
    by: M,
    at: now - 60 * D,
  });
  // OKR
  const wk = (() => {
      const t = new Date(now + 9 * 36e5),
        w = (t.getUTCDay() + 6) % 7;
      return (n) => k(-w - 7 * n);
    })(),
    cyc = ym.slice(0, 4) + '-Q' + Math.ceil(+ym.slice(5) / 3),
    ml = MINA,
    bo = ADMIN;
  const ok = (id, o) =>
      put('okr/' + id, {
        lv: 'me',
        team: '',
        owner: ml,
        vis: 'all',
        cyc,
        parent: '',
        st: 'on',
        pp: [],
        by: A,
        at: now - 60 * D,
        ...o,
      }),
    kr = (id, t, s, g, c, conf, x = {}) => ({ id, t, k: 'num', s, g, c, conf, pj: '', ...x });
  ok('ok1', {
    lv: 'co',
    owner: bo,
    title: '다시 찾고 싶은 매장 만들기',
    krs: [kr('r1', '재방문 고객 비율(%)', 30, 40, 37, 'g'), kr('r2', '고객 후기 수', 0, 200, 130, 'y')],
  });
  ok('ok2', {
    lv: 'team',
    team: 'MD',
    title: '연말 신상품을 제때 준비하기',
    parent: 'ok1',
    krs: [kr('r1', '신상품 입점 수', 0, 20, 15, 'g', { pj: 'p1' }), kr('r2', '품절 상품 수 줄이기', 12, 3, 6, 'y')],
  });
  ok('ok3', { title: '브랜드 미팅 10번 하기', parent: 'ok2', krs: [kr('r1', '미팅 횟수', 0, 10, 8, 'g')] });
  for (let n = 1; n < 5; n++)
    put('okrck/c' + n, {
      okr: 'ok2',
      owner: ml,
      vis: 'all',
      cyc,
      wk: wk(n),
      vals: [
        { kr: 'r1', v: 16 - n * 3 + 2, conf: 'g' },
        { kr: 'r2', v: 5 + n, conf: 'y' },
      ],
      note: n === 1 ? '신상품 3개가 입고됐어요' : '',
      block: '',
      by: M,
      at: now - n * 7 * D,
    });
  put('okrck/c9', {
    okr: 'ok1',
    owner: bo,
    vis: 'all',
    cyc,
    wk: wk(0),
    vals: [
      { kr: 'r1', v: 37, conf: 'g' },
      { kr: 'r2', v: 130, conf: 'y' },
    ],
    note: '',
    block: '',
    by: A,
    at: now,
  });

  /* 📘 매뉴얼 */
  const man = (id, o) => put('manual/' + id, { up: '', ic: '', by: A, at: now - 2 * D, ...o });
  man('mn1', {
    g: 'shop',
    ord: 10,
    ic: '🌱',
    t: '시작하기',
    b: [
      { t: 'h2', x: '근무 준비' },
      { t: 'ol', x: '유니폼을 착용해요' },
      { t: 'ol', x: '**명찰**을 확인해요' },
      { t: 'cl', x: '💡 궁금한 점은 [예시 하위 페이지](m:mn2)에서 확인해요' },
      { t: 'h2', x: '자주 묻는 질문' },
      { t: 'tg', x: '열쇠는 어디에 있나요?' },
      { t: 'ul', d: 1, x: '카운터 아래 예시 서랍에 있어요' },
      { t: 'tb', r: [{ c: ['구분', '시간'] }, { c: ['오픈', '10:30'] }, { c: ['마감', '20:00'] }] },
      { t: 'qt', x: '예시 인용 글이에요' },
      { t: 'hr' },
    ],
  });
  man('mn2', { g: 'shop', up: 'mn1', ord: 10, t: '예시 하위 페이지', b: [{ t: 'p', x: '하위 페이지 글이에요' }] });
  man('mn3', {
    g: 'app',
    ord: 10,
    t: 'OPS',
    b: [
      { t: 'h3', x: '발주 요청' },
      { t: 'p', x: '[OPS → 발주](a:order)에서 요청을 보내요' },
    ],
  });
  /* 직접 수정한 사용설명서: 그 뒤 설명서가 새로 나온 상태 */
  ['app-1', 'app-5'].forEach((id) => put('manual/' + id, oldGuide(id)));
  man('mn4', { g: 'az', ord: 10, t: '예시 A to Z', b: [{ t: 'p', x: '예시 기본 지식이에요' }] });
  man('mn5', { g: 'az', up: 'mn4', ord: 10, t: '예시 첫걸음', b: [{ t: 'p', x: '예시 첫걸음 글이에요' }] });
}
