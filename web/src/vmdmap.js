/* 🗺 VMD 매장 지도·플라노그램 (원제님 2026-12-21 · 계획 docs/plan-vmd-planogram.md 2단계)
   - 보기(직원 모두, PC·휴대폰): 층 → 탑뷰(구역) → 정면(면마다 블록) → 블록 상세(PC 오른쪽 칸 · 휴대폰 한 화면) → 배치 수정
   - 편집(직원 모두, PC만 · VMD 설정 → 플라노그램 편집): 칸을 끌어 골라 합치기 = 구역 · 정면 칸 합치기 = 블록(일반·LED·적재) · 줄 번호 = 눈높이
   - 계산은 functions/vmdmaprules.js(테스트 tests/vmdmap.test.js)
   - 데이터 vmd/map(지도, 수정 기록 log) · vmd/place(지금 배치, 배치만 수정 = DP 로 안 셈) — 둘 다 트랜잭션으로 */
import { listen } from './listen.js';
import { onActs } from './acts.js';
import { S, narrow, nameOf } from './state.js';
import { esc, toast, errMsg, md } from './util.js';
import { dref } from './store.js';
import { db } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { play } from './motion.js';
import * as P from '../../functions/vmdmaprules.js';

var M = {
  map: null,
  place: null,
  fl: '1F',
  fx: '',
  face: 'f',
  bl: '',
  sel: null,
  pick: null,
  q: '',
  form: null,
  delx: '',
  bt: 'n',
  front: false,
};
var CTX = { brands: {}, grade: null, fxg: null, dpTo: null };
var VER = 0; /* 지도·배치가 바뀐 횟수 (VMD 계산을 다시 할 때) */

function startMap() {
  listen(
    'vmd:map',
    dref('vmd/map'),
    function (d) {
      M.map = P.normMap(d.data());
      VER++;
      if (M.fx && !P.findFx(M.map, M.fx)) M.fx = '';
      if (M.bl && !P.findBl(M.map, M.bl)) M.bl = '';
      if (S.tab === 'vmd') render();
    },
    function () {},
  );
  listen(
    'vmd:place',
    dref('vmd/place'),
    function (d) {
      M.place = d.data() || { m: {} };
      VER++;
      if (S.tab === 'vmd') render();
    },
    function () {},
  );
}
function resetMap() {
  M.map = M.place = null;
  M.fx = M.bl = '';
  M.sel = M.pick = M.form = null;
}
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
/* 지도·배치를 새로 읽어 고친 뒤 저장 (두 사람이 같이 고쳐도 덮어쓰지 않게) */
function tx(fn, logText) {
  var mr = dref('vmd/map'),
    pr = dref('vmd/place');
  return db
    .runTransaction(function (t) {
      return Promise.all([t.get(mr), t.get(pr)]).then(function (ds) {
        var m = P.normMap(ds[0].data()),
          pl = ds[1].data() || { m: {} },
          r = fn(m, pl) || {};
        if (r.err) {
          var er = new Error(r.err);
          er.vg = 1;
          throw er;
        }
        var at = Date.now(),
          by = S.u.uid;
        if (r.map !== false) {
          if (logText) P.addLog(m, typeof logText === 'function' ? logText(m) : logText, nameOf(by), at);
          t.set(mr, Object.assign(m, { by: by, at: at }));
        }
        if (r.place) t.set(pr, { m: r.place, by: by, at: at });
      });
    })
    .catch(function (e) {
      if (e && e.vg) toast(e.message);
      else fail(e);
      throw e;
    });
}

