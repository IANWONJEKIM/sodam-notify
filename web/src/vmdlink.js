/* 🔗 블록 연결 (원제님 2026-12-29 "등록된 모든 DP 기록을 하나씩 보며 블록을 설정") — VMD → DP 기록 → 블록 연결
   플라노그램 전 기록(위치가 글)을 한 건씩 넘겨 보며 구역·블록 + 브랜드 + 상품을 맞춰요. 계산·저장 모양 = functions/vmdlinkrules.js
   '지금도 여기에 진열 중'이면 매장 지도 배치(vmd/place)에도 같이 들어가요. 기록 하나 + 배치를 한 트랜잭션으로 */
import { held, hold } from './once.js';
import { onActs } from './acts.js';
import * as L from '../../functions/vmdlinkrules.js';
import * as P from '../../functions/vmdmaprules.js';
import { S, narrow } from './state.js';
import { esc, safeUrl, toast, errMsg, md } from './util.js';
import { dref, dcol } from './store.js';
import { db, firebase } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { play } from './motion.js';
import { who } from './order.js';
import { mapData } from './vmdmap.js';

var CTX = null /* {logs, items(브랜드), live(상품), brands{브랜드: 상품 수}} */,
  K = { tab: 'now', id: '', f: null, more: 0, all: false, q: '' };
var TABS = [
  ['now', '현재 진열'],
  ['old', '지난 기록'],
  ['done', '연결 완료'],
];
/* 계산은 데이터가 바뀐 때만 */
var QC = { l: null, q: null };
function queue() {
  if (QC.l !== CTX.logs) QC = { l: CTX.logs, q: L.linkQueue(CTX.logs, CTX.live) };
  return QC.q;
}
function left(Q) {
  return Q.now.length + Q.old.length;
}
/* DP 기록 맨 위 줄 */
function linkBar(ctx) {
  CTX = ctx;
  if (!mapData().map || !P.allFx(mapData().map).length) return '';
  var Q = queue(),
    n = left(Q),
    all = n + Q.done.length;
  if (!all) return '';
  return (
    '<button class="vkbar" data-act="vlinkgo"><b>블록 연결</b><span class="small muted">' +
    (n ? '이전 기록 ' + n + '건 남음' + (Q.now.length ? ' · 현재 진열 ' + Q.now.length : '') : '모두 연결했어요') +
    '</span><span class="sp"></span><i class="vkpg"><u style="width:' +
    Math.round((Q.done.length / all) * 100) +
    '%"></u></i>' +
    ic('chev') +
    '</button>'
  );
}
/* 고른 값: 연결했던 기록이면 그대로, 아니면 추천 */
function fill(l) {
  var m = mapData().map,
    on = L.linkState(l) === 'done',
    H = queue().here[l.id] || [],
    g = on
      ? { fl: l.to.fl, fx: l.to.fx, bl: l.to.bl.filter((id) => P.findBl(m, id)), why: '' }
      : L.suggest(CTX.logs, l, m);
  if (g.fx && !P.findFx(m, g.fx)) g.fx = '';
  K.f = Object.assign({ bl: [] }, g, {
    id: l.id,
    at: (l.lk && l.lk.at) || 0,
    brand: l.brand || '',
    items: (l.items || []).slice(),
    here: on ? !!l.lk.here : H.length > 0,
  });
  K.all = false;
  K.q = '';
}
function list(Q) {
  return Q[K.tab];
}
function cur(Q) {
  var A = list(Q),
    l = A.filter((x) => x.id === K.id)[0];
  /* 저장한 결과가 화면보다 먼저 와도 다음 기록으로 */
  if (!l && K.tab !== 'done') l = A.filter((x) => x.id === K.nx)[0] || A[0];
  if (l && (!K.f || K.f.id !== l.id)) {
    K.id = l.id;
    fill(l);
  }
  return l || null;
}

