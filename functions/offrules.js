/* 🚫 휴무 신청 제한 (원제님 2026-12-29) — 앱(휴무 신청 달력)과 서버(onOffReq)가 같이 쓰는 한 곳 · 테스트 tests/offrules.test.js
   - 휴무·연차·월차·반차끼리, Early Off 끼리는 같은 날 한 명만 (승인 대기도 겹침 · 반려·퇴사자는 안 셈)
   - Early Off 는 근무 인원이 평일 5명 · 주말·공휴일 6명 이상일 때 · 휴무(대기 포함)인 사람은 빼고, 신청하는 본인과 반차는 세요
   - 관리자가 직접 등록하는 휴무는 예외 (offadd.js) */
import { dayIds, twins } from './calrules.js';
import { offWord } from './leaverules.js';
import { HOLI } from './holidays.js';

export const EARLY_MIN = { wd: 5, we: 6 };
const isEarly = (o) => o.kind === 'early';
const isHalf = (o) => o.kind === 'am' || o.kind === 'pm';

export function weDay(k) {
  const p = k.split('-').map(Number),
    d = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
  return d === 0 || d === 6 || !!HOLI[k];
}
/* 그날 다른 사람의 같은 묶음 신청 (없으면 null)
   d = {k 날짜, kind, me 내 crewId, crew 근무 명단, a 그날 배치, offs 휴무 신청들} */
export function offClash(d) {
  const mine = twins(d.crew, d.me),
    gone = (id) => d.crew.some((c) => c.id === id && c.gone && c.gone <= d.k);
  return (
    d.offs.filter(
      (o) => o.date === d.k && o.st !== 'no' && isEarly(o) === isEarly(d) && mine.indexOf(o.crew) < 0 && !gone(o.crew),
    )[0] || null
  );
}
/* 그날 근무 인원 (같은 Gmail 은 한 명) */
export function workN(d) {
  const off = d.offs.filter((o) => o.date === d.k && o.st !== 'no' && !isEarly(o) && !isHalf(o)).map((o) => o.crew);
  return new Set(dayIds(d.crew, d.a, off, d.k).map((id) => twins(d.crew, id)[0])).size;
}
/* 신청할 수 있으면 '' · 아니면 이유 */
export function offBlock(d) {
  const x = offClash(d);
  if (x) return (x.name || '동료') + ' 님 ' + offWord(x) + (x.st === 'wait' ? '(승인 대기)' : '') + '와 겹쳐요';
  if (!isEarly(d)) return '';
  const n = workN(d),
    we = weDay(d.k),
    min = we ? EARLY_MIN.we : EARLY_MIN.wd;
  if (!n) return '근무 배치가 없어 Early Off를 신청할 수 없어요';
  return n < min ? '근무 인원이 ' + n + '명이에요 (' + (we ? '주말·공휴일' : '평일') + ' ' + min + '명 이상 가능)' : '';
}
