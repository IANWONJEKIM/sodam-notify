/* 👣 이전 관찰 기록 가져오기 · 이전 구역 연결 (원제님 2026-12-29) — OPS → 동선 기록 맨 위 줄 · 계산 functions/walkrules.js linkList·walkAgg
   플라노그램 전에 관찰한 기록은 구역 이름이 지금과 달라요 → 이전 구역마다 같은 '자리'의 지금 구역을 골라 둬요(여러 곳·'지금은 없음' 가능, 직원 누구나 언제든 변경)
   한 번씩 다 정하면 고객 분석·VMD 발길에 함께 세요. 기록 자체는 바꾸지 않아서 다시 연결해도 그대로예요
   파일은 관리자가 한 번만 가져와요 (실제 기록·이전 지도 자리는 저장소에 없고 파일 → Firestore 로만) */
import { held, hold } from './once.js';
import { onActs } from './acts.js';
import { S, narrow } from './state.js';
import { esc, toast, errMsg, md } from './util.js';
import { dref } from './store.js';
import { db } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { play } from './motion.js';
import * as W from '../../functions/walkrules.js';
import { FLOORS } from '../../functions/vmdmaprules.js';
import { who } from './opswho.js';

var C = null /* {link, map} — walk.js 가 넘겨요 */,
  K = { on: false, fl: '1F', id: '', fx: null, at: 0, file: null };

function lst() {
  return W.linkList(C.link, W.stopsOf(C.map));
}
/* 동선 기록 맨 위 줄 */
export function oldBar(link, map) {
  C = { link: link, map: map };
  if (!link) return '';
  var Q = lst(),
    n = Q.L.length;
  return (
    '<button class="vkbar" data-act="wogo"><b>이전 구역 연결</b><span class="small muted">' +
    (Q.left ? n + '곳 중 ' + Q.left + '곳 남음' : '모두 연결했어요') +
    '</span><span class="sp"></span><i class="vkpg"><u style="width:' +
    Math.round(((n - Q.left) / n) * 100) +
    '%"></u></i>' +
    ic('chev') +
    '</button>'
  );
}
/* 맨 아래: 아직 안 가져왔으면 관리자에게만 */
export function oldPick(link, map) {
  C = { link: link, map: map };
  if (link || !(S.me && S.me.admin)) return '';
  var f = K.file;
  if (!f) return '<button class="btn ghost wopick" data-act="woget">이전 관찰 기록 가져오기</button>';
  var D = f.L.map((x) => x.d.date).sort(),
    A = Object.keys(W.autoLink(f.z, W.stopsOf(map), '', 0)).length,
    n = Object.keys(f.z).length;
  return (
    '<div class="ocard wkgo"><b>이전 관찰 기록 ' +
    f.L.length +
    '팀</b><span class="small muted">' +
    md(D[0]) +
    ' ~ ' +
    md(D[D.length - 1]) +
    ' · 구역 ' +
    n +
    '곳 중 ' +
    A +
    '곳은 이름이 같아 자동 연결</span><span class="sp"></span><button class="btn ghost" data-act="wono">취소</button><button class="btn" data-act="woin">가져오기</button></div>'
  );
}
export function oldOn() {
  return K.on && !!(C && C.link);
}