/* ── 공통 그리기 ── */
function flChips() {
  return P.FLOORS.map(
    (f) =>
      '<button class="chip" data-act="vgfl" data-v="' + f + '" aria-pressed="' + (M.fl === f) + '">' + f + '</button>',
  ).join('');
}
function area(r, off) {
  off = off || 0;
  return 'grid-column:' + (r.x + 1 + off) + ' / span ' + r.w + ';grid-row:' + (r.y + 1) + ' / span ' + r.h;
}
function cells(W, H, off) {
  var h = '';
  for (var y = 0; y < H; y++)
    for (var x = 0; x < W; x++)
      h +=
        '<i class="pgc' +
        (M.sel && P.overlap(M.sel, { x: x, y: y, w: 1, h: 1 }) ? ' on' : '') +
        '" data-x="' +
        x +
        '" data-y="' +
        y +
        '" style="' +
        area({ x: x, y: y, w: 1, h: 1 }, off) +
        '"></i>';
  return h;
}
function fxTile(fx, edit, bb) {
  var nb = 0,
    nf = 0,
    g = (!edit && CTX.fxg && CTX.fxg(fx.id)) || {};
  fx.faces.forEach((f) =>
    f.bl.forEach(function (b) {
      nb++;
      if ((bb[b.id] || []).length) nf++;
    }),
  );
  return (
    '<button class="pgfx' +
    (fx.h === 1 ? ' one' : '') +
    (g.lv ? ' lv-' + g.lv : '') +
    (M.fx === fx.id ? ' on' : '') +
    '" style="' +
    area(fx) +
    '" data-act="vgfx" data-v="' +
    fx.id +
    '" aria-label="' +
    esc(P.fxName(fx)) +
    '"><b>' +
    esc(fx.no) +
    '</b>' +
    (g.rel ? '<em>' + g.rel + '</em>' : '') +
    (!edit && nb && nf < nb ? '<i class="pgdot" title="배치 안 넣은 블록 ' + (nb - nf) + '개"></i>' : '') +
    '</button>'
  );
}
function topGrid(edit) {
  var F = M.map.fl[M.fl],
    bb = P.byBlock(M.place);
  return (
    '<div class="pgwrap"><div class="vgg top' +
    (edit ? ' edit' : '') +
    '" style="--cols:' +
    F.w +
    ';--rows:' +
    F.h +
    '">' +
    (edit ? cells(F.w, F.h) : '<i class="pgbg" style="grid-column:1 / -1;grid-row:1 / -1"></i>') +
    F.fx.map((fx) => fxTile(fx, edit, bb)).join('') +
    '</div></div>'
  );
}
function blTile(fx, fc, b, edit, bb) {
  var L = bb[b.id] || [],
    h = P.heightOf(fc, b);
  return (
    '<button class="pgbl t-' +
    b.t +
    (M.bl === b.id ? ' on' : '') +
    '" style="' +
    area(b, 1) +
    '" data-act="vgbl" data-v="' +
    b.id +
    '"><b>' +
    P.blLabel(fx, b) +
    (b.t !== 'n' ? ' <em>' + P.BT[b.t] + '</em>' : '') +
    '</b>' +
    (edit
      ? '<small>' + (h ? P.HT[h] : '') + '</small>'
      : L.length
        ? '<small>' + esc(L.slice(0, 2).join(', ')) + (L.length > 2 ? ' +' + (L.length - 2) : '') + '</small>'
        : '<small class="muted">비어 있음</small>') +
    '</button>'
  );
}
function frontGrid(fx, fc, edit) {
  var bb = P.byBlock(M.place),
    rows = '';
  for (var y = 0; y < fc.h; y++) {
    var eye = fc.eye.indexOf(y) >= 0;
    rows += edit
      ? '<button class="pgrow' +
        (eye ? ' eye' : '') +
        '" style="grid-column:1;grid-row:' +
        (y + 1) +
        '" data-act="vgeye" data-v="' +
        y +
        '" aria-label="' +
        (y + 1) +
        '번째 줄 눈높이 ' +
        (eye ? '빼기' : '표시') +
        '">' +
        (eye ? '눈' : y + 1) +
        '</button>'
      : '<span class="pgrow' +
        (eye ? ' eye' : '') +
        '" style="grid-column:1;grid-row:' +
        (y + 1) +
        '">' +
        (eye ? '눈' : '') +
        '</span>';
  }
  return (
    '<div class="pgwrap"><div class="vgg front' +
    (edit ? ' edit' : '') +
    '" style="--cols:' +
    fc.w +
    ';--rows:' +
    fc.h +
    '">' +
    rows +
    (edit ? cells(fc.w, fc.h, 1) : '<i class="pgbg" style="grid-column:2 / -1;grid-row:1 / -1"></i>') +
    fc.bl.map((b) => blTile(fx, fc, b, edit, bb)).join('') +
    '</div></div>'
  );
}
function faceChips(fx) {
  if (fx.faces.length < 2) return '';
  return fx.faces
    .map(function (f) {
      var nm = P.FACES.filter((x) => x[0] === f.id)[0][1];
      return (
        '<button class="chip" data-act="vgface" data-v="' +
        f.id +
        '" aria-pressed="' +
        (M.face === f.id) +
        '">' +
        nm +
        '</button>'
      );
    })
    .join('');
}
function curFace(fx) {
  var fc = P.faceOf(fx, M.face) || fx.faces[0] || null;
  if (fc) M.face = fc.id;
  return fc;
}

