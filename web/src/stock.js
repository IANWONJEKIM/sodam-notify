/* 📦 STOCK 1단계 · 상품 목록 (2026-11-30)
   - 재고: inv/meta + inv/meta/rows/{i} (서버가 시트·나중엔 포스에서 정해진 모양으로 · 줄 = INV_COLS)
     STOCK을 열 때마다 서버 stockNow 가 시트를 다시 읽어요(1분 안 중복은 한 번)
   - 판매: sales/{날짜}.prods{상품명: [금액, 수량, 카테고리]} 최근 30일
   - 상품별 최소 재고·유통기한·메모: stockx/{상품ID} {min, exp:[{d, q}], memo, by, at} (직원 누구나)
   데이터 위치는 store.js dataPath() 한 곳에서 */
import { on as featOn } from './feat.js';
import { listen, unlistenAll } from './listen.js';
import { onActs } from './acts.js';
import { xid, invCalc, invList, hit, orderMarks } from '../../functions/opsrules.js';
import { fns, firebase } from './firebase.js';
import { settleHTML, lockBtn } from './settle.js';
import { topCls, esc, toast, errMsg, dk, pk, addD, today, md, won, nn } from './util.js';
import { S, UN, narrow, isAdmin } from './state.js';
import { dref, dcol } from './store.js';
import { needSales, salesDays, salesVer } from './salesdb.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { rcvHTML, rcvActs, startRcv, rcvBadge, rcvGo } from './rcv.js';
import { walkHTML, walkOn } from './walk.js';
import { moveHTML, moveActs, moveGo } from './move.js';
import { orderHTML, orderActs, startOrder, orderBadge, reqAll, poAll, cartAdd, cartCount, orderGo } from './order.js';

var K = {}; /* STOCK 상태 (S를 불러올 때 쓰지 않아요: 시작 순서 문제) */
var ON = false;
var EXP_SOON = 30; /* 유통기한 임박: 30일 안 */
var PAGE = 150;
var FILTERS = [
  ['live', '판매 중'] /* 판매 중단 뺀 전부 · 처음 열면 이것 (원제님 2026-12-15) */,
  ['all', '전체'],
  ['out', '품절'],
  ['min', '최소 재고 미만'],
  ['exp', '유통기한'] /* 유통기한 적힌 상품(판매 중단 뺌) · 임박한 순 (원제님 2026-12-08·24) */,
  ['stop', '판매 중단'],
];
/* 정렬(원제님 2026-12-01): 재고 적은·많은 순, 판매량(최근 7일, 같으면 30일) 적은·많은 순 */
var SORTS = [
  ['qa', '재고 적은 순'],
  ['qd', '재고 많은 순'],
  ['sa', '판매량 적은 순'],
  ['sd', '판매량 많은 순'],
];

/* ── 날짜 ── */
function noop() {}
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}

