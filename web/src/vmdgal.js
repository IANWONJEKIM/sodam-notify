/* 🖼 VMD 갤러리 (원제님 2026-12-31 "플라노그램엔 브랜드/상품만 연결하고, 갤러리에는 사진만") — 진열 사진 격자 · 브랜드/상품 검색 · 추가·수정
   gal/{id} {date, ch[{b 브랜드, items[{n,b,id}](비면 브랜드 전체)}], ph[{u,p}], memo, reqId DP 요청, by, at}
   예전 DP 기록(dplog)의 사진도 같이 보여요: 다시 올리지 않고, 누르면 그때 입력한 내용까지 (보기·삭제만)
   사진 없는 상품 = 갤러리 팀이 보는 목록 (등록 과정은 플라노그램과 분리 · 원제님 2026-12-31): 등록된 상품 중 사진이 없거나 옮긴 뒤 새 사진이 없는 것, 블록 순서
   상태 V.gt 'ph' 사진 | 'no' 사진 없는 상품 · V.f = 추가·수정 양식 {id, br{브랜드: [상품]}, ph, memo, q, up, reqId} · V.o = 보고 있는 사진 기록 id */
import { held, hold } from './once.js';
import { onActs } from './acts.js';
import { S, isAdmin } from './state.js';
import { esc, safeUrl, md, nn, today, toast, errMsg } from './util.js';
import { dcol } from './store.js';
import { db } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { upStockPhotos, upProg } from './files.js';
import { invItems } from './invdb.js';
import { who } from './opswho.js';
import { dpFind, dpSum, locLb, rsLb } from '../../functions/vmdrules.js';
import { oldTxt, noPhoto } from '../../functions/vmdlinkrules.js';
import { findBl, blLabel } from '../../functions/vmdmaprules.js';
import { V, vItems, byDate, moveTxt, slim, fail, chips } from './vmdcore.js';
import { mapData } from './vmdmap.js';
import { regDone } from './vmdreg.js';

var MAXPH = 10,
  PAGE = 60;

/* ── 사진이 있는 기록 (갤러리 + 예전 DP 기록) ── */
var A = { g: null, l: null, L: [] };
function photoLogs() {
  if (A.g === V.gal && A.l === V.logs) return A.L;
  A = {
    g: V.gal,
    l: V.logs,
    L: byDate(
      (V.gal || [])
        .map((g) => ({ id: g.id, v: 4, gal: g, date: g.date, at: g.at, by: g.by, ch: g.ch, af: g.ph, why: g.memo }))
        .concat((V.logs || []).filter((l) => (l.af || [])[0] || (l.bf || [])[0])),
    ),
  };
  return A.L;
}
function chOf(l) {
  return l.v === 4 ? l.ch || [] : [{ b: l.brand || '', items: l.items || [] }];
}
/* '브랜드 외 n' · 상품 하나면 상품 이름 */
function nameTxt(l) {
  var C = chOf(l).filter((c) => c.b),
    one = C.length === 1 && (C[0].items || []).length === 1 ? C[0].items[0].n : '';
  return [C.length ? C[0].b + (C.length > 1 ? ' 외 ' + (C.length - 1) : '') : '(브랜드 없음)', one];
}

