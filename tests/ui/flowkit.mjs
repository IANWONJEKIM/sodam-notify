/* 화면 검사 동작(flows*.mjs)이 같이 쓰는 도우미 */
import { act } from './page.mjs';
import { PIN } from './site.mjs';
import { MINA, JUN } from './who.mjs';

export const tag = () => '검사' + Math.random().toString(36).slice(2, 8);
export const main = (page) => page.locator('#app .main');
/* 글이 보일 때까지 (안 보이면 멈춤) */
export const see = (page, text) => page.locator('#app').getByText(text).locator('visible=true').first().waitFor();
export const tab = (page, t) => act(page, 'tabgo', t).click();
export const side = (page, name) =>
  page.locator('#app .side .slist .si', { hasText: name }).locator('visible=true').first().click();
/* 도구 탭의 메뉴 (PC 왼쪽 목록 · 휴대폰 위 칩) */
export const menu = (page, name) =>
  page.locator('#app :is(.side .slist, .tchipbar) .si', { hasText: name }).locator('visible=true').first().click();
/* 같은 일을 PC·휴대폰 검사가 동시에 해도 서로 안 겹치게 직원을 나눠요 */
export const staff = (size) => (size === 'pc' ? MINA : JUN);

export async function admin(page, name) {
  await tab(page, 'admin');
  await page.locator('#adm-pin').locator('visible=true').pressSequentially(PIN);
  await page.waitForFunction(() => !document.querySelector('#adm-pin'));
  await menu(page, name);
}
