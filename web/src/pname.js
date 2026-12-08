/* 관리 → 데이터 연동 → 🔗 상품 이름 연결 (원제님 2026-12-08) · 관리자만
   매출은 상품 '이름'으로만 남아요(토스 주문엔 상품 ID가 없음). 포스에서 이름을 고치면 예전 매출이 다른 상품처럼 갈라져요.
   - 앞으로 바뀌는 이름: 서버가 재고를 만들 때 상품 ID별로 알아서 이어요 (sheetparse.nameLog → inv/names.al)
   - 그 전에 바뀐 이름: 여기서 '지금 상품에 없는 매출 이름'과 비슷한 지금 상품을 골라 잇기 (서버 pname)
   이어진 옛 이름 매출은 BOARD·OPS·VMD 에서 지금 이름으로 합쳐 보여요 (stock.js nameMap · 매출 기록은 그대로) */
import { fns, firebase } from './firebase.js';
import { esc, toast, today, md } from './util.js';
import { dcol } from './store.js';
import { render } from './ui/render.js';
import { invItems, namesAl, startStock } from './stock.js';

var P = { sales: null, loading: false, busy: '', more: false };
function nn(s) {
  return String(s || '')
    .replace(/\s+/g, '')
    .toLowerCase();
}
function addD(k, n) {
  var p = k.split('-').map(Number),
    d = new Date(p[0], p[1] - 1, p[2] + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
/* 최근 150일 매출 이름 → {n 이름, q 수량, s 매출, c 카테고리, last 마지막 날} */
function loadSales() {
  if (P.loading) return;
  P.loading = true;
  dcol('sales')
    .where(firebase.firestore.FieldPath.documentId(), '>=', addD(today(), -150))
    .get()
    .then(
      function (s) {
        var M = {};
        s.forEach(function (d) {
          var p = d.data().prods || {};
          Object.keys(p).forEach(function (n) {
            var o = M[n] || (M[n] = { n: n, q: 0, s: 0, c: p[n][2] || '', last: '' });
            o.q += +p[n][1] || 0;
            o.s += +p[n][0] || 0;
            if (d.id > o.last) o.last = d.id;
          });
        });
        P.sales = M;
        P.loading = false;
        render();
      },
      function () {
        P.loading = false;
        toast('매출 기록을 불러오지 못했어요');
      },
    );
}
/* 글자 두 개씩 겹치는 정도 (0~1) */
function bigr(s) {
  var o = {};
  for (var i = 0; i < s.length - 1; i++) o[s.slice(i, i + 2)] = (o[s.slice(i, i + 2)] || 0) + 1;
  return o;
}
function sim(a, B, bl) {
  var A = bigr(a),
    al = Math.max(0, a.length - 1),
    hit = 0;
  if (!al || !bl) return 0;
  for (var k in A) if (B[k]) hit += Math.min(A[k], B[k]);
  return (2 * hit) / (al + bl);
}
var CUT = 0.55;
function opened() {
  try {
    return !!(JSON.parse(localStorage.getItem('sodam_cfold') || '{}') || {}).pname;
  } catch {
    return false;
  }
}
function cands() {
  var items = (invItems() || []).filter((it) => it.id),
    cur = {},
    al = namesAl() || {},
    linked = {};
  items.forEach((it) => (cur[it.nn] = 1));
  Object.keys(al).forEach((o) => (linked[nn(o)] = 1));
  var pre = items.map((it) => ({ it: it, B: bigr(it.nn), bl: Math.max(0, it.nn.length - 1) }));
  var out = [],
    none = 0;
  Object.keys(P.sales || {}).forEach(function (n) {
    var x = P.sales[n],
      k = nn(n);
    if (cur[k] || linked[k] || !(x.q > 0)) return;
    var top = pre
      .map((p) => ({ it: p.it, sc: sim(k, p.B, p.bl) + (x.c && p.it.c === x.c ? 0.03 : 0) }))
      .filter((p) => p.sc >= CUT)
      .sort((a, b) => b.sc - a.sc)
      .slice(0, 3);
    if (!top.length) return none++;
    out.push({ x: x, top: top });
  });
  out.sort((a, b) => b.top[0].sc - a.top[0].sc || b.x.s - a.x.s);
  return { out: out, none: none };
}
function call(d, ok) {
  P.busy = d.old;
  render();
  return fns
    .httpsCallable('pname')(d)
    .then(
      function (r) {
        var x = r.data || {};
        toast(x.err || ok);
      },
      function (e) {
        toast('하지 못했어요 · ' + ((e && e.message) || ''));
      },
    )
    .then(function () {
      P.busy = '';
      render();
    });
}
export function pnameHTML() {
  var h =
    '<div class="card conncard" id="pnadm"><h3>🔗 상품 이름 연결 <span class="small muted">옛 이름 매출을 지금 상품에</span></h3>' +
    '<p class="small muted" style="margin:0">매출은 상품 이름으로만 남아서, 포스에서 이름을 고치면 예전 매출이 따로 보여요. 이제부터 바뀌는 이름은 서버가 상품 ID로 알아서 이어요. 그 전에 바뀐 이름은 아래에서 이어 주세요 — BOARD·OPS·VMD 에서 지금 이름으로 합쳐 보여요(매출 기록은 그대로).</p>';
  /* 펼쳤을 때만 매출을 불러와요 (접기·펼치기 = conn.js fold, 기억 sodam_cfold) */
  if (!opened()) return h + '</div>';
  startStock();
  var items = invItems();
  if (!P.sales && !P.loading) loadSales();
  if (!P.sales || !items || namesAl() === null)
    return h + '<p class="small muted" style="margin:0">불러오는 중…</p></div>';
  var byId = {};
  items.forEach((it) => it.id && (byId[it.id] = it.n));
  var al = namesAl() || {},
    ks = Object.keys(al).sort();
  if (ks.length) {
    h += '<p class="small" style="margin:4px 0 0"><b>이어진 이름 ' + ks.length + '개</b></p><div class="pnlist">';
    ks.forEach(function (o) {
      var s = (P.sales || {})[o];
      h +=
        '<div class="pnrow"><span class="pnold">' +
        esc(o) +
        '</span><span class="pnto">→ ' +
        esc(byId[al[o]] || '(지금 없는 상품 ' + al[o] + ')') +
        '</span>' +
        (s ? '<span class="small muted">' + s.q + '개</span>' : '') +
        '<button class="btn sm ghost" data-act="pnoff" data-v="' +
        esc(o) +
        '"' +
        (P.busy === o ? ' disabled' : '') +
        '>끊기</button></div>';
    });
    h += '</div>';
  }
  var C = cands(),
    L = P.more ? C.out : C.out.slice(0, 15);
  h +=
    '<p class="small" style="margin:6px 0 0"><b>이을 후보 ' +
    C.out.length +
    '개</b> <span class="muted">· 최근 150일 매출 이름 중 지금 상품에 없는 것 · 비슷한 순</span></p>';
  if (!C.out.length) h += '<p class="small muted" style="margin:0">이을 후보가 없어요.</p>';
  else h += '<div class="pnlist">';
  L.forEach(function (r, i) {
    var x = r.x;
    h +=
      '<div class="pnrow"><span class="pnold">' +
      esc(x.n) +
      '</span><span class="small muted">' +
      x.q +
      '개 · ' +
      md(x.last) +
      '</span><span class="pnto">→ ' +
      (r.top.length > 1
        ? '<select class="inp sm" id="pn-' +
          i +
          '" aria-label="이을 상품">' +
          r.top.map((t) => '<option value="' + esc(t.it.id) + '">' + esc(t.it.n) + '</option>').join('') +
          '</select>'
        : '<b>' + esc(r.top[0].it.n) + '</b>') +
      '</span><button class="btn sm" data-act="pnon" data-v="' +
      esc(x.n) +
      '" data-id="' +
      esc(r.top[0].it.id) +
      '" data-i="' +
      i +
      '"' +
      (P.busy === x.n ? ' disabled' : '') +
      '>잇기</button></div>';
  });
  if (C.out.length) h += '</div>';
  if (C.out.length > 15)
    h +=
      '<button class="btn sm ghost" data-act="pnmore">' +
      (P.more ? '접기' : '후보 ' + (C.out.length - 15) + '개 더 보기') +
      '</button>';
  if (C.none)
    h +=
      '<p class="small muted" style="margin:0">비슷한 지금 상품이 없는 이름 ' +
      C.none +
      '개는 뺐어요 (판매가 끝난 상품 등).</p>';
  return h + '</div>';
}
export function pnameActs(a, b) {
  if (a === 'pnmore') return ((P.more = !P.more), render(), true);
  if (a === 'pnon') {
    var sel = document.getElementById('pn-' + b.getAttribute('data-i')),
      id = sel ? sel.value : b.getAttribute('data-id');
    return (call({ old: b.getAttribute('data-v'), id: id }, '이었어요'), true);
  }
  if (a === 'pnoff') return (call({ old: b.getAttribute('data-v'), id: '' }, '끊었어요'), true);
  return false;
}
