/* 💰 정산 (원제님 2026-12-04) — 서버(settle.js)가 쓰는 규칙만 모았어요. 다른 모듈을 쓰지 않아요(CI 는 functions 패키지를 안 깔아요).
   예전 정산 아티팩트가 읽던 시트·범위만 읽게 허락해요 (셀러관리 보드·상품 DB '상품 리스트(토스 포스 양식)'은 읽기만). 테스트 tests/settle.test.js */
import { createHash } from 'crypto';

export const SHEETS = {
  /* 상품 DB '상품 리스트(토스 포스 양식)' (읽기만) */
  '1_Gq8Vm8xY_farkQm6HNFOLUAJFLVgxynuzEXRzlSE3Y': ["'상품 리스트(토스 포스 양식)'!A1:I3000"],
  /* 셀러관리 보드 (읽기만) */
  '1xTOONXaAHew5cVgk6V5j_ABLiTWB3dbVhu60cwvEbkU': [
    "'선정244(1차)'!A1:BB600",
    "'선정156(2차)'!A1:AZ600",
    "'상품리스트'!A1:E3000",
  ],
  /* 실시간 매출(토스 포스 플러그인) */
  '1cbS8c9f7zPaRhSnNfiHI2YgbCGnWGT-ZK9W0FnsKULY': ["'주문상품'!A2:J", "'주문'!A2:I"],
};
export function sheetOk(id, range) {
  return !!(SHEETS[id] && SHEETS[id].indexOf(range) >= 0);
}

/* PIN 해시: 소금 + 숫자 4자리 */
export function pinHash(salt, pin) {
  return createHash('sha256')
    .update(String(salt) + ':' + String(pin))
    .digest('hex');
}
export function pinOk(pin) {
  return /^\d{4}$/.test(String(pin || ''));
}
/* PIN 이 맞으면 이 시간 동안 열려요 */
export const OPEN_MS = 12 * 3600e3;
/* 틀리면: 10분 안에 5번까지 */
export const TRY_MAX = 5;
export const TRY_WIN = 10 * 60e3;

/* 메일 주소 (예전 앱 mailOk 와 같은 기준) */
export function mailOk(m) {
  m = String(m || '').trim();
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(m) && !/\.c{2,}om$/i.test(m) && !/^emailid@/i.test(m);
}
/* 정산 메일 한 통 확인 → '' 또는 이유 */
export function mailCheck(a) {
  const to = (a && a.to) || [];
  if (!Array.isArray(to) || !to.length || to.length > 10) return '받는 사람을 확인해 주세요';
  if (!to.every(mailOk)) return '받는 사람 주소 형식이 맞지 않아요';
  if (!String(a.subject || '').trim() || String(a.subject).length > 300) return '제목을 확인해 주세요';
  if (String(a.body || '').length > 20000) return '본문이 너무 길어요';
  const at = a.attachments || [];
  if (!Array.isArray(at) || at.length > 3) return '첨부는 3개까지예요';
  let size = 0;
  for (const x of at) {
    if (!x || !x.filename || typeof x.content !== 'string') return '첨부 파일을 확인해 주세요';
    size += Math.ceil((x.content.length * 3) / 4);
  }
  if (size > 8 * 1024 * 1024) return '첨부 파일이 너무 커요(8MB까지)';
  return '';
}

/* ── 정산 매출: 12월부터 토스플레이스 API (원제님 2026-12-05) ──
   정산 화면은 그대로 '실시간 매출 시트'의 '주문상품'·'주문' 줄을 받아요. 출처가 API 면 서버가
   SETTLE_CUT 전 날은 시트 줄, 그날부터는 API 로 받은 주문(pos/sang/orders, 시트와 같은 칸 모양)을 넘겨줘요. */
