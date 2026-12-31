/* 📘 매뉴얼 계산 한 곳 (원제님 2026-12-30) — 앱(web/src/manual*.js)과 테스트(tests/manual.test.js)가 같이 써요
   페이지 = manual/{id} {g 묶음, up 상위 페이지, ord 순서, ic 이모지, t 제목, b [블록], by, at, ed 앱에서 수정함, imp 가져온 내용 표시}
   블록 = {t 종류, x 글, d 안쪽 단계(0~4)} + 표 {r: [{c: [칸…]}]} · 사진 {u, p, w, h} · 파일 {u, p, n, z}
   접는 칸(tg)·강조(cl)는 바로 아래의 더 안쪽 블록들을 담아요. 글 안은 **굵게** · [글](주소) · [글](m:페이지id) · [글](a:앱 화면)
   다른 모듈을 불러오지 않아요. */
export const GROUPS = [
  ['shop', '매장 매뉴얼'],
  ['app', '소담 앱 사용설명서'],
  ['az', 'A to Z 가이드'],
];
/* 고른 페이지가 아니면 하위 페이지를 접어 두는 묶음 (원제님 2026-12-30: A to Z) */
export const FOLD = ['az'];
/* 글 안에서 바로 갈 수 있는 앱 화면 [글](a:열쇠) → 그 화면의 기능(꺼 두면 링크 없이 글자만 · '' = 늘 있음)
   이동은 web/src/manualgo.js */
export const SCREENS = {
  me: '',
  todo: '',
  att: 'att',
  eval: 'eval',
  oo: 'oo',
  kudo: 'kudo',
  card: 'card',
  set: '',
  cal: 'cal',
  off: 'leave',
  proj: 'proj',
  stock: 'inv',
  order: 'order',
  po: 'order',
  rcv: 'rcv',
  job: 'rcv',
  iss: 'rcv',
  loss: 'mv',
  mv: 'mv',
  walk: 'walk',
  settle: 'settle',
  hint: 'vmd',
  map: 'vmd',
  req: 'vmd',
  log: 'vmd',
  perf: 'vmd',
  res: 'vmd',
  vset: 'vmd',
  home: 'board',
  sales: 'board',
  prod: 'board',
  brand: 'board',
  traffic: 'board',
  disc: 'board',
  kpi: 'kpi',
  okr: 'okr',
};
export const KINDS = [
  ['p', '글'],
  ['h2', '제목'],
  ['h3', '작은 제목'],
  ['ul', '목록 •'],
  ['ol', '목록 1.'],
  ['tg', '접는 칸'],
  ['cl', '강조'],
  ['qt', '인용'],
  ['tb', '표'],
  ['im', '사진'],
  ['fl', 'PDF 파일'],
  ['hr', '구분선'],
];
const HOLD = { tg: 1, cl: 1, ul: 1, ol: 1 };
const lv = (b) => Math.max(0, Math.min(4, +b.d || 0));

/* 평평한 블록 → 나무 [{b, i 몇 번째, k [안쪽]}] · 담을 수 없는 블록 아래의 안쪽 단계는 같은 줄로 */
export function tree(L) {
  const top = [],
    st = [{ d: -1, k: top }];
  (L || []).forEach((b, i) => {
    const d = lv(b);
    while (st[st.length - 1].d >= d) st.pop();
    const n = { b, i, k: [] };
    st[st.length - 1].k.push(n);
    if (HOLD[b.t]) st.push({ d, k: n.k });
  });
  return top;
}
/* 이 블록을 담고 있는 접는 칸들 (검색에서 그 자리로 갈 때 펼쳐요) */
export function holders(L, i) {
  const out = [];
  let d = lv(L[i] || {});
  for (let j = i - 1; j >= 0 && d > 0; j--)
    if (lv(L[j]) < d) {
      d = lv(L[j]);
      if (L[j].t === 'tg') out.push(j);
    }
  return out;
}
/* 꾸밈 기호를 뺀 글 */
export function plain(s) {
  return String(s == null ? '' : s)
    .replace(/\[([^\]\n]+)\]\((?:https?:\/\/|[ma]:)[^)\s]+\)/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1');
}
export function blockText(b) {
  return b.t === 'tb'
    ? (b.r || []).map((r) => (r.c || []).map(plain).join(' · ')).join(' / ')
    : plain([b.x, b.n].filter(Boolean).join(' '));
}
/* 순서대로 (같은 묶음·같은 상위) */
export function kids(P, g, up) {
  return P.filter((p) => p.g === g && (p.up || '') === (up || '')).sort(
    (a, b) => (+a.ord || 0) - (+b.ord || 0) || String(a.t).localeCompare(String(b.t), 'ko'),
  );
}
/* 목차에 보이는 순서 전부 [페이지, 단계] · 상위 페이지가 없어진 페이지도 빠지지 않게 */
export function flat(P, g) {
  const has = new Set(P.map((p) => p.id)),
    Q = P.map((p) => (p.up && (!has.has(p.up) || p.up === p.id) ? { ...p, up: '' } : p)),
    out = [],
    done = new Set();
  const go = (up, d) =>
    kids(Q, g, up).forEach((p) => {
      if (done.has(p.id)) return;
      done.add(p.id);
      out.push([p, d]);
      go(p.id, d + 1);
    });
  go('', 0);
  return out;
}
/* 목차에서 펼쳐 둘 페이지 → Set(id) · 접는 묶음(FOLD)은 고른 페이지(id)가 있는 가지만, 나머지는 모두
   fold {페이지 id: true 펼침|false 접음} = 화살표나 이름을 다시 눌러 직접 바꾼 것 (이것이 먼저 · 원제님 2026-12-31) */