/* ── 연결 화면 ── */
function pick(z) {
  K.id = z ? z.id : '';
  K.fl = z ? z.fl : K.fl;
  K.fx = z ? z.fx.slice() : [];
  K.d = false;
  K.at = (z && z.m && z.m.at) || 0;
}
function cur(L) {
  var z = L.filter((x) => x.id === K.id)[0];
  /* 고르기 전인데 다른 사람이 저장했으면 그 값으로 */
  if (z && !K.d && ((z.m && z.m.at) || 0) !== K.at) pick(z);
  if (!z) pick((z = L.filter((x) => x.st !== 'done')[0] || L[0]));
  return z;
}
export function oldHTML(link, map) {
  C = { link: link, map: map };
  var Q = lst(),
    z = cur(Q.L),
    F = map.fl[K.fl],
    nm = {};
  W.stopsOf(map).forEach((x) => (nm[x.id] = x.n));
  return (
    '<div class="vgview wold" data-k="wold"><div class="stf"><button class="btn ghost sm vpback" data-act="woback" data-v="">' +
    ic('back') +
    ' 동선 기록</button>' +
    FLOORS.map(function (f) {
      var A = Q.L.filter((x) => x.fl === f);
      return (
        '<button class="chip" data-act="wofl" data-v="' +
        f +
        '" aria-pressed="' +
        (K.fl === f) +
        '">' +
        f +
        ' <b>' +
        A.filter((x) => x.st === 'done').length +
        '/' +
        A.length +
        '</b></button>'
      );
    }).join('') +
    '</div><p class="small muted">이전 구역의 <b>위치</b>에 해당하는 현재 구역을 선택해요. 진열 상품이 달라졌어도 위치를 기준으로 선택하고, 여러 구역도 선택할 수 있어요.</p><div class="ochs wozs">' +
    Q.L.filter((x) => x.fl === K.fl)
      .map(
        (x) =>
          '<button class="chip woz' +
          (x.st ? ' ' + x.st : '') +
          '" data-act="woz" data-v="' +
          x.id +
          '" aria-pressed="' +
          (x.id === z.id) +
          '">' +
          (x.st === 'done' ? ic('check') : '') +
          esc(x.n) +
          (x.st === 'lost' ? ' · 다시 선택' : '') +
          '</button>',
      )
      .join('') +
    '</div><div class="wopair" data-k="' +
    z.id +
    '"><p class="lbl">이전 지도 · ' +
    esc(z.n) +
    ' <span class="small muted">' +
    z.c +
    '팀 체류</span></p>' +
    oldMap(Q.L, z) +
    '<p class="lbl">지금 지도 · ' +
    (K.fx.length ? esc(K.fx.map((i) => nm[i]).join(', ')) : '구역을 눌러 선택') +
    '</p><div class="pgwrap wkmap" data-fl="' +
    K.fl +
    '"><div class="vgg wkg" style="--cols:' +
    F.w +
    ';--rows:' +
    F.h +
    '">' +
    F.fx.map(tile).join('') +
    '</div></div></div><div class="row woft"><button class="btn ghost" data-act="wonone" aria-pressed="' +
    !!(z.m && z.m.no) +
    '">현재 없음</button><span class="small muted">' +
    (z.m
      ? z.m.auto
        ? '이름이 같아 자동 연결'
        : esc(who(z.m.by)) + ' ' + (z.m.no ? "'현재 없음'으로 저장" : '저장')
      : '') +
    '</span><span class="sp"></span><button class="btn" data-act="wosave"' +
    (K.fx.length ? '' : ' disabled') +
    '>' +
    (Q.L.some((x) => x.st !== 'done' && x.id !== z.id) ? '저장하고 다음' : '저장') +
    '</button></div></div>'
  );
}
function oldMap(L, z) {
  var a = ((C.link.f || {})[z.fl] || 40) + '%',
    A = L.filter((x) => x.fl === z.fl),
    seen = {};
  /* 같은 자리를 두 이름이 쓰면(고른 것 먼저) 하나만 */
  return (
    '<div class="pgwrap womap"><div class="womapi" style="padding-top:' +
    a +
    '">' +
    [z]
      .concat(A.filter((x) => x !== z))
      .map((x) =>
        x.r
          .filter((r) => !seen[r.x + ',' + r.y] && (seen[r.x + ',' + r.y] = 1))
          .map(
            (r) =>
              '<span class="' +
              (x === z ? 'on' : '') +
              '" style="left:' +
              r.x +
              '%;top:' +
              r.y +
              '%;width:' +
              r.w +
              '%;height:' +
              r.h +
              '%">' +
              esc(x.n) +
              '</span>',
          )
          .join(''),
      )
      .join('') +
    '</div></div>'
  );
}
function tile(fx) {
  var st = 'grid-column:' + (fx.x + 1) + ' / span ' + fx.w + ';grid-row:' + (fx.y + 1) + ' / span ' + fx.h,
    c = 'pgfx' + (fx.w < 3 && fx.h >= 2 && fx.no.length > 1 ? ' tall' : ''),
    on = K.fx.indexOf(fx.id) >= 0;
  if (!W.canStop(fx)) return '<div class="' + c + ' ob" style="' + st + '">' + esc(fx.no) + '</div>';
  return (
    '<button class="' +
    c +
    (on ? ' wkon' : '') +
    '" style="' +
    st +
    '" data-act="wofx" data-v="' +
    fx.id +
    '" aria-pressed="' +
    on +
    '"><b>' +
    esc(fx.no) +
    '</b></button>'
  );
}

