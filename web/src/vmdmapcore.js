/* 🗺 플라노그램의 밑바탕 (vmdmap.js 에서 나눔) — 상태 M · 구역·블록 그리기 (보기와 편집이 같이 써요) */
import * as P from '../../functions/vmdmaprules.js';
import { esc } from './util.js';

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
var CTX = { brands: {}, grade: null, fxg: null };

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
/* 폭 1칸 세로로 긴 칸은 이름을 세로로 (가로로 쓰면 잘려요 · 'A'·'12' 는 그대로) */
function tall(fx) {
  return fx.w === 1 && fx.h > 1 && fx.no.length > 1 && !/^[\w-]{2}$/.test(fx.no) ? ' tall' : '';
}
/* 한눈에 보기 (원제님 2026-12-23): 지도 전체를 화면에 맞춰 줄여 봐요 · 이 기기에 기억 */
function fitOn() {
  return localStorage.getItem('sodam_vgfit') === '1';
}
function fxTile(fx, edit, bb) {
  /* 구조물: 지도에 보이기만 (편집에서만 눌러요) */
  if (fx.ob)
    return (
      (edit ? '<button data-act="vgfx" data-v="' + fx.id + '" aria-label="' + esc(P.fxName(fx)) + '"' : '<div') +
      ' class="pgfx ob' +
      tall(fx) +
      (fx.w === 1 && fx.h === 1 ? ' mini' + (fx.no.length > 4 ? ' lg' : '') : '') +
      (M.fx === fx.id ? ' on' : '') +
      '" style="' +
      area(fx) +
      '">' +
      esc(fx.no) +
      (edit ? '</button>' : '</div>')
    );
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
    tall(fx) +
    (fx.w === 1 && fx.h === 1 ? ' mini' + (fx.no.length > 4 ? ' lg' : '') : '') +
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
    (!edit && nb && nf < nb ? '<i class="pgdot" title="배치 미등록 블록 ' + (nb - nf) + '개"></i>' : '') +
    '</button>'
  );
}
/* 블록 → 브랜드: 보기는 판매 중단을 뺀 지금 진열, 편집은 배치 그대로 */
function brandsAt(edit) {
  return !edit && CTX.bb ? CTX.bb() : P.byBlock(M.place);
}
function topGrid(edit) {
  var F = M.map.fl[M.fl],
    bb = brandsAt(edit);
  return (
    '<div class="pgwrap' +
    (!edit && fitOn() ? ' fit' : '') +
    '"><div class="vgg floor' +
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
function nItems(id) {
  var o = CTX.items(id);
  return Object.keys(o).reduce((a, k) => a + o[k].length, 0);
}
function blTile(fx, fc, b, edit, bb) {
  var L = bb[b.id] || [],
    h = P.heightOf(fc, b);
  return (
    '<button class="pgbl t-' +
    b.t +
    (M.bl === b.id ? ' on' : '') +
    '" style="' +
    area(b, edit ? 1 : 0) +
    '" data-act="vgbl" data-v="' +
    b.id +
    '"><b>' +
    P.blLabel(fx, b) +
    (b.t !== 'n' ? ' <em>' + P.BT[b.t] + '</em>' : '') +
    '</b>' +
    (edit
      ? '<small>' + (h ? P.HT[h] : '') + '</small>'
      : L.length
        ? '<small>' +
          esc(L.slice(0, 2).join(', ')) +
          (L.length > 2 ? ' +' + (L.length - 2) : '') +
          (b.t !== 'st' && CTX.items ? ' · ' + (nItems(b.id) ? '상품 ' + nItems(b.id) : '상품 미등록') : '') +
          '</small>'
        : b.t === 'n'
          ? '<small class="muted">비어 있음</small>'
          : '') +
    '</button>'
  );
}
/* 눈높이 줄 표시(왼쪽 줄 번호)는 편집에서만 (원제님 2026-12-31) */
function frontGrid(fx, fc, edit) {
  var bb = brandsAt(edit),
    rows = '';
  for (var y = 0; edit && y < fc.h; y++) {
    var eye = fc.eye.indexOf(y) >= 0;
    rows +=
      '<button class="pgrow' +
      (eye ? ' eye' : '') +
      '" style="grid-column:1;grid-row:' +
      (y + 1) +
      '" data-act="vgeye" data-v="' +
      y +
      '" aria-label="' +
      (fc.h - y) +
      '번째 줄 눈높이 ' +
      (eye ? '제외' : '표시') +
      '">' +
      (eye ? '눈' : fc.h - y) /* 블록 번호처럼 맨 아래 줄이 1 */ +
      '</button>';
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
    (edit ? cells(fc.w, fc.h, 1) : '<i class="pgbg" style="grid-column:1 / -1;grid-row:1 / -1"></i>') +
    fc.bl.map((b) => blTile(fx, fc, b, edit, bb)).join('') +
    '</div></div>'
  );
}

/* VMD 화면에서 부름 · ctx {brands{브랜드:상품 수}, grade(브랜드)→등급} */
function setCtx(c) {
  CTX = c;
}

export { M, CTX, brandsAt, flChips, fitOn, topGrid, frontGrid, setCtx };
