/* ✏ 매장 지도 편집 화면 (vmdmap.js 에서 나눔, PC) */
import { narrow } from './state.js';
import { esc, md } from './util.js';
import { ic } from './ui/icons.js';
import * as P from '../../functions/vmdmaprules.js';
import { M, flChips, topGrid, frontGrid } from './vmdmapcore.js';

/* ── 편집 (PC) ── */
function editHTML() {
  if (narrow())
    return '<p class="muted stempty">플라노그램 편집은 PC에서 해요.<br>휴대폰에서는 매장 지도를 보고 배치를 수정할 수 있어요.</p>';
  if (!M.map) return '<p class="muted stempty">불러오는 중…</p>';
  var f = M.front && M.fx && P.findFx(M.map, M.fx);
  if (f) {
    var fx = f.fx,
      fc = fx.faces[0];
    return (
      '<div class="vgview" data-k="ef' +
      fx.id +
      '"><div class="stf"><button class="btn ghost sm vpback" data-act="vgtop">' +
      ic('back') +
      ' 평면도</button><b class="vgttl">' +
      esc(P.fxName(fx)) +
      '</b>' +
      '<span class="sp"></span>' +
      sizer('face', '칸', fc.w) +
      sizer('face', '줄', fc.h) +
      '</div>' +
      frontGrid(fx, fc, true) +
      '<p class="small muted">칸을 끌어 선택해 블록을 만들어요. 번호는 가장 아래·가장 왼쪽이 1-1이 되도록 자동으로 매겨요. 왼쪽 줄 번호를 누르면 눈높이 줄로 표시해요. 아일랜드처럼 여러 면이면 칸을 늘려 옆으로 이어서 만들어요.</p></div>'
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
    '<p class="small muted">빈 칸을 끌어 선택해 진열대나 구조물을 등록해요. 누르면 수정·정면 편집.</p></div>'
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
    '<div class="vgside"><p class="small muted">빈 칸을 끌어 선택해 진열대나 구조물을 등록하거나, 눌러서 수정해요.</p>' +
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
  return L.length ? '이미 사용 중인 것: ' + esc(L.join(', ')) : '';
}
function fxForm() {
  var F = M.form,
    isNew = !!M.sel;
  var fx = !isNew && P.findFx(M.map, M.fx);
  var bl = fx ? P.fxBlocks(fx.fx) : [];
  return (
    '<div class="vgside"><h3>' +
    (isNew ? '새로 등록 <span class="small muted">' + M.sel.w + '×' + M.sel.h + '칸</span>' : esc(P.fxName(fx.fx))) +
    '</h3><label class="rchk"><input type="checkbox" id="vgdp" data-own' +
    (F.ob ? '' : ' checked') +
    '> 진열대</label><p class="small muted">' +
    (F.ob
      ? '벽·계산대·계단·기둥 같은 구조물로 등록해요. 지도에만 보이고 DP 기록에는 안 나와요.'
      : 'DP 기록에서 선택할 수 있는 구역이에요.') +
    '</p><p class="lbl">' +
    (F.ob ? '이름 (선택)' : '구역 기호') +
    '</p><input class="inp" id="vgnm" data-own maxlength="' +
    (F.ob ? P.OB_MAX : P.NO_MAX) +
    '" autocomplete="off" placeholder="' +
    (F.ob ? '예: 계산대' : '예: A') +
    '" value="' +
    esc(F.no) +
    '">' +
    (F.ob ? '' : '<p class="small muted">A, B-1, C_2처럼 직접 정해요. ' + usedTxt(usedNos(fx && fx.fx.id)) + '</p>') +
    '<div class="row"><button class="btn ghost" data-act="vgcancel">취소</button><span class="sp"></span><button class="btn" data-act="' +
    (isNew ? 'vgmk' : 'vgsave') +
    '">' +
    (isNew ? '만들기' : '저장') +
    '</button></div>' +
    (fx
      ? (fx.fx.ob
          ? ''
          : '<button class="btn ghost sm" data-act="vgfront">정면 편집 · 블록 ' + bl.length + ' ›</button>') +
        '<button class="btn sm ' +
        (M.delx === 'fx' ? 'danger' : 'ghost') +
        '" data-act="vgdel" data-v="fx">' +
        (M.delx === 'fx'
          ? '한 번 더 누르면 삭제' +
            (bl.length ? ' (블록 ' + bl.length + '개 · 브랜드 ' + P.brandsOn(M.place, bl) + '개 배치 해제)' : '')
          : fx.fx.ob
            ? '구조물 삭제'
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
      '<p class="lbl">종류</p><div class="ochs">' +
      chipsOf('vgbtset', Object.entries(P.BT), (k) => x.bl.t === k) +
      '</div><button class="btn sm ' +
      (M.delx === 'bl' ? 'danger' : 'ghost') +
      '" data-act="vgdel" data-v="bl">' +
      (M.delx === 'bl' ? '한 번 더 누르면 삭제' + (n ? ' (브랜드 ' + n + '개 배치 해제)' : '') : '블록 삭제') +
      '</button></div>'
    );
  }
  return '<div class="vgside"><p class="small muted">칸을 끌어 선택해 블록을 만들거나, 블록을 눌러 종류를 변경해요.</p></div>';
}

export { editHTML, editAside };