/* ── 누르기 ── */
/* 다시 그려도 밀어 둔 자리 그대로 · focus = 이전 구역이 이전 지도 가운데로 */
function draw(focus) {
  var X = [].map.call(document.querySelectorAll('.wopair .pgwrap'), (e) => e.scrollLeft);
  render();
  var N = document.querySelectorAll('.wopair .pgwrap');
  N.forEach((e, i) => (e.scrollLeft = X[i] || 0));
  if (!focus || !N.length) return;
  var o = N[0].querySelector('.on');
  if (!o) return;
  /* 두 지도는 같은 방향이라 비슷한 자리를 같이 보여 줘요 */
  var at = (o.offsetLeft + o.offsetWidth / 2) / o.parentNode.offsetWidth;
  N.forEach((e) => (e.scrollLeft = at * e.scrollWidth - e.clientWidth / 2));
}
function go(z) {
  pick(z);
  draw(true);
  play(document.querySelector('.wopair'), 'mv-fade');
}
function put(no) {
  if (held('wolink')) return;
  var Q = lst(),
    id = K.id,
    z = Q.L.filter((x) => x.id === id)[0],
    i = Q.L.indexOf(z);
  if (!z) return;
  if (((z.m && z.m.at) || 0) !== K.at) {
    toast('다른 사람이 먼저 저장했어요. 다시 확인해 주세요');
    return go(z);
  }
  hold(
    'wolink',
    dref('vmd/wkold').set(
      { m: { [id]: { fx: no ? [] : K.fx.slice(), no: no, auto: false, by: S.u.uid, at: Date.now() } } },
      { merge: true },
    ),
  ).then(
    function () {
      var n = Q.L.slice(i + 1)
        .concat(Q.L.slice(0, i))
        .filter((x) => x.st !== 'done')[0];
      toast(n ? '저장했어요' : '모두 연결했어요 · 고객 분석에 함께 보여요');
      if (K.id === id && K.on) go(n || lst().L.filter((x) => x.id === id)[0]);
    },
    (e) => toast('저장하지 못했어요 · ' + errMsg(e)),
  );
}
function bring() {
  var f = K.file;
  if (!f || held('wkold')) return;
  var b = db.batch(),
    now = Date.now();
  f.L.forEach((x) => b.set(dref('walk/' + x.id), Object.assign({}, x.d, { by: S.u.uid })));
  b.set(dref('vmd/wkold'), {
    z: f.z,
    f: f.f || {},
    m: W.autoLink(f.z, W.stopsOf(C.map), S.u.uid, now),
    by: S.u.uid,
    at: now,
  });
  hold('wkold', b.commit()).then(
    function () {
      toast(f.L.length + '팀 기록을 가져왔어요');
      K.file = null;
      render();
    },
    (e) => toast('가져오지 못했어요 · ' + errMsg(e)),
  );
}
/* 고르는 창이 떠 있는 동안 화면이 다시 그려져도 되게 입력칸은 화면 밖에 */
function getFile() {
  var inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.json,application/json';
  inp.style.display = 'none';
  inp.onchange = function () {
    var f = inp.files && inp.files[0];
    inp.remove();
    if (!f) return;
    f.text().then(function (t) {
      var o = null;
      try {
        o = JSON.parse(t);
      } catch {}
      var bad = W.oldBad(o);
      if (bad) return toast(bad);
      K.file = o;
      render();
    });
  };
  document.body.appendChild(inp);
  inp.click();
}
function acts(a, b, id, v) {
  if (!/^wo(get|go|back|fl|z|fx|none|save|no|in)$/.test(a) || !C) return false;
  if (a === 'wono') ((K.file = null), render());
  else if (a === 'woget') getFile();
  else if (a === 'woin') bring();
  else if (!C.link) return true;
  else if (a === 'wogo') {
    K.on = true;
    go(lst().L.filter((x) => x.st !== 'done')[0] || lst().L[0]);
    if (!narrow()) play(document.querySelector('.wold'), 'mv-fade'); /* 휴대폰은 화면 넘기기(motion.js)가 해요 */
  } else if (a === 'woback') {
    K.on = false;
    render();
    if (!narrow()) play(document.querySelector('.wkst'), 'mv-fade');
  } else if (a === 'wofl') {
    var A = lst().L.filter((x) => x.fl === v);
    if (A.length) go(A.filter((x) => x.st !== 'done')[0] || A[0]);
  } else if (a === 'woz') go(lst().L.filter((x) => x.id === v)[0]);
  else if (a === 'wofx') {
    K.d = true;
    var i = K.fx.indexOf(v);
    if (i >= 0) K.fx.splice(i, 1);
    else K.fx.push(v);
    draw();
  } else put(a === 'wonone');
  return true;
}
onActs('walkold', 82, acts);
