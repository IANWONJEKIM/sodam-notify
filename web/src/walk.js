/* 👣 고객 동선 기록 (원제님 2026-12-29) — OPS → 동선 기록(처음엔 VMD, 같은 날 옮김) · 계산 functions/walkrules.js
   모아 보기 walkSum(시작, 끝) = VMD 발길(매장 지도·인사이트)·BOARD 고객 분석(boardwalk.js)이 같이 써요
   인원 → 입장 → 멈춘 구역 누르기(다시 누르면 해제) → 층 이동(내려올 때 상품/빈손) → 퇴장(상품/빈손/모름)
   - 쓰는 중인 기록은 이 기기에만(localStorage sodam_walk_{uid}) → 화면을 닫거나 잠가도 이어서 (시각은 누른 때로 계산)
   - 퇴장하면 바로 다음 손님을 받을 수 있게 저장 대기(q)에 넣고 보내요. 문서 이름을 미리 정해서 다시 보내도 하나만 생겨요
   - 휴대폰은 기록하는 동안 화면 전체(잘못 눌러 다른 탭으로 가지 않게), 지도는 높이에 맞추고 옆으로 밀기 */
import { listen, listening } from './listen.js';
import { onActs } from './acts.js';
import { S, narrow } from './state.js';
import { esc, toast, errMsg, dk, md, today, addD } from './util.js';
import { dref, dcol } from './store.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { play } from './motion.js';
import { mapData, startMap } from './vmdmap.js';
import { oldBar, oldPick, oldHTML, oldOn } from './walkold.js';
import * as P from '../../functions/vmdmaprules.js';
import * as W from '../../functions/walkrules.js';
import { who } from './opswho.js';

var LIST = null /* FROM 부터의 기록 */,
  FROM = '' /* 구독한 시작 날짜 */,
  GOT = '' /* 받은 시작 날짜 */,
  LV = 0 /* 기록이 바뀐 횟수 */,
  LINK /* 이전 구역 연결 vmd/wkold (불러오기 전 undefined, 없으면 null) */,
  SUM = {},
  D = null /* 이 기기: {w 쓰는 중, q[{id, d}] 저장 대기} */,
  DU = '',
  K = { p: 0, fr: false, st: false, pet: false, on: false, out: 0, lost: false, open: '', del: '', more: 20 },
  X = {} /* 층마다 지도를 밀어 둔 자리 */,
  BUSY = {};

/* ── 이 기기에 남기기 ── */
function mine() {
  if (D && DU === S.u.uid) return D;
  DU = S.u.uid;
  D = { w: null, q: [] };
  try {
    var o = JSON.parse(localStorage.getItem('sodam_walk_' + DU) || 'null');
    if (o) D = { w: o.w && o.w.ev && o.w.ev.length ? o.w : null, q: o.q || [] };
  } catch {}
  return D;
}
function keep() {
  try {
    localStorage.setItem('sodam_walk_' + DU, JSON.stringify(D));
  } catch {
    toast('이 기기에 저장 공간이 부족해요 · 앱을 닫지 말고 기록을 끝내 주세요');
  }
}
/* 저장 대기 보내기 (한 건씩 따로, 실패하면 남겨 둬요) */
function flush(say) {
  var q = mine().q,
    me = DU; /* mine() 이 정한 뒤에 */
  q.forEach(function (x) {
    if (BUSY[x.id]) return;
    BUSY[x.id] = 1;
    dref('walk/' + x.id)
      .set(x.d)
      .then(
        function () {
          delete BUSY[x.id];
          if (DU !== me) return;
          D.q = D.q.filter((q) => q.id !== x.id);
          keep();
          render();
        },
        function (e) {
          delete BUSY[x.id];
          if (say) toast('저장하지 못했어요 · 이 기기에 남겨 두었어요 · ' + errMsg(e));
          render();
        },
      );
  });
}
/* 기록 불러오기: 처음엔 최근 90일, 더 예전 기간을 보면 그때부터 다시 */
function need(from) {
  startMap();
  var on = listening('walk:list');
  if (on && FROM <= from) return;
  if (!on) {
    LIST = null;
    GOT = '';
  }
  FROM = from;
  if (!listening('walk:link')) {
    LINK = undefined;
    listen(
      'walk:link',
      dref('vmd/wkold'),
      function (d) {
        LINK = d.exists ? d.data() : null;
        LV++;
        soon();
      },
      function () {
        LINK = LINK || null;
        LV++;
        soon();
      },
    );
  }
  listen(
    'walk:list',
    dcol('walk').where('date', '>=', from),
    function (s) {
      LIST = s.docs.map((d) => Object.assign(d.data(), { id: d.id }));
      GOT = from;
      LV++;
      soon();
    },
    function () {
      LIST = LIST || [];
      GOT = from;
      LV++;
      soon();
    },
  );
}
function soon() {
  if (S.tab === 'stock' || S.tab === 'vmd' || S.tab === 'board') render();
}
function base() {
  return addD(today(), -89);
}
function start() {
  var on = listening('walk:list');
  need(base());
  if (!on) flush(false);
}
/* 기간 합계 (아직 불러오는 중이면 null) · 같은 기간은 바뀐 때만 다시 계산
   how = '' 전체(이전 기록은 이전 구역을 다 연결한 뒤부터) | 'new' 새 기록만 | 'old' 이전 기록만(그때 구역 이름 그대로) */
