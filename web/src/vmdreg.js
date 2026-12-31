/* 📍 블록에 상품 등록 (원제님 2026-12-30 "구역 순서로, 다음 블록은 작업자가 선택") — 매장 지도 → 구역 → 블록 → 상품 등록 · 계산·저장 모양 = functions/vmdlinkrules.js
   저장하면 vmd/items(상품마다 있는 블록) + vmd/place(지도 배치) + 그 상품의 플라노그램 전 DP 기록 + 이동 기록(자동)을 한 트랜잭션으로
   미등록 상품 = 재고가 있는데 어느 블록에도 없는 상품 (매장 지도 위 버튼) */
import { held, hold } from './once.js';
import { onActs } from './acts.js';
import * as L from '../../functions/vmdlinkrules.js';
import * as P from '../../functions/vmdmaprules.js';
import { S, narrow } from './state.js';
import { esc, nn, toast, errMsg } from './util.js';
import { dref, dcol } from './store.js';
import { db, firebase } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { play } from './motion.js';
import { invVer, invItems, isStop } from './invdb.js';
import { V, vItems, cfg, slim } from './vmdcore.js';
import { M } from './vmdmapcore.js';
import { mapData } from './vmdmap.js';

var R =
    null /* 고르는 중 {id 블록, base{열쇠: 상품 줄}, on{열쇠: 상품 줄}, only[상품 없이 브랜드만], drop{}, top[위에 보일 열쇠], q} */,
  U = { tab: 'todo', q: '', more: 0 };

/* ── 지금 상태 (데이터가 바뀐 때만 다시) ── */
var C = { k: '' };
function data() {
  var D = mapData(),
    k = [V.ver, V.rver, invVer(), D.ver, JSON.stringify(cfg().ex)].join('|');
  if (C.k === k) return C;
  var ex = cfg().ex,
    exN = ex.n.map(nn),
    items = vItems().filter((x) => x.br && ex.m.indexOf(x.br) < 0 && ex.c.indexOf(x.c) < 0 && exN.indexOf(nn(x.n)) < 0),
    A = L.regList(items, V.logs, D.place, V.reg),
    by = {},
    zone = {}; /* 기록 id → 추천 구역 */
  A.forEach(function (r) {
    r.k = L.itemKey(r.x.br, r.x);
    by[r.k] = r;
    r.find = nn(r.x.br) + '\n' + nn(r.x.n);
    if (r.bl.length || r.no || !r.l) return;
    if (!zone[r.l.id]) zone[r.l.id] = L.suggest(V.logs, r.l, D.map);
    r.fx = zone[r.l.id].fx;
    r.sb = zone[r.l.id].bl;
  });
  var need = A.filter((r) => r.bl.length || r.no || !r.x.m || r.x.q > 0);
  C = {
    k: k,
    A: A,
    by: by,
    at: A.filter((r) => r.bl.length),
    todo: need.filter((r) => !r.bl.length && !r.no),
    no: need.filter((r) => !r.bl.length && r.no),
    done: need.filter((r) => r.bl.length).length,
  };
  return C;
}
function ready() {
  return !!(V.logs && V.reg && mapData().map && mapData().place && vItems().length);
}
/* 지도에 보일 지금 진열 (판매 중단은 뺌) → 블록 → 브랜드 → 상품 (등록한 상품 + 예전 기록으로 아는 만큼) · 블록 → 브랜드 */
var IA = { k: '', o: null };
function live() {
  var D = mapData(),
    k = [V.ver, V.rver, D.ver, invVer()].join('|');
  if (IA.k !== k)
    IA = {
      k: k,
      o: L.liveAt(
        L.itemsAt(V.logs || [], D.place, V.reg),
        D.map,
        D.place,
        (invItems() || []).filter((x) => x.br).map((x) => ({ br: x.br, n: x.n, id: x.id, stop: isStop(x) })),
      ),
    };
  return IA.o;
}
function blItems(id) {
  return live().it[id] || {};
}
function blBrands() {
  return live().bb;
}
/* 블록에 등록된 상품 (갤러리의 '사진 없는 상품' · 아직 못 읽었으면 null) */
function regDone() {
  return ready() ? data().at : null;
}
/* 매장 지도 위 버튼 */
function todoBtn() {
  if (!ready()) return '';
  var n = data().todo.length;
  return '<button class="chip" data-act="vuopen">미등록 상품 <b>' + n + '</b></button>';
}
function lbs(ids) {
  return ids
    .map((id) => P.findBl(mapData().map, id))
    .filter(Boolean)
    .map((x) => x.fl + ' ' + P.blLabel(x.fx, x.bl))
    .join(', ');
}
function byName(a, b) {
  return a.x.br.localeCompare(b.x.br, 'ko') || a.x.n.localeCompare(b.x.n, 'ko');
}