/* ── 데이터 듣기 ── */
function startStock() {
  if (ON) return;
  ON = true;
  UN.push(function () {
    unlistenAll('stock:');
    ON = false;
    K = {};
  });
  K.items = null;
  K.x = {};
  K.f = K.f || 'live';
  K.sort = SORTS.some((x) => x[0] === K.sort) ? K.sort : 'qa';
  listen(
    'stock:inv/brands',
    dref('inv/brands'),
    function (d) {
      var x = d.data() || {};
      K.brands = { m: x.m || {}, h: x.h || '' };
      soon();
    },
    noop,
  );
  listen(
    'stock:inv/names',
    dref('inv/names'),
    function (d) {
      var x = d.data() || {};
      K.names = { al: x.al || {}, v: x.v || '' };
      soon();
    },
    noop,
  );
  listen(
    'stock:inv/meta',
    dref('inv/meta'),
    function (d) {
      var m = d.data() || {};
      /* 재고가 아직 없으면(처음 설치·연결 전) '불러오는 중'에서 멈추지 않게 (검수 C9) */
      /* (서버 새로고침이 읽은 시각만 남긴 문서도: 재고 줄(hash)이 없으면 없음) */
      if (!m.hash && !d.metadata.fromCache) m = Object.assign({}, m, { n: 0, none: true });
      K.meta = m;
      if (m.hash && m.hash !== K.hash) loadRows(m);
      else soon();
    },
    noop,
    { includeMetadataChanges: true },
  );
  listen(
    'stock:stockx',
    dcol('stockx'),
    function (s) {
      K.x = {};
      s.forEach(function (d) {
        K.x[d.id] = d.data();
      });
      K.xv = (K.xv || 0) + 1; /* 판매 중단 등이 바뀌면 VMD 계산도 다시 (invVer) */
      soon();
    },
    noop,
  );
  needSales(addD(today(), -30), soon);
  startOrder(UN, soon);
  startRcv(UN);
}
function soon() {
  /* BOARD·VMD 도 재고·이름 바뀜을 써요 */
  if (S.tab === 'stock' || S.tab === 'board' || S.tab === 'vmd') render();
}
function loadRows(m) {
  var jobs = [];
  for (var i = 0; i < (m.chunks || 0); i++) jobs.push(dref('inv/meta/rows/' + i).get());
  Promise.all(jobs).then(function (ds) {
    var rows = [];
    ds.forEach(function (d) {
      if (d.exists) rows = rows.concat(JSON.parse(d.data().j));
    });
    var cols = m.cols || [];
    K.items = rows.map(function (r) {
      var o = {};
      cols.forEach(function (c, i) {
        o[c] = r[i];
      });
      o.key = o.id || 'n_' + o.n;
      o.nn = nn(o.n);
      return o;
    });
    K.hash = m.hash;
    soon();
  }, noop);
}
/* 최근 30일 판매 (상품명 → 날짜별 수량) — 앱 공용 매출(salesdb)에서, 옛 이름은 fixProds 로 지금 이름에 합쳐서 */
var SB = { v: '', by: {} };
function salesBy() {
  var v = salesVer() + '|' + invVer() + '|' + today();
  if (SB.v === v) return SB.by;
  var from = addD(today(), -30),
    D = salesDays(),
    by = {};
  Object.keys(D).forEach(function (d) {
    if (d < from) return;
    var p = fixProds(D[d].prods || {});
    Object.keys(p).forEach(function (n) {
      var k = nn(n);
      (by[k] || (by[k] = {}))[d] = (by[k][d] || 0) + (+p[n][1] || 0);
    });
  });
  SB = { v: v, by: by };
  return by;
}
/* 열 때마다: 서버가 재고 시트를 다시 읽어요 */
function pull() {
  if (K.pulling) return;
  K.pulling = true;
  fns
    .httpsCallable('stockNow', { timeout: 130000 })()
    .then(
      function (r) {
        K.pulling = false;
        var d = r.data || {};
        if (d.fresh && d.ok === false) toast('재고를 새로 읽지 못했어요 · ' + (d.err || ''));
        soon();
      },
      function () {
        K.pulling = false;
        soon();
      },
    );
}

/* ── 계산 ── */
/* 상품 하나의 날짜별 판매 수량 (옛 이름으로 팔린 것까지 · salesBy 가 이미 합침) */
function salesOf(k) {
  return salesBy()[k] || {};
}
function calc(it) {
  return invCalc(it, xOf(it.key), salesOf(it.nn), today());
}

/* 🔎 상품 찾기 결과 한 곳 (검수 2026-12-20: 상품 목록·발주·입고/검수·로스/이동이 같은 규칙 hit 을 써요)
   act = 누르면 할 동작 · o.price 판매가 칸 · o.noStop 판매 중단 빼기(발주) · o.empty 없을 때 글 */
function pickHTML(q, act, o) {
  o = o || {};
  q = String(q || '').trim();
  if (!q) return '';
  var M = (invItems() || []).filter((it) => hit(it, q)),
    L = o.noStop ? M.filter((it) => !isStop(it)) : M,
    nStop = M.length - L.length;
  return (
    (nStop ? '<p class="small muted">판매 중단 상품 ' + nStop + '개는 제외했어요.</p>' : '') +
    '<div class="opres">' +
    L.slice(0, 8)
      .map(
        (it) =>
          '<button class="str" data-act="' +
          act +
          '" data-v="' +
          esc(it.key) +
          '"><span class="stn"><b>' +
          esc(it.n) +
          '</b><small>' +
          esc(it.br || '') +
          '</small></span>' +
          (o.price ? '<span class="stpr">' + (+it.p > 0 ? won(+it.p) + '원' : '—') + '</span>' : '') +
          '<span class="stqn' +
          (o.price && it.q <= 0 ? ' zero' : '') +
          '">' +
          it.q +
          '</span><span class="sts">' +
          ic('plus') +
          '</span></button>',
      )
      .join('') +
    (L.length ? '' : '<p class="small muted">' + (o.empty || '일치하는 상품이 없어요.') + '</p>') +
    '</div>'
  );
}
/* 상품마다 계산한 것은 기억해 둬요: 재고·매출·상품 메모·날짜가 바뀔 때만 다시 (예전엔 그릴 때마다 900개 전부 · 검수 2026-12-29) */
var RW = {};
function rowsAll() {
  var v = salesVer() + '|' + invVer() + '|' + today();
  if (RW.v !== v || RW.i !== K.items || RW.x !== K.x)
    RW = { v: v, i: K.items, x: K.x, L: (K.items || []).map((it) => ({ it: it, c: calc(it) })) };
  return RW.L;
}
function listOf() {
  return invList(rowsAll(), { cat: K.cat, brand: K.brand, q: K.q, f: K.f, sort: K.sort });
}

