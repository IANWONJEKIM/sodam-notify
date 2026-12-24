/* 🔌 서버에서 기능이 켜져 있는지 (목록·규칙 = featrules.js, 앱과 같음) · 저장해 두지 않고 그때그때 읽어서 켜자마자 다시 알림이 가요
   설정을 못 읽으면 켜진 것으로 봐요 (알림이 사라지지 않게) */
import { getFirestore } from 'firebase-admin/firestore';
import { dataPath } from './sheets.js';
import { isOn } from './featrules.js';
export async function featOn(k) {
  try {
    const c = (await getFirestore().doc(dataPath('people/cfg')).get()).data() || {};
    return isOn(c.off, k);
  } catch {
    return true;
  }
}