/* ── 블록에서 상품 선택 ── */
function open(id) {
  if (!ready()) return toast('상품을 불러오는 중이에요. 잠시 뒤 다시 눌러 주세요');
  var base = {},
    has = {};
  data().A.forEach(function (r) {
    if (r.bl.indexOf(id) >= 0) base[r.k] = has[r.x.br] = r;
  });
  R = {
    id: id,
    base: base,
    on: Object.assign({}, base),
    only: (blBrands()[id] || []).filter((b) => !has[b]),
    drop: {},
    top: Object.keys(base),
    q: '',
  };
}
function row(r, on, id) {
  var other = r.bl.filter((b) => b !== id),
    sub = other.length ? lbs(other) + ' 진열 중' : r.l && !r.bl.length ? '기록 · ' + L.oldTxt(r.l) : '';
  return (
    '<button class="vgpi vri" data-act="vrpk" data-v="' +
    esc(r.k) +
    '" aria-pressed="' +
    !!on +
    '"><span class="vgck">' +
    ic('check') +
    '</span><span class="vrt">' +
    esc(r.x.n) +
    '<small class="muted">' +
    esc(r.x.br + (sub ? ' · ' + sub : '')) +
    '</small></span></button>'
  );
}
function near() {
  var fx = P.findBl(mapData().map, R.id).fx.id;
  return data()
    .todo.filter((r) => r.fx === fx)
    .sort((a, b) => (b.sb.indexOf(R.id) >= 0) - (a.sb.indexOf(R.id) >= 0) || byName(a, b));
}
function hits(q) {
  var W = q.split(/\s+/).map(nn).filter(Boolean);
  return data()
    .A.filter((r) => W.every((w) => r.find.indexOf(w) >= 0))
    .sort(byName);
}
var MAX = 80;
function results() {
  var by = data().by,
    q = R.q.trim(),
    h = '';
  if (!q) {
    var top = R.top.map((k) => by[k]).filter(Boolean),
      N = near().filter((r) => R.top.indexOf(r.k) < 0);
    if (top.length || R.only.length)
      h +=
        '<p class="lbl">이 블록의 상품</p><div class="vgpl">' +
        R.only
          .map(
            (b) =>
              '<button class="vgpi vri" data-act="vroff" data-v="' +
              esc(b) +
              '" aria-pressed="' +
              !R.drop[b] +
              '"><span class="vgck">' +
              ic('check') +
              '</span><span class="vrt">' +
              esc(b) +
              '<small class="muted">브랜드만 등록 · 상품 미등록</small></span></button>',
          )
          .join('') +
        top.map((r) => row(r, R.on[r.k], R.id)).join('') +
        '</div>';
    if (N.length)
      h +=
        '<p class="lbl">이 구역으로 기록된 상품 ' +
        N.length +
        '</p><div class="vgpl">' +
        N.slice(0, MAX)
          .map((r) => row(r, R.on[r.k], R.id))
          .join('') +
        '</div>' +
        (N.length > MAX ? '<p class="small muted">나머지는 검색해서 선택해 주세요.</p>' : '');
    return h || '<p class="small muted">진열된 상품이나 브랜드를 검색해 주세요.</p>';
  }
  var A = hits(q),
    g = {},
    show = A.slice(0, MAX);
  if (!A.length) return '<p class="small muted">일치하는 상품이 없어요.</p>';
  show.forEach((r) => (g[r.x.br] = g[r.x.br] || []).push(r));
  return (
    Object.keys(g)
      .map(function (b) {
        var all = g[b].every((r) => R.on[r.k]);
        return (
          '<div class="row vrb"><p class="lbl">' +
          esc(b) +
          ' ' +
          g[b].length +
          '</p><span class="sp"></span>' +
          (g[b].length > 1
            ? '<button class="btn sm ghost" data-act="vrall" data-v="' +
              esc(b) +
              '">' +
              (all ? '모두 해제' : '모두 선택') +
              '</button>'
            : '') +
          '</div><div class="vgpl">' +
          g[b].map((r) => row(r, R.on[r.k], R.id)).join('') +
          '</div>'
        );
      })
      .join('') + (A.length > MAX ? '<p class="small muted">' + A.length + '개 중 ' + MAX + '개만 표시했어요.</p>' : '')
  );
}
function cntTxt() {
  return '상품 등록 · ' + Object.keys(R.on).length + '개';
}
/* 블록 상세 안의 고르기 칸 (고르는 중이 아니면 '') */
function regHTML(id) {
  if (!R || R.id !== id || !ready()) return '';
  return (
    '<p class="lbl" id="vr-n">' +
    cntTxt() +
    '</p><input class="inp" id="vr-q" type="search" autocomplete="off" placeholder="상품·브랜드 검색" value="' +
    esc(R.q) +
    '"><div class="vrres" id="vr-res">' +
    results() +
    '</div><div class="row vrft"><button class="btn ghost" data-act="vrcancel">취소</button><span class="sp"></span><button class="btn" data-act="vrsave">저장</button></div>'
  );
}
function redo() {
  var e = document.getElementById('vr-res'),
    n = document.getElementById('vr-n');
  if (e) e.innerHTML = results();
  if (n) n.textContent = cntTxt();
}