/* ── 그리기 ── */
function updLabel() {
  var u = (K.meta && K.meta.upd) || '';
  if (typeof u === 'number')
    u = dk(new Date(u)) + ' ' + new Date(u).toTimeString().slice(0, 5); /* 시각 숫자로 와도 (포스 플러그인 등) */
  if (!u) return '';
  var m = u.match(/^\d{4}-(\d\d)-(\d\d)\s+(\d\d):(\d\d)/);
  return m ? +m[1] + '/' + +m[2] + ' ' + m[3] + ':' + m[4] : u;
}
/* 유통기한 필터에서 상태 칸 = 적힌 유통기한 모두 (나눠 입고되면 날짜가 달라요 · 원제님 2026-12-24) */
function expTag(c) {
  return c.exps
    .map(function (e) {
      return (
        '<span class="stl ' +
        (e.dd < 0 ? 'stexp bad' : e.dd <= EXP_SOON ? 'stexp warn' : 'muted') +
        '">' +
        e.d.slice(5).replace('-', '/') +
        ' · ' +
        (e.dd < 0 ? '지남' : e.dd === 0 ? '오늘' : 'D-' + e.dd) +
        (e.q ? ' · ' + e.q + '개' : '') +
        '</span>'
      );
    })
    .join('');
}
/* 발주대기·입고예정 (원제님 2026-12-29, 계산 = opsrules.orderMarks) · 재고·발주·발주서가 바뀔 때만 다시 계산 */
var MK = { m: {} };
function markOf(key) {
  var i = K.items,
    r = featOn('order') ? reqAll() : null,
    p = featOn('rcv') ? poAll() : null;
  if (MK.i !== i || MK.r !== r || MK.p !== p) MK = { i: i, r: r, p: p, m: orderMarks(i, r, p, nn) };
  return MK.m[key];
}
/* 상태: 입고예정 · 발주대기 · 품절 · 재고 부족(최소 재고 미만) · 재고 충분 (재고 관리를 안 하는 상품은 '관리 안 함') */
function badge(it, c) {
  if (c.stop) return '<span class="stl stop">판매 중단</span>';
  var k = markOf(it.key);
  if (k === 'in') return '<b class="stb in">입고예정</b>';
  if (k === 'wait') return '<b class="stb wait">발주대기</b>';
  if (!it.m) return '<span class="stl muted">관리 안 함</span>';
  if (c.st === 'out') return '<b class="stb out">품절</b>';
  if (c.st === 'min') return '<b class="stb min">재고부족</b>';
  return '<b class="stb ok">재고충분</b>';
}
function stockHTML() {
  startStock();
  subNow();
  if (!K.opened) {
    K.opened = true;
    pull();
  }
  var back = narrow() ? '<button class="back" data-act="tback" aria-label="OPS 메뉴">' + ic('back') + '</button>' : '';
  /* 💰 정산 (원제님 2026-12-08: BOARD → OPS) · PIN → 예전 정산 앱 그대로 (settle.js) */
  if (K.sub === 'settle')
    return (
      '<div class="' +
      topCls(1) +
      '">' +
      back +
      '<h2>정산</h2><span class="sp"></span>' +
      lockBtn() +
      '</div>' +
      settleHTML()
    );
  if (K.sub === 'rcv')
    return (
      '<div class="' +
      topCls() +
      '">' +
      back +
      '<h2>입고/검수</h2></div><div class="stwrap"><div class="stmain ord">' +
      rcvHTML() +
      '</div></div>'
    );
  if (K.sub === 'mv')
    return (
      '<div class="' +
      topCls() +
      '">' +
      back +
      '<h2>로스/이동</h2></div><div class="stwrap"><div class="stmain ord">' +
      moveHTML() +
      '</div></div>'
    );
  if (K.sub === 'walk')
    return (
      (walkOn() ? '' : '<div class="' + topCls() + '">' + back + '<h2>동선 기록</h2></div>') +
      '<div class="stwrap"><div class="stmain ord vgmain">' +
      walkHTML() +
      '</div></div>'
    );
  if (K.sub === 'order')
    return (
      '<div class="' +
      topCls() +
      '">' +
      back +
      '<h2>발주</h2></div><div class="stwrap"><div class="stmain ord">' +
      orderHTML() +
      '</div></div>'
    );
  if (K.sel && narrow()) return detailPage();
  var h =
    '<div class="' +
    topCls(1) +
    '">' +
    back +
    '<h2>상품</h2><span class="sp"></span><span class="small muted stupd">' +
    (K.pulling ? '재고 새로 읽는 중…' : updLabel() ? '재고 기준 ' + updLabel() : '') +
    '</span><button class="btn sm ghost" data-act="stpull" aria-label="재고 새로 읽기"' +
    (K.pulling ? ' disabled' : '') +
    '>새로고침</button></div>';
  var res = resHTML();
  var cc = cartCount();
  h +=
    '<div class="stwrap"><div class="stmain">' +
    toolbarHTML() +
    '<div id="stres">' +
    res +
    '</div>' +
    (cc
      ? '<div class="stcart"><span>발주 요청에 담은 상품 <b>' +
        cc +
        '</b>개</span><button class="btn sm" data-act="stgoorder">요청 작성</button></div>'
      : '') +
    '</div>';
  if (!narrow())
    h +=
      '<aside class="stside">' +
      (K.sel ? detailHTML() : '<p class="small muted stsel0">상품을 누르면 여기에 자세히 보여요.</p>') +
      '</aside>';
  return h + '</div>';
}
function toolbarHTML() {
  var cats = {},
    brs = {};
  (K.items || []).forEach(function (it) {
    if (it.c) cats[it.c] = 1;
    if (it.br) brs[it.br] = 1;
  });
  var opt = function (o, v, label) {
    return (
      '<option value="">' +
      label +
      '</option>' +
      Object.keys(o)
        .sort((a, b) => a.localeCompare(b, 'ko'))
        .map((x) => '<option value="' + esc(x) + '"' + (x === v ? ' selected' : '') + '>' + esc(x) + '</option>')
        .join('')
    );
  };
  return (
    '<div class="sttool"><input class="inp stq" id="st-q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="바코드 끝 4자리 · 상품명 · 브랜드" value="' +
    esc(K.q || '') +
    '"><div class="stsel"><select class="inp" id="st-cat" aria-label="카테고리">' +
    opt(cats, K.cat, '카테고리 전체') +
    '</select><select class="inp" id="st-brand" aria-label="브랜드">' +
    opt(brs, K.brand, '브랜드 전체') +
    '</select><select class="inp" id="st-sort" aria-label="정렬">' +
    SORTS.map(
      (s) => '<option value="' + s[0] + '"' + (K.sort === s[0] ? ' selected' : '') + '>' + s[1] + '</option>',
    ).join('') +
    '</select></div><div class="stf" id="st-f">' +
    chipsHTML(K.cnt || {}) +
    '</div></div>'
  );
}
function chipsHTML(cnt) {
  return FILTERS.map(function (f) {
    return (
      '<button class="chip' +
      (f[0] !== 'all' && f[0] !== 'live' && cnt[f[0]] ? ' f-' + f[0] : '') +
      '" data-act="stf" data-v="' +
      f[0] +
      '" aria-pressed="' +
      (K.f === f[0]) +
      '">' +
      f[1] +
      ' <b>' +
      (cnt[f[0]] || 0) +
      '</b></button>'
    );
  }).join('');
}
function resHTML() {
  if (!K.items)
    return (
      '<p class="muted stempty">' +
      (K.meta && K.meta.n === 0
        ? '재고 데이터가 아직 없어요. ' +
          (isAdmin() ? '관리자 탭 → 데이터 연동에서 재고를 연결하면 보여요.' : '관리자가 재고를 연결하면 보여요.')
        : '재고를 불러오는 중…') +
      '</p>'
    );
  var r = listOf(),
    n = K.more || PAGE,
    L = r.out.slice(0, n);
  K.cnt = r.cnt;
  var h =
    '<div class="sth"><span>상품</span><span>판매가</span><span>재고</span><span>' +
    (K.f === 'exp' ? '유통기한' : '상태') +
    '</span></div>' +
    (L.length
      ? L.map(function (x) {
          var it = x.it,
            c = x.c;
          return (
            '<button class="str' +
            (K.sel === it.key ? ' on' : '') +
            '" data-act="stsel" data-v="' +
            esc(it.key) +
            '"><span class="stn"><b>' +
            esc(it.n) +
            '</b>' +
            (it.br ? '<small>' + esc(it.br) + '</small>' : '') +
            '</span><span class="stpr">' +
            (it.p ? won(it.p) : '') +
            '</span><span class="stqn' +
            (it.q <= 0 ? ' zero' : '') +
            '">' +
            it.q +
            '</span><span class="stst">' +
            (K.f === 'exp' ? expTag(c) : badge(it, c)) +
            '</span></button>'
          );
        }).join('')
      : '<p class="muted stempty">일치하는 상품이 없어요.</p>');
  if (r.out.length > n)
    h += '<button class="btn ghost stmore" data-act="stmore">' + (r.out.length - n) + '개 더 보기</button>';
  h = '<p class="small muted stcnt">' + r.out.length + '개</p>' + h;
  return K.f === 'exp' ? '<div class="stexl">' + h + '</div>' : h;
}
function detailPage() {
  return (
    '<div class="top"><button class="back" data-act="stback" aria-label="목록으로">' +
    ic('back') +
    '</button><h2>상품</h2></div><div class="page stdp">' +
    detailHTML() +
    '</div>'
  );
}
function spark(days) {
  var mx = Math.max.apply(
      null,
      days.map((d) => d[1]),
    ),
    w = 300,
    hh = 56,
    bw = w / days.length;
  if (!mx) return '<p class="small muted" style="margin:0">최근 30일 판매가 없어요.</p>';
  return (
    '<svg class="stspark" viewBox="0 0 ' +
    w +
    ' ' +
    (hh + 14) +
    '" preserveAspectRatio="none" role="img" aria-label="최근 30일 판매 수량">' +
    days
      .map(function (d, i) {
        var h = d[1] ? Math.max(2, (d[1] / mx) * hh) : 0;
        return (
          '<rect x="' +
          (i * bw + 1) +
          '" y="' +
          (hh - h) +
          '" width="' +
          (bw - 2) +
          '" height="' +
          h +
          '" rx="1.5"><title>' +
          md(d[0]) +
          ' · ' +
          d[1] +
          '개</title></rect>'
        );
      })
      .join('') +
    '<text x="0" y="' +
    (hh + 12) +
    '">' +
    md(days[0][0]).replace(/ \(.\)/, '') +
    '</text><text x="' +
    w +
    '" y="' +
    (hh + 12) +
    '" text-anchor="end">오늘</text></svg>'
  );
}
function detailHTML() {
  var it = (K.items || []).filter((x) => x.key === K.sel)[0];
  if (!it) return '<p class="muted">상품을 찾지 못했어요.</p>';
  var c = calc(it),
    x = xOf(it.key) || {},
    bc = String(it.b || '').split(/[,\s]+/)[0] || '';
  var h =
    '<div class="std">' +
    (narrow()
      ? ''
      : '<div class="row"><span class="sp"></span><button class="btn sm ghost" data-act="stback">닫기</button></div>') +
    '<h3 class="stdn">' +
    esc(it.n) +
    (it.o ? ' <small>' + esc(it.o) + '</small>' : '') +
    '</h3><p class="small muted stdm">' +
    [it.br, it.v && it.v !== it.br ? it.v : '', it.c, it.p ? won(it.p) + '원' : '']
      .filter(Boolean)
      .map(esc)
      .join(' · ') +
    (bc ? ' · <span class="bcd">' + esc(bc.slice(0, -4)) + '<b>' + esc(bc.slice(-4)) + '</b></span>' : '') +
    '</p>';
  h +=
    '<div class="stkpi"><div><span>재고</span><b class="' +
    (it.q <= 0 ? 'bad' : '') +
    '">' +
    it.q +
    '</b></div><div><span>최근 7일 판매량</span><b>' +
    c.s7 +
    '</b></div><div><span>최근 30일 판매량</span><b>' +
    c.s30 +
    '</b></div></div>' +
    '<p class="small muted" style="margin:0">' +
    badge(it, c) +
    (updLabel() ? ' · 재고 기준 ' + updLabel() : '') +
    '</p>' +
    spark(c.days);
  /* 최소 재고 */
  h +=
    '<section class="stsec"><p class="lbl">최소 재고</p><div class="row"><input class="inp stmin" type="number" inputmode="numeric" min="0" max="99999" id="st-min" value="' +
    (x.min || '') +
    '" placeholder="없음"><span class="small muted">개보다 적어지면 "최소 재고 미만"에 보여요</span></div></section>';
  /* 유통기한 */
  var ex = (x.exp || []).slice().sort((a, b) => (a.d || '').localeCompare(b.d || ''));
  h += '<section class="stsec"><p class="lbl">유통기한</p>';
  ex.forEach(function (e, i) {
    var dd = Math.round((pk(e.d) - pk(today())) / 86400000);
    h +=
      '<div class="stex"><b class="' +
      (dd < 0 ? 'bad' : dd <= EXP_SOON ? 'warn' : '') +
      '">' +
      md(e.d) +
      '</b><span class="small muted">' +
      (dd < 0 ? -dd + '일 지남' : dd === 0 ? '오늘' : 'D-' + dd) +
      (e.q ? ' · ' + e.q + '개' : '') +
      (e.memo ? ' · ' + esc(e.memo) : '') +
      '</span><span class="sp"></span><button class="btn sm ghost" data-act="stexdel" data-v="' +
      esc(e.d + '|' + i) +
      '">삭제</button></div>';
  });
  h +=
    '<div class="row stexadd"><input class="inp" type="date" id="st-exd" aria-label="유통기한"><input class="inp" type="number" inputmode="numeric" min="0" id="st-exq" placeholder="수량(선택)" aria-label="수량"><button class="btn sm" data-act="stexadd">추가</button></div></section>';
  /* 발주 요청에 담기 — 판매 중단 상품은 발주하지 않아요 (원제님 2026-12-10, 다시 팔려면 맨 아래 '판매 재개') */
  if (!featOn('order')) h += '';
  else if (x.stop)
    h +=
      '<section class="stsec"><p class="lbl">발주 요청</p><p class="small muted" style="margin:0">판매 중단 상품이라 발주 요청에 담을 수 없어요.</p></section>';
  else
    h +=
      '<section class="stsec"><p class="lbl">발주 요청</p><div class="row"><input class="inp stmin" type="number" inputmode="numeric" min="1" id="st-oq" value="' +
      Math.max(1, (x.min || 0) - it.q > 0 ? (x.min || 0) - it.q : 1) +
      '" aria-label="담을 수량"><button class="btn sm" data-act="stcart">발주 요청에 담기</button>' +
      (cartCount()
        ? '<button class="btn sm ghost" data-act="stgoorder">담은 ' + cartCount() + '개 보기</button>'
        : '') +
      '</div></section>';
  /* 메모 */
  h +=
    '<section class="stsec"><p class="lbl">메모</p><textarea class="inp" id="st-memo" rows="2" maxlength="300" placeholder="예: 창고 위 선반, 다음 입고 12/10">' +
    esc(x.memo || '') +
    '</textarea></section>';
  /* 판매 중단 · 판매 재개 (원제님 2026-12-04) — 맨 아래 */
  h +=
    '<section class="stsec ststop">' +
    (x.stop
      ? '<p class="small muted" style="margin:0">판매 중단한 상품이에요' +
        (x.stopAt ? ' · ' + md(dk(new Date(x.stopAt))) + '부터' : '') +
        '</p><button class="btn" data-act="stresume">판매 재개</button>'
      : '<button class="btn ghost" data-act="ststop">판매 중단</button>') +
    '</section>';
  return h + '</div>';
}

