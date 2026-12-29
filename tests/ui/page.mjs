/* 화면 검사 공용: 앱 열기 · 화면이 다 그려질 때까지 기다리기 · 잘못된 곳 찾기 */
export const URL_ = 'http://localhost:5174/app/';
export const SIZE = { pc: { width: 1280, height: 900 }, phone: { width: 375, height: 812 } };

/* who 로 로그인한 앱 화면 하나 · page.errs = 그동안 난 오류 */
export async function openApp(browser, size, who) {
  const m = size === 'phone';
  const ctx = await browser.newContext({
    viewport: SIZE[size],
    isMobile: m,
    hasTouch: m,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.phone = m;
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push(e.message));
  page.on('console', (e) => {
    /* 서버 함수·바깥 사진은 검사할 때 켜지 않아서 연결 오류가 나요 → 그것만 빼고 모두 */
    if (e.type() === 'error' && !/ERR_|Failed to load resource|net::/.test(e.text())) page.errs.push(e.text());
  });
  await page.goto(URL_);
  await page.waitForFunction(() => window.__as);
  await page.evaluate((x) => window.__as(x), who);
  await ready(page);
  return page;
}
/* 앱이 다 켜질 때까지: 채널이 뜨고, 왼쪽 목록 줄 수가 더 늘지 않아야 '준비됨' (DM 은 없는 직원도 있어요) */
export async function ready(page) {
  const rows = () => page.locator('.shell .side .si').count();
  await page.waitForFunction(() => document.querySelector('.shell .side')?.textContent.includes('매장-운영'), null, {
    timeout: 20000,
  });
  for (let n = -1, same = 0; same < 4;) {
    const now = await rows();
    same = now === n ? same + 1 : 0;
    n = now;
    await page.waitForTimeout(150);
  }
  await look(page, '');
}
/* data-act 버튼 (보이는 것 중 첫 번째) */
export function act(page, a, v) {
  return page
    .locator(`[data-act="${a}"]${v === undefined ? '' : `[data-v="${v}"]`}`)
    .locator('visible=true')
    .first();
}
/* 떠 있는 메뉴·창 */
export const isOpen = (page) =>
  page.evaluate(() => {
    const o = document.querySelector('#ov.on:not(.out)');
    return !!(o && o.innerHTML);
  });
export async function closeOver(page) {
  if (!(await isOpen(page))) return;
  await page.evaluate(() => document.querySelector('#ov .ovbg')?.click());
  await page.waitForFunction(() => !document.querySelector('#ov.on:not(.out)')?.innerHTML);
}

/* 지금 화면의 잘못된 곳을 글로 (없으면 빈 목록) */
function probe() {
  const W = innerWidth,
    out = [],
    box = document.querySelector('#app'),
    ov = document.querySelector('#ov.on:not(.out)'),
    text = box.innerText + '\n' + (ov ? ov.innerText : ''),
    bad = text.match(/undefined|NaN|\[object |\bnull\b/);
  if (text.trim().length < 20) out.push('화면이 비어 있어요');
  if (bad)
    out.push(
      '이상한 글자 ' + bad[0] + ' … ' + text.slice(Math.max(0, bad.index - 30), bad.index + 30).replace(/\s+/g, ' '),
    );
  if (/불러오는 중/.test(text)) out.push('계속 불러오는 중이에요');
  for (const e of ov ? ov.querySelectorAll('*') : [])
    if (
      e.getBoundingClientRect().left > W ||
      (e.scrollWidth > e.clientWidth + 1 &&
        getComputedStyle(e).overflowX === 'hidden' &&
        getComputedStyle(e).overflowY === 'auto')
    ) {
      out.push('창 안에서 옆이 잘려요 .' + e.className);
      break;
    }
  if (document.documentElement.scrollWidth > W + 1) out.push('화면이 옆으로 넘쳐요');
  if (document.querySelector('.gz,.gzd,.gzbot,.gzl')) out.push('넘어가는 움직임이 끝나지 않아요');
  /* 위아래로만 미는 칸 안에서 옆이 잘린 것 (옆으로 밀 수 없어서 볼 방법이 없어요) */
  for (const P of document.querySelectorAll('#app .shell *')) {
    if (P.scrollWidth <= P.clientWidth + 1 || !P.getClientRects().length) continue;
    const c = getComputedStyle(P);
    if (c.overflowX === 'hidden' && /auto|scroll/.test(c.overflowY))
      out.push(
        '옆이 잘려요 .' + String(P.className).split(' ').join('.') + ' ' + (P.scrollWidth - P.clientWidth) + 'px',
      );
  }
  /* 칸 밖으로 튀어나온 것 (옆으로 미는 칸·잘리는 칸 안은 괜찮아요) */
  for (const P of document.querySelectorAll('#app > .shell > *')) {
    if (!P.getClientRects().length) continue;
    const R = Math.min(W, P.getBoundingClientRect().right) + 2;
    for (const e of P.querySelectorAll('*')) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || r.right <= R) continue;
      let a = e.parentElement;
      while (a && a !== P.parentElement && getComputedStyle(a).overflowX === 'visible') a = a.parentElement;
      if (a && a !== P.parentElement) continue;
      out.push('칸 밖으로 넘쳐요 .' + String(e.className).split(' ').join('.') + ' ' + Math.round(r.right - R) + 'px');
      break;
    }
  }
  return out;
}
/* 화면이 멈추고 이상한 곳이 없을 때까지 최대 ms 기다려요 → 남은 문제 목록 */
export async function look(page, name, ms = 6000) {
  const end = Date.now() + ms;
  let P,
    last = '';
  do {
    await page.waitForTimeout(120);
    P = await page.evaluate(probe);
    const now = await page.evaluate(() => document.querySelector('#app').innerHTML.length + '|' + scrollY);
    if (!P.length && now === last) break;
    last = now;
  } while (Date.now() < end);
  return P.concat(page.errs.splice(0).map((e) => '오류: ' + e.slice(0, 300))).map((x) => name + ' — ' + x);
}
