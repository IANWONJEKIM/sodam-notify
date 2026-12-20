/* 그리기 공통 (아바타·본문) · 입력창은 ui/compose.js (검수 2단계: 여기는 다른 기능 파일을 가져오지 않아요) */
import { esc, colorOf } from '../util.js';
import { rich } from './rich.js';
import { isOnline } from '../people.js';
import { nameOf, userOfEmail, sname, S } from '../state.js';

function av(uid, sm) {
  var u = S.users[uid] || {},
    n = nameOf(uid);
  return (
    '<span class="av' +
    (sm ? ' sm' : '') +
    (isOnline(uid) ? ' on' : '') +
    '" style="background:' +
    colorOf(u.email || uid) +
    '">' +
    /* 올린 사진(pic) 먼저, 없으면 구글 계정 사진 */
    ((u.pic && u.pic.u) || u.photo
      ? '<img src="' + esc((u.pic && u.pic.u) || u.photo) + '" alt="" referrerpolicy="no-referrer">'
      : esc(String(n).slice(0, 1))) +
    '</span>'
  );
}
/* 메시지 글 보여 주기: 링크 · @멘션 · 서식(굵게·목록·인용·코드…) */
function fmt(t) {
  var names = Object.keys(S.users)
    .map(nameOf)
    .filter(Boolean)
    .sort(function (a, b) {
      return b.length - a.length;
    });
  return rich(t, names);
}
function pav(e) {
  var uid = userOfEmail(e);
  return uid
    ? av(uid, 1)
    : '<span class="av sm" style="background:#8A938E">' + esc(String(sname(e)).slice(0, 1)) + '</span>';
}
/* 그룹 DM 사진: 두 사람 사진을 겹치고 인원수 */
function gav(uids) {
  /* 나간 사람이 있어 한 명만 남으면 사진 하나만 */
  return (
    '<span class="avg">' +
    av(uids[0], 1) +
    (uids.length > 1 ? av(uids[1], 1) : '') +
    '</span><span class="gn" aria-label="' +
    (uids.length + 1) +
    '명">' +
    (uids.length + 1) +
    '</span>'
  );
}
export { av, fmt, pav, gav };
