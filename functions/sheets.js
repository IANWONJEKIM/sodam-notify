/* 시트 연동 (설정 → 연동) · 시트 공유 방식
   - 관리자가 시트를 이 서버 계정 이메일에 '보기 권한'으로 공유하고 링크를 붙여 넣어요
   - 서버가 5분마다 읽어요(매출은 5분, 나머지는 30분마다). 시트에는 쓰지 않아요(읽기 권한만)
   저장 위치 (매장 도구 데이터는 dataPath() 한 곳에서만 정해요 → 나중에 회사 단위로 바꿀 때 여기만)
   - conn/{key}        {sheetId, title, tab, at, n, err, by}  · 관리자만
   - tables/{key}      {cols, n, chunks, at, hash, title, tab} · 직원 읽기
     tables/{key}/rows/{i} {j: JSON(1,000줄)}
   - inv/names {last{상품ID:이름}, al{옛 이름:상품ID}, h, v}: 이름 바뀜 기록 (sheetparse.nameLog · 화면이 옛 이름 매출을 지금 이름으로 합쳐요)
   - inv/brands {m{normName(이름): 브랜드}, h}: 상품 DB 제조사(+셀러관리 브랜드명)를 이름으로 · 재고 목록에서 빠진 상품도 BOARD 브랜드 붙이기
   - inv/meta {cols, n, chunks, hash, upd(시트 갱신 시각), src, at, pull} + inv/meta/rows/{i} {j}: 재고를 정해진 모양으로 (STOCK 화면은 이것만 읽어요)
   - sales/{YYYY-MM-DD} 하루 매출 요약 (sheetparse.parseSales) · tables/sales {at, last, days, h{날짜:지문}} */
import { GoogleAuth } from 'google-auth-library';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { sheetIdOf, tableOf, parseSales, hashOf, normStock, nameLog, nameBrands, INV_COLS, PV } from './sheetparse.js';
import { pluginTable } from './stockrules.js';

/* 매장 도구 데이터 위치: 지금은 맨 위. 회사 단위로 바꾸면 'ws/{회사}/' + p */
export function dataPath(p) {
  return p;
}
const dref = (p) => getFirestore().doc(dataPath(p));

export const SOURCES = {
  pdb: {
    label: '상품 DB',
    tab: '상품 리스트(토스 포스 양식)',
    must: ['상품이름'],
    hint: '상품 이름·제조사·바코드·가격',
  },
  seller: { label: '셀러관리 보드', tab: '상품리스트', must: ['업체명'], hint: '업체명 → 브랜드명' },
  stock: { label: '실시간 재고', tab: '재고', hint: '상품별 현재 재고' },
  sales: {
    label: '실시간 매출 (토스 포스)',
    tabs: ['주문', '주문상품'],
    hint: '포스 플러그인이 채우는 주문·주문상품 탭',
  },
  weather: { label: '날씨', tab: '날씨', must: ['날짜'], hint: '일별 날씨·강수' },
  visit: { label: '방문자 DB', tab: 'DB', hint: '일별 방문자·합계 매출' },
};

