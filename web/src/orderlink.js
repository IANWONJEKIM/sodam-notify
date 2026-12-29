/* 🔗 발주서 상품 연결 (원제님 2026-12-29) — 발주서 상품명이 우리 상품과 다르면 '이 상품이 맞나요?' 하고 물어봐요
   O.form.U 에만 둬요: lk {줄 이름: [{id, q}] | 'new'} 연결한 것 · lo 검색을 연 줄 · la 상품 추가 중 · lq 검색어 · lg 추정 상품
   계산(일치·추정·저장할 줄) = functions/porules.js · 엑셀 읽기·저장 = orderxls.js · 버튼 = order.js (ul…) */
import { O, openReqs } from './ordercore.js';
import { esc, n0 } from './util.js';
import { K, invItems, isStop, pickHTML } from './invdb.js';
import { ic } from './ui/icons.js';
import { guess, linked, left, badSum, pastOf } from '../../functions/porules.js';

function byId(id) {
  return (invItems() || []).filter((it) => it.id === id)[0] || null;
}
/* 상품 목록이 아직 안 왔는지 (재고가 아예 없는 곳은 기다리지 않아요) */
function loading() {
  return !invItems() && !(K.meta && K.meta.none);
}
/* 추정 상품: 계산이 무거워서 한 번만 (재고·업체·지난 발주서가 바뀌면 다시) */
function cands(U, l) {
  var sig = [K.hash, U.vendor, (O.po || []).length, (O.req || []).length].join('|');
  if (!U.lg || U.lg.sig !== sig) {
    var req = {};
    openReqs().forEach((r) => (r.lines || []).forEach((x) => x.id && (req[x.id] = 1)));
    U.lg = { sig: sig, m: {}, o: { vendor: U.vendor, req: req, past: pastOf(O.po), stop: isStop } };
  }
  return U.lg.m[l.k] || (U.lg.m[l.k] = guess(l, invItems() || [], U.lg.o));
}
/* 저장할 줄 (연결한 줄은 우리 상품명·바코드로) */
function linkedOf(U, L0) {
  return linked(L0, U.lk, byId);
}
/* 아직 저장할 수 없는 까닭 · 없으면 '' */
function linkWait(U, L0) {
  if (loading()) return '상품 목록을 불러오는 중이에요';
  var n = left(L0, U.lk).length;
  if (n) return '확인하지 않은 상품이 ' + n + '개 있어요';
  return badSum(L0, U.lk).length ? '나눈 수량의 합계를 발주 수량과 같게 입력해 주세요' : '';
}
function nameOf(it) {
  return it ? '<b>' + esc(it.n) + '</b>' + (it.br ? ' <small class="muted">' + esc(it.br) + '</small>' : '') : '';
}
function btn(a, v, t, c) {
  return '<button class="btn sm' + (c || '') + '" data-act="' + a + '" data-v="' + esc(v) + '">' + t + '</button>';
}
/* 검색 결과 (검색어가 없으면 비슷한 상품) */
function linkRes(q) {
  var U = O.form.U;
  if (String(q || '').trim()) return pickHTML(q, 'ulpick', { noStop: true });
  var on = U.la && Array.isArray((U.lk || {})[U.lo]) ? U.lk[U.lo] : [],
    L = (((U.lg || {}).m || {})[U.lo] || []).filter((it) => !on.some((x) => x.id === it.id));
  return L.length
    ? '<p class="small muted" style="margin:0">비슷한 상품</p><div class="opres">' + L.map(resRow).join('') + '</div>'
    : '';
}
function resRow(it) {
  return (
    '<button class="str" data-act="ulpick" data-v="' +
    esc(it.key) +
    '"><span class="stn"><b>' +
    esc(it.n) +
    '</b><small>' +
    esc(it.br || '') +
    '</small></span><span></span><span class="stqn">' +
    it.q +
    '</span><span class="sts">' +
    ic('plus') +
    '</span></button>'
  );
}
function rowHTML(U, l) {
  var v = (U.lk || {})[l.k],
    G = cands(U, l),
    open = U.lo === l.k,
    h =
      '<li class="ulrow' +
      (v ? ' ok' : '') +
      '"><div class="ulh"><small class="muted">발주서</small><span>' +
      esc(l.n) +
      (l.o ? ' <small class="muted">' + esc(l.o) + '</small>' : '') +
      '</span><b>' +
      l.q +
      '개</b></div>';
  if (v === 'new')
    h +=
      '<div class="ulb"><span class="uln"><small class="pill">신규 상품</small> 발주서 상품명 그대로 등록해요</span>' +
      btn('ulundo', l.k, '변경', ' ghost') +
      '</div>';
  else if (v && v.length > 1) {
    var sum = v.reduce((a, x) => a + (+x.q || 0), 0);
    h += v
      .map(
        (x, i) =>
          '<div class="ulb"><span class="uln">' +
          nameOf(byId(x.id)) +
          '</span><input class="inp oq" type="number" inputmode="numeric" min="1" data-ulq="' +
          esc(l.k) +
          '" data-i="' +
          i +
          '" value="' +
          (x.q || '') +
          '" aria-label="수량"></div>',
      )
      .join('');
    h +=
      '<div class="ulb"><span class="uln small muted">합계 <span class="ulsum' +
      (sum === l.q ? '' : ' warnt') +
      '" data-q="' +
      l.q +
      '"><b>' +
      sum +
      '</b>/' +
      l.q +
      '개</span></span>' +
      btn('uladd', l.k, '상품 추가', ' ghost') +
      btn('ulundo', l.k, '변경', ' ghost') +
      '</div>';
  } else if (v)
    h +=
      '<div class="ulb"><span class="uln">' +
      nameOf(byId(v[0].id)) +
      '</span><small class="pill ok">연결</small>' +
      (open ? '' : btn('uladd', l.k, '상품 추가', ' ghost')) +
      btn('ulundo', l.k, '변경', ' ghost') +
      '</div>';
  else if (!open)
    h += G.length
      ? '<div class="ulb"><span class="uln"><small class="muted">이 상품이 맞나요?</small> ' +
        nameOf(G[0]) +
        '</span></div><div class="ulbt">' +
        btn('ulyes', l.k, '확인') +
        btn('ulfind', l.k, '다른 상품 선택', ' ghost') +
        '</div>'
      : '<div class="ulb"><span class="uln muted">비슷한 상품이 없어요</span></div><div class="ulbt">' +
        btn('ulfind', l.k, '상품 검색') +
        btn('ulnew', l.k, '신규 상품', ' ghost') +
        '</div>';
  if (open)
    h +=
      '<div class="opick"><input class="inp" id="ul-q" type="search" autocomplete="off" placeholder="상품 검색 · 상품명·브랜드·바코드 끝자리" value="' +
      esc(U.lq || '') +
      '"><div id="ul-res">' +
      linkRes(U.lq) +
      '</div><div class="ulbt">' +
      (U.la ? '' : btn('ulnew', l.k, '신규 상품', ' ghost')) +
      btn('ulclose', l.k, '취소', ' ghost') +
      '</div></div>';
  return h + '</li>';
}
function linkHTML(U, L0) {
  if (!L0.length) return '';
  if (loading()) return '<p class="small muted" style="margin:0">상품 목록을 불러오는 중이에요…</p>';
  var L = L0.filter((l) => !l.id);
  if (!L.length) return '';
  var n = left(L0, U.lk).length;
  return (
    '<p class="lbl">상품 연결 · ' +
    (n ? '<span class="warnt">확인 필요 ' + n + '개</span>' : '모두 확인했어요') +
    '</p><p class="small muted" style="margin:0">상품명이 우리 상품과 다른 품목이에요. 같은 상품인지 확인해 주세요. 우리 상품에 아직 없으면 신규 상품을 선택해요.</p><ul class="ullist">' +
    L.map((l) => rowHTML(U, l)).join('') +
    '</ul>'
  );
}
/* 버튼 (order.js 가 upKeep 한 뒤에 불러요) · qOf 줄 이름 → 발주 수량 */
function linkAct(a, v, qOf) {
  var U = O.form.U,
    lk = U.lk || (U.lk = {}),
    shut = function () {
      U.lo = '';
      U.la = false;
      U.lq = '';
    };
  if (a === 'ulyes') {
    var g = ((U.lg || {}).m || {})[v] || [];
    if (g[0]) lk[v] = [{ id: g[0].id, q: qOf(v) }];
    shut();
  }
  if (a === 'ulfind' || a === 'uladd') {
    shut();
    U.lo = v;
    U.la = a === 'uladd';
  }
  if (a === 'ulnew') {
    lk[v] = 'new';
    shut();
  }
  if (a === 'ulundo') {
    delete lk[v];
    shut();
  }
  if (a === 'ulclose') shut();
  if (a === 'ulpick' && U.lo) {
    var it = (invItems() || []).filter((x) => x.key === v)[0],
      cur = U.la && Array.isArray(lk[U.lo]) ? lk[U.lo] : [];
    if (it && it.id && !cur.some((x) => x.id === it.id)) {
      /* 상품을 추가하면 남은 수량을 새 상품에 (고칠 수 있어요) */
      var rest = qOf(U.lo) - cur.reduce((s, x) => s + (+x.q || 0), 0);
      lk[U.lo] = cur.concat([{ id: it.id, q: rest > 0 ? rest : 0 }]);
    }
    shut();
  }
  if (!U.reqT) U.reqs = null; /* 연결한 상품으로 '발주 완료로 바꿀 요청' 다시 맞추기 */
}
/* 나눈 수량 입력 */
function linkQty(t) {
  var v = (O.form.U.lk || {})[t.getAttribute('data-ulq')],
    x = Array.isArray(v) && v[+t.getAttribute('data-i')];
  if (!x) return;
  x.q = Math.max(0, Math.round(n0(t.value)));
  var s = t.closest('.ulrow').querySelector('.ulsum'),
    sum = v.reduce((a, y) => a + (+y.q || 0), 0);
  s.firstChild.textContent = sum;
  s.classList.toggle('warnt', sum !== +s.getAttribute('data-q'));
}

export { linkHTML, linkedOf, linkWait, linkRes, linkAct, linkQty };