/* ── 보기 ── */
function viewHTML() {
  if (!M.map) return '<p class="muted stempty">매장 지도를 불러오는 중…</p>';
  var nfx = P.FLOORS.reduce((a, f) => a + M.map.fl[f].fx.length, 0);
  if (!nfx)
    return (
      '<p class="muted stempty">아직 매장 지도가 없어요.<br>VMD 설정 → 플라노그램 편집(PC)에서 구역을 만들어요.</p>' +
      (narrow()
        ? ''
        : '<p style="text-align:center"><button class="btn" data-act="vgedit">플라노그램 편집</button></p>')
    );
  var f = M.fx && P.findFx(M.map, M.fx);
  if (f && narrow() && M.bl) return blockScreen();
  if (f) {
    var fx = f.fx,
      fc = curFace(fx);
    return (
      '<div class="vgview" data-k="f' +
      fx.id +
      '"><div class="stf"><button class="btn ghost sm vpback" data-act="vgup">' +
      ic('back') +
      ' ' +
      M.fl +
      ' 지도</button><b class="vgttl">' +
      esc(P.fxName(fx)) +
      '</b><span class="sp"></span>' +
      faceChips(fx) +
      '</div>' +
      (fc && fc.bl.length
        ? frontGrid(fx, fc, false) +
          '<p class="small muted">블록을 누르면 놓인 브랜드를 보고 배치를 수정해요. <span class="pgkey eye">눈</span> = 눈높이 줄</p>'
        : '<p class="muted stempty">이 면에는 아직 블록이 없어요.</p>') +
      '</div>'
    );
  }
  var st = P.placeStats(M.map, M.place);
  return (
    '<div class="vgview" data-k="top"><div class="stf">' +
    flChips() +
    '<span class="sp"></span><span class="small' +
    (st.total && st.done < st.total ? '' : ' muted') +
    '">배치 넣은 블록 <b>' +
    st.done +
    '</b>/' +
    st.total +
    '</span></div>' +
    topGrid(false) +
    '<p class="small muted">구역을 누르면 정면을 봐요. <span class="pgkey dot"></span> = 배치 안 넣은 블록이 있음<br>색이 진할수록 잘 팔리는 자리 <span class="pgkey lv-lo"></span> 덜 팔림 <span class="pgkey lv-mid"></span> 비슷 <span class="pgkey lv-hi"></span> 잘 팔림 · % = 같은 카테고리 다른 자리보다</p></div>'
  );
}
/* 오른쪽 칸 (PC) */
function asideHTML() {
  if (!M.map) return '';
  if (M.bl && P.findBl(M.map, M.bl)) return blockHTML();
  var f = M.fx && P.findFx(M.map, M.fx);
  if (f) return fxInfo(f.fx);
  return '<p class="small muted stsel0">구역을 누르면 정면을, 블록을 누르면 놓인 브랜드를 여기서 봐요.</p>';
}
function fxInfo(fx) {
  var bb = P.byBlock(M.place),
    nb = 0,
    nf = 0,
    brs = {};
  fx.faces.forEach((f) =>
    f.bl.forEach(function (b) {
      nb++;
      var L = bb[b.id] || [];
      if (L.length) nf++;
      if (b.t !== 'st') L.forEach((x) => (brs[x] = 1));
    }),
  );
  return (
    '<div class="vgside"><h3>' +
    esc(P.fxName(fx)) +
    '</h3><p class="small muted">' +
    M.fl +
    ' · 면 ' +
    fx.faces.length +
    '개 · 블록 ' +
    nb +
    '개(배치 ' +
    nf +
    ')</p>' +
    (Object.keys(brs).length
      ? '<p class="lbl">진열된 브랜드 ' +
        Object.keys(brs).length +
        '</p><p class="small">' +
        esc(
          Object.keys(brs)
            .sort((a, b) => a.localeCompare(b, 'ko'))
            .join(', '),
        ) +
        '</p>'
      : '') +
    fxGradeHTML(fx.id) +
    '</div>'
  );
}
/* 이 구역에서 지금까지 팔린 만큼 (자리 분석과 같은 숫자) */
function fxGradeHTML(id) {
  var z = CTX.fxg && CTX.fxg(id);
  return z && z.txt
    ? '<p class="small muted">지금까지의 기록: ' + esc((z.rel ? z.rel + ' · ' : '') + z.txt) + '</p>'
    : '';
}
function blockScreen() {
  return (
    '<div class="vgview" data-k="b' +
    M.bl +
    '"><div class="stf"><button class="btn ghost sm vpback" data-act="vgbl" data-v="">' +
    ic('back') +
    ' 정면</button></div>' +
    blockHTML() +
    '</div>'
  );
}
function blockHTML() {
  var x = P.findBl(M.map, M.bl);
  if (!x) return '';
  var L = P.byBlock(M.place)[x.bl.id] || [],
    h = P.heightOf(x.face, x.bl),
    fnm = P.FACES.filter((q) => q[0] === x.face.id)[0][1],
    head =
      '<div class="vgside"><h3>' +
      P.blLabel(x.fx, x.bl) +
      ' <span class="small muted">' +
      esc(P.fxName(x.fx)) +
      ' · ' +
      fnm +
      '</span></h3><div class="ochs"><span class="pill">' +
      P.BT[x.bl.t] +
      '</span>' +
      (h ? '<span class="pill">' + P.HT[h] + '</span>' : '') +
      '</div>' +
      (x.bl.t === 'st'
        ? '<p class="small muted">적재 블록이에요. 진열 자리로 치지 않고, 브랜드 정보에 적재 위치로 보여요.</p>'
        : '');
  if (M.pick) return head + pickHTML() + '</div>';
  return (
    head +
    '<p class="lbl">놓인 브랜드 ' +
    L.length +
    '</p>' +
    (L.length
      ? '<div class="vgbrs">' +
        L.map(function (b) {
          var g = CTX.grade && CTX.grade(b);
          return '<span class="vgbr">' + esc(b) + (g ? ' <small class="muted">판매 ' + g + '</small>' : '') + '</span>';
        }).join('') +
        '</div>'
      : '<p class="small muted">아직 넣은 브랜드가 없어요.</p>') +
    fxGradeHTML(x.fx.id) +
    '<div class="row">' +
    (x.bl.t !== 'st' && CTX.dpTo
      ? '<button class="btn" data-act="vgdp" data-v="' +
        x.bl.id +
        '">' +
        ic('plus') +
        ' 여기로 옮기기 · DP 기록</button>'
      : '') +
    '<button class="btn ghost" data-act="vgpick">' +
    ic('edit') +
    ' 배치 수정</button></div><p class="small muted">옮기기는 DP 기록으로 남아 전후를 비교해요. 배치 수정은 정리·바로잡기용이에요. 둘 다 그날 밤 배치 기록에 남아요.</p></div>'
  );
}
function pickHTML() {
  var on = {};
  M.pick.forEach((b) => (on[b] = 1));
  var all = Object.keys(CTX.brands).sort((a, b) => a.localeCompare(b, 'ko')),
    q = M.q.replace(/\s+/g, '').toLowerCase();
  M.pick.forEach((b) => all.indexOf(b) < 0 && all.unshift(b));
  return (
    '<p class="lbl">브랜드 고르기 · ' +
    M.pick.length +
    '개</p><input class="inp" id="vgq" placeholder="브랜드 검색" value="' +
    esc(M.q) +
    '" autocomplete="off"><div class="vgpl">' +
    all
      .sort((a, b) => (on[b] ? 1 : 0) - (on[a] ? 1 : 0))
      .map(
        (b) =>
          '<button class="vgpi" data-act="vgpk" data-v="' +
          esc(b) +
          '" aria-pressed="' +
          !!on[b] +
          '" data-n="' +
          esc(b.replace(/\s+/g, '').toLowerCase()) +
          '"' +
          (q && !on[b] && b.replace(/\s+/g, '').toLowerCase().indexOf(q) < 0 ? ' hidden' : '') +
          '><span class="vgck">' +
          ic('check') +
          '</span>' +
          esc(b) +
          '</button>',
      )
      .join('') +
    '</div><div class="row"><button class="btn ghost" data-act="vgpcancel">취소</button><span class="sp"></span><button class="btn" data-act="vgpsave">저장</button></div>'
  );
}