let AUTH = null;
function auth() {
  return AUTH || (AUTH = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] }));
}
/* 시트를 공유받을 서버 계정 이메일 */
export async function serverEmail() {
  try {
    const c = await auth().getCredentials();
    return c.client_email || '';
  } catch {
    return '';
  }
}
async function api(url) {
  const client = await auth().getClient();
  const r = await client.request({ url, timeout: 30000 });
  return r.data;
}
function niceErr(e) {
  const s = (e && e.response && e.response.status) || 0;
  const msg = String((e && e.message) || e);
  if (s === 403 && /has not been used|disabled/i.test(msg))
    return 'Google Sheets API가 꺼져 있어요. 구글 클라우드에서 켜 주세요.';
  if (s === 403) return '이 시트를 볼 권한이 없어요. 서버 이메일에 보기 권한으로 공유해 주세요.';
  if (s === 404) return '시트를 찾지 못했어요. 링크를 확인해 주세요.';
  if (/Unable to parse range/i.test(msg)) return '탭을 찾지 못했어요. 탭 이름을 확인해 주세요.';
  if (/Could not load the default credentials/i.test(msg))
    return '서버 인증이 없어요(에뮬레이터에서는 시트를 읽을 수 없어요).';
  return '시트를 읽지 못했어요: ' + msg.slice(0, 160);
}
async function sheetMeta(sheetId) {
  const d = await api(
    'https://sheets.googleapis.com/v4/spreadsheets/' + sheetId + '?fields=properties.title,sheets.properties.title',
  );
  return { title: (d.properties && d.properties.title) || '', tabs: (d.sheets || []).map((s) => s.properties.title) };
}
async function values(sheetId, range) {
  const d = await api(
    'https://sheets.googleapis.com/v4/spreadsheets/' +
      sheetId +
      '/values/' +
      encodeURIComponent(range) +
      '?valueRenderOption=FORMATTED_VALUE',
  );
  return d.values || [];
}
/* 정산(settle.js)이 허락된 범위만 읽을 때 */
export const sheetValues = values;
const q = (tab) => "'" + String(tab).replace(/'/g, "''") + "'";

/* 링크 확인 + 저장 (관리자) → {title, tabs, tab} */
export async function saveConn(key, link, tab, by) {
  const S = SOURCES[key];
  if (!S) throw new Error('알 수 없는 연동이에요');
  const id = sheetIdOf(link);
  if (!id) throw new Error('구글 시트 링크를 붙여 넣어 주세요');
  let m;
  try {
    m = await sheetMeta(id);
  } catch (e) {
    throw new Error(niceErr(e));
  }
  const want = S.tabs || [tab || S.tab];
  const miss = want.filter((t) => m.tabs.indexOf(t) < 0);
  /* 탭 이름이 다르면 비슷한 탭을 골라 쓰게 해요 */
  const use = S.tabs ? null : miss.length ? m.tabs[0] : want[0];
  if (S.tabs && miss.length)
    throw new Error("'" + miss.join("', '") + "' 탭이 없어요. 매출 시트가 맞는지 확인해 주세요.");
  await dref('conn/' + key).set(
    {
      sheetId: id,
      title: m.title,
      tab: S.tabs ? S.tabs.join(',') : use,
      at: null,
      err: '',
      by,
      saved: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  return { title: m.title, tabs: m.tabs, tab: use, guessed: !S.tabs && miss.length > 0 };
}

/* 표 하나 가져오기 → tables/{key} (바뀐 때만 씀) */
async function syncTable(key, c) {
  const S = SOURCES[key];
  const V = await values(c.sheetId, q(c.tab || S.tab) + '!A1:AZ20000');
  const t = tableOf(V, S.must);
  if (!t)
    throw new Error('머리글 줄을 찾지 못했어요' + (S.must ? " ('" + S.must.join("', '") + "' 칸이 필요해요)" : ''));
  const h = hashOf({ c: t.cols, r: t.chunks });
  const metaRef = dref('tables/' + key);
  const old = (await metaRef.get()).data();
  if (old && old.hash === h) {
    await metaRef.update({ at: FieldValue.serverTimestamp() });
    return t.n;
  }
  const b = getFirestore().batch();
  t.chunks.forEach((rows, i) => b.set(dref('tables/' + key + '/rows/' + i), { j: JSON.stringify(rows) }));
  for (let i = t.chunks.length; i < ((old && old.chunks) || 0); i++) b.delete(dref('tables/' + key + '/rows/' + i));
  b.set(metaRef, {
    cols: t.cols,
    n: t.n,
    chunks: t.chunks.length,
    hash: h,
    title: c.title || '',
    tab: c.tab || S.tab,
    at: FieldValue.serverTimestamp(),
  });
  await b.commit();
  return t.n;
}
/* 실시간 매출 → sales/{날짜} (바뀐 날만 씀) */
async function syncSales(c) {
  const [O, L] = await Promise.all([values(c.sheetId, "'주문'!A2:P"), values(c.sheetId, "'주문상품'!A2:J")]);
  const days = parseSales(O, L);
  /* 상회 매출을 토스 API 로 바꿨으면(pos/cfg.src) 시트 값은 비교용 칸(pos/sheet/days)에만 */
  const api = ((await dref('pos/cfg').get()).data() || {}).src === 'api';
  const col = api ? 'pos/sheet/days/' : 'sales/';
  const metaRef = dref(api ? 'pos/sheet' : 'tables/sales');
  const old = (await metaRef.get()).data() || {};
  const H = Object.assign({}, old.h || {});
  const ks = Object.keys(days).sort();
  /* 예전 대시보드에서 옮긴 날(sales old)은 시트로 덮지 않아요 (API 때와 같게 · 2026-12-10 검수) */
  const olds = new Set();
  if (!api) {
    const os = await getFirestore().collection(dataPath('sales')).where('old', '==', true).select().get();
    os.forEach((x) => olds.add(x.id));
  }
  for (let i = 0; i < ks.length; i += 400) {
    const b = getFirestore().batch();
    let any = false;
    ks.slice(i, i + 400).forEach((d) => {
      const h = hashOf(days[d]) + ':' + PV;
      if (H[d] === h || olds.has(d)) return;
      H[d] = h;
      b.set(dref(col + d), Object.assign({}, days[d], { src: 'sheet', pv: PV, up: FieldValue.serverTimestamp() }));
      any = true;
    });
    if (any) await b.commit();
  }
  if (api) {
    await metaRef.set({ at: FieldValue.serverTimestamp(), last: ks[ks.length - 1] || '', h: H });
    return ks.length;
  }
  await metaRef.set({
    at: FieldValue.serverTimestamp(),
    last: ks[ks.length - 1] || '',
    days: ks.length,
    orders: O.length,
    h: H,
    title: c.title || '',
  });
  return ks.length;
}

/* 저장해 둔 표 읽기 */
export async function readTable(key) {
  const m = (await dref('tables/' + key).get()).data();
  if (!m) return null;
  let rows = [];
  for (let i = 0; i < (m.chunks || 0); i++) {
    const d = (await dref('tables/' + key + '/rows/' + i).get()).data();
    if (d) rows = rows.concat(JSON.parse(d.j));
  }
  return { cols: m.cols || [], rows };
}
/* 포스 플러그인이 보낸 재고 (pstock/meta + rows) → 재고 시트와 같은 표 · 없으면 null */
export const PLUG_STALE = 30 * 60000; /* 30분 넘게 소식이 없으면 시트로 */
export async function readPlugin() {
  const m = (await dref('pstock/meta').get()).data();
  if (!m || !m.chunks) return null;
  let items = [];
  for (let i = 0; i < m.chunks; i++) {
    const d = (await dref('pstock/meta/rows/' + i).get()).data();
    if (d) items = items.concat(JSON.parse(d.j));
  }
  return { meta: m, items, table: pluginTable(items, m.at || Date.now()) };
}
/* 재고 → inv (브랜드·업체를 붙여 정해진 모양으로 · 바뀐 때만 줄을 씀)
   재고 출처: pos/cfg.stock = 'plugin' 이고 플러그인 소식이 30분 안이면 플러그인, 아니면 시트 */
export async function buildInv() {
  const [sheet, pdb, sel, cfgDoc] = await Promise.all([
    readTable('stock'),
    readTable('pdb'),
    readTable('seller'),
    dref('pos/cfg').get(),
  ]);
  let st = sheet,
    src = 'sheet';
  if ((cfgDoc.data() || {}).stock === 'plugin') {
    const pl = await readPlugin();
    if (pl && Date.now() - (pl.meta.at || 0) < PLUG_STALE) {
      st = pl.table;
      src = 'plugin';
    }
  }
  if (!st) return 0;
  const { rows, upd } = normStock(st, pdb, sel);
  const chunks = [];
  for (let i = 0; i < rows.length; i += 1000) chunks.push(rows.slice(i, i + 1000));
  const h = hashOf(rows);
  const meta = dref('inv/meta');
  const old = (await meta.get()).data() || {};
  const b = getFirestore().batch();
  /* 상품 ID별 이름 바뀜 (sheetparse.nameLog) · 바뀐 때만 씀 */
  const nref = dref('inv/names'),
    nOld = (await nref.get()).data() || {},
    nNew = nameLog(nOld, rows),
    nh = hashOf(nNew);
  if (nOld.h !== nh)
    b.set(nref, { last: nNew.last, al: nNew.al, h: nh, v: hashOf(nNew.al), at: FieldValue.serverTimestamp() });
  /* 상품 이름 → 브랜드 (재고 목록에 없는 매출 이름용 · sheetparse.nameBrands) · 바뀐 때만 */
  const bref = dref('inv/brands'),
    bm = nameBrands(pdb, sel),
    bh = hashOf(bm);
  if (((await bref.get()).data() || {}).h !== bh) b.set(bref, { m: bm, h: bh, at: FieldValue.serverTimestamp() });
  if (old.hash !== h) {
    chunks.forEach((c, i) => b.set(dref('inv/meta/rows/' + i), { j: JSON.stringify(c) }));
    for (let i = chunks.length; i < (old.chunks || 0); i++) b.delete(dref('inv/meta/rows/' + i));
  }
  b.set(
    meta,
    {
      cols: INV_COLS,
      n: rows.length,
      chunks: chunks.length,
      hash: h,
      upd,
      src,
      at: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  await b.commit();
  return rows.length;
}
/* 하나 가져오기 (연동 문서에 결과·오류 남김) */
export async function syncOne(key) {
  const ref = dref('conn/' + key);
  const c = (await ref.get()).data();
  if (!c || !c.sheetId) return null;
  try {
    const n = key === 'sales' ? await syncSales(c) : await syncTable(key, c);
    if (key === 'stock' || key === 'pdb' || key === 'seller') await buildInv();
    await ref.update({ at: FieldValue.serverTimestamp(), n, err: '' });
    return { ok: true, n };
  } catch (e) {
    const err = e && e.response ? niceErr(e) : String((e && e.message) || e).slice(0, 200);
    await ref.update({ err, errAt: FieldValue.serverTimestamp() });
    logger.warn('시트 연동 실패', { key, err });
    return { ok: false, err };
  }
}
/* 5분마다: 매출은 매번, 나머지는 30분마다
   상회 매출을 토스 API 로 쓰면(pos/cfg.src 'api') 시트 매출은 비교용(pos/sheet/days)이라 다른 시트처럼 30분마다만 (API 먼저 · 2026-12-10 정리) */
export async function syncDue(now) {
  const min = new Date(now).getUTCMinutes();
  const half = min % 30 < 5;
  const api = ((await dref('pos/cfg').get()).data() || {}).src === 'api';
  const keys = Object.keys(SOURCES).filter((k) => half || (k === 'sales' && !api));
  const out = {};
  for (const k of keys) out[k] = await syncOne(k);
  return out;
}
/* 관리자가 손으로 잇기·끊기 (관리 → 데이터 연동 → 상품 이름 연결 · 원제님 2026-12-08)
   이름 바뀜 기록이 생기기 전에 바뀐 이름(예: 모공 포어 패트 → 패드)을 이어요 · id 가 비면 끊기 */
export async function nameLink(old, id) {
  old = String(old || '').trim();
  id = String(id || '').trim();
  if (!old || old.length > 200 || id.length > 40) return { err: '이름이 맞지 않아요' };
  const ref = dref('inv/names');
  return getFirestore().runTransaction(async (t) => {
    const x = (await t.get(ref)).data() || {},
      al = Object.assign({}, x.al || {});
    if (id) al[old] = id;
    else delete al[old];
    t.set(ref, { last: x.last || {}, al, h: x.h || '', v: hashOf(al), at: FieldValue.serverTimestamp() });
    return { ok: true, n: Object.keys(al).length };
  });
}
