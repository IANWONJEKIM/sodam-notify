/* 📦 OPS 알림 (검수 3단계 2026-12-20, index.js 에서 나눔): 발주 요청 · 발주서 · 이슈 · 로스 · DP 요청 */
/* ══ STOCK 발주 알림 ══ 새 요청 → 발주 담당(관리자·MD) · 변경·불가·완료 → 요청한 사람 (알림 시간과 상관없이) */
import { featOn } from './feats.js';
import { onDocumentCreated, onDocumentUpdated, onDocumentDeleted } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions/v2';
import { dataPath } from './sheets.js';
import { bizPost } from './biz.js';
import { oreqTitle, oreqChange, poChange, kvCard, oreqBrands, mdS } from './bizrules.js';
import { lossTitle, lossQty, lossKv } from './opsrules.js';
import { ordererUids, sendTo, APP, byName, nameOf } from './fn_base.js';
export const onOreq = onDocumentCreated(dataPath('oreq') + '/{id}', async (ev) => {
  const o = ev.data && ev.data.data();
  if (!o || o.st !== 'open' || !(await featOn('order'))) return;
  const to = (await ordererUids()).filter((u) => u !== o.by);
  const n = await sendTo(
    to,
    '🛒 발주 요청',
    oreqTitle(o) + (o.memo ? ' · ' + o.memo : ''),
    APP + '#stock/order',
    'oreq_' + ev.params.id,
  );
  logger.info('발주 요청 알림', { n });
  const who = await byName(o);
  await bizPost(
    'oreq',
    '🛒 발주 요청 · ' + who + ' · ' + oreqTitle(o) + (o.memo ? ' · ' + o.memo : ''),
    null,
    kvCard('🛒 발주 요청', [
      ['요청한 사람', who],
      ['구분', o.ch],
      ['브랜드', oreqBrands(o)],
      ['품목', (o.lines || []).length + '품목'],
      ['메모', o.memo],
    ]),
  );
});
export const onOreqUpd = onDocumentUpdated(dataPath('oreq') + '/{id}', async (ev) => {
  const a = ev.data.before.data(),
    b = ev.data.after.data();
  if (!(await featOn('order'))) return;
  const bk = oreqChange(a, b);
  if (bk === 'oreqr')
    await bizPost(
      'oreqr',
      '⛔ 발주 불가 · ' + oreqTitle(b) + (b.rejWhy ? ' · ' + String(b.rejWhy).slice(0, 80) : ''),
      null,
      kvCard('⛔ 발주 불가', [
        ['요청한 사람', await byName(b)],
        ['브랜드', oreqBrands(b)],
        ['품목', (b.lines || []).length + '품목'],
        ['사유', b.rejWhy],
      ]),
    );
  if (bk === 'oreqq') {
    const c = b.changes[b.changes.length - 1] || {};
    await bizPost(
      'oreqq',
      '✏️ 발주 수량 변경 · ' + oreqTitle(b) + (c.why ? ' · ' + String(c.why).slice(0, 80) : ''),
      null,
      kvCard('✏️ 발주 수량 변경', [
        ['요청한 사람', await byName(b)],
        ['브랜드', oreqBrands(b)],
        [
          '바뀐 수량',
          (c.lines || [])
            .slice(0, 5)
            .map((l) => l.n + ' ' + l.from + '→' + l.to)
            .join(', ') + ((c.lines || []).length > 5 ? ' 외 ' + (c.lines.length - 5) + '개' : ''),
        ],
        ['사유', c.why],
      ]),
    );
  }
  if (!b || !b.by) return;
  let title = '';
  if (a.st !== b.st && b.st === 'ordered') title = '✅ 발주했어요';
  else if (a.st !== b.st && b.st === 'rejected') title = '⛔ 발주 불가';
  else if ((b.changes || []).length > (a.changes || []).length) title = '✏️ 발주 수량이 바뀌었어요';
  if (!title) return;
  const why =
    b.st === 'rejected'
      ? b.rejWhy
      : title.indexOf('바뀌') >= 0
        ? (b.changes[b.changes.length - 1] || {}).why
        : b.ordMemo;
  const n = await sendTo(
    [b.by],
    title,
    oreqTitle(b) + (why ? ' · ' + String(why).slice(0, 80) : ''),
    APP + '#stock/order',
    'oreqd_' + ev.params.id,
  );
  logger.info('발주 결과 알림', { n });
});