export function opened(L, g, id, fold = {}) {
  const by = new Map(L.map((x) => [x[0].id, x[0]])),
    open = new Set();
  if (FOLD.includes(g)) for (let p = by.get(id); p && !open.has(p.id); p = by.get(p.up)) open.add(p.id);
  else by.forEach((p, k) => open.add(k));
  by.forEach((p, k) => k in fold && (fold[k] ? open.add(k) : open.delete(k)));
  return open;
}
/* 목차에 보일 줄 = 위 페이지가 모두 펼쳐진 것 */
export function shown(L, open) {
  const see = new Set();
  return L.filter(([p, d]) => (!d || (open.has(p.up) && see.has(p.up))) && see.add(p.id));
}
/* 'after 페이지 바로 다음' 자리의 순서 값 (after '' = 맨 앞) */
export function ordAfter(L, after) {
  const i = L.findIndex((p) => p.id === after),
    a = L[i],
    n = L[i + 1];
  if (!a) return L.length ? (+L[0].ord || 0) - 10 : 10;
  return n ? ((+a.ord || 0) + (+n.ord || 0)) / 2 : (+a.ord || 0) + 10;
}
/* 검색: 띄어 쓴 낱말이 모두 있는 페이지 → 목차와 같은 순서로 (매장 → 앱 → A to Z · 원제님 2026-12-31) [{p, i 블록(-1 제목), s 앞뒤 글}] */
export function find(P, q) {
  const W = String(q || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!W.length) return [];
  const out = [];
  GROUPS.flatMap((g) => flat(P, g[0])).forEach(([p]) => {
    const t = String(p.t || '').toLowerCase(),
      X = (p.b || []).map(blockText),
      all = [t, ...X].join('\n').toLowerCase();
    if (!W.every((w) => all.includes(w))) return;
    if (W.every((w) => t.includes(w))) return out.push({ p, i: -1, s: '' });
    let best = -1,
      n = 0;
    X.forEach((x, i) => {
      const c = W.filter((w) => x.toLowerCase().includes(w)).length;
      if (c > n) ((n = c), (best = i));
    });
    if (best < 0) return out.push({ p, i: -1, s: '' });
    const s = X[best].replace(/\s+/g, ' '),
      at = Math.max(0, ...W.map((w) => s.toLowerCase().indexOf(w)).filter((k) => k >= 0)),
      from = Math.max(0, at - 24);
    out.push({ p, i: best, s: (from ? '…' : '') + s.slice(from, from + 90) + (s.length > from + 90 ? '…' : '') });
  });
  return out;
}
/* 표 ↔ 적는 글 (한 줄 = 한 행 · 칸은 | 로 나눠요) */
export function rowsText(r) {
  return (r || []).map((x) => (x.c || []).map((c) => String(c).replace(/\n/g, ' ')).join(' | ')).join('\n');
}
export function textRows(s) {
  const L = String(s || '')
      .split('\n')
      .filter((x) => x.trim())
      .map((x) => x.split('|').map((c) => c.trim())),
    n = Math.max(0, ...L.map((x) => x.length));
  return L.map((c) => ({ c: c.concat(Array(n - c.length).fill('')) }));
}
/* 수정 화면에서는 이어진 목록을 한 칸에 모아 적어요 (한 줄 = 한 항목) ↔ 저장할 땐 한 줄씩 나눠요 */
export function toEdit(L) {
  const out = [];
  (L || []).forEach((b) => {
    const a = out[out.length - 1];
    if (a && (b.t === 'ul' || b.t === 'ol') && a.t === b.t && lv(a) === lv(b)) a.x += '\n' + (b.x || '');
    else out.push(b.t === 'tb' ? { ...b, x: rowsText(b.r) } : { ...b, x: b.x || '' });
  });
  return out;
}
export function fromEdit(L) {
  const out = [];
  (L || []).forEach((b) => {
    if (b.t === 'ul' || b.t === 'ol')
      String(b.x || '')
        .split('\n')
        .forEach((x) => out.push({ ...b, x }));
    else if (b.t === 'tb') out.push({ ...b, x: '', r: textRows(b.x) });
    else out.push(b);
  });
  return clean(out);
}
/* 저장할 블록만 깨끗하게: 빈 글·주소 없는 사진은 버리고 필요한 칸만 */
export function clean(L) {
  return (L || [])
    .map((b) => {
      const o = { t: b.t },
        x = String(b.x || '').trim(),
        d = lv(b);
      if (d) o.d = d;
      if (x) o.x = x;
      if (b.t === 'tb') o.r = (b.r || []).filter((r) => (r.c || []).some((c) => String(c).trim()));
      if (b.t === 'im' || b.t === 'fl') ['u', 'p', 'w', 'h', 'n', 'z'].forEach((k) => b[k] && (o[k] = b[k]));
      return o;
    })
    .filter((o) => (o.t === 'hr' ? true : o.t === 'tb' ? o.r.length : o.t === 'im' || o.t === 'fl' ? o.u : o.x));
}
/* 앱과 함께 배포되는 사용설명서(web/public/manual/app.json)의 내용 표시: 글·사진이 바뀌면 달라져요 */
export function mark(p) {
  const s = JSON.stringify([p.t, p.ic || '', p.b]);
  let a = 5381,
    c = 52711;
  for (let i = 0; i < s.length; i++) {
    a = (a * 33) ^ s.charCodeAt(i);
    c = (c * 31) ^ s.charCodeAt(i);
  }
  return 'g' + (a >>> 0).toString(36) + (c >>> 0).toString(36);
}
/* 저장된 페이지 D + 앱과 함께 온 사용설명서 G(mk = mark) → 보일 페이지 (원제님 2026-12-31 '자동 수정')
   앱에서 직접 수정한 페이지(ed)는 그대로 두고, 그 뒤 설명서가 바뀌었으면 stale(관리자에게 알림)
   auto 페이지 = 자동으로 바뀌는 것 · 예전에 가져온 사용설명서는 새 설명서가 대신해요 */
