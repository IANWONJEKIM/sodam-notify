/* 화면 검사 ①: 탭마다 메뉴를 하나씩 열고, 그 안의 칩(보기·거르기)과 상세·양식까지 열어 봐요 */
import { look, ready, closeOver, isOpen } from './page.mjs';
import { PIN } from './site.mjs';

/* 탭마다 적어도 이만큼은 열려야 해요 (버튼 이름이 바뀌어 아무것도 안 열어 보고 통과하는 일이 없게) */
export const MIN = { home: 28, act: 1, stock: 20, vmd: 24, board: 70, admin: 24 };
const CHIPS =
  '#app .main :is(.stf,.tabs,.pjtabs,.mt,.ppchips,.seg,.top) button:is([aria-pressed="false"],[aria-selected="false"])';

/* 누르면 상세·양식·창이 열리기만 하는 버튼 (저장·삭제처럼 데이터를 바꾸는 것은 넣지 않아요 → 그건 flows.mjs 에서)
   새 화면을 만들면 여는 버튼 이름을 여기에 한 줄 */
const OPEN = (
  'thread cvopen cinfo cset convmenu prof pollnew schopen emopick cplus open pjhome calday calmode caladd gcal ' +
  'stsel onew oup ochg orej ropen rlsnew rlsopen ' +
  'ganew gaopen gatab vbrgo vgfx vpfx vbk vpbr vgedit vreqdo vuopen vropen wkopen wogo ' +
  'bcmp bfold bkset ppokrnew ppopen ppckgo ' +
  'mnopen mnedit mnnew ' +
  'atab ppwho ppevnew ppevopen ppoonew ppooopen ofaopen evnew wfnew cfold'
).split(' ');
/* 문제가 이만큼 나오면 더 보지 않고 알려요 (넓게 고장 났을 때 오래 걸리지 않게) */
const ENOUGH = 5;

export async function crawl(page, tab) {
  const bad = [],
    seen = [],
    vis = (s) => page.locator(s).locator('visible=true');
  const check = async (name) => {
    seen.push(name);
    const P = await look(page, name);
    bad.push(...P);
    if (P.length) await page.shot?.(name);
    if (await isOpen(page)) await closeOver(page);
  };
  const press = async (loc, name) => {
    try {
      await loc.click({ timeout: 4000 });
      return true;
    } catch {
      bad.push(name + ' — 누를 수 없어요');
      return false;
    }
  };
  const chips = async (where) => {
    const done = new Set();
    for (let i = 0; i < 12 && bad.length < ENOUGH; i++) {
      const L = await vis(CHIPS).evaluateAll((E) =>
        E.map((e) => [e.dataset.act, e.dataset.v || '', e.innerText.trim().slice(0, 14)]),
      );
      const x = L.find((q) => !done.has(q[0] + q[1]));
      if (!x) return;
      done.add(x[0] + x[1]);
      const name = where + ' · ' + x[2],
        sel = `#app .main button[data-act="${x[0]}"]` + (x[1] ? `[data-v="${x[1]}"]` : '');
      if (await press(vis(sel).first(), name)) await check(name);
    }
  };
  const back = async (list) => {
    for (let i = 0; i < 4 && !(await vis(list).count()); i++) {
      const b = vis('#app button.back');
      if (!(await b.count())) return;
      await b.first().click();
      await look(page, '');
    }
  };

  /* 탭으로 (관리자 탭은 처음 한 번 PIN) */
  const go = async () => {
    await vis(`[data-act="tabgo"][data-v="${tab}"]`).first().click();
    await look(page, '');
    const pin = vis('#adm-pin');
    if (!(await pin.count())) return;
    await pin.first().pressSequentially(PIN);
    await page.waitForFunction(() => !document.querySelector('#adm-pin'));
    await look(page, '');
  };
  await go();
  await check(tab);
  const tool = await page.evaluate(() => document.querySelector('.shell').classList.contains('tool')),
    list = tool && page.phone ? '#app .tchipbar .si' : '#app .side .slist .si';
  const names = await vis(list).evaluateAll((E) => E.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  /* i 번째 메뉴로 · fresh = 앱을 새로 열어서 (양식이 열린 채 남아 있을 때) */
  const enter = async (i, fresh) => {
    if (fresh) {
      await page.reload();
      await ready(page);
      await go();
    }
    if (page.phone) await back(list);
    await vis(list).nth(i).click({ timeout: 4000 });
    await look(page, '');
  };
  /* 채널끼리는 같은 화면이라 버튼마다 한 번만 (채널 '#' 와 DM 은 따로) */
  const did = new Set();
  const opens = async (i, where) => {
    const btn = (a) => vis(`#app .main [data-act="${a}"]`).first();
    const L = await vis('#app .main [data-act]').evaluateAll((E) => E.map((e) => e.dataset.act));
    for (const a of OPEN.filter((x) => L.includes(x))) {
      if (bad.length >= ENOUGH) return;
      const key = names[i][0] + a;
      if (did.has(key)) continue;
      did.add(key);
      await enter(i).catch(() => {});
      if (!(await btn(a).count())) await enter(i, true);
      const name = where + ' → ' + a;
      if (await press(btn(a), name)) await check(name);
    }
  };
  for (let i = 0; i < names.length && bad.length < ENOUGH; i++) {
    if (page.phone) await back(list);
    if (!(await vis(list).count())) await enter(i, true);
    const name = tab + ' > ' + names[i];
    /* 섹션 만들기는 작은 창 하나뿐 */
    if (/섹션 만들기/.test(names[i])) {
      if (await press(vis(list).nth(i), name)) await check(name);
      continue;
    }
    if (!(await press(vis(list).nth(i), name))) continue;
    await check(name);
    await opens(i, name);
    await enter(i, true);
    await chips(name);
  }
  if (bad.length >= ENOUGH) return { bad: [...bad, '문제가 많아 여기까지만 봤어요'], n: seen.length };
  if (seen.length < MIN[tab]) bad.push(`${tab} — 화면을 ${seen.length}개만 열었어요 (적어도 ${MIN[tab]}개여야 해요)`);
  return { bad, n: seen.length };
}