function walkSum(f, t, how) {
  need(f < base() ? f : base());
  var m = mapData();
  if (!LIST || !GOT || GOT > f || !m.map || LINK === undefined) return null;
  var k = LV + '|' + m.ver,
    q = f + '|' + t + '|' + (how || '');
  if (SUM.k !== k) SUM = { k: k };
  if (SUM[q]) return SUM[q];
  var L = LIST.filter((w) => w.date >= f && w.date <= t),
    Z = W.stopsOf(m.map),
    O = W.linkList(LINK, Z),
    A = L.filter((w) => (how === 'old' ? w.old : !w.old || (how !== 'new' && O.ready)));
  SUM[q] = how === 'old' ? W.walkAgg(A, O.L) : W.walkAgg(A, Z, (LINK && LINK.m) || {});
  /* 이 기간의 이전 기록 수 · 아직 연결하지 않아서 뺐나 */
  SUM[q].has = L.filter((w) => w.old).length;
  SUM[q].left = O.ready ? 0 : O.left;
  return SUM[q];
}
/* 기간 안의 기록 그대로 (엑셀 · walkSum 이 불러온 뒤에) */
function walkRows(f, t) {
  return (LIST || []).filter((w) => w.date >= f && w.date <= t).sort((a, b) => a.start - b.start);
}
/* 가장 최근 기록 날짜 (불러온 것 중) */
function walkLast() {
  return (LIST || []).reduce((a, w) => (w.date > a ? w.date : a), '');
}

