/* 화면 검사에 쓰는 가짜 직원 · 첫 번째는 앱 주인 Gmail 이라 자동으로 관리자 */
import { OWNER } from '../../functions/owner.js';

export const ADMIN = OWNER,
  MINA = 'mina@sodam.test',
  SUA = 'sua@sodam.test',
  JUN = 'jun@sodam.test',
  MAILS = [ADMIN, MINA, SUA, JUN];