/* ── 저장 ── */
function c1(r) {
  return { b: r.x.br, x: slim(r.x) };
}
function put(p, msg, ok) {
  if (held('vreg')) return;
  var all = (p.add || []).concat(p.del || [], p.no || [], p.back || []),
    logs = V.logs.slice(),
    ids = L.recsOf(logs, all),
    ref = (id) => dcol('dplog').doc(id),
    at = Date.now(),
    mv = Object.keys(all.reduce((o, c) => ((o[c.b] = 1), o), {})).map((b) => L.moveId(b, at));
  hold(
    'vreg',
    db.runTransaction(function (t) {
      return Promise.all(
        [t.get(dref('vmd/map')), t.get(dref('vmd/place')), t.get(dref('vmd/items'))].concat(
          ids.concat(mv).map((id) => t.get(ref(id))),
        ),
      ).then(function (D) {
        var m = P.normMap(D[0].data()),
          pl = D[1].data() || { m: {} },
          now = {};
        if (p.bl && !P.findBl(m, p.bl)) throw Object.assign(new Error('블록이 지도에서 없어졌어요'), { vg: 1 });
        ids.forEach((id, i) => (now[id] = D[i + 3].exists ? Object.assign({ id: id }, D[i + 3].data()) : null));
        var r = L.regSave(
          m,
          pl,
          D[2].data(),
          logs.map((l) => (l.id in now ? now[l.id] : l)).filter(Boolean),
          p,
          S.u.uid,
          at,
        );
        t.set(dref('vmd/items'), { m: r.reg, by: S.u.uid, at: at });
        if (JSON.stringify(r.m) !== JSON.stringify(pl.m || {}))
          t.set(dref('vmd/place'), { m: r.m, by: S.u.uid, at: at });
        Object.keys(r.recs).forEach(function (id) {
          var o = r.recs[id];
          if (o.off) {
            delete o.off;
            if (!now[id].lk) return;
            o.lk = firebase.firestore.FieldValue.delete();
          }
          t.update(ref(id), o);
        });
        /* 다른 블록으로 이동한 날짜를 자동으로 (하루에 브랜드마다 한 건 · 같은 날 되돌리면 빈 기록) */
        r.mv.forEach(function (x) {
          var d = D[3 + ids.length + mv.indexOf(x.id)],
            old = d.exists && d.data();
          if (x.doc) t.set(ref(x.id), old ? Object.assign(x.doc, { by: old.by, at: old.at, updatedAt: at }) : x.doc);
          else if (old) t.update(ref(x.id), { ch: [], updatedAt: at });
        });
      });
    }),
  ).then(
    function () {
      toast(msg);
      if (ok) ok();
    },
    (e) => toast(e && e.vg ? e.message : '저장하지 못했어요 · ' + errMsg(e)),
  );
}
function save() {
  var f = R,
    key = (o) => Object.keys(o),
    p = {
      bl: f.id,
      add: key(f.on)
        .filter((k) => !f.base[k])
        .map((k) => c1(f.on[k])),
      del: key(f.base)
        .filter((k) => !f.on[k])
        .map((k) => c1(f.base[k])),
      drop: key(f.drop),
    };
  if (!p.add.length && !p.del.length && !p.drop.length) return close();
  put(p, '저장했어요', function () {
    if (R === f) close();
  });
}
/* 저장·취소 뒤: 휴대폰은 정면으로 돌아가서 다음 블록을 직접 선택 (자동으로 넘어가지 않아요 · 원제님 2026-12-30) */
function close() {
  R = null;
  if (narrow()) M.bl = '';
  render();
}

