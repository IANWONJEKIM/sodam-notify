/* 📤 일별 매출 → 구글 시트 (원제님 2026-12-05)
   관리자가 시트를 서버 계정 이메일에 '편집자'로 공유 → 데이터 연동 카드에 링크 → '일별 매출' 탭(없으면 만듦)에 써요.
   10분마다 오늘·어제를 고쳐 쓰고, 하루 한 번(그날 처음)은 처음부터 다시 맞춰요. 쓰기 권한은 이 파일만 써요(다른 시트 읽기는 읽기 전용 그대로).
   conn/dayout {sheetId, title, tab, by, at, rows[[...]] (마지막으로 쓴 표), full(다시 맞춘 날), runAt, n, err} · 관리자만 */
import { GoogleAuth } from 'google-auth-library';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { dataPath, SOURCES } from './sheets.js';
import { SHEETS } from './settlerules.js';
import { sheetIdOf } from './sheetparse.js';
import {
  DAYOUT_TAB,
  DAYOUT_HEAD,
  writeOk,
  dayoutRows,
  patchRows,
  readFor,
  findForm,
  formWrites,
} from './dayoutrules.js';

const db = () => getFirestore();
const dref = (p) => db().doc(dataPath(p));
const EVERY = 10 * 60000;
let AUTH = null;
function wauth() {
  return AUTH || (AUTH = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets'] }));
}
async function req(o) {
  const c = await wauth().getClient();
  return (await c.request(Object.assign({ timeout: 30000 }, o))).data;
}
const BASE = 'https://sheets.googleapis.com/v4/spreadsheets/';
const q = (t) => "'" + String(t).replace(/'/g, "''") + "'";
function niceErr(e) {
  const s = (e && e.response && e.response.status) || 0;
  const msg = String((e && e.message) || e);
  if (s === 403 && /has not been used|disabled/i.test(msg)) return 'Google Sheets API가 꺼져 있어요.';
  if (s === 403) return '이 시트에 쓸 권한이 없어요. 서버 이메일을 「편집자」로 공유해 주세요.';
  if (s === 404) return '시트를 찾지 못했어요. 링크를 확인해 주세요.';
  if (/Could not load the default credentials/i.test(msg))
    return '서버 인증이 없어요(에뮬레이터에서는 시트에 쓸 수 없어요).';
  return '시트에 쓰지 못했어요: ' + msg.slice(0, 160);
}
/* 데이터 연동에서 읽어 오는 시트(원본) id 들 → 여기엔 쓰지 않아요 (끊은 상품 DB·셀러관리·실시간 매출 시트도 늘 막음) */
async function srcIds() {
  const ids = Object.keys(SHEETS);
  await Promise.all(
    Object.keys(SOURCES).map(async (k) => {
      const c = (await dref('conn/' + k).get()).data();
      if (c && c.sheetId) ids.push(c.sheetId);
    }),
  );
  return ids;
}
const kstDay = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
async function readAll(col) {
  const s = await db().collection(dataPath(col)).get(),
    M = {};
  s.forEach((d) => (M[d.id] = d.data()));
  return M;
}
async function readDays(col, days) {
  const M = {};
  const docs = await db().getAll(...days.map((d) => dref(col + '/' + d)));
  docs.forEach((d) => d.exists && (M[d.id] = d.data()));
  return M;
}
/* 표 전체를 탭에 쓰고, 그 아래 남은 줄은 지워요 (A~E 칸만 · 다른 칸은 건드리지 않아요) */
async function writeTable(id, tab, rows) {
  const all = [DAYOUT_HEAD].concat(rows);
  await req({
    url: BASE + id + '/values/' + encodeURIComponent(q(tab) + '!A1:E' + all.length) + '?valueInputOption=USER_ENTERED',
    method: 'PUT',
    data: { values: all },
  });
  await req({
    url: BASE + id + '/values/' + encodeURIComponent(q(tab) + '!A' + (all.length + 1) + ':E') + ':clear',
    method: 'POST',
    data: {},
  });
}
/* 양식 탭 찾기: 탭마다 첫 3줄을 한 번에 읽어 날짜·결제건수·매출 머리글이 있는 탭 (원제님 '매출 기입') */
async function detectForm(id) {
  const m = await req({ url: BASE + id + '?fields=properties.title,sheets.properties.title' });
  const titles = (m.sheets || []).map((x) => x.properties.title).filter((t) => t !== DAYOUT_TAB);
  if (!titles.length) return { title: (m.properties && m.properties.title) || '', form: null };
  const qs = titles
    .slice(0, 20)
    .map((t) => 'ranges=' + encodeURIComponent(q(t) + '!A1:Z3'))
    .join('&');
  const v = await req({ url: BASE + id + '/values:batchGet?' + qs });
  const tabs = (v.valueRanges || []).map((r, i) => ({ title: titles[i], rows: r.values || [] }));
  return { title: (m.properties && m.properties.title) || '', form: findForm(tabs) };
}
/* 양식 탭에 쓰기: 머리글 아래를 읽고 날짜 줄마다 네 칸만 */
async function writeForm(id, f, rows, to) {
  const v = await req({
    url: BASE + id + '/values/' + encodeURIComponent(q(f.tab) + '!A' + (f.hr + 1) + ':Z' + (f.hr + 3000)),
  });
  const data = formWrites(f, v.values || [], rows, to).map((x) => ({
    range: q(f.tab) + '!' + x.range,
    values: x.values,
  }));
  if (!data.length) return;
  await req({
    url: BASE + id + '/values:batchUpdate',
    method: 'POST',
    data: { valueInputOption: 'USER_ENTERED', data },
  });
}
async function ensureTab(id) {
  const m = await req({ url: BASE + id + '?fields=properties.title,sheets.properties.title' });
  const tabs = (m.sheets || []).map((s) => s.properties.title);
  if (tabs.indexOf(DAYOUT_TAB) < 0)
    await req({
      url: BASE + id + ':batchUpdate',
      method: 'POST',
      data: { requests: [{ addSheet: { properties: { title: DAYOUT_TAB } } }] },
    });
  return (m.properties && m.properties.title) || '';
}
/* 한 번 쓰기 (full: 처음부터 다시) */
async function runOnce(c, now, full) {
  if (!writeOk(c.sheetId, await srcIds())) throw new Error('이 시트에는 쓸 수 없어요');
  const to = kstDay(now),
    yd = kstDay(now - 864e5);
  let rows;
  if (full || !Array.isArray(c.rows) || !c.rows.length) {
    rows = dayoutRows(await readAll('sales'), await readAll('pos/eats/days'), to);
  } else {
    const days = [yd, to];
    rows = patchRows(
      c.rows.map((r) => (typeof r === 'string' ? JSON.parse(r) : r)),
      await readDays('sales', readFor(days)),
      await readDays('pos/eats/days', readFor(days)),
      days,
    );
  }
  /* 양식 탭: 처음부터 다시 맞출 때(하루 한 번·연결·지금 쓰기)마다 다시 찾아요 */
  let form = c.form || null;
  if (full || c.form === undefined) form = (await detectForm(c.sheetId)).form;
  if (form) {
    try {
      await writeForm(c.sheetId, form, rows, to);
    } catch (e) {
      /* 탭 이름이 바뀌었거나 지워졌으면(원제님 2026-12-05 '매출 기입' → '자동 매출 기입') 양식을 다시 찾아 한 번 더 */
      if (full) throw e;
      form = (await detectForm(c.sheetId)).form;
      if (!form) throw e;
      await writeForm(c.sheetId, form, rows, to);
    }
  }
  if (!form) {
    await ensureTab(c.sheetId);
    await writeTable(c.sheetId, DAYOUT_TAB, rows);
  }
  return { rows, form };
}
async function saveRun(ref, r, now, full) {
  /* Firestore 는 배열 속 배열을 못 담아서 줄마다 JSON 글로 */
  const o = {
    rows: r.rows.map((x) => JSON.stringify(x)),
    runAt: now,
    n: r.rows.length,
    err: '',
    form: r.form || null,
    tab: r.form ? r.form.tab : DAYOUT_TAB,
  };
  if (full) o.full = kstDay(now);
  await ref.set(o, { merge: true });
}

/* tick(1분마다)에서: 10분마다 · 그날 처음이면 처음부터 */
export async function dayoutDue(now) {
  const ref = dref('conn/dayout');
  const c = (await ref.get()).data();
  if (!c || !c.sheetId || c.off) return 0;
  if (c.runAt && now - c.runAt < EVERY - 20000) return 0;
  const full = c.full !== kstDay(now);
  try {
    await saveRun(ref, await runOnce(c, now, full), now, full);
    return 1;
  } catch (e) {
    const err = e && e.response ? niceErr(e) : String((e && e.message) || e).slice(0, 200);
    logger.warn('일별 매출 시트 기록 실패', { err });
    await ref.set({ runAt: now, err }, { merge: true });
    return 0;
  }
}
/* 관리자: 연결(링크) · 지금 쓰기 · 끊기 · 보기 */
export async function dayoutAct(d, by, now, email) {
  const ref = dref('conn/dayout');
  const act = String((d && d.act) || 'info');
  if (act === 'save') {
    const id = sheetIdOf(d.link);
    if (!id) return { err: '구글 시트 링크를 붙여넣어 주세요' };
    if (!writeOk(id, await srcIds()))
      return { err: '데이터 연동에서 읽어 오는 시트(원본)에는 쓸 수 없어요. 새 시트를 만들어 주세요.' };
    try {
      const m = await detectForm(id);
      const c = { sheetId: id, title: m.title, tab: m.form ? m.form.tab : DAYOUT_TAB, form: m.form, by, at: now };
      const r = await runOnce(c, now, true);
      await ref.set(Object.assign(c, { off: false }));
      await saveRun(ref, r, now, true);
    } catch (e) {
      return { err: niceErr(e) };
    }
    return dayoutAct({ act: 'info' }, by, now, email);
  }
  if (act === 'run') {
    const c = (await ref.get()).data();
    if (!c || !c.sheetId) return { err: '먼저 시트를 연결해 주세요' };
    try {
      await saveRun(ref, await runOnce(c, now, true), now, true);
    } catch (e) {
      await ref.set({ err: niceErr(e), runAt: now }, { merge: true });
      return { err: niceErr(e) };
    }
    return dayoutAct({ act: 'info' }, by, now, email);
  }
  if (act === 'off') {
    await ref.delete();
    return { ok: true, email };
  }
  const c = (await ref.get()).data() || null;
  return {
    email,
    c: c && {
      sheetId: c.sheetId,
      title: c.title,
      tab: c.tab,
      form: !!c.form,
      at: c.at,
      runAt: c.runAt,
      n: c.n,
      err: c.err,
    },
  };
}