/* ── 격자 ── */
function galRes() {
  if (!V.gal || !V.logs) return '<p class="muted stempty">사진을 불러오는 중…</p>';
  var q = String(V.gq || '').trim(),
    cur = {};
  if (q) (invItems() || []).forEach((it) => it.id && (cur[it.id] = it.n));
  var L = photoLogs().filter(
      (l) => !q || dpFind(l, q, nn, cur, l.v === 4 ? '' : moveTxt(l) + (l.lk ? ' ' + oldTxt(l) : '')),
    ),
    n = V.more || PAGE;
  if (!L.length)
    return '<p class="muted stempty">' + (q ? '일치하는 사진이 없어요.' : '아직 등록된 사진이 없어요.') + '</p>';
  return (
    '<p class="small muted stcnt">' +
    L.length +
    '건</p><div class="gagr">' +
    L.slice(0, n)
      .map(function (l) {
        var ph = (l.af || []).concat(l.bf || []),
          t = nameTxt(l);
        return (
          '<button class="gat" data-act="gaopen" data-v="' +
          esc(l.id) +
          '"><span class="gai"><img src="' +
          safeUrl(ph[0].u) +
          '" alt="" loading="lazy">' +
          (ph.length > 1 ? '<i>' + ph.length + '</i>' : '') +
          '</span><b>' +
          esc(t[0]) +
          '</b><small class="muted">' +
          md(l.date) +
          (t[1] ? ' · ' + esc(t[1]) : '') +
          '</small></button>'
        );
      })
      .join('') +
    '</div>' +
    (L.length > n ? '<button class="btn ghost stmore" data-act="gamore">더 보기</button>' : '')
  );
}
/* ── 사진 없는 상품 ── */
var N = { p: null, d: null, L: null };
function noList() {
  var P = V.gal && photoLogs(),
    D = P && regDone();
  if (!D) return null;
  if (N.p !== P || N.d !== D) N = { p: P, d: D, L: noPhoto(P, V.logs, D) };
  return N.L;
}
/* 첫 블록끼리 묶어서 지도 번호 순서로 (여러 곳에 있는 상품은 한 번만) */
function noGroups() {
  var W = String(V.gq || '')
      .split(/\s+/)
      .map(nn)
      .filter(Boolean),
    G = {};
  noList().forEach(function (o) {
    var f = o.r.bl.map((id) => findBl(mapData().map, id)).filter(Boolean)[0],
      t = f ? f.fl + ' ' + blLabel(f.fx, f.bl) : '',
      s = nn(o.r.x.br) + '\n' + nn(o.r.x.n) + '\n' + nn(t);
    if (t && W.every((w) => s.indexOf(w) >= 0)) (G[t] = G[t] || []).push(o);
  });
  return Object.keys(G)
    .sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }))
    .map((t) => [t, G[t]]);
}
function noRes() {
  if (!noList()) return '<p class="muted stempty">상품을 불러오는 중…</p>';
  var G = noGroups(),
    n = V.more || PAGE;
  if (!G.length)
    return (
      '<p class="muted stempty">' +
      (V.gq
        ? '일치하는 상품이 없어요.'
        : regDone().length
          ? '등록된 상품에 모두 사진이 있어요.'
          : '아직 블록에 등록된 상품이 없어요.') +
      '</p>'
    );
  return (
    G.slice(0, n)
      .map(
        (g) =>
          '<div class="ocard gano"><div class="ohd"><b class="otl">' +
          esc(g[0]) +
          '</b><button class="btn sm ghost" data-act="ganob" data-v="' +
          esc(g[0]) +
          '">' +
          ic('plus') +
          ' 사진 추가</button></div>' +
          g[1]
            .map(
              (o) =>
                '<p>' +
                esc(o.r.x.n) +
                ' <small class="muted">' +
                esc(o.r.x.br) +
                (o.mv ? ' · ' + md(o.mv) + ' 이동 후 사진 없음' : '') +
                '</small></p>',
            )
            .join('') +
          '</div>',
      )
      .join('') + (G.length > n ? '<button class="btn ghost stmore" data-act="gamore">더 보기</button>' : '')
  );
}
function res() {
  return V.gt === 'no' ? noRes() : galRes();
}
function galHTML() {
  var L = noList();
  return (
    '<div class="ochs">' +
    chips(
      'gatab',
      [
        ['ph', '사진'],
        ['no', '사진 없는 상품' + (L ? ' ' + L.length : '')],
      ],
      V.gt || 'ph',
    ) +
    '</div>' +
    (V.gt === 'no'
      ? '<p class="small muted rhelp">블록에 등록된 상품 중 사진이 없거나, 위치를 옮긴 뒤 새 사진이 없는 상품이에요. 사진을 추가하면 목록에서 빠져요.</p>'
      : '') +
    '<input class="inp stq" id="ga-q" type="search" placeholder="브랜드·상품 검색" autocomplete="off" value="' +
    esc(V.gq || '') +
    '"><div id="ga-res">' +
    res() +
    '</div>'
  );
}
function newBtn() {
  return '<button class="btn sm" data-act="ganew">' + ic('plus') + ' 사진 추가</button>';
}

