/* 🟦 토스플레이스 (검수 3단계 2026-12-20, index.js 에서 나눔): 웹훅 · 상태 · 처음 가져오기 */
/* ══ 토스플레이스 Open API 매출 (원제님 2026-12-05) ══ toss.js · tossrules.js
   웹훅 주소: https://asia-northeast3-sodam-notify.cloudfunctions.net/tossHook
   개발자센터에 등록 · 서명(x-toss-signature) 확인 · 같은 웹훅(x-toss-webhook-id)은 한 번만 · 연결한 두 매장만 */
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { dataPath } from './sheets.js';
import { storeOf, sigOk, STORE_ID } from './tossrules.js';
import { backfill, onOrderEvent, tossInfo } from './toss.js';
import { TOSS_ALL, sv, TOSS, db, tossKeys, adminOnly, TOSS_API } from './fn_base.js';
export const tossHook = onRequest({ maxInstances: 5, timeoutSeconds: 60, secrets: TOSS_ALL }, async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const raw = req.rawBody || Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
  let ev = req.body;
  if (!ev || typeof ev !== 'object' || Buffer.isBuffer(ev)) {
    try {
      ev = JSON.parse(raw.toString('utf8'));
    } catch {
      return res.status(400).json({ ok: false });
    }
  }
  /* 매장(merchantId)으로 그 매장 앱의 비밀값을 골라 확인 · 매장을 모르면(시험 이벤트) 둘 중 하나라도 맞아야 */
  const store = storeOf(ev.merchantId);
  const secs = store ? [sv(TOSS[store].w)] : [sv(TOSS.sang.w), sv(TOSS.eats.w)];
  const ts = req.get('x-toss-timestamp'),
    sig = req.get('x-toss-signature'),
    now = Date.now();
  if (!secs.some((w) => sigOk(w, ts, raw, sig, now))) {
    logger.warn('토스 웹훅 서명이 맞지 않아요', { ip: req.ip, store });
    return res.status(401).json({ ok: false });
  }
  const type = String(ev.type || '');
  if (/^_test/.test(type)) return res.json({ ok: true, test: true });
  if (!store) return res.json({ ok: true, skip: 'store' });
  const wid = String(req.get('x-toss-webhook-id') || ev.id || '')
    .replace(/[^A-Za-z0-9_.:-]/g, '_')
    .slice(0, 200);
  if (!wid) return res.status(400).json({ ok: false });
  const wref = db.doc(dataPath('tosswh/' + wid));
  try {
    await wref.create({ at: Date.now(), type, store });
  } catch (e) {
    if (e && (e.code === 6 || /already exists/i.test(String(e.message || e)))) return res.json({ ok: true, dup: true });
    logger.error('토스 웹훅 기록 실패', { e: String(e) });
    return res.status(500).json({ ok: false });
  }
  if (!/^order\.order\.(completed|cancelled)\.v1$/.test(type)) return res.json({ ok: true, skip: 'type' });
  try {
    const r = await onOrderEvent(tossKeys()[store], store, ev);
    await db.doc(dataPath('pos/' + store)).set({ hookAt: Date.now() }, { merge: true });
    return res.json({ ok: true, days: r.days || [] });
  } catch (e) {
    /* 실패하면 기록을 지워서 토스가 다시 보낼 때 처리되게 */
    await wref.delete().catch(() => {});
    logger.error('토스 웹훅 처리 실패', { store, e: String((e && e.message) || e) });
    return res.status(500).json({ ok: false });
  }
});
/* 관리자 화면: 매장별 상태 + 최근 14일 시트 vs API */
export const tossInfoGet = onCall(async (req) => {
  await adminOnly(req);
  return tossInfo(Date.now());
});
/* 관리자: 처음 가져오기(이어서) */
export const tossAct = onCall({ timeoutSeconds: 540, memory: '512MiB', secrets: TOSS_API }, async (req) => {
  await adminOnly(req);
  const d = req.data || {},
    act = String(d.act || '');
  if (act === 'backfill') {
    const store = String(d.store || '');
    const from = String(d.from || '');
    if (!STORE_ID[store]) throw new HttpsError('invalid-argument', '매장을 선택해 주세요');
    if (!/^20\d\d-\d\d-\d\d$/.test(from) || from < '2025-01-01')
      throw new HttpsError('invalid-argument', '날짜를 확인해 주세요');
    const k = tossKeys()[store];
    if (!k.a || !k.s) throw new HttpsError('failed-precondition', '이 매장 토스플레이스 키가 아직 없어요');
    try {
      return await backfill(k, store, from, Date.now(), 420000);
    } catch (e) {
      const err = String((e && e.message) || e).slice(0, 200);
      await db.doc(dataPath('pos/' + store)).set({ err, errAt: Date.now() }, { merge: true });
      throw new HttpsError('unavailable', err);
    }
  }
  throw new HttpsError('invalid-argument', '알 수 없는 동작이에요');
});