/* ── 그리기 ── */
function linkHTML(ctx) {
  CTX = ctx;
  var map = mapData().map;
  if (!map || !mapData().place) return '<p class="muted stempty">매장 지도를 불러오는 중…</p>';
  var Q = queue(),
    l = cur(Q),
    h =
      '<div class="stf"><button class="btn ghost sm vpback" data-act="' +
      (l && K.tab === 'done' ? 'vkback' : 'vlinkback') +
      '" data-v="">' +
      ic('back') +
      (l && K.tab === 'done' ? ' 연결 완료' : ' DP 기록') +
      '</button>' +
      TABS.map(
        (t) =>
          '<button class="chip" data-act="vktab" data-v="' +
          t[0] +
          '" aria-pressed="' +
          (K.tab === t[0]) +
          '">' +
          t[1] +
          ' <b>' +
          Q[t[0]].length +
          '</b></button>',
      ).join('') +
      '</div>';
  if (l) return h + cardHTML(Q, l, map);
  if (K.tab !== 'done')
    return (
      h + '<p class="muted stempty">' + (left(Q) ? '이 목록은 모두 연결했어요.' : '모든 기록을 연결했어요.') + '</p>'
    );
  return (
    h +
    (Q.done.length
      ? '<div class="vkl">' +
        Q.done
          .slice(0, K.more || 60)
          .map(
            (x) =>
              '<button class="vdlog" data-act="vkopen" data-v="' +
              x.id +
              '"><b>' +
              esc(x.brand) +
              '</b><span>' +
              (x.lk.no ? '지도에 없는 위치' : esc(lbOf(x.to))) +
              '</span><small class="muted">' +
              esc(L.oldTxt(x)) +
              ' · ' +
              esc(who(x.lk.by)) +
              '</small></button>',
          )
          .join('') +
        '</div>' +
        (Q.done.length > (K.more || 60) ? '<button class="btn ghost stmore" data-act="vkmore">더 보기</button>' : '')
      : '<p class="muted stempty">아직 연결한 기록이 없어요.</p>')
  );
}
function lbOf(s) {
  return s.fl + ' ' + (s.lb || []).join(', ');
}
function photos(l) {
  var A = (l.af || []).map((x) => ['변경 후', x]).concat((l.bf || []).map((x) => ['변경 전', x]));
  if (!A.length) return '<p class="small muted vknoph">사진이 없는 기록이에요.</p>';
  return (
    '<div class="vkph">' +
    A.map(
      (x) =>
        '<a href="' +
        safeUrl(x[1].u) +
        '" target="_blank" rel="noopener" data-lbg="vk' +
        l.id +
        '"><img src="' +
        safeUrl(x[1].u) +
        '" alt="' +
        x[0] +
        '" loading="lazy"><small>' +
        x[0] +
        '</small></a>',
    ).join('') +
    '</div>'
  );
}
function itemsHTML(f) {
  if (!f.brand)
    return (
      '<p class="small muted" style="margin:0">브랜드가 비어 있는 기록이에요. 브랜드를 선택해 주세요.</p><input class="inp" id="vk-bq" type="search" autocomplete="off" placeholder="브랜드 검색" value="' +
      esc(K.q) +
      '"><div class="vits" id="vk-bres">' +
      brandRes() +
      '</div>'
    );
  var all = CTX.items(f.brand),
    on = {},
    base = (CTX.logs.filter((x) => x.id === f.id)[0] || {}).items || [],
    key = (x) => x.id || x.n;
  f.items.forEach((x) => (on[key(x)] = 1));
  /* 처음엔 기록에 있던 상품만 · '상품 추가'를 누르면 그 브랜드 전체 */
  var A = base.concat(f.items.filter((x) => !base.some((y) => key(y) === key(x)))),
    more = all.filter((x) => !A.some((y) => key(y) === key(x)));
  return (
    '<div class="vits">' +
    A.concat(K.all || !A.length ? more : [])
      .map(
        (x) =>
          '<button class="chip" data-act="vkit" data-v="' +
          esc(key(x)) +
          '" aria-pressed="' +
          !!on[key(x)] +
          '">' +
          esc(x.n) +
          '</button>',
      )
      .join('') +
    (more.length && !K.all && A.length
      ? '<button class="chip vkadd" data-act="vkall">' + ic('plus') + ' 상품 추가</button>'
      : '') +
    '</div>'
  );
}
function brandRes() {
  var q = K.q.replace(/\s+/g, '').toLowerCase();
  if (!q) return '';
  return (
    Object.keys(CTX.brands)
      .filter((b) => b.replace(/\s+/g, '').toLowerCase().indexOf(q) >= 0)
      .sort((a, b) => a.localeCompare(b, 'ko'))
      .slice(0, 12)
      .map((b) => '<button class="chip" data-act="vkbr" data-v="' + esc(b) + '">' + esc(b) + '</button>')
      .join('') || '<span class="small muted">일치하는 브랜드가 없어요.</span>'
  );
}
/* 구역 정면: 실제 진열대 모양 그대로 눌러요 (적재 블록은 진열 위치가 아니라 못 골라요) */
function front(fx, f) {
  var fc = fx.faces[0],
    bb = P.byBlock(mapData().place),
    rows = '';
  if (!fc.bl.length)
    return '<p class="small muted" style="margin:0">이 구역에는 아직 블록이 없어요. 플라노그램 편집에서 추가해 주세요.</p>';
  for (var y = 0; y < fc.h; y++)
    if (fc.eye.indexOf(y) >= 0)
      rows += '<span class="pgrow eye" style="grid-column:1;grid-row:' + (y + 1) + '">눈</span>';
  return (
    '<div class="pgwrap" data-fx="' +
    fx.id +
    '"><div class="vgg front vkf" style="--cols:' +
    fc.w +
    ';--rows:' +
    fc.h +
    '">' +
    rows +
    '<i class="pgbg" style="grid-column:2 / -1;grid-row:1 / -1"></i>' +
    fc.bl
      .map(function (b) {
        var on = f.bl.indexOf(b.id) >= 0,
          N = bb[b.id] || [],
          st = b.t === 'st';
        return (
          '<button class="pgbl t-' +
          b.t +
          (on ? ' vkon' : '') +
          '" style="grid-column:' +
          (b.x + 2) +
          ' / span ' +
          b.w +
          ';grid-row:' +
          (b.y + 1) +
          ' / span ' +
          b.h +
          '" data-act="vkbl" data-v="' +
          b.id +
          '" aria-pressed="' +
          on +
          '"' +
          (st ? ' disabled title="적재 블록"' : '') +
          '><b>' +
          esc(b.no) +
          (b.t === 'led' ? ' <em>' + P.BT[b.t] + '</em>' : '') +
          '</b>' +
          (N.length ? '<small>' + esc(N[0]) + (N.length > 1 ? ' +' + (N.length - 1) : '') + '</small>' : '') +
          '</button>'
        );
      })
      .join('') +
    '</div></div>' +
    (fc.bl.some((b) => b.t === 'st')
      ? '<p class="small muted" style="margin:0"><span class="pgkey vkst"></span> 적재 블록은 선택할 수 없어요.</p>'
      : '')
  );
}
function cardHTML(Q, l, map) {
  var f = K.f,
    A = list(Q),
    i = A.indexOf(l),
    fx = f.fx && P.findFx(map, f.fx),
    chip = (act, v, on, s) =>
      '<button class="chip" data-act="' +
      act +
      '" data-v="' +
      esc(v) +
      '" aria-pressed="' +
      !!on +
      '">' +
      esc(s) +
      '</button>',
    lbs = f.bl.map((id) => {
      var x = P.findBl(map, id);
      return x ? P.blLabel(x.fx, x.bl) : '';
    });
  return (
    '<div class="vkcard" data-k="' +
    l.id +
    '"><section class="vkrec"><div class="row vknav"><button class="ib" data-act="vkstep" data-v="-1" aria-label="이전 기록"' +
    (i > 0 ? '' : ' disabled') +
    '>' +
    ic('back') +
    '</button><span class="small muted">' +
    (i + 1) +
    ' / ' +
    A.length +
    '</span><button class="ib vknx" data-act="vkstep" data-v="1" aria-label="다음 기록"' +
    (i < A.length - 1 ? '' : ' disabled') +
    '>' +
    ic('back') +
    '</button><span class="sp"></span><span class="small muted">' +
    md(l.date) +
    ' · ' +
    esc(who(l.by, l.byN)) +
    '</span></div><h3>' +
    esc(f.brand || '(브랜드 없음)') +
    '</h3><p class="vkold"><small>기록에 적힌 위치</small><b>' +
    esc(L.oldTxt(l)) +
    '</b></p>' +
    (l.why ? '<p class="small muted" style="margin:0">' + esc(l.why) + '</p>' : '') +
    photos(l) +
    '</section><section class="vkpick"><p class="lbl">구역</p><div class="ochs">' +
    P.FLOORS.map((x) => chip('vkfl', x, f.fl === x, x)).join('') +
    '</div><div class="ochs vtfx">' +
    P.allFx(map)
      .filter((q) => q.fl === f.fl)
      .sort((a, b) => P.byNo(a.fx.no, b.fx.no))
      .map((q) => chip('vkfx', q.fx.id, f.fx === q.fx.id, q.fx.no))
      .join('') +
    '</div>' +
    (fx
      ? '<p class="lbl">블록' +
        (lbs.length ? ' · ' + esc(lbs.join(', ')) : '') +
        '</p>' +
        (f.why === 'same'
          ? '<p class="small rhelp" style="margin:0">같은 위치로 적힌 기록에서 선택한 블록이에요. 맞으면 바로 저장해요.</p>'
          : '') +
        front(fx.fx, f)
      : '<p class="small muted" style="margin:0">구역을 선택하면 진열대가 나와요.</p>') +
    '<p class="lbl">상품' +
    (f.brand ? ' · ' + f.items.length + '개' : '') +
    '</p>' +
    itemsHTML(f) +
    '<label class="rchk"><input type="checkbox" id="vk-here"' +
    (f.here ? ' checked' : '') +
    '> 지금도 여기에 진열 중 <small class="muted">매장 지도에 표시</small></label><div class="row vkft">' +
    (l.lk
      ? '<button class="btn ghost" data-act="vkundo">연결 해제</button>'
      : '<button class="btn ghost" data-act="vkno">지도에 없는 위치</button>') +
    '<span class="sp"></span><button class="btn" data-act="vksave">' +
    (K.tab === 'done' ? '저장' : '저장하고 다음') +
    '</button></div></section></div>'
  );
}