/* ── 사진 하나 ── */
function photos(L, g) {
  return (
    '<div class="gabig">' +
    L.map(
      (x) =>
        '<a href="' +
        safeUrl(x.u) +
        '" target="_blank" rel="noopener" data-lbg="' +
        g +
        '"><img src="' +
        safeUrl(x.u) +
        '" alt="진열 사진" loading="lazy"></a>',
    ).join('') +
    '</div>'
  );
}
function findRec(id) {
  return photoLogs()
    .concat(V.logs || [])
    .filter((l) => l.id === id)[0];
}
function mine(l) {
  return isAdmin() || l.by === S.u.uid;
}
function openHTML() {
  var l = findRec(V.o),
    back =
      '<div class="stf gahd"><button class="btn ghost sm vpback" data-act="gaback">' +
      ic('back') +
      ' 돌아가기</button>';
  if (!l) return back + '</div><p class="muted stempty">삭제된 기록이에요.</p>';
  var loc = l.gal ? '' : l.v === 4 ? locLb(l.loc) + ' · ' + dpSum(l) : moveTxt(l) || oldTxt(l),
    rs = (l.rs || []).map(rsLb).join(' · ');
  return (
    back +
    '<span class="small muted">' +
    md(l.date) +
    ' · ' +
    esc(l.auto ? '자동 기록' : who(l.by, l.byN)) +
    '</span></div>' +
    ((l.af || []).length ? photos(l.af, 'gaaf') : '') +
    ((l.bf || []).length ? '<p class="lbl">변경 전 사진</p>' + photos(l.bf, 'gabf') : '') +
    '<div class="ocard">' +
    chOf(l)
      .map(
        (c) =>
          '<div class="gatg"><button class="chip" data-act="gabr" data-v="' +
          esc(c.b) +
          '">' +
          esc(c.b || '(브랜드 없음)') +
          '</button><span class="small">' +
          esc((c.items || []).map((x) => x.n).join(', ')) +
          '</span></div>',
      )
      .join('') +
    (loc ? '<p class="small muted">위치 · ' + esc(loc) + '</p>' : '') +
    (rs ? '<p class="small muted">변경 이유 · ' + esc(rs) + '</p>' : '') +
    (l.why ? '<p class="onote">' + esc(l.why) + '</p>' : '') +
    (l.result ? '<p class="onote">결과 · ' + esc(l.result) + '</p>' : '') +
    '</div>' +
    (l.auto || !mine(l)
      ? ''
      : '<div class="row"><button class="btn ghost" data-act="gadel">' +
        (V.odel === l.id ? '삭제 확인' : '삭제') +
        '</button><span class="sp"></span>' +
        (l.gal ? '<button class="btn" data-act="gaedit">수정</button>' : '') +
        '</div>')
  );
}

