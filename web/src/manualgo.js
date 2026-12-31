/* 📘 매뉴얼 글 안의 [글](a:열쇠) → 그 앱 화면으로 바로 이동 (원제님 2026-12-30)
   열쇠 목록·기능 = functions/manualrules.js SCREENS (꺼 둔 기능은 링크가 아니라 글자로 보여요)
   보던 페이지는 M.back 에 두어서 매뉴얼을 다시 열면 그대로 이어서 봐요 */
import { onActs, runActs } from './acts.js';
import { S } from './state.js';
import { render } from './redraw.js';
import { stopConv } from './conv.js';
import { M } from './manualcore.js';
import { stockGo } from './stock.js';
import { orderGo } from './order.js';
import { rcvGo } from './rcv.js';
import { moveGo } from './move.js';
import { vmdGo } from './vmd.js';
import { boardGo } from './boardcore.js';

const stock = (sub, then) => () => {
  stockGo(sub);
  if (then) then();
};
const act = (a, v) => (b) => runActs(a, b, '', v);
function home(k) {
  stopConv();
  S.tab = 'home';
  S.calDay = false;
  S.view = { k: k };
  S.pane = 'conv';
}
const cal = (mode) => (b) => {
  home('cal');
  runActs('calmode', b, '', mode);
};
const TO = {
  me: act('meopen'),
  todo: act('mego', 'todo'),
  att: act('mego', 'att'),
  eval: act('mego', 'eval'),
  oo: act('mego', 'oo'),
  kudo: act('mego', 'kudo'),
  card: act('mego', 'me'),
  set: () => home('set'),
  cal: cal('month'),
  off: cal('off'),
  proj: act('pjhome'),
  stock: stock(''),
  order: stock('order'),
  po: stock('order', () => orderGo('po')),
  rcv: stock('rcv'),
  job: stock('rcv', () => rcvGo('work')),
  iss: stock('rcv', () => rcvGo('iss')),
  loss: stock('mv'),
  mv: stock('mv', () => moveGo('mv')),
  walk: stock('walk'),
  settle: stock('settle'),
  hint: () => vmdGo('todo'),
  map: () => vmdGo('map'),
  req: () => vmdGo('req'),
  log: () => vmdGo('gal') /* 갤러리 (예전 DP 기록) */,
  perf: () => vmdGo('perf'),
  res: () => vmdGo('res'),
  vset: () => vmdGo('set'),
};
['home', 'sales', 'prod', 'brand', 'traffic', 'disc', 'kpi', 'okr'].forEach((k) => (TO[k] = () => boardGo(k)));

onActs('manualgo', 81, function (a, b, id, v) {
  if (a !== 'mngo') return false;
  if (!TO[v]) return true;
  M.back = (S.view && S.view.k === 'man' && S.view.t) || '';
  TO[v](b);
  render();
  return true;
});
