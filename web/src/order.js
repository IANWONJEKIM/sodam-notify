/* 🛒 STOCK 2단계 · 발주 (2026-12-01)
   - 발주 요청 oreq/{id} {ch, lines[{id, n, b, br, q, q0, x}], memo, st open|checked|ordered|rejected, by, at,
       chkBy, chkAt, changes[{at, by, why, lines[{n, from, to}]}], edits[...], rejWhy, rejBy, rejAt, prevSt,
       poId, poTitle, ordMemo, ordBy, ordAt}
   - 발주서 po/{id} {ch, title, vendor, file, date, eta, memo, phone, email, lines[{id, n, b, o, m, e, p, q, got, st}], st, by, at}
     (엑셀에서 읽은 줄. 검수(got·st)는 다음 단계)
   - 발주 담당 = 관리자 + MD 팀 (규칙이 같은 기준) · 담기(장바구니)는 이 기기에만(localStorage)
   - 알림: 서버 onOreq(새 요청 → 담당) · onOreqUpd(변경·불가·완료 → 요청한 사람) */
import { S, isAdmin, nameOf } from './state.js';
import { esc, toast, errMsg, pad, dk, today, md, nn, n0, won } from './util.js';
import { dcol } from './store.js';
import { db, FV } from './firebase.js';
import { render } from './ui/render.js';
import { ic } from './ui/icons.js';
import { invItems, findItem, isStop } from './stock.js';

var O = { v: 'req', f: 'open', form: null }; /* 발주 화면 상태 */
var ON = false,
  CU = [];
var CH = ['소담상회', '소담이츠', '로컬팝업', '기타 행사'];
var CART_KEY = 'sodam_cart';
var XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';

function noop() {}
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
/* 이름: 앱 계정이 없으면 옮겨 온 이름 */
function who(u, n) {
  return u && S.users[u] ? nameOf(u) : n || '알 수 없음';
}
function isOrderer() {
  return isAdmin() || !!(S.me && (S.me.teams || []).indexOf('MD') >= 0);
}

/* ── 데이터 ── */
function startOrder(UN, soon) {
  if (ON) return;
  ON = true;
  UN.push(function () {
    CU.forEach(function (f) {
      try {
        f();
      } catch {}
    });
    CU = [];
    ON = false;
    O.req = O.po = null;
  });
  CU.push(
    dcol('oreq')
      .orderBy('at', 'desc')
      .limit(400)
      .onSnapshot(function (s) {
        O.req = s.docs.map(function (d) {
          var o = d.data();
          o.id = d.id;
          return o;
        });
        soon();
      }, noop),
  );
  CU.push(
    dcol('po')
      .orderBy('at', 'desc')
      .limit(400)
      .onSnapshot(function (s) {
        O.po = s.docs.map(function (d) {
          var o = d.data();
          o.id = d.id;
          return o;
        });
        soon();
      }, noop),
  );
}
function openReqs() {
  return (O.req || []).filter((r) => r.st === 'open' || r.st === 'checked');
}
/* 담당이 봐야 할 수 (STOCK 발주 탭 숫자) */
function orderBadge() {
  return isOrderer() ? (O.req || []).filter((r) => r.st === 'open' || r.st === 'checked').length : 0;
}

/* ── 담기(장바구니): 이 기기에만 ── */
function cart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY) || '[]');
  } catch {
    return [];
  }
}
function setCart(L) {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(L));
  } catch {}
}
function cartAdd(it, q) {
  var L = cart(),
    i = L.findIndex((x) => x.id === it.id && x.n === it.n);
  if (i >= 0) L[i].q = n0(L[i].q) + q;
  else L.push({ id: it.id || '', n: it.n, b: String(it.b || '').split(/[,\s]+/)[0] || '', br: it.br || '', q: q });
  setCart(L);
  toast(it.n + ' ' + q + '개를 발주 요청에 담았어요');
}
/* 판매가 (지금 재고 목록) · 발주 찾기 결과·담은 목록에 보여요 (원제님 2026-12-16) */
function priceTxt(p) {
  return +p > 0 ? won(+p) + '원' : '—';
}
function linePrice(l) {
  var L = invItems() || [],
    it = (l.id && L.filter((x) => x.id === l.id)[0]) || L.filter((x) => nn(x.n) === nn(l.n))[0];
  return it ? it.p : 0;
}
function cartCount() {
  return cart().length;
}

