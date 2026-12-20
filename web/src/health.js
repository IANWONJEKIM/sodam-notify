/* 🩺 서버 상태 (원제님 2026-12-11 검수 A3) — 관리자 탭 → 자동화 맨 위 한 칸
   sys/health {jobs:{이름:{ok, err, errAt, fails}}} 관리자만 읽기 · 쓰는 건 서버(index.js runJobs)
   계산은 서버와 같은 functions/healthrules.js */
import { listen, unlisten } from './listen.js';
import { S, UN, isAdmin } from './state.js';
import { dref } from './store.js';
import { esc } from './util.js';
import { render } from './redraw.js';
import { JOB_NAMES, healthState } from '../../functions/healthrules.js';

var ON = false;
function startHealth() {
  if (ON || !S.u || !isAdmin()) return;
  ON = true;
  listen(
    'adm:health',
    dref('sys/health'),
    function (d) {
      S.health = (d.exists && d.data().jobs) || {};
      if (S.tab === 'admin') render();
    },
    function () {},
  );
  UN.push(function () {
    unlisten('adm:health');
    ON = false;
    S.health = null;
  });
}
function ago(ms, now) {
  var m = Math.round((now - ms) / 60000);
  if (m < 1) return '방금';
  if (m < 60) return m + '분 전';
  if (m < 1440) return Math.round(m / 60) + '시간 전';
  return Math.round(m / 1440) + '일 전';
}
function healthHTML() {
  startHealth();
  var J = S.health;
  if (!J) return '';
  var now = Date.now(),
    bad = 0,
    rows = Object.keys(JOB_NAMES)
      .map(function (k) {
        var j = J[k],
          st = healthState(j, now);
        if (st !== 'ok') bad++;
        return (
          '<div class="hlrow"><span class="hldot hl-' +
          st +
          '"></span><span class="hlname">' +
          esc(JOB_NAMES[k]) +
          '</span><span class="small muted hlinfo">' +
          (st === 'err'
            ? '실패 ' + j.fails + '번 · ' + esc(String(j.err || '').slice(0, 80))
            : j && j.ok
              ? '성공 ' + ago(j.ok, now)
              : '아직 기록 없음') +
          '</span></div>'
        );
      })
      .join('');
  return (
    '<details class="card hlcard"><summary><b>🩺 서버 상태</b> <span class="small ' +
    (bad ? 'warnt' : 'muted') +
    '">' +
    (bad ? '확인할 작업 ' + bad + '개' : '모두 정상') +
    '</span></summary><p class="small muted" style="margin:4px 0 6px">서버가 1분·5분마다 하는 일이에요. 하루 넘게 실패하면 관리자에게 알림이 가요.</p>' +
    rows +
    '</details>'
  );
}
/* 관리자 탭 '처리할 것': 확인할 서버 작업 수 */
function healthBad() {
  startHealth();
  var J = S.health,
    now = Date.now();
  if (!J) return 0;
  /* 실패 중인 것만 (기록이 아직 없는 새 작업은 빼요) */
  return Object.keys(JOB_NAMES).filter((k) => healthState(J[k], now) === 'err').length;
}
export { healthHTML, healthBad };
