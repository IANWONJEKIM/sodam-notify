/* ⚙ VMD 설정 화면과 저장 (vmd.js 에서 나눔) */
import { narrow } from './state.js';
import { esc } from './util.js';
import { ic } from './ui/icons.js';
import { cfg, hasMap, vItems, V, fail } from './vmdcore.js';
import { dref } from './store.js';

function setHTML() {
  var c = cfg(),
    h =
      '<div class="ocard"><h3>플라노그램</h3><p class="small muted" style="margin:0">층마다 구역을 만들고, 구역마다 블록(일반·LED·적재)을 만들어요. 직원 누구나 수정해요.</p>' +
      (narrow()
        ? '<p class="small" style="margin:0">편집은 PC에서 해요.</p>'
        : '<div class="row"><button class="btn" data-act="vgedit">플라노그램 편집</button></div>') +
      '</div>' +
      (hasMap()
        ? '<div>'
        : '<div class="ocard"><h3>구역 목록</h3><p class="small muted" style="margin:0">매장 지도를 만들기 전까지 DP 기록에서 선택하는 구역이에요.</p>');
  (hasMap() ? [] : ['1F', '2F']).forEach(function (fl) {
    h +=
      '<p class="lbl">' +
      fl +
      '</p><div class="ochs">' +
      c.zones[fl]
        .map(
          (z) =>
            '<span class="chip vzc">' +
            esc(z) +
            '<button class="ib" data-act="vzrm" data-v="' +
            esc(fl + '|' + z) +
            '" aria-label="' +
            esc(z) +
            ' 삭제">' +
            ic('x') +
            '</button></span>',
        )
        .join('') +
      '</div><div class="row"><input class="inp" id="vz-' +
      fl +
      '" maxlength="30" placeholder="' +
      fl +
      ' 구역 추가"><button class="btn sm" data-act="vzadd" data-v="' +
      fl +
      '">추가</button></div>';
  });
  h +=
    '</div><div class="ocard"><h3>VMD 제외</h3><p class="small muted" style="margin:0">제안·분석 계산에서 제외해요 (행사·팝업·VMD 담당이 아닌 브랜드).</p>';
  [
    ['c', '카테고리'],
    ['m', '브랜드'],
  ].forEach(function (x) {
    h +=
      '<p class="lbl">' +
      x[1] +
      '</p><div class="ochs">' +
      (c.ex[x[0]].length
        ? c.ex[x[0]]
            .map(
              (v) =>
                '<span class="chip vzc">' +
                esc(v) +
                '<button class="ib" data-act="vxrm" data-v="' +
                esc(x[0] + '|' + v) +
                '" aria-label="삭제">' +
                ic('x') +
                '</button></span>',
            )
            .join('')
        : '<span class="small muted">없음</span>') +
      '</div><div class="row"><input class="inp" id="vx-' +
      x[0] +
      '" maxlength="60" list="vx-' +
      x[0] +
      '-l" placeholder="' +
      x[1] +
      ' 이름"><datalist id="vx-' +
      x[0] +
      '-l">' +
      exOpts(x[0]) +
      '</datalist><button class="btn sm" data-act="vxadd" data-v="' +
      x[0] +
      '">추가</button></div>';
  });
  var r = c.rule;
  h +=
    '</div><div class="ocard"><h3>제안 기준</h3><div class="ogrid">' +
    [
      ['cool', '이동 후 배치 유지(일)', r.cool],
      ['newd', '첫 판매 후 배치 유지(일)', r.newd],
      ['daily', '표시할 제안 수', r.daily],
    ]
      .map(
        (x) =>
          '<label class="fld">' +
          x[1] +
          '<input class="inp" type="number" data-vrule="' +
          x[0] +
          '" value="' +
          x[2] +
          '"></label>',
      )
      .join('') +
    '</div></div>';
  return h;
}
function exOpts(k) {
  var o = {};
  vItems().forEach(function (it) {
    var v = k === 'c' ? it.c : it.br;
    if (v) o[v] = 1;
  });
  return Object.keys(o)
    .sort((a, b) => a.localeCompare(b, 'ko'))
    .map((v) => '<option value="' + esc(v) + '">')
    .join('');
}

/* ── 클릭 ── */
function saveCfg(patch) {
  return dref('vmd/cfg')
    .set(Object.assign({}, V.cfg || {}, patch, { at: Date.now() }))
    .catch(fail);
}

export { setHTML, saveCfg };