/* ── 그리기 ── */
var ST_L = {
  open: ['확인 대기', 'warn'],
  checked: ['내용 확인', 'info'],
  ordered: ['발주 완료', 'ok'],
  rejected: ['발주 불가', 'bad'],
};
function brandsOf(r) {
  var o = [];
  (r.lines || []).forEach((l) => {
    var b = l.br || l.m || '';
    if (b && o.indexOf(b) < 0) o.push(b);
  });
  return o;
}
function reqTitle(r) {
  var b = brandsOf(r);
  return b.length ? (b.length > 2 ? b.slice(0, 2).join(', ') + ' 외 ' + (b.length - 2) : b.join(', ')) : '발주 요청';
}
function cls(r) {
  return r.st === 'rejected' ? 'rej' : r.st === 'ordered' ? 'done' : (r.changes || []).length ? 'chg' : 'open';
}
function chPill(c) {
  var i = CH.indexOf(c);
  return c ? '<span class="chp ch' + (i + 1) + '">' + esc(c) + '</span>' : '';
}
function orderHTML() {
  if (O.form) return formHTML();
  if (O.poSel) return poDetailHTML();
  var h =
    '<div class="osub">' +
    [
      ['req', '발주 요청'],
      ['po', '발주서'],
      ['hist', '히스토리'],
    ]
      .map(
        (x) =>
          '<button class="chip" data-act="ov" data-v="' +
          x[0] +
          '" aria-pressed="' +
          (O.v === x[0]) +
          '">' +
          x[1] +
          '</button>',
      )
      .join('') +
    '</div>';
  h +=
    '<div class="obtns"><button class="btn" data-act="onew">' +
    ic('plus') +
    ' 발주 요청' +
    (cartCount() ? ' · 담은 ' + cartCount() + '개' : '') +
    '</button>';
  if (isOrderer()) h += '<button class="btn ghost" data-act="oup">' + ic('file') + ' 엑셀 발주서 올리기</button>';
  h += '</div>';
  if (!O.req) return h + '<p class="muted stempty">불러오는 중…</p>';
  if (O.v === 'po') return h + poListHTML();
  if (O.v === 'hist') return h + histHTML();
  return h + reqListHTML();
}
function reqListHTML() {
  var cn = { open: 0, chg: 0, rej: 0, done: 0 };
  (O.req || []).forEach((r) => cn[cls(r)]++);
  var h =
    '<div class="stf">' +
    [
      ['open', '진행 중'],
      ['chg', '수량 변경'],
      ['rej', '발주 불가'],
      ['done', '발주 완료'],
    ]
      .map(
        (x) =>
          '<button class="chip" data-act="of" data-v="' +
          x[0] +
          '" aria-pressed="' +
          (O.f === x[0]) +
          '">' +
          x[1] +
          ' <b>' +
          cn[x[0]] +
          '</b></button>',
      )
      .join('') +
    '</div><input class="inp stq" id="o-q" type="search" placeholder="상품명 · 브랜드 · 메모 검색" autocomplete="off" value="' +
    esc(O.q || '') +
    '"><div id="ores">' +
    reqResHTML() +
    '</div>';
  return h;
}
function reqResHTML() {
  var q = String(O.q || '')
    .trim()
    .toLowerCase();
  var L = (O.req || []).filter(function (r) {
    if (cls(r) !== O.f) return false;
    if (!q) return true;
    var t = ((r.lines || []).map((l) => l.n + ' ' + (l.br || '')).join(' ') + ' ' + (r.memo || '')).toLowerCase();
    return t.indexOf(q) >= 0;
  });
  if (O.f === 'open' || O.f === 'chg')
    L.sort((a, b) => (a.st === 'checked' ? 1 : 0) - (b.st === 'checked' ? 1 : 0) || a.at - b.at);
  if (!L.length)
    return (
      '<p class="muted stempty">' +
      (q ? '검색에 맞는 요청이 없어요.' : O.f === 'open' ? '진행 중인 발주 요청이 없어요.' : '없어요.') +
      '</p>'
    );
  return L.slice(0, 100).map(reqCard).join('');
}
function reqCard(r) {
  var L = r.lines || [],
    sum = L.reduce((a, l) => a + n0(l.q), 0),
    st = ST_L[r.st] || ST_L.open,
    mine = r.by === S.u.uid,
    od = isOrderer(),
    live = r.st === 'open' || r.st === 'checked';
  var h =
    '<div class="ocard"><div class="ohd">' +
    chPill(r.ch) +
    '<b class="pill ' +
    st[1] +
    '">' +
    st[0] +
    '</b><span class="otl">' +
    esc(reqTitle(r)) +
    '</span><span class="small muted">' +
    L.length +
    '품목 · ' +
    sum +
    '개 · ' +
    esc(who(r.by, r.byN)) +
    ' · ' +
    md(r.at) +
    '</span></div><ul class="olines">' +
    L.map(function (l) {
      var ch = l.q0 != null && n0(l.q0) !== n0(l.q);
      return (
        '<li><span>' +
        esc(l.n) +
        (l.x ? ' <small class="warnt">목록에 없음</small>' : '') +
        (l.br ? ' <small class="muted">' + esc(l.br) + '</small>' : '') +
        (l.po && r.st !== 'ordered' ? ' <small class="okt">✓ 발주됨</small>' : '') +
        '</span><b' +
        (ch ? ' class="warnt"' : '') +
        '>' +
        (ch ? n0(l.q0) + '→' : '') +
        n0(l.q) +
        '개</b></li>'
      );
    }).join('') +
    '</ul>';
  if (r.memo) h += '<p class="onote">요청 메모 · ' + esc(r.memo) + '</p>';
  (r.changes || []).forEach(function (c) {
    h +=
      '<p class="onote">발주 변경 · ' +
      esc(who(c.by, c.byN)) +
      ' · ' +
      (c.lines || []).map((x) => esc(x.n) + ' ' + x.from + '→' + x.to).join(', ') +
      (c.why ? ' · ' + esc(c.why) : '') +
      '</p>';
  });
  (r.edits || []).forEach(function (c) {
    h +=
      '<p class="onote">요청 수정 · ' +
      (c.lines || []).map((x) => esc(x.n) + ' ' + x.from + '→' + (x.to || '빠짐')).join(', ') +
      '</p>';
  });
  if (r.st === 'rejected')
    h += '<p class="onote bad">발주 불가 · ' + esc(who(r.rejBy, r.rejByN)) + ' · ' + esc(r.rejWhy || '') + '</p>';
  if (r.st === 'ordered')
    h +=
      '<p class="onote ok">발주 완료 · ' +
      esc(who(r.ordBy, r.ordByN)) +
      ' · ' +
      md(r.ordAt) +
      (r.poTitle ? ' · ' + esc(r.poTitle) : '') +
      (r.ordMemo ? ' · ' + esc(r.ordMemo) : '') +
      '</p>';
  var b = '';
  if (od && live)
    b +=
      '<button class="btn sm' +
      (r.st === 'checked' ? '' : ' ghost') +
      '" data-act="ochk" data-v="' +
      r.id +
      '" aria-pressed="' +
      (r.st === 'checked') +
      '">' +
      ic('check') +
      ' 내용 확인' +
      (r.chkBy ? ' · ' + esc(who(r.chkBy, r.chkByN)) : '') +
      '</button><button class="btn sm ghost" data-act="ochg" data-v="' +
      r.id +
      '">발주 변경</button><button class="btn sm ghost bad" data-act="orej" data-v="' +
      r.id +
      '">발주 불가</button>';
  if (od && r.st === 'rejected')
    b += '<button class="btn sm ghost" data-act="orundo" data-v="' + r.id + '">발주 불가 취소</button>';
  if (od && r.st === 'ordered')
    b +=
      '<button class="btn sm ghost" data-act="oordx" data-v="' +
      r.id +
      '">' +
      (O.ordx === r.id ? '정말 취소 (발주 전으로)' : '발주 완료 취소') +
      '</button>';
  if (mine && live) b += '<button class="btn sm ghost" data-act="oedit" data-v="' + r.id + '">요청 수정</button>';
  if ((mine || od) && live)
    b +=
      '<button class="btn sm ghost" data-act="odel" data-v="' +
      r.id +
      '">' +
      (O.del === r.id ? '정말 취소' : '요청 취소') +
      '</button>';
  if (r.poId && (O.po || []).some((p) => p.id === r.poId))
    b += '<button class="btn sm ghost" data-act="opo" data-v="' + r.poId + '">발주서 보기</button>';
  if (b) h += '<div class="oact">' + b + '</div>';
  return h + '</div>';
}

