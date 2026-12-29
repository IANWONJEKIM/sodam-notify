/* 📦 상품·재고 데이터 (stock.js 에서 옮김) — OPS·VMD·BOARD·관리자가 같이 써요
   화면 파일은 가져오지 않아요 · 재고 듣기(startStock) · 상품 찾기(pickHTML) · 옛 이름 합치기(fixProds) */
import { listen, unlistenAll } from './listen.js';
import { addD, today, nn, esc, won } from './util.js';
import { UN, S } from './state.js';
import { dref, dcol } from './store.js';
import { needSales } from './salesdb.js';
import { render } from './redraw.js';
import { hit, xid } from '../../functions/opsrules.js';
import { ic } from './ui/icons.js';

var K = {}; /* STOCK 상태 (S를 불러올 때 쓰지 않아요: 시작 순서 문제) */
var ON = false;
/* 정렬(원제님 2026-12-01): 재고 적은·많은 순, 판매량(최근 7일, 같으면 30일) 적은·많은 순 */
var SORTS = [
  ['qa', '재고 적은 순'],
  ['qd', '재고 많은 순'],
  ['sa', '판매량 적은 순'],
  ['sd', '판매량 많은 순'],
];

/* ── 날짜 ── */
function noop() {}

/* ── 데이터 듣기 ── */
/* 재고를 듣기 시작할 때 같이 듣기 시작할 것 (발주·입고 — stock.js 가 맡겨요) */
var WITH = [];
function withStock(f) {
  WITH.push(f);
}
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
  WITH.forEach((f) => f(UN, soon));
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
/* 판매 중단 상품인지 (BOARD 상품 구성에서 빼요) */
function isStop(it) {
  return !!((K.x || {})[xid(it.key)] || {}).stop;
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

export {
  invVer,
  fixProds,
  K,
  soon,
  startStock,
  SORTS,
  ON,
  withStock,
  invItems,
  pickHTML,
  findItem,
  namesAl,
  nameBrand,
  isStop,
};
