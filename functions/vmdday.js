/* 📸 하루 배치 기록 (원제님 2026-12-23, docs/plan-vmd-simple.md) — 매일 밤 11시 50분 그날 진열 배치를 한 장 남겨요 (tick 안에서)
   vmdday/{YYYY-MM} {d{날짜: JSON {b{브랜드:[진열대 id]}, fx{진열대 id:{fl,name,kind,cats,led,eye}}}}} · 직원 읽기, 서버만 쓰기
   '어느 자리에서 며칠 동안 얼마나 팔렸나'를 세는 재료예요. 지도나 배치가 없으면 안 남겨요. 모양은 vmdmaprules.daySnap */
import { getFirestore } from 'firebase-admin/firestore';
import { dataPath } from './sheets.js';
import { seoulNow } from './wfrules.js';
import { addDay } from './calrules.js';
import { normMap, daySnap, snapDay } from './vmdmaprules.js';

let done = ''; /* 이 서버가 이미 남긴 날 (매분 다시 읽지 않게) */
export async function vmdDayDue(ms, force) {
  const now = seoulNow(ms),
    day = force ? now.date : snapDay(now.date, now.min, addDay(now.date, -1));
  if (!day || done === day) return 0;
  const db = getFirestore(),
    ref = db.doc(dataPath('vmdday/' + day.slice(0, 7))),
    cur = (await ref.get()).data();
  if (cur && cur.d && cur.d[day] && !force) return ((done = day), 0);
  const [m, p] = await db.getAll(db.doc(dataPath('vmd/map')), db.doc(dataPath('vmd/place')));
  const s = m.exists ? daySnap(normMap(m.data()), p.data() || {}) : null;
  if (s) await ref.set({ d: { [day]: JSON.stringify(s) } }, { merge: true });
  done = day;
  return s ? 1 : 0;
}
