/* 토스플레이스 Open API 로 매출 받기 (원제님 2026-12-05) · 매장별로 따로
   - 웹훅(주문 완료·취소) → 그 주문을 다시 조회해 저장 → 그날 다시 계산
   - 5분마다 주문 조회(by-cursor)로 맞춰 보기 (웹훅이 빠져도 채워짐 · 10분 겹쳐서)
   - 처음 가져오기(관리자): 고른 날부터 지금까지
   저장 위치 (dataPath 한 곳)
   - pos/{sang|eats}/orders/{주문ID} {j: JSON{row, lines}, d 영업일, h 지문, at}   · 서버만
   - pos/{sang|eats}/days/{YYYY-MM-DD} parseSales 하루 요약 (sales/{날짜} 와 같은 모양) · 직원 읽기
   - pos/{sang|eats} {syncTo, syncAt, n, err, errAt, bf{from, cursor, n, done, at}}         · 관리자 읽기
   - pos/cfg {src: 'sheet'|'api'} = 상회 BOARD(sales/{날짜})를 무엇으로 채울지 · 관리자 읽기
   - pos/sheet/days/{날짜} = API 로 바꾼 뒤에도 시트 값을 비교용으로 남김
   - tosswh/{웹훅ID} {at, type} = 같은 웹훅 두 번 처리 막기 (3일 뒤 지움) · 서버만
   키는 Secret Manager (firebase functions:secrets:set) 에만 · 여기서는 값을 받아 쓰기만 해요 */
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { dataPath } from './sheets.js';
import { parseSales, hashOf, fillList, priceBook, PV } from './sheetparse.js';
import { orderRows, STORE_ID, kstDayStart } from './tossrules.js';

