/* 시트 연동: 시트에서 읽은 값 다루기 (다른 파일을 부르지 않아요 · 테스트에서 바로 써요)
   - 시트 링크 → 시트 ID
   - 표: 머리글 줄 찾기, 1,000줄씩 나눠 저장
   - 실시간 매출(토스 포스 플러그인 → '주문'·'주문상품' 탭) → 하루 요약 (예전 성과 대시보드와 같은 계산) */

/* 링크나 ID 그대로 → 시트 ID */
export function sheetIdOf(s) {
  s = String(s || '').trim();
  const m = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/.exec(s);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{20,}$/.test(s) ? s : '';
}
/* 표의 머리글 줄: 처음 10줄 안에서 글자 칸이 가장 많은 줄 (must가 있으면 그 글자들이 다 들어 있는 줄) */
function headerRow(rows, must) {
  let best = -1,
    bestN = 0;
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const r = (rows[i] || []).map((c) => String(c || '').replace(/\s+/g, ''));
    if (must && must.length) {
      if (must.every((m) => r.some((c) => c.indexOf(m) >= 0))) return i;
      continue;
    }
    const n = r.filter((c) => c && isNaN(+c)).length;
    if (n > bestN) {
      bestN = n;
      best = i;
    }
  }
  return best;
}
/* 표 → {cols, rows(빈 줄 빼고), chunks: [[줄…] 1,000줄씩]} · 칸 수를 머리글에 맞춰요 */
export function tableOf(values, must, size = 1000) {
  const V = values || [];
  const h = headerRow(V, must);
  if (h < 0) return null;
  const cols = (V[h] || []).map((c) => String(c || '').trim());
  let w = cols.length;
  while (w > 0 && !cols[w - 1]) w--;
  const rows = V.slice(h + 1)
    .map((r) => {
      const o = [];
      for (let i = 0; i < w; i++) o.push(r && r[i] != null ? String(r[i]) : '');
      return o;
    })
    .filter((r) => r.some((c) => c.trim() !== ''));
  const chunks = [];
  for (let i = 0; i < rows.length; i += size) chunks.push(rows.slice(i, i + size));
  return { cols: cols.slice(0, w), n: rows.length, chunks };
}
/* 바뀌었는지 비교할 짧은 지문 */
export function hashOf(o) {
  const s = typeof o === 'string' ? o : JSON.stringify(o);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + s.length.toString(36);
}

/* ── 실시간 매출 ── */
const CAT_ALIAS = { 밸리곰: '벨리곰' };
function n0(v) {
  if (typeof v === 'number') return v;
  const x = parseFloat(String(v == null ? '' : v).replace(/[,\s원]/g, ''));
  return isFinite(x) ? x : 0;
}
function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
export function cellDate(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') {
    const d = new Date(Math.round((v - 25569) * 864e5));
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  const m = String(v)
    .trim()
    .match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  return m ? m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]) : '';
}
function cellHour(v) {
  const m = String(v || '').match(/(\d{1,2}):\d{2}/);
  return m ? +m[1] : null;
}
/* 주문 탭: A 주문ID · D 구분(판매/취소/내부출고/0원) · H 할인 전 · I 할인 · J 매출 · K 수량 · L 취소 금액 · O 주문 시각 · P 영업일
   주문상품 탭: A 주문ID · E 상품명 · G 카테고리 · H 수량 · I 정가 금액 · J 상품 할인
   → {날짜: {d, sales 매출, gross 할인 전, disc 할인, orders 구매 건수, qty, cancelN, cancelAmt, hours{시:[매출,건,할인 포함]}, cats{카테고리:[매출,수량]}, prods{상품:[매출,수량,카테고리,판매가(정가 합계)]}, xl 판매가 중 할인 포함 매출 밖(0원 주문 등), internal{n,q,v}, multi, size[1·2·3·4·5개 이상 건수], aovb[금액대 건수: 1만·3만·5만·10만·20만 미만·이상], maxOrder}} */
