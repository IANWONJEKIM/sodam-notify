/* 🚧 꺼 둔 기능의 화면에 서 있지 않게 (원제님 2026-12-24)
   featGuard() = 다시 그리기 맨 앞(ui/render.js) — 보던 화면의 기능이 꺼졌으면 '나'로 보내요 (관리자가 끄는 순간 직원 화면도)
   actBlocked(동작) = 버튼 맨 앞(events.js) — 꺼진 기능의 버튼은 실행하지 않고 알려요
   표 = functions/featrules.js (TAB_FEATS · ACT_FEAT) */
import { S, narrow, chan } from './state.js';
import { on, tabOn } from './feat.js';
import { stopConv } from './conv.js';
import { ACT_FEAT, feat } from '../../functions/featrules.js';
import { toast } from './util.js';
import { POP } from './pop.js';
import { closeThread } from './convcore.js';

function goMe() {
  stopConv();
  S.calDay = false;
  S.view = narrow() ? null : { k: 'mine' };
  S.pane = narrow() ? 'list' : 'conv';
}
function featGuard() {
  if (!tabOn(S.tab)) {
    S.tab = 'home';
    S.pane = narrow() ? 'list' : 'conv';
  }
  var v = S.view;
  if (S.cv && !on('canvas')) closeThread(true);
  if (!v) return;
  if ((v.k === 'cal' && !on('cal')) || (v.k === 'man' && !on('manual'))) return goMe();
  if (v.k === 'wfed' && !on('wf')) {
    S.view = null;
    return;
  }
  var c = v.id && (v.k === 'c' || v.k === 'cinfo' || v.k === 'cset') ? chan(v.id) : null;
  if (!on('proj') && !POP && (v.k === 'pjs' || (c && c.kind === 'proj'))) goMe();
}
function actBlocked(a) {
  var k = ACT_FEAT[a];
  if (!k || on(k)) return false;
  toast('현재 사용하지 않는 기능이에요 · ' + feat(k).n);
  return true;
}
export { featGuard, actBlocked };
