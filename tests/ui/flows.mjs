/* 화면 검사 ②: 중요한 일을 실제로 눌러 보고, 그 결과가 상대방 화면에도 보이는지까지 확인해요
   run(open, size) → 문제 목록. 중간에 버튼이 없거나 글이 안 보이면 거기서 멈추고 실패로 봐요
   적는 글마다 표시(tag)를 붙여 다른 검사·다시 하기와 섞이지 않게 해요 */
import fs from 'node:fs';
import { act, look, ready } from './page.mjs';
import { PIN } from './site.mjs';
import { ADMIN, MINA, SUA, JUN } from './who.mjs';
import { putAll } from './emu.mjs';
import { oldGuide } from './seed-store.mjs';

const tag = () => '검사' + Math.random().toString(36).slice(2, 8);
const main = (page) => page.locator('#app .main');
/* 글이 보일 때까지 (안 보이면 멈춤) */
const see = (page, text) => page.locator('#app').getByText(text).locator('visible=true').first().waitFor();
const tab = (page, t) => act(page, 'tabgo', t).click();
const side = (page, name) =>
  page.locator('#app .side .slist .si', { hasText: name }).locator('visible=true').first().click();
/* 도구 탭의 메뉴 (PC 왼쪽 목록 · 휴대폰 위 칩) */
const menu = (page, name) =>
  page.locator('#app :is(.side .slist, .tchipbar) .si', { hasText: name }).locator('visible=true').first().click();
/* 같은 일을 PC·휴대폰 검사가 동시에 해도 서로 안 겹치게 직원을 나눠요 */
const staff = (size) => (size === 'pc' ? MINA : JUN);

async function admin(page, name) {
  await tab(page, 'admin');
  await page.locator('#adm-pin').locator('visible=true').pressSequentially(PIN);
  await page.waitForFunction(() => !document.querySelector('#adm-pin'));
  await menu(page, name);
}

/* 엑셀 읽기 도구는 바깥 인터넷에서 받아요 → 검사에선 쉼표로 나눈 글(csv)만 읽는 작은 것으로 바꿔요 */
async function upload(page, name, rows) {
  await page.route('https://cdn.sheetjs.com/**', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      headers: { 'access-control-allow-origin': '*' },
      body: `export const read = (s) => ({ SheetNames: ['시트'], Sheets: { 시트: s } });
        export const utils = { sheet_to_json: (s) => s.split('\\n').map((l) => l.split(',')) };`,
    }),
  );
  const pick = page.waitForEvent('filechooser');
  await act(page, 'oup').click();
  await (
    await pick
  ).setFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(rows.map((r) => r.join(',')).join('\n')) });
}
/* 엑셀 만드는 도구도 바깥에서 받아요 → 시트 이름과 원본 줄만 적어 두는 작은 것으로 바꿔요 */
async function fakeXls(page) {
  await page.route('https://cdnjs.cloudflare.com/**', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      headers: { 'access-control-allow-origin': '*' },
      body: `(() => {
        const any = () => new Proxy(function () {}, { get: (t, k) => (k in t ? t[k] : (t[k] = k === 'letter' ? 'A' : any())), set: (t, k, v) => ((t[k] = v), true), apply: () => any() });
        window.ExcelJS = { Workbook: class {
          constructor() { this.L = []; this.xlsx = { writeBuffer: async () => new TextEncoder().encode(JSON.stringify(this.L)) }; }
          addWorksheet(n) { const o = { n, rows: [] }, w = any(); this.L.push(o); w.addRow = (r) => o.rows.push(r); w.addRows = (r) => o.rows.push(...r); return w; }
        } };
      })()`,
    }),
  );
}