/* 하루 요약 모양 판 — 계산 방식을 바꾸면 올려요 (toss.js pvDue 가 API 날을 다시 계산 · BOARD 검산이 판으로 '다시 계산 전'을 알아봐요) */
export const PV = 5; /* 5 = 시간대에 할인 포함 금액 (2026-12-29) */
export function parseSales(orderRows, lineRows) {
  const L = {},
    days = {};
  (lineRows || []).forEach((r) => {
    const id = String(r[0] || '').trim();
    if (!id) return;
    const cat = String(r[6] || '').trim();
    (L[id] || (L[id] = [])).push({
      n: String(r[4] || '').trim(),
      cat: CAT_ALIAS[cat] || cat || '미분류',
      q: n0(r[7]),
      net: n0(r[8]) - n0(r[9]),
      list: n0(r[8]),
    });
  });
  const day = (d) =>
    days[d] ||
    (days[d] = {
      d,
      sales: 0,
      gross: 0,
      disc: 0,
      xl: 0 /* 판매가 중 할인 포함 매출에 안 들어간 것(판매·0원 아닌 주문의 정가, 보통 0) · BOARD 검산용 */,
      orders: 0,
      qty: 0,
      cancelN: 0,
      cancelAmt: 0,
      hours: {},
      cats: {},
      prods: {},
      internal: { n: 0, q: 0, v: 0 },
      multi: 0,
      size: [0, 0, 0, 0, 0],
      aovb: [0, 0, 0, 0, 0, 0],
      maxOrder: 0,
    });
  (orderRows || []).forEach((r) => {
    const id = String(r[0] || '').trim(),
      d = cellDate(r[15]);
    if (!id || !d) return;
    const D = day(d),
      k = String(r[3] || '').trim(),
      s = n0(r[9]),
      q = n0(r[10]),
      ls = L[id] || [];
    D.sales += s;
    if (k === '내부출고') {
      if (q > 0) {
        D.internal.n++;
        D.internal.q += q;
        D.internal.v += n0(r[7]);
      }
      return;
    }
    if (k === '취소') {
      D.cancelN++;
      D.cancelAmt += n0(r[11]);
      return;
    }
    /* 상품·카테고리: 줄 금액(정가 − 상품 할인)을 주문 매출에 맞춰 나눠요 */
    const tn = ls.reduce((a, l) => a + Math.max(0, l.net), 0),
      f = tn > 0 ? s / tn : 0,
      cats = {};
    ls.forEach((l) => {
      const v = Math.max(0, l.net) * f,
        cc = D.cats[l.cat] || (D.cats[l.cat] = [0, 0]),
        pp = D.prods[l.n] || (D.prods[l.n] = [0, 0, l.cat, 0]);
      cc[0] += v;
      cc[1] += l.q;
      pp[0] += v;
      pp[1] += l.q;
      pp[3] += l.list; /* 판매가(정가 × 수량, 할인 전) · 전액 할인이어도 남아요 (원제님 2026-12-08) */
      if (v > 0) cats[l.cat] = 1;
    });
    /* 할인 포함 매출·할인: 0원(전액 할인) 주문도 넣어요 (원제님 2026-12-10 · 포스 리포트처럼 정가는 할인 포함에, 같은 금액은 할인에)
       → 상품 판매가 합계 = 할인 포함 매출이 늘 맞아요. 구매 건수·객단가·시간대는 결제된 주문만 */
    if (k === '판매') {
      D.gross += n0(r[7]);
      D.disc += n0(r[8]);
    } else if (k === '0원') {
      D.gross += n0(r[7]);
      D.disc += n0(r[7]) - s; /* 매출 = 할인 포함 − 할인 이 늘 맞게 */
    } else D.xl += ls.reduce((a, l) => a + l.list, 0);
    if (k !== '판매' && k !== '0원') return;
    /* 시간대: 할인 포함 금액엔 0원(전액 할인) 주문도 → 더하면 그날 할인 포함 매출 */
    let h = cellHour(r[14]);
    h = h == null ? '?' : h;
    const hh = D.hours[h] || (D.hours[h] = [0, 0, 0]);
    hh[2] += n0(r[7]);
    if (k !== '판매' || s <= 0) return;
    D.orders++;
    D.qty += q;
    hh[0] += s;
    hh[1]++;
    if (s > D.maxOrder) D.maxOrder = s;
    D.size[Math.min(4, Math.max(1, q) - 1)]++;
    D.aovb[s < 1e4 ? 0 : s < 3e4 ? 1 : s < 5e4 ? 2 : s < 1e5 ? 3 : s < 2e5 ? 4 : 5]++;
    if (Object.keys(cats).length > 1) D.multi++;
  });
  Object.keys(days).forEach((d) => {
    const D = days[d];
    D.sales = Math.round(D.sales);
    D.gross = Math.round(D.gross);
    D.disc = Math.round(D.disc);
    D.xl = Math.round(D.xl);
    [D.cats, D.prods, D.hours].forEach((M) =>
      Object.keys(M).forEach((x) => {
        M[x][0] = Math.round(M[x][0]);
        if (M === D.hours) M[x][2] = Math.round(M[x][2]);
      }),
    );
  });
  return days;
}

/* ── 재고 → 정해진 모양 (화면은 이것만 읽어요 · 나중에 포스 API로 바꿔도 이 모양 그대로) ──
   한 줄 = [상품ID, 이름, 바코드, 옵션, 카테고리, 재고, 판매가, 재고관리(1|0), 최종변경, 브랜드, 업체]
   브랜드 = 상품 DB '제조사'(상품 ID로) · 업체 = 셀러관리 '업체명'(상품명으로) */