/* ── 저장 ── */
/* 문서 id: '/' 는 쓸 수 없어서 '_' 로 (읽을 때도 같은 이름으로 찾아요) */

function xOf(key) {
  return K.x[xid(key)];
}
/* 판매 중단 상품인지 (BOARD 상품 구성에서 빼요) */
function isStop(it) {
  return !!((K.x || {})[xid(it.key)] || {}).stop;
}
/* 바꾼 칸만 써요 (다른 사람이 같이 고친 칸을 내 기기의 옛 값으로 덮지 않게) */
function saveX(key, patch) {
  var cur = Object.assign({}, xOf(key) || {});
  Object.keys(patch).forEach((k) => (cur[k] = patch[k]));
  var o = { by: S.u.uid, at: Date.now() },
    up = { by: o.by, at: o.at };
  if (cur.min) o.min = +cur.min;
  if (cur.exp && cur.exp.length) o.exp = cur.exp;
  if (cur.memo) o.memo = String(cur.memo).slice(0, 300);
  if (cur.stop) {
    o.stop = true;
    o.stopAt = cur.stopAt || Date.now();
  }
  Object.keys(patch).forEach(function (k) {
    up[k] = o[k] != null ? o[k] : firebase.firestore.FieldValue.delete();
  });
  K.x[xid(key)] = o;
  K.xv = (K.xv || 0) + 1; /* 저장하자마자 목록 상태도 바뀌게 (rowsAll) */
  var ref = dcol('stockx').doc(xid(key));
  /* 칸이 다 비어도 문서는 남겨요: 통째로 지우기는 관리자만이라 직원의 '판매 재개'가 권한 없음으로 막혔어요 (원제님 2026-12-15) */
  return ref.set(up, { merge: true }).catch(fail);
}

