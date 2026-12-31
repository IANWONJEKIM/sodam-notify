/* 🔌 기능 켜고 끄기 규칙 한 곳 (원제님 2026-12-24) — 앱(web/src/feat.js)과 서버(fn_base.js featOn)가 같이 써요 · 테스트 tests/feat.test.js
   저장 = people/cfg.off {기능: true 끔 | false 켬} · 적혀 있지 않으면 켜짐
   ※ 켤 때도 칸을 지우지 않고 false 로 적어요 — merge 저장은 지운 칸을 남겨서, 예전에 한 번 끄면 다시 안 켜졌어요 (2026-12-23)
   need = 이 기능이 있어야 쓸 수 있는 기능. 그 기능을 끄면 같이 쉬고, 다시 켜면 예전 상태 그대로 돌아와요(딸린 기능의 값은 안 바꿔요)
   대화 · 알림 · 직원 · '나' 페이지 · 할 일은 늘 켜져 있어요 (여기에 없어요). 다른 모듈을 불러오지 않아요. */
export const FEATS = [
  { k: 'proj', g: '협업', n: '프로젝트', d: '프로젝트·업무 보드·담당 알림' },
  { k: 'canvas', g: '협업', n: '캔버스', d: '대화별 공유 문서' },
  { k: 'poll', g: '협업', n: '투표', d: '새 투표 만들기 (올린 투표는 그대로)' },
  { k: 'wf', g: '협업', n: '워크플로·웹훅', d: '자동 메시지·양식·바로가기' },
  { k: 'icn', g: '협업', n: '아이콘 배지', d: '아이폰 앱 아이콘에 확인할 알림 수' },
  { k: 'manual', g: '협업', n: '매뉴얼', d: '매장 매뉴얼·앱 사용설명서' },
  { k: 'cal', g: '근무', n: '캘린더·근무표', d: '월 달력·근무 배치·매장 일정' },
  { k: 'leave', g: '근무', n: '휴무 신청', d: '휴무·반차·Early Off 신청과 승인·연차', need: ['cal'] },
  { k: 'brk', g: '근무', n: '휴게조', d: 'A·B·C 조 자동 배정', need: ['cal'] },
  { k: 'att', g: '근무', n: '출퇴근', d: '출근·퇴근 버튼·근태', need: ['cal'] },
  { k: 'inv', g: '매장 운영', n: '상품·재고', d: '상품 목록·유통기한·재고 알림' },
  { k: 'order', g: '매장 운영', n: '발주', d: '발주 요청·발주서' },
  { k: 'rcv', g: '매장 운영', n: '입고/검수', d: '검수·작업·이슈', need: ['order'] },
  { k: 'mv', g: '매장 운영', n: '로스/이동', d: '로스·재고 이동 기록' },
  { k: 'settle', g: '매장 운영', n: '정산', d: '업체 정산·지급' },
  { k: 'vmd', g: '매장 운영', n: 'VMD', d: '진열 제안·플라노그램·갤러리' },
  { k: 'walk', g: '매장 운영', n: '고객 동선', d: 'OPS 동선 기록·VMD 체류·BOARD 고객 분석', need: ['vmd'] },
  { k: 'board', g: '성과', n: 'BOARD 매출', d: '매출·카테고리·브랜드·방문' },
  { k: 'kpi', g: '성과', n: 'KPI', d: '월 목표·달성률', need: ['board'] },
  { k: 'okr', g: '성과', n: 'OKR', d: '목표·핵심 결과' },
  { k: 'ck', g: '성과', n: '주간 체크인', d: '주간 실적 입력·알림', need: ['okr'] },
  { k: 'eval', g: '인사', n: '평가', d: '자기 평가·평가자 평가' },
  { k: 'oo', g: '인사', n: '1:1 면담', d: '의제·메모·할 일' },
  { k: 'kudo', g: '인사', n: '칭찬 카드', d: '칭찬·댓글' },
  { k: 'card', g: '인사', n: '직원 카드', d: '서류·연락처·연차' },
  { k: 'cl', g: '인사', n: '입사·퇴사 체크리스트', d: '입사·퇴사 절차 관리' },
];
const BY = {};
FEATS.forEach((f) => (BY[f.k] = f));
export function feat(k) {
  return BY[k] || null;
}
/* 스위치 자체가 켜져 있나 (이어진 기능은 안 봄) */
export function swOn(off, k) {
  return (off || {})[k] !== true;
}
/* 실제로 쓸 수 있나 = 스위치 켜짐 + 필요한 기능도 모두 켜짐 · 목록에 없는 이름은 늘 켜짐 */
export function isOn(off, k) {
  const f = BY[k];
  if (!f) return true;
  return swOn(off, k) && (f.need || []).every((n) => isOn(off, n));
}
/* 이 기능 때문에 쉬고 있는 이유 = 꺼져 있는 필요한 기능 이름들 */
export function blockedBy(off, k) {
  const f = BY[k];
  return ((f && f.need) || []).filter((n) => !isOn(off, n)).map((n) => BY[n].n);
}
/* 이 기능을 끄면 같이 쉬게 되는 기능들 (지금 쓰고 있는 것만) */
export function stopsWith(off, k) {
  return FEATS.filter((f) => f.k !== k && isOn(off, f.k) && !isOn({ ...(off || {}), [k]: true }, f.k)).map((f) => f.n);
}
/* 저장할 값: 켜기도 끄기도 늘 분명한 값으로 */
export function offPatch(k, turnOn) {
  return BY[k] ? { off: { [k]: !turnOn } } : null;
}
/* 탭 → 그 탭에 들어 있는 기능 (하나라도 켜져 있으면 탭이 보여요) */
export const TAB_FEATS = {
  stock: ['inv', 'order', 'rcv', 'mv', 'walk', 'settle'],
  vmd: ['vmd'],
  board: ['board', 'okr'],
};
export function tabOn(off, t) {
  const L = TAB_FEATS[t];
  return !L || L.some((k) => isOn(off, k));
}
/* 🔔 업무 알림 종류(bizrules BIZ) → 기능 */
export const BIZ_FEAT = {
  oreq: 'order',
  oreqx: 'order',
  oreqq: 'order',
  oreqr: 'order',
  po: 'order',
  iss: 'rcv',
  wait: 'rcv',
  work: 'rcv',
  rcv: 'rcv',
  loss: 'mv',
  dp: 'vmd',
  vmdw: 'vmd',
  exp: 'inv',
  out: 'inv',
  low: 'inv',
};
/* 버튼 동작 → 기능: 꺼진 기능의 버튼이 어딘가 남아 있거나 동시에 꺼져도 실행되지 않게 (events.js 가 맨 먼저 확인) */
export const ACT_FEAT = {
  pjhome: 'proj',
  alltkopen: 'proj',
  goproj: 'proj',
  ppkudo: 'kudo',
  gokudo: 'kudo',
  gotask: 'proj',
  cvopen: 'canvas',
  pollnew: 'poll',
  wfpick: 'wf',
  manual: 'manual',
  mnopen: 'manual',
  cal: 'cal',
  caladd: 'cal',
  calday: 'cal',
  offpick: 'leave',
  offsend: 'leave',
  ofaopen: 'leave',
  brkcyc: 'brk',
  fixset: 'brk',
  ppatpunch: 'att',
  stcart: 'order',
  onew: 'order',
  ganew: 'vmd',
  wkin: 'walk',
  wkgo: 'walk',
  rdp: 'rcv',
};