export const INV_COLS = ['id', 'n', 'b', 'o', 'c', 'q', 'p', 'm', 't', 'br', 'v'];
function colIdx(cols, names) {
  for (const nm of names) {
    const i = cols.findIndex((c) => String(c || '').replace(/\s+/g, '') === nm.replace(/\s+/g, ''));
    if (i >= 0) return i;
  }
  return -1;
}
export const normName = (s) =>
  String(s || '')
    .replace(/\s+/g, '')
    .toLowerCase();
/* 상품 이름 바뀜 기록 (원제님 2026-12-08): 매출은 상품 '이름'으로만 남아서(토스 주문엔 상품 ID가 없음)
   포스에서 이름을 고치면 예전 매출이 다른 상품으로 갈라져요 → 재고를 만들 때마다 상품 ID별 이름을 지난번과 비교해
   바뀐 옛 이름을 al{옛 이름: 상품 ID} 에 남겨요 (화면이 옛 이름 매출을 지금 이름으로 합쳐요)
   rows = normStock 줄([id, 이름, …]) · prev = 지난 inv/names {last{id:이름}, al} · 띄어쓰기·대소문자만 다르면 안 남겨요
   지금 어떤 상품 이름과 같은 옛 이름은 지워요 (그 이름은 지금 그 상품 것) */
export function nameLog(prev, rows) {
  const last = Object.assign({}, (prev && prev.last) || {}),
    al = Object.assign({}, (prev && prev.al) || {}),
    cur = {};
  (rows || []).forEach((r) => {
    const id = String((r && r[0]) || '').trim(),
      n = String((r && r[1]) || '').trim();
    if (!n) return;
    cur[normName(n)] = 1;
    if (!id) return;
    const o = last[id];
    if (o && normName(o) !== normName(n)) al[o] = id;
    last[id] = n;
  });
  Object.keys(al).forEach((o) => {
    if (cur[normName(o)]) delete al[o];
  });
  return { last, al };
}
/* 상품 이름 → 브랜드 (원제님 2026-12-08): 재고 목록(포스)에서 빠진 상품(삭제·판매 종료)도 BOARD 가 브랜드를 붙이게
   2026-12-17 상품 DB 시트를 앱에서 뺌 → 한 번 본 이름은 계속 기억(prev = 지난 inv/brands.m, 예전 상품 DB 제조사 포함)
   순서: 셀러관리 '상품명 → 브랜드명' < 기억 < 지금 재고 목록(포스 제조사) · 열쇠 = normName(이름) (화면 nn 과 같음) */
