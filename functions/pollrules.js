/* 🗳 투표 규칙 (원제님 2026-12-20, 카카오톡 투표 참고) — 다른 모듈을 쓰지 않아요 (앱 화면·테스트도 같이 씀)
   메시지 poll {q 제목, o[{t 항목, n 표 수, by 추가한 사람(익명이 아니면)}], multi 복수 선택, anon 익명, add 참여자 항목 추가,
               end 마감 시각 ms(0 = 없음), done 끝남, n 참여한 사람 수, who{항목 번호: [uid]}(익명이 아니면), by 만든 사람}
   누가 뭘 골랐는지는 서버만 보는 polls/{mid}/v/{uid} 에 · 내가 고른 것은 users/{uid}/pollv/{mid} (나만 읽음) */
export const MAX_OPT = 10; /* 만들 때 */
export const MAX_ALL = 20; /* 참여자가 더한 것까지 */
export const MAX_Q = 200;
export const MAX_T = 80;
export const MAX_END = 30 * 864e5; /* 마감은 30일 안 */

function clean(s, n) {
  return String(s == null ? '' : s)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
}
/* 만들기 값 확인 → 메시지에 넣을 poll (틀리면 throw 안내 글) */
export function makePoll(d, by, now) {
  d = d || {};
  const q = clean(d.q, MAX_Q);
  if (!q) throw new Error('투표 제목을 적어 주세요');
  const seen = {},
    o = [];
  for (const x of Array.isArray(d.opts) ? d.opts : []) {
    const t = clean(x, MAX_T);
    if (!t || seen[t]) continue;
    seen[t] = 1;
    o.push({ t, n: 0 });
  }
  if (o.length < 2) throw new Error('항목을 2개 이상 적어 주세요 (같은 항목은 하나로 쳐요)');
  if (o.length > MAX_OPT) throw new Error('항목은 ' + MAX_OPT + '개까지예요');
  let end = Number(d.end) || 0;
  if (end) {
    if (end < now + 60e3) throw new Error('마감 시각은 지금보다 뒤로 골라 주세요');
    if (end > now + MAX_END) throw new Error('마감은 30일 안으로 골라 주세요');
    end = Math.floor(end);
  }
  const anon = !!d.anon;
  const p = { q, o, multi: !!d.multi, anon, add: !!d.add, end, done: false, n: 0, by };
  if (!anon) p.who = {};
  return p;
}
export function isOpen(p, now) {
  return !!p && !p.done && (!p.end || p.end > now);
}
/* 고른 항목 번호 확인: 숫자·범위·겹침 · 복수 선택이 아니면 하나까지 · 빈 목록 = 투표 취소 */
export function cleanSel(p, sel) {
  if (!Array.isArray(sel)) throw new Error('고른 항목을 다시 확인해 주세요');
  const out = [];
  for (const x of sel) {
    const i = Number(x);
    if (!Number.isInteger(i) || i < 0 || i >= p.o.length) throw new Error('없는 항목이에요');
    if (out.indexOf(i) < 0) out.push(i);
  }
  if (!p.multi && out.length > 1) throw new Error('하나만 고를 수 있어요');
  return out.sort((a, b) => a - b);
}
/* 투표 반영: 예전 선택(prev)을 빼고 새 선택(sel)을 더한 poll 을 새로 돌려줘요 (원래 것은 그대로) */
export function applyVote(p, prev, sel, uid) {
  const q = JSON.parse(JSON.stringify(p));
  prev = prev || [];
  prev.forEach((i) => {
    if (q.o[i]) q.o[i].n = Math.max(0, (q.o[i].n || 0) - 1);
  });
  sel.forEach((i) => (q.o[i].n = (q.o[i].n || 0) + 1));
  const was = prev.length > 0,
    now = sel.length > 0;
  q.n = Math.max(0, (q.n || 0) + (now && !was ? 1 : !now && was ? -1 : 0));
  if (!q.anon) {
    const w = q.who || {};
    prev.forEach((i) => {
      const L = (w[i] || []).filter((u) => u !== uid);
      if (L.length) w[i] = L;
      else delete w[i];
    });
    sel.forEach((i) => {
      const L = w[i] || [];
      if (L.indexOf(uid) < 0) L.push(uid);
      w[i] = L;
    });
    q.who = w;
  }
  return q;
}
/* 참여자 항목 추가 */
export function addOpt(p, t, uid) {
  if (!p.add && uid !== p.by) throw new Error('이 투표는 항목을 더할 수 없어요');
  t = clean(t, MAX_T);
  if (!t) throw new Error('항목을 적어 주세요');
  if (p.o.some((x) => x.t === t)) throw new Error('이미 있는 항목이에요');
  if (p.o.length >= MAX_ALL) throw new Error('항목은 ' + MAX_ALL + '개까지예요');
  const q = JSON.parse(JSON.stringify(p));
  q.o.push(p.anon ? { t, n: 0 } : { t, n: 0, by: uid });
  return q;
}
/* 아직 투표하지 않은 사람 (멤버 − 참여한 사람) */
export function notVoted(members, voters) {
  const v = {};
  (voters || []).forEach((u) => (v[u] = 1));
  return (members || []).filter((u, i, a) => !v[u] && a.indexOf(u) === i);
}
/* 결과 한 줄 (마감 알림·미리보기용): 가장 많은 항목 · 같으면 함께 */
export function topLine(p) {
  const max = Math.max(0, ...p.o.map((x) => x.n || 0));
  if (!max) return '아무도 투표하지 않았어요';
  const tops = p.o.filter((x) => (x.n || 0) === max).map((x) => x.t);
  return tops.join(', ') + ' ' + max + '표' + (tops.length > 1 ? ' (같은 표)' : '') + ' · ' + (p.n || 0) + '명 참여';
}
