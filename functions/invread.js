/* 📦 서버에서 재고 목록 읽기 (업무 알림·VMD 하루 배치가 같이 써요) — inv/meta + rows (sheets.js buildInv 가 만든 것) · stockx 상품별 설정(판매 중단·최소 재고) */
import { getFirestore } from 'firebase-admin/firestore';
import { dataPath } from './sheets.js';
import { xid } from './opsrules.js';

const db = () => getFirestore();

export async function invItems() {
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
export async function stockxAll() {
  const xs = {};
  (await db().collection(dataPath('stockx')).get()).docs.forEach((x) => (xs[x.id] = x.data()));
  return xs;
}
/* 판매 중단인가 (앱 invdb.isStop 과 같게) */
export const isStop = (xs, it) => !!(xs[xid(it.id || 'n_' + it.n)] || {}).stop;
/* 진열 계산(vmdlinkrules.liveAt·outAt)에 넣는 모양 · out = 품절(재고를 세는 상품만) */
export const stopList = (items, xs) =>
  items
    .filter((x) => x.br && x.n)
    .map((x) => ({ br: x.br, n: x.n, id: x.id || '', stop: isStop(xs, x), out: !!x.m && !(+x.q > 0) }));