/* ══ 🔔 업무 알림 ══ (biz.js) 관리자 탭 → 자동화에서 종류마다 채널을 골라요. 안 고른 종류는 안 보내요 */
export const onOreqDel = onDocumentDeleted(dataPath('oreq') + '/{id}', async (ev) => {
  const o = ev.data && ev.data.data();
  /* 발주 전(대기·확인함)에 지운 것만 = 요청 취소 */
  if (!o || (o.st !== 'open' && o.st !== 'checked')) return;
  const who = await byName(o);
  await bizPost(
    'oreqx',
    '↩️ 발주 요청 취소 · ' + who + ' · ' + oreqTitle(o),
    null,
    kvCard('↩️ 발주 요청 취소', [
      ['요청한 사람', who],
      ['브랜드', oreqBrands(o)],
      ['품목', (o.lines || []).length + '품목'],
    ]),
  );
});
export const onPoNew = onDocumentCreated(dataPath('po') + '/{id}', async (ev) => {
  const p = ev.data && ev.data.data();
  if (!p || p.st !== 'open') return;
  await bizPost(
    'po',
    '📄 발주서 등록 · ' +
      (p.title || p.vendor || '발주서') +
      ' · ' +
      (p.lines || []).length +
      '품목' +
      (p.eta ? ' · 입고 예정 ' + p.eta : ''),
    null,
    kvCard('📄 발주서 등록', [
      ['발주서', p.title || '발주서'],
      ['업체', p.vendor !== p.title ? p.vendor : ''],
      ['구분', p.ch],
      ['품목', (p.lines || []).length + '품목'],
      ['입고 예정', mdS(p.eta)],
    ]),
  );
});
export const onPoUpd = onDocumentUpdated(dataPath('po') + '/{id}', async (ev) => {
  const a = ev.data.before.data(),
    b = ev.data.after.data(),
    k = poChange(a, b);
  if (!k) return;
  const t = b.title || b.vendor || '발주서';
  const head = { wait: '⏳ 입고 완료 대기', work: '🧰 검수 완료 · 작업해 주세요', rcv: '✅ 입고 완료' }[k];
  await bizPost(
    k,
    head + ' · ' + t,
    null,
    kvCard(head, [
      ['발주서', t],
      ['업체', b.vendor !== t ? b.vendor : ''],
      ['구분', b.ch],
      ['품목', (b.lines || []).length + '품목'],
    ]),
  );
});
export const onIssNew = onDocumentCreated(dataPath('iss') + '/{id}', async (ev) => {
  const x = ev.data && ev.data.data();
  if (!x) return;
  await bizPost(
    'iss',
    '⚠️ 입고 이슈 · ' +
      (x.poTitle || '') +
      ' · ' +
      (x.n || '') +
      ((x.types || []).length ? ' · ' + x.types.join(', ') : ''),
    null,
    kvCard('⚠️ 입고 이슈', [
      ['발주서', x.poTitle],
      ['상품', x.n],
      ['유형', (x.types || []).join(', ')],
      ['수량', x.ordQ != null && x.gotQ != null ? '발주 ' + x.ordQ + ' · 받음 ' + x.gotQ : ''],
      ['내용', x.note],
      ['기록한 사람', x.by ? await nameOf(x.by) : ''],
    ]),
  );
});
export const onLossNew = onDocumentCreated(dataPath('loss') + '/{id}', async (ev) => {
  const x = ev.data && ev.data.data();
  if (!x) return;
  await bizPost(
    'loss',
    '📉 로스 등록 · ' + lossTitle(x) + (lossQty(x) ? ' ' + lossQty(x) + '개' : '') + (x.type ? ' · ' + x.type : ''),
    null,
    kvCard('📉 로스 등록', [
      ...lossKv(x),
      ['사유', x.type],
      ['상세 사유', x.why],
      ['기록한 사람', x.by ? await nameOf(x.by) : ''],
    ]),
  );
});
export const onDpreqNew = onDocumentCreated(dataPath('dpreq') + '/{id}', async (ev) => {
  const x = ev.data && ev.data.data();
  if (!x) return;
  await bizPost(
    'dp',
    '🖼 DP 요청 · ' + (x.title || x.vendor || '') + ' · ' + (x.lines || []).length + '품목',
    null,
    kvCard('🖼 DP 요청', [
      ['발주서', x.title || x.vendor],
      ['품목', (x.lines || []).length + '품목'],
      ['메모', x.memo],
    ]),
  );
});
