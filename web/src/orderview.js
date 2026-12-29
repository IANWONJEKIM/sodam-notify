/* 🛒 발주 요청·발주서·히스토리 화면 (order.js 에서 나눔) */
import { esc, md, n0 } from './util.js';
import { O, reqTitle } from './ordercore.js';
import { S } from './state.js';
import { ic } from './ui/icons.js';
import { isOrderer, who, chPill } from './opswho.js';

/* ── 그리기 ── */
var ST_L = {
  open: ['확인 대기', 'warn'],
  checked: ['내용 확인', 'info'],
  ordered: ['발주 완료', 'ok'],
  rejected: ['발주 불가', 'bad'],
};
function cls(r) {
  return r.st === 'rejected' ? 'rej' : r.st === 'ordered' ? 'done' : (r.changes || []).length ? 'chg' : 'open';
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
      (c.lines || []).map((x) => esc(x.n) + ' ' + x.from + '→' + (x.to || '누락')).join(', ') +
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
      (O.ordx === r.id ? '취소 확인 (발주 전으로)' : '발주 완료 취소') +
      '</button>';
  if (mine && live) b += '<button class="btn sm ghost" data-act="oedit" data-v="' + r.id + '">요청 수정</button>';
  if ((mine || od) && live)
    b +=
      '<button class="btn sm ghost" data-act="odel" data-v="' +
      r.id +
      '">' +
      (O.del === r.id ? '취소 확인' : '요청 취소') +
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
    '">입고/검수에서 열기</button>' +
    (isOrderer()
      ? '<button class="btn sm ghost" data-act="opodel">' + (O.poDel ? '삭제 확인' : '발주서 삭제') + '</button>'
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
        (l.xn ? ' <small class="muted">발주서 표기 · ' + esc(l.xn) + '</small>' : '') +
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

export { reqListHTML, poListHTML, poDetailHTML, histHTML, reqResHTML };