/* ── 편집 (PC) ── */
function editHTML() {
  if (narrow())
    return '<p class="muted stempty">플라노그램 편집은 PC에서 해요.<br>휴대폰에서는 매장 지도를 보고 배치를 수정할 수 있어요.</p>';
  if (!M.map) return '<p class="muted stempty">불러오는 중…</p>';
  var f = M.front && M.fx && P.findFx(M.map, M.fx);
  if (f) {
    var fx = f.fx,
      fc = curFace(fx);
    return (
      '<div class="vgview" data-k="ef' +
      fx.id +
      '"><div class="stf"><button class="btn ghost sm vpback" data-act="vgtop">' +
      ic('back') +
      ' 탑뷰</button><b class="vgttl">' +
      esc(P.fxName(fx)) +
      '</b>' +
      faceChips(fx) +
      '<span class="sp"></span>' +
      (fc ? sizer('face', '칸', fc.w) + sizer('face', '줄', fc.h) : '') +
      '</div>' +
      (fc ? frontGrid(fx, fc, true) : '<p class="muted stempty">면이 없어요. 구역 설정에서 면을 추가해요.</p>') +
      '<p class="small muted">칸을 끌어 골라 블록을 만들어요. 왼쪽 줄 번호를 누르면 눈높이 줄로 표시해요.</p></div>'
    );
  }
  var F = M.map.fl[M.fl];
  return (
    '<div class="vgview" data-k="et"><div class="stf">' +
    flChips() +
    '<span class="sp"></span>' +
    sizer('floor', '가로', F.w) +
    sizer('floor', '세로', F.h) +
    '</div>' +
    topGrid(true) +
    '<p class="small muted">빈 칸을 끌어 골라 구역을 만들어요. 구역을 누르면 수정·정면 편집.</p></div>'
  );
}
function sizer(k, lb, v) {
  return (
    '<span class="vgsz">' +
    lb +
    ' <button class="ib" data-act="vgsize" data-v="' +
    k +
    '|' +
    lb +
    '|-1" aria-label="' +
    lb +
    ' 줄이기">−</button><b>' +
    v +
    '</b><button class="ib" data-act="vgsize" data-v="' +
    k +
    '|' +
    lb +
    '|1" aria-label="' +
    lb +
    ' 늘리기">+</button></span>'
  );
}
function editAside() {
  if (!M.map) return '';
  if (M.front && M.fx) return frontAside();
  if (M.sel || (M.fx && M.form)) return fxForm();
  var log = (M.map.log || []).slice(-6).reverse();
  return (
    '<div class="vgside"><p class="small muted">빈 칸을 끌어 골라 구역을 만들거나, 구역을 눌러 수정해요.</p>' +
    (log.length
      ? '<p class="lbl">수정 기록</p>' +
        log
          .map(
            (l) =>
              '<p class="small" style="margin:0">' +
              esc(l.t) +
              ' <span class="muted">· ' +
              esc(l.byN || '') +
              ' ' +
              md(new Date(l.at)) +
              '</span></p>',
          )
          .join('')
      : '') +
    '</div>'
  );
}
function chipsOf(act, list, on) {
  return list
    .map(
      (x) =>
        '<button class="chip" data-act="' +
        act +
        '" data-v="' +
        esc(x[0]) +
        '" aria-pressed="' +
        !!on(x[0]) +
        '">' +
        esc(x[1]) +
        '</button>',
    )
    .join('');
}
/* 이미 쓰는 기호·번호를 보여 줘서 겹치지 않게 */
function usedNos(except) {
  return P.allFx(M.map)
    .filter((q) => q.fx.id !== except)
    .map((q) => q.fx.no)
    .sort(P.byNo);
}
function usedTxt(L) {
  return L.length ? '이미 쓰는 것: ' + esc(L.join(', ')) : '';
}
/* 블록 번호 입력 (직접) */
function blNoInput(fx, except) {
  return (
    '<p class="lbl">블록 번호</p><div class="row vgno"><b>' +
    esc(fx.no) +
    '-</b><input class="inp" id="vgbn" data-own maxlength="4" autocomplete="off" placeholder="예: 1" value="' +
    esc(M.bno) +
    '">' +
    (except ? '<button class="btn" data-act="vgbno">저장</button>' : '') +
    '</div><p class="small muted">' +
    usedTxt(P.blNos(fx, except)) +
    '</p>'
  );
}
function fxForm() {
  var F = M.form,
    isNew = !!M.sel;
  var fx = !isNew && P.findFx(M.map, M.fx);
  var bl = fx ? P.fxBlocks(fx.fx) : [];
  return (
    '<div class="vgside"><h3>' +
    (isNew ? '새 구역 <span class="small muted">' + M.sel.w + '×' + M.sel.h + '칸</span>' : esc(P.fxName(fx.fx))) +
    '</h3><p class="lbl">구역 기호</p><input class="inp" id="vgnm" data-own maxlength="4" autocomplete="off" placeholder="예: A" value="' +
    esc(F.no) +
    '"><p class="small muted">A, B, 1처럼 직접 정해요. ' +
    usedTxt(usedNos(fx && fx.fx.id)) +
    '</p>' +
    '<p class="lbl">면</p><div class="ochs">' +
    chipsOf('vgfc', P.FACES, (k) => F.faces.indexOf(k) >= 0) +
    '</div><div class="row"><button class="btn ghost" data-act="vgcancel">취소</button><span class="sp"></span><button class="btn" data-act="' +
    (isNew ? 'vgmk' : 'vgsave') +
    '">' +
    (isNew ? '만들기' : '저장') +
    '</button></div>' +
    (fx
      ? '<p class="lbl">정면 편집</p><div class="ochs">' +
        fx.fx.faces
          .map(
            (f) =>
              '<button class="btn ghost sm" data-act="vgfront" data-v="' +
              f.id +
              '">' +
              P.FACES.filter((q) => q[0] === f.id)[0][1] +
              ' · 블록 ' +
              f.bl.length +
              ' ›</button>',
          )
          .join('') +
        '</div><button class="btn sm ' +
        (M.delx === 'fx' ? 'danger' : 'ghost') +
        '" data-act="vgdel" data-v="fx">' +
        (M.delx === 'fx'
          ? '한 번 더 누르면 삭제' +
            (bl.length ? ' (블록 ' + bl.length + '개 · 브랜드 ' + P.brandsOn(M.place, bl) + '개 자리 없어짐)' : '')
          : '구역 삭제') +
        '</button>'
      : '') +
    '</div>'
  );
}
function frontAside() {
  if (M.sel)
    return (
      '<div class="vgside"><h3>새 블록 <span class="small muted">' +
      M.sel.w +
      '×' +
      M.sel.h +
      '칸</span></h3>' +
      blNoInput(P.findFx(M.map, M.fx).fx, '') +
      '<p class="lbl">종류</p><div class="ochs">' +
      chipsOf('vgbt', Object.entries(P.BT), (k) => M.bt === k) +
      '</div><div class="row"><button class="btn ghost" data-act="vgcancel">취소</button><span class="sp"></span><button class="btn" data-act="vgbmk">만들기</button></div></div>'
    );
  var x = M.bl && P.findBl(M.map, M.bl);
  if (x) {
    var n = (P.byBlock(M.place)[x.bl.id] || []).length;
    return (
      '<div class="vgside"><h3>' +
      P.blLabel(x.fx, x.bl) +
      '</h3><p class="small muted">' +
      x.bl.w +
      '×' +
      x.bl.h +
      '칸 · 브랜드 ' +
      n +
      '개</p>' +
      blNoInput(x.fx, x.bl.id) +
      '<p class="lbl">종류</p><div class="ochs">' +
      chipsOf('vgbtset', Object.entries(P.BT), (k) => x.bl.t === k) +
      '</div><button class="btn sm ' +
      (M.delx === 'bl' ? 'danger' : 'ghost') +
      '" data-act="vgdel" data-v="bl">' +
      (M.delx === 'bl' ? '한 번 더 누르면 삭제' + (n ? ' (브랜드 ' + n + '개 자리 빠짐)' : '') : '블록 삭제') +
      '</button></div>'
    );
  }
  return '<div class="vgside"><p class="small muted">칸을 끌어 골라 블록을 만들거나, 블록을 눌러 번호·종류를 바꿔요.</p></div>';
}

