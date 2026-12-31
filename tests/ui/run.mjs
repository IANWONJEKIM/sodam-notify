/* 🖥 화면 자동 검사 (원제님 2026-12-29) — npm run test:ui
   에뮬레이터 + 가짜 데이터로 진짜 앱을 PC·휴대폰 크기로 열어 봐요. 하나라도 이상하면 배포가 멈춰요 (.github/workflows/ui.yml → deploy.yml)
   ① 화면(screens.mjs): 오류 · 옆으로 넘침 · undefined 같은 글자 · 끝나지 않는 '불러오는 중' · 빈 화면
   ② 동작(flows.mjs): 메시지·휴무 신청·발주 요청 등 중요한 일을 실제로 눌러 보고 상대방 화면까지 확인
   일부만: UI_ONLY='board PC' npm run test:ui (이름에 그 말이 모두 든 것만 · 에뮬레이터를 켜 둔 채면 node tests/ui/run.mjs board PC)
   서버 함수(출근·투표·알림 보내기)·토스·메일은 켜지 않아서 여기선 검사하지 못해요 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { seed } from './seed.mjs';
import { makeSite, serve } from './site.mjs';
import { openApp } from './page.mjs';
import { crawl } from './screens.mjs';
import { FLOWS } from './flows.mjs';
import { ADMIN, MINA } from './who.mjs';

const want = [...process.argv.slice(2), ...(process.env.UI_ONLY || '').split(' ').filter(Boolean)],
  SHOTS = path.resolve(import.meta.dirname, '../../dist/ui-shots'),
  T0 = Date.now(),
  sec = (t) => ((Date.now() - t) / 1000).toFixed(0) + '초';
const NAME = { pc: 'PC', phone: '휴대폰' };

const jobs = [];
for (const size of ['pc', 'phone']) {
  for (const tab of ['home', 'act', 'stock', 'vmd', 'board', 'admin'])
    for (const [who, role] of [
      [ADMIN, '관리자'],
      [MINA, '직원'],
    ])
      if (tab !== 'admin' || role === '관리자')
        jobs.push({
          name: `화면 ${tab} ${NAME[size]} ${role}`,
          run: async (open) => {
            const r = await crawl(await open(size, who), tab);
            return { bad: r.bad, note: r.n + '개' };
          },
        });
  for (const f of FLOWS)
    /* 하나뿐인 문서를 고치는 동작(solo)은 서로 부딪히지 않게 한 번만 (안에서 휴대폰·PC를 같이 써요) */
    if (!f.solo || size === 'pc')
      jobs.push({
        name: `동작 ${f.name} ${NAME[size]}`,
        run: async (open) => ({ bad: await f.run(open, size), note: '' }),
      });
}

/* 한 가지 검사: 창을 열고 → 돌리고 → 닫아요. 문제가 있으면 그때 화면을 사진으로 남겨요 */
async function once(browser, job) {
  const pages = [];
  const shot = (p, n) =>
    p.screenshot({
      path: path.join(SHOTS, (job.name + '-' + n).replace(/[^가-힣a-zA-Z0-9]+/g, '_').slice(0, 80) + '.png'),
    });
  const open = async (size, who) => {
    const p = await openApp(browser, size, who);
    p.shot = (n) => shot(p, n).catch(() => {});
    pages.push(p);
    return p;
  };
  try {
    const r = await job.run(open);
    for (const p of pages) r.bad.push(...p.errs.splice(0).map((e) => '오류: ' + e.slice(0, 300)));
    return r;
  } catch (e) {
    for (let i = 0; i < pages.length; i++) await pages[i].shot('멈춘 곳' + (i + 1));
    return { bad: ['멈췄어요: ' + e.message.split('\n').slice(0, 4).join(' / ')], note: '' };
  } finally {
    for (const p of pages) await p.context().close();
  }
}

fs.rmSync(SHOTS, { recursive: true, force: true });
fs.mkdirSync(SHOTS, { recursive: true });
const [, n] = await Promise.all([makeSite(), seed()]);
const server = await serve(5174),
  browser = await chromium.launch();
console.log(`준비 ${sec(T0)} · 가짜 데이터 ${n}개`);

const list = jobs.filter((j) => want.every((w) => j.name.includes(w))),
  queue = [...list],
  fails = [];
let shaky = 0;
async function worker() {
  for (let j; (j = queue.shift());) {
    const t = Date.now();
    let r = await once(browser, j);
    /* 컴퓨터가 느려서 한 번 삐끗한 것인지 다시 봐요 → 두 번째는 괜찮으면 통과(기록은 남김) */
    if (r.bad.length) {
      const first = r.bad;
      r = await once(browser, j);
      if (!r.bad.length) {
        shaky++;
        console.log(`⚠️  ${j.name} · 다시 하니 괜찮았어요\n     처음: ${first.join('\n           ')}`);
      } else r.bad.push(...first.map((x) => '(처음) ' + x));
    }
    console.log(`${r.bad.length ? '❌' : '✅'} ${j.name} ${r.note} · ${sec(t)}`);
    if (r.bad.length) {
      console.log(r.bad.map((x) => '     ' + x).join('\n'));
      fails.push(j.name);
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
await browser.close();
server.close();
console.log(`\n검사 ${list.length}개 · 실패 ${fails.length} · 다시 해서 통과 ${shaky} · ${sec(T0)}`);
if (!list.length) console.log('그런 이름의 검사가 없어요: ' + want.join(' '));
process.exit(fails.length || !list.length ? 1 : 0);
