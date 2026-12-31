/* 🧱 위치 분석 → 구역 상세의 판매추이 (원제님 2026-12-31): 구역 합계 막대 + 블록마다 한 줄, 누르면 그동안 진열한 상품 — 계산·기록 모양 functions/vmdblkrules.js
   상태 V.blk = 기록(처음 구역을 펼칠 때부터 구독) · V.bu 'w' 주 | 'm' 월 · V.bk = 펼친 블록 */
import { V, chips, vSales, cfg, live } from './vmdcore.js';
import { listen, listening } from './listen.js';
import { onActs } from './acts.js';
import { dcol } from './store.js';
import { firebase } from './firebase.js';
import { render } from './redraw.js';
import { play } from './motion.js';
import { esc, nn, addD, today, mdS } from './util.js';
import { ic } from './ui/icons.js';
import { invItems, invVer } from './invdb.js';
import { mapData } from './vmdmap.js';
import { salesVer } from './salesdb.js';
import { allBlocks } from '../../functions/vmdmaprules.js';
import { blkRead, blkTrend, blkBars } from '../../functions/vmdblkrules.js';

var T = { k: '', o: null },
  VER = 0;
function need() {
  if (listening('vmd:vmdblk')) return;
  listen(
    'vmd:vmdblk',
    dcol('vmdblk').where(firebase.firestore.FieldPath.documentId(), '>=', addD(today(), -120).slice(0, 7)),
    function (s) {
      V.blk = blkRead(s.docs.map((d) => d.data()));
      VER++;
      render();
    },
    function () {},
  );
}
/* 불러오는 중이면 null */
function trend() {
  need();
  var sd = V.blk && vSales(),
    k = [VER, salesVer(), invVer(), today(), JSON.stringify(cfg().ex)].join('|');
  if (!sd) return null;
  if (T.k === k) return T.o;
  var ex = cfg().ex,
    items = (invItems() || []).map((x) => ({ id: x.id, nn: nn(x.n), br: x.br, c: x.c })),
    off = {};
  items.forEach(function (x) {
    if (ex.m.indexOf(x.br) >= 0 || ex.c.indexOf(x.c) >= 0) off[x.nn] = 1;
  });
  ex.n.forEach((x) => (off[nn(x)] = 1));
  T = { k: k, o: blkTrend({ rec: V.blk, sd: sd, items: items, skip: (x) => off[x], today: today(), nn: nn }) };
  return T.o;
}
/* 소수는 여러 곳에 나눠 센 것 */
function q1(v) {
  return String(Math.round(v * 10) / 10);
}
function sum(L) {
  return L.reduce((a, x) => a + x.q, 0);
}
function lbOf(k) {
  return k.length === 7 ? +k.slice(5) + '월' : mdS(k);
}
function bars(L, top, big) {
  return (
    '<span class="vbk' +
    (big ? ' big' : '') +
    '" aria-hidden="' +
    !big +
    '">' +
    L.map(
      (x) =>
        '<span>' +
        (big ? '<small>' + (x.q ? q1(x.q) : '') + '</small>' : '') +
        '<i style="height:' +
        (x.q > 0 ? Math.max(6, Math.round(((big ? 66 : 100) * x.q) / top)) : 0) +
        '%"></i>' +
        (big ? '<small class="muted">' + lbOf(x.k) + '</small>' : '') +
        '</span>',
    ).join('') +
    '</span>'
  );
}
/* 지금 진열 (오늘 등록한 것도 바로 · 기록은 밤에 남아요) → [이름] */
function nowOf(id) {
  var L = live();
  return (L.bb[id] || []).flatMap(function (br) {
    var I = (L.it[id] || {})[br] || [];
    return I.length ? I.map((x) => x.n) : [br];
  });
}
function itemRow(x, last, now) {
  return (
    '<div class="vkr"><b>' +
    esc(x.n || x.br + ' 전체') +
    '</b><span class="small muted">' +
    mdS(x.a) +
    '~' +
    (x.z === last && now.indexOf(x.n || x.br) >= 0 ? '지금' : mdS(x.z)) +
    (x.n ? '' : ' · 상품 미등록') +
    (x.k > 1 ? ' · ' + x.k + '곳 나눠 계산' : '') +
    '</span><span class="small">' +
    q1(x.q) +
    '개</span></div>'
  );
}
function blockRow(b, u, top, last) {
  var L = b.bars,
    on = V.bk === b.id,
    nm = nowOf(b.id);
  return (
    '<button class="vbr' +
    (on ? ' on' : '') +
    '" data-act="vbk" data-v="' +
    esc(b.id) +
    '" aria-expanded="' +
    on +
    '"><b>' +
    esc(b.lb) +
    (b.old ? '<small class="muted"> 삭제됨</small>' : '') +
    '</b><span class="vbn small muted">' +
    esc(nm.length ? nm[0] + (nm.length > 1 ? ' 외 ' + (nm.length - 1) : '') : '비어 있음') +
    '</span>' +
    bars(L, top) +
    '<span class="vbq">' +
    q1(sum(L)) +
    '개</span><span class="vpch">' +
    ic('chev') +
    '</span></button>' +
    (on
      ? '<div class="vbd' +
        (V.pjust === b.id ? ' vpsub in' : '') +
        '">' +
        bars(L, Math.max.apply(null, L.map((x) => x.q).concat(1)), true) +
        (b.chg.length
          ? '<p class="small muted">진열 변경 ' +
            b.chg
              .slice(-6)
              .map((d) => mdS(d))
              .join(' · ') +
            '</p>'
          : '') +
        (b.its.length
          ? b.its
              .slice(0, 30)
              .map((x) => itemRow(x, last, nm))
              .join('')
          : '<p class="small muted">진열 기록이 없어요.</p>') +
        '</div>'
      : '')
  );
}
function trendHTML(f) {
  var R = trend(),
    h = '<p class="lbl">판매추이</p>';
  if (!R) return h + '<p class="small muted" style="margin:0">판매추이를 불러오는 중…</p>';
  if (!R.from)
    return (
      h +
      '<p class="small muted" style="margin:0">블록별 진열은 매일 밤 11시 50분에 기록돼요. 기록이 시작된 날부터 판매추이가 쌓이고, 이후 상품이 바뀌어도 그대로 유지돼요.</p>'
    );
  var u = V.bu === 'm' ? 'm' : 'w',
    max = u === 'm' ? 5 : 12,
    now = {},
    Z = [],
    last = Object.keys(V.blk.d).sort().pop();
  allBlocks(mapData().map).forEach((x) => (now[x.id] = x));
  Object.keys(R.B).forEach(function (id) {
    var b = R.B[id],
      x = now[id],
      any = Object.keys(b.d).length;
    if (b.fx !== f.id || (!x && !any)) return;
    Z.push(Object.assign({}, b, { lb: x ? x.label : b.lb, old: !x, bars: blkBars(R, [b], u, max) }));
  });
  Z.sort((a, b) => a.old - b.old || a.lb.localeCompare(b.lb, 'ko', { numeric: true }));
  var A = blkBars(R, Z, u, max),
    top = Math.max.apply(null, Z.flatMap((b) => b.bars.map((x) => x.q)).concat(1));
  return (
    h +
    '<div class="stf">' +
    chips(
      'vbu',
      [
        ['w', '주'],
        ['m', '월'],
      ],
      u,
    ) +
    '<span class="small muted vbsum">' +
    mdS(R.from) +
    '부터 · 구역 합계 <b>' +
    q1(sum(A)) +
    '개</b></span></div>' +
    (A.length
      ? bars(A, Math.max.apply(null, A.map((x) => x.q).concat(1)), true)
      : '<p class="small muted" style="margin:0">기록한 다음 날부터 판매가 표시돼요.</p>') +
    '<p class="lbl">블록별 판매추이</p><div class="vbl">' +
    Z.map((b) => blockRow(b, u, top, last)).join('') +
    '</div><p class="small muted" style="margin:0">블록 합계가 구역 판매량이에요. 여러 블록에 있는 상품은 블록 수로 나눠 계산해요. 진열을 변경한 날의 판매는 변경한 위치로 계산해요.' +
    (R.un[0]
      ? ' 매장 전체 ' + q1(R.all[0]) + '개 중 ' + q1(R.un[0]) + '개는 진열 위치가 등록되지 않아 제외했어요.'
      : '') +
    '</p>'
  );
}
onActs('vmdblk', 78, function (a, b, id, v) {
  if (a === 'vbk') {
    V.bk = V.bk === v ? '' : v;
    V.pjust = v;
    setTimeout(function () {
      if (V.pjust === v) V.pjust = '';
    }, 400);
    render();
    return true;
  }
  if (a === 'vbu') {
    V.bu = v;
    render();
    play(document.querySelector('#app .vbk.big'), 'mv-fade');
    return true;
  }
  return false;
});
export { trendHTML };
