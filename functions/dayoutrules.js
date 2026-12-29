/* 📤 일별 매출 → 구글 시트 (원제님 2026-12-05) — 규칙만 (다른 규칙 파일 calrules 만 써요 · CI 는 functions 패키지를 안 깔아요)
   한 줄에 하루: 날짜 | 소담상회 결제 건수 | 소담상회 할인 포함 매출 | 소담이츠 결제 건수 | 소담이츠 매출
   상회 = sales/{날짜} (BOARD 와 같은 값) · 이츠 = pos/eats/days/{날짜} (토스 API) · 테스트 tests/dayout.test.js */
import { addDay } from './calrules.js';
export const DAYOUT_TAB = '일별 매출';
export const DAYOUT_HEAD = [
  '날짜',
  '소담상회 결제 건수',
  '소담상회 할인 포함 매출',
  '소담이츠 결제 건수',
  '소담이츠 매출',
];
/* 절대 쓰면 안 되는 시트 (읽기만 · CLAUDE.md '지켜야 할 것') */
export const NO_WRITE = [
  '1xTOONXaAHew5cVgk6V5j_ABLiTWB3dbVhu60cwvEbkU',
  '1_Gq8Vm8xY_farkQm6HNFOLUAJFLVgxynuzEXRzlSE3Y',
];
/* 쓸 수 있는 시트인지: 금지 목록·데이터 연동에서 읽어 오는 시트(원본)는 안 돼요 */
export function writeOk(id, srcIds) {
  id = String(id || '');
  if (!/^[A-Za-z0-9_-]{20,}$/.test(id)) return false;
  return NO_WRITE.indexOf(id) < 0 && (srcIds || []).indexOf(id) < 0;
}
const gross = (p) => Math.round(p.gross || (p.sales || 0) + (p.disc || 0));
/* 영업하지 않은 날에 찍힌 매출은 다른 날 줄에 더해요 {찍힌 날: 더할 날} (원제님 2026-12-29)
   시트에만 · BOARD 와 매출 기록은 찍힌 날 그대로 */
export const MOVE = { '2026-12-28': '2026-12-29' };
/* 이 날들의 줄을 만들 때 읽어야 하는 날 (더해지는 날까지) */
export function readFor(days) {
  return days.concat(Object.keys(MOVE).filter((d) => days.indexOf(MOVE[d]) >= 0 && days.indexOf(d) < 0));
}
function rowOf(d, sang, eats) {
  const r = [d, 0, 0, 0, 0];
  if (MOVE[d]) return r;
  readFor([d]).forEach((x) => add(r, (sang || {})[x], (eats || {})[x]));
  return r;
}
function add(r, s, e) {
  if (s) {
    r[1] += s.orders || 0;
    r[2] += gross(s);
  }
  if (e) {
    r[3] += e.orders || 0;
    r[4] += Math.round(e.sales || 0);
  }
}
/* sang·eats: {날짜: 하루 요약} → 시트 줄 (첫 기록 날부터 to 까지 날마다 · 기록 없는 날은 0) */
export function dayoutRows(sang, eats, to) {
  const ds = Object.keys(sang || {})
    .concat(Object.keys(eats || {}))
    .filter((d) => /^\d{4}-\d\d-\d\d$/.test(d) && d <= to)
    .sort();
  if (!ds.length) return [];
  const out = [];
  for (let d = ds[0]; d <= to; d = addDay(d, 1)) {
    out.push(rowOf(d, sang, eats));
    if (out.length > 4000) break;
  }
  return out;
}
/* 저장해 둔 줄에 최근 날만 고쳐 넣기 (날짜 순 유지) */
export function patchRows(rows, sang, eats, days) {
  const M = {};
  (rows || []).forEach((r) => (M[r[0]] = r));
  days.forEach(function (d) {
    M[d] = rowOf(d, sang, eats);
  });
  return Object.keys(M)
    .sort()
    .map((d) => M[d]);
}

/* ── 양식 탭 (원제님 2026-12-05: '매출 기입' 탭 양식에 맞춰) ──
   머리글 줄에 날짜 · (상회 결제건수) · (상회 매출) · (이츠 결제건수) · (이츠 매출) 칸이 있는 탭을 찾아,
   날짜 칸이 있는 줄마다 그 날 숫자만 채워요 (날짜·요일 등 다른 칸·오늘 뒤 날짜 줄은 건드리지 않아요) */
const norm = (s) => String(s == null ? '' : s).replace(/\s/g, '');
export function formCols(h) {
  const H = (h || []).map(norm),
    f = (re1, re2) => H.findIndex((x) => re1.test(x) && re2.test(x));
  const c = {
    date: H.indexOf('날짜'),
    sc: f(/상회/, /건수/),
    ss: f(/상회/, /매출/),
    ec: f(/이츠/, /건수/),
    es: f(/이츠/, /매출/),
  };
  return Object.keys(c).every((k) => c[k] >= 0) ? c : null;
}
/* 여러 탭의 첫 3줄 → 양식 탭 {tab, hr(머리글 줄 번호, 1부터), cols} 또는 null */
export function findForm(tabs) {
  for (const t of tabs || []) {
    for (let i = 0; i < Math.min(3, (t.rows || []).length); i++) {
      const cols = formCols(t.rows[i]);
      if (cols) return { tab: t.title, hr: i + 1, cols };
    }
  }
  return null;
}
function day(v) {
  const m = String(v == null ? '' : v).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? m[1] + '-' + (+m[2] < 10 ? '0' : '') + +m[2] + '-' + (+m[3] < 10 ? '0' : '') + +m[3] : '';
}
export function colName(i) {
  let s = '';
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}
/* below: 머리글 아래 줄들(지금 시트 값) · rows: dayoutRows 줄 · to: 오늘
   → [{range, values}] · 날짜가 오늘까지인 줄이 이어진 덩어리마다 네 칸(상회 건수·매출, 이츠 건수·매출)
   날짜 없는 줄·오늘 뒤 줄은 아예 쓰지 않아요 (그 줄의 글·수식을 지키려고) */
export function formWrites(f, below, rows, to) {
  const M = {};
  (rows || []).forEach((r) => (M[r[0]] = r));
  const c = f.cols,
    pick = [
      ['sc', 1],
      ['ss', 2],
      ['ec', 3],
      ['es', 4],
    ];
  const out = [];
  let run = null;
  const flush = function () {
    if (!run) return;
    pick.forEach(function (p) {
      const L = colName(c[p[0]]);
      out.push({
        range: L + run.a + ':' + L + run.b,
        values: run.ds.map((d) => [M[d] ? M[d][p[1]] : 0]),
      });
    });
    run = null;
  };
  (below || []).forEach(function (r, i) {
    const d = day(r && r[c.date]),
      row = f.hr + 1 + i;
    if (d && d <= to) {
      if (!run) run = { a: row, b: row, ds: [] };
      run.b = row;
      run.ds.push(d);
    } else flush();
  });
  flush();
  return out;
}
