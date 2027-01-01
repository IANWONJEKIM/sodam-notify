/* 화면 검사 ②: 대화(메시지·입력창·배지·언급) — flows.mjs 가 모아서 돌려요 */
import { act, look } from './page.mjs';
import { tag, see, side, staff } from './flowkit.mjs';
import { MINA, SUA } from './who.mjs';

export const CHAT = [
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
    name: '입력창 추가 메뉴',
    /* 휴대폰: 왼쪽 버튼은 + 하나 (사진·파일·투표·예약·서식) · 이모지 버튼 없음 · PC 는 버튼이 그대로 */
    run: async (open, size) => {
      const a = await open(size, staff(size)),
        n = (x) => a.locator(`.comp [data-act="${x}"]`).locator('visible=true').count(),
        bad = [];
      await side(a, '매장-운영');
      await a.locator('#ta').waitFor();
      if (size === 'pc') {
        for (const x of ['attach', 'pollnew', 'emopick']) if (!(await n(x))) bad.push('PC 버튼이 없어요 ' + x);
        if (await n('cplus')) bad.push('PC에 + 버튼이 보여요');
        return bad;
      }
      for (const x of ['attach', 'pollnew', 'emopick']) if (await n(x)) bad.push('휴대폰에 버튼이 남았어요 ' + x);
      const t = tag();
      const pick = async (name) => {
        await act(a, 'cplus').click();
        await a.locator('#ov .sheet-list button').getByText(name, { exact: true }).click();
      };
      await a.locator('#ta').fill(t);
      for (const [name, want] of [
        ['사진', 'image/*'],
        ['파일', ''],
      ]) {
        const fc = a.waitForEvent('filechooser');
        await pick(name);
        const got = await (await fc).element().getAttribute('accept');
        if ((got || '') !== want) bad.push(name + ' 고르기가 달라요 ' + got);
      }
      await pick('투표');
      await a.locator('#pmk-q').waitFor();
      bad.push(...(await look(a, '투표')));
      await a.locator('#ov button[data-act="pmkclose"]').click();
      await a.locator('#pmk-q').waitFor({ state: 'detached' });
      await pick('예약 메시지');
      await a.locator('#tp-d').waitFor();
      await a.locator('#ov .sheet-x').click();
      await a.locator('#tp-d').waitFor({ state: 'detached' });
      await pick('서식 도구');
      await a.locator('.fbar [data-v="b"]').waitFor();
      await a.waitForFunction(() => document.activeElement?.id === 'ta');
      await pick('서식 도구 닫기');
      await a.locator('.fbar').waitFor({ state: 'hidden' });
      if ((await a.locator('#ta').inputValue()) !== t) bad.push('적던 글이 달라졌어요');
      return bad;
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
];
