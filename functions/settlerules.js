/* 💰 정산 (원제님 2026-12-04) — 서버(settle.js)가 쓰는 규칙만 모았어요. 다른 모듈을 쓰지 않아요(CI 는 functions 패키지를 안 깔아요).
   예전 정산 아티팩트가 읽던 시트·범위만 읽게 허락해요 (셀러관리 보드·상품 DB '상품 리스트(토스 포스 양식)'은 읽기만). 테스트 tests/settle.test.js */
import { createHash } from 'crypto';

export const SHEETS = {
  /* 상품 DB '상품 리스트(토스 포스 양식)' (읽기만) */
  '1_Gq8Vm8xY_farkQm6HNFOLUAJFLVgxynuzEXRzlSE3Y': ["'상품 리스트(토스 포스 양식)'!A1:I3000"],
  /* 셀러관리 보드 (읽기만) */
  '1xTOONXaAHew5cVgk6V5j_ABLiTWB3dbVhu60cwvEbkU': [
    "'선정244(1차)'!A1:BB600",
    "'선정156(2차)'!A1:AZ600",
    "'상품리스트'!A1:E3000",
  ],
  /* 실시간 매출(토스 포스 플러그인) */
  '1cbS8c9f7zPaRhSnNfiHI2YgbCGnWGT-ZK9W0FnsKULY': ["'주문상품'!A2:J", "'주문'!A2:I"],
};
export function sheetOk(id, range) {
  return !!(SHEETS[id] && SHEETS[id].indexOf(range) >= 0);
}

/* PIN 해시: 소금 + 숫자 4자리 */
export function pinHash(salt, pin) {
  return createHash('sha256')
    .update(String(salt) + ':' + String(pin))
    .digest('hex');
}
export function pinOk(pin) {
  return /^\d{4}$/.test(String(pin || ''));
}
/* PIN 이 맞으면 이 시간 동안 열려요 */
export const OPEN_MS = 12 * 3600e3;
/* 틀리면: 10분 안에 5번까지 */
export const TRY_MAX = 5;
export const TRY_WIN = 10 * 60e3;

/* 메일 주소 (예전 앱 mailOk 와 같은 기준) */
export function mailOk(m) {
  m = String(m || '').trim();
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(m) && !/\.c{2,}om$/i.test(m) && !/^emailid@/i.test(m);
}
/* 정산 메일 한 통 확인 → '' 또는 이유 */
export function mailCheck(a) {
  const to = (a && a.to) || [];
  if (!Array.isArray(to) || !to.length || to.length > 10) return '받는 사람을 확인해 주세요';
  if (!to.every(mailOk)) return '받는 사람 주소 형식이 맞지 않아요';
  if (!String(a.subject || '').trim() || String(a.subject).length > 300) return '제목을 확인해 주세요';
  if (String(a.body || '').length > 20000) return '본문이 너무 길어요';
  const at = a.attachments || [];
  if (!Array.isArray(at) || at.length > 3) return '첨부는 3개까지예요';
  let size = 0;
  for (const x of at) {
    if (!x || !x.filename || typeof x.content !== 'string') return '첨부 파일을 확인해 주세요';
    size += Math.ceil((x.content.length * 3) / 4);
  }
  if (size > 8 * 1024 * 1024) return '첨부 파일이 너무 커요(8MB까지)';
  return '';
}
