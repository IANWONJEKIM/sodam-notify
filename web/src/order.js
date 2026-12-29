/* 🛒 STOCK 2단계 · 발주 (2026-12-01)
   - 발주 요청 oreq/{id} {ch, lines[{id, n, b, br, q, q0, x}], memo, st open|checked|ordered|rejected, by, at,
       chkBy, chkAt, changes[{at, by, why, lines[{n, from, to}]}], edits[...], rejWhy, rejBy, rejAt, prevSt,
       poId, poTitle, ordMemo, ordBy, ordAt}
   - 발주서 po/{id} {ch, title, vendor, file, date, eta, memo, phone, email, lines[{id, n, b, o, m, e, p, q, got, st, xn, xs}], st, by, at}
     xn = 업체가 발주서에 쓴 상품명(우리 상품과 달라서 직접 연결한 줄) · xs = 발주서 한 줄을 여러 상품으로 나눔
     (엑셀에서 읽은 줄. 검수(got·st)는 다음 단계)
   - 발주 담당 = 관리자 + MD 팀 (규칙이 같은 기준) · 담기(장바구니)는 이 기기에만(localStorage)
   - 알림: 서버 onOreq(새 요청 → 담당) · onOreqUpd(변경·불가·완료 → 요청한 사람) */
import { held, hold } from './once.js';
import { listen, unlistenAll } from './listen.js';
import { S } from './state.js';
import { esc, toast, nn, n0, won } from './util.js';
import { dcol } from './store.js';
import { db, FV } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { isOrderer, CH } from './opswho.js';
import { invItems, pickHTML } from './invdb.js';
import { O, reqTitle, fail } from './ordercore.js';
import { linkRes, linkQty, linkAct } from './orderlink.js';
import { poLines, upFormHTML, upKeep, pickFiles, upNext, upSave, upSum, readFiles } from './orderxls.js';
import { reqListHTML, poListHTML, poDetailHTML, histHTML, reqResHTML } from './orderview.js';
var ON = false;
var CART_KEY = 'sodam_cart';

function noop() {}

