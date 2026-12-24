/* 🔌 데이터 연동 호출 (검수 3단계 2026-12-20, index.js 에서 나눔): 일별 매출 시트 · 상품 이름 연결 · 시트 연결 · API 키 · 재고 지금 · 시트 30분 */
/* ══ 시트 연동 (설정 → 연동) ══ 관리자만 · 5분마다 가져오기 */
/* 📤 일별 매출 → 구글 시트 (dayout.js): 연결·지금 쓰기·끊기·보기 (관리자만) */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { SOURCES, serverEmail, saveConn, syncOne, syncDue, dataPath, buildInv, nameLink } from './sheets.js';
import { dayoutAct } from './dayout.js';
import { adminOnly, db, isStaffReq } from './fn_base.js';
import { runJobs } from './fn_jobs.js';
export const dayout = onCall({ timeoutSeconds: 120, memory: '512MiB' }, async (req) => {
  await adminOnly(req);
  return dayoutAct(req.data || {}, req.auth.uid, Date.now(), await serverEmail());
});
/* 🔗 상품 이름 연결 (옛 이름 매출을 지금 상품에 잇기 · inv/names.al) · 관리자만 */
export const pname = onCall(async (req) => {
  await adminOnly(req);
  const d = req.data || {};
  return nameLink(d.old, d.id);
});
export const connInfo = onCall(async (req) => {
  await adminOnly(req);
  return { email: await serverEmail(), sources: SOURCES };
});
export const connSave = onCall({ timeoutSeconds: 120 }, async (req) => {
  await adminOnly(req);
  const d = req.data || {};
  try {
    const r = await saveConn(String(d.key || ''), String(d.link || ''), d.tab ? String(d.tab) : '', req.auth.uid);
    const s = await syncOne(String(d.key));
    return Object.assign(r, { sync: s });
  } catch (e) {
    throw new HttpsError('failed-precondition', String((e && e.message) || e));
  }
});
export const connSync = onCall({ timeoutSeconds: 300 }, async (req) => {
  await adminOnly(req);
  const k = req.data && req.data.key;
  if (k) return { [k]: await syncOne(String(k)) };
  const out = {};
  for (const key of Object.keys(SOURCES)) out[key] = await syncOne(key);
  return out;
});
/* ══ API 키 (관리자 → 데이터 연동) ══ 원제님 2026-12-03
   키 원문은 secrets/{key} 에만 둬요 (보안 규칙에 길이 없어서 앱에서는 아무도 못 읽어요 · 서버만)
   conn/{key}.api = {last4, extra, at, by, test{ok,msg,at}} 는 관리자 화면 표시용 (키 원문 없음)
   가져오기는 API 마다 붙여요 (지금: 기상청 시험 호출만) · 붙기 전까지는 시트에서 가져오던 대로 */