/* ── 발주서 ── */
var PO_ST = {
  open: ['검수 전', 'warn'],
  checking: ['검수 중', 'info'],
  issue: ['이슈', 'bad'],
  wait: ['완료 대기', 'warn'],
  done: ['입고 완료', 'ok'],
};
function poListHTML() {
  var L = (O.po || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.at - a.at);
  if (!L.length)
    return (
      '<p class="muted stempty">아직 올린 발주서가 없어요.' +
      (isOrderer() ? ' 위 <b>엑셀 발주서 올리기</b>로 올려요.' : '') +
      '</p>'
    );
  return L.slice(0, 150)
    .map(function (p) {
      var st = PO_ST[p.st] || PO_ST.open,
        L2 = p.lines || [];
      return (
        '<button class="ocard opo" data-act="opo" data-v="' +
        p.id +
        '"><span class="ohd">' +
        chPill(p.ch) +
        '<b class="pill ' +
        st[1] +
        '">' +
        st[0] +
        '</b><span class="otl">' +
        esc(p.title || p.vendor || '발주서') +
        '</span><span class="small muted">' +
        L2.length +
        '품목 · ' +
        L2.reduce((a, l) => a + n0(l.q), 0) +
        '개 · 발주 ' +
        md(p.date) +
        (p.eta ? ' · 입고 예정 ' + md(p.eta) : '') +
        '</span></span></button>'
      );
    })
    .join('');
}
function poDetailHTML() {
  var p = (O.po || []).filter((x) => x.id === O.poSel)[0];
  if (!p)
    return '<p class="muted stempty">발주서를 찾지 못했어요.</p><button class="btn ghost" data-act="opoback">돌아가기</button>';
  var st = PO_ST[p.st] || PO_ST.open,
    L = p.lines || [];
  var h =
    '<div class="row"><button class="btn sm ghost" data-act="opoback">' +
    ic('back') +
    ' 목록</button><span class="sp"></span><button class="btn sm" data-act="rcvgo" data-v="' +
    p.id +
    '">입고·검수에서 열기</button>' +
    (isOrderer()
      ? '<button class="btn sm ghost" data-act="opodel">' + (O.poDel ? '정말 지우기' : '발주서 지우기') + '</button>'
      : '') +
    '</div><div class="ocard"><div class="ohd">' +
    chPill(p.ch) +
    '<b class="pill ' +
    st[1] +
    '">' +
    st[0] +
    '</b><span class="otl">' +
    esc(p.title || '발주서') +
    '</span><span class="small muted">' +
    [
      p.vendor,
      '발주 ' + md(p.date),
      p.eta ? '입고 예정 ' + md(p.eta) : '',
      p.by || p.byN ? who(p.by, p.byN) : '',
      p.file,
    ]
      .filter(Boolean)
      .map(esc)
      .join(' · ') +
    '</span></div>' +
    (p.memo ? '<p class="onote">발주 메모 · ' + esc(p.memo) + '</p>' : '') +
    (p.phone || p.email
      ? '<p class="small muted" style="margin:0">업체 담당 · ' +
        esc([p.phone, p.email].filter(Boolean).join(' · ')) +
        '</p>'
      : '') +
    '<ul class="olines">' +
    L.map(function (l) {
      var got = l.got === '' || l.got == null ? null : n0(l.got);
      return (
        '<li><span>' +
        esc(l.n) +
        (l.o ? ' <small class="muted">' + esc(l.o) + '</small>' : '') +
        (l.b
          ? ' <small class="muted bcd">' +
            esc(String(l.b).slice(0, -4)) +
            '<b>' +
            esc(String(l.b).slice(-4)) +
            '</b></small>'
          : ' <small class="warnt">바코드 없음</small>') +
        '</span><b>' +
        (got != null && got !== n0(l.q) ? '<span class="warnt">' + got + '/</span>' : '') +
        n0(l.q) +
        '개</b></li>'
      );
    }).join('') +
    '</ul><p class="small muted" style="margin:0">품목 ' +
    L.length +
    '개 · 수량 ' +
    L.reduce((a, l) => a + n0(l.q), 0) +
    '개 · 검수는 다음 단계(입고)에서 해요</p></div>';
  return h;
}
/* ── 히스토리: 브랜드 → 상품 → 회차 ── */
function histHTML() {
  var B = {};
  (O.po || []).forEach(function (p) {
    (p.lines || []).forEach(function (l) {
      if (!l.n) return;
      var br = (l.m || p.vendor || '브랜드 미지정').trim(),
        key = l.n + (l.o ? ' · ' + l.o : ''),
        bo = B[br] || (B[br] = { name: br, items: {}, q: 0, g: 0, last: '' }),
        it = bo.items[key] || (bo.items[key] = { n: key, r: [] }),
        q = n0(l.q),
        got = l.got === '' || l.got == null ? (p.st === 'done' ? q : null) : n0(l.got);
      it.r.push({ d: p.date || '', q: q, got: got, po: p.id });
      bo.q += q;
      if (got != null) bo.g += got;
      if ((p.date || '') > bo.last) bo.last = p.date || '';
    });
  });
  var q = String(O.hq || '')
    .trim()
    .toLowerCase();
  var L = Object.keys(B)
    .map((k) => B[k])
    .filter(
      (b) =>
        !q || b.name.toLowerCase().indexOf(q) >= 0 || Object.keys(b.items).some((n) => n.toLowerCase().indexOf(q) >= 0),
    )
    .sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name, 'ko'));
  var h =
    '<input class="inp stq" id="o-hq" type="search" placeholder="브랜드 · 상품명 검색" autocomplete="off" value="' +
    esc(O.hq || '') +
    '"><div id="ohres">';
  if (!L.length) return h + '<p class="muted stempty">발주서 기록이 없어요.</p></div>';
  h += L.slice(0, 80)
    .map(function (b) {
      var its = Object.keys(b.items).map((k) => b.items[k]);
      return (
        '<details class="ocard ohist"' +
        (q ? ' open' : '') +
        '><summary><span class="otl">' +
        esc(b.name) +
        '</span><span class="small muted">상품 ' +
        its.length +
        ' · 발주 ' +
        b.q +
        ' · 입고 ' +
        b.g +
        ' · 최근 ' +
        md(b.last) +
        '</span></summary><ul class="olines">' +
        its
          .map(
            (it) =>
              '<li><span>' +
              esc(it.n) +
              ' <small class="muted">' +
              it.r.length +
              '회</small></span><b class="small">' +
              it.r
                .slice()
                .sort((a, c) => a.d.localeCompare(c.d))
                .map(
                  (r) =>
                    md(r.d).replace(/ \(.\)/, '') + ' ' + r.q + (r.got == null ? '' : r.got !== r.q ? '→' + r.got : ''),
                )
                .join(' · ') +
              '</b></li>',
          )
          .join('') +
        '</ul></details>'
      );
    })
    .join('');
  return h + '</div>';
}