/* ── 클릭 ── */
function stockActs(a, b, id, v) {
  if (orderActs(a, b, id, v)) return true;
  if (rcvActs(a, b, id, v)) return true;
  if (moveActs(a, b, id, v)) return true;
  if (a === 'rcvgo') {
    K.sub = 'rcv';
    S.tpane = 'conv';
    rcvGo('chk', v);
    render();
    return true;
  }
  if (a === 'stsub') {
    K.sub = v;
    S.tpane = 'conv';
    if (v === 'order') orderGo('req');
    if (v === 'rcv') rcvGo('chk');
    if (v === 'mv') moveGo('loss');
    render();
    return true;
  }
  if (a === 'stgoorder') {
    K.sub = 'order';
    S.tpane = 'conv';
    orderGo('req');
    return orderActs('onew', b, id, v);
  }
  if (a === 'stcart') {
    var it0 = (K.items || []).filter((x) => x.key === K.sel)[0],
      oq = Math.max(1, Math.round(+(document.getElementById('st-oq') || {}).value || 1));
    if (it0) cartAdd(it0, oq);
    render();
    return true;
  }
  if (a === 'stpull') {
    pull();
    render();
    return true;
  }
  if (a === 'stf') {
    K.f = v;
    K.more = 0;
    redrawList();
    return true;
  }
  if (a === 'stmore') {
    K.more = (K.more || PAGE) + PAGE;
    redrawList();
    return true;
  }
  if (a === 'stsel') {
    var lm = document.querySelector('.stmain');
    if (narrow() && lm) K.lsc = lm.scrollTop;
    K.sel = v;
    render();
    if (narrow()) {
      var pg = document.querySelector('.main .page');
      if (pg) pg.scrollTop = 0;
    }
    return true;
  }
  if (a === 'stback') {
    K.sel = null;
    render();
    var lm2 = document.querySelector('.stmain');
    if (narrow() && lm2 && K.lsc) lm2.scrollTop = K.lsc;
    return true;
  }
  if (a === 'ststop' && K.sel) {
    saveX(K.sel, { stop: true, stopAt: Date.now() });
    toast('판매 중단했어요 · 필터 "판매 중단"에서 볼 수 있어요');
    render();
    return true;
  }
  if (a === 'stresume' && K.sel) {
    saveX(K.sel, { stop: false, stopAt: null });
    toast('판매를 다시 시작했어요');
    render();
    return true;
  }
  if (a === 'stexadd') {
    var d = document.getElementById('st-exd'),
      q = document.getElementById('st-exq');
    if (!d || !d.value) return (toast('유통기한 날짜를 선택해 주세요'), true);
    var L = ((xOf(K.sel) || {}).exp || []).slice();
    if (L.length >= 30) return (toast('유통기한은 30개까지 적을 수 있어요'), true);
    var e = { d: d.value };
    if (q && +q.value > 0) e.q = +q.value;
    L.push(e);
    saveX(K.sel, { exp: L });
    render();
    return true;
  }
  if (a === 'stexdel') {
    var p = v.split('|'),
      L2 = ((xOf(K.sel) || {}).exp || []).slice().sort((x, y) => (x.d || '').localeCompare(y.d || ''));
    L2.splice(+p[1], 1);
    saveX(K.sel, { exp: L2 });
    render();
    return true;
  }
  return false;
}
/* 목록만 다시 그려요 (검색칸에 쓰던 글·커서를 지키려고) */
function redrawList() {
  var r = document.getElementById('stres');
  if (!r) return render();
  r.innerHTML = resHTML();
  var f = document.getElementById('st-f');
  if (f) f.innerHTML = chipsHTML(K.cnt || {});
}
document.addEventListener('input', function (ev) {
  if (ev.target && ev.target.id === 'st-q') {
    K.q = ev.target.value;
    K.more = 0;
    redrawList();
  }
});
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t || !t.id) return;
  if (t.id === 'st-cat' || t.id === 'st-brand' || t.id === 'st-sort') {
    K[t.id === 'st-cat' ? 'cat' : t.id === 'st-brand' ? 'brand' : 'sort'] = t.value;
    K.more = 0;
    redrawList();
  }
  if (t.id === 'st-min' && K.sel) saveX(K.sel, { min: Math.max(0, Math.min(99999, +t.value || 0)) });
  if (t.id === 'st-memo' && K.sel) saveX(K.sel, { memo: t.value.trim() });
});
/* STOCK 탭을 다시 열면 재고를 새로 읽어요 */
function stockOpened() {
  if (ON) pull();
}
/* 왼쪽 메뉴: 상품 · 발주 · 입고/검수 · 로스/이동 · 정산 (홈 목록과 같은 모양) */
function stockSide() {
  startStock();
  var cur = subNow(),
    on = S.tpane !== 'list' || !narrow(),
    it = function (v, icon, name, n) {
      if (!featOn(SF[v])) return '';
      return (
        '<button class="si' +
        (on && cur === v ? ' on' : '') +
        '" data-act="stsub" data-v="' +
        v +
        '"><span class="hash">' +
        ic(icon) +
        '</span><span class="nm">' +
        name +
        '</span>' +
        (n ? '<span class="cnt">' + (n > 99 ? '99+' : n) + '</span>' : '') +
        '</button>'
      );
    };
  return (
    it('list', 'box', '상품', 0) +
    it('order', 'doc', '발주', orderBadge()) +
    it('rcv', 'check', '입고/검수', rcvBadge()) +
    it('mv', 'fwd', '로스/이동', 0) +
    it('walk', 'users', '동선 기록', 0) +
    it('settle', 'doc', '정산', 0)
  );
}
function invItems() {
  return K.items;
}
/* 바코드(없으면 이름)로 재고 상품 찾기 */
function findItem(b, n) {
  var L = K.items || [],
    bb = String(b || '').trim();
  if (bb)
    for (var i = 0; i < L.length; i++)
      if (
        String(L[i].b || '')
          .split(/[,\s]+/)
          .indexOf(bb) >= 0
      )
        return L[i];
  var k = nn(n);
  return L.filter((x) => x.nn === k)[0] || null;
}
/* 링크(#stock/order)로 들어올 때 */
function stockGo(sub) {
  S.tab = 'stock';
  K.sub = SUBS.indexOf(sub) >= 0 ? sub : 'list';
  S.tpane = 'conv';
  if (K.sub === 'order') orderGo('req');
  if (K.sub === 'rcv') rcvGo('chk');
  if (K.sub === 'mv') moveGo('loss');
}
var SUBS = ['order', 'rcv', 'mv', 'walk', 'settle'];
/* 메뉴 → 기능 (끈 메뉴를 보고 있었으면 켜진 첫 메뉴로) */
var SF = { list: 'inv', order: 'order', rcv: 'rcv', mv: 'mv', walk: 'walk', settle: 'settle' };
function subNow() {
  var c = SUBS.indexOf(K.sub) >= 0 ? K.sub : 'list';
  if (!featOn(SF[c])) c = ['list'].concat(SUBS).filter((x) => featOn(SF[x]))[0] || 'list';
  return (K.sub = c);
}
/* 재고가 바뀌었는지 알아보는 표시 (VMD·BOARD 계산 캐시용 · 이름 바뀜 기록도 같이) */
function invVer() {
  return (
    ((K.meta && (K.meta.hash || K.meta.at || K.meta.upd)) || '') +
    '|' +
    ((K.items || []).length + (K.names ? '.' + K.names.v : '') + (K.brands ? '.' + K.brands.h : '')) +
    '|x' +
    (K.xv || 0)
  );
}
/* 상품 이름 바뀜 (서버 inv/names.al {옛 이름: 상품 ID}, 원제님 2026-12-08)
   매출은 이름으로만 남아서, 포스에서 이름을 고치면 예전 매출이 따로 놀아요 → 옛 이름을 지금 이름으로 바꿔 합쳐요
   nameMap() = {nn(옛 이름): 지금 이름} · 지금 재고에 있는 이름이면 그대로 둬요 */