const BASE = 'https://open-api.tossplace.com/api-public/openapi/v1';
const db = () => getFirestore();
const dref = (p) => db().doc(dataPath(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 호출 하나 · 429(너무 많이)면 잠깐 쉬고 다시 · 응답 {resultType, success|error} */
async function tget(keys, path, q) {
  if (!keys || !keys.a || !keys.s) throw new Error('토스플레이스 키가 아직 없어요 (secrets:set)');
  const u = new URL(BASE + path);
  Object.keys(q || {}).forEach((k) => q[k] != null && q[k] !== '' && u.searchParams.set(k, String(q[k])));
  for (let i = 0; i < 4; i++) {
    const r = await fetch(u, {
      headers: { 'x-access-key': keys.a, 'x-secret-key': keys.s, accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    });
    if (r.status === 429) {
      const reset = Number(r.headers.get('x-ratelimit-reset')) || 0;
      await sleep(Math.min(5000, Math.max(300, reset ? reset - Date.now() : 1000)));
      continue;
    }
    let j;
    try {
      j = await r.json();
    } catch {
      j = null;
    }
    if (r.ok && j && (j.resultType === 'SUCCESS' || j.success !== undefined)) return j.success;
    const er = (j && j.error) || {};
    throw new Error(
      '토스 ' + r.status + (er.errorCode ? ' ' + er.errorCode : '') + (er.reason ? ' · ' + er.reason : ''),
    );
  }
  throw new Error('토스 호출이 너무 많아요 (잠시 뒤 다시)');
}
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

async function fetchOrder(keys, store, id) {
  return tget(keys, '/merchants/' + STORE_ID[store] + '/order/orders/' + encodeURIComponent(id));
}

/* 주문 저장 (바뀐 것만) → 바뀐 영업일 목록 */
async function saveOrders(store, orders) {
  const changed = {};
  const conv = orders
    .filter((o) => o && (o.orderState === 'COMPLETED' || o.orderState === 'CANCELLED'))
    .map((o) => ({ o, r: orderRows(o) }))
    .filter((x) => x.r);
  for (let i = 0; i < conv.length; i += 200) {
    const part = conv.slice(i, i + 200);
    const refs = part.map((x) => dref('pos/' + store + '/orders/' + x.r.row[0]));
    const old = await db().getAll(...refs);
    const b = db().batch();
    let any = false;
    part.forEach((x, n) => {
      const j = JSON.stringify({ row: x.r.row, lines: x.r.lines }),
        h = hashOf(j),
        od = old[n].exists ? old[n].data() : null;
      if (od && od.h === h) return;
      if (od && od.d && od.d !== x.r.d) changed[od.d] = 1; /* 영업일이 바뀌면 예전 날도 다시 */
      changed[x.r.d] = 1;
      b.set(refs[n], { j, d: x.r.d, h, at: FieldValue.serverTimestamp() });
      any = true;
    });
    if (any) await b.commit();
  }
  return Object.keys(changed).sort();
}

/* 하루 요약 모양 판(pv): 2 = 상품에 판매가(정가 합계)가 붙은 판 (2026-12-08) · 3 = xl(할인 포함 매출 밖 판매가) 추가 (2026-12-10 검산) */
/* 4 = 할인 포함 매출·할인에 0원 주문도 (2026-12-10) · 값은 sheetparse.js 한 곳 (시트로 가져올 때도 같은 판) */
export { PV };
/* 예전 판으로 계산된 날을 1분마다 조금씩 다시 계산 (다 되면 pos/{store}.pv = PV 로 멈춤) */
/* 다시 계산할 것이 없으면 1시간 동안은 확인하지 않아요 (예전엔 1분마다 읽었음 · 검수 2026-12-29) */
const REST = 3600e3;
let pvRest = 0,
  oldRest = 0;
export async function pvDue() {
  let n = 0,
    work = false;
  if (Date.now() < pvRest) return 0;
  for (const store of Object.keys(STORE_ID)) {
    const ref = dref('pos/' + store);
    const m = (await ref.get()).data() || {};
    if (!m.bf || m.pv === PV) continue;
    work = true;
    const s = await db()
      .collection(dataPath('pos/' + store + '/days'))
      .select('pv')
      .get();
    const todo = s.docs.filter((d) => d.data().pv !== PV).map((d) => d.id);
    if (!todo.length) {
      await ref.set({ pv: PV }, { merge: true });
      continue;
    }
    n += await recompute(store, todo.slice(0, 6));
  }
  if (!work) pvRest = Date.now() + REST;
  return n;
}

/* 예전 대시보드 날(sales/{날짜} old)의 상품 판매가를 한 번 채워요 (sheetparse.fillList · 원제님 2026-12-10)
   다 되면 pos/sang.oldLv = OLD_LV 로 멈춤 (1분마다 문서 하나만 읽음)
   OLD_LV: 채우는 방법을 바꾸면 올려요 → 예전 날을 처음(예전 기록 3칸)부터 다시 채움 (lpSrc 도 정확히) */
const OLD_LV = 2;
export async function oldListDue() {
  if (Date.now() < oldRest) return 0;
  const ref = dref('pos/sang');
  const m = (await ref.get()).data() || {};
  /* API 하루 요약을 새 판(PV)으로 다 다시 계산한 뒤에(pvDue) — 그래야 xl(0원 주문 정가)을 같이 가져와요 */
  if (m.oldLv === OLD_LV && m.pv === PV) oldRest = Date.now() + REST;
  if (!m.bf || m.oldLv === OLD_LV || m.pv !== PV) return 0;
  const s = await db().collection(dataPath('sales')).where('old', '==', true).get();
  const todo = s.docs.filter((d) => d.data().lv !== OLD_LV);
  if (!todo.length) {
    await ref.set({ oldLv: OLD_LV }, { merge: true });
    return 0;
  }
  /* 지금 가격표: 재고 목록(포스) + 옛 이름 (상품 DB 시트는 2026-12-17 끊음 · 이 일은 이미 끝남 oldLv 2) */
  const im = (await dref('inv/meta').get()).data() || {};
  let inv = [];
  for (let i = 0; i < (im.chunks || 0); i++) {
    const d = (await dref('inv/meta/rows/' + i).get()).data();
    if (d) inv = inv.concat(JSON.parse(d.j));
  }
  const al = ((await dref('inv/names').get()).data() || {}).al || {};
  const price = priceBook(inv, null, al);
  const tot = { api: 0, est: 0, none: 0 };
  for (const doc of todo) {
    const api = (await dref('pos/sang/days/' + doc.id).get()).data() || {};
    /* 예전 기록 그대로의 3칸(매출·수량·카테고리)에서 다시 — 앞서 채운 판매가는 버리고 (두 번 돌아도 같은 값·같은 lpSrc) */
    const base = {};
    Object.entries(doc.data().prods || {}).forEach(([n, a]) => (base[n] = (a || []).slice(0, 3)));
    const r = fillList(base, api.prods || {}, price);
    const up = { prods: r.prods, pv: PV, lv: OLD_LV, lpSrc: r.n };
    /* 할인 포함 매출·xl 은 그날 API 하루 요약 그대로 (같은 정의 · 원제님 2026-12-10) · 건수·시간대 등은 예전 기록 */
    if (api.gross != null) {
      up.gross = api.gross;
      up.disc = api.gross - (+doc.data().sales || 0); /* 매출은 예전 기록 그대로 → 매출 = 할인 포함 − 할인 */
      up.xl = api.xl || 0;
    }
    await doc.ref.update(up);
    Object.keys(tot).forEach((k) => (tot[k] += r.n[k]));
  }
  logger.info('예전 날 판매가 채움', { days: todo.length, ...tot });
  return todo.length;
}

/* 그날 다시 계산 → pos/{store}/days/{날짜} (+ 상회이고 API 로 바꿨으면 sales/{날짜} 도) */
async function recompute(store, days) {
  if (!days.length) return 0;
  const cfg = store === 'sang' ? (await dref('pos/cfg').get()).data() || {} : {};
  const mirror = store === 'sang' && cfg.src === 'api';
  let last = '';
  for (const d of days) {
    const s = await db()
      .collection(dataPath('pos/' + store + '/orders'))
      .where('d', '==', d)
      .get();
    const O = [],
      L = [];
    s.forEach((doc) => {
      try {
        const x = JSON.parse(doc.data().j);
        O.push(x.row);
        (x.lines || []).forEach((l) => L.push(l));
      } catch {
        /* 깨진 줄은 건너뜀 */
      }
    });
    const day = parseSales(O, L)[d];
    const ref = dref('pos/' + store + '/days/' + d);
    if (day) await ref.set(Object.assign({}, day, { src: 'api', pv: PV, up: FieldValue.serverTimestamp() }));
    else await ref.delete();
    if (mirror) {
      const sref = dref('sales/' + d);
      const old = (await sref.get()).data();
      if (old && old.old) continue; /* 예전 대시보드에서 옮긴 날(9/30~11/3)은 그대로 */
      if (day) await sref.set(Object.assign({}, day, { src: 'api', pv: PV, up: FieldValue.serverTimestamp() }));
      else if (old) await sref.delete();
      if (d > last) last = d;
    }
  }
  if (mirror && last) {
    const m = dref('tables/sales');
    const cur = (await m.get()).data() || {};
    await m.set({ last: cur.last && cur.last > last ? cur.last : last, apiAt: Date.now() }, { merge: true });
  }
  return days.length;
}

/* 주문 조회(by-cursor): 결제 내역이 바뀐 시각 기준 from~to · 오래된 것부터 · 한 번에 500건
   stopAt(ms)을 넘기면 멈추고 다음 커서를 돌려줘요 (처음 가져오기 이어서 하기) */
export async function pull(keys, store, from, to, cursor, stopAt) {
  let n = 0,
    pages = 0;
  const days = {};
  let cur = cursor || '';
  for (;;) {
    const r = await tget(keys, '/merchants/' + STORE_ID[store] + '/order/orders/by-cursor', {
      from: iso(from),
      to: iso(to),
      size: 500,
      sortOrder: 'ASC',
      cursor: cur,
    });
    const items = (r && (r.items || r.orders)) || (Array.isArray(r) ? r : []);
    (await saveOrders(store, items)).forEach((d) => (days[d] = 1));
    n += items.length;
    pages++;
    cur = (r && r.cursor) || '';
    if (!cur || !items.length) {
      cur = '';
      break;
    }
    if (stopAt && Date.now() > stopAt) break;
    if (pages >= 200) break;
  }
  const ds = Object.keys(days).sort();
  await recompute(store, ds);
  return { n, days: ds, cursor: cur };
}

/* 5분마다 맞춰 보기 (tick 에서) · 마지막으로 맞춘 시각 10분 전부터 지금까지
   all = {sang:{a,s}, eats:{a,s}} 매장마다 토스 앱이 따로라 키도 따로 (원제님 2026-12-05) */
export async function tossDue(now, all) {
  if (new Date(now).getUTCMinutes() % 5) return 0;
  let n = 0;
  for (const store of Object.keys(STORE_ID)) {
    const keys = (all || {})[store];
    if (!keys || !keys.a || !keys.s) continue;
    const ref = dref('pos/' + store);
    const m = (await ref.get()).data() || {};
    /* 처음 가져오기를 하기 전에는 맞춰 보기도 안 해요 (관리자가 시작) */
    if (!m.bf) continue;
    const from = Math.max((m.syncTo || now - 3600e3) - 10 * 60000, now - 3 * 864e5);
    try {
      const r = await pull(keys, store, from, now, '', now + 35000);
      /* 다 못 받았으면(시간 넘김) 다음 번에 같은 곳부터 다시 */
      await ref.set(Object.assign({ syncAt: now, last: r.n, err: '' }, r.cursor ? {} : { syncTo: now }), {
        merge: true,
      });
      n += r.n;
    } catch (e) {
      const err = String((e && e.message) || e).slice(0, 200);
      await ref.set({ err, errAt: now }, { merge: true });
      logger.warn('토스 대조 실패', { store, err });
    }
  }
  /* 지난 웹훅 기록 정리 (3일) */
  const old = await db()
    .collection(dataPath('tosswh'))
    .where('at', '<', now - 3 * 864e5)
    .limit(300)
    .get()
    .catch(() => null);
  if (old && !old.empty) {
    const b = db().batch();
    old.forEach((d) => b.delete(d.ref));
    await b.commit();
  }
  return n;
}

/* 처음 가져오기 (관리자) · 오래 걸리면 중간에 멈추고 다음에 이어서 */
export async function backfill(keys, store, fromDay, now, budgetMs) {
  const ref = dref('pos/' + store);
  const m = (await ref.get()).data() || {};
  let bf = m.bf && !m.bf.done && m.bf.from === fromDay ? m.bf : null;
  if (!bf) bf = { from: fromDay, to: now, cursor: '', n: 0, done: false };
  const r = await pull(keys, store, kstDayStart(fromDay), bf.to, bf.cursor, now + budgetMs);
  bf = { from: fromDay, to: bf.to, cursor: r.cursor, n: (bf.n || 0) + r.n, done: !r.cursor, at: Date.now() };
  const up = { bf, err: '' };
  if (bf.done && !(m.syncTo > bf.to)) up.syncTo = bf.to;
  await ref.set(up, { merge: true });
  return bf;
}

/* 웹훅 하나 처리 (서명 확인·중복 막기는 index.js) */
export async function onOrderEvent(keys, store, ev) {
  const id = ev && ev.data && ev.data.orderId;
  if (!id) return { skip: 'orderId 없음' };
  const o = await fetchOrder(keys, store, id);
  const days = await saveOrders(store, [o]);
  await recompute(store, days);
  return { id, days };
}

/* 관리자 화면: 매장별 상태 + 최근 14일 매출 (2026-12-17 매출 시트 끊음 → 비교 없음) */
export async function tossInfo(now) {
  const cfg = (await dref('pos/cfg').get()).data() || {};
  const ds = [];
  for (let i = 13; i >= 0; i--) {
    const t = new Date(now + 9 * 3600e3 - i * 864e5);
    ds.push(t.toISOString().slice(0, 10));
  }
  const pick = (x) => (x ? { s: x.sales || 0, o: x.orders || 0, c: x.cancelN || 0, g: x.gross || 0 } : null);
  const read = async (col) => {
    const refs = ds.map((d) => dref(col + '/' + d));
    const got = await db().getAll(...refs);
    return got.map((g) => (g.exists ? g.data() : null));
  };
  const [sa, ea] = await Promise.all([read('pos/sang/days'), read('pos/eats/days')]);
  const stores = {};
  for (const st of Object.keys(STORE_ID)) {
    const m = (await dref('pos/' + st).get()).data() || {};
    stores[st] = {
      syncAt: m.syncAt || 0,
      err: m.err || '',
      errAt: m.errAt || 0,
      bf: m.bf || null,
      hookAt: m.hookAt || 0,
    };
  }
  return {
    src: cfg.src || 'sheet',
    srcAt: cfg.at || 0,
    days: ds.map((d, i) => ({
      d,
      sang: pick(sa[i]),
      eats: pick(ea[i]),
    })),
    stores,
  };
}