export function withGuide(D, G) {
  if (!G || !G.length) return D;
  const g = new Map(G.map((p) => [p.id, p])),
    d = new Map(D.map((p) => [p.id, p]));
  return D.filter((p) => p.ed || (!g.has(p.id) && !(p.g === 'app' && p.imp)))
    .map((p) => (g.has(p.id) ? { ...p, auto: true, mk: g.get(p.id).mk, stale: p.imp !== g.get(p.id).mk } : p))
    .concat(
      G.filter((p) => !(d.get(p.id) || {}).ed).map((p) => ({
        ...p,
        auto: true,
        imp: p.mk,
        rev: (d.get(p.id) || {}).rev || '',
      })),
    );
}
/* 이 페이지가 쓰는 올린 파일 경로 */
export function paths(L) {
  return (L || []).map((b) => b.p).filter(Boolean);
}
/* 가져올 페이지마다: new 새 페이지 · same 그대로 · chg 바뀜 · ed 앱에서 수정한 페이지(처음엔 선택 해제) */
export function impState(cur, inc) {
  if (!cur) return 'new';
  if (cur.imp === inc.h) return 'same';
  return cur.ed ? 'ed' : 'chg';
}
/* 가져오기 파일이 맞는지 → 이상하면 안내 글, 괜찮으면 '' */
export function impBad(o) {
  if (!o || o.kind !== 'sodam-manual' || !Array.isArray(o.pages) || !o.pages.length) return '매뉴얼 파일이 아니에요';
  const G = GROUPS.map((x) => x[0]),
    K = KINDS.map((x) => x[0]),
    ok = o.pages.every(
      (p) =>
        /^[\w-]{1,60}$/.test(p.id || '') &&
        G.includes(p.g) &&
        p.t &&
        p.h &&
        Array.isArray(p.b) &&
        p.b.every((b) => K.includes(b.t) && (!b.f || (o.files || {})[b.f])),
    );
  return ok ? '' : '파일 내용이 올바르지 않아요';
}
