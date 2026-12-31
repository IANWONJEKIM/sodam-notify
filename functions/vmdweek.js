/* 🧭 이번 주 VMD 생각거리 재료 (원제님 2026-12-23) — 앱 VMD 화면과 같은 계산(vmdrules.vmdCalc)을 서버에서 한 번 (biz.js 가 매주 첫 영업일 11시에 불러요)
   읽기: 최근 120일 매출 sales · dplog(위치를 알려면 전부) · vmd/cfg·map·place · 최근 다섯 달 vmdday · 옛 상품 이름 inv/names */
import { getFirestore, FieldPath } from 'firebase-admin/firestore';
import { dataPath } from './sheets.js';
import { normName } from './sheetparse.js';
import { addDay } from './calrules.js';
import { isStop } from './invread.js';
import { liveNow, rowsOf } from './vmdday.js';
import { normMap, snapsOf } from './vmdmaprules.js';
import { vmdCalc, dayProds } from './vmdrules.js';

export async function vmdWeek(items, xs, today) {
  const db = getFirestore(),
    from = addDay(today, -120),
    after = (col, k) => db.collection(dataPath(col)).where(FieldPath.documentId(), '>=', k).get(),
    [cfg, map, place, names, sales, snaps, logs] = await Promise.all([
      ...['vmd/cfg', 'vmd/map', 'vmd/place', 'inv/names'].map(
        async (p) => (await db.doc(dataPath(p)).get()).data() || {},
      ),
      after('sales', from),
      after('vmdday', from.slice(0, 7)),
      db.collection(dataPath('dplog')).get().then(rowsOf),
    ]);
  const byId = {},
    cur = {},
    al = {};
  items.forEach((it) => (it.id && (byId[it.id] = it.n), (cur[normName(it.n)] = 1)));
  Object.keys(names.al || {}).forEach((o) => {
    const n = byId[names.al[o]];
    if (n && !cur[normName(o)]) al[normName(o)] = normName(n);
  });
  const sd = {};
  sales.docs.forEach((d) => (sd[d.id] = dayProds(d.data(), al, normName)));
  const mp = normMap(map);
  return vmdCalc({
    cfg: { ex: Object.assign({ c: [], m: [], n: [] }, cfg.ex || {}), rule: cfg.rule || {} },
    /* 판매 중단 상품은 VMD 가 안 챙겨요 (앱과 같게) */
    items: items.filter((it) => it && it.n && !isStop(xs, it)).map((it) => Object.assign({ nn: normName(it.n) }, it)),
    sd,
    logs: logs.filter((l) => l.date >= from),
    today,
    nn: normName,
    map: mp,
    place: (await liveNow(db, mp, place, items, xs, logs)).place,
    snaps: snapsOf(snaps.docs.map((d) => d.data())),
  });
}
