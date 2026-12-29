/* 👤 OPS·VMD 가 같이 쓰는 작은 것: 사람 이름 · 발주 담당인지 · 발주 채널 표시 (order.js 에서 옮김) */
import { S, nameOf, isAdmin } from './state.js';
import { esc } from './util.js';

var CH = ['소담상회', '소담이츠', '로컬팝업', '기타 행사'];
/* 이름: 앱 계정이 없으면 옮겨 온 이름 */
function who(u, n) {
  return u && S.users[u] ? nameOf(u) : n || '알 수 없음';
}
function isOrderer() {
  return isAdmin() || !!(S.me && (S.me.teams || []).indexOf('MD') >= 0);
}
function chPill(c) {
  var i = CH.indexOf(c);
  return c ? '<span class="chp ch' + (i + 1) + '">' + esc(c) + '</span>' : '';
}

export { isOrderer, who, chPill, CH };
