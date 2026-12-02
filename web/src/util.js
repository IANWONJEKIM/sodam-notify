/* 기본 값과 작은 도구 */

var OWNER = 'wonjea47@gmail.com';
var TEAMS = ['MANAGER', 'MD', 'OPERATION', 'VMD', 'PT'];
var EMO = [
    ['like', '👍'],
    ['heart', '❤️'],
    ['lol', '😂'],
    ['ok', '✅'],
    ['eyes', '👀'],
    ['pray', '🙏'],
  ],
  EMOM = {};
EMO.forEach(function (e) {
  EMOM[e[0]] = e[1];
});
var WD = ['일', '월', '화', '수', '목', '금', '토'];
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
/* 링크·사진 주소: http(s)·blob(올리는 중 미리보기) 만 (javascript: 같은 주소는 빈 값) · esc 까지 해서 돌려줘요 */
function safeUrl(u) {
  u = String(u == null ? '' : u).trim();
  return /^(https?:\/\/|blob:)/i.test(u) ? esc(u) : '';
}
/* 숫자 칸을 HTML 에 넣을 때 (문서에 글자가 들어 있어도 숫자만) */
function num(n) {
  n = +n;
  return isFinite(n) ? n : 0;
}
function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
function ms(t) {
  return t && t.toMillis ? t.toMillis() : typeof t === 'number' ? t : Date.now();
}
function hm(t) {
  var d = new Date(ms(t)),
    h = d.getHours();
  return (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + ':' + pad(d.getMinutes());
}
function dayKey(t) {
  var d = new Date(ms(t));
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
function dayLabel(t) {
  var d = new Date(ms(t)),
    n = new Date(),
    k = dayKey(t);
  if (k === dayKey(n.getTime())) return '오늘';
  n.setDate(n.getDate() - 1);
  if (k === dayKey(n.getTime())) return '어제';
  return (
    d.getMonth() +
    1 +
    '월 ' +
    d.getDate() +
    '일 (' +
    WD[d.getDay()] +
    ')' +
    (d.getFullYear() !== new Date().getFullYear() ? ' · ' + d.getFullYear() : '')
  );
}
var tt;
function toast(m) {
  var t = document.querySelector('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.textContent = m;
  t.hidden = false;
  clearTimeout(tt);
  tt = setTimeout(function () {
    t.hidden = true;
  }, 2800);
}
function errMsg(e) {
  var c = (e && e.code) || '';
  return c === 'permission-denied'
    ? '권한이 없어요'
    : c === 'unavailable'
      ? '인터넷 연결을 확인해 주세요'
      : (e && e.message) || '잠시 후 다시 해 주세요';
}
function colorOf(s) {
  var h = 0;
  s = String(s || '');
  for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  /* 새 디자인에 맞춘 차분한 색 9가지 중 하나 */
  var C = ['#3b5bdb', '#5b6cff', '#c2477a', '#2e8a6e', '#b07a2a', '#7048c8', '#1f7a99', '#a8443a', '#4a5878'];
  return C[Math.abs(h) % C.length];
}
function today() {
  return dayKey(Date.now());
}
function md(d) {
  var p = String(d || '').split('-');
  return p.length === 3 ? +p[1] + '/' + +p[2] : '';
}

/* 프로젝트 업무 상태·우선순위 (다른 파일을 부르지 않는 여기에 둬야 시작 순서 문제가 없어요) */
var ST5 = [
  ['req', '요청'],
  ['prog', '진행'],
  ['fb', '피드백'],
  ['done', '완료'],
  ['hold', '보류'],
];
var PRI = [
  ['low', '낮음'],
  ['mid', '보통'],
  ['high', '높음'],
  ['urg', '긴급'],
];
export {
  esc,
  safeUrl,
  num,
  pad,
  ms,
  hm,
  dayKey,
  dayLabel,
  toast,
  errMsg,
  colorOf,
  today,
  md,
  OWNER,
  TEAMS,
  EMO,
  EMOM,
  WD,
  ST5,
  PRI,
};
