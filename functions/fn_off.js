/* 🏖 휴무 신청 알림 (검수 3단계 2026-12-20, index.js 에서 나눔) */
/* ══ 휴무 신청(승인제) 알림 ══ 신청 → 관리자에게 · 승인·반려 → 신청한 사람에게 (알림 시간과 상관없이) */
/* 반차(am·pm)는 근무에서 안 빠져요 (원제님 2026-12-08) */
import { crewFor } from './calrules.js';
import { featOn } from './feats.js';
import { offWord, offBack } from './leaverules.js';
import { offBlock } from './offrules.js';
import { onDocumentCreated, onDocumentUpdated, onDocumentDeleted } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions/v2';
import { dataPath } from './sheets.js';
import { db, adminUids, sendTo, APP } from './fn_base.js';
function halfOff(o) {
  return o && (o.kind === 'am' || o.kind === 'pm' || o.kind === 'early'); /* 근무에서 안 빠짐 */
}
function offDay(k) {
  const p = String(k || '').split('-');
  const d = new Date(+p[0], +p[1] - 1, +p[2]);
  return +p[1] + '/' + +p[2] + ' (' + '일월화수목금토'[d.getDay()] + ')';
}
/* 나보다 먼저 저장된 신청과만 비교해요 (저장 시각이 같으면 문서 이름 순) */
async function blocked(snap, o, crew) {
  const k = String(o.date || '');
  const [L, sh] = await Promise.all([
    db.collection(dataPath('offreq')).where('date', '==', k).get(),
    db.doc(dataPath('shifts/' + k.slice(0, 7))).get(),
  ]);
  const key = (d) => d.createTime.toDate().toISOString() + String(d.createTime.nanoseconds).padStart(9, '0') + d.id,
    me = key(snap),
    offs = L.docs.filter((d) => d.id !== snap.id && key(d) < me).map((d) => d.data()),
    a = (((sh.data() || {}).d || {})[k] || {}).a || {};
  return offBlock({ k, kind: o.kind || '', me: o.crew, crew, a, offs });
}
export const onOffReq = onDocumentCreated('offreq/{id}', async (ev) => {
  const o = ev.data && ev.data.data();
  if (!o || o.st !== 'wait') return;
  /* 신청한 사람(Gmail)과 명단의 사람이 맞는지 확인 (남의 이름으로 신청 막기) · 다르면 본인 칸으로 고치고, 명단에 없으면 반려 */
  const crew = ((await db.doc(dataPath('cal/crew')).get()).data() || {}).list || [];
  const em = String(o.email || '').toLowerCase();
  const c = crew.find((x) => x.id === o.crew);
  if (!c || String(c.email || '').toLowerCase() !== em) {
    const mine = crewFor(crew, em, String(o.date || ''), {});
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
  /* 신청 제한 (원제님 2026-12-29): 앱도 막지만 둘이 동시에 신청하면 둘 다 들어올 수 있어요 → 먼저 저장된 신청만 남겨요 */
  const why = await blocked(ev.data, o, crew);
  if (why) {
    await ev.data.ref.update({ st: 'no', dec: 'server', decAt: Date.now(), decMemo: why });
    return;
  }
  if (!(await featOn('leave'))) return;
  const to = (await adminUids()).filter((u) => u !== o.by);
  const n = await sendTo(
    to,
    '🗓 ' + offWord(o) + ' 신청',
    (o.name || '') + ' · ' + offDay(o.date) + (o.memo ? ' · ' + o.memo : ''),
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
    '🗓 승인된 ' + offWord(o) + ' 취소',
    (o.name || '') + ' · ' + offDay(o.date) + ' · ' + offBack(o),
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
    b.st === 'ok' ? '✅ ' + offWord(b) + '가 승인됐어요' : offWord(b) + ' 신청이 반려됐어요',
    offDay(b.date) + (b.decMemo ? ' · ' + b.decMemo : ''),
    APP,
    'offd_' + ev.params.id,
  );
  logger.info('휴무 결과 알림', { n });
});
export { halfOff };
