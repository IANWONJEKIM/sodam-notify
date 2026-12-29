/* 🏖 연차·월차 계산 (원제님 2026-12-14) — 앱(캘린더·PEOPLE·관리자)이 같이 쓰는 한 곳 · 다른 모듈 안 씀 · 테스트 tests/leave.test.js
   - 설정 leave/cfg {on, t(기본 방식 ann|mon), ann(1년 기본 연차), mon(한 달 기본 월차)} · 직원마다 hr/{email}.lv {no(관리 안 함), t(방식), ann, mon(비우면 기본), adj{연도 또는 YYYY-MM: ±일}}
   - 한 사람은 연차 또는 월차 하나만 (원제님 2026-12-14) · 월차는 달이 바뀌면 그달 개수로 새로 (쌓이지 않음)
   - 연차 = 1월 1일 ~ 12월 31일 · 입사한 해는 입사한 달부터 12월까지 남은 달만큼(0.5일 단위로 내림) · 조정은 그해에 더해요
   - 월차 = 그달에만 (안 쓰면 사라짐) · 입사 전 달은 0
   - 휴무 신청 offreq.lt = ann 연차 | mon 월차 | free 무급 · 종일 1일 · 오전·오후 반차 0.5일 · Early Off 0
   - 쓴 날 = 그 기간에 승인됐거나 승인 기다리는 신청(반려는 빼요) → 모자라면 신청을 막아요 */

export const LT = { ann: '연차', mon: '월차', free: '무급' };
export const DEF = { t: 'ann', ann: 15, mon: 1 };
/* 알림·안내에 쓰는 종류 이름 (원제님 2026-12-29: 반차·Early Off 를 취소해도 '휴무 취소'로 알림이 갔어요) · 종일 = '휴무' */
const KIND = { am: '오전 반차', pm: '오후 반차', early: 'Early Off' };
export function offWord(o) {
  return (o && KIND[o.kind]) || '휴무';
}
/* 승인된 신청을 취소했을 때: 종일은 근무로, 반차·Early Off 는 원래 근무 시간으로 돌아와요 */
export function offBack(o) {
  return o && KIND[o.kind] ? '원래 근무 시간으로 돌아와요' : '근무로 돌아와요';
}

function num(v, d) {
  return v === '' || v === null || v === undefined || isNaN(+v) ? d : +v;
}
function half(x) {
  return Math.floor(x * 2 + 1e-9) / 2;
}
/* 이 사람을 관리하나요 */
export function lvOn(cfg, lv) {
  return !!(cfg && cfg.on) && !(lv && lv.no);
}
/* 이 사람의 방식: 연차(ann) | 월차(mon) */
export function lvType(cfg, lv) {
  var t = (lv && lv.t) || (cfg && cfg.t) || DEF.t;
  return t === 'mon' ? 'mon' : 'ann';
}
/* 하루 쓰는 양 */
export function lvCost(o) {
  var k = (o && o.kind) || '';
  return k === 'early' ? 0 : k === 'am' || k === 'pm' ? 0.5 : 1;
}
/* 그해 연차 (조정 포함) */
export function annQuota(cfg, lv, hire, y) {
  if (lvType(cfg, lv) !== 'ann') return 0;
  var n = num(lv && lv.ann, num(cfg && cfg.ann, DEF.ann));
  y = String(y);
  if (hire && /^\d{4}-\d{2}/.test(hire)) {
    var hy = hire.slice(0, 4);
    if (hy > y) n = 0;
    else if (hy === y) n = half((n * (13 - +hire.slice(5, 7))) / 12);
  }
  var adj = num(lv && lv.adj && lv.adj[y], 0);
  return n + adj;
}
/* 그달 월차 (ym = 'YYYY-MM') */
export function monQuota(cfg, lv, hire, ym) {
  if (lvType(cfg, lv) !== 'mon') return 0;
  var n = num(lv && lv.mon, num(cfg && cfg.mon, DEF.mon));
  if (hire && /^\d{4}-\d{2}/.test(hire) && ym < hire.slice(0, 7)) return 0;
  return n + num(lv && lv.adj && lv.adj[ym], 0);
}
/* 쓴 날: 그 사람의 lt 신청 중 날짜가 [from, to] 이고 반려 안 된 것 (except = 고치는 중인 신청 id) */
function lvUsed(offs, email, lt, from, to) {
  return (offs || [])
    .filter((o) => o.email === email && o.lt === lt && o.st !== 'no' && o.date >= from && o.date <= to)
    .reduce((s, o) => s + lvCost(o), 0);
}
/* 그날이 든 해의 연차 · 그달의 월차 */
export function lvBal(cfg, lv, hire, offs, email, day) {
  var y = day.slice(0, 4),
    ym = day.slice(0, 7),
    aq = annQuota(cfg, lv, hire, y),
    au = lvUsed(offs, email, 'ann', y + '-01-01', y + '-12-31'),
    mq = monQuota(cfg, lv, hire, ym),
    mu = lvUsed(offs, email, 'mon', ym + '-01', ym + '-31');
  return {
    ann: { y: y, q: aq, u: au, left: aq - au },
    mon: { ym: ym, q: mq, u: mu, left: mq - mu },
  };
}
/* 새로 신청할 날들(days)을 lt 로 쓸 수 있나요 → '' 이면 됨, 아니면 이유 */
export function lvCheck(cfg, lv, hire, offs, email, days, kind, lt) {
  if (!lvOn(cfg, lv)) return '';
  var c = lvCost({ kind: kind });
  if (!c || lt === 'free') return '';
  if (lt !== 'ann' && lt !== 'mon') return '연차·월차·무급 중에 선택해 주세요';
  if (lt !== lvType(cfg, lv)) return (lt === 'ann' ? '연차' : '월차') + ' 대상이 아니에요';
  var need = {};
  (days || []).forEach(function (d) {
    var key = lt === 'ann' ? d.slice(0, 4) : d.slice(0, 7);
    need[key] = (need[key] || 0) + c;
  });
  var keys = Object.keys(need).sort();
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i],
      b = lvBal(cfg, lv, hire, offs, email, lt === 'ann' ? k + '-01-01' : k + '-01'),
      left = lt === 'ann' ? b.ann.left : b.mon.left;
    if (need[k] > left + 1e-9)
      return (
        (lt === 'ann' ? k + '년 연차' : +k.slice(5) + '월 월차') +
        '가 부족해요 (남은 ' +
        Math.max(0, left) +
        '일 · 필요 ' +
        need[k] +
        '일)'
      );
  }
  return '';
}
