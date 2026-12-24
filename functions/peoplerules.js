/* 👥 PEOPLE 서버 규칙 (2026-12-08) — 주간 체크인 알림 시각 · OKR 주기 · 그 주 월요일
   앱 people.js 와 같은 계산 · 다른 모듈을 불러오지 않아요 (CI 는 functions 패키지를 안 깔아요) */
import { isOn } from './featrules.js';
function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
/* ms → 서울 {k 'YYYY-MM-DD', dow 0~6, hm 분} */
export function seoulOf(ms) {
  const d = new Date(ms + 9 * 3600000);
  return {
    k: d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()),
    dow: d.getUTCDay(),
    hm: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}
export function wkOf(k) {
  const p = k.split('-').map(Number),
    d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}
export function cycId(k, unit) {
  const y = +k.slice(0, 4),
    m = +k.slice(5, 7);
  if (unit === 'm') return y + '-' + pad(m);
  if (unit === 'h') return y + '-H' + (m <= 6 ? 1 : 2);
  return y + '-Q' + Math.ceil(m / 3);
}
/* 지금 체크인 알림을 보낼 때인지: 정한 요일·시각부터 10분 안 · 그날 한 번(lastCk) · 체크인 기능이 꺼져 있으면 안 보냄 */
export function ckDueKey(cfg, ms) {
  cfg = cfg || {};
  if (!isOn(cfg.off, 'ck')) return '';
  const s = seoulOf(ms),
    day = cfg.ckDay == null ? 5 : +cfg.ckDay,
    t = String(cfg.ckTime || '17:00').split(':'),
    at = +t[0] * 60 + +t[1];
  if (s.dow !== day || s.hm < at || s.hm > at + 10) return '';
  if (cfg.lastCk === s.k) return '';
  return s.k;
}

/* 👏 칭찬 받는 사람 (원제님 2026-12-24 여러 명·모두): 한 명 = to · 여러 명 = tos[] (모두에게면 all: true, 보낸 때의 직원) → Gmail 목록 */
export function kudoTo(k) {
  var L = k && Array.isArray(k.tos) && k.tos.length ? k.tos : k && k.to ? [k.to] : [];
  return L.filter((e, i) => typeof e === 'string' && e && L.indexOf(e) === i);
}
/* 보낼 문서의 받는 사람 칸 · n = 보낼 수 있는 사람 수 */
export function kudoDoc(sel, n) {
  if (sel.length === 1) return { to: sel[0] };
  return Object.assign({ to: '', tos: sel.slice() }, sel.length === n ? { all: true } : {});
}