export const RT_ID = '1cbS8c9f7zPaRhSnNfiHI2YgbCGnWGT-ZK9W0FnsKULY';
export const RT_LINES = "'주문상품'!A2:J";
export const RT_ORD = "'주문'!A2:I";
export const SETTLE_CUT = '2026-12-01';
const pad2 = (n) => (n < 10 ? '0' : '') + n;
/* '2026. 12. 1' · '2026-12-01' · '2026-12-01 13:24' → '2026-12-01' (정산 화면 rtDay 와 같음) */
export function cellDay(v) {
  const m = String(v == null ? '' : v).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? m[1] + '-' + pad2(+m[2]) + '-' + pad2(+m[3]) : '';
}
/* 시트 줄(자르기 전) + API 주문 [{row, lines}] → 정산 화면에 넘길 줄 */
export function mixRT(range, sheetRows, api, cut) {
  const keep = (sheetRows || []).filter((r) => !(r && cellDay(r[1]) >= cut));
  const add = [];
  (api || []).forEach(function (x) {
    if (range === RT_ORD) add.push(x.row.slice(0, 9));
    else (x.lines || []).forEach((l) => add.push(l.slice(0, 10)));
  });
  return keep.concat(add);
}
function nc(x) {
  const v = Number(String(x == null ? '' : x).replace(/[,\s원]/g, ''));
  return isFinite(v) ? v : 0;
}
/* 정산 화면 loadRT 와 같은 계산 (판매·0원만 · 실판매금액 = 정가 − 상품 할인 − 주문 할인 나눈 몫(올림)) */
export function settleOut(L, O) {
  const od = {};
  if (O) O.forEach((r) => r && r[0] && (od[r[0]] = nc(r[8])));
  const by = {};
  (L || []).forEach(function (r) {
    if (!r || !r[0]) return;
    const k = String(r[3] || '').trim();
    if (k !== '판매' && k !== '0원') return;
    (by[r[0]] || (by[r[0]] = [])).push(r);
  });
  const out = [];
  Object.keys(by).forEach(function (id) {
    const ls = by[id];
    let tot = 0,
      idis = 0;
    ls.forEach(function (r) {
      tot += nc(r[8]);
      idis += nc(r[9]);
    });
    const odis = O && od[id] != null ? Math.max(0, od[id] - idis) : 0;
    ls.forEach(function (r) {
      const d = cellDay(r[1]),
        n = String(r[4] || '').trim();
      if (!d || !n) return;
      const g = nc(r[8]),
        sh = tot && odis ? Math.ceil((odis * g) / tot) : 0;
      out.push({ id: String(id), d, n, cat: String(r[6] || ''), q: nc(r[7]), g, net: O ? g - nc(r[9]) - sh : null });
    });
  });
  return out;
}
/* 시트 vs API 를 정산 계산 그대로 비교 (from~to 영업일) → 같음·다름·한쪽에만 + 날짜별 합계 */
export function settleCmp(sheetL, sheetO, apiL, apiO, from, to) {
  const inR = (x) => x.d >= from && x.d <= to;
  const pack = function (rows) {
    const M = {};
    rows.filter(inR).forEach(function (x) {
      const k = x.id + '|' + x.n,
        o = M[k] || (M[k] = { id: x.id, d: x.d, n: x.n, cat: x.cat, q: 0, g: 0, net: 0 });
      o.q += x.q;
      o.g += x.g;
      o.net += x.net || 0;
    });
    return M;
  };
  const A = pack(settleOut(sheetL, sheetO)),
    B = pack(settleOut(apiL, apiO));
  const r = { from, to, same: 0, diff: 0, onlySheet: 0, onlyApi: 0, ex: [], days: {} };
  const day = (d) => r.days[d] || (r.days[d] = { s: { n: 0, q: 0, g: 0, net: 0 }, a: { n: 0, q: 0, g: 0, net: 0 } });
  const addT = (t, o) => {
    t.n++;
    t.q += o.q;
    t.g += o.g;
    t.net += o.net;
  };
  Object.keys(A).forEach((k) => addT(day(A[k].d).s, A[k]));
  Object.keys(B).forEach((k) => addT(day(B[k].d).a, B[k]));
  const ex = (o) => r.ex.length < 20 && r.ex.push(o);
  Object.keys(A).forEach(function (k) {
    const s = A[k],
      a = B[k];
    if (!a) {
      r.onlySheet++;
      return ex({ k: 'sheet', d: s.d, n: s.n, id: s.id, s: [s.q, s.g, s.net] });
    }
    if (s.q === a.q && s.g === a.g && s.net === a.net && s.cat === a.cat) r.same++;
    else {
      r.diff++;
      ex({ k: 'diff', d: s.d, n: s.n, id: s.id, s: [s.q, s.g, s.net, s.cat], a: [a.q, a.g, a.net, a.cat] });
    }
  });
  Object.keys(B).forEach(function (k) {
    if (A[k]) return;
    r.onlyApi++;
    const a = B[k];
    ex({ k: 'api', d: a.d, n: a.n, id: a.id, a: [a.q, a.g, a.net] });
  });
  r.ok = !r.diff && !r.onlySheet && !r.onlyApi && r.same > 0;
  return r;
}