/* ── 추가·수정 ── */
function open(f) {
  V.f = Object.assign({ id: '', br: {}, ph: [], memo: '', q: '', up: false, reqId: '' }, f);
}
function tags() {
  var f = V.f,
    C = Object.keys(f.br);
  return C.length
    ? C.map((b) =>
        (f.br[b].length ? f.br[b] : [null])
          .map(
            (x) =>
              '<button class="chip gax" data-act="gatgx" data-v="' +
              esc(b) +
              '" data-n="' +
              esc(x ? x.n : '') +
              '" aria-label="' +
              esc(x ? x.n : b) +
              ' 선택 해제">' +
              esc(x ? x.n : b + ' 전체') +
              ic('x') +
              '</button>',
          )
          .join(''),
      ).join('')
    : '<span class="small muted">사진에 보이는 브랜드나 상품을 검색해서 선택해 주세요.</span>';
}
function pickRow(b, x, on) {
  return (
    '<button class="vgpi vri" data-act="gatg" data-v="' +
    esc(b) +
    '" data-n="' +
    esc(x ? x.n : '') +
    '" aria-pressed="' +
    !!on +
    '"><span class="vgck">' +
    ic('check') +
    '</span><span class="vrt">' +
    esc(x ? x.n : b) +
    '<small class="muted">' +
    esc(x ? b : '브랜드 전체') +
    '</small></span></button>'
  );
}
var MAX = 60;
function picks() {
  var f = V.f,
    W = f.q.split(/\s+/).map(nn).filter(Boolean),
    ok = (t) => W.every((w) => t.indexOf(w) >= 0),
    B = {};
  if (!W.length) return '';
  var L = vItems()
    .filter((x) => x.br && ((B[x.br] = 1), ok(nn(x.br) + '\n' + nn(x.n))))
    .sort((a, b) => a.br.localeCompare(b.br, 'ko') || a.n.localeCompare(b.n, 'ko'));
  B = Object.keys(B)
    .filter((b) => ok(nn(b)))
    .sort((a, b) => a.localeCompare(b, 'ko'));
  if (!L.length && !B.length) return '<p class="small muted">일치하는 브랜드나 상품이 없어요.</p>';
  return (
    '<div class="vgpl">' +
    B.map((b) => pickRow(b, null, f.br[b] && !f.br[b].length)).join('') +
    L.slice(0, MAX)
      .map((x) =>
        pickRow(
          x.br,
          x,
          (f.br[x.br] || []).some((y) => y.n === x.n),
        ),
      )
      .join('') +
    '</div>' +
    (L.length > MAX ? '<p class="small muted">상품 ' + L.length + '개 중 ' + MAX + '개만 표시했어요.</p>' : '')
  );
}
function formHTML() {
  var f = V.f;
  return (
    '<div class="row"><button class="btn sm ghost" data-act="gaclose">' +
    ic('back') +
    ' 돌아가기</button></div><div class="ocard rform">' +
    (f.reqId ? '<p class="small muted" style="margin:0">저장하면 DP 요청이 완료돼요 · ' + esc(f.title) + '</p>' : '') +
    '<div class="fld">진열 사진 · ' +
    f.ph.length +
    '/' +
    MAXPH +
    '<div class="rph">' +
    f.ph
      .map(
        (x, i) =>
          '<span class="rphi"><a href="' +
          safeUrl(x.u) +
          '" target="_blank" rel="noopener" data-lbg="gaf"><img src="' +
          safeUrl(x.u) +
          '" alt=""></a><button class="ib" data-act="gaphx" data-v="' +
          i +
          '" aria-label="사진 삭제">' +
          ic('x') +
          '</button></span>',
      )
      .join('') +
    (f.up ? '<span class="rphi up">올리는 중…</span>' : '') +
    (f.ph.length < MAXPH && !f.up
      ? '<button class="rphi add" data-act="gaph">' + ic('image') + '<small>사진</small></button>'
      : '') +
    '</div></div><div class="fld">브랜드·상품<div class="ochs" id="ga-tg">' +
    tags() +
    '</div><input class="inp" id="ga-pq" type="search" autocomplete="off" placeholder="브랜드·상품 검색" value="' +
    esc(f.q) +
    '"><div id="ga-pk">' +
    picks() +
    '</div></div><label class="fld">메모 (선택)<textarea class="inp" id="ga-memo" rows="2" maxlength="500">' +
    esc(f.memo) +
    '</textarea></label><div class="row"><span class="sp"></span><button class="btn" data-act="gasave"' +
    (f.up ? ' disabled' : '') +
    '>저장</button></div></div>'
  );
}
/* 고른 것만 그 자리에서 바꿔요 (검색 글·키보드가 그대로 있게) */
function redo() {
  var t = document.getElementById('ga-tg'),
    p = document.getElementById('ga-pk'),
    sc = p && p.firstElementChild ? p.firstElementChild.scrollTop : 0;
  if (t) t.innerHTML = tags();
  if (p) {
    p.innerHTML = picks();
    if (p.firstElementChild) p.firstElementChild.scrollTop = sc;
  }
}
function toggle(b, n) {
  var f = V.f,
    L = f.br[b];
  if (!n) {
    if (L && !L.length) delete f.br[b];
    else f.br[b] = [];
    return;
  }
  L = L || (f.br[b] = []);
  var i = L.findIndex((x) => x.n === n);
  if (i >= 0) {
    L.splice(i, 1);
    if (!L.length) delete f.br[b];
  } else {
    var x = vItems().filter((q) => q.br === b && q.n === n)[0];
    if (x) L.push(slim(x));
  }
}
function pickPh() {
  var inp = document.getElementById('ga-file');
  if (!inp) {
    inp = document.createElement('input');
    inp.type = 'file';
    inp.id = 'ga-file';
    inp.accept = 'image/*';
    inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var fs = [].slice.call(inp.files || []);
      inp.value = '';
      if (fs.length) upPh(fs);
    });
  }
  inp.click();
}
function upPh(files) {
  var f = V.f;
  if (!f || f.up) return;
  var n = MAXPH - f.ph.length;
  if (files.length > n) toast('사진은 ' + MAXPH + '장까지 등록할 수 있어요');
  files = files.slice(0, n);
  if (!files.length) return;
  f.up = true;
  render();
  upStockPhotos(files, 'stock/dp', upProg).then(
    function (L) {
      f.ph = f.ph.concat(L);
      f.up = false;
      render();
    },
    function (e) {
      f.up = false;
      toast('사진을 올리지 못했어요 · ' + errMsg(e));
      render();
    },
  );
}
function save(btn) {
  var f = V.f,
    t = Date.now(),
    C = Object.keys(f.br);
  if (f.up) return;
  if (!f.ph.length) return toast('진열 사진을 추가해 주세요');
  if (!C.length) return toast('브랜드나 상품을 선택해 주세요');
  if (held('gal')) return;
  var o = {
      ch: C.map((b) => ({ b: b, items: f.br[b] })),
      ph: f.ph,
      memo: f.memo.trim().slice(0, 500),
      updatedAt: t,
    },
    ref = f.id ? dcol('gal').doc(f.id) : dcol('gal').doc(),
    b = db.batch();
  if (f.id) b.update(ref, o);
  else b.set(ref, Object.assign(o, { date: today(), reqId: f.reqId, by: S.u.uid, at: t }));
  if (f.reqId && !f.id) b.update(dcol('dpreq').doc(f.reqId), { st: 'done', doneBy: S.u.uid, doneAt: t, galId: ref.id });
  btn.disabled = true;
  hold('gal', b.commit()).then(
    function () {
      if (V.f === f) V.f = null;
      toast(f.reqId ? '저장했어요 · DP 요청을 완료했어요' : '저장했어요');
      render();
    },
    function (e) {
      btn.disabled = false;
      fail(e);
    },
  );
}
/* DP 요청 → 요청한 상품을 선택해 둔 양식 */
function reqForm(r) {
  var inv = vItems(),
    br = {};
  (r.lines || []).forEach(function (l) {
    var it = inv.filter(
      (x) =>
        (l.b &&
          String(x.b || '')
            .split(/[,\s]+/)
            .indexOf(l.b) >= 0) ||
        nn(x.n) === nn(l.n),
    )[0];
    if (it && it.br) (br[it.br] = br[it.br] || []).push(slim(it));
  });
  open({ br: br, reqId: r.id, title: r.title || '' });
}