/* VMD 화면에서 부름 · ctx {brands{브랜드:상품 수}, grade(브랜드)→등급} */
function mapPage(ctx, edit) {
  CTX = ctx || CTX;
  M.edit = !!edit;
  var body = edit ? editHTML() : viewHTML(),
    side = narrow() ? '' : '<aside class="stside">' + (edit ? editAside() : asideHTML()) + '</aside>';
  return '<div class="stwrap"><div class="stmain ord vgmain">' + body + '</div>' + side + '</div>';
}
/* 화면이 한 단계 들어가거나 나올 때만 움직임 */
function moveTo(cls) {
  render();
  var el = document.querySelector('.vgview');
  if (el) play(el, cls);
}

/* ── 칸 끌어 고르기 (편집, PC) ── */
var DR = null;
function cellAt(e) {
  var c = e.target && e.target.closest && e.target.closest('.vgg.edit .pgc');
  return c ? { x: +c.getAttribute('data-x'), y: +c.getAttribute('data-y'), g: c.parentNode } : null;
}
function paint() {
  if (!DR) return;
  var r = P.rectOf(DR.a, DR.b);
  DR.g.querySelectorAll('.pgc').forEach(function (c) {
    c.classList.toggle('on', P.overlap(r, { x: +c.getAttribute('data-x'), y: +c.getAttribute('data-y'), w: 1, h: 1 }));
  });
}
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', function (e) {
    var c = cellAt(e);
    if (!c || e.button) return;
    e.preventDefault();
    DR = { a: c, b: c, g: c.g };
    paint();
  });
  document.addEventListener('pointerover', function (e) {
    if (!DR) return;
    var c = cellAt(e);
    if (c && c.g === DR.g) {
      DR.b = c;
      paint();
    }
  });
  document.addEventListener('pointerup', function () {
    if (!DR) return;
    var r = P.rectOf(DR.a, DR.b);
    DR = null;
    M.sel = r;
    M.delx = '';
    M.bt = 'n';
    if (M.front) M.bl = M.bno = '';
    else {
      M.fx = '';
      M.form = { no: '', faces: ['f'] };
    }
    render();
    /* 기호·번호는 꼭 적어야 해서 바로 입력칸으로 */
    var ip = document.getElementById(M.front ? 'vgbn' : 'vgnm');
    if (ip) ip.focus();
  });
  /* Enter = 만들기·저장 */
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (e.key !== 'Enter' || e.isComposing || !t || (t.id !== 'vgnm' && t.id !== 'vgbn')) return;
    var go = document.querySelector(
      t.id === 'vgnm' ? '[data-act=vgmk],[data-act=vgsave]' : '[data-act=vgbmk],[data-act=vgbno]',
    );
    if (go) go.click();
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'vgnm' && M.form) M.form.no = t.value;
    if (t.id === 'vgbn') M.bno = t.value;
    if (t.id === 'vgq') {
      M.q = t.value;
      var q = t.value.replace(/\s+/g, '').toLowerCase();
      document.querySelectorAll('.vgpi').forEach(function (b) {
        b.hidden = !!q && b.getAttribute('aria-pressed') !== 'true' && b.getAttribute('data-n').indexOf(q) < 0;
      });
    }
  });
}