/* ── 양식: 새 요청 · 요청 수정 · 발주 변경 · 발주 불가 · 발주서 올리기 ── */
function formHTML() {
  var f = O.form,
    h = '<div class="row"><button class="btn sm ghost" data-act="oclose">' + ic('back') + ' 돌아가기</button></div>';
  if (f.k === 'new') return h + newFormHTML(f);
  if (f.k === 'up') return h + upFormHTML(f);
  var r = (O.req || []).filter((x) => x.id === f.id)[0];
  if (!r) return h + '<p class="muted">요청을 찾지 못했어요.</p>';
  if (f.k === 'rej')
    return (
      h +
      '<div class="ocard"><h3>발주 불가 · ' +
      esc(reqTitle(r)) +
      '</h3><p class="small muted" style="margin:0">진행 중에서 빠지고 사유와 함께 남아요. 요청한 직원에게 알림이 가요.</p><textarea class="inp" id="of-why" rows="3" maxlength="300" placeholder="예: 업체 단종으로 발주 불가"></textarea><div class="row"><span class="sp"></span><button class="btn bad" data-act="orejsave" data-v="' +
      r.id +
      '">발주 불가로 표시</button></div></div>'
    );
  /* 수정(요청한 사람) · 발주 변경(담당) */
  var chg = f.k === 'chg';
  return (
    h +
    '<div class="ocard"><h3>' +
    (chg ? '발주 변경' : '요청 수정') +
    ' · ' +
    esc(reqTitle(r)) +
    '</h3><p class="small muted" style="margin:0">바뀌는 수량만 고쳐요. 0이면 ' +
    (chg ? '그 상품은 발주하지 않아요.' : '요청에서 빠져요.') +
    (!chg && r.st === 'checked' ? ' 담당자가 이미 확인했으면 다시 확인해요.' : '') +
    '</p><ul class="olines">' +
    (r.lines || [])
      .map(
        (l, i) =>
          '<li><span>' +
          esc(l.n) +
          '</span><input class="inp oq" type="number" inputmode="numeric" min="0" data-oq="' +
          i +
          '" value="' +
          n0(l.q) +
          '" aria-label="' +
          esc(l.n) +
          ' 수량"></li>',
      )
      .join('') +
    '</ul>' +
    (chg
      ? '<textarea class="inp" id="of-why" rows="2" maxlength="300" placeholder="변경 사유 · 예: 업체 재고 부족으로 6개만 가능"></textarea>'
      : '<textarea class="inp" id="of-memo" rows="2" maxlength="300" placeholder="요청 메모">' +
        esc(r.memo || '') +
        '</textarea>') +
    '<div class="row"><span class="sp"></span><button class="btn" data-act="' +
    (chg ? 'ochgsave' : 'oeditsave') +
    '" data-v="' +
    r.id +
    '">저장</button></div></div>'
  );
}
function newFormHTML(f) {
  var L = cart();
  var h =
    '<div class="ocard"><h3>발주 요청</h3><div class="ochs">' +
    CH.map(
      (c, i) =>
        '<button class="chip chpk ch' +
        (i + 1) +
        '" data-act="och" data-v="' +
        esc(c) +
        '" aria-pressed="' +
        (f.ch === c) +
        '">' +
        esc(c) +
        '</button>',
    ).join('') +
    '</div><ul class="olines">' +
    (L.length
      ? L.map(
          (l, i) =>
            '<li><span>' +
            esc(l.n) +
            (l.br ? ' <small class="muted">' + esc(l.br) + '</small>' : '') +
            (l.x ? ' <small class="warnt">목록에 없음</small>' : '') +
            '</span><span class="opr">' +
            priceTxt(linePrice(l)) +
            '</span><span class="oqx"><input class="inp oq" type="number" inputmode="numeric" min="1" data-cq="' +
            i +
            '" value="' +
            n0(l.q) +
            '" aria-label="' +
            esc(l.n) +
            ' 수량"><button class="ib" data-act="ocrm" data-v="' +
            i +
            '" aria-label="빼기">' +
            ic('x') +
            '</button></span></li>',
        ).join('')
      : '<li class="muted">아직 담은 상품이 없어요. 아래에서 찾아 담거나, OPS 상품 화면에서 담아요.</li>') +
    '</ul>';
  /* 상품 찾아 담기 */
  h +=
    '<div class="opick"><input class="inp" id="o-pq" type="search" placeholder="상품 찾아 담기 · 바코드 끝자리·상품명·브랜드" autocomplete="off" value="' +
    esc(f.pq || '') +
    '"><div id="o-pres">' +
    pickRes(f.pq) +
    '</div></div>';
  h +=
    '<details class="oman"' +
    (f.man ? ' open' : '') +
    '><summary class="small muted">목록에 없는 상품 직접 적기</summary><div class="row"><input class="inp" id="o-mb" maxlength="40" placeholder="브랜드" value="' +
    esc(f.mb || '') +
    '"><input class="inp" id="o-mn" maxlength="80" placeholder="상품명" value="' +
    esc(f.mn || '') +
    '"><input class="inp oq" id="o-mq" type="number" inputmode="numeric" min="1" value="' +
    esc(f.mq || '1') +
    '" aria-label="수량"><button class="btn sm" data-act="oman">추가</button></div></details>';
  h +=
    '<textarea class="inp" id="o-memo" rows="2" maxlength="300" placeholder="요청 메모 (선택) · 예: 주말 행사 전에 필요해요">' +
    esc(f.memo || '') +
    '</textarea><div class="row"><span class="small muted">발주 담당(관리자·MD)에게 알림이 가요</span><span class="sp"></span><button class="btn" data-act="osend"' +
    (L.length ? '' : ' disabled') +
    '>요청 보내기</button></div></div>';
  return h;
}
function pickRes(q) {
  q = String(q || '').trim();
  if (!q) return '';
  var dq = q.replace(/\s+/g, ''),
    ws = q.toLowerCase().split(/\s+/).filter(Boolean);
  var M = (invItems() || []).filter(function (it) {
    if (/^\d{3,}$/.test(dq))
      return String(it.b || '')
        .split(/[,\s]+/)
        .some((b) => b.slice(-dq.length) === dq);
    var t = (it.n + ' ' + (it.br || '')).toLowerCase();
    return ws.every((w) => t.indexOf(w) >= 0);
  });
  /* 판매 중단은 발주에서 빼요 (원제님 2026-12-10) */
  var L = M.filter((it) => !isStop(it)),
    nStop = M.length - L.length;
  var stopNote = nStop ? '<p class="small muted">판매 중단 상품 ' + nStop + '개는 뺐어요.</p>' : '';
  if (!L.length) return '<p class="small muted">맞는 상품이 없어요.</p>' + stopNote;
  return (
    stopNote +
    '<div class="opres">' +
    L.slice(0, 8)
      .map(
        (it) =>
          '<button class="str" data-act="opick" data-v="' +
          esc(it.key) +
          '"><span class="stn"><b>' +
          esc(it.n) +
          '</b><small>' +
          esc(it.br || '') +
          '</small></span><span class="stpr">' +
          priceTxt(it.p) +
          '</span><span class="stqn' +
          (it.q <= 0 ? ' zero' : '') +
          '">' +
          it.q +
          '</span><span class="sts">' +
          ic('plus') +
          '</span></button>',
      )
      .join('') +
    '</div>'
  );
}

