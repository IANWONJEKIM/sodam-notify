/* 📸 하루 배치 기록 (원제님 2026-12-23, docs/plan-vmd-simple.md) — 매일 밤 11시 50분 그날 진열 배치를 한 장 남겨요 (tick 안에서)
   vmdday/{YYYY-MM} {d{날짜: JSON {b{브랜드:[구역 id]}, fx{구역 id:{fl,name,led,eye}}, p·z}}} (모양은 vmdmaprules.daySnap) · 직원 읽기, 서버만 쓰기
   vmdblk/{YYYY-MM} = 그날 밤 블록마다 있던 상품 (블록별 판매추이, 모양은 vmdblkrules.js)
   '어느 자리에서 며칠 동안 얼마나 팔렸나'를 세는 재료예요. 지도나 배치가 없으면 안 남겨요. 모양은 vmdmaprules.daySnap */
import { getFirestore } from 'firebase-admin/firestore';
import { dataPath } from './sheets.js';
import { seoulNow } from './wfrules.js';
import { addDay } from './calrules.js';
import { normMap, daySnap, snapDay } from './vmdmaprules.js';
import { itemsAt, liveAt, outAt } from './vmdlinkrules.js';
import { blkSnap, blkPut } from './vmdblkrules.js';
import { invItems, stockxAll, stopList } from './invread.js';

/* 지금 진열 {it, bb, place} (판매 중단 상품만 있는 곳은 뺌 · 앱 플라노그램과 같게) · logs 를 이미 읽었으면 같이 */
export async function liveNow(db, map, place, items, xs, logs) {
  const [reg, L] = await Promise.all([
    db.doc(dataPath('vmd/items')).get(),
    logs || db.collection(dataPath('dplog')).get().then(rowsOf),
  ]);
  return liveAt(itemsAt(L, place, reg.data()), map, place, stopList(items, xs));
}
export const rowsOf = (s) => s.docs.map((d) => Object.assign({}, d.data(), { id: d.id }));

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
  let s = null;
  if (m.exists) {
    const map = normMap(m.data());
    const items = await invItems(),
      xs = await stockxAll(),
      L = await liveNow(db, map, p.data() || {}, items, xs);
    s = daySnap(map, L.place, L.it, outAt(stopList(items, xs)));
    const bl = blkSnap(map, L);
    /* 구역 기록과 블록 기록을 같이 (한쪽만 남지 않게) */
    if (s) {
      const b = db.batch(),
        br = db.doc(dataPath('vmdblk/' + day.slice(0, 7)));
      b.set(ref, { d: { [day]: JSON.stringify(s) } }, { merge: true });
      if (bl) b.set(br, blkPut((await br.get()).data(), day, bl));
      await b.commit();
    }
  }
  done = day;
  return s ? 1 : 0;
}
