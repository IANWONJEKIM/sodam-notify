/* 🗺 매장 지도 보기 (vmdmap.js 에서 나눔) — 구역·블록 상세 · 찾기 */
import { narrow } from './state.js';
import { esc } from './util.js';
import { ic } from './ui/icons.js';
import * as P from '../../functions/vmdmaprules.js';
import { M, CTX, flChips, fitOn, topGrid, frontGrid } from './vmdmapcore.js';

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
  if (f && f.fx.ob) f = null;
  if (f && narrow() && M.bl) return blockScreen();
  if (f) {
    var fx = f.fx,
      fc = fx.faces[0];
    return (
      '<div class="vgview" data-k="f' +
      fx.id +
      '"><div class="stf"><button class="btn ghost sm vpback" data-act="vgup">' +
      ic('back') +
      ' ' +
      M.fl +
      ' 지도</button><b class="vgttl">' +
      esc(P.fxName(fx)) +
      '</b></div>' +
      (fc.bl.length
        ? frontGrid(fx, fc, false) +
          '<p class="small muted">블록을 누르면 진열 중인 상품을 보고 등록해요. <span class="pgkey eye">눈</span> = 눈높이 줄</p>'
        : '<p class="muted stempty">이 구역에는 아직 블록이 없어요.</p>') +
      '</div>'
    );
  }
  var st = P.placeStats(M.map, M.place);
  return (
    '<div class="vgview" data-k="top"><div class="stf">' +
    flChips() +
    '<button class="chip" data-act="vgfit" aria-pressed="' +
    fitOn() +
    '">한눈에 보기</button>' +
    (CTX.modes || '') +
    (CTX.todo || '') +
    '<span class="sp"></span><span class="small' +
    (st.total && st.done < st.total ? '' : ' muted') +
    '">배치 등록 블록 <b>' +
    st.done +
    '</b>/' +
    st.total +
    '</span></div>' +
    topGrid(false) +
    '<p class="small muted">구역을 누르면 정면을 봐요. <span class="pgkey dot"></span> = 배치 미등록 블록 있음' +
    (M.map.fl[M.fl].fx.some((q) => q.ob) ? ' · <span class="pgkey ob"></span> 구조물' : '') +
    '<br>' +
    (CTX.key ||
      '색이 진할수록 판매 우수 위치 <span class="pgkey lv-lo"></span> 판매 저조 <span class="pgkey lv-mid"></span> 비슷 <span class="pgkey lv-hi"></span> 판매 우수 · % = 같은 카테고리 다른 위치보다') +
    '</p></div>'
  );
}
/* 오른쪽 칸 (PC) */
function asideHTML() {
  if (!M.map) return '';
  if (M.bl && P.findBl(M.map, M.bl)) return blockHTML();
  var f = M.fx && P.findFx(M.map, M.fx);
  if (f) return fxInfo(f.fx);
  return '<p class="small muted stsel0">구역을 누르면 정면을, 블록을 누르면 진열 중인 브랜드를 여기서 봐요.</p>';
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
    ' · 블록 ' +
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
  var t = (CTX.fxTxt && CTX.fxTxt(id)) || [];
  return t.map((x) => '<p class="small muted">' + esc(x) + '</p>').join('');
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
    IT = (CTX.items && CTX.items(x.bl.id)) || {},
    h = P.heightOf(x.face, x.bl),
    head =
      '<div class="vgside"><h3>' +
      P.blLabel(x.fx, x.bl) +
      ' <span class="small muted">' +
      esc(P.fxName(x.fx)) +
      '</span></h3><div class="ochs"><span class="pill">' +
      P.BT[x.bl.t] +
      '</span>' +
      (h ? '<span class="pill">' + P.HT[h] + '</span>' : '') +
      '</div>' +
      (x.bl.t === 'st'
        ? '<p class="small muted">적재 블록이에요. 진열 위치에는 포함되지 않고, 브랜드 정보에 적재 위치로 보여요.</p>'
        : '');
  if (M.pick) return head + pickHTML() + '</div>';
  var rg = x.bl.t !== 'st' && CTX.reg ? CTX.reg(x.bl.id) : '';
  if (rg) return head + rg + '</div>';
  return (
    head +
    '<p class="lbl">진열 브랜드 ' +
    L.length +
    '</p>' +
    (L.length
      ? '<div class="vgbrs">' +
        L.map(function (b) {
          var g = CTX.grade && CTX.grade(b),
            it = (IT[b] || []).map((q) => q.n);
          return (
            '<span class="vgbr' +
            (it.length ? ' its' : '') +
            '">' +
            esc(b) +
            (g ? ' <small class="muted">판매 ' + g + '</small>' : '') +
            (it.length ? '<small class="vgit">' + esc(it.join(', ')) + '</small>' : '') +
            '</span>'
          );
        }).join('') +
        '</div>'
      : '<p class="small muted">등록된 브랜드가 없어요.</p>') +
    fxGradeHTML(x.fx.id) +
    '<div class="row">' +
    (x.bl.t !== 'st' && CTX.dpTo
      ? '<button class="btn" data-act="vgdp" data-v="' + x.bl.id + '">' + ic('plus') + ' DP 기록</button>'
      : '') +
    (x.bl.t !== 'st' && CTX.reg
      ? '<button class="btn ghost" data-act="vropen" data-v="' + x.bl.id + '">' + ic('edit') + ' 상품 등록</button>'
      : '<button class="btn ghost" data-act="vgpick">' + ic('edit') + ' 배치 수정</button>') +
    '</div><p class="small muted">' +
    (x.bl.t === 'st'
      ? '배치 수정에서 적재한 브랜드를 선택해요.'
      : '상품 등록은 지금 진열된 상품을 처음 등록하거나 정정할 때, DP 기록은 진열을 변경했을 때 사용해요.') +
    ' 그날 밤 배치 기록에 남아요.</p>' +
    (CTX.dpLog ? CTX.dpLog(x.bl.id) : '') +
    '</div>'
  );
}
function pickHTML() {
  var on = {};
  M.pick.forEach((b) => (on[b] = 1));
  var all = Object.keys(CTX.brands).sort((a, b) => a.localeCompare(b, 'ko')),
    q = M.q.replace(/\s+/g, '').toLowerCase();
  M.pick.forEach((b) => all.indexOf(b) < 0 && all.unshift(b));
  return (
    '<p class="lbl">브랜드 선택 · ' +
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

export { viewHTML, asideHTML };