/* ── 그리기 ── */
function hm(ms) {
  var d = new Date(ms);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
function walkHTML() {
  start();
  var map = mapData().map;
  if (!map || !LIST || LINK === undefined) return '<p class="muted stempty">불러오는 중…</p>';
  var w = mine().w;
  if (w && K.on) return recHTML(w, map);
  if (oldOn()) return oldHTML(LINK, map);
  return startHTML(w, map);
}
/* 지금 기록하는 화면인가 (제목 줄을 빼려고) */
function walkOn() {
  return !!(K.on && mine().w && mapData().map && LIST);
}
function startHTML(w, map) {
  if (!P.allFx(map).length)
    return '<p class="muted stempty">아직 매장 지도가 없어요.<br>VMD 설정 → 플라노그램 편집(PC)에서 구역을 먼저 만들어 주세요.</p>';
  var h = '<div class="vgview wkst" data-k="wkst">';
  if (w) {
    var old = W.isStale(w, Date.now());
    h +=
      '<div class="ocard wkgo"><b>' +
      (old ? '끝내지 않은 기록이 있어요' : '기록 중이에요') +
      '</b><span class="small muted">' +
      md(dk(new Date(w.ev[0].at))) +
      ' ' +
      hm(w.ev[0].at) +
      ' 입장 · ' +
      esc(W.whoTxt(w)) +
      '</span><span class="sp"></span><button class="btn ghost" data-act="wkdrop">' +
      (K.del === 'w' ? '삭제 확인' : '삭제') +
      '</button><button class="btn" data-act="wkgo">이어서 기록</button></div>';
  } else
    h +=
      '<div class="ocard wknew"><p class="lbl">인원</p><div class="wkp">' +
      [1, 2, 3, 4]
        .map(
          (n) =>
            '<button class="chip" data-act="wkp" data-v="' +
            n +
            '" aria-pressed="' +
            (K.p === n) +
            '">' +
            (n === 4 ? '4명 이상' : n + '명') +
            '</button>',
        )
        .join('') +
      '</div><p class="lbl">해당하면 선택</p><div class="wkp">' +
      [
        ['fr', '외국인'],
        ['st', '유모차'],
        ['pet', '반려동물'],
      ]
        .map(
          (x) =>
            '<button class="chip" data-act="wkt" data-v="' +
            x[0] +
            '" aria-pressed="' +
            K[x[0]] +
            '">' +
            x[1] +
            '</button>',
        )
        .join('') +
      '</div><button class="btn wkin" data-act="wkin"' +
      (K.p ? '' : ' disabled') +
      '>입장</button><p class="small muted">고객이 들어올 때 입장을 눌러요. 일행은 한 팀으로 기록해요.</p></div>';
  return h + oldBar(LINK, map) + listHTML() + oldPick(LINK, map) + '</div>';
}
function listHTML() {
  var q = mine().q.map((x) => Object.assign({}, x.d, { id: x.id, wait: true })),
    wait = {};
  q.forEach((x) => (wait[x.id] = 1));
  var L = q.concat(LIST.filter((x) => !wait[x.id])).sort((a, b) => b.at - a.at),
    t = L.filter((x) => x.date === today()).length;
  if (!L.length) return '<p class="muted stempty">아직 동선 기록이 없어요.</p>';
  return (
    '<div class="wklh"><b>최근 기록</b><span class="small muted">오늘 ' +
    t +
    '팀</span><span class="sp"></span>' +
    (q.length
      ? '<button class="btn ghost sm" data-act="wksend">저장 대기 ' + q.length + '건 · 다시 저장</button>'
      : '') +
    '</div><div class="wkl">' +
    L.slice(0, K.more).map(rowHTML).join('') +
    '</div>' +
    (L.length > K.more ? '<button class="btn ghost stmore" data-act="wkmore">더 보기</button>' : '')
  );
}
function rowHTML(x) {
  var on = K.open === x.id,
    can = !x.wait && (x.by === S.u.uid || (S.me && S.me.admin)),
    n = W.steps(x, x.end).filter((s) => s.t === 'z').length;
  return (
    '<div class="wkr' +
    (on ? ' on' : '') +
    '"><button class="wkrh" data-act="wkopen" data-v="' +
    x.id +
    '" aria-expanded="' +
    on +
    '"><b>' +
    md(x.date) +
    ' ' +
    hm(x.start) +
    '</b><span class="wkrt">' +
    esc(W.whoTxt(x)) +
    ' · ' +
    W.dur(x.end - x.start) +
    ' · 체류 ' +
    n +
    '번</span><span class="pill wko-' +
    x.out +
    '">' +
    (x.wait ? '저장 대기' : W.OUT[x.out] || '') +
    '</span></button>' +
    (on
      ? '<div class="wkrd">' +
        pathHTML(x, x.end) +
        '<div class="wkrf"><span class="small muted">' +
        (x.old ? '이전 관찰 기록 · ' + esc(x.byN || '') : esc(who(x.by))) +
        '</span><span class="sp"></span>' +
        (can
          ? '<button class="btn ghost sm" data-act="wkdel" data-v="' +
            x.id +
            '">' +
            (K.del === x.id ? '삭제 확인' : '삭제') +
            '</button>'
          : '') +
        '</div></div>'
      : '') +
    '</div>'
  );
}
/* 지나온 길: 로컬렉 22초 › 2층 › … */
function pathHTML(w, end) {
  var L = W.steps(w, end);
  return (
    '<div class="wkpath">' +
    (L.length
      ? L.map(function (s) {
          if (s.t !== 'z')
            return (
              '<span class="fl">' +
              (s.t === 'up' ? '↑ 2층' : '↓ 1층 · ' + (s.b ? '상품 소지' : '상품 없음')) +
              '</span>'
            );
          return '<span>' + esc(s.n) + (s.ms === null ? '' : ' <em>' + W.dur(s.ms) + '</em>') + '</span>';
        }).join('')
      : '<span class="fl">' + (end ? '체류 구역 없음' : '입장') + '</span>') +
    '</div>'
  );
}
/* 기록하는 화면 */
function recHTML(w, map) {
  var s = W.nowAt(w),
    F = map.fl[s.fl],
    cnt = W.visits(w),
    big = 'btn wkb',
    bar = K.out
      ? '<button class="' +
        big +
        '" data-act="wkout" data-v="buy">상품 구매</button><button class="' +
        big +
        '" data-act="wkout" data-v="none">미구매</button><button class="' +
        big +
        ' ghost" data-act="wkout" data-v="unk">모름</button>'
      : s.fl === '1F'
        ? '<button class="' +
          big +
          ' ghost" data-act="wkfl">↑ 2층으로</button><button class="' +
          big +
          '" data-act="wkexit">퇴장</button>'
        : '<button class="' +
          big +
          '" data-act="wkfl" data-v="1">↓ 상품 소지</button><button class="' +
          big +
          '" data-act="wkfl" data-v="0">↓ 상품 없음</button>';
  tick();
  return (
    '<div class="wkrec" data-k="' +
    s.fl +
    '"><div class="wknow"><button class="wkx" data-act="wkhide" data-v="" aria-label="기록 화면 닫기">' +
    ic('back') +
    '</button><b class="wkfl">' +
    s.fl +
    '</b><div class="wknz"><small>' +
    hm(w.ev[0].at) +
    ' 입장 · ' +
    esc(W.whoTxt(w)) +
    '</small><b>' +
    (s.cur ? esc(w.z[s.cur].n) : '이동 중') +
    ' <small data-wks="' +
    s.since +
    '">' +
    W.dur(Date.now() - s.since) +
    '</small></b></div><b class="wkck" data-wks="' +
    w.ev[0].at +
    '">' +
    W.dur(Date.now() - w.ev[0].at) +
    '</b></div><div class="pgwrap wkmap" data-fl="' +
    s.fl +
    '"><div class="vgg wkg" style="--cols:' +
    F.w +
    ';--rows:' +
    F.h +
    '">' +
    F.fx.map((fx) => tile(fx, s.cur === fx.id, cnt[fx.id])).join('') +
    '</div></div>' +
    pathHTML(w, 0) +
    '<div class="wkft"><div class="wks">' +
    (K.out
      ? '<b>퇴장 · 구매 여부를 선택해 주세요</b><span class="sp"></span><button class="btn ghost" data-act="wkexit" data-v="0">계속 기록</button>'
      : '<button class="btn ghost" data-act="wkundo">' +
        (w.ev.length < 2 ? '입장 취소' : '마지막 취소') +
        '</button><button class="btn ghost" data-act="wklost">' +
        (K.lost ? '추적 중단 확인' : '추적 중단') +
        '</button>') +
    '</div><div class="wkbar">' +
    bar +
    '</div></div></div>'
  );
}
function tile(fx, on, n) {
  var st = 'grid-column:' + (fx.x + 1) + ' / span ' + fx.w + ';grid-row:' + (fx.y + 1) + ' / span ' + fx.h,
    c = 'pgfx' + (fx.w < 3 && fx.h >= 2 && fx.no.length > 1 ? ' tall' : '');
  if (!W.canStop(fx)) return '<div class="' + c + ' ob" style="' + st + '">' + esc(fx.no) + '</div>';
  return (
    '<button class="' +
    c +
    (on ? ' wkon' : '') +
    '" style="' +
    st +
    '" data-act="wkz" data-v="' +
    fx.id +
    '" aria-pressed="' +
    on +
    '"><b>' +
    esc(fx.no) +
    '</b>' +
    (n ? '<i class="wkn">' + n + '</i>' : '') +
    '</button>'
  );
}
/* 시계: 화면을 다시 그리지 않고 글자만 1초마다 */
var TM = 0;
function tick() {
  if (TM) return;
  TM = setInterval(function () {
    var L = document.querySelectorAll('[data-wks]');
    if (!L.length && !walkOn()) {
      clearInterval(TM);
      TM = 0;
      return;
    }
    L.forEach((e) => (e.textContent = W.dur(Date.now() - +e.dataset.wks)));
  }, 1000);
}

/* ── 누르기 ── */
/* 그린 뒤: 지도는 밀어 둔 자리에서 고른 구역이 가운데로, 지나온 길은 맨 끝이 보이게 */
function draw(center) {
  var m = document.querySelector('.wkmap');
  if (m) X[m.dataset.fl] = m.scrollLeft;
  render();
  var n = document.querySelector('.wkmap'),
    p = document.querySelector('.wkrec .wkpath');
  if (p) p.scrollLeft = p.scrollWidth;
  if (!n) return;
  n.scrollLeft = X[n.dataset.fl] === undefined ? (n.scrollWidth - n.clientWidth) / 2 : X[n.dataset.fl];
  var on = center && n.querySelector('.wkon');
  if (on)
    n.scrollTo({
      left: on.offsetLeft + on.offsetWidth / 2 - n.clientWidth / 2,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  if (m && m.dataset.fl !== n.dataset.fl) play(n, 'mv-fade');
}
function done(out, end) {
  var w = mine().w,
    id = dcol('walk').doc().id;
  D.q.push({ id: id, d: W.walkDoc(w, out, end, dk(new Date(w.ev[0].at)), S.u.uid) });
  D.w = null;
  keep();
  K = { p: 0, fr: false, st: false, pet: false, on: false, out: 0, lost: false, open: '', del: '', more: 20 };
  X = {};
  flush(true);
  toast(out === 'lost' ? '추적 중단으로 기록했어요' : '기록을 마쳤어요');
  render();
}
function acts(a, b, id, v) {
  if (a.slice(0, 2) !== 'wk') return false;
  var now = Date.now(),
    w = mine().w;
  if (a !== 'wkdel' && a !== 'wkdrop') K.del = '';
  if (a !== 'wklost') K.lost = false;
  if (a === 'wkp') K.p = +v;
  else if (a === 'wkt') K[v] = !K[v];
  else if (a === 'wkin') {
    if (w || !K.p) return true;
    D.w = W.newWalk({ party: K.p, fr: K.fr, st: K.st, pet: K.pet }, now);
    K.on = true;
    K.out = 0;
    keep();
    draw();
    play(document.querySelector('.wkrec'), 'mv-in');
    return true;
  } else if (a === 'wkgo') {
    K.on = true;
    K.out = 0;
    draw(true);
    play(document.querySelector('.wkrec'), 'mv-in');
    return true;
  } else if (a === 'wkhide') K.on = false;
  else if (a === 'wkdrop') {
    if (K.del !== 'w') K.del = 'w';
    else {
      K.del = '';
      D.w = null;
      keep();
    }
  } else if (a === 'wkopen') K.open = K.open === v ? '' : v;
  else if (a === 'wkmore') K.more += 40;
  else if (a === 'wksend') flush(true);
  else if (a === 'wkdel') {
    if (K.del !== v) K.del = v;
    else {
      K.del = K.open = '';
      dref('walk/' + v)
        .delete()
        .then(
          () => toast('삭제했어요'),
          (e) => toast('삭제하지 못했어요 · ' + errMsg(e)),
        );
    }
  } else if (!w) return true;
  else if (a === 'wkz') {
    if (K.out) K.out = 0;
    var f = P.findFx(mapData().map, v);
    if (f && W.tapZone(w, f.fx, f.fl, now)) keep();
    draw(true);
    return true;
  } else if (a === 'wkfl') {
    if (W.goFloor(w, v === '1', now)) keep();
    draw();
    return true;
  } else if (a === 'wkundo') {
    if (W.undo(w)) {
      keep();
      draw(true);
      return true;
    }
    D.w = null;
    K.on = false;
    keep();
  } else if (a === 'wkexit') {
    K.out = v === '0' ? 0 : now;
    draw();
    return true;
  } else if (a === 'wkout') {
    if (K.out) done(v, K.out);
    return true;
  } else if (a === 'wklost') {
    if (K.lost) {
      done('lost', now);
      return true;
    }
    K.lost = true;
    draw();
    return true;
  } else return false;
  draw();
  if (a === 'wkopen' && K.open && narrow()) play(document.querySelector('.wkr.on .wkrd'), 'mv-fade');
  return true;
}
onActs('walk', 81, acts);
export { walkHTML, walkOn, walkSum, walkRows, walkLast, base as walkBase };
