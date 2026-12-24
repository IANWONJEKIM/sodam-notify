/* 구글 캘린더 → 앱 (원제님 2026-12-03, 선택) — 각자 구글 캘린더의 '비공개 주소(iCal)'를 붙여 넣으면
   서버가 30분마다 가져와서 그 사람만 보는 곳에 넣어요.
   gcal/{uid} {url, next, at} — 주소는 비밀이라 앱에서 아무도 못 읽어요(서버만, 규칙)
   users/{uid}/priv/gcalev {list:[{s,e,t1,t2,title}], n, at, err} — 본인만 (30일 전 ~ 180일 뒤)
   글 읽기·반복 일정은 icsparse.js */
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { gcalUrlOk, parseIcs } from './icsparse.js';
import { addDay } from './bizrules.js';
import { dataPath } from './sheets.js';

const db = () => getFirestore();
const EVERY = 30 * 60000;
const MAX = 5 * 1024 * 1024;

function seoulToday(ms) {
  return new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
}
async function fetchIcs(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'follow' });
  const h = new URL(r.url || url).hostname;
  if (!/(^|\.)google\.com$|(^|\.)googleusercontent\.com$/.test(h)) throw new Error('구글 주소가 아니에요');
  if (r.status === 404 || r.status === 403 || r.status === 401) throw new Error('주소가 맞지 않거나 바뀌었어요');
  if (!r.ok) throw new Error('구글에서 받지 못했어요 (' + r.status + ')');
  const buf = await r.arrayBuffer();
  if (buf.byteLength > MAX) throw new Error('캘린더 용량이 너무 커요');
  const text = new TextDecoder('utf-8').decode(buf);
  if (text.indexOf('BEGIN:VCALENDAR') < 0) throw new Error('캘린더 글이 아니에요');
  return text;
}
/* 한 사람 가져오기 → 결과 (실패해도 예전 목록은 남기고 err 만) */
async function pullOne(uid, url, ms) {
  const ref = db().doc('users/' + uid + '/priv/gcalev'),
    gref = db().doc(dataPath('gcal/' + uid));
  /* 가져오는 사이에 '끊기'를 눌렀으면 아무것도 남기지 않아요 */
  const still = async () => ((await gref.get()).data() || {}).url === url;
  try {
    const t = seoulToday(ms);
    const list = parseIcs(await fetchIcs(url), addDay(t, -30), addDay(t, 180));
    if (!(await still())) return { err: '연결을 해제했어요' };
    await ref.set({ list, n: list.length, at: ms, err: '' });
    return { n: list.length };
  } catch (e) {
    const err = String((e && e.message) || e).slice(0, 120);
    if (await still().catch(() => false)) await ref.set({ at: ms, err }, { merge: true });
    logger.warn('구글 캘린더 가져오기 실패', { uid, err });
    return { err };
  } finally {
    /* 문서가 있을 때만 다음 시각 (끊은 뒤 빈 문서가 다시 생기지 않게) */
    await gref.update({ next: ms + EVERY }).catch(() => {});
  }
}
/* 앱에서: save(주소 저장 + 바로 가져오기) · sync(지금 다시) · off(끊기) */
export async function gcalIn(uid, data, ms) {
  const act = String((data || {}).act || '');
  if (act === 'off') {
    await db()
      .doc('gcal/' + uid)
      .delete();
    await db()
      .doc('users/' + uid + '/priv/gcalev')
      .delete();
    return { ok: true };
  }
  if (act === 'save') {
    const url = String((data || {}).url || '').trim();
    if (!gcalUrlOk(url))
      return {
        err: "구글 캘린더의 'iCal 형식의 비공개 주소'를 붙여넣어 주세요 (https://calendar.google.com/calendar/ical/…/basic.ics)",
      };
    await db()
      .doc('gcal/' + uid)
      .set({ url, at: ms, next: ms + EVERY });
    const r = await pullOne(uid, url, ms);
    /* 처음부터 못 가져오면 주소를 남기지 않아요 (틀린 주소로 30분마다 다시 묻지 않게) */
    if (r.err) await gcalIn(uid, { act: 'off' }, ms);
    return r;
  }
  if (act === 'sync') {
    const g = (
      await db()
        .doc('gcal/' + uid)
        .get()
    ).data();
    if (!g || !g.url) return { err: '연결된 구글 캘린더가 없어요' };
    const last =
      (
        (
          await db()
            .doc('users/' + uid + '/priv/gcalev')
            .get()
        ).data() || {}
      ).at || 0;
    if (ms - last < 60000) return { err: '방금 가져왔어요. 1분 뒤에 다시 눌러 주세요' };
    return pullOne(uid, g.url, ms);
  }
  return { err: '알 수 없는 요청' };
}
/* 1분마다(tick): 30분 지난 사람 몇 명씩 */
export async function gcalDue(ms) {
  const s = await db().collection(dataPath('gcal')).where('next', '<=', ms).limit(10).get();
  let n = 0;
  for (const d of s.docs) {
    const g = d.data();
    if (g.url) {
      await pullOne(d.id, g.url, ms);
      n++;
    } else await d.ref.delete().catch(() => {});
  }
  return n;
}
