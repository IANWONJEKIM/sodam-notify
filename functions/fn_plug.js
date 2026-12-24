/* 🟦 포스 플러그인 재고 (검수 3단계 2026-12-20, index.js 에서 나눔): stockPush(포스가 보냄) · stockPlug(관리자 카드) */
/* ══ 🟦 포스 플러그인 재고 (원제님 2026-12-05) ══ stockrules.js
   소담상회 포스 안의 플러그인(sodam-app-store-stock)이 재고를 통째로 보내요 → pstock/meta + rows (서버만)
   POST https://asia-northeast3-sodam-notify.cloudfunctions.net/stockPush · 머리 x-sodam-key = 플러그인이 처음 켜질 때 스스로 만든 열쇠 → 처음엔 연결 요청(202), 관리자가 앱에서 승인하면 받음
   pos/cfg.stock = 'plugin' 이면 STOCK 재고(inv)를 플러그인 값으로 · 30분 넘게 소식이 없으면 시트로 */
/* cors: 포스 플러그인 http.post 는 브라우저처럼 먼저 OPTIONS(확인)를 보내요 → 받아 줘야 본 요청이 와요 (열쇠로 지키니 어디서 와도 됨) */
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { dataPath, buildInv, readPlugin, PLUG_STALE } from './sheets.js';
import { hashOf } from './sheetparse.js';
import {
  cleanPush,
  keyHash,
  pairKeyOk,
  pairNext,
  fpOf,
  diagOf,
  STOCK_MID,
  keyOkAny,
  approvedHashes,
  MAXDEV,
} from './stockrules.js';
import { db, adminOnly } from './fn_base.js';
export const stockPush = onRequest(
  { maxInstances: 3, timeoutSeconds: 60, memory: '512MiB', cors: true },
  async (req, res) => {
    if (req.method !== 'POST') return res.status(405).json({ ok: false });
    if (req.rawBody && req.rawBody.length > 4e6) return res.status(413).json({ ok: false, err: '용량이 너무 커요' });
    let body = req.body;
    if (!body || typeof body !== 'object' || Buffer.isBuffer(body)) {
      try {
        body = JSON.parse((req.rawBody || '').toString('utf8'));
      } catch {
        return res.status(400).json({ ok: false, err: 'JSON 이 아니에요' });
      }
    }
    /* 포스 소식(켜짐·오류) — 재고 없이 짧게, 열쇠 없어도 받음(관리자 카드에 보여 주기만) */
    if (body && body.diag && typeof body.diag === 'object') {
      const g = diagOf(body);
      if (!g) return res.status(400).json({ ok: false });
      logger.info('포스 플러그인 소식', g);
      await db
        .doc(dataPath('pstock/diag'))
        .set(
          g.err
            ? { errAt: Date.now(), errEv: g.ev, err: g.err, v: g.v, mid: g.mid }
            : { [g.ev + 'At']: Date.now(), v: g.v, mid: g.mid },
          {
            merge: true,
          },
        );
      return res.json({ ok: true });
    }
    const c = cleanPush(body);
    if (c.err) {
      const m = String((body && body.mid) || '');
      if (/^\d{1,12}$/.test(m) && m !== STOCK_MID)
        await db
          .doc(dataPath('pstock/diag'))
          .set(
            { errAt: Date.now(), errEv: 'mid', err: '다른 매장 포스예요 (매장 번호 ' + m + ')', mid: m },
            { merge: true },
          );
      return res.status(400).json({ ok: false, err: c.err });
    }
    const k = String(req.get('x-sodam-key') || '').trim();
    if (!pairKeyOk(k)) return res.status(401).json({ ok: false, err: '키가 없어요' });
    const sec = (await db.doc(dataPath('secrets/stockpush')).get()).data();
    if (!keyOkAny(k, sec)) {
      /* 처음 보는 열쇠 = 연결 요청 → 관리자가 앱에서 승인해야 재고를 받아요 (재고는 버림) */
      const pr = db.doc(dataPath('secrets/stockpair'));
      const now0 = Date.now();
      await db.runTransaction(async (t) => {
        const p = (await t.get(pr)).data() || {};
        t.set(pr, pairNext(p, keyHash(k), c, now0));
      });
      return res.status(202).json({ ok: false, pending: true, err: '관리자 승인을 기다려요' });
    }
    const meta = db.doc(dataPath('pstock/meta'));
    const now = Date.now();
    /* 10초 안에 또 오면 건너뜀 (플러그인이 너무 자주 보내도 서버는 편하게) */
    const old = await db.runTransaction(async (t) => {
      const m = (await t.get(meta)).data() || {};
      if (m.at && now - m.at < 10000) return null;
      t.set(meta, { at: now }, { merge: true });
      return m;
    });
    if (!old) return res.status(429).json({ ok: false, err: '조금 뒤에 다시' });
    const items = c.items,
      h = hashOf(items),
      chunks = [];
    for (let i = 0; i < items.length; i += 1500) chunks.push(items.slice(i, i + 1500));
    const b = db.batch();
    if (old.h !== h) {
      chunks.forEach((x, i) => b.set(db.doc(dataPath('pstock/meta/rows/' + i)), { j: JSON.stringify(x) }));
      for (let i = chunks.length; i < (old.chunks || 0); i++) b.delete(db.doc(dataPath('pstock/meta/rows/' + i)));
    }
    b.set(
      meta,
      {
        at: now,
        n: items.length,
        chunks: chunks.length,
        h,
        v: c.v,
        cnt: FieldValue.increment(1),
        chAt: old.h !== h ? now : old.chAt || now,
      },
      { merge: true },
    );
    await b.commit();
    if (old.h !== h || !old.at || now - old.at > PLUG_STALE)
      await buildInv().catch((e) => logger.error('포스 재고 → inv 실패', { e: String(e) }));
    return res.json({ ok: true, n: items.length, changed: old.h !== h });
  },
);
/* 관리자: 상태·비교 / 연결 요청 승인·거절 / 처음부터 다시 / 재고 출처 바꾸기 */
export const stockPlug = onCall({ timeoutSeconds: 120, memory: '512MiB' }, async (req) => {
  await adminOnly(req);
  const d = req.data || {},
    act = String(d.act || 'info');
  const cfgRef = db.doc(dataPath('pos/cfg'));
  if (act === 'approve' || act === 'reject') {
    /* 30분 안에 요청한 기기 모두를 한 번에 (테스트 단말기 여러 대) */
    const pr = db.doc(dataPath('secrets/stockpair'));
    const p = (await pr.get()).data() || {};
    if (act === 'reject') {
      await pr.delete();
      return { ok: true };
    }
    const now = Date.now();
    const fresh = Object.values(p.d || {}).filter((x) => x && x.h && now - (x.at || 0) < PLUG_STALE);
    if (!fresh.length)
      throw new HttpsError('failed-precondition', '30분 안에 온 연결 요청이 없어요. 포스를 켜 두고 다시 봐 주세요');
    const ref = db.doc(dataPath('secrets/stockpush'));
    const hs = approvedHashes((await ref.get()).data());
    fresh.forEach((x) => hs.indexOf(x.h) < 0 && hs.push(x.h));
    const keep = hs.slice(-MAXDEV);
    await ref.set({ hs: keep, at: now, by: req.auth.uid });
    await cfgRef.set({ stockKey: { fps: keep.map(fpOf), at: now } }, { merge: true });
    await pr.delete();
    return { ok: true, n: keep.length };
  }
  if (act === 'reset') {
    /* 처음부터 다시: 승인된 기기·연결 요청·포스 소식을 모두 지움 (STOCK 재고는 마지막으로 받은 그대로) */
    await Promise.all([
      db.doc(dataPath('secrets/stockpush')).delete(),
      db.doc(dataPath('secrets/stockpair')).delete(),
      db.doc(dataPath('pstock/diag')).delete(),
    ]);
    await cfgRef.set({ stockKey: FieldValue.delete() }, { merge: true });
    return { ok: true };
  }
  const cfg = (await cfgRef.get()).data() || {};
  const pl = await readPlugin();
  const inv = (await db.doc(dataPath('inv/meta')).get()).data() || {};
  return {
    src: cfg.stock || 'sheet',
    key: cfg.stockKey || null,
    pair: await (async () => {
      const p = (await db.doc(dataPath('secrets/stockpair')).get()).data() || {};
      const L = Object.entries(p.d || {})
        .filter(([, x]) => x && Date.now() - (x.at || 0) < PLUG_STALE)
        .map(([fp, x]) => ({ fp, at: x.at, first: x.first, n: x.n, v: x.v }))
        .sort((x, y) => y.at - x.at);
      return L.length ? L : null;
    })(),
    plug: pl
      ? { at: pl.meta.at || 0, chAt: pl.meta.chAt || 0, n: pl.meta.n || 0, v: pl.meta.v || '', cnt: pl.meta.cnt || 0 }
      : null,
    diag: (await db.doc(dataPath('pstock/diag')).get()).data() || null,
    invSrc: inv.src || 'sheet',
    invUpd: inv.upd || '',
    mk: pl ? { tot: pl.items.length, has: pl.items.filter((x) => x.r).length } : null,
  };
});
