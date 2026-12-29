/* 🔔 업무 알림 (원제님 2026-12-03) — 정한 채널에 'SODAM STORE' 이름으로(원제님 2026-12-17, 예전 '소다미'·'🔔 업무 알림') 표 카드(card, bizrules.js)를 올려요.
   글이 올라가면 채널 알림(onChannelMsg)이 멤버 각자의 알림 설정대로 휴대폰 알림을 보내요.
   규칙(종류·글)은 bizrules.js · 설정 bizn/cfg {ch:{종류:채널id}} · 매일 11시 기록 bizn/day {last} */
import { BIZ_FEAT } from './featrules.js';
import { featOn } from './feats.js';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { dataPath } from './sheets.js';
import { seoulNow } from './wfrules.js';
import { BIZ, DAILY_AT, bizCh, weekFirst, stockAlerts, dailyText, dailyCard } from './bizrules.js';
import { vmdWeek } from './vmdweek.js';

const db = () => getFirestore();

async function cfg() {
  return bizCh(((await db().doc(dataPath('bizn/cfg')).get()).data() || {}).ch);
}
/* 한 종류 글 올리기 (채널을 안 정했거나 지운 채널이면 안 보냄) */
export async function bizPost(k, text, ch, card) {
  try {
    const cid = (ch || (await cfg()))[k];
    if (!cid || !text) return false;
    if (!(await featOn(BIZ_FEAT[k]))) return false; /* 꺼 둔 기능의 알림은 안 올려요 */
    const c = (
      await db()
        .doc('channels/' + cid)
        .get()
    ).data();
    if (!c) return false;
    await db()
      .collection('channels/' + cid + '/msgs')
      .add({
        uid: 'biz',
        bot: { n: 'SODAM STORE', k: 'biz' } /* 보내는 이름 (원제님 2026-12-17) */,
        text: String(text).slice(0, 4000) /* 휴대폰 알림·검색용 한 줄 */,
        ...(card ? { card } : {}),
        men: [],
        at: FieldValue.serverTimestamp(),
      });
    await db()
      .doc('channels/' + cid)
      .update({ last: { by: 'biz' }, lastAt: FieldValue.serverTimestamp() });
    return true;
  } catch (e) {
    logger.error('업무 알림 실패', { k, e: String(e) });
    return false;
  }
}

/* 재고 목록 (서버 buildInv 가 만든 inv/meta) */
async function invItems() {
  const m = (await db().doc(dataPath('inv/meta')).get()).data();
  if (!m) return [];
  let rows = [];
  for (let i = 0; i < (m.chunks || 0); i++) {
    const d = (
      await db()
        .doc(dataPath('inv/meta/rows/' + i))
        .get()
    ).data();
    if (d) rows = rows.concat(JSON.parse(d.j));
  }
  const cols = m.cols || [];
  return rows.map((r) => {
    const o = {};
    cols.forEach((c, i) => (o[c] = r[i]));
    return o;
  });
}

/* 1분마다 불려요: 서울 11시가 지났고 오늘 아직 안 보냈으면 한 번 */
/* 오늘 것을 이미 끝냈으면 1분마다 다시 읽지 않아요 (이 서버가 켜져 있는 동안 기억) */
let dayDone = '';
export async function runBizDaily(ms) {
  const now = seoulNow(ms);
  if (now.min < DAILY_AT || (dayDone === now.date && !process.env.FUNCTIONS_EMULATOR)) return 0;
  const ch = await cfg();
  const want = BIZ.filter((b) => /매일|매주/.test(b[1]) && ch[b[0]]).map((b) => b[0]);
  const ref = db().doc(dataPath('bizn/day'));
  const go = await db().runTransaction(async (t) => {
    const d = (await t.get(ref)).data() || {};
    if (d.last === now.date) return false;
    t.set(ref, { last: now.date, at: ms });
    return true;
  });
  dayDone = now.date;
  if (!go || !want.length) return 0;
  const d = { out: [], low: [], exp: {}, vmd: null };
  let vw = want.indexOf('vmdw') >= 0;
  if (vw) {
    const bc = (await db().doc(dataPath('board/cfg')).get()).data() || {};
    vw = weekFirst(now.date, bc.closed || [1], bc.hol || []);
  }
  let xs = null,
    items = null;
  if (vw || want.some((k) => k === 'out' || k === 'low' || k === 'exp')) {
    xs = {};
    (await db().collection(dataPath('stockx')).get()).docs.forEach((x) => (xs[x.id] = x.data()));
    items = await invItems();
  }
  if (want.some((k) => k === 'out' || k === 'low' || k === 'exp')) Object.assign(d, stockAlerts(items, xs, now.date));
  /* 계산이 실패해도 다른 알림은 그대로 */
  if (vw)
    d.vmd = await vmdWeek(items, xs, now.date).catch((e) => {
      logger.error('VMD 인사이트 실패', { e: String(e) });
      return null;
    });
  let n = 0;
  for (const k of want) if (await bizPost(k, dailyText(k, d), ch, dailyCard(k, d))) n++;
  logger.info('업무 알림(매일)', { n });
  return n;
}
