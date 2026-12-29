/* 📝 VMD DP 기록 양식 (vmd.js 에서 나눔) — 블록·브랜드·상품 선택 · 사진 · 저장 */
import { nn, esc, safeUrl, today, md, toast, errMsg } from './util.js';
import { invVer } from './invdb.js';
import { V, vItems, brandsAll, cfg, byDate, slim, brandRes, hasMap, calc, fail } from './vmdcore.js';
import * as P from '../../functions/vmdmaprules.js';
import { mapData } from './vmdmap.js';
import { ic } from './ui/icons.js';
import { atLoc, dpForm, saveLoc } from './vmddp.js';
import { linkCan } from './vmdlink.js';
import { linkState, oldTxt } from '../../functions/vmdlinkrules.js';
import { locOf, rsLb } from '../../functions/vmdrules.js';
import { render } from './redraw.js';
import { upStockPhotos, upProg } from './files.js';
import { held, hold } from './once.js';
import { S } from './state.js';
import { dcol } from './store.js';
import { db } from './firebase.js';

var DPRS = [
  '판매 부진',
  '잘 팔려서 확대',
  '신상 입고',
  '시즌·행사',
  '재고 많음',
  '재고 적음',
  '동선 개선',
  '진열 손봄',
  '시험 진열',
  '기타',
];
var MAXPH = 3;
/* 이전 기록 ↔ 블록 연결 화면이 쓰는 것 (vmdlink.js) · 상품 목록은 바뀐 때만 다시 */
var LC = { k: '', c: null };
function linkCtx() {
  var k = [V.ver, invVer(), vItems().length].join('|');
  if (LC.k === k) return LC.c;
  var ids = {},
    nms = {};
  vItems().forEach((x) => ((ids[x.id] = 1), (nms[nn(x.n)] = 1)));
  LC = {
    k: k,
    c: {
      logs: V.logs.slice(),
      items: DPCTX.items,
      brands: brandsAll(),
      live: (x) => !!((x.id && ids[x.id]) || nms[nn(x.n)]),
    },
  };
  return LC.c;
}
function snapTxt(s) {
  if (!s) return '';
  return (
    s.fl +
    ' ' +
    s.name +
    ' · ' +
    (s.lb || []).join(', ') +
    (s.t === 'led' ? ' · LED' : '') +
    (s.h ? ' · ' + P.HT[s.h] : '')
  );
}
/* 옮긴 자리: 층 → 구역(어디든) → 블록 여러 개 (적재 블록은 빼요) */
function blockPick(f) {
  var m = mapData().map,
    t = f.to || (f.to = { fl: '1F', fx: '', bl: [] }),
    FX = P.allFx(m),
    cur = t.fx && P.findFx(m, t.fx);
  t.bl = t.bl || [];
  if (!cur) t.fx = '';
  else t.fl = cur.fl;
  var h =
    '<div class="ochs">' +
    P.FLOORS.map(
      (fl) =>
        '<button class="chip" data-act="vtfl" data-v="' +
        fl +
        '" aria-pressed="' +
        (t.fl === fl) +
        '">' +
        fl +
        '</button>',
    ).join('') +
    '</div><div class="ochs vtfx">' +
    (FX.filter((q) => q.fl === t.fl)
      .sort((a, b) => P.byNo(a.fx.no, b.fx.no))
      .map(
        (q) =>
          '<button class="chip" data-act="vtfx" data-v="' +
          q.fx.id +
          '" aria-pressed="' +
          (t.fx === q.fx.id) +
          '"' +
          '>' +
          esc(P.fxName(q.fx)) +
          '</button>',
      )
      .join('') || '<span class="small muted">이 층에는 구역이 없어요.</span>') +
    '</div>';
  if (cur) {
    var fx = cur.fx,
      bs = '';
    fx.faces.forEach(function (fc) {
      fc.bl
        .filter((b) => b.t !== 'st')
        .sort((a, b) => P.byNo(a.no, b.no))
        .forEach(function (b) {
          var hh = P.heightOf(fc, b),
            sub = [b.t === 'led' ? 'LED' : '', hh ? P.HT[hh] : ''].filter(Boolean).join(' · ');
          bs +=
            '<button class="chip" data-act="vtbl" data-v="' +
            b.id +
            '" aria-pressed="' +
            (t.bl.indexOf(b.id) >= 0) +
            '">' +
            P.blLabel(fx, b) +
            (sub ? '<small>' + sub + '</small>' : '') +
            '</button>';
        });
    });
    h += bs
      ? '<p class="lbl" style="margin:8px 0 0">블록 선택 · ' + t.bl.length + '개</p><div class="vtbl">' + bs + '</div>'
      : '<p class="small muted">이 구역에는 진열 블록이 없어요. 플라노그램 편집에서 블록을 만들어요.</p>';
  }
  return h;
}
function locPick(k, o) {
  var c = cfg(),
    fl = o.fl || '1F';
  return (
    '<div class="ochs"><button class="chip" data-act="vfl" data-v="' +
    k +
    '|1F" aria-pressed="' +
    (fl === '1F') +
    '">1F</button><button class="chip" data-act="vfl" data-v="' +
    k +
    '|2F" aria-pressed="' +
    (fl === '2F') +
    '">2F</button></div><div class="ochs vzs">' +
    (c.zones[fl] || [])
      .map(
        (z) =>
          '<button class="chip" data-act="vz" data-v="' +
          esc(k + '|' + z) +
          '" aria-pressed="' +
          (o.z === z) +
          '">' +
          esc(z) +
          '</button>',
      )
      .join('') +
    '</div><input class="inp" id="vf-' +
    k +
    's" maxlength="60" value="' +
    esc(o.s || '') +
    '" placeholder="자세한 위치 (선택) · 예: 입구 원형 테이블 윗단">'
  );
}
function phSlots(g, label) {
  var f = V.f,
    a = f[g] || [];
  return (
    '<div class="fld">' +
    label +
    ' · ' +
    a.length +
    '/' +
    MAXPH +
    '<div class="rph">' +
    a
      .map(
        (x, i) =>
          '<span class="rphi"><a href="' +
          safeUrl(x.u) +
          '" target="_blank" rel="noopener" data-lbg="vph' +
          g +
          '"><img src="' +
          safeUrl(x.u) +
          '" alt=""></a><button class="ib" data-act="vphrm" data-v="' +
          g +
          '|' +
          i +
          '" aria-label="사진 삭제">' +
          ic('x') +
          '</button></span>',
      )
      .join('') +
    (f.up === g ? '<span class="rphi up">올리는 중…</span>' : '') +
    (a.length < MAXPH
      ? '<button class="rphi add" data-act="vphadd" data-v="' + g + '">' + ic('image') + '<small>사진</small></button>'
      : '') +
    '</div></div>'
  );
}
/* 위치 기준 양식(vmddp.js)이 같이 쓰는 것 */
var DPCTX = {
  maxph: MAXPH,
  items: (b) =>
    vItems()
      .filter((x) => x.br === b)
      .map(slim),
  logsAt: (ids) => byDate((V.logs || []).filter((l) => ids.some((id) => atLoc(l, id)))),
  keep: (b) => keepNote({ brand: b }),
  keepF: keepF,
  snapTxt: snapTxt,
  brandRes: brandRes,
  rs: rsHTML,
  ph: phHTML,
  foot: footHTML,
  done: function () {
    var f = V.f || {};
    V.f = null;
    V.v = f.reqId && !f.id ? 'req' : V.v === 'map' ? 'map' : V.v === 'res' ? 'res' : 'log';
  },
};
function formHTML() {
  if (V.f.loc) return dpForm(V.f, DPCTX);
  var f = V.f,
    h =
      '<div class="row"><button class="btn sm ghost" data-act="vfclose">' +
      ic('back') +
      ' 돌아가기</button></div><div class="ocard rform">';
  if (f.id && linkState(f) && hasMap() && linkCan(f.id, linkCtx()))
    h +=
      '<div class="row vkrow"><span class="small">' +
      (linkState(f) === 'todo'
        ? '아직 블록을 연결하지 않은 기록이에요.'
        : linkState(f) === 'no'
          ? '지도에 없는 위치로 저장한 기록이에요.'
          : '기록된 위치 · ' + esc(oldTxt(f))) +
      '</span><span class="sp"></span><button class="btn sm" data-act="vlinkof" data-v="' +
      f.id +
      '">' +
      (linkState(f) === 'todo' ? '블록 연결' : '연결 수정') +
      '</button></div>';
  h +=
    '<label class="fld">변경 날짜<input class="inp" type="date" id="vf-date" value="' +
    esc(f.date || today()) +
    '"></label>';
  /* 1 브랜드 */
  h += '<div class="vstep"><b>1</b><div><p class="lbl">브랜드</p>';
  if (!f.brand)
    h +=
      '<input class="inp" id="vf-bq" type="search" autocomplete="off" placeholder="브랜드 검색" value="' +
      esc(f.bq || '') +
      '"><div id="vf-bres">' +
      brandRes(f.bq) +
      '</div>';
  else {
    var its = vItems().filter((x) => x.br === f.brand),
      sel = {};
    (f.items || []).forEach((x) => (sel[x.n] = 1));
    h +=
      '<div class="row"><b>' +
      esc(f.brand) +
      '</b><span class="sp"></span><button class="btn sm ghost" data-act="vbx">변경</button></div><p class="small muted" style="margin:0">이동한 상품 ' +
      (f.items || []).length +
      ' / ' +
      its.length +
      ' <button class="btn sm ghost" data-act="vitall">' +
      ((f.items || []).length === its.length ? '모두 해제' : '모두 선택') +
      '</button></p><div class="vits">' +
      its
        .map(
          (x) =>
            '<button class="chip" data-act="vit" data-v="' +
            esc(x.n) +
            '" aria-pressed="' +
            !!sel[x.n] +
            '">' +
            esc(x.n) +
            '</button>',
        )
        .join('') +
      '</div>' +
      keepNote(f);
  }
  h += '</div></div>';
  /* 2 원래 자리 */
  h +=
    '<div class="vstep"><b>2</b><div><div class="row"><p class="lbl" style="margin:0">기존 위치</p><span class="sp"></span><label class="rchk small"><input type="checkbox" id="vf-new"' +
    (f.fromNew ? ' checked' : '') +
    '> 신규 진열</label></div>' +
    (f.fromNew
      ? '<p class="small muted" style="margin:0">처음 진열해요.</p>'
      : !f.v3
        ? locPick('from', f.from || {})
        : f.from && f.from.fx
          ? '<p class="small vfrom">' + esc(snapTxt(f.from)) + '</p>'
          : '<p class="small muted" style="margin:0">기록이 없어요.</p>') +
    '</div></div>';
  /* 3 옮긴 자리 */
  h +=
    '<div class="vstep"><b>3</b><div><div class="row"><p class="lbl" style="margin:0">이동 위치</p><span class="sp"></span>' +
    (f.lk && !f.lk.no
      ? ''
      : '<label class="rchk small"><input type="checkbox" id="vf-out"' +
        (f.out ? ' checked' : '') +
        '> 진열 제외</label>') +
    '</div>' +
    (f.out
      ? '<p class="small muted" style="margin:0">창고로 빼거나 진열을 내렸어요.</p>'
      : f.v3
        ? (f.lk && f.to
            ? '<p class="small vfrom">' + esc(snapTxt(P.snapOf(mapData().map, f.to.bl))) + '</p>'
            : blockPick(f)) + (f.keep ? '<p class="small muted" style="margin:0">기존 위치도 유지했어요.</p>' : '')
        : locPick('to', f.to || {})) +
    '</div></div>';
  return h + rsHTML(f, 4) + phHTML(f, 5) + footHTML(f) + '</div>';
}
function rsHTML(f, n) {
  return (
    '<div class="vstep"><b>' +
    n +
    '</b><div><p class="lbl">변경 이유</p><div class="ochs">' +
    DPRS.map(
      (r) =>
        '<button class="chip" data-act="vrs" data-v="' +
        esc(r) +
        '" aria-pressed="' +
        ((f.rs || []).indexOf(r) >= 0) +
        '">' +
        esc(rsLb(r)) +
        '</button>',
    ).join('') +
    '</div><textarea class="inp" id="vf-why" rows="2" maxlength="500" placeholder="메모 (선택) · 예: 눈높이 단으로 올리고 컬러 순서로">' +
    esc(f.why || '') +
    '</textarea></div></div>'
  );
}
function phHTML(f, n) {
  return (
    '<div class="vstep"><b>' +
    n +
    '</b><div>' +
    phSlots('bf', '원래 진열 모습') +
    phSlots('af', '변경 후 진열 모습') +
    (f.bfAuto
      ? '<p class="small muted" style="margin:0">' +
        md(f.bfAuto) +
        ' 기록의 변경 후 사진을 가져왔어요. 지금 모습과 다르면 빼고 새로 찍어요.</p>'
      : '') +
    '</div></div>'
  );
}
function footHTML(f) {
  var h = '';
  if (f.id)
    h +=
      '<label class="fld">결과 메모 (선택)<textarea class="inp" id="vf-result" rows="2" maxlength="600">' +
      esc(f.result || '') +
      '</textarea></label>';
  h +=
    '<div class="row">' +
    (f.id ? '<button class="btn ghost" data-act="vfdel">' + (f.del ? '삭제 확인' : '삭제') + '</button>' : '') +
    '<span class="sp"></span><button class="btn" data-act="vfsave"' +
    (f.up ? ' disabled' : '') +
    '>저장</button></div>';
  return h;
}
/* 막 팔리기 시작했거나 옮긴 지 얼마 안 된 브랜드를 또 옮길 때 (막지는 않고 알려만 줌) */
function keepNote(f) {
  var R = f.id ? {} : calc(),
    k = R.ok && R.brands[f.brand] && R.brands[f.brand].keep;
  return k
    ? '<p class="small rhelp">' +
        md(k.d) +
        (k.why === 'new' ? ' 판매를 시작한 지 얼마 되지 않은 브랜드예요. ' : ' 이동한 브랜드예요. ') +
        '<b>' +
        md(k.until) +
        '까지</b> 그대로 두면 이 위치의 데이터가 쌓여요. 이동이 필요하면 진행해도 돼요.</p>'
    : '';
}
function setBrand(f, b) {
  f.brand = b;
  f.items = DPCTX.items(b);
  /* 원래 자리·사진: 그 브랜드 마지막 기록에서 */
  var last = (V.logs || [])
    .filter((l) => l.brand === b && l.id !== f.id)
    .sort((a, c) => (c.date || '').localeCompare(a.date || '') || (c.at || 0) - (a.at || 0))[0];
  if (last && !last.out) {
    var loc = locOf(last);
    if (!f.v3 && loc && !(f.from && f.from.z)) f.from = { fl: loc.fl, z: loc.z, s: (last.to && last.to.s) || '' };
    if (!(f.bf || []).length && (last.af || []).length) {
      f.bf = last.af.slice(0, MAXPH);
      f.bfAuto = last.date;
    }
  }
}
function keepF() {
  var f = V.f;
  if (!f) return;
  var g = (id) => document.getElementById(id);
  if (g('vf-date')) f.date = g('vf-date').value;
  if (g('vf-why')) f.why = g('vf-why').value;
  if (g('vf-result')) f.result = g('vf-result').value;
  if (g('vf-bq')) f.bq = g('vf-bq').value;
  if (g('vf-froms')) (f.from = f.from || {}).s = g('vf-froms').value;
  if (g('vf-tos')) (f.to = f.to || {}).s = g('vf-tos').value;
  if (g('vf-new')) f.fromNew = g('vf-new').checked;
  if (g('vf-out')) f.out = g('vf-out').checked;
  if (g('vf-rqd')) f.reqKeep = !g('vf-rqd').checked;
}
function pickPh(gk) {
  var inp = document.getElementById('v-ph');
  if (!inp) {
    inp = document.createElement('input');
    inp.type = 'file';
    inp.id = 'v-ph';
    inp.accept = 'image/*';
    inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var fs = [].slice.call(inp.files || []);
      inp.value = '';
      if (fs.length) upPh(inp.dataset.g, fs);
    });
  }
  inp.dataset.g = gk;
  inp.click();
}
function upPh(g, files) {
  var f = V.f;
  if (!f) return;
  keepF();
  files = files.slice(0, MAXPH - (f[g] || []).length);
  if (!files.length) return;
  f.up = g;
  render();
  upStockPhotos(files, 'stock/dp', upProg).then(
    function (L) {
      if (V.f !== f) return;
      f[g] = (f[g] || []).concat(L);
      if (g === 'bf') f.bfAuto = '';
      f.up = '';
      render();
    },
    function (e) {
      f.up = '';
      toast('사진을 올리지 못했어요 · ' + errMsg(e));
      render();
    },
  );
}
function saveF(btn) {
  keepF();
  var f = V.f,
    t = Date.now();
  if (f.loc) return saveLoc(btn);
  if (!f.brand) return toast('브랜드를 선택해 주세요');
  if (f.v3) return saveF3(btn);
  if (!f.out && !(f.to && f.to.z)) return toast('이동 위치의 구역을 선택해 주세요 (진열 제외면 체크)');
  var o = {
    v: 2,
    date: f.date || today(),
    brand: f.brand,
    items: f.items || [],
    from: f.fromNew ? null : f.from || null,
    fromNew: !!f.fromNew,
    to: f.out ? null : f.to,
    out: !!f.out,
    rs: f.rs || [],
    why: String(f.why || '').slice(0, 500),
    result: String(f.result || '').slice(0, 600),
    bf: f.bf || [],
    af: f.af || [],
    reqId: f.reqId || '',
    updatedAt: t,
  };
  var ref = f.id ? dcol('dplog').doc(f.id) : dcol('dplog').doc();
  if (!f.id) {
    o.by = S.u.uid;
    o.at = t;
  }
  if (held('dplog')) return;
  btn.disabled = true;
  var b = db.batch();
  if (f.id) b.update(ref, o);
  else b.set(ref, o);
  if (f.reqId && !f.id) b.update(dcol('dpreq').doc(f.reqId), { st: 'done', doneBy: S.u.uid, doneAt: t, dpId: ref.id });
  hold('dplog', b.commit()).then(
    function () {
      V.f = null;
      V.v = f.reqId ? 'req' : 'log';
      toast('DP 기록을 저장했어요 · 14일 뒤 전후를 비교해 봐요');
      render();
    },
    function (e) {
      btn.disabled = false;
      fail(e);
    },
  );
}