/* ── 엑셀 발주서 올리기 ── */
var PO_COLS = [
  ['n', '상품명', /상품명|품명|품목명|제품명|item|name/i, true, /상품(?!사진)|품목|제품/],
  ['q', '수량', /^\s*(발주\s*)?수량|qty|입고\s*수량/i, true, /수량|개수|ea/i],
  ['b', '바코드', /바코드|barcode|ean/i, false, /코드|sku/i],
  ['o', '옵션·규격', /옵션|규격|색상|사이즈|option|spec/i, false, null],
  ['p', '실판매가', /실판매가|소비자가|판매가/i, false, /정가|가격/],
  ['e', '기타·유통기한', /기타|비고|유통기한|보관/i, false, null],
  ['m', '업체', /업체|거래처|공급사|브랜드|vendor/i, false, null],
];
function cellS(c) {
  if (c instanceof Date) return dk(c);
  return String(c == null ? '' : c)
    .replace(/\s+/g, ' ')
    .trim();
}
function poParse(rows) {
  var hr = -1;
  for (var r = 0; r < Math.min(rows.length, 40); r++) {
    var row = (rows[r] || []).map(cellS),
      ni = -1,
      qi = -1;
    row.forEach(function (c, j) {
      if (!c || c.length > 30) return;
      if (ni < 0 && (PO_COLS[0][2].test(c) || PO_COLS[0][4].test(c))) ni = j;
      else if (qi < 0 && (PO_COLS[1][2].test(c) || PO_COLS[1][4].test(c))) qi = j;
    });
    if (ni >= 0 && qi >= 0 && ni !== qi) {
      hr = r;
      break;
    }
  }
  var map = {};
  if (hr >= 0) {
    var head = rows[hr].map(cellS),
      used = {};
    [2, 4].forEach(function (pass) {
      PO_COLS.forEach(function (k) {
        if (map[k[0]] != null || !k[pass]) return;
        for (var j = 0; j < head.length; j++) {
          if (used[j] || !head[j] || head[j].length > 30) continue;
          if (k[pass].test(head[j])) {
            map[k[0]] = j;
            used[j] = 1;
            break;
          }
        }
      });
    });
  }
  return { hr: hr, map: map };
}
/* 머리글 위 '업체명 : OOO', '입고 예정일' 같은 칸 */
function poMeta(rows, hr) {
  var out = {},
    want = [
      ['vendor', /^업체명$|^입점사명$|^브랜드명$/],
      ['phone', /담당자\s*연락처/],
      ['email', /담당자\s*e-?mail/i],
      ['eta', /입고\s*예정일/],
    ],
    lim = hr < 0 ? 20 : hr;
  for (var r = 0; r < lim; r++) {
    var row = rows[r] || [];
    for (var j = 0; j < row.length; j++) {
      var c = cellS(row[j]);
      if (!c) continue;
      want.forEach(function (w) {
        if (out[w[0]] != null || !w[1].test(c)) return;
        for (var k = j + 1; k < Math.min(row.length, j + 8); k++) {
          var v = row[k],
            vs = cellS(v);
          if (!vs || vs === ':') continue;
          if (w[0] === 'eta') {
            if (v instanceof Date) out.eta = dk(v);
            else {
              var m = vs.match(/(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/);
              out.eta = m ? m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]) : '';
            }
          } else out[w[0]] = vs;
          break;
        }
      });
    }
  }
  return out;
}
function poLines(U) {
  var rows = U.rows,
    m = U.map,
    out = [],
    lastN = '';
  if (m.n == null || m.q == null) return out;
  var g = (row, k) => (m[k] != null ? cellS(row[m[k]]) : '');
  for (var r = U.hr + 1; r < rows.length; r++) {
    var row = rows[r] || [],
      n0n = g(row, 'n'),
      n = n0n,
      q = parseFloat(String(row[m.q] == null ? '' : row[m.q]).replace(/[^0-9.-]/g, '')),
      first = row.slice(0, 3).map(cellS).join('');
    /* 합계 줄: 상품명 칸이 '합계'·'TOTAL' 그 자체이거나, 상품명이 비고 앞 칸이 합계로 시작할 때만
       ('TOTAL 크림' 같은 상품 이름은 그대로 읽어요) */
    if (
      /^(합\s*계|총\s*계|소\s*계|total|sum|비\s*고)\s*[:：]?$/i.test(n) ||
      (!n && /^(합\s*계|총\s*계|비\s*고|total)/i.test(first))
    )
      break;
    /* 상품명 칸이 병합돼 있으면(옵션별 줄) 아래 줄은 비어 있어요 → 바로 위 상품명을 이어 써요 */
    if (!n && q > 0 && lastN) n = lastN;
    if (n0n) lastN = n0n;
    if (!n || !(q > 0)) continue;
    var bv = m.b != null ? row[m.b] : '',
      b = typeof bv === 'number' ? bv.toFixed(0) : cellS(bv),
      pr = m.p != null ? parseFloat(String(row[m.p] == null ? '' : row[m.p]).replace(/[^0-9.-]/g, '')) : NaN,
      it = findItem(b, n);
    /* 숫자로 저장된 바코드는 앞자리 0 이 빠져요 → 0 을 붙여서도 찾아봐요 */
    if (typeof bv === 'number' && b && (!it || !it.id)) {
      var it0 = findItem('0' + b, '');
      if (
        it0 &&
        String(it0.b || '')
          .split(/[,\s]+/)
          .indexOf('0' + b) >= 0
      ) {
        it = it0;
        b = '0' + b;
      }
    }
    out.push({
      id: (it && it.id) || '',
      n: n,
      b: b,
      o: g(row, 'o'),
      m: g(row, 'm'),
      e:
        m.e != null
          ? String(row[m.e] == null ? '' : row[m.e])
              .trim()
              .slice(0, 200)
          : '',
      p: isFinite(pr) ? pr : '',
      q: q,
      got: '',
      st: '',
    });
  }
  return out;
}
/* 요청 상태 바꾸기: 지금 상태가 기대한 것일 때만 (다른 담당이 먼저 바꿨으면 알려요) */
function reqSt(id, okSt, data) {
  var ref = dcol('oreq').doc(id);
  return db.runTransaction(function (tx) {
    return tx.get(ref).then(function (d) {
      if (!d.exists || okSt.indexOf(d.data().st) < 0)
        throw new Error('그사이 다른 분이 상태를 바꿨어요 · 화면을 다시 확인해 주세요');
      tx.update(ref, data);
    });
  });
}
/* 발주서 줄과 겹치는지 보는 도구 (바코드·상품명·브랜드) */
function hitter(U, L) {
  var bs = {},
    ns = {},
    ms = {};
  L.forEach(function (l) {
    if (l.b) bs[l.b] = 1;
    ns[nn(l.n)] = 1;
    if (l.m) ms[nn(l.m)] = 1;
  });
  if (U.vendor) ms[nn(U.vendor)] = 1;
  return (l) => !!((l.b && bs[l.b]) || ns[nn(l.n)] || (l.br && ms[nn(l.br)]));
}
/* 이 발주서에 담긴 요청 미리 고르기 (바코드·상품명·브랜드가 겹치는 것) */
function autoReqs(U, L) {
  var hit = hitter(U, L);
  return openReqs()
    .filter((r) => (!r.ch || !U.ch || r.ch === U.ch) && (r.lines || []).some((l) => !l.po && hit(l)))
    .map((r) => r.id);
}
/* 요청 줄에서 이 발주서 표시 빼기 · 발주 완료였으면 그 전 상태로 (발주서 지우기·발주 완료 취소) */
function unorder(r, poId) {
  var o = {
    lines: (r.lines || []).map(function (l) {
      if (!l.po || (poId && l.po !== poId)) return l;
      var c = Object.assign({}, l);
      delete c.po;
      return c;
    }),
  };
  if (r.st === 'ordered' && (!poId || r.poId === poId)) {
    o.st = r.chkBy ? 'checked' : 'open';
    ['poId', 'poTitle', 'ordMemo', 'ordBy', 'ordAt'].forEach((k) => (o[k] = FV.delete()));
  }
  return o;
}
/* 발주서 지우기 (발주서 상세 · 입고/검수 둘 다, 원제님 2026-12-15): 이 발주서로 '발주됨' 표시된 요청은 되돌려요(요청이 사라지지 않게)
   화면에 불러온 요청이 최근 400개뿐이라, 끝나지 않은 요청을 서버에서 다시 찾아요 */
function poDel(pid) {
  return dcol('oreq')
    .where('st', 'in', ['open', 'checked', 'ordered'])
    .get()
    .then(function (s) {
      var bd = db.batch();
      bd.delete(dcol('po').doc(pid));
      s.docs.forEach(function (d) {
        var r = Object.assign({ id: d.id }, d.data());
        if (r.poId === pid || (r.lines || []).some((l) => l.po === pid)) bd.update(d.ref, unorder(r, pid));
      });
      return bd.commit();
    });
}
/* 이미 올린 발주서 같은지 (원제님 2026-12-03, 같은 엑셀을 두 번 올린 일이 있어서):
   같은 파일 이름 · 또는 같은 업체에 상품·수량이 똑같은 발주서 → 그 발주서 설명, 없으면 '' */