const API_KEYS = ['weather', 'visit'];
function ymd(d) {
  const p = (n) => String(n).padStart(2, '0');
  return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate());
}
async function apiTest(key, secret, extra) {
  if (key === 'weather') {
    /* 기상청 지상(ASOS) 일자료: 어제(서울 시각) 하루를 한 번 불러 봐요 */
    const y = new Date(Date.now() + 9 * 3600e3 - 864e5),
      stn = String((extra && extra.stn) || '108').replace(/\D/g, '') || '108';
    const u =
      'https://apis.data.go.kr/1360000/AsosDalyInfoService/getWthrDataList?serviceKey=' +
      encodeURIComponent(secret) +
      '&dataType=JSON&dataCd=ASOS&dateCd=DAY&numOfRows=1&pageNo=1&stnIds=' +
      stn +
      '&startDt=' +
      ymd(y) +
      '&endDt=' +
      ymd(y);
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(10000) });
      const t = await r.text();
      let j = null;
      try {
        j = JSON.parse(t);
      } catch (e) {
        j = null;
      }
      const h = j && j.response && j.response.header;
      if (h && h.resultCode === '00') return { ok: true, msg: '어제 날씨를 불러왔어요 (관측소 ' + stn + ')' };
      if (/SERVICE_KEY_IS_NOT_REGISTERED|SERVICE ACCESS DENIED|INVALID/i.test(t))
        return { ok: false, msg: '키가 아직 등록되지 않았거나 맞지 않아요 (발급 직후엔 1~2시간 걸릴 수 있어요)' };
      return { ok: false, msg: '응답이 올바르지 않아요 · ' + ((h && h.resultMsg) || String(r.status)) };
    } catch (e) {
      return { ok: false, msg: '연결하지 못했어요 · ' + String((e && e.message) || e).slice(0, 80) };
    }
  }
  return { ok: null, msg: '키를 안전하게 저장했어요. 이 API 가져오기는 안내 문서를 받은 뒤 붙여요' };
}
export const apiKeySave = onCall({ timeoutSeconds: 60 }, async (req) => {
  await adminOnly(req);
  const d = req.data || {},
    key = String(d.key || ''),
    secret = String(d.secret || '').trim();
  if (API_KEYS.indexOf(key) < 0) throw new HttpsError('invalid-argument', '이 데이터는 API 로 바꿀 수 없어요');
  const extra = {};
  Object.keys(d.extra || {}).forEach((k) => {
    if (/^[a-z]{1,10}$/.test(k)) extra[k] = String(d.extra[k] || '').slice(0, 100);
  });
  const sref = db.doc(dataPath('secrets/' + key));
  let sec = secret;
  /* 키 칸을 비우고 저장 = 키는 그대로 두고 매장 ID 같은 칸만 바꾸기 */
  if (!sec) {
    const old = (await sref.get()).data();
    if (!old || !old.secret) throw new HttpsError('invalid-argument', 'API 키를 입력해 주세요');
    sec = old.secret;
  } else if (sec.length < 8 || sec.length > 500)
    throw new HttpsError('invalid-argument', 'API 키 길이를 확인해 주세요');
  const test = await apiTest(key, sec, extra);
  await sref.set({ secret: sec, extra, at: Date.now(), by: req.auth.uid });
  const api = {
    last4: sec.slice(-4),
    extra,
    at: Date.now(),
    by: req.auth.uid,
    test: Object.assign({ at: Date.now() }, test),
  };
  await db.doc(dataPath('conn/' + key)).set({ api }, { merge: true });
  return test;
});
export const apiKeyDel = onCall(async (req) => {
  await adminOnly(req);
  const key = String((req.data || {}).key || '');
  if (API_KEYS.indexOf(key) < 0) throw new HttpsError('invalid-argument', '알 수 없는 데이터예요');
  await db.doc(dataPath('secrets/' + key)).delete();
  await db.doc(dataPath('conn/' + key)).set({ api: FieldValue.delete() }, { merge: true });
  return { ok: true };
});
/* ══ STOCK: 열 때마다 재고 새로 읽기 ══ 직원 누구나 · 1분 안에 이미 읽었으면 그대로 (여럿이 동시에 열어도 한 번) */
export const stockNow = onCall({ timeoutSeconds: 120, memory: '512MiB' }, async (req) => {
  if (!(await isStaffReq(req))) throw new HttpsError('permission-denied', '직원만 볼 수 있어요');
  const meta = db.doc(dataPath('inv/meta'));
  const now = Date.now();
  const go = await db.runTransaction(async (tx) => {
    const m = (await tx.get(meta)).data() || {};
    if (m.pull && now - m.pull < 60000) return false;
    tx.set(meta, { pull: now }, { merge: true });
    return true;
  });
  if (!go) return { fresh: false };
  /* 재고는 포스 플러그인이 바뀔 때마다 보내요 (2026-12-17 시트 끊음) → 받은 것으로 다시 만들기만 */
  await buildInv();
  return { fresh: true, ok: true, err: '' };
});
export const syncSheets = onSchedule(
  { schedule: 'every 5 minutes', timeZone: 'Asia/Seoul', retryCount: 0, timeoutSeconds: 240, memory: '512MiB' },
  () => runJobs(Date.now(), [['sheets', () => syncDue(Date.now()).then(() => 0)]]),
);
