/* 🟦 포스 플러그인 재고 (원제님 2026-12-05) — 소담상회 포스 안의 플러그인(sodam-app-store-stock)이 보내는 재고를
   재고 시트와 같은 표 모양으로 바꿔요 → sheetparse.normStock 을 그대로 써서 STOCK 화면은 바뀌지 않아요
   플러그인이 보내는 한 상품 = {i 상품ID, n 이름, b 바코드, c 카테고리, q 현재 재고|null, p 판매가, m 재고 관리(1|0), t 마지막 변경 시각, s 상태, r 제조사(1.0.9부터)}
   서버(index.js)와 테스트가 같이 써요 · node 기본 모듈(crypto)만 써요 */
import { createHash, timingSafeEqual } from 'crypto';

export const STOCK_MID = '668938'; /* 소담상회만 */
const MAX_ITEMS = 20000;
/* 재고 시트 '재고' 탭과 같은 머리글 */
export const SHEET_COLS = [
  '상품 ID',
  '상품명',
  '바코드',
  '옵션',
  '카테고리',
  '현재 재고',
  '판매가',
  '재고 관리',
  '재고 최종 변경 시각',
  '갱신 시각',
];

function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
/* ms → 한국 시각 'YYYY-MM-DD HH:MM:SS' (시트와 같은 모양) */
function kstStamp(ms) {
  const d = new Date(ms + 9 * 3600e3);
  return (
    d.getUTCFullYear() +
    '-' +
    pad(d.getUTCMonth() + 1) +
    '-' +
    pad(d.getUTCDate()) +
    ' ' +
    pad(d.getUTCHours()) +
    ':' +
    pad(d.getUTCMinutes()) +
    ':' +
    pad(d.getUTCSeconds())
  );
}
/* 포스가 주는 마지막 변경 시각 → 시트 모양. 시간대가 있으면 한국 시각으로, 없으면 포스(한국) 시각 그대로 */
export function stampOf(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (/[zZ]$|[+-]\d\d:?\d\d$/.test(s)) {
    const t = Date.parse(s);
    if (isFinite(t)) return kstStamp(t);
  }
  const m = s.match(/^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?/);
  return m ? m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5] + ':' + (m[6] || '00') : s.slice(0, 19);
}
const str = (v, n) =>
  String(v == null ? '' : v)
    .replace(/[\u0000-\u001f]/g, ' ')
    .trim()
    .slice(0, n);
function numOr(v, d) {
  const x = typeof v === 'number' ? v : parseFloat(v);
  return isFinite(x) ? x : d;
}

/* 받은 본문 확인 → 깨끗한 상품 목록 · 이상하면 오류 글 */
export function cleanPush(body) {
  if (!body || typeof body !== 'object') return { err: '본문이 없어요' };
  if (String(body.mid || '') !== STOCK_MID) return { err: '소담상회 포스가 아니에요' };
  if (!Array.isArray(body.items)) return { err: 'items 가 없어요' };
  if (body.items.length > MAX_ITEMS) return { err: '상품이 너무 많아요' };
  const seen = {};
  const items = [];
  body.items.forEach((x) => {
    if (!x || typeof x !== 'object') return;
    const id = str(x.i, 30);
    if (!/^\d+$/.test(id) || seen[id]) return;
    if (x.s === 'DELETED') return;
    seen[id] = 1;
    items.push({
      i: id,
      n: str(x.n, 200),
      b: str(x.b, 60),
      c: str(x.c, 60),
      q: x.q == null || x.q === '' ? null : numOr(x.q, null),
      p: numOr(x.p, 0),
      m: x.m ? 1 : 0,
      t: stampOf(x.t),
      r: str(x.r, 60),
    });
  });
  return { items, v: str(body.v, 20) };
}

/* 상품 목록 → 재고 시트와 같은 표 {cols, rows} (normStock 이 읽는 모양) */
export function pluginTable(items, at) {
  const now = kstStamp(at);
  return {
    cols: SHEET_COLS.slice(),
    rows: items
      .filter((x) => x.n)
      .map((x) => [x.i, x.n, x.b, '', x.c, x.q == null ? '' : String(x.q), String(x.p), x.m ? 'Y' : 'N', x.t, now]),
  };
}

/* 포스 제조사 vs 상품 DB 제조사 (원제님 2026-12-17: 상품 DB 시트를 앱에서 빼기 전 확인) — 상품 ID 로 맞춤
   pdb = 상품 DB 표 {cols, rows} | null → {tot, has 포스에 제조사 있음, same, diff, posOnly, dbOnly, none, ex[{n, pos, db}]} */
