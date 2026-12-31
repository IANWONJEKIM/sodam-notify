/* 화면 검사용 가짜 데이터 ① 직원·대화·프로젝트·캘린더·마이페이지 (이름은 모두 지어낸 것) */
import { MAILS as mails } from './who.mjs';

export function people(put, { A, M, S, J }) {
  const now = Date.now(),
    D = 864e5,
    k = (n) => new Date(now + 9 * 36e5 + n * D).toISOString().slice(0, 10),
    ago = (m) => new Date(now - m * 6e4);
  const teams = [['MANAGER'], ['MD'], ['매장'], ['매장']],
    rk = ['매니저', '리더', '스탭', '스탭'],
    nm = ['김하늘', '김민아', '이수아', '박준'];
  for (let i = 0; i < 4; i++) {
    put('staff/' + mails[i], { name: nm[i], teams: teams[i], rank: rk[i], admin: i === 0, active: true });
    put('users/' + [A, M, S, J][i], {
      email: mails[i],
      name: nm[i],
      dname: '',
      seen: new Date(),
      on: new Date(),
      chInit: true,
      ...(i === 2 ? { st: { e: '🏖', t: '휴무', until: now + D } } : {}),
      side: { shut: [] },
    });
  }
  const T = [
    ['전체공지', '매장 전체 공지', 'c1'],
    ['매장-운영', '매장에서 생긴 일', 'c2'],
    ['입고-알림', '입고·발주 소식', 'c3'],
    ['vmd', '진열 이야기', 'c4'],
  ];
  for (const [n, t, id] of T)
    put('channels/' + id, {
      name: n,
      topic: t,
      ord: 1,
      priv: false,
      mem: mails,
      last: '',
      lastAt: ago(id === 'c2' ? 4 : 600),
    });
  const msg = (id, u, t, m, x = {}) =>
    put('channels/c2/msgs/' + id, { uid: u, text: t, at: ago(m), men: [], re: {}, rc: 0, ru: [], ...x });
  msg('m1', A, '좋은 아침이에요! 오늘 오후에 *예시공방* 입고가 있어요. 도착하면 검수 부탁드려요.', 95, {
    re: { ok: [M, S], like: [J] },
  });
  msg('m2', S, '네! 1층 창고 자리 비워 둘게요 🙌', 90);
  msg('m3', J, '@김민아 쇼핑백 재고가 얼마 안 남았어요. 이번 주에 주문하면 될까요?', 40, {
    men: [M],
    rc: 2,
    ru: [M, J],
    lastReplyAt: ago(31),
  });
  msg('m4', A, '크리스마스 포장지는 카운터 아래 서랍에 넣어 뒀어요.\n- 큰 것: 왼쪽\n- 작은 것: 오른쪽', 12, {
    re: { heart: [S] },
  });
  put('channels/c2/msgs/m3/replies/r1', { uid: M, text: '네, 오늘 100장 주문할게요!', at: ago(34), men: [], re: {} });
  put('channels/c2/msgs/m3/replies/r2', { uid: J, text: '감사합니다 👍', at: ago(31), men: [], re: {} });
  put('channels/c2/msgs/m5', {
    uid: S,
    text: '🗳 이번 달 회식 메뉴',
    at: ago(4),
    men: [],
    re: {},
    rc: 0,
    ru: [],
    poll: {
      q: '이번 달 회식 메뉴',
      o: [
        { t: '고기', n: 2 },
        { t: '파스타', n: 1 },
        { t: '샤부샤부', n: 0 },
      ],
      multi: false,
      anon: false,
      add: true,
      done: false,
      n: 3,
      who: { 0: [S, J], 1: [A] },
      by: S,
    },
  });
  for (const u of [A, S, J]) put('channels/c2/rd/' + u, { at: new Date(u === J ? now - 20 * 6e4 : now + 6e4) });
  const did = [A, M].sort().join('_');
  put('dms/' + did, { m: [A, M].sort(), last: '내일 근무표 확인했어요', lastAt: ago(20) });
  put(`dms/${did}/msgs/d1`, {
    uid: A,
    text: '민아 님, 내일 근무표 확인했어요?',
    at: ago(20),
    men: [],
    re: {},
    rc: 0,
    ru: [],
  });
  for (const u of [M, J]) {
    const d2 = [S, u].sort().join('_');
    put('dms/' + d2, { m: [S, u].sort(), last: '고마워요!', lastAt: ago(300) });
    put(`dms/${d2}/msgs/d1`, { uid: S, text: '고마워요!', at: ago(300), men: [], re: {}, rc: 0, ru: [] });
    put(`users/${u}/reads/d_${d2}`, { at: new Date() });
  }
  for (const c of ['c1', 'c3', 'c4']) put(`users/${M}/reads/c_${c}`, { at: new Date() });
  // 활동
  const act = (id, o) => put(`users/${M}/act/${id}`, { k: 'c', cid: 'c2', mid: 'm3', rid: '', emo: '', ...o });
  act('men_m3', {
    t: 'men',
    from: J,
    text: '@김민아 쇼핑백 재고가 얼마 안 남았어요. 이번 주에 주문하면 될까요?',
    at: ago(40),
  });
  act('rp_r2', { t: 'rp', from: J, rid: 'r2', text: '감사합니다 👍', at: ago(31) });
  act('re_1', { t: 're', from: A, emo: 'heart', text: '네, 오늘 100장 주문할게요!', at: ago(30) });
  put(`users/${M}/act/kd_k1`, {
    t: 'kudo',
    from: A,
    k: '',
    cid: '',
    mid: '',
    rid: '',
    text: '행사 준비 정말 꼼꼼하게 해 줘서 고마워요!',
    at: ago(200),
  });
  put(`users/${M}/saved/c_c2_m4`, {
    k: 'c',
    cid: 'c2',
    mid: 'm4',
    rid: '',
    uid: A,
    text: '크리스마스 포장지는 카운터 아래 서랍에 넣어 뒀어요.',
    at: ago(5),
    done: false,
  });
  // 프로젝트
  put('channels/p1', {
    name: '연말 행사 준비',
    topic: '',
    kind: 'proj',
    priv: true,
    mem: mails,
    start: k(-6),
    end: k(9),
    tn: 5,
    ord: 2,
    last: '포스터 시안 올렸어요',
    lastAt: ago(50),
  });
  put('channels/p2', {
    name: '봄 신상품 입점',
    topic: '',
    kind: 'proj',
    priv: true,
    mem: mails.slice(0, 3),
    start: k(0),
    end: k(50),
    tn: 0,
    ord: 3,
    lastAt: ago(900),
  });
  const tk = [
    ['포스터 시안 정하기', 'A2 크기로 두 가지 시안을 비교해요.', 'prog', 'high', [1], -3, 1, 3, 1],
    ['포장 재료 주문', '', 'req', 'mid', [2], -1, 3, 0, 0],
    ['1층 입구 진열 변경', '', 'req', 'high', [1, 3], 1, 4, 0, 0],
    ['행사 상품 정하기', '', 'done', 'mid', [0], -6, -2, 0, 0],
    ['안내문 인쇄', '', 'fb', 'low', [3], 0, 5, 0, 0],
  ];
  for (let i = 0; i < 5; i++) {
    const t = tk[i];
    put('channels/p1/tasks/t' + i, {
      title: t[0],
      memo: t[1],
      st: t[2],
      pri: t[3],
      who: t[4].map((x) => mails[x]),
      start: k(t[5]),
      due: k(t[6]),
      subN: t[7],
      subD: t[8],
      no: i + 1,
      by: A,
      at: ago(5000 - i * 60),
      cc: i ? 0 : 1,
      ...(t[2] === 'done' ? { doneAt: ago(900) } : {}),
    });
  }
  put('channels/p1/tasks/t0/subs/s0', {
    title: '문구 정리하기',
    who: mails[1],
    due: k(-1),
    done: true,
    ord: 1,
    by: A,
    at: ago(900),
  });
  put('channels/p1/tasks/t0/subs/s1', {
    title: '시안 두 개 받기',
    who: mails[1],
    due: k(0),
    done: false,
    ord: 2,
    by: A,
    at: ago(800),
  });
  put('channels/p1/tasks/t0/subs/s2', {
    title: '인쇄소에 견적 요청',
    who: mails[3],
    due: k(1),
    done: false,
    ord: 3,
    by: A,
    at: ago(700),
  });
  put('channels/p1/tasks/t0/cmts/c0', { uid: A, text: '첫 번째 시안이 더 좋아 보여요!', at: ago(60), men: [] });
  put('channels/p1/msgs/x1', { uid: A, text: '포스터 시안 올렸어요', at: ago(50), men: [], re: {}, rc: 0, ru: [] });
  // 캘린더
  put('cal/cfg', { types: [{ id: '종일', from: '10:30', to: '19:30', am: '15:00', pm: '15:00', early: '17:30' }] });
  put('cal/crew', {
    list: [
      { id: 'k0', name: '김하늘', email: mails[0], rk: 'm', dh: [{ f: '2026-01-01', d: [2, 3, 4, 5, 6] }] },
      { id: 'k1', name: '김민아', email: mails[1], rk: 'l', dh: [{ f: '2026-01-01', d: [1, 2, 3, 5, 6] }] },
      { id: 'k2', name: '이수아', email: mails[2], dh: [{ f: '2026-01-01', d: [3, 4, 5, 6, 0] }] },
      { id: 'k3', name: '박준', email: mails[3], dh: [{ f: '2026-01-01', d: [1, 2, 4, 6, 0] }] },
    ],
  });
  /* 이번 달 n일 (없는 날이면 말일) */
  const y0 = k(0).split('-'),
    last = new Date(Date.UTC(+y0[0], +y0[1], 0)).getUTCDate(),
    dm = (n) => k(0).slice(0, 8) + Math.min(n, last);
  put('cal/events', {
    list: [
      { id: 'e1', s: dm(24), e: dm(25), t1: '11:00', title: '크리스마스 행사' },
      { id: 'e2', s: dm(30), e: dm(30), t1: '', title: '재고 조사' },
    ],
  });
  const off = (id, c, d, o = {}) =>
    put('offreq/' + id, {
      crew: 'k' + c,
      name: nm[c],
      email: mails[c],
      date: d,
      kind: '',
      st: 'ok',
      memo: '',
      by: [A, M, S, J][c],
      at: now,
      ...o,
    });
  off('f1', 2, dm(17));
  off('f2', 3, dm(22), { kind: 'pm' });
  off('f3', 2, dm(31), { st: 'wait' });
  off('f4', 1, dm(11), { lt: 'ann' });
  put('leave/cfg', { on: true, t: 'ann', ann: 15, mon: 1 });
  for (const e of mails) put('hr/' + e, { hire: '2025-03-02', ctype: 'full', birth: '1995-05-05' });
  // 나
  put(`users/${M}/todo/a1`, {
    title: '쇼핑백 100장 주문',
    due: k(0),
    dueT: '17:00',
    done: false,
    memo: '',
    rem: 0,
    at: now,
  });
  put(`users/${M}/todo/a2`, {
    title: '선물 포장 샘플 만들기',
    due: k(2),
    dueT: '',
    done: false,
    memo: '',
    rem: 0,
    at: now,
  });
  put(`users/${M}/todo/a3`, { title: '명함 재고 확인', due: '', dueT: '', done: false, memo: '', rem: 0, at: now });
  put(`users/${M}/cal/b1`, { title: '거래처 미팅', s: k(0), e: k(0), t1: '14:00' });
  put('kudo/k1', { from: A, to: mails[1], text: '행사 준비 정말 꼼꼼하게 해 줘서 고마워요!', at: ago(200) });
  put('kudo/k2', { from: M, to: mails[2], text: '손님께 끝까지 친절하게 안내해 줘서 멋졌어요 👏', at: ago(1500) });
  for (let d = 1; d < 9; d++) {
    const day = k(-d);
    put('att/' + mails[1] + '_' + day, {
      email: mails[1],
      date: day,
      in: Date.parse(day + 'T10:2' + (d % 8) + ':00+09:00'),
      out: Date.parse(day + 'T19:3' + (d % 9) + ':00+09:00'),
      by: M,
    });
  }
  put('people/cfg', { unit: 'q', attFrom: k(-8), grace: 5 });
  put('oo/o1', {
    email: mails[1],
    date: k(3),
    agenda: [{ t: '연말 행사 때 힘든 점', by: A }],
    note: '',
    todo: [],
    by: A,
    at: now,
  });
  put('evc/ev1', {
    name: '2026 하반기 평가',
    from: k(-5),
    to: k(10),
    items: [
      { l: '업무 성과', d: '맡은 업무의 달성도' },
      { l: '고객 응대', d: '친절·응대 품질' },
      { l: '팀워크', d: '동료와 협업' },
    ],
    st: 'self',
    by: A,
    at: now,
  });
  const cv = [
    ['h1', '오픈 준비'],
    ['ck', '조명·음악 켜기', 1],
    ['ck', '포스 켜고 시재 확인', 1],
    ['ck', '진열대 먼지 닦기', 0],
    ['ck', '쇼핑백 채우기', 0],
    ['h2', '참고'],
    ['p', '포장지는 카운터 아래 서랍에 있어요.'],
  ];
  for (let i = 0; i < cv.length; i++)
    put('channels/c2/canvas/b' + i, {
      t: cv[i][0],
      text: cv[i][1],
      ord: i + 1,
      done: !!cv[i][2],
      doneBy: cv[i][2] ? S : '',
      doneAt: cv[i][2] ? ago(60) : null,
      by: S,
      at: ago(60),
    });
}