/* ── 저장 ── */
/* 저장한 뒤 이어서 볼 기록 */
function nextId() {
  if (K.tab === 'done') return '';
  var A = list(queue()),
    i = A.findIndex((x) => x.id === K.id);
  return (A[i + 1] || A[i - 1] || {}).id || '';
}
/* 다른 구역·다른 기록이면 진열대는 처음 자리부터 */
function homeX() {
  var w = document.querySelector('.vkpick .pgwrap');
  if (w) w.scrollLeft = 0;
}
function go(id, cls) {
  homeX();
  K.id = id;
  K.f = null;
  render();
  var el = document.querySelector('.vkcard, .vkl'),
    m = document.querySelector('#app .stmain');
  if (m) m.scrollTop = 0;
  if (el) play(el, cls || 'mv-in');
}
function vgErr(t) {
  var e = new Error(t);
  e.vg = 1;
  return e;
}
/* fn(지도, 배치, 저장된 기록) → {rec, m 새 배치|없음, off 연결 표시 지우기} */
function put(fn, msg) {
  if (held('dplink')) return;
  var f = K.f,
    nx = nextId(),
    others = CTX.logs,
    ref = dcol('dplog').doc(f.id),
    at = Date.now();
  K.nx = nx;
  hold(
    'dplink',
    db.runTransaction(function (t) {
      return Promise.all([t.get(ref), t.get(dref('vmd/map')), t.get(dref('vmd/place'))]).then(function (D) {
        if (!D[0].exists) throw vgErr('삭제된 기록이에요');
        var l = Object.assign({ id: f.id }, D[0].data());
        if (((l.lk && l.lk.at) || 0) !== f.at) throw vgErr('다른 사람이 먼저 저장했어요. 다시 확인해 주세요');
        var r = fn(P.normMap(D[1].data()), D[2].data() || { m: {} }, l, others, at);
        if (!r) throw vgErr('선택한 블록이 지도에서 없어졌어요. 다시 선택해 주세요');
        if (r.off) r.rec.lk = firebase.firestore.FieldValue.delete();
        t.update(ref, r.rec);
        if (r.m && JSON.stringify(r.m) !== JSON.stringify((D[2].data() || {}).m || {}))
          t.set(dref('vmd/place'), { m: r.m, by: S.u.uid, at: at });
      });
    }),
  ).then(
    function () {
      toast(msg);
      if (K.f === f || (K.f && K.f.id === nx)) go(nx, nx ? 'mv-in' : 'mv-fade');
    },
    function (e) {
      toast(e && e.vg ? e.message : '저장하지 못했어요 · ' + errMsg(e));
      if (e && e.vg && K.f === f) {
        K.f = null;
        render();
      }
    },
  );
}
function save() {
  var f = K.f,
    e = document.getElementById('vk-here');
  if (e) f.here = e.checked;
  if (!f.brand) return toast('브랜드를 선택해 주세요');
  if (!f.bl.length) return toast('블록을 선택해 주세요');
  if (!f.items.length && CTX.items(f.brand).length) return toast('상품을 선택해 주세요');
  put(
    (m, pl, l, others, at) =>
      L.linkSave(m, pl, l, { bl: f.bl, items: f.items, here: f.here, brand: f.brand }, others, S.u.uid, at),
    '저장했어요',
  );
}