export const FLOWS = [
  {
    name: '메시지·답글',
    async run(open, size) {
      const [a, b] = await Promise.all([open(size, staff(size)), open('pc', SUA)]),
        t = tag();
      await Promise.all([side(a, '매장-운영'), side(b, '매장-운영')]);
      await a.locator('#ta').fill(t + ' 안녕하세요');
      await act(a, 'send', 'ta').click();
      await see(a, t + ' 안녕하세요');
      await see(b, t + ' 안녕하세요');
      /* 답글: 답글이 이미 달린 메시지의 스레드를 열어요 */
      for (const p of [a, b]) await p.locator('.trl[data-id="m3"]').locator('visible=true').click();
      await b.locator('#tta').fill(t + ' 답글이에요');
      await act(b, 'send', 'tta').click();
      await see(a, t + ' 답글이에요');
      return [...(await look(a, '보낸 뒤')), ...(await look(b, '받은 쪽'))];
    },
  },
  {
    name: '아이콘 배지',
    async run(open, size) {
      const me = staff(size),
        [a, b] = await Promise.all([open(size, me), open('pc', SUA)]),
        t = tag();
      /* 알림을 켠 아이폰인 척 · 아이콘에 보내는 숫자를 모아요 (진짜 표시는 tests/badge.test.js) */
      await a.evaluate(() => {
        window.__n = [];
        Object.defineProperty(navigator, 'userAgent', { get: () => 'iPhone', configurable: true });
        navigator.serviceWorker.getRegistration = async () => ({
          active: { postMessage: (m) => m.type === 'badge' && window.__n.push(m.n) },
        });
        localStorage.setItem('sodam.push.[DEFAULT]', 'x');
        document.dispatchEvent(new Event('visibilitychange'));
      });
      /* 다른 검사가 같은 채널에 글을 쓸 수 있어서, 채널을 먼저 읽어 두고 '이만큼 늘고 · 읽으면 돌아오는지'를 봐요 */
      const up = (n) => a.waitForFunction((x) => window.__n.at(-1) >= x, n),
        down = (n) => a.waitForFunction((x) => window.__n.at(-1) <= x, n);
      const read = async (room) => {
        await side(a, room);
        await a.locator('#ta').waitFor();
      };
      const leave = async () => {
        if (size === 'phone') await act(a, 'back').click();
        else await side(a, '마이페이지');
      };
      await read('매장-운영');
      await leave();
      await a.waitForFunction(() => window.__n.length);
      await a.waitForTimeout(2500);
      const n0 = await a.evaluate(() => window.__n.at(-1));
      for (const [from, room] of [
        ['매장-운영', '매장-운영'],
        [me === MINA ? '김민아' : '박준', '이수아'],
      ]) {
        await side(b, from);
        await b.locator('#ta').fill(t + from);
        await act(b, 'send', 'ta').click();
        await up(n0 + 1);
        await read(room);
        await see(a, t + from);
        await down(n0);
        await leave();
      }
      return look(a, '읽은 뒤');
    },
  },
  {
    name: '언급 목록',
    async run(open, size) {
      const a = await open(size, MINA),
        bad = [];
      /* 그 대화에 있는 사람만: 채널 = 모두 · 1:1 DM = 상대 한 명 */
      for (const [room, want] of [
        ['매장-운영', ['김하늘', '박준', '이수아', '전체']],
        ['김하늘', ['김하늘']],
      ]) {
        await side(a, room);
        await a.locator('#ta').pressSequentially('@');
        await a.locator('#ta-pop button').first().waitFor();
        const got = await a.locator('#ta-pop button b').allInnerTexts();
        if (got.join() !== want.join()) bad.push(room + ' 언급 목록이 달라요: ' + got.join());
        bad.push(...(await look(a, room + ' 언급 목록')));
        await a.locator('#ta').fill('');
        if (size === 'phone') await act(a, 'back').click();
      }
      return bad;
    },
  },
  {
    name: '매뉴얼 추가·검색·수정',
    async run(open, size) {
      const [a, b] = await Promise.all([open(size, ADMIN), open(size, staff(size))]),
        t = tag();
      await side(a, '매뉴얼');
      await act(a, 'mnnew').click();
      await a.locator('#mne-t').fill(t + ' 페이지');
      await a
        .locator('.mned textarea')
        .first()
        .fill(t + ' 첫 글');
      await act(a, 'mnbadd', '').click();
      const kind = a.locator('.mned select[data-mnf="k"]').nth(1);
      await kind.selectOption('ul');
      await a.locator('.mned textarea').nth(1).fill('하나\n둘');
      await act(a, 'mnsave').click();
      await see(a, t + ' 첫 글');
      /* 직원 화면: 검색해서 열면 보이고, 수정 버튼은 없어요 */
      const bad = [];
      await side(b, '매뉴얼');
      await b.locator('#mn-q').fill(t + ' 첫');
      await b.locator('.mnhit', { hasText: t }).click();
      await b
        .locator('.mnpg')
        .getByText(t + ' 첫 글')
        .waitFor();
      if ((await b.locator('.mnpg li').count()) !== 2) bad.push('목록 두 줄이 아니에요');
      if (await b.locator('[data-act="mnedit"], [data-act="mnnew"], [data-act="mnimp"]').count())
        bad.push('직원에게 수정 버튼이 보여요');
      /* 고치면 직원 화면에도 바로 */
      await act(a, 'mnedit').click();
      await a
        .locator('.mned textarea')
        .first()
        .fill(t + ' 고친 글');
      await act(a, 'mnsave').click();
      await b
        .locator('.mnpg')
        .getByText(t + ' 고친 글')
        .waitFor();
      bad.push(...(await look(a, '저장한 뒤')), ...(await look(b, '직원 화면')));
      /* 삭제는 두 번 눌러요 */
      await act(a, 'mnedit').click();
      await act(a, 'mndel').click();
      await act(a, 'mndel').click();
      await b
        .locator('.mnpg')
        .getByText(t + ' 고친 글')
        .waitFor({ state: 'detached' });
      return bad;
    },
  },
  {
    name: '사용설명서 자동 수정·직접 수정·원래 내용으로',
    async run(open, size) {
      const id = size === 'phone' ? 'app-5' : 'app-1',
        t = tag(),
        bad = [];
      await putAll({ ['manual/' + id]: oldGuide(id) });
      const [a, b] = await Promise.all([open(size, ADMIN), open(size, staff(size))]);
      for (const p of [a, b]) {
        await side(p, '매뉴얼');
        await p.locator(`.mntoc .mnrow[data-id="${id}"]`).click();
        await p.locator('.mnpg').getByText('직접 수정한 글').waitFor();
      }
      /* 새 내용 안내는 관리자에게만 */
      if (await b.locator('.mnauto').count()) bad.push('직원에게 자동 수정 안내가 보여요');
      bad.push(...(await look(a, '새 내용 안내')));
      await act(a, 'mnafresh').click();
      await act(a, 'mnafresh').click();
      await b.locator('.mnpg').getByText('직접 수정한 글').waitFor({ state: 'detached' });
      /* 다시 그리면 사진 칸이 새것으로 바뀌어서, 볼 때마다 지금 있는 것을 찾아요 */
      const shown = async (w, src) => {
        const ok = await b
          .waitForFunction((s) => {
            const e = [...document.querySelectorAll('.mnpg figure img')].find((x) => x.offsetParent);
            if (!e || !e.src.includes(s)) return false;
            e.scrollIntoView();
            return e.complete && e.naturalWidth > 0;
          }, src)
          .catch(() => null);
        if (!ok) bad.push(w + ' 사진이 안 보여요');
      };
      await shown('앱과 함께 온 설명서', '/app/manual/');
      /* 직접 수정하면 그 내용이 보이고 사진도 따로 담겨요 */
      await act(a, 'mnedit').click();
      await a
        .locator('.mned textarea')
        .first()
        .fill(t + ' 고친 글');
      bad.push(...(await look(a, '설명서 수정')));
      await act(a, 'mnsave').click();
      await b
        .locator('.mnpg')
        .getByText(t + ' 고친 글')
        .waitFor();
      await shown('직접 수정한 뒤 따로 담은', '/v0/b/');
      await act(a, 'mnedit').click();
      await act(a, 'mndel').click();
      await act(a, 'mndel').click();
      await b
        .locator('.mnpg')
        .getByText(t + ' 고친 글')
        .waitFor({ state: 'detached' });
      return bad;
    },
  },
  {
    name: '매뉴얼 링크로 이동·돌아오기·A to Z 접기',
    async run(open, size) {
      const a = await open(size, staff(size)),
        bad = [],
        row = (id) => a.locator(`.mntoc .mnrow[data-id="${id}"]`);
      await side(a, '매뉴얼');
      await row('mn4').waitFor();
      if (await row('mn5').count()) bad.push('A to Z 하위 페이지가 처음부터 펼쳐져 있어요');
      /* 화살표로 펼치고 접기 */
      const arrow = (id, on) => a.locator(`.mnfo[data-id="${id}"][aria-expanded="${on}"]`);
      await arrow('mn4', false).click();
      await row('mn5').waitFor();
      await arrow('mn4', true).click();
      await row('mn5').waitFor({ state: 'detached' });
      await row('mn4').click();
      if (size === 'phone') {
        await a.locator('.mnpg [data-id="mn5"]').waitFor();
        await act(a, 'mnback').click();
      } else {
        /* 보고 있는 대주제를 다시 누르면 접히고, 또 누르면 펼쳐요 */
        await row('mn5').waitFor();
        await row('mn4').click();
        await row('mn5').waitFor({ state: 'detached' });
        await row('mn4').click();
        await row('mn5').waitFor();
      }
      await row('mn3').click();
      await act(a, 'mngo', 'order').click();
      await a.locator('.mnpg').waitFor({ state: 'detached' });
      await a.getByText('발주 요청').first().waitFor();
      bad.push(...(await look(a, '링크로 간 화면')));
      /* 매뉴얼을 다시 열면 보던 페이지 */
      await act(a, 'tabgo', 'home').click();
      await side(a, '매뉴얼');
      await a.locator('.mnpg').getByText('에서 요청을 보내요').waitFor();
      return bad;
    },
  },
  {
    name: '휴무 신청·승인',
    async run(open, size) {
      const [a, b] = await Promise.all([open(size, staff(size)), open(size, ADMIN)]),
        t = tag();
      await side(a, '캘린더');
      /* 직원 이름 버튼은 관리자만 */
      await side(b, '캘린더');
      for (const p of [a, b]) {
        if (size !== 'pc') await act(p, 'calvis').click();
        await p.locator(size === 'pc' ? '.calme' : '.cdrawer .cvgc').waitFor();
        const n = await p.locator('[data-act="calpick"]').locator('visible=true').count();
        if (!!n !== (p === b)) return [(p === b ? '관리자' : '직원') + ' 화면의 직원 이름 버튼이 이상해요: ' + n];
        if (size !== 'pc') await p.locator('.cdrawer [data-act="calvis"]').click();
      }
      if (size !== 'pc') await b.locator('.top .back').locator('visible=true').first().click();
      await act(a, 'calmode', 'off').click();
      /* 신청 기준이 보이고, 접으면 접힌 채로 남아요 */
      const guide = a.locator('.offgb');
      await guide.getByText('오전 10:30').first().waitFor();
      await act(a, 'offguide').click();
      await guide.waitFor({ state: 'hidden' });
      await act(a, 'offguide').click();
      await guide.waitFor();
      await act(a, 'calym', '1').click(); /* 월말이어도 고를 날이 있게 다음 달에서 */
      await a.locator('#off-kind').selectOption('off');
      /* PC·휴대폰 검사가 같은 날을 고르면 겹쳐서 신청이 막혀요 → 날을 나눠요 */
      const day = a.locator('[data-act="offpick"]').nth(size === 'pc' ? 12 : 16),
        k = await day.getAttribute('data-v');
      await day.click();
      await a.locator('#off-memo').fill(t);
      await act(a, 'offsend').click();
      /* 신청하면 달력으로 돌아가서 그날 칸에 '(대기)'로 보여요 */
      const cell = a.locator(`#app .main [data-act="calday"][data-v="${k}"]`);
      await cell.getByText('(대기)').waitFor();
      await admin(b, '근무');
      const row = b.locator('.offr', { hasText: t }).locator('visible=true');
      await row.locator('[data-act="offok"]').click();
      /* 승인되면 신청한 사람 달력에서 '(대기)'가 사라지고 휴무로 남아요 */
      await cell.getByText('(대기)').waitFor({ state: 'detached' });
      await cell.getByText('휴무').first().waitFor();
      return [...(await look(a, '신청한 쪽')), ...(await look(b, '승인한 쪽'))];
    },
  },
  {
    name: '휴무 제한·관리자 등록',
    async run(open, size) {
      const [a, b] = await Promise.all([open(size, SUA), open(size, ADMIN)]);
      await side(a, '캘린더');
      await act(a, 'calmode', 'off').click();
      await act(a, 'calym', '1').click();
      const day = a.locator('[data-act="offpick"]').nth(size === 'pc' ? 22 : 24),
        k = await day.getAttribute('data-v');
      /* 근무 인원(4명)이 모자라 Early Off 는 모두 불가 · 휴무로 바꾸면 다시 신청할 수 있어요 */
      const cell = a.locator(`[data-act="offpick"][data-v="${k}"]`);
      await a.locator('#off-kind').selectOption('early');
      await cell.getByText('불가').waitFor();
      await cell.click();
      await a
        .getByText(/근무 인원이 \d명이에요/)
        .first()
        .waitFor();
      await a.locator('#off-kind').selectOption('off');
      await cell.getByText('불가').waitFor({ state: 'detached' });
      await cell.click();
      /* 고르는 사이에 관리자가 동료 휴무를 등록 → 신청하면 빠지고 '불가' */
      await admin(b, '근무');
      const add = async (who) => {
        await act(b, 'ofaopen').click();
        await b.locator('#ofa-who').selectOption({ label: who });
        await b.locator('#ofa-day').fill(k);
        await b.locator('#ofa-kind').selectOption('off');
        await act(b, 'ofasave').click();
      };
      const mate = size === 'pc' ? '박준' : '김민아';
      await add(mate);
      await b.getByText('휴무를 등록했어요').first().waitFor();
      await cell.getByText('휴무').first().waitFor();
      await act(a, 'offsend').click();
      await cell.getByText('불가').waitFor();
      const bad = await look(a, '막힌 날');
      await cell.click();
      await a.getByText(`${mate} 님 휴무와 겹쳐요`).first().waitFor();
      /* 관리자는 겹치는 날도 등록할 수 있어요 */
      await add('이수아');
      await b.getByText(`휴무를 등록했어요 · ${mate} 님 휴무와 겹쳐요`).first().waitFor();
      await a.locator(`.mc.pk-had`, { hasText: '수아' }).first().waitFor();
      return [...bad, ...(await look(b, '등록한 쪽'))];
    },
  },
  {
    name: '발주 요청·확인',
    async run(open, size) {
      const [a, b] = await Promise.all([open(size, SUA), open(size, MINA)]),
        t = tag();
      await tab(a, 'stock');
      await menu(a, '발주');
      await act(a, 'onew').click();
      await a.locator('#o-pq').fill('머그컵');
      await act(a, 'opick').click();
      await a.locator('[data-cq="0"]').fill('7');
      await a.locator('#o-memo').fill(t);
      await act(a, 'osend').click();
      await see(a, t);
      /* 발주 담당(MD 팀)이 내용 확인 → 요청한 사람 화면에도 */
      await tab(b, 'stock');
      await menu(b, '발주');
      await see(b, t);
      const card = (p) => p.locator('.ocard', { hasText: t }).locator('visible=true').first();
      await card(b).locator('[data-act="ochk"]').click();
      await card(b).locator('[data-act="ochk"][aria-pressed="true"]').waitFor();
      await card(a).getByText('내용 확인').first().waitFor();
      return [...(await look(a, '요청한 쪽')), ...(await look(b, '확인한 쪽'))];
    },
  },
  {
    /* 업체가 쓴 상품명이 우리 상품과 다를 때: 추정 확인 · 여러 상품으로 나누기 · 검색해 선택 · 신규 상품 */
    name: '발주서 상품 연결',
    async run(open, size) {
      const a = await open(size, size === 'pc' ? MINA : ADMIN),
        t = tag();
      await tab(a, 'stock');
      await menu(a, '발주');
      await upload(a, t + '.csv', [
        ['상품명', '바코드', '수량', '업체'],
        ['예시 화병', '', 3, '예시도예'],
        ['화병 (예시)', '자체 바코드', 4, '예시도예'],
        ['예시도예 2종 세트', '', 10, '예시도예'],
        ['처음 보는 ' + t, '', 5, '예시도예'],
      ]);
      const row = (x) => a.locator('.ulrow', { hasText: x }),
        on = (x, act, v) => row(x).locator(`[data-act="${act}"]` + (v ? `[data-v="${v}"]` : ''));
      await a.getByText('확인 필요 3개').waitFor();
      const bad = await look(a, '확인 전');
      await a.locator('#up-title').fill(t);
      if (!(await act(a, 'usave').isDisabled())) bad.push('확인하지 않아도 등록할 수 있어요');
      await row('화병 (예시)').getByText('이 상품이 맞나요?').waitFor();
      await on('화병 (예시)', 'ulyes').click();
      await row('화병 (예시)').getByText('연결', { exact: true }).waitFor();
      for (const [open1, q] of [
        ['ulfind', '화병'],
        ['uladd', '향꽂이'],
      ]) {
        await on('2종 세트', open1).click();
        await a.locator('#ul-q').fill(q);
        if (q === '향꽂이') bad.push(...(await look(a, '검색')));
        await on('2종 세트', 'ulpick').first().click();
      }
      await row('2종 세트').locator('[data-ulq]').nth(0).fill('6');
      await row('2종 세트').locator('[data-ulq]').nth(1).fill('4');
      await on(t, 'ulfind').click();
      await on(t, 'ulnew').click();
      await a.getByText('모두 확인했어요').waitFor();
      bad.push(...(await look(a, '확인 뒤')));
      await act(a, 'usave').click();
      /* 발주서에는 우리 상품명으로, 업체가 쓴 이름은 옆에 */
      await a.locator('[data-act="opo"]', { hasText: t }).locator('visible=true').first().click();
      const line = (x, q) =>
        a.locator('.olines li', { hasText: x }).filter({ hasText: q }).locator('visible=true').first().waitFor();
      await line('발주서 표기 · 화병 (예시)', '4개');
      await line('발주서 표기 · 예시도예 2종 세트', '6개');
      await line('예시 향꽂이', '4개');
      await line('처음 보는 ' + t, '5개');
      return [...bad, ...(await look(a, '올린 발주서'))];
    },
  },
  {
    name: '로스 등록·처리',
    async run(open, size) {
      const a = await open(size, staff(size)),
        t = tag();
      await tab(a, 'stock');
      await menu(a, '로스');
      await act(a, 'rlsnew').click();
      await a.locator('#r-pq').fill('접시');
      await act(a, 'rppick').click();
      await act(a, 'rftype1', '불량/파손').click();
      await a.locator('#rf-why').fill(t);
      await act(a, 'rfsave').click();
      await see(a, t);
      const card = a.locator('.ocard', { hasText: t }).locator('visible=true').first();
      await card.locator('[data-act="rlsstep"][data-v$="|vc"]').click();
      await card.getByText('1/4').waitFor();
      return look(a, '등록한 뒤');
    },
  },
  {
    /* PC·휴대폰이 서로 다른 구역에 등록했다가 되돌려 놔요 */
    name: '블록에 상품 등록',
    async run(open, size) {
      const [a, b] = await Promise.all([open(size, staff(size)), open(size, ADMIN)]),
        [n, bl] = size === 'pc' ? ['예시 립밤', 'c1'] : ['예시 비누', 'e2'],
        row = (t) => a.locator('.vri', { hasText: t }).locator('visible=true').first(),
        bad = [];
      const go = async (p) => {
        await tab(p, 'vmd');
        await menu(p, '플라노그램');
        await act(p, 'vgfx', 'x' + bl[0]).click();
        await act(p, 'vgbl', bl).click();
      };
      await go(a);
      await act(a, 'vropen', bl).click();
      /* 예전 기록에 이 구역으로 적힌 상품이 먼저 보여요 */
      await a.getByText('이 구역으로 기록된 상품').locator('visible=true').waitFor();
      await row(n).click();
      bad.push(...(await look(a, '상품 선택')));
      await a.locator('#vr-q').fill('예시문구');
      await act(a, 'vrall').click();
      bad.push(...(await look(a, '브랜드 검색')));
      await act(a, 'vrall').click();
      await a.locator('#vr-q').fill('');
      if ((await row(n).getAttribute('aria-pressed')) !== 'true') bad.push('검색한 뒤 선택이 풀렸어요');
      await act(a, 'vrsave').click();
      await a.locator('#vr-q').waitFor({ state: 'detached' });
      /* 다음 블록은 작업자가 골라요: 휴대폰은 정면으로 */
      if (size !== 'pc') await a.locator('.vgg.front').locator('visible=true').waitFor();
      await go(b);
      await b.locator('.vgbr.its', { hasText: n }).locator('visible=true').first().waitFor();
      /* 마지막 기록에 사진이 없어도 그 앞의 사진이 보여요 */
      if (size !== 'pc') await b.locator('.vdlog[data-v="v2p"] img').locator('visible=true').waitFor();
      bad.push(...(await look(b, '지도의 블록')));
      if (size !== 'pc') await act(a, 'vgbl', bl).click();
      await act(a, 'vropen', bl).click();
      await row(n).click();
      await act(a, 'vrsave').click();
      await b.waitForFunction((x) => ![...document.querySelectorAll('.vgbr')].some((e) => e.innerText.includes(x)), n);
      /* 미등록 상품 → 진열 안 함 → 해제 */
      for (let i = 0; i < 2 && !(await act(a, 'vuopen').count()); i++)
        await a.locator('[data-act="vgup"],[data-act="vgbl"][data-v=""]').locator('visible=true').first().click();
      await act(a, 'vuopen').click();
      const left = a.locator('.vur', { hasText: n }).locator('visible=true').first();
      await left.locator('[data-act="vuno"]').click();
      await act(a, 'vutab', 'no').click();
      bad.push(...(await look(a, '진열 안 함')));
      await left.locator('[data-act="vuyes"]').click();
      await act(a, 'vutab', 'todo').click();
      await left.waitFor();
      return bad;
    },
  },
  {
    name: '진열 이동 자동 기록',
    async run(open, size) {
      const a = await open(size, staff(size)),
        [n, from, to] = size === 'pc' ? ['예시 카라멜', 'a2', 'a4'] : ['예시 향꽂이', 'd3', 'd4'],
        bad = [];
      await tab(a, 'vmd');
      await menu(a, '플라노그램');
      await act(a, 'vgfx', 'x' + from[0]).click();
      const set = async (bl, on) => {
        await act(a, 'vgbl', bl).click();
        await act(a, 'vropen', bl).click();
        await a.locator('#vr-q').fill(n);
        const r = a.locator('.vri', { hasText: n }).locator('visible=true').first();
        if (((await r.getAttribute('aria-pressed')) === 'true') === on) bad.push(bl + '의 처음 상태가 달라요');
        await r.click();
        await act(a, 'vrsave').click();
        await a.locator('#vr-q').waitFor({ state: 'detached' });
      };
      const log = a.locator('.vdlog').filter({ hasText: '→' }).locator('visible=true');
      await set(to, true);
      await set(from, false);
      if (size !== 'pc') await act(a, 'vgbl', from).click();
      await log.first().waitFor();
      bad.push(...(await look(a, '이동 기록')));
      await log.first().click();
      await see(a, '자동 기록');
      bad.push(...(await look(a, '이동 기록 상세')));
      await act(a, 'gaback').click();
      if (size !== 'pc') await act(a, 'vgbl', '').click(); /* 정면으로 */
      /* 같은 날 되돌리면 이동이 없던 일이 돼요 */
      await set(from, true);
      await set(to, false);
      if (size !== 'pc') await act(a, 'vgbl', to).click();
      await log.first().waitFor({ state: 'detached' });
      return bad;
    },
  },
  {
    name: '갤러리 사진 추가·검색·DP 요청 완료',
    async run(open, size) {
      const [a, b] = await Promise.all([open(size, staff(size)), open(size, ADMIN)]),
        t = tag(),
        bad = [],
        photo = {
          name: 'a.png',
          mimeType: 'image/png',
          buffer: fs.readFileSync('web/public/sodam-180.png'),
        };
      /* 사진 저장소는 직원 명단을 물어보는 규칙이 에뮬레이터에서 환경을 타요 → 올라간 것처럼 답해요 (규칙은 storage.rules.test.js) */
      await a.route('**/v0/b/**', (r) =>
        r.fulfill(
          r.request().url().includes('alt=media')
            ? { contentType: 'image/png', body: photo.buffer }
            : { json: { name: 'stock/dp/a.jpg', bucket: 'x', downloadTokens: 't', contentType: 'image/jpeg' } },
        ),
      );
      const add = async () => {
        const pick = a.waitForEvent('filechooser');
        await act(a, 'gaph').click();
        await (await pick).setFiles(photo);
        await a.locator('.rphi img').locator('visible=true').first().waitFor();
      };
      await tab(a, 'vmd');
      await menu(a, '갤러리');
      await act(a, 'ganew').click();
      await add();
      await a.locator('#ga-pq').fill('예시도예 화병');
      await a.locator('[data-act="gatg"][data-n="예시 화병"]').click();
      await a.locator('#ga-pq').fill('예시비누');
      await a.locator('[data-act="gatg"][data-v="예시비누"][data-n=""]').click();
      if ((await a.locator('.gax').count()) !== 2) bad.push('선택한 브랜드·상품이 두 개가 아니에요');
      await a.locator('#ga-memo').fill(t);
      bad.push(...(await look(a, '사진 추가')));
      await act(a, 'gasave').click();
      await a.locator('#ga-memo').waitFor({ state: 'detached' });
      /* 다른 직원: 상품 이름으로 찾아서 열기 */
      await tab(b, 'vmd');
      await menu(b, '갤러리');
      await b.locator('#ga-q').fill('화병');
      await b.locator('.gat').locator('visible=true').first().waitFor();
      bad.push(...(await look(b, '검색')));
      await b.locator('.gat').locator('visible=true').first().click();
      await see(b, t);
      bad.push(...(await look(b, '사진 상세')));
      /* 예전 DP 기록의 사진도 그대로 · 최근 사진부터 */
      await act(b, 'gaback').click();
      await b.locator('#ga-q').fill('예시비누');
      await b.locator('.gat[data-v="v2p"]').waitFor();
      if ((await b.locator('.gat').first().getAttribute('data-v')) === 'v2p') bad.push('최근 사진이 먼저가 아니에요');
      /* DP 요청: 사진을 올리면 완료 */
      if (size === 'pc') {
        await menu(a, 'DP 요청');
        await act(a, 'vreqdo', 'd2').click();
        if ((await a.locator('.gax').count()) !== 1) bad.push('요청한 상품이 선택돼 있지 않아요');
        await add();
        await act(a, 'gasave').click();
        await act(a, 'vreqdo', 'd2').waitFor({ state: 'detached' });
      }
      /* 사진 없는 상품: 블록째 선택된 양식이 열려요 */
      await menu(b, '갤러리');
      await act(b, 'gatab', 'no').click();
      await b.locator('#ga-q').fill('카라멜');
      await b.locator('.gano', { hasText: '예시 카라멜' }).waitFor();
      bad.push(...(await look(b, '사진 없는 상품')));
      await act(b, 'ganob').click();
      if ((await b.locator('.gax').count()) !== 1) bad.push('사진 없는 상품이 선택돼 있지 않아요');
      await act(b, 'gaclose').click();
      /* 올린 사람만 삭제 (두 번 눌러요) */
      await menu(a, '갤러리');
      await a.locator('#ga-q').fill(t);
      await a.locator('.gat').locator('visible=true').first().click();
      await act(a, 'gadel').click();
      await act(a, 'gadel').click();
      await see(a, '일치하는 사진이 없어요');
      return bad;
    },
  },
  {
    name: '위치 평가·블록별 판매추이',
    async run(open, size) {
      const a = await open(size, staff(size)),
        bad = [],
        num = (t) => parseFloat(t.replace(/[^0-9.]/g, ''));
      await tab(a, 'vmd');
      await menu(a, '위치 분석');
      await see(a, '종합 레벨');
      await act(a, 'vpfx', 'xa').click();
      for (const u of ['w', 'm']) {
        await act(a, 'vbu', u).click();
        const all = num((await a.locator('.vbsum b').innerText()).trim()),
          L = (await a.locator('.vbq').allInnerTexts()).map(num);
        /* 줄마다 소수 한 자리로 보여서 그만큼은 달라요 */
        if (!(all > 0) || Math.abs(L.reduce((x, y) => x + y, 0) - all) > 0.05 * L.length + 0.05)
          bad.push('블록 합계가 구역 판매량과 달라요 ' + L + ' / ' + all);
      }
      /* 지금은 빈 블록도 예전 판매와 그때 상품이 남아 있어요 */
      await act(a, 'vbk', 'a3').click();
      await a.locator('.vbd', { hasText: '예시 사과칩' }).waitFor();
      return [...bad, ...(await look(a, '블록별 판매추이'))];
    },
  },
  {
    name: '동선 기록',
    async run(open, size) {
      const [a, b] = await Promise.all([open(size, staff(size)), open(size, ADMIN)]);
      for (const p of [a, b]) {
        await tab(p, 'stock');
        await menu(p, '동선 기록');
      }
      const n = size === 'pc' ? '3' : '4',
        has = (p, t) => p.locator('.wkrh', { hasText: t }).locator('visible=true').first();
      await act(a, 'wkp', n).click();
      await act(a, 'wkt', 'st').click();
      await act(a, 'wkin').click();
      const zone = (id) => act(a, 'wkz', id).click();
      await zone('xa');
      await a.locator('[data-v="xa"].wkon').waitFor();
      const bad = await look(a, '1층');
      /* 앱을 새로 열어도 쓰던 기록이 남아 있어요 */
      await a.reload();
      await ready(a);
      await tab(a, 'stock');
      await menu(a, '동선 기록');
      await act(a, 'wkgo').click();
      await a.locator('[data-v="xa"].wkon').waitFor();
      await zone('xc');
      await act(a, 'wkundo').click();
      await a.locator('[data-v="xa"].wkon').waitFor();
      await act(a, 'wkfl').click();
      await a.waitForTimeout(450); /* 층을 옮긴 직후 0.4초는 두 번 눌림으로 봐요 */
      await zone('xf');
      bad.push(...(await look(a, '2층')));
      await act(a, 'wkfl', '1').click();
      await act(a, 'wkexit').click();
      bad.push(...(await look(a, '퇴장 고르기')));
      await act(a, 'wkout', 'buy').click();
      /* 상대방 화면에도: 인원·결과·지나온 길 */
      const t = (n === '4' ? '4명 이상' : '3명') + ' · 유모차';
      await has(b, t).click();
      for (const x of ['상품 구매', 'A', '↑ 2층', 'F', '↓ 1층 · 상품 소지'])
        await b
          .locator('.wkr.on')
          .getByText(x, { exact: x.length === 1 ? false : true })
          .first()
          .waitFor();
      bad.push(...(await look(b, '보는 쪽')));
      await has(a, t).click();
      await act(a, 'wkdel').click();
      await act(a, 'wkdel').click();
      await b.waitForFunction((x) => !document.querySelector('.wkl').innerText.includes(x), t);
      /* 인터넷이 끊긴 채 끝낸 기록: 저장 대기 → 다시 연결하고 앱을 새로 열면 올라가요 */
      const t2 = t.split(' · ')[0] + ' · 반려동물';
      await a.context().setOffline(true);
      await act(a, 'wkp', n).click();
      await act(a, 'wkt', 'pet').click();
      await act(a, 'wkin').click();
      await act(a, 'wkexit').click();
      await act(a, 'wkout', 'unk').click();
      await has(a, t2).getByText('저장 대기').waitFor();
      await a.context().setOffline(false);
      await a.reload();
      await ready(a);
      await tab(a, 'stock');
      await menu(a, '동선 기록');
      await has(b, t2).waitFor();
      await has(a, t2).getByText('모름').waitFor();
      await act(a, 'wksend').waitFor({ state: 'detached' });
      return bad;
    },
  },
  {
    name: '이전 구역 연결',
    solo: true,
    async run(open) {
      const [a, b] = await Promise.all([open('phone', staff('phone')), open('pc', ADMIN)]);
      const link = async (p) => {
        await tab(p, 'stock');
        await menu(p, '동선 기록');
        await act(p, 'wogo').click();
      };
      await link(a);
      /* 예시코너 = 지금 두 곳 */
      await act(a, 'wofl', '1F').click();
      await act(a, 'woz', 'o2').click();
      for (const x of ['xb', 'xc'])
        if (!(await a.locator(`[data-v="${x}"].wkon`).count())) await act(a, 'wofx', x).click();
      const bad = await look(a, '구역 고르기');
      await act(a, 'wosave').click();
      /* 저장이 끝나면 다음 구역으로 저절로 넘어가요 */
      await a.locator('.woz[data-v="o3"][aria-pressed="true"]').waitFor();
      await act(a, 'wonone').click();
      await a.locator('.woz[data-v="o4"][aria-pressed="true"]').waitFor();
      if (!(await a.locator('[data-v="xf"].wkon').count())) await act(a, 'wofx', 'xf').click();
      await act(a, 'wosave').click();
      /* 상대방 화면: 다 연결 → 고객 분석에 이전 기록 6팀이 들어가고 나눠 계산으로 보여요 */
      await tab(b, 'stock');
      await menu(b, '동선 기록');
      await act(b, 'wogo').getByText('모두 연결했어요').waitFor();
      await act(b, 'wogo').click();
      bad.push(...(await look(b, 'PC 연결 화면')));
      await tab(b, 'board');
      await menu(b, '고객 분석');
      await act(b, 'bpre', 'all').click();
      await act(b, 'bcv', 'walk').click();
      await main(b).getByText('이전 기록 6팀이 들어 있어요').waitFor();
      await main(b).getByText('나눠 계산').first().waitFor();
      await act(b, 'bcw', 'old').click();
      await main(b).getByText('예시코너').first().waitFor();
      bad.push(...(await look(b, '이전 기록')));
      return bad;
    },
  },
  {
    name: '성과표·할인·엑셀',
    async run(open, size) {
      const bad = [];
      const a = await open(size, staff(size));
      await tab(a, 'board');
      await menu(a, '브랜드/상품');
      await act(a, 'bpre', '28').click();
      /* 성과표 세 개는 접혀 있다가 누르면 펼쳐져요 · 다시 누르면 접혀요 */
      if (await a.locator('.bfb').count()) bad.push('성과표가 처음부터 펼쳐져 있어요');
      const sumQ = () =>
        a.evaluate(() =>
          [...document.querySelectorAll('.bfb .brow > b')].reduce(
            (s, e) => s + +e.textContent.replace(/[^0-9]/g, ''),
            0,
          ),
        );
      await act(a, 'bfold', 'brand').click();
      await act(a, 'bbro').first().waitFor();
      if (await act(a, 'bbrall').count()) await act(a, 'bbrall').click();
      const qb = await sumQ();
      await act(a, 'bbro').first().click();
      await a.locator('.bfb .bptbl').waitFor();
      bad.push(...(await look(a, '브랜드 성과표')));
      await act(a, 'bfold', 'brand').click();
      await act(a, 'bfold', 'prod').click();
      await act(a, 'bpo').first().waitFor();
      while (await act(a, 'bppn').filter({ hasText: '더 보기' }).count()) await act(a, 'bppn').click();
      const qp = await sumQ();
      if (!qb || qb !== qp) bad.push('브랜드 합계와 상품 합계가 달라요: ' + qb + ' / ' + qp);
      await act(a, 'bpo').first().click();
      await a.locator('.bfb .bptbl').waitFor();
      bad.push(...(await look(a, '상품 성과표')));
      await act(a, 'bfold', 'prod').click();
      await a.waitForFunction(() => !document.querySelector('.bfb'));
      await act(a, 'bfold', 'day').click();
      await a.locator('.bdday tbody tr').first().waitFor();
      /* 칸을 더하면 줄·날짜 합계와 같아요 */
      const T = await a.evaluate(() => {
        const n = (e) => +e.textContent.replace(/,/g, '') || 0,
          rows = (q) => [...document.querySelectorAll(q)].map((r) => [...r.querySelectorAll('td')].map(n));
        return { tot: rows('.bdday .tot')[0], rows: rows('.bdday tbody tr') };
      });
      bad.push(...(await look(a, '일별 성과표')));
      T.tot.forEach((v, i) => {
        if (Math.abs(T.rows.reduce((s, r) => s + r[i], 0) - v) > T.rows.length)
          bad.push('일별 성과표 합계가 달라요 ' + i);
      });
      if (T.tot.length < 20 || !T.tot[0]) bad.push('일별 성과표에 날짜가 모자라요');
      /* 할인: 네 숫자가 맞고, 날짜별 표를 더하면 위 숫자와 같아요 */
      await menu(a, '할인');
      await a.locator('[data-sk="bdiscday"]').waitFor();
      if (await act(a, 'bdkall').count()) await act(a, 'bdkall').click();
      const D = await a.evaluate(() => {
        const n = (e) => +e.textContent.replace(/[^0-9.-]/g, '') || 0,
          rows = (q) => [...document.querySelectorAll(q)].map((r) => [...r.querySelectorAll('td')].map(n));
        return {
          top: [...document.querySelectorAll('.bmain .btile .v')].map(n),
          tot: rows('.bdisc .tot')[0],
          rows: rows('.bdisc tbody tr'),
        };
      });
      if (!D.tot[1] || D.tot[0] - D.tot[1] !== D.tot[2]) bad.push('할인 숫자가 안 맞아요: ' + D.tot.join());
      if (D.tot.join() !== [...D.top.slice(0, 3), D.tot[3]].join())
        bad.push('할인 표와 위 숫자가 달라요: ' + D.top.join());
      for (const i of [0, 1, 2])
        if (Math.abs(D.rows.reduce((s, r) => s + r[i], 0) - D.tot[i]) > D.rows.length)
          bad.push('할인 합계가 달라요 ' + i);
      bad.push(...(await look(a, '할인')));
      await fakeXls(a);
      await act(a, 'bxls').first().click();
      const get = a.waitForEvent('download');
      await act(a, 'bxgo').click();
      const L = JSON.parse(fs.readFileSync(await (await get).path(), 'utf8')),
        by = (n) => (L.find((x) => x.n === n) || { rows: [] }).rows;
      for (const n of [
        '개요',
        '매출 분석',
        '카테고리',
        '브랜드',
        '브랜드 일별 매출',
        '상품',
        '방문·전환',
        '동선',
        '할인',
        '원본_동선',
        '이츠_일별',
      ])
        if (!L.some((x) => x.n === n)) bad.push('엑셀에 시트가 없어요: ' + n);
      /* 분석 시트는 메뉴 순서대로 */
      const at = ['개요', '매출 분석', '카테고리', '브랜드', '방문·전환', '할인', '원본_일별'].map((n) =>
        L.findIndex((x) => x.n === n),
      );
      if (at.some((v, i) => i && v < at[i - 1])) bad.push('엑셀 시트 순서가 메뉴와 달라요: ' + at.join());
      const col = (n, h) =>
        by(n)
          .slice(1)
          .reduce((s, r) => s + (r[by(n)[0].indexOf(h)] || 0), 0);
      if (
        !col('원본_일별', '실 결제') ||
        Math.abs(col('원본_일별', '할인 포함 매출') - col('원본_상품', '할인 포함 매출')) > 5
      )
        bad.push('엑셀 원본의 일별 합계와 상품 합계가 달라요');
      return bad;
    },
  },
  {
    name: '정산 메일 테스트 주소',
    async run(open, size) {
      const a = await open(size, ADMIN),
        bad = [],
        sent = [];
      let re = { err: '검사용 오류' };
      await a.route('**/settleMailKey', (r) => {
        if (r.request().method() === 'POST') sent.push(r.request().postDataJSON().data);
        return r.fulfill({
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
          body: JSON.stringify({ result: re }),
        });
      });
      await admin(a, '정산');
      const val = (id) => a.locator('#sm-' + id).inputValue();
      const save = async (msg) => {
        await a.locator('#sm-pass').fill('abcdabcdabcdabcd');
        await act(a, 'smsave').click();
        await a.getByText(msg).first().waitFor();
        await a.waitForFunction(() => !document.querySelector('[data-act="smsave"]').disabled);
      };
      /* 로그인한 주소가 아닌 곳으로 보내도, 누른 뒤 입력한 주소가 그대로 보여야 해요 */
      await a.locator('#sm-test').fill('other@example.com');
      await a.locator('#sm-name').fill('다른 이름');
      await save('검사용 오류');
      if ((await val('test')) !== 'other@example.com') bad.push('실패한 뒤 테스트 주소가 바뀌었어요');
      if ((await val('name')) !== '다른 이름') bad.push('실패한 뒤 보내는 사람 이름이 바뀌었어요');
      if (await val('pass')) bad.push('비밀번호 칸이 비워지지 않았어요');
      re = { ok: true };
      await a.locator('#sm-test').fill('next@example.com');
      await save('테스트 메일을 확인해 주세요');
      if ((await val('test')) !== 'next@example.com') bad.push('보낸 뒤 테스트 주소가 바뀌었어요');
      if (sent.map((x) => x.test).join() !== 'other@example.com,next@example.com') bad.push('다른 주소로 보냈어요');
      return [...bad, ...(await look(a, '정산 메일'))];
    },
  },
  {
    name: '할 일',
    async run(open, size) {
      const a = await open(size, staff(size)),
        t = tag();
      await side(a, '마이페이지');
      await main(a).getByText('To Do List', { exact: true }).locator('visible=true').first().click();
      await a.locator('#td-new').fill(t);
      await a.locator('#td-new').press('Enter');
      const row = a.locator('.tdr', { hasText: t }).locator('visible=true');
      await row.locator('[data-act="tdck"]').click();
      await a.waitForFunction(
        (x) => ![...document.querySelectorAll('.tdr:not(.done)')].some((e) => e.innerText.includes(x)),
        t,
      );
      return look(a, '완료한 뒤');
    },
  },
  {
    name: '프로젝트 업무',
    async run(open, size) {
      const [a, b] = await Promise.all([open(size, staff(size)), open(size, ADMIN)]),
        t = tag();
      for (const p of [a, b]) {
        await side(p, '프로젝트');
        await main(p).getByText('연말 행사 준비').locator('visible=true').first().click();
      }
      /* 휴대폰은 안 읽은 대화가 있으면 대화 칸이 먼저 열려요 → 업무 칸으로 */
      if (size === 'phone') for (const p of [a, b]) await act(p, 'tab', 'task').click();
      await act(a, 'tknew').click();
      await a.locator('#tk-title').fill(t);
      await a.locator('#tk-memo').fill('검사용 내용');
      await act(a, 'tkadd').click();
      await see(a, t);
      await see(b, t);
      return [...(await look(a, '만든 쪽')), ...(await look(b, '보는 쪽'))];
    },
  },
];
