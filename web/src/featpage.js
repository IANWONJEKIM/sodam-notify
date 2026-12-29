/* 🔌 관리자 탭 → 기능 켜고 끄기 (원제님 2026-12-24) — 목록·규칙 = functions/featrules.js · 저장 = feat.js setFeat
   한 줄 = 이름 · 짧은 설명 · 스위치. 다른 기능이 딸려 있으면 끄기 전에 무엇이 같이 쉬는지 보여 주고 한 번 더 물어요 */
import { onActs } from './acts.js';
import { esc } from './util.js';
import { render } from './redraw.js';
import { isAdmin } from './state.js';
import { FEATS } from '../../functions/featrules.js';
import { featState, setFeat } from './feat.js';

var ASK = ''; /* 끌지 묻는 중인 기능 */
function row(f) {
  var s = featState(f.k),
    rest = s.sw && !s.on; /* 스위치는 켜져 있는데 필요한 기능이 꺼져서 쉬는 중 */
  return (
    '<div class="ftr' +
    (s.on ? '' : ' off') +
    '"><span class="ftn"><b>' +
    esc(f.n) +
    '</b><small class="muted">' +
    (rest || (s.by.length && !s.sw) ? esc(s.by.join('·')) + ' 기능을 켜면 사용할 수 있어요' : esc(f.d)) +
    '</small></span><button class="ftsw' +
    (rest ? ' rest' : '') +
    '" role="switch" aria-checked="' +
    s.sw +
    '" aria-label="' +
    esc(f.n) +
    '" data-act="ftset" data-v="' +
    f.k +
    '"' +
    (s.by.length ? ' disabled' : '') +
    '><i></i></button></div>' +
    (ASK === f.k && s.sw
      ? '<div class="ftask"><span>' +
        esc(s.stops.join('·')) +
        '도 함께 중지돼요. 다시 켜면 이전 상태로 복원돼요.</span><span class="ftab"><button class="btn sm ghost" data-act="ftno">취소</button><button class="btn sm" data-act="ftyes" data-v="' +
        f.k +
        '">끄기</button></span></div>'
      : '')
  );
}
function featHTML() {
  var g = '',
    h =
      '<div class="page ftpage"><p class="small muted" style="margin:0">끈 기능은 전 직원의 메뉴·알림·숫자에서 바로 제외돼요. 기록은 그대로 남고, 다시 켜면 보여요. 대화·알림·직원·마이페이지·To Do List는 늘 켜져 있어요.</p>';
  FEATS.forEach(function (f) {
    if (f.g !== g) {
      h += (g ? '</div>' : '') + '<div class="card ftcard"><h3>' + esc(f.g) + '</h3>';
      g = f.g;
    }
    h += row(f);
  });
  return h + '</div></div>';
}
onActs('feat', 88, function (a, b, id, v) {
  if (a === 'ftset') {
    if (!isAdmin()) return true;
    var s = featState(v);
    if (s.sw && s.stops.length && ASK !== v) {
      ASK = v;
      render();
      return true;
    }
    ASK = '';
    setFeat(v, !s.sw);
    render();
    return true;
  }
  if (a === 'ftyes') {
    if (!isAdmin()) return true;
    ASK = '';
    setFeat(v, false);
    render();
    return true;
  }
  if (a === 'ftno') {
    ASK = '';
    render();
    return true;
  }
});
export { featHTML };