export function nameBrands(prev, invRows, seller) {
  const m = {};
  if (seller) {
    const vb = colIdx(seller.cols, ['브랜드명']),
      vp = colIdx(seller.cols, ['상품명']);
    if (vb >= 0 && vp >= 0)
      seller.rows.forEach((r) => {
        const b = String(r[vb] || '').trim();
        if (r[vp] && b) m[normName(r[vp])] = b;
      });
  }
  Object.assign(m, prev || {});
  (invRows || []).forEach((r) => {
    const b = String(r[9] || '').trim();
    if (r[1] && b) m[normName(r[1])] = b;
  });
  return m;
}
export function normStock(stock, pdb, seller) {
  const sc = stock.cols,
    S = {
      id: colIdx(sc, ['상품 ID', '상품ID']),
      n: colIdx(sc, ['상품명', '상품이름']),
      b: colIdx(sc, ['바코드']),
      o: colIdx(sc, ['옵션']),
      c: colIdx(sc, ['카테고리']),
      q: colIdx(sc, ['현재 재고', '재고']),
      p: colIdx(sc, ['판매가', '가격']),
      m: colIdx(sc, ['재고 관리']),
      t: colIdx(sc, ['재고 최종 변경 시각']),
      u: colIdx(sc, ['갱신 시각']),
      r: colIdx(sc, ['제조사']) /* 포스 제조사 (플러그인 1.0.9부터) */,
    };
  if (S.n < 0 || S.q < 0) throw new Error("재고 시트에 '상품명'·'현재 재고' 칸이 필요해요");
  const brand = {};
  if (pdb) {
    const pi = colIdx(pdb.cols, ['상품 ID']),
      pm = colIdx(pdb.cols, ['제조사']),
      pn = colIdx(pdb.cols, ['상품이름']);
    pdb.rows.forEach((r) => {
      const br = pm >= 0 ? String(r[pm] || '').trim() : '';
      if (!br) return;
      if (pi >= 0 && /^\d+$/.test(String(r[pi] || '').trim())) brand['i' + String(r[pi]).trim()] = br;
      if (pn >= 0 && r[pn]) brand['n' + normName(r[pn])] = br;
    });
  }
  const vend = {};
  if (seller) {
    const vn = colIdx(seller.cols, ['업체명']),
      vb = colIdx(seller.cols, ['브랜드명']),
      vp = colIdx(seller.cols, ['상품명']);
    seller.rows.forEach((r) => {
      if (vp < 0 || !r[vp]) return;
      vend[normName(r[vp])] = [vn >= 0 ? String(r[vn] || '').trim() : '', vb >= 0 ? String(r[vb] || '').trim() : ''];
    });
  }
  const g = (r, i) => (i >= 0 && r[i] != null ? String(r[i]).trim() : '');
  const num = (v) => {
    const x = parseFloat(String(v || '').replace(/[,\s원]/g, ''));
    return isFinite(x) ? x : 0;
  };
  let upd = '';
  const out = stock.rows
    .filter((r) => g(r, S.n))
    .map((r) => {
      const id = g(r, S.id),
        n = g(r, S.n),
        k = normName(n),
        sv = vend[k] || ['', ''],
        u = g(r, S.u);
      if (u > upd) upd = u;
      return [
        id,
        n,
        g(r, S.b),
        g(r, S.o),
        g(r, S.c),
        num(g(r, S.q)),
        num(g(r, S.p)),
        g(r, S.m).toUpperCase() === 'N' ? 0 : 1,
        g(r, S.t),
        g(r, S.r) || brand['i' + id] || brand['n' + k] || sv[1] || '',
        sv[0],
      ];
    });
  return { rows: out, upd };
}
/* 예전 대시보드에서 옮긴 날(9/30~11/3)의 상품 판매가 채우기 (원제님 2026-12-10)
   예전 기록엔 상품별 정가 합계(prods[n][3])가 없어서 BOARD 가 지금 판매가 × 수량으로 추정했어요 → 할인 포함 매출과 어긋남
   1) 같은 날 토스 API 주문(pos/sang/days)에 그 상품이 있으면 그날 실제 정가(한 개 값 × 예전 수량)
   2) 없으면 price(이름) = 지금 포스 판매가 → 상품 DB 기본가격 (추정) · 3) 그것도 없으면 0
   매출·수량·카테고리 등 예전 기록은 그대로, 판매가 칸만 붙여요 */
export function fillList(oldProds, apiProds, price) {
  const A = {};
  Object.keys(apiProds || {}).forEach((n) => (A[normName(n)] = apiProds[n]));
  const out = {},
    c = { api: 0, est: 0, none: 0 };
  Object.keys(oldProds || {}).forEach((n) => {
    const a = oldProds[n] || [],
      q = Number(a[1]) || 0;
    if (a.length > 3 && a[3] != null) {
      out[n] = a;
      return;
    }
    const x = A[normName(n)];
    let v = 0;
    if (x && Number(x[1]) > 0 && Number(x[3]) > 0) {
      v = Math.round((Number(x[3]) / Number(x[1])) * q);
      c.api++;
    } else {
      const u = Number(price(n)) || 0;
      if (u > 0) {
        v = Math.round(u * q);
        c.est++;
      } else if (q > 0) c.none++;
    }
    out[n] = [Number(a[0]) || 0, q, a[2] || '', v];
  });
  return { prods: out, n: c };
}
/* 이름 → 지금 가격: 포스(재고 목록 n·p, 옛 이름은 inv/names.al 로 상품 ID) 먼저, 없으면 상품 DB '기본가격 (원)' */
export function priceBook(invRows, pdb, al) {
  const byN = {},
    byId = {};
  (invRows || []).forEach((r) => {
    const o = {};
    INV_COLS.forEach((k, i) => (o[k] = r[i]));
    const p = Number(o.p) || 0;
    if (p > 0) {
      byN[normName(o.n)] = byN[normName(o.n)] || p;
      if (o.id) byId[String(o.id)] = p;
    }
  });
  const db = {};
  if (pdb) {
    const pn = colIdx(pdb.cols, ['상품이름']),
      pp = colIdx(pdb.cols, ['기본가격(원)', '기본가격', '가격']),
      pi = colIdx(pdb.cols, ['상품 ID', '상품ID']);
    if (pn >= 0 && pp >= 0)
      pdb.rows.forEach((r) => {
        const p = Number(String(r[pp] || '').replace(/[^\d.]/g, '')) || 0;
        if (!p) return;
        if (r[pn] && !db[normName(r[pn])]) db[normName(r[pn])] = p;
        if (pi >= 0 && r[pi] && !byId[String(r[pi])]) byId[String(r[pi])] = p;
      });
  }
  return (n) => {
    const k = normName(n);
    if (byN[k]) return byN[k];
    const id = al && al[n];
    if (id && byId[String(id)]) return byId[String(id)];
    return db[k] || 0;
  };
}