/* ── 미등록 상품 ── */
function leftHTML() {
  if (!ready()) return '<p class="muted stempty">불러오는 중…</p>';
  var D = data();
  return (
    '<div class="stf"><button class="btn ghost sm vpback" data-act="vuback">' +
    ic('back') +
    ' 매장 지도</button>' +
    [
      ['todo', '미등록'],
      ['no', '진열 안 함'],
    ]
      .map(
        (t) =>
          '<button class="chip" data-act="vutab" data-v="' +
          t[0] +
          '" aria-pressed="' +
          (U.tab === t[0]) +
          '">' +
          t[1] +
          ' <b>' +
          D[t[0]].length +
          '</b></button>',
      )
      .join('') +
    '<span class="sp"></span><span class="small muted">등록한 상품 <b>' +
    D.done +
    '</b>/' +
    (D.done + D.todo.length) +
    '</span></div><p class="small muted rhelp">' +
    (U.tab === 'todo'
      ? '재고가 있는데 아직 블록에 등록하지 않은 상품이에요. 상품을 누르면 기록된 구역을 지도에서 보여 줘요.'
      : '진열하지 않는 상품이에요. 블록에 등록하면 자동으로 해제돼요.') +
    '</p><input class="inp stq" id="vu-q" type="search" placeholder="상품·브랜드 검색" autocomplete="off" value="' +
    esc(U.q) +
    '"><div id="vu-res">' +
    leftRes() +
    '</div>'
  );
}
function leftRes() {
  var W = U.q.split(/\s+/).map(nn).filter(Boolean),
    T = data()[U.tab],
    A = T.filter((r) => W.every((w) => r.find.indexOf(w) >= 0)).sort(byName),
    n = U.more || 60;
  if (!A.length)
    return (
      '<p class="muted stempty">' +
      (W.length
        ? '일치하는 상품이 없어요.'
        : U.tab === 'todo'
          ? '모든 상품을 등록했어요.'
          : '진열 안 함으로 표시한 상품이 없어요.') +
      '</p>'
    );
  return (
    '<div class="vul">' +
    A.slice(0, n)
      .map(
        (r) =>
          '<div class="vur"><button class="vurm" data-act="vugo" data-v="' +
          esc(r.k) +
          '"><span class="vrt">' +
          esc(r.x.n) +
          '<small class="muted">' +
          esc(r.x.br + (r.l ? ' · 기록 ' + L.oldTxt(r.l) : '')) +
          '</small></span></button><button class="btn sm ghost" data-act="' +
          (U.tab === 'todo' ? 'vuno' : 'vuyes') +
          '" data-v="' +
          esc(r.k) +
          '">' +
          (U.tab === 'todo' ? '진열 안 함' : '해제') +
          '</button></div>',
      )
      .join('') +
    '</div>' +
    (A.length > n ? '<button class="btn ghost stmore" data-act="vumore">더 보기</button>' : '')
  );
}