/* 예전 v3 기록 고치기 (배치는 그대로 = 물건은 이미 옮겨졌으니 · 새 기록은 vmddp.js 가 v4 로) */
function saveF3(btn) {
  var f = V.f,
    t = Date.now();
  if (!f.out && !(f.to && f.to.bl && f.to.bl.length)) return toast('이동한 블록을 선택해 주세요 (진열 제외면 체크)');
  var o = {
      v: 3,
      date: f.date || today(),
      brand: f.brand,
      items: f.items || [],
      from: f.fromNew ? null : f.from || null,
      fromNew: !!f.fromNew,
      out: !!f.out,
      keep: !!f.keep,
      rs: f.rs || [],
      why: String(f.why || '').slice(0, 500),
      result: String(f.result || '').slice(0, 600),
      bf: f.bf || [],
      af: f.af || [],
      reqId: f.reqId || '',
      updatedAt: t,
    },
    to = f.out ? null : P.snapOf(mapData().map, f.to.bl);
  if (!f.out && !to) return toast('선택한 블록이 지도에서 없어졌어요. 다시 선택해 주세요');
  o.to = to;
  if (held('dplog')) return;
  btn.disabled = true;
  hold('dplog', dcol('dplog').doc(f.id).update(o)).then(
    function () {
      DPCTX.done();
      toast('DP 기록을 저장했어요');
      render();
    },
    function (e) {
      btn.disabled = false;
      fail(e);
    },
  );
}

export { linkCtx, formHTML, setBrand, keepF, pickPh, saveF };
