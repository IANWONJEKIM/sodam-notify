/* 📦 OPS 상품 목록 계산 (검수 4단계 2026-12-20, web/src/stock.js 에서 옮김)
   상품 상태(판매 중단·품절·최소 재고 미만) = 상품 목록 화면과 매일 11시 업무 알림(bizrules.stockAlerts)이 같은 함수 · 테스트 tests/ops.test.js
   날짜는 글('YYYY-MM-DD')로만 셈 · 다른 모듈을 불러오지 않아요 (CI 는 functions 패키지를 안 깔아요) */

function ut(k) {
  var p = String(k).split('-');
  return Date.UTC(+p[0], +p[1] - 1, +p[2]);
}
function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
function back(k, n) {
  var d = new Date(ut(k) - n * 864e5);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}
/* stockx 문서 id (상품 키의 / 를 _ 로) */
export function xid(key) {
  return String(key).replace(/\//g, '_');
}
/* 상품 상태: m 재고 관리 · q 재고 · x stockx {min, stop}
   판매 중단이면 품절·재고 부족으로 세지 않아요 · 최소 재고는 '미만'일 때 (원제님 2026-12-03) · 품절이면 '최소 재고 미만'에 안 넣음 */
export function stockSt(m, q, x) {
  x = x || {};
  if (x.stop) return 'stop';
  if (m && q <= 0) return 'out';
  if (x.min && q < x.min) return 'min';
  return '';
}
/* 상품 하나: by{날짜: 판매 수량} (옛 이름 매출까지 합친 것) · today
   → s7·s30 최근 판매 · days 30일 그래프 · exps 유통기한 모두 [{d 날짜, dd 남은 날(지난 건 음수), q 수량}] 가까운 순 · exp·expD 그중 가장 가까운 것 · st 상태 */
export function invCalc(it, x, by, today) {
  by = by || {};
  var s7 = 0,
    s30 = 0,
    days = [];
  for (var i = 29; i >= 0; i--) {
    var k = back(today, i),
      q = by[k] || 0;
    days.push([k, q]);
    s30 += q;
    if (i < 7) s7 += q;
  }
  x = x || {};
  var exps = (x.exp || [])
    .filter((e) => e && e.d)
    .map((e) => ({ d: e.d, dd: Math.round((ut(e.d) - ut(today)) / 864e5), q: +e.q || 0 }))
    .sort((a, b) => a.dd - b.dd);
  return {
    s7: s7,
    s30: s30,
    min: x.min || 0,
    exps: exps,
    exp: exps.length ? exps[0].d : undefined,
    expD: exps.length ? exps[0].dd : null,
    st: stockSt(it.m, it.q, x),
    days: days,
    stop: !!x.stop,
  };
}
/* 🚚 발주대기·입고예정 (원제님 2026-12-29): 상품 목록의 상태 글자만 바뀌고 재고 수량·거르기 숫자·11시 알림은 그대로
   - 'in' 입고예정 = 입고/검수에 올라간 발주서의 상품. 검수가 끝나도 'POS 재고' 작업을 마치기 전까지 (그전엔 POS 수량이 그대로라 다시 발주할 수 있어서)
   - 'wait' 발주대기 = 아직 발주 전인 발주 요청(확인 전·확인함)의 상품 · 둘 다면 입고예정
   - 소담상회 것만 (소담이츠·팝업·행사 물량은 매장 재고로 들어오지 않아요)
   - 상품 맞추기: 상품 ID → 바코드 → 이름(nn = 띄어쓰기 등을 뺀 이름, it.nn 과 같은 함수) */
function ours(d) {
  return !d.ch || d.ch === '소담상회';
}
export function posComing(pos) {
  var P = pos || [],
    done = P.filter((p) => p.st === 'done')
      .sort((a, b) => (b.at || 0) - (a.at || 0))
      .slice(0, 80) /* 작업 목록과 같은 기준 (rcv.js workPO) */
      .filter((p) => !(p.tasks && (p.tasks.dp || p.tasks.pos)));
  return P.filter((p) => ['open', 'checking', 'wait', 'issue'].indexOf(p.st) >= 0)
    .concat(done)
    .filter(ours);
}
export function orderMarks(items, reqs, pos, nn) {
  var id = {},
    bc = {},
    nm = {},
    M = {};
  (items || []).forEach(function (it) {
    if (it.id) id[it.id] = it.key;
    String(it.b || '')
      .split(/[,\s]+/)
      .forEach((b) => b && !bc[b] && (bc[b] = it.key));
    if (it.nn && !nm[it.nn]) nm[it.nn] = it.key;
  });
  var keyOf = (l) => id[l.id] || bc[String(l.b || '').trim()] || nm[nn(l.n)];
  var live = (l) => +l.q > 0 || +l.got > 0; /* 0개로 변경한 상품은 빼요 */
  var put = function (docs, v) {
    docs.forEach(function (d) {
      (d.lines || []).forEach(function (l) {
        var k = live(l) && keyOf(l);
        if (k) M[k] = v;
      });
    });
  };
  put(
    (reqs || []).filter((r) => (r.st === 'open' || r.st === 'checked') && ours(r)),
    'wait',
  );
  var come = posComing(pos),
    odd = {};
  put(come, 'in');
  /* 발주서엔 업체가 쓴 상품명이 들어와서 우리 상품과 안 이어지는 줄이 있어요 (원제님 2026-12-29)
     → 그런 발주서는, 그 발주서로 발주된 요청의 상품(우리 상품 번호)도 입고예정으로 */
  come.forEach(function (p) {
    if ((p.lines || []).some((l) => live(l) && !keyOf(l))) odd[p.id] = 1;
  });
  put(
    (reqs || [])
      .filter((r) => r.st !== 'rejected' && ours(r))
      .map((r) => ({ lines: (r.lines || []).filter((l) => l.po && odd[l.po]) })),
    'in',
  );
  return M;
}
/* 거르기: live 판매 중(판매 중단 뺀 전부) · all · out 품절 · min 최소 재고 미만 · exp 유통기한 적힌 것(판매 중단 뺌, 원제님 2026-12-24) · stop 판매 중단 */
export const FILTER_IDS = ['live', 'all', 'out', 'min', 'exp', 'stop'];
export function passF(c, f) {
  if (f === 'all') return true;
  if (f === 'live') return !c.stop;
  if (f === 'out') return c.st === 'out';
  if (f === 'min') return c.st === 'min';
  if (f === 'exp') return c.expD !== null && !c.stop;
  if (f === 'stop') return c.stop;
  return true;
}
/* 상품 찾기: 숫자 3자리 이상 = 바코드 끝자리(8자리 이상이면 통째로도) · 글 = 이름·브랜드·종류·카테고리에 낱말이 모두 */
export function hit(it, q) {
  q = String(q || '').trim();
  if (!q) return true;
  var dq = q.replace(/\s+/g, '');
  if (/^\d{3,}$/.test(dq))
    return String(it.b || '')
      .split(/[,\s]+/)
      .some((b) => b.slice(-dq.length) === dq || (dq.length >= 8 && b === dq));
  var t = (it.n + ' ' + (it.br || '') + ' ' + (it.v || '') + ' ' + (it.c || '')).toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => t.indexOf(w) >= 0);
}
/* 목록: rows [{it, c}] · o {cat, brand, q 찾기, f 거르기, sort qa|qd|sa|sd} → {out 보일 줄, cnt{거르기: 수}}
   유통기한 거르기는 가까운 날(지난 것) 먼저 · 판매량 = 최근 7일, 같으면 30일 · 같으면 이름 순 */