/* ── 버튼 ── */
function toggle(list, v) {
  var i = list.indexOf(v);
  if (i >= 0) list.splice(i, 1);
  else list.push(v);
}
function mapActs(a, b, id, v) {
  if (a === 'vgdp') {
    if (CTX.dpTo) CTX.dpTo(v);
    return true;
  }
  if (a.slice(0, 2) !== 'vg') return false;
  var edit = M.edit;
  if (a !== 'vgdel') M.delx = '';
  switch (a) {
    case 'vgfl':
      M.fl = v;
      M.fx = M.bl = '';
      M.sel = M.form = M.pick = null;
      moveTo('mv-fade');
      return true;
    case 'vgfx':
      if (edit) {
        var f0 = P.findFx(M.map, v);
        M.fx = v;
        M.sel = null;
        M.form = f0 ? { no: f0.fx.no, faces: f0.fx.faces.map((x) => x.id) } : null;
        render();
        return true;
      }
      M.fx = v;
      M.bl = '';
      M.pick = null;
      M.face = (P.findFx(M.map, v) || { fx: { faces: [{ id: 'f' }] } }).fx.faces[0]?.id || 'f';
      moveTo('mv-in');
      return true;
    case 'vgup':
      M.fx = M.bl = '';
      M.pick = null;
      moveTo('mv-back');
      return true;
    case 'vgface':
      M.face = v;
      M.bl = '';
      M.sel = M.pick = null;
      moveTo('mv-fade');
      return true;
    case 'vgbl':
      if (edit) {
        var b0 = P.findBl(M.map, v);
        M.bl = v;
        M.bno = b0 ? b0.bl.no : '';
        M.sel = null;
        render();
        return true;
      }
      var back = !v;
      M.bl = v;
      M.pick = null;
      M.q = '';
      if (narrow()) moveTo(back ? 'mv-back' : 'mv-in');
      else render();
      return true;
    case 'vgpick':
      M.pick = (P.byBlock(M.place)[M.bl] || []).slice();
      M.q = '';
      render();
      return true;
    case 'vgpk':
      if (M.pick) toggle(M.pick, v);
      b.setAttribute('aria-pressed', M.pick.indexOf(v) >= 0);
      var ttl = document.querySelector('.vgside .lbl');
      if (ttl && /브랜드 고르기/.test(ttl.textContent)) ttl.textContent = '브랜드 고르기 · ' + M.pick.length + '개';
      return true;
    case 'vgpcancel':
      M.pick = null;
      render();
      return true;
    case 'vgpsave':
      var bid = M.bl,
        pick = M.pick.slice();
      tx(function (m, pl) {
        if (!P.findBl(m, bid)) return { err: '블록이 지도에서 없어졌어요' };
        var valid = {};
        P.allBlocks(m).forEach((x) => (valid[x.id] = 1));
        return { map: false, place: P.setBlockBrands(pl, bid, pick, valid) };
      }).then(
        function () {
          M.pick = null;
          toast('배치를 저장했어요');
          render();
        },
        function () {},
      );
      return true;
    /* 편집 */
    case 'vgtop':
      M.front = false;
      M.bl = '';
      M.sel = null;
      moveTo('mv-back');
      return true;
    case 'vgfront':
      M.front = true;
      M.face = v;
      M.bl = '';
      M.sel = null;
      moveTo('mv-in');
      return true;
    case 'vgcancel':
      M.sel = null;
      if (!M.fx) M.form = null;
      render();
      return true;
    case 'vgfc':
      toggle(M.form.faces, v);
      if (!M.form.faces.length) M.form.faces.push('f');
      render();
      return true;
    case 'vgmk':
      var r = M.sel,
        fl = M.fl,
        F = Object.assign({}, M.form),
        nid = 'x' + uid();
      tx(
        function (m) {
          return { err: P.addFx(m, fl, r, F, nid) };
        },
        function (m) {
          var x = P.findFx(m, nid);
          return fl + ' ' + (x ? P.fxName(x.fx) : '구역') + ' 만듦';
        },
      ).then(
        function () {
          M.sel = null;
          M.fx = nid;
          render();
        },
        function () {},
      );
      return true;
    case 'vgsave':
      var fid = M.fx,
        F2 = Object.assign({}, M.form);
      tx(
        function (m, pl) {
          var f = P.findFx(m, fid);
          if (!f) return { err: '구역이 없어요' };
          var before = P.fxBlocks(f.fx),
            e = P.setFx(m, fid, F2);
          if (e) return { err: e };
          var after = P.fxBlocks(P.findFx(m, fid).fx),
            gone = before.filter((x) => after.indexOf(x) < 0);
          return gone.length ? { place: P.dropBlocks(pl, gone).m } : {};
        },
        function (m) {
          var x = P.findFx(m, fid);
          return (x ? P.fxName(x.fx) : '구역') + ' 수정';
        },
      ).then(
        function () {
          toast('저장했어요');
          render();
        },
        function () {},
      );
      return true;
    case 'vgdel':
      if (M.delx !== v) {
        M.delx = v;
        render();
        return true;
      }
      M.delx = '';
      if (v === 'fx') {
        var did = M.fx;
        tx(
          function (m, pl) {
            var f = P.findFx(m, did),
              nm = f ? P.fxName(f.fx) : '';
            var ids = P.delFx(m, did);
            M._lg = nm + ' 삭제';
            return ids.length ? { place: P.dropBlocks(pl, ids).m } : {};
          },
          () => M._lg,
        ).then(
          function () {
            M.fx = '';
            M.form = null;
            render();
          },
          function () {},
        );
      } else {
        var bid2 = M.bl;
        tx(
          function (m, pl) {
            var x = P.findBl(m, bid2);
            M._lg = '블록 ' + (x ? P.blLabel(x.fx, x.bl) : '') + ' 삭제';
            var e = P.delBlock(m, bid2);
            if (e) return { err: e };
            return { place: P.dropBlocks(pl, [bid2]).m };
          },
          () => M._lg,
        ).then(
          function () {
            M.bl = '';
            render();
          },
          function () {},
        );
      }
      return true;
    case 'vgsize':
      var p = v.split('|'),
        d = +p[2],
        flr = M.fl,
        fxid = M.fx,
        fcid = M.face;
      tx(
        function (m) {
          if (p[0] === 'floor') {
            var Fl = m.fl[flr];
            return { err: P.setFloor(m, flr, Fl.w + (p[1] === '가로' ? d : 0), Fl.h + (p[1] === '세로' ? d : 0)) };
          }
          var f = P.findFx(m, fxid),
            fc = f && P.faceOf(f.fx, fcid);
          if (!fc) return { err: '면이 없어요' };
          return { err: P.setFace(m, fxid, fcid, fc.w + (p[1] === '칸' ? d : 0), fc.h + (p[1] === '줄' ? d : 0)) };
        },
        p[0] === 'floor' ? flr + ' 바닥 크기 수정' : '정면 크기 수정',
      ).catch(function () {});
      return true;
    case 'vgeye':
      var y = +v,
        fx3 = M.fx,
        fc3 = M.face;
      tx(function (m) {
        return { err: P.toggleEye(m, fx3, fc3, y) };
      }, '눈높이 줄 수정').catch(function () {});
      return true;
    case 'vgbt':
      M.bt = v;
      render();
      return true;
    case 'vgbmk':
      var r2 = M.sel,
        fx4 = M.fx,
        fc4 = M.face,
        t4 = M.bt,
        n4 = M.bno,
        bid4 = 'b' + uid();
      tx(
        function (m) {
          return { err: P.addBlock(m, fx4, fc4, r2, t4, bid4, n4) };
        },
        function (m) {
          var x = P.findBl(m, bid4);
          return '블록 ' + (x ? P.blLabel(x.fx, x.bl) : '') + ' 만듦(' + P.BT[t4] + ')';
        },
      ).then(
        function () {
          M.sel = null;
          M.bl = bid4;
          render();
        },
        function () {},
      );
      return true;
    case 'vgbno':
      var bid6 = M.bl,
        n6 = M.bno;
      tx(
        function (m) {
          var x = P.findBl(m, bid6),
            was = x ? P.blLabel(x.fx, x.bl) : '',
            e = P.setBlockNo(m, bid6, n6);
          M._lg = '블록 ' + was + ' → ' + (x ? P.blLabel(x.fx, x.bl) : '');
          return { err: e };
        },
        () => M._lg,
      ).then(
        function () {
          var x = P.findBl(M.map, bid6);
          if (x && M.bl === bid6) M.bno = x.bl.no;
          toast('저장했어요');
          render();
        },
        function () {},
      );
      return true;
    case 'vgbtset':
      var bid5 = M.bl;
      tx(
        function (m) {
          var x = P.findBl(m, bid5);
          M._lg = '블록 ' + (x ? P.blLabel(x.fx, x.bl) : '') + ' → ' + P.BT[v];
          return { err: P.setBlock(m, bid5, v) };
        },
        () => M._lg,
      ).catch(function () {});
      return true;
  }
  return false;
}
/* 편집 화면을 나갈 때 고르던 것 정리 */
function mapLeave() {
  M.sel = M.form = M.pick = null;
  M.front = false;
  M.fx = M.bl = '';
  M.delx = '';
}
/* 브랜드 자리 (진열 블록·적재 블록 이름표) */
function brandPlace(br) {
  return M.map && M.place ? P.brandLoc(M.map, M.place, br) : { show: [], st: [] };
}
/* VMD 계산·DP 기록이 쓰는 지도·배치 */
function mapData() {
  return { map: M.map, place: M.place, ver: VER };
}
onActs('vmdmap', 79, mapActs);
export { startMap, resetMap, mapPage, mapLeave, brandPlace, mapData };