/* ── 클릭 ── */
function goBrand(b) {
  V.v = 'gal';
  V.gt = 'ph';
  V.o = '';
  V.gq = b;
  V.more = 0;
}
function galActs(a, b, id, v) {
  if (!/^ga(open|back|new|nob|tab|edit|close|del|br|more|tg|tgx|ph|phx|save)$/.test(a)) return false;
  if (a === 'gasave') return (save(b), true);
  if (a === 'gaph') return (pickPh(), true);
  if (a === 'gatg' || a === 'gatgx') {
    if (V.f) (toggle(v, b.getAttribute('data-n')), redo());
    return true;
  }
  var l = V.o && findRec(V.o);
  if (a === 'gadel') {
    if (!l) return true;
    if (V.odel !== l.id) V.odel = l.id;
    else {
      dcol(l.gal ? 'gal' : 'dplog')
        .doc(l.id)
        .delete()
        .then(function () {
          V.o = V.odel = '';
          toast('삭제했어요');
          render();
        }, fail);
      return true;
    }
  } else V.odel = '';
  if (a === 'gaopen') V.o = v;
  else if (a === 'gaback') V.o = '';
  else if (a === 'ganew') open({});
  else if (a === 'ganob') {
    var g = noGroups().filter((x) => x[0] === v)[0],
      pre = {};
    if (g) g[1].forEach((o) => (pre[o.r.x.br] = pre[o.r.x.br] || []).push(slim(o.r.x)));
    open({ br: pre });
  } else if (a === 'gatab') {
    V.gt = v;
    V.more = 0;
  } else if (a === 'gaclose') V.f = null;
  else if (a === 'gabr') goBrand(v);
  else if (a === 'gamore') V.more = (V.more || PAGE) + PAGE;
  else if (a === 'gaphx') V.f.ph.splice(+v, 1);
  else if (a === 'gaedit' && l && l.gal) {
    var br = {};
    l.gal.ch.forEach((c) => (br[c.b] = (c.items || []).slice()));
    open({ id: l.id, br: br, ph: l.gal.ph.slice(), memo: l.gal.memo || '' });
  }
  render();
  return true;
}
document.addEventListener('input', function (ev) {
  var t = ev.target;
  if (!t) return;
  if (t.id === 'ga-q') {
    V.gq = t.value;
    V.more = 0;
    var e = document.getElementById('ga-res');
    if (e) e.innerHTML = res();
  } else if (V.f && t.id === 'ga-memo') V.f.memo = t.value;
  else if (V.f && t.id === 'ga-pq') {
    V.f.q = t.value;
    var p = document.getElementById('ga-pk');
    if (p) p.innerHTML = picks();
  }
});
onActs('vmdgal', 77, galActs);
export { photoLogs, galHTML, newBtn, openHTML, formHTML, reqForm };
