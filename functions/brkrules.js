/* ☕ 휴게조 자동 배정 (원제님 2026-12-28) — 계산 한 곳 · 테스트 tests/brk.test.js · 다른 모듈을 불러오지 않아요
   순서: 정해진 조(그날 직접 수정 > 고정 휴게조) → 겹치지 않을 사람 → 적정 인원
   설정 cal/cfg.brk = [{f 시작일, wd[A,B,C] 평일, we[A,B,C] 주말·공휴일, apart[{a,b}]}] : 그날까지 시작한 마지막 것만 → 지난 날은 그대로 */
const G = [1, 2, 3];
function nums(q) {
  const r = [0, 1, 2].map((i) => Math.max(0, Math.floor(+(q || [])[i]) || 0));
  return r[0] + r[1] + r[2] ? r : null;
}
/* 그날 쓰는 설정 → {q 적정 인원 또는 null, apart} */
export function brkRule(list, k, we) {
  let r = null;
  (list || []).forEach((x) => {
    if (x.f <= k && (!r || x.f >= r.f)) r = x;
  });
  return { q: r ? nums(we ? r.we : r.wd) : null, apart: (r && r.apart) || [] };
}
/* 오늘부터 새 설정 (오늘 이미 바꿨으면 그것을 고쳐요) */
export function brkNext(list, k, patch) {
  let cur = { wd: [0, 0, 0], we: [0, 0, 0], apart: [] };
  const L = (list || []).slice().sort((a, b) => (a.f < b.f ? -1 : 1));
  L.forEach((x) => {
    if (x.f <= k) cur = x;
  });
  return L.filter((x) => x.f < k).concat([{ ...cur, ...patch, f: k }]);
}
/* 근무 인원 n 명을 적정 인원 비율로 → [A,B,C] (정하지 않았으면 고르게, 같으면 A 먼저) */
export function brkTarget(q, n) {
  const w = q || [1, 1, 1],
    sum = w[0] + w[1] + w[2],
    raw = w.map((x) => (x * n) / sum),
    t = raw.map(Math.floor);
  let left = n - (t[0] + t[1] + t[2]);
  [0, 1, 2]
    .sort((a, b) => raw[b] - t[b] - (raw[a] - t[a]) || w[b] - w[a] || a - b)
    .forEach((i) => {
      if (left > 0 && w[i]) {
        t[i]++;
        left--;
      }
    });
  return t;
}
/* ids = 그날 근무자(명단 순서) · fix = {id: 1|2|3} 정해진 조 · rule = brkRule 결과
   → {m {id: 조}, t [A,B,C] 맞추려는 인원, hit [[a,b]] 같은 조가 된 짝, over [조마다 넘친 인원]} */
export function brkAssign(ids, fix, rule) {
  const on = new Set(ids),
    m = {},
    g = [0, 0, 0],
    t = brkTarget(rule.q, ids.length),
    adj = {};
  const pairs = rule.apart.filter((p) => p.a !== p.b && on.has(p.a) && on.has(p.b));
  pairs.forEach((p) => {
    (adj[p.a] = adj[p.a] || new Set()).add(p.b);
    (adj[p.b] = adj[p.b] || new Set()).add(p.a);
  });
  ids.forEach((id) => {
    const v = +(fix || {})[id];
    if (v >= 1 && v <= 3) {
      m[id] = v;
      g[v - 1]++;
    }
  });
  const over = () => G.reduce((s, x) => s + Math.max(0, g[x - 1] - t[x - 1]), 0);
  /* 덜 찬 조 먼저 */
  const byFill = () =>
    G.slice().sort((a, b) => {
      const fa = t[a - 1] ? g[a - 1] / t[a - 1] : 9 + g[a - 1],
        fb = t[b - 1] ? g[b - 1] / t[b - 1] : 9 + g[b - 1];
      return fa - fb || a - b;
    });
  /* 짝이 있는 사람부터: 겹친 짝이 가장 적고, 그다음 적정 인원을 가장 덜 넘는 배정을 찾아요 */
  const need = ids
    .filter((id) => adj[id] && !m[id])
    .sort((a, b) => adj[b].size - adj[a].size || ids.indexOf(a) - ids.indexOf(b));
  if (need.length) {
    let best = null,
      cost = Infinity,
      steps = 0;
    const base = over();
    const go = (i, hit) => {
      const c = hit * 1000 + over();
      if (c >= cost || steps++ > 20000) return;
      if (i === need.length) {
        cost = c;
        best = { ...m };
        return;
      }
      const id = need[i];
      for (const x of byFill()) {
        let h = 0;
        adj[id].forEach((o) => {
          if (m[o] === x) h++;
        });
        m[id] = x;
        g[x - 1]++;
        go(i + 1, hit + h);
        delete m[id];
        g[x - 1]--;
        if (cost === base) return;
      }
    };
    go(0, 0);
    need.forEach((id) => {
      m[id] = best[id];
      g[best[id] - 1]++;
    });
  }
  ids.forEach((id) => {
    if (m[id]) return;
    m[id] = rule.q ? byFill()[0] : G.slice().sort((a, b) => g[a - 1] - g[b - 1] || a - b)[0];
    g[m[id] - 1]++;
  });
  return {
    m,
    t,
    hit: pairs.filter((p) => m[p.a] === m[p.b]).map((p) => [p.a, p.b]),
    over: G.map((x) => Math.max(0, g[x - 1] - t[x - 1])),
  };
}
