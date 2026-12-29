/* 화면 검사용 가짜 데이터를 에뮬레이터에 넣어요 (있던 것은 비우고 새로)
   손으로 화면을 볼 때도 써요: npm run emu 를 켠 채로 npm run seed:ui */
import { fileURLToPath } from 'node:url';
import { clear, putAll, makeUser } from './emu.mjs';
import { MAILS } from './who.mjs';
import { people } from './seed-people.mjs';
import { store } from './seed-store.mjs';

export async function seed() {
  await clear();
  const [A, M, S, J] = await Promise.all(MAILS.map(makeUser));
  const docs = {},
    put = (path, o) => (docs[path] = o);
  people(put, { A, M, S, J });
  store(put, { A, M, S });
  return putAll(docs);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log('가짜 데이터', await seed(), '개를 넣었어요');
