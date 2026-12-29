/* 👥 앱 안에서 계정 바꾸기 (슬랙처럼) — 한 기기에서 여러 계정을 로그인해 두고 눌러서 바꿔요
   - 계정마다 Firebase 앱 이름(칸)을 따로 써요 → 로그인이 칸마다 따로 저장돼서, 바꿀 때 다시 로그인하지 않아요
   - 지금 칸 = localStorage 'sodam_app' (firebase.js 가 시작할 때 읽음) · 바꾸면 페이지를 새로 열어요
   - 이 기기에 로그인해 둔 계정 목록 = localStorage 'sodam_accts' [{app, email, name, photo, at}] (이름·사진 보여 주기용, 비밀 없음) */
import { APP_NAME } from './firebase.js';

var KEY = 'sodam_accts';
function accounts() {
  try {
    var L = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(L) ? L.filter((a) => a && a.app && a.email) : [];
  } catch {
    return [];
  }
}
function save(L) {
  try {
    localStorage.setItem(KEY, JSON.stringify(L.slice(0, 8)));
  } catch {}
}
/* 로그인이 끝나면 지금 칸을 목록에 (같은 Gmail 이 다른 칸에 있으면 그 줄은 빼요) */
function remember(email, name, photo, uid) {
  var L = accounts().filter((a) => a.app !== APP_NAME && a.email !== email);
  L.unshift({ app: APP_NAME, email: email, uid: uid || '', name: name || email, photo: photo || '', at: Date.now() });
  save(L);
}
/* 같은 Gmail 이 이미 다른 칸에 로그인돼 있으면 그 칸 (새로 연 칸은 로그아웃하고 그쪽으로) */
function sameEmail(email) {
  return accounts().filter((a) => a.app !== APP_NAME && a.email === email)[0] || null;
}
/* 알림 링크에 받는 사람(?u=uid)이 있고, 이 기기의 다른 칸 계정이면 그 칸으로 바꿔서 열어요 */
function openFor(link) {
  var m = /[?&]u=([^&#]+)/.exec(link || '');
  if (!m) return false;
  var uid = decodeURIComponent(m[1]),
    a = accounts().filter((x) => x.uid === uid)[0];
  if (!a || a.app === APP_NAME) return false;
  try {
    localStorage.setItem('sodam_app', a.app);
  } catch {
    return false;
  }
  needPinFor(a.app);
  var i = link.indexOf('#');
  location.href = location.pathname + (i >= 0 ? link.slice(i) : '');
  setTimeout(function () {
    location.reload();
  }, 50);
  return true;
}
/* 시작할 때 주소에 ?u= 가 있으면 (알림을 눌러 새 창으로 열린 경우) */
function checkUrlUser(myUid) {
  var m = /[?&]u=([^&#]+)/.exec(location.search || '');
  if (!m) return false;
  var uid = decodeURIComponent(m[1]);
  history.replaceState(null, '', location.pathname + location.hash);
  if (uid === myUid) return false;
  return openFor('?u=' + uid + location.hash);
}
function forget(app) {
  save(accounts().filter((a) => a.app !== app));
}
function others() {
  return accounts().filter((a) => a.app !== APP_NAME);
}
/* 다른 칸으로 바꿔 들어가기 → 그 계정 PIN 을 물어요 (pin.js) */
function go(app, noPin) {
  if (!noPin) needPinFor(app);
  try {
    localStorage.setItem('sodam_app', app);
  } catch {}
  location.hash = '';
  location.reload();
}
/* 새 칸을 열어 로그인 화면으로 */
function addAccount() {
  var app = 'a' + Date.now().toString(36);
  needPinSet(app);
  go(app, true);
}
/* 지금 계정 로그아웃 → 목록에서 빼고, 다른 계정이 있으면 그 계정으로 */
function afterLogout() {
  forget(APP_NAME);
  var L = accounts();
  if (L.length) go(L[0].app);
  /* 남은 계정이 없어도 새로 열어요 (앞 사람의 검색 기록·화면 상태가 남지 않게) */ else location.reload();
}
function ss(k, v) {
  try {
    if (v === undefined) return sessionStorage.getItem(k);
    if (v === null) sessionStorage.removeItem(k);
    else sessionStorage.setItem(k, v);
  } catch {}
  return null;
}
/* 계정 바꾸기로 들어갈 때 표시 (accounts.js go) */
function needPinFor(app) {
  ss('sodam_pin_for', app);
}
/* 새 계정 추가: 구글 로그인 뒤 PIN 정하기 */
function needPinSet(app) {
  ss('sodam_pin_set', app);
}
export {
  accounts,
  remember,
  forget,
  others,
  go,
  addAccount,
  afterLogout,
  sameEmail,
  openFor,
  checkUrlUser,
  ss,
  needPinSet,
};