/* ── 데이터 ── */
function startOrder(UN, soon) {
  if (ON) return;
  ON = true;
  UN.push(function () {
    unlistenAll('order:');
    ON = false;
    O.req = O.po = null;
  });
  listen(
    'order:oreq',
    dcol('oreq').orderBy('at', 'desc').limit(400),
    function (s) {
      O.req = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      soon();
    },
    noop,
  );
  listen(
    'order:po',
    dcol('po').orderBy('at', 'desc').limit(400),
    function (s) {
      O.po = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      soon();
    },
    noop,
  );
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
      '</h3><p class="small muted" style="margin:0">진행 중 목록에서 제외되고 사유와 함께 기록돼요. 요청한 직원에게 알림이 가요.</p><textarea class="inp" id="of-why" rows="3" maxlength="300" placeholder="예: 업체 단종으로 발주 불가"></textarea><div class="row"><span class="sp"></span><button class="btn bad" data-act="orejsave" data-v="' +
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
    '</h3><p class="small muted" style="margin:0">변경할 수량만 수정해요. 0이면 ' +
    (chg ? '그 상품은 발주하지 않아요.' : '요청에서 제외돼요.') +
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
            '" aria-label="삭제">' +
            ic('x') +
            '</button></span></li>',
        ).join('')
      : '<li class="muted">아직 담은 상품이 없어요. 아래에서 검색해 담거나, OPS 상품 화면에서 담아요.</li>') +
    '</ul>';
  /* 상품 찾아 담기 */
  h +=
    '<div class="opick"><input class="inp" id="o-pq" type="search" placeholder="상품 검색 · 바코드 끝자리·상품명·브랜드" autocomplete="off" value="' +
    esc(f.pq || '') +
    '"><div id="o-pres">' +
    pickRes(f.pq) +
    '</div></div>';
  h +=
    '<details class="oman"' +
    (f.man ? ' open' : '') +
    '><summary class="small muted">목록에 없는 상품 직접 입력</summary><div class="row"><input class="inp" id="o-mb" maxlength="40" placeholder="브랜드" value="' +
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
/* 판매 중단은 발주에서 빼요 (원제님 2026-12-10) */
function pickRes(q) {
  return pickHTML(q, 'opick', { price: true, noStop: true });
}
/* 요청 상태 바꾸기: 지금 상태가 기대한 것일 때만 (다른 담당이 먼저 바꿨으면 알려요) */
function reqSt(id, okSt, data) {
  var ref = dcol('oreq').doc(id);
  return db.runTransaction(function (tx) {
    return tx.get(ref).then(function (d) {
      if (!d.exists || okSt.indexOf(d.data().st) < 0)
        throw new Error('다른 사용자가 먼저 상태를 변경했어요 · 화면을 다시 확인해 주세요');
      tx.update(ref, data);
    });
  });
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
    if (!mn.trim()) return (toast('상품명을 입력해 주세요'), true);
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
    if (held('oreq')) return true;
    b.disabled = true;
    hold(
      'oreq',
      dcol('oreq').add({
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
      }),
    ).then(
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
    if (!why) return (toast('발주 불가 사유를 입력해 주세요'), true);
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
      if (!diff.length) return (toast('변경된 수량이 없어요'), true);
      if (!w) return (toast('변경 사유를 입력해 주세요'), true);
      if (NL.every((l) => !l.q)) return (toast('모두 0이면 발주 불가로 표시해 주세요'), true);
      dcol('oreq')
        .doc(v)
        .update({
          lines: NL,
          changes: (r.changes || []).concat([{ at: Date.now(), by: S.u.uid, why: w.slice(0, 300), lines: diff }]),
        })
        .then(function () {
          O.form = null;
          toast('발주 수량을 변경했어요');
          render();
        }, fail);
    } else {
      var mm = ((document.getElementById('of-memo') || {}).value || '').trim();
      if (!diff.length && mm === (r.memo || '')) return (toast('변경된 내용이 없어요'), true);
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
          toast(r.st === 'checked' ? '요청을 수정했어요 · 담당자가 다시 확인해요' : '요청을 수정했어요');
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
      toast('발주서를 삭제했어요');
      render();
    }, fail);
    return true;
  }
  if (/^ul(yes|find|add|new|undo|close|pick)$/.test(a) && O.form && O.form.U) {
    upKeep();
    linkAct(a, v, (k) => (poLines(O.form.U).filter((l) => l.k === k)[0] || {}).q || 0);
    render();
    if (a === 'ulfind' || a === 'uladd')
      setTimeout(() => (document.getElementById('ul-q') || { focus() {} }).focus(), 0);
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
    O.form.U.reqT = 1; /* 직접 고른 뒤에는 상품을 연결해도 그대로 */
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
  if (t.id === 'ul-q' && O.form && O.form.U) {
    O.form.U.lq = t.value;
    var lr = document.getElementById('ul-res');
    if (lr) lr.innerHTML = linkRes(t.value);
  }
  if (t.hasAttribute && t.hasAttribute('data-ulq') && O.form && O.form.U) {
    linkQty(t);
    upSum();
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
    U.lk = {};
    U.lo = '';
    U.reqs = null;
    U.reqT = 0;
    render();
  }
});
function orderGo(sub) {
  O.v = sub || 'req';
  O.form = null;
  O.poSel = null;
}
function reqAll() {
  return O.req;
}
function poAll() {
  return O.po;
}
export { poDel, orderHTML, orderActs, startOrder, orderBadge, cartAdd, cartCount, orderGo, reqAll, poAll };
/* 에뮬레이터 시험용: 파일 고르기 창 없이 발주서 읽기 */
if (typeof window !== 'undefined' && window.__db) window.__poRead = readFiles;