function lineKey(L) {
  return L.map((l) => (l.id || l.b || l.n) + '×' + l.q)
    .sort()
    .join('|');
}
function dupOf(U, L) {
  var v = (U.vendor || '').trim(),
    k = lineKey(L),
    p = (O.po || []).filter(function (x) {
      if (U.file && x.file === U.file) return true;
      return v && (x.vendor || '').trim() === v && lineKey(x.lines || []) === k;
    })[0];
  if (!p) return '';
  return (p.title || p.vendor || '발주서') + ' · ' + (p.date || '') + ' 올림';
}
function upFormHTML(f) {
  var U = f.U,
    L = poLines(U),
    head = U.hr >= 0 ? U.rows[U.hr] : U.rows[0] || [];
  if (U.title == null) {
    var vs = {};
    L.forEach((l) => l.m && (vs[l.m] = 1));
    var vk = Object.keys(vs);
    U.vendor = (U.meta && U.meta.vendor) || (vk.length === 1 ? vk[0] : '');
    U.eta = (U.meta && U.meta.eta) || '';
    U.title = U.vendor ? U.vendor + ' 입고' : U.file.replace(/\.[^.]+$/, '');
    U.date = today();
    U.ch = U.ch || CH[0];
  }
  if (U.reqs == null) U.reqs = autoReqs(U, L);
  var dupW = dupOf(U, L);
  var nob = L.filter((l) => !l.b).length,
    sum = L.reduce((a, l) => a + l.q, 0);
  var h =
    '<div class="ocard"><h3>발주서 확인' +
    (f.n > 1 ? ' · ' + f.i + '/' + f.n : '') +
    '</h3><p class="small muted" style="margin:0">' +
    esc(U.file) +
    ' · 머리글 ' +
    (U.hr >= 0 ? U.hr + 1 + '번째 줄' : '못 찾음') +
    (U.sheet ? ' · 시트 「' + esc(U.sheet) + '」' : '') +
    '</p><div class="ochs">' +
    CH.map(
      (c, i) =>
        '<button class="chip chpk ch' +
        (i + 1) +
        '" data-act="uch" data-v="' +
        esc(c) +
        '" aria-pressed="' +
        (U.ch === c) +
        '">' +
        esc(c) +
        '</button>',
    ).join('') +
    '</div><div class="ogrid"><label class="fld">발주서 이름<input class="inp" id="up-title" maxlength="60" value="' +
    esc(U.title) +
    '"></label><label class="fld">업체<input class="inp" id="up-vendor" maxlength="40" value="' +
    esc(U.vendor || '') +
    '"></label><label class="fld">발주일<input class="inp" type="date" id="up-date" value="' +
    esc(U.date) +
    '"></label><label class="fld">입고 예정일 (선택)<input class="inp" type="date" id="up-eta" value="' +
    esc(U.eta || '') +
    '"></label></div>';
  h +=
    '<details class="oman"' +
    (U.map.n == null || U.map.q == null ? ' open' : '') +
    '><summary class="small muted">엑셀 열 맞추기' +
    (U.map.n != null && U.map.q != null ? ' · 자동으로 맞췄어요' : ' · 상품명·수량 열을 골라 주세요') +
    '</summary><div class="ogrid">' +
    PO_COLS.map(
      (k) =>
        '<label class="fld">' +
        k[1] +
        (k[3] ? ' *' : '') +
        '<select class="inp" data-map="' +
        k[0] +
        '"><option value="">' +
        (k[3] ? '골라 주세요' : '없음') +
        '</option>' +
        head
          .map(
            (c, j) =>
              '<option value="' +
              j +
              '"' +
              (U.map[k[0]] === j ? ' selected' : '') +
              '>' +
              esc(cellS(c) || j + 1 + '번째 열') +
              '</option>',
          )
          .join('') +
        '</select></label>',
    ).join('') +
    '</div></details>';
  h += '<p class="lbl">미리 보기 · 품목 ' + L.length + '개 · 수량 ' + sum + '개</p>';
  if (nob)
    h +=
      '<p class="small warnt" style="margin:0">바코드가 없는 상품이 ' +
      nob +
      '개 있어요. 입고 전에 자체 바코드를 만들어 붙여야 해요.</p>';
  h += L.length
    ? '<ul class="olines">' +
      L.slice(0, 12)
        .map(
          (l) =>
            '<li><span>' +
            esc(l.n) +
            (l.b ? ' <small class="muted">' + esc(l.b) + '</small>' : ' <small class="warnt">바코드 없음</small>') +
            (l.id ? '' : ' <small class="muted">· 재고 목록에 없음</small>') +
            '</span><b>' +
            l.q +
            '개</b></li>',
        )
        .join('') +
      (L.length > 12 ? '<li class="muted">외 ' + (L.length - 12) + '개</li>' : '') +
      '</ul>'
    : '<p class="muted">상품명과 수량 열을 골라 주세요. 수량이 0이거나 빈 줄, 합계 줄은 빼요.</p>';
  var op = openReqs();
  if (op.length)
    h +=
      '<p class="lbl">발주 완료로 바꿀 요청 · 이 발주서에 담긴 요청을 골라요</p><div class="ochs">' +
      op
        .map(
          (r) =>
            '<button class="chip" data-act="ureq" data-v="' +
            r.id +
            '" aria-pressed="' +
            (U.reqs.indexOf(r.id) >= 0) +
            '">' +
            (r.ch ? '[' + esc(r.ch) + '] ' : '') +
            esc(reqTitle(r)) +
            ' · ' +
            (r.lines || []).length +
            '품목 · ' +
            esc(who(r.by, r.byN)) +
            '</button>',
        )
        .join('') +
      '</div>';
  h +=
    '<textarea class="inp" id="up-memo" rows="2" maxlength="300" placeholder="발주 메모 (선택) · 예: 업체 재고 부족으로 블루는 8개만">' +
    esc(U.memo || '') +
    '</textarea>' +
    (dupW
      ? '<p class="small bad" role="alert" style="margin:0">⚠ 이미 올린 발주서 같아요 · ' +
        esc(dupW) +
        ' · 같은 걸 또 올리는 거면 ' +
        (f.n > 1 ? '건너뛰기' : '돌아가기') +
        '를 눌러 주세요</p>'
      : '') +
    '<div class="row">' +
    (f.n > 1
      ? '<button class="btn ghost" data-act="uskip">건너뛰기</button>'
      : dupW
        ? '<button class="btn ghost" data-act="oclose">돌아가기</button>'
        : '') +
    '<span class="sp"></span><button class="btn' +
    (dupW ? ' danger' : '') +
    '" data-act="usave"' +
    (L.length ? '' : ' disabled') +
    '>' +
    (dupW ? '그래도 올리기' : f.i < f.n ? '올리고 다음' : '발주서 올리기') +
    '</button></div></div>';
  return h;
}
function upKeep() {
  var U = O.form && O.form.U;
  if (!U) return;
  ['title', 'vendor', 'date', 'eta', 'memo'].forEach(function (k) {
    var e = document.getElementById('up-' + k);
    if (e) U[k] = e.value;
  });
}
/* 파일 고르기: 다시 그려도 사라지지 않게 body에 하나 둬요 */
function pickFiles() {
  var inp = document.getElementById('po-file');
  if (!inp) {
    inp = document.createElement('input');
    inp.type = 'file';
    inp.id = 'po-file';
    inp.accept = '.xlsx,.xls,.csv';
    inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var fs = [].slice.call(inp.files || []);
      inp.value = '';
      if (fs.length) readFiles(fs);
    });
  }
  inp.click();
}
function readFiles(files) {
  toast(files.length > 1 ? '엑셀 ' + files.length + '개를 읽는 중이에요…' : '엑셀을 읽는 중이에요…');
  import(/* @vite-ignore */ XLSX_URL).then(
    function (X) {
      Promise.all(
        files.map(function (f) {
          /* CSV는 글자로 읽어요 (한글 깨짐 방지) */
          var csv = /\.csv$/i.test(f.name);
          return (csv ? f.text() : f.arrayBuffer()).then(
            function (buf) {
              var wb = X.read(buf, csv ? { type: 'string', cellDates: true } : { type: 'array', cellDates: true }),
                best = null;
              wb.SheetNames.forEach(function (sn) {
                var rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '', raw: true });
                if (!rows.length) return;
                var pp = poParse(rows);
                if (!best || (best.p.hr < 0 && pp.hr >= 0)) best = { rows: rows, p: pp, sn: sn };
              });
              if (!best) return { bad: f.name };
              return {
                file: f.name,
                rows: best.rows,
                hr: best.p.hr,
                map: best.p.map,
                sheet: best.sn,
                meta: poMeta(best.rows, best.p.hr),
              };
            },
            () => ({ bad: f.name }),
          );
        }),
      ).then(function (list) {
        var ok = list.filter((x) => !x.bad),
          bad = list.filter((x) => x.bad).map((x) => x.bad);
        if (!ok.length) return toast('엑셀(.xlsx) 파일을 읽지 못했어요');
        O.upq = ok.slice(1);
        O.form = { k: 'up', U: ok[0], n: ok.length, i: 1 };
        render();
        if (bad.length) toast('읽지 못해 뺀 파일: ' + bad.join(', '));
      });
    },
    function () {
      toast('엑셀 읽기 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요');
    },
  );
}
function upNext() {
  if (O.upq && O.upq.length) {
    O.form = { k: 'up', U: O.upq.shift(), n: O.form.n, i: O.form.i + 1 };
  } else {
    O.form = null;
    O.v = 'po';
  }
  render();
}
function upSave(btn) {
  upKeep();
  var U = O.form.U,
    L = poLines(U);
  if (!L.length) return;
  btn.disabled = true;
  var ref = dcol('po').doc(),
    t = Date.now(),
    title = (U.title || '').trim() || U.file,
    b = db.batch();
  b.set(ref, {
    ch: U.ch || CH[0],
    title: title,
    vendor: (U.vendor || '').trim(),
    file: U.file,
    date: U.date || today(),
    eta: U.eta || '',
    memo: (U.memo || '').trim().slice(0, 300),
    phone: (U.meta && U.meta.phone) || '',
    email: (U.meta && U.meta.email) || '',
    lines: L,
    st: 'open',
    by: S.u.uid,
    at: t,
  });
  /* 고른 요청: 이 발주서와 겹치는 줄만 '발주됨(po)' 표시 · 모든 줄이 발주됐을 때만 요청이 '발주 완료'
     (겹치는 줄이 하나도 없는데 직접 고른 요청이면 요청 전체를 이 발주서로 봐요) */
  var hit = hitter(U, L),
    nAll = 0,
    nPart = 0;
  (U.reqs || []).forEach(function (id) {
    var r = (O.req || []).filter((x) => x.id === id)[0];
    if (!r || r.st === 'ordered' || r.st === 'rejected') return;
    var any = (r.lines || []).some((l) => !l.po && hit(l)),
      lines = (r.lines || []).map((l) => (!l.po && (!any || hit(l)) ? Object.assign({}, l, { po: ref.id }) : l)),
      done = lines.every((l) => l.po),
      o = { lines: lines };
    if (done) {
      nAll++;
      Object.assign(o, {
        st: 'ordered',
        poId: ref.id,
        poTitle: title,
        ordMemo: (U.memo || '').trim().slice(0, 300),
        ordBy: S.u.uid,
        ordAt: t,
      });
    } else nPart++;
    if (!r.chkBy) {
      o.chkBy = S.u.uid;
      o.chkAt = t;
    }
    b.update(dcol('oreq').doc(id), o);
  });
  b.commit().then(
    function () {
      toast(
        '발주서를 올렸어요 · ' +
          title +
          (nAll ? ' · 요청 ' + nAll + '건 발주 완료' : '') +
          (nPart ? ' · ' + nPart + '건은 일부만 (나머지 상품은 요청에 남아요)' : ''),
      );
      upNext();
    },
    function (e) {
      btn.disabled = false;
      fail(e);
    },
  );
}