/* ── 버튼 ── */
function linkOpen(id, ctx) {
  CTX = ctx;
  var l = CTX.logs.filter((x) => x.id === id)[0],
    Q = l && queue();
  if (!l) return false;
  K.tab = Q.now.indexOf(l) >= 0 ? 'now' : Q.old.indexOf(l) >= 0 ? 'old' : 'done';
  K.id = id;
  K.f = null;
  return true;
}
/* 카드 안에서 고른 것만 바뀔 때: 체크해 둔 값은 챙기고 다시 그림 */
function again() {
  var e = document.getElementById('vk-here');
  if (e) K.f.here = e.checked;
  render();
}
function flip(A, v) {
  var i = A.indexOf(v);
  if (i >= 0) A.splice(i, 1);
  else A.push(v);
}
function linkActs(a, b, id, v) {
  if (!/^vk(?!eep)/.test(a) || !CTX) return false;
  var f = K.f;
  if (a === 'vkback') return (go('', narrow() ? 'mv-back' : 'mv-fade'), true);
  if (a === 'vktab') return ((K.tab = v), (K.more = 0), go('', 'mv-fade'), true);
  if (a === 'vkopen') return (go(v), true);
  if (a === 'vkmore') return ((K.more = (K.more || 60) + 60), render(), true);
  if (!f) return true;
  if (a === 'vkstep') {
    var A = list(queue()),
      n = A[A.findIndex((x) => x.id === K.id) + +v];
    if (n) go(n.id, +v < 0 ? 'mv-back' : 'mv-in');
  } else if (a === 'vkfl') {
    if (f.fl !== v) ((f.fx = ''), (f.bl = []), (f.why = ''));
    f.fl = v;
    homeX();
    again();
  } else if (a === 'vkfx') {
    if (f.fx !== v) ((f.bl = []), (f.why = ''));
    f.fx = v;
    homeX();
    again();
  } else if (a === 'vkbl') (flip(f.bl, v), (f.why = ''), again());
  else if (a === 'vkit') {
    var k = f.items.findIndex((x) => (x.id || x.n) === v),
      base = (CTX.logs.filter((x) => x.id === f.id)[0] || {}).items || [],
      x = k < 0 && base.concat(CTX.items(f.brand)).filter((y) => (y.id || y.n) === v)[0];
    if (k >= 0) f.items.splice(k, 1);
    else if (x) f.items.push(x);
    again();
  } else if (a === 'vkall') ((K.all = true), again());
  else if (a === 'vkbr') ((f.brand = v), (f.items = []), (K.all = true), again());
  else if (a === 'vksave') save();
  else if (a === 'vkno')
    put(
      (m, pl, l, o, at) => ({ rec: { lk: { by: S.u.uid, at: at, no: true }, updatedAt: at } }),
      '지도에 없는 위치로 저장했어요',
    );
  else if (a === 'vkundo')
    put((m, pl, l, o, at) => Object.assign({ off: true }, L.linkUndo(pl, l, o, at)), '연결을 해제했어요');
  return true;
}
document.addEventListener('input', function (ev) {
  if (!ev.target || ev.target.id !== 'vk-bq') return;
  K.q = ev.target.value;
  var r = document.getElementById('vk-bres');
  if (r) r.innerHTML = brandRes();
});
onActs('vmdlink', 78, linkActs);
export { linkBar, linkHTML, linkOpen };