/* ── 버튼 ── */
function regActs(a, b, id, v) {
  var r = v && /^v[ru]/.test(a) && ready() && data().by[v];
  if (a === 'vropen') return (open(v), render(), true);
  if (a === 'vuopen' || a === 'vuback') {
    V.v = a === 'vuopen' ? 'left' : 'map';
    U.more = 0;
    render();
    var el = document.querySelector('#app .stmain');
    if (el && !narrow()) play(el, a === 'vuopen' ? 'mv-in' : 'mv-back');
    return true;
  }
  if (a === 'vutab') return ((U.tab = v), (U.more = 0), render(), true);
  if (a === 'vumore') return ((U.more = (U.more || 60) + 60), render(), true);
  if (a === 'vuno' || a === 'vuyes') {
    if (r)
      put(
        a === 'vuno' ? { no: [c1(r)] } : { back: [c1(r)] },
        a === 'vuno' ? '진열 안 함으로 표시했어요' : '미등록 상품으로 돌려놨어요',
      );
    return true;
  }
  if (a === 'vugo') {
    var q = r && r.fx && P.findFx(mapData().map, r.fx);
    V.v = 'map';
    M.bl = '';
    M.fx = q ? q.fx.id : '';
    M.fl = q ? q.fl : r && r.l ? L.oldLoc(r.l).fl : M.fl;
    render();
    return true;
  }
  if (!/^vr(pk|off|all|cancel|save)$/.test(a)) return false;
  if (!R) return true;
  if (a === 'vrsave') save();
  else if (a === 'vrcancel') close();
  else if (a === 'vroff') {
    if (R.drop[v]) delete R.drop[v];
    else R.drop[v] = 1;
    b.setAttribute('aria-pressed', !R.drop[v]);
  } else if (a === 'vrpk') {
    if (!r) return true;
    if (R.on[v]) delete R.on[v];
    else R.on[v] = r;
    /* 누른 줄이 밀려나지 않게 그 자리에서만 바꿔요 */
    b.setAttribute('aria-pressed', !!R.on[v]);
    if (R.q.trim()) redo();
    else document.getElementById('vr-n').textContent = cntTxt();
  } else {
    var A = hits(R.q)
        .slice(0, MAX)
        .filter((x) => x.x.br === v),
      all = A.every((x) => R.on[x.k]);
    A.forEach((x) => (all ? delete R.on[x.k] : (R.on[x.k] = x)));
    redo();
  }
  return true;
}
document.addEventListener('input', function (ev) {
  var t = ev.target;
  if (!t) return;
  if (t.id === 'vr-q' && R) {
    R.q = t.value;
    /* 검색해서 고른 상품은 '이 블록의 상품' 에 보여요 */
    Object.keys(R.on).forEach((k) => R.top.indexOf(k) < 0 && R.top.push(k));
    redo();
  }
  if (t.id === 'vu-q') {
    U.q = t.value;
    U.more = 0;
    var e = document.getElementById('vu-res');
    if (e) e.innerHTML = leftRes();
  }
});
onActs('vmdreg', 78, regActs);
export { regHTML, todoBtn, leftHTML, blItems, blBrands, regDone };