export function makerCmp(items, pdb) {
  const norm = (s) => String(s || '').replace(/\s+/g, '');
  const ci = (nm) => (pdb ? pdb.cols.findIndex((c) => norm(c) === nm) : -1);
  const pi = ci('상품ID'),
    pm = ci('제조사');
  const D = {};
  if (pi >= 0 && pm >= 0)
    pdb.rows.forEach((r) => {
      const id = String(r[pi] || '').trim();
      if (/^\d+$/.test(id)) D[id] = String(r[pm] || '').trim();
    });
  const o = { tot: 0, has: 0, same: 0, diff: 0, posOnly: 0, dbOnly: 0, none: 0, ex: [] };
  (items || []).forEach((x) => {
    o.tot++;
    const p = String(x.r || '').trim(),
      d = D[x.i] || '';
    if (p) o.has++;
    if (p && d) {
      if (norm(p) === norm(d)) o.same++;
      else {
        o.diff++;
        if (o.ex.length < 8) o.ex.push({ n: x.n, pos: p, db: d });
      }
    } else if (p) o.posOnly++;
    else if (d) o.dbOnly++;
    else o.none++;
  });
  return o;
}

/* 연결 열쇠: 원문은 저장하지 않고 sha256 만 */
export function keyHash(k) {
  return createHash('sha256')
    .update('sodam-stock:' + String(k || ''))
    .digest('hex');
}
export function keyOk(k, h) {
  if (!k || !h) return false;
  const a = Buffer.from(keyHash(k)),
    b = Buffer.from(String(h));
  return a.length === b.length && timingSafeEqual(a, b);
}

/* 시트 재고 vs 플러그인 재고 비교 (normStock 결과 줄 끼리, 상품 ID 로) — 관리자 화면 */
export function compareInv(sheetRows, plugRows) {
  const P = {};
  plugRows.forEach((r) => (P[r[0]] = r));
  let same = 0,
    diff = 0,
    onlySheet = 0;
  const ex = [];
  const S = {};
  sheetRows.forEach((r) => {
    S[r[0]] = 1;
    const p = P[r[0]];
    if (!p) {
      onlySheet++;
      return;
    }
    if (!r[7] && !p[7]) {
      same++;
      return;
    }
    if (r[5] === p[5]) same++;
    else {
      diff++;
      if (ex.length < 8) ex.push({ n: r[1], s: r[5], p: p[5], st: r[8], pt: p[8] });
    }
  });
  const onlyPlug = plugRows.filter((r) => !S[r[0]]).length;
  return { same, diff, onlySheet, onlyPlug, ex };
}

/* 연결 요청 (포스 설정 칸이 워커 플러그인엔 안 보여서 · 원제님 2026-12-05)
   플러그인이 처음 켜질 때 열쇠를 스스로 만들어 포스 안(secureStore)에 두고 보냄 → 처음 보는 열쇠면 '연결 요청'
   → 관리자가 앱에서 승인하면 그 열쇠의 지문을 secrets/stockpush 에 · 열쇠 모양 = 영문·숫자·-_ 32~100자 */
export function pairKeyOk(k) {
  return typeof k === 'string' && /^[A-Za-z0-9_-]{32,100}$/.test(k);
}
/* 화면에 보여 줄 짧은 표시 (지문 앞 6자) */
export function fpOf(h) {
  return String(h || '')
    .slice(0, 6)
    .toUpperCase();
}
/* 연결 요청 문서 다음 모양 (원제님 2026-12-05: 테스트 단말기가 2대라 기기마다 열쇠가 따로 → 여러 기기)
   p.d = {지문6자: {h, at, first, n, v}} · 하루 넘게 소식 없는 기기는 빼고 · 많아야 MAXDEV 대 */
export const MAXDEV = 5;
export function pairNext(p, h, c, now) {
  const d = {};
  Object.entries((p && p.d) || {}).forEach(([k, x]) => {
    if (x && now - (x.at || 0) < 24 * 3600e3) d[k] = x;
  });
  const fp = fpOf(h),
    old = d[fp];
  d[fp] = { h, at: now, first: (old && old.first) || now, n: c.items.length, v: c.v || '' };
  const keep = Object.keys(d)
    .sort((x, y) => d[y].at - d[x].at)
    .slice(0, MAXDEV);
  const out = {};
  keep.forEach((k) => (out[k] = d[k]));
  return { d: out, at: now };
}
/* 승인된 열쇠 지문들 (예전 한 개짜리 h 도 같이) */
export function approvedHashes(sec) {
  if (!sec) return [];
  const L = Array.isArray(sec.hs) ? sec.hs.slice() : [];
  if (sec.h && L.indexOf(sec.h) < 0) L.push(sec.h);
  return L;
}
export function keyOkAny(k, sec) {
  return approvedHashes(sec).some((h) => keyOk(k, h));
}

/* 포스 소식 {mid, v, diag{ev, err}} → 저장할 모양 · 매장 번호도 남김(다른 매장 포스면 카드에 경고) · 이상하면 null */
export function diagOf(body) {
  if (!body || !/^\d{1,12}$/.test(String(body.mid || '')) || !body.diag) return null;
  const ev = str(body.diag.ev, 20);
  if (!/^[a-z]{2,20}$/.test(ev)) return null;
  return { ev, err: str(body.diag.err, 500), v: str(body.v, 20), mid: String(body.mid) };
}
