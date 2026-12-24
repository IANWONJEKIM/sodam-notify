/* 소담상회 올인원 앱 · 서버 (Cloud Functions, 서울 지역)
   새 메시지·스레드 답글이 생기면 받을 사람을 골라 휴대폰·PC로 알림(FCM)을 보내요.
   받을 사람 규칙은 decide.js (앱과 테스트가 같이 써요).
   토큰: users/{uid}/tokens/{id} {t, at, dev} — 앱에서 '알림 켜기'를 누르면 저장돼요. */
/* 검수 3단계(2026-12-20): 이 파일은 "어떤 서버 함수가 있는지" 목록만 — 몸통은 기능별 fn_*.js · 공통은 fn_base.js
   Firebase 는 여기서 내보낸 이름으로 함수를 배포해요(이름을 바꾸면 새 함수가 돼요). */

/* 💬 대화: 메시지·답글 알림 · 반응·채널(워크플로) · 웹훅 · 투표 */
export {
  onChannelMsg,
  onDmMsg,
  onChannelReply,
  onDmReply,
  onMsgReact,
  onChannelCreated,
  onChannelJoin,
  wfRun,
  hook,
  poll,
} from './fn_chat.js';

/* ⏰ 1분마다(tick) · 에뮬레이터 바로 돌리기 */
export { tick, runDueNow } from './fn_jobs.js';

/* 📁 프로젝트 알림 */
export { onTaskComment, onProjCreated, onProjMem, onTaskWho } from './fn_proj.js';

/* 🔌 데이터 연동 */
export { dayout, pname, connInfo, connSave, connSync, apiKeySave, apiKeyDel, stockNow, syncSheets } from './fn_data.js';

/* 🏖 휴무 신청 알림 */
export { onOffReq, onOffRemoved, onOffDecided } from './fn_off.js';

/* 📦 OPS 발주·입고 알림 */
export { onOreq, onOreqUpd, onOreqDel, onPoNew, onPoUpd, onIssNew, onLossNew, onDpreqNew } from './fn_order.js';

/* 📅 캘린더 구독 주소·명단·구글 캘린더 */
export { calFeed, rosterLink, roster, gcalPull, ical } from './fn_cal.js';

/* 🟦 토스플레이스 */
export { tossHook, tossInfoGet, tossAct } from './fn_toss.js';

/* 🟦 포스 플러그인 재고 */
export { stockPush, stockPlug } from './fn_plug.js';

/* 🕘 출퇴근 */
export { attPunch, onAttFix, onAttFixDecided } from './fn_att.js';

/* 👏 칭찬 알림 */
export { onKudo } from './fn_kudo.js';

/* 🧾 정산 */
export { settlePinSet, settleUnlock, settleSheet, settleMailKey, settleMail } from './settle.js';
