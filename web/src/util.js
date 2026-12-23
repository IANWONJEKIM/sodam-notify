/* 기본 값과 작은 도구 */

var OWNER = 'wonjea47@gmail.com';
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
/* 매장 도구 화면 제목 줄: 휴대폰에선 위 메뉴 칩과 같은 제목이라 제목을 빼고 버튼만 (버튼도 없으면 줄째로) — CSS .mt
   (원제님 2026-12-23: 칩 줄 + 제목 줄이 두 겹이었음) */
function topCls(btns) {
  return 'top mt' + (btns ? '' : ' mt0');
}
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
/* 시각(ms·Firestore 시각) → ms, 없으면 0 (ms() 는 없으면 지금) */
function msOf(v) {
  return !v ? 0 : typeof v === 'number' ? v : v.toMillis ? v.toMillis() : +v || 0;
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
  /* 아래에서 살짝 올라왔다가 내려가며 사라져요 (style.css .toast.on) */
  if (t.hidden || !t.classList.contains('on')) {
    t.hidden = false;
    void t.offsetWidth;
  }
  t.classList.add('on');
  clearTimeout(tt);
  tt = setTimeout(function () {
    t.classList.remove('on');
    tt = setTimeout(function () {
      t.hidden = true;
    }, 220);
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
/* 짧은 날짜 '12/4' (요일 없이) */
function mdS(d) {
  var p = String(d || '').split('-');
  return p.length === 3 ? +p[1] + '/' + +p[2] : '';
}
/* ── 날짜·이름·금액 공용 도우미 (2026-12-10 정리: 10개 파일에 따로 복사돼 있던 것을 여기 한 곳으로) ── */
/* Date → 'YYYY-MM-DD' (기기 시각) */
function dk(d) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
/* 'YYYY-MM-DD' → Date (그날 0시) */
/* 오늘부터 그날까지 며칠 (지난날은 음수) */
function ddiff(k) {
  return Math.round((pk(k) - pk(today())) / 86400000);
}
/* 그달 마지막 날 'YYYY-MM' → 'YYYY-MM-DD' */
function mEnd(ym) {
  return dk(new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0));
}
function pk(k) {
  var p = String(k).split('-');
  return new Date(+p[0], +p[1] - 1, +p[2]);
}
function addD(k, n) {
  var d = pk(k);
  d.setDate(d.getDate() + n);
  return dk(d);
}
/* '12/4 (목)' — 날짜 글('YYYY-MM-DD…')·시각 숫자·Firestore 시각 모두 */
function md(t) {
  if (t == null || t === '') return '';
  var d =
    typeof t === 'number' || (t && t.toMillis)
      ? new Date(ms(t))
      : /^\d{4}-\d\d-\d\d/.test(String(t))
        ? pk(String(t).slice(0, 10))
        : null;
  if (!d || isNaN(d)) return '';
  return d.getMonth() + 1 + '/' + d.getDate() + ' (' + WD[d.getDay()] + ')';
}
/* 상품 이름 맞추기: 띄어쓰기·대소문자 무시 (서버 sheetparse normName 과 같음) */
function nn(s) {
  return String(s || '')
    .replace(/\s+/g, '')
    .toLowerCase();
}
/* 금액 '12,300' (빈 값은 0) */
function won(n) {
  return Math.round(+n || 0).toLocaleString('ko-KR');
}
/* 숫자로 (쉼표·원·% 가 섞인 글도) · 안 되면 0 */
function n0(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  var x = parseFloat(String(v == null ? '' : v).replace(/[,\s원%]/g, ''));
  return isFinite(x) ? x : 0;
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
  topCls,
  num,
  pad,
  ms,
  msOf,
  ddiff,
  mEnd,
  hm,
  dayKey,
  dayLabel,
  toast,
  errMsg,
  colorOf,
  today,
  md,
  mdS,
  dk,
  pk,
  addD,
  nn,
  won,
  n0,
  WD,
  OWNER,
  EMO,
  EMOM,
  ST5,
  PRI,
};