/* ── 클릭 ── */
/* 직접 적기 칸: 펼친 상태·적던 글을 기억해요 — 다른 사람 요청이 와서 화면을 다시 그려도 접히거나 지워지지 않게 (검수 C11) */
var MANK = { 'o-mb': 'mb', 'o-mn': 'mn', 'o-mq': 'mq', 'o-memo': 'memo', 'o-pq': 'pq' };
document.addEventListener(
  'toggle',
  function (e) {
    var f = O.form;
    if (f && f.k === 'new' && e.target.classList && e.target.classList.contains('oman')) f.man = e.target.open;
  },
  true,
);
document.addEventListener('input', function (e) {
  var f = O.form,
    k = MANK[e.target.id];
  if (f && f.k === 'new' && k) f[k] = e.target.value;
});
function keepNew() {
  var f = O.form;
  if (!f || f.k !== 'new') return;
  var m = document.getElementById('o-memo'),
    pq = document.getElementById('o-pq');
  if (m) f.memo = m.value;
  if (pq) f.pq = pq.value;
  var L = cart();
  document.querySelectorAll('[data-cq]').forEach(function (e) {
    var l = L[+e.getAttribute('data-cq')];
    if (l) l.q = Math.max(1, Math.round(n0(e.value)) || 1);
  });
  setCart(L);
}
function orderActs(a, b, id, v) {
  if (a === 'ov') {
    O.v = v;
    O.poSel = null;
    render();
    return true;
  }
  if (a === 'of') {
    O.f = v;
    render();
    return true;
  }
  if (a === 'onew') {
    O.form = { k: 'new', ch: O.lastCh || CH[0] };
    render();
    return true;
  }
  if (a === 'oup') return (pickFiles(), true);
  if (a === 'oclose') {
    keepNew();
    O.form = null;
    O.upq = null;
    render();
    return true;
  }
  if (a === 'och') {
    keepNew();
    O.form.ch = O.lastCh = v;
    render();
    return true;
  }
  if (a === 'ocrm') {
    keepNew();
    var L = cart();
    L.splice(+v, 1);
    setCart(L);
    render();
    return true;
  }
  if (a === 'opick') {
    keepNew();
    var it = (invItems() || []).filter((x) => x.key === v)[0];
    if (it) cartAdd(it, 1);
    render();
    return true;
  }
  if (a === 'oman') {
    keepNew();
    var mb = (document.getElementById('o-mb') || {}).value || '',
      mn = (document.getElementById('o-mn') || {}).value || '',
      mq = Math.round(n0((document.getElementById('o-mq') || {}).value));
    if (!mn.trim()) return (toast('상품명을 적어 주세요'), true);
    var L2 = cart();
    L2.push({ id: '', n: mn.trim().slice(0, 80), b: '', br: mb.trim().slice(0, 40), q: mq > 0 ? mq : 1, x: true });
    setCart(L2);
    O.form.man = true;
    O.form.mb = O.form.mn = '';
    O.form.mq = '1';
    render();
    return true;
  }
  if (a === 'osend') {
    keepNew();
    var C = cart();
    if (!C.length) return true;
    b.disabled = true;
    dcol('oreq')
      .add({
        ch: O.form.ch || CH[0],
        lines: C.map(function (l) {
          var o = { id: l.id || '', n: l.n, b: l.b || '', br: l.br || '', q: Math.max(1, Math.round(n0(l.q))) };
          if (l.x) o.x = true;
          return o;
        }),
        memo: String(O.form.memo || '')
          .trim()
          .slice(0, 300),
        st: 'open',
        by: S.u.uid,
        at: Date.now(),
      })
      .then(
        function () {
          setCart([]);
          O.form = null;
          O.f = 'open';
          O.v = 'req';
          toast('발주 요청을 보냈어요');
          render();
        },
        function (e) {
          b.disabled = false;
          fail(e);
        },
      );
    return true;
  }
  var r = (O.req || []).filter((x) => x.id === v)[0];
  if (a === 'ochk' && r) {
    var on = r.st !== 'checked';
    reqSt(
      v,
      [r.st],
      on ? { st: 'checked', chkBy: S.u.uid, chkAt: Date.now() } : { st: 'open', chkBy: '', chkAt: 0 },
    ).catch(fail);
    return true;
  }
  if ((a === 'ochg' || a === 'orej' || a === 'oedit') && r) {
    O.form = { k: a === 'ochg' ? 'chg' : a === 'orej' ? 'rej' : 'edit', id: v };
    render();
    return true;
  }
  if (a === 'orejsave' && r) {
    var why = ((document.getElementById('of-why') || {}).value || '').trim();
    if (!why) return (toast('발주 불가 사유를 적어 주세요'), true);
    reqSt(v, ['open', 'checked'], {
      st: 'rejected',
      prevSt: r.st,
      rejWhy: why.slice(0, 300),
      rejBy: S.u.uid,
      rejAt: Date.now(),
    }).then(function () {
      O.form = null;
      toast('발주 불가로 표시했어요');
      render();
    }, fail);
    return true;
  }
  if (a === 'orundo' && r) {
    dcol('oreq')
      .doc(v)
      .update({ st: r.prevSt || 'open', rejWhy: '', rejBy: '', rejAt: 0 })
      .catch(fail);
    return true;
  }
  if ((a === 'ochgsave' || a === 'oeditsave') && r) {
    var chg = a === 'ochgsave',
      diff = [],
      NL = [];
    (r.lines || []).forEach(function (l, i) {
      var e = document.querySelector('[data-oq="' + i + '"]'),
        nv = e && e.value !== '' ? Math.max(0, Math.round(n0(e.value))) : n0(l.q);
      if (nv !== n0(l.q)) diff.push({ n: l.n, from: n0(l.q), to: nv });
      var o = Object.assign({}, l);
      if (chg) {
        if (nv !== n0(l.q) && o.q0 == null) o.q0 = n0(l.q);
        o.q = nv;
        NL.push(o);
      } else if (nv > 0) {
        o.q = nv;
        NL.push(o);
      }
    });
    if (chg) {
      var w = ((document.getElementById('of-why') || {}).value || '').trim();
      if (!diff.length) return (toast('바뀐 수량이 없어요'), true);
      if (!w) return (toast('변경 사유를 적어 주세요'), true);
      if (NL.every((l) => !l.q)) return (toast('모두 0이면 발주 불가로 표시해 주세요'), true);
      dcol('oreq')
        .doc(v)
        .update({
          lines: NL,
          changes: (r.changes || []).concat([{ at: Date.now(), by: S.u.uid, why: w.slice(0, 300), lines: diff }]),
        })
        .then(function () {
          O.form = null;
          toast('발주 수량을 바꿨어요');
          render();
        }, fail);
    } else {
      var mm = ((document.getElementById('of-memo') || {}).value || '').trim();
      if (!diff.length && mm === (r.memo || '')) return (toast('바뀐 내용이 없어요'), true);
      if (!NL.length) return (toast('모두 0개면 요청 취소를 눌러 주세요'), true);
      dcol('oreq')
        .doc(v)
        .update({
          lines: NL,
          memo: mm.slice(0, 300),
          edits: (r.edits || []).concat([{ at: Date.now(), by: S.u.uid, lines: diff }]),
          st: 'open',
          chkBy: '',
          chkAt: 0,
        })
        .then(function () {
          O.form = null;
          toast(r.st === 'checked' ? '요청을 고쳤어요 · 담당자가 다시 확인해요' : '요청을 고쳤어요');
          render();
        }, fail);
    }
    return true;
  }
  if (a === 'odel' && r) {
    if (O.del !== v) {
      O.del = v;
      render();
      return true;
    }
    O.del = null;
    dcol('oreq').doc(v).delete().catch(fail);
    return true;
  }
  if (a === 'opo') {
    O.poSel = v;
    O.poDel = false;
    O.v = 'po';
    render();
    return true;
  }
  if (a === 'opoback') {
    O.poSel = null;
    render();
    return true;
  }
  /* 발주 완료 취소 (잘못 올렸을 때): 두 번 눌러요 → 발주 전 상태로 */
  if (a === 'oordx') {
    var rx = (O.req || []).filter((x) => x.id === v)[0];
    if (!rx) return true;
    if (O.ordx !== v) {
      O.ordx = v;
      render();
      return true;
    }
    O.ordx = null;
    dcol('oreq')
      .doc(v)
      .update(unorder(rx, rx.poId || ''))
      .then(() => toast('발주 완료를 취소했어요 · 다시 발주 요청에 보여요'), fail);
    return true;
  }
  if (a === 'opodel') {
    if (!O.poDel) {
      O.poDel = true;
      render();
      return true;
    }
    poDel(O.poSel).then(function () {
      O.poSel = null;
      toast('발주서를 지웠어요');
      render();
    }, fail);
    return true;
  }
  if (a === 'uch') {
    upKeep();
    O.form.U.ch = v;
    render();
    return true;
  }
  if (a === 'ureq') {
    upKeep();
    var R = O.form.U.reqs,
      k = R.indexOf(v);
    if (k >= 0) R.splice(k, 1);
    else R.push(v);
    render();
    return true;
  }
  if (a === 'uskip') return (upNext(), true);
  if (a === 'usave') return (upSave(b), true);
  return false;
}
document.addEventListener('input', function (ev) {
  var t = ev.target;
  if (!t) return;
  if (t.id === 'o-q') {
    O.q = t.value;
    var r = document.getElementById('ores');
    if (r) r.innerHTML = reqResHTML();
  }
  if (t.id === 'o-pq' && O.form) {
    O.form.pq = t.value;
    var p = document.getElementById('o-pres');
    if (p) p.innerHTML = pickRes(t.value);
  }
  if (t.id === 'o-hq') {
    O.hq = t.value;
    var keep = t.selectionStart;
    render();
    var e = document.getElementById('o-hq');
    if (e) {
      e.focus();
      try {
        e.setSelectionRange(keep, keep);
      } catch {}
    }
  }
});
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (t && t.hasAttribute && t.hasAttribute('data-map') && O.form && O.form.U) {
    upKeep();
    var U = O.form.U;
    U.map[t.getAttribute('data-map')] = t.value === '' ? null : +t.value;
    U.reqs = null;
    render();
  }
});
function orderGo(sub) {
  O.v = sub || 'req';
  O.form = null;
  O.poSel = null;
}
function poAll() {
  return O.po;
}
export {
  poDel,
  orderHTML,
  orderActs,
  startOrder,
  orderBadge,
  cartAdd,
  cartCount,
  orderGo,
  poAll,
  who,
  isOrderer,
  chPill,
};
/* 에뮬레이터 시험용: 파일 고르기 창 없이 발주서 읽기 */
if (typeof window !== 'undefined' && window.__db) window.__poRead = readFiles;
