/* 🏖 휴무 신청 알림 (검수 3단계 2026-12-20, index.js 에서 나눔) */
/* ══ 휴무 신청(승인제) 알림 ══ 신청 → 관리자에게 · 승인·반려 → 신청한 사람에게 (알림 시간과 상관없이) */
/* 반차(am·pm)는 근무에서 안 빠져요 (원제님 2026-12-08) */
import { featOn } from './feats.js';
import { onDocumentCreated, onDocumentUpdated, onDocumentDeleted } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions/v2';
import { dataPath } from './sheets.js';
import { db, adminUids, sendTo, APP } from './fn_base.js';
function halfOff(o) {
  return o && (o.kind === 'am' || o.kind === 'pm' || o.kind === 'early'); /* 근무에서 안 빠짐 */
}
function offKind(o) {
  return o.kind === 'am' ? ' · 오전 반차' : o.kind === 'pm' ? ' · 오후 반차' : o.kind === 'early' ? ' · Early Off' : '';
}
function offDay(k) {
  const p = String(k || '').split('-');
  const d = new Date(+p[0], +p[1] - 1, +p[2]);
  return +p[1] + '/' + +p[2] + ' (' + '일월화수목금토'[d.getDay()] + ')';
}
export const onOffReq = onDocumentCreated('offreq/{id}', async (ev) => {
  const o = ev.data && ev.data.data();
  if (!o || o.st !== 'wait') return;
  /* 신청한 사람(Gmail)과 명단의 사람이 맞는지 확인 (남의 이름으로 신청 막기) · 다르면 본인 칸으로 고치고, 명단에 없으면 반려 */
  const crew = ((await db.doc(dataPath('cal/crew')).get()).data() || {}).list || [];
  const em = String(o.email || '').toLowerCase();
  const c = crew.find((x) => x.id === o.crew);
  if (!c || String(c.email || '').toLowerCase() !== em) {
    const mine = crew.find((x) => !x.gone && String(x.email || '').toLowerCase() === em);
    if (!mine) {
      await ev.data.ref.update({
        st: 'no',
        dec: 'server',
        decAt: Date.now(),
        decMemo: '근무 명단에 연결된 Gmail 이 아니에요',
      });
      return;
    }
    await ev.data.ref.update({ crew: mine.id, name: mine.name || o.name || '' });
    o.crew = mine.id;
    o.name = mine.name || o.name;
  }
  if (!(await featOn('leave'))) return;
  const to = (await adminUids()).filter((u) => u !== o.by);
  const n = await sendTo(
    to,
    '🗓 휴무 신청',
    (o.name || '') + ' · ' + offDay(o.date) + offKind(o) + (o.memo ? ' · ' + o.memo : ''),
    APP,
    'off_' + ev.params.id,
  );
  logger.info('휴무 신청 알림', { n });
});
/* 승인된 휴무를 본인이 취소(지움)하면 관리자에게 알려요 (대체 인력을 짜 두었을 수 있어서) */
export const onOffRemoved = onDocumentDeleted('offreq/{id}', async (ev) => {
  const o = ev.data && ev.data.data();
  if (!o || o.st !== 'ok' || !(await featOn('leave'))) return;
  const to = (await adminUids()).filter((u) => u !== o.by);
  const n = await sendTo(
    to,
    '🗓 승인된 휴무 취소',
    (o.name || '') + ' · ' + offDay(o.date) + ' 근무로 돌아와요',
    APP,
    'offx_' + ev.params.id,
  );
  logger.info('승인 휴무 취소 알림', { n });
});
export const onOffDecided = onDocumentUpdated('offreq/{id}', async (ev) => {
  const a = ev.data.before.data(),
    b = ev.data.after.data();
  if (!b || a.st === b.st || (b.st !== 'ok' && b.st !== 'no') || !b.by || !(await featOn('leave'))) return;
  const n = await sendTo(
    [b.by],
    b.st === 'ok' ? '✅ 휴무가 승인됐어요' : '휴무 신청이 반려됐어요',
    offDay(b.date) + offKind(b) + (b.decMemo ? ' · ' + b.decMemo : ''),
    APP,
    'offd_' + ev.params.id,
  );
  logger.info('휴무 결과 알림', { n });
});
export { halfOff };
