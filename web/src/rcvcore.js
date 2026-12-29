/* 📥 입고의 밑바탕 (rcv.js 에서 나눔) — 상태 R · 발주서·이슈 찾기 · 진행 계산 · 카드 조각
   입고 화면 파일들은 가져오지 않아요 */
import { toast, errMsg, esc, n0, today, md } from './util.js';
import { poAll } from './order.js';
import { isOrderer, chPill } from './opswho.js';
import { pickHTML } from './invdb.js';

var R = { v: 'chk', isf: 'open' };
/* 소담이츠 발주서는 입고 후 작업이 '결제 완료'·'전달 완료' 두 개뿐 (원제님 2026-12-16)
   둘 다 하면 tasks.dp {mode 'eats'} 를 같이 넣어 입고 완료로 넘어가요 (목록·배지·업무 알림이 dp 로 봐서) */
var ETASKS = [
  ['pay', '결제 완료'],
  ['dlv', '전달 완료'],
];
function isEats(p) {
  return !!p && p.ch === '소담이츠';
}
var LHOW = ['폐기', '반송'];
/* 예전 값까지 '폐기'|'반송'|'' 로 */
function howOf(r) {
  var h = r.how || (r.type === '업체 반송' || r.type === '폐기' ? r.type : '');
  return h === '업체 반송' ? '반송' : LHOW.indexOf(h) >= 0 ? h : '';
}
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
function pos() {
  return poAll() || [];
}
function find(L, id) {
  return (L || []).filter((x) => x.id === id)[0];
}
function stat(p) {
  var L = p.lines || [],
    d = 0,
    i = 0;
  L.forEach(function (l) {
    if (l.st) d++;
    if (l.st === 'issue') i++;
  });
  return { t: L.length, d: d, i: i };
}
function tdone(p, k) {
  return !!(p.tasks && p.tasks[k]);
}
function chkPO() {
  return pos().filter((p) => p.st === 'open' || p.st === 'checking');
}
function waitPO() {
  return pos().filter((p) => p.st === 'wait');
}
function issPO() {
  return pos().filter((p) => p.st === 'issue');
}
/* 작업 = 최근 입고 완료 80개 중 DP 정리 전 (탭 숫자 badges.js 와 같은 기준) */
function workPO() {
  return pos()
    .filter((p) => p.st === 'done')
    .sort((a, b) => (b.at || 0) - (a.at || 0))
    .slice(0, 80)
    .filter((p) => !tdone(p, 'dp'));
}
function openIss() {
  return (R.iss || []).filter((x) => x.st !== 'done');
}
function canDel(p) {
  return (
    isOrderer() &&
    p.st === 'open' &&
    !p.parent &&
    !p.moreId &&
    (R.pol || p.lines || []).every((l) => !l.st && (l.got === '' || l.got == null))
  );
}
function moreOf(p) {
  return p.moreId ? find(pos(), p.moreId) : null;
}
function names(p) {
  var L = (p.lines || []).filter((l) => l.n);
  return (
    '<p class="small muted onames">' +
    L.slice(0, 4)
      .map((l) => esc(l.n) + ' ' + n0(l.q))
      .join(' · ') +
    (L.length > 4 ? ' 외 ' + (L.length - 4) : '') +
    '</p>'
  );
}
function round(p) {
  return p.round > 1 ? '<span class="pill info">' + p.round + '차</span>' : '';
}
function poCard(p, extra) {
  var s = stat(p),
    late = (p.st === 'open' || p.st === 'checking') && p.eta && p.eta < today();
  return (
    '<button class="ocard opo" data-act="ropen" data-v="' +
    p.id +
    '"><span class="ohd">' +
    chPill(p.ch) +
    round(p) +
    (extra || '') +
    (late ? '<b class="pill bad">입고 지연</b>' : '') +
    (s.i ? '<b class="pill bad">이슈 ' + s.i + '</b>' : '') +
    '<span class="otl">' +
    esc(p.title || p.vendor || '발주서') +
    '</span><span class="small muted">' +
    s.t +
    '품목 · ' +
    (p.lines || []).reduce((a, l) => a + n0(l.q), 0) +
    '개 · ' +
    (p.eta ? '입고 예정 ' + md(p.eta) : '발주 ' + md(p.date)) +
    '</span></span>' +
    names(p) +
    '</button>'
  );
}

/* 검수 상세 */
function cur() {
  var p = find(pos(), R.sel);
  if (!p) return null;
  if (!R.pol || R.polId !== p.id || (!R.dirty && R.polAt !== (p.updatedAt || p.at))) {
    R.pol = JSON.parse(JSON.stringify(p.lines || []));
    R.base = JSON.parse(JSON.stringify(p.lines || [])); /* 서버에서 받은 그대로 (내가 바꾼 줄 찾기용) */
    R.polId = p.id;
    R.polAt = p.updatedAt || p.at;
  }
  return p;
}

/* 이슈 탭: 업체 확인이 필요한 입고 + 이슈 목록 */
function decLines(p) {
  var o = [];
  (p.lines || []).forEach(function (l, i) {
    var r = !l.x && l.got !== '' && l.got != null ? Math.max(0, n0(l.q) - n0(l.got)) : 0;
    if (l.st === 'issue' || r > 0) o.push({ l: l, i: i, r: r });
  });
  return o;
}
function pickRes(q) {
  return pickHTML(q, 'rppick');
}

export {
  ETASKS,
  isEats,
  howOf,
  R,
  tdone,
  pos,
  openIss,
  chkPO,
  waitPO,
  issPO,
  workPO,
  find,
  stat,
  poCard,
  canDel,
  moreOf,
  round,
  cur,
  fail,
  decLines,
  LHOW,
  pickRes,
};