var NM = { v: null, m: {} };
function nameMap() {
  var v = invVer();
  if (NM.v === v) return NM.m;
  var cur = {},
    byId = {},
    m = {},
    al = (K.names && K.names.al) || {};
  (K.items || []).forEach(function (it) {
    cur[it.nn] = 1;
    if (it.id) byId[it.id] = it.n;
  });
  Object.keys(al).forEach(function (o) {
    var k = nn(o),
      n = byId[al[o]];
    if (n && !cur[k] && nn(n) !== k) m[k] = n;
  });
  NM = { v: v, m: m };
  return m;
}
/* 상품 이름(nn) → 브랜드: 재고 목록에 없는 매출 이름용 (서버 inv/brands = 상품 DB 제조사 · 셀러관리 브랜드명) */
function nameBrand() {
  return (K.brands && K.brands.m) || {};
}
/* 이름 바뀜 기록 그대로 {옛 이름: 상품 ID} (관리 화면 상품 이름 연결) */
function namesAl() {
  return K.names ? K.names.al : null;
}
/* 이름 하나 → 지금 이름 */
/* sales 의 prods{이름: [매출, 수량, 카테고리]} → 옛 이름을 지금 이름으로 합친 새 목록 (바꿀 게 없으면 그대로) */
function fixProds(p) {
  var m = nameMap();
  if (!p) return p;
  var ks = Object.keys(p);
  if (!ks.some((n) => m[nn(n)])) return p;
  var o = {};
  ks.forEach(function (n) {
    var k = m[nn(n)] || n,
      v = p[n];
    if (!o[k]) o[k] = v.slice();
    else
      v.forEach(function (x, i) {
        if (typeof x === 'number') o[k][i] = (+o[k][i] || 0) + x;
      });
  });
  return o;
}
onActs('stock', 70, stockActs);
export {
  stockHTML,
  stockOpened,
  startStock,
  invItems,
  pickHTML,
  invVer,
  findItem,
  stockGo,
  stockSide,
  fixProds,
  namesAl,
  nameBrand,
  isStop,
};
