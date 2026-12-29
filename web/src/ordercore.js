/* 🛒 발주의 밑바탕 (order.js 에서 나눔) — 상태 O 와 작은 도우미 */
import { toast, errMsg } from './util.js';

var O = { v: 'req', f: 'open', form: null }; /* 발주 화면 상태 */
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
function brandsOf(r) {
  var o = [];
  (r.lines || []).forEach((l) => {
    var b = l.br || l.m || '';
    if (b && o.indexOf(b) < 0) o.push(b);
  });
  return o;
}
function reqTitle(r) {
  var b = brandsOf(r);
  return b.length ? (b.length > 2 ? b.slice(0, 2).join(', ') + ' 외 ' + (b.length - 2) : b.join(', ')) : '발주 요청';
}

/* 아직 발주되지 않은 요청 */
function openReqs() {
  return (O.req || []).filter((r) => r.st === 'open' || r.st === 'checked');
}

export { O, openReqs, reqTitle, fail };
