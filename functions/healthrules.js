/* 🩺 서버 작업 상태 (원제님 2026-12-11 검수 A3) — 다른 모듈을 쓰지 않는 계산만 (테스트 tests/health.test.js)
   sys/health {jobs:{이름:{ok 마지막 성공 ms, err 마지막 오류 글, errAt, fails 연속 실패 수, warn 알린 날}}}
   - 매분 쓰면 비싸서: 오류가 났을 때 · 오류 뒤 처음 성공했을 때 · 성공 기록이 30분 넘게 지났을 때만 써요
   - 마지막 성공이 하루(24시간) 넘게 없고 오늘 아직 안 알렸으면 관리자에게 알림 */
export const OK_EVERY = 30 * 60000;
export const WARN_AFTER = 24 * 3600e3;

export const JOB_NAMES = {
  sched: '예약 메시지',
  rem: '나중에 알려줘',
  wf: '워크플로(정해진 시각)',
  biz: '업무 알림(매일 11시)',
  vmdday: 'VMD 하루 배치 기록',
  gcal: '구글 캘린더 가져오기',
  toss: '토스 매출 대조',
  pv: '하루 요약 다시 계산',
  old: '예전 날 판매가 채우기',
  people: 'OKR 체크인 알림',
  att: '출퇴근 누락 알림',
  poll: '투표 마감',
  dayout: '일별 매출 시트 기록',
  sheets: '구글 시트 가져오기',
};

/* prev = 그 작업의 지난 기록(없으면 {}), r = {ok:true} | {ok:false, err} · day = 오늘 한국 날짜
   → {patch: 새 기록 | null(안 써도 됨), warn: 관리자에게 알릴지} */
export function healthStep(prev, r, now, day) {
  const p = prev || {};
  if (r.ok) {
    const recovered = (p.fails || 0) > 0;
    if (!recovered && p.ok && now - p.ok < OK_EVERY) return { patch: null, warn: false };
    return { patch: Object.assign({}, p, { ok: now, fails: 0 }), warn: false };
  }
  const err = String(r.err || '알 수 없는 오류').slice(0, 300);
  const next = Object.assign({}, p, { err, errAt: now, fails: (p.fails || 0) + 1 });
  /* 성공한 적이 없으면 처음 실패한 때부터 셈 */
  const since = p.ok || p.first || now;
  if (!p.ok && !p.first) next.first = now;
  const warn = now - since >= WARN_AFTER && p.warn !== day;
  if (warn) next.warn = day;
  return { patch: next, warn };
}

/* 관리자 화면 한 줄: 'ok' 정상 | 'err' 지금 실패 중 | 'old' 오래 소식 없음 */
export function healthState(j, now) {
  if (!j) return 'old';
  if ((j.fails || 0) > 0) return 'err';
  if (!j.ok || now - j.ok > 3 * OK_EVERY) return 'old';
  return 'ok';
}