export function invList(rows, o) {
  var cnt = {};
  FILTER_IDS.forEach((f) => (cnt[f] = 0));
  var base = rows.filter((x) => (!o.cat || x.it.c === o.cat) && (!o.brand || x.it.br === o.brand) && hit(x.it, o.q));
  base.forEach(function (x) {
    FILTER_IDS.forEach(function (f) {
      if (passF(x.c, f)) cnt[f]++;
    });
  });
  var out = base.filter((x) => passF(x.c, o.f));
  out.sort(function (a, b) {
    var nmc = a.it.n.localeCompare(b.it.n, 'ko');
    if (o.f === 'exp') return a.c.expD - b.c.expD || nmc;
    if (o.sort === 'sd') return b.c.s7 - a.c.s7 || b.c.s30 - a.c.s30 || nmc;
    if (o.sort === 'sa') return a.c.s7 - b.c.s7 || a.c.s30 - b.c.s30 || nmc;
    if (o.sort === 'qd') return b.it.q - a.it.q || nmc;
    return a.it.q - b.it.q || b.c.s7 - a.c.s7 || nmc;
  });
  return { out: out, cnt: cnt };
}

/* 📉 로스 한 건의 상품들 (원제님 2026-12-24 여러 개): 새 기록 = lines[{id,n,b,br,q}] · 예전 기록(pid·n·b·q)은 한 줄로 */
export function lossLines(r) {
  if (r && Array.isArray(r.lines) && r.lines.length) return r.lines;
  return r && r.n ? [{ id: r.pid || '', n: r.n, b: r.b || '', br: '', q: r.q }] : [];
}
export function lossQty(r) {
  return lossLines(r).reduce((a, l) => a + (Math.round(+l.q) || 0), 0);
}
/* 제목: 한 개 = 상품명 · 여러 개 = '브랜드 3품목' (브랜드가 섞이면 '첫 상품 외 2품목') */
export function lossTitle(r) {
  const L = lossLines(r);
  if (L.length < 2) return L.length ? L[0].n : '';
  const br = L[0].br;
  return br && L.every((l) => l.br === br) ? br + ' ' + L.length + '품목' : L[0].n + ' 외 ' + (L.length - 1) + '품목';
}
/* 업무 알림 카드의 상품·수량 줄 */
export function lossKv(r) {
  const L = lossLines(r),
    q = lossQty(r);
  if (L.length < 2)
    return [
      ['상품', L.length ? L[0].n : ''],
      ['수량', q ? q + '개' : ''],
    ];
  const V = L.slice(0, 20).map((l) => [l.n, (Math.round(+l.q) || 0) + '개']);
  if (L.length > 20) V.push(['그 밖에', L.length - 20 + '품목']);
  return V.concat([['합계', L.length + '품목 ' + q + '개']]);
}
