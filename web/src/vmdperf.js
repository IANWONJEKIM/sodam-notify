/* 📈 VMD 위치 분석(구역·진열대의 성과만) · 성과 분석(브랜드 · DP 전후) */
import { V, chips, fxSt, fxTxt, recHTML, walkTxt, stayTxt, byDate } from './vmdcore.js';
import { trendHTML } from './vmdblk.js';
import { levelOf } from '../../functions/vmdlevel.js';
import { esc, nn, md, mdS, addD, today } from './util.js';
import { ic } from './ui/icons.js';
import { narrow } from './state.js';
import { pct, qty1, wonK, DMIN } from '../../functions/vmdrules.js';
import * as P from '../../functions/vmdmaprules.js';
import { dpCard } from './vmdlog.js';

var PSPAN = [
  ['30', '최근 30일'],
  ['90', '90일'],
  ['all', '전체'],
];
/* 성과 분석: [브랜드 | DP 전후] — 위치 분석(fixHTML)은 구역·진열대만 (원제님 2026-12-29) */
function resHTML(R) {
  return (
    '<div class="stf">' +
    chips(
      'vpv',
      [
        ['br', '브랜드'],
        ['dp', 'DP 전후'],
      ],
      V.pv,
    ) +
    '</div>' +
    (V.pv === 'dp' ? dpHTML(R) : brandHTML(R))
  );
}
/* 펼치는 한 줄: PC 는 그 자리에서, 휴대폰은 한 화면 */
function openRow(o) {
  return (
    '<button class="ocard vprow' +
    (o.open ? ' on' : '') +
    '" data-act="' +
    o.act +
    '" data-v="' +
    esc(o.v) +
    '" aria-expanded="' +
    !!o.open +
    '"><span class="vpe' +
    (o.cls ? ' ' + o.cls : '') +
    '">' +
    o.num +
    '<small>' +
    o.unit +
    '</small></span><span class="vpb"><b>' +
    o.ttl +
    '</b><small class="muted">' +
    o.sub +
    '</small></span><span class="vpch">' +
    ic('chev') +
    '</span></button>' +
    (o.open ? '<div class="ocard vdet' + (V.pjust === o.v ? ' vpsub in' : '') + '">' + o.body() + '</div>' : '')
  );
}
function one(act, label, rows, key) {
  /* 휴대폰: 고른 것만 한 화면 */
  if (!narrow() || !key || !rows[key]) return '';
  return (
    '<button class="btn ghost sm vpback" data-act="' +
    act +
    '" data-v="">' +
    ic('back') +
    ' ' +
    label +
    '</button>' +
    rows[key]()
  );
}
function table(th, rows) {
  return (
    '<div class="vtbw"><table class="vtb"><thead><tr>' +
    th.map((x, i) => '<th' + (i ? ' class="n"' : '') + '>' + x + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows
      .map((r) => '<tr>' + r.map((x, i) => '<td' + (i ? ' class="n"' : '') + '>' + x + '</td>').join('') + '</tr>')
      .join('') +
    '</tbody></table></div>'
  );
}
/* ── 위치 평가: 판매 · 체류 · 종합 레벨 (원제님 2026-12-31, 계산 functions/vmdlevel.js) ── */
var GCLS = { A: 'hi', B: '', C: 'lo', D: 'lo' };
function level(f) {
  var s = stayTxt(f.id);
  return s && levelOf(f.lv, s[0]);
}
function gr(f) {
  return (level(f) || { g: 'Z' }).g;
}
function saleTxt(f) {
  /* 보통 = 비슷하거나 아직 우연일 수 있는 차이라 숫자는 펼친 뒤에만 */
  if (f.lv) return [f.lv, f.lv === 'mid' ? '판매 보통' : (f.lv === 'hi' ? '판매 우수 ' : '판매 저조 ') + pct(f.rel)];
  return ['', !f.bd ? '판매 기록 없음' : f.days < DMIN ? '판매 수집 중 ' + f.days + '/' + DMIN + '일' : fxSt(f)[1]];
}
function lvTxt(x) {
  return '<b class="vlv' + (x[0] ? ' ' + x[0] : '') + '">' + esc(x[1]) + '</b>';
}
function fixHTML(R) {
  if (!R.hasMap) return recHTML(R);
  var fl = V.pfl || '',
    rows = {},
    L = Object.keys(R.fx)
      .map((k) => R.fx[k])
      .filter((f) => !fl || f.fl === fl)
      .sort(
        (a, b) =>
          (gr(a) < gr(b) ? -1 : gr(a) > gr(b) ? 1 : 0) ||
          b.enough - a.enough ||
          (a.enough ? b.rel - a.rel : (b.nd || 0) - (a.nd || 0)),
      );
  L.forEach(function (f) {
    rows[f.id] = function () {
      var l = level(f),
        st = stayTxt(f.id);
      return openRow({
        act: 'vpfx',
        v: f.id,
        open: V.pfx === f.id,
        cls: !st ? f.lv : l ? GCLS[l.g] : '',
        num: !st ? (f.rel == null || !f.enough ? '—' : pct(f.rel)) : l ? l.g : '—',
        unit: !st ? '다른 위치보다' : l ? '종합 레벨' : f.days >= DMIN && !f.lv ? '비교 전' : '수집 중',
        ttl: esc(f.fl + ' ' + f.name) + (l ? ' · ' + l.n : ''),
        sub: lvTxt(saleTxt(f)) + (st ? ' · ' + lvTxt(st) : ''),
        body: () => fixDetail(f),
      });
    };
  });
  return (
    one('vpfx', '구역', rows, V.pfx) ||
    recHTML(R) +
      '<p class="small muted rhelp"><b>판매</b>는 같은 카테고리 브랜드가 다른 위치에 있을 때와, <b>체류</b>는 같은 층의 다른 위치와 비교해요. 종합 레벨(A~D)은 판매를 체류보다 2배 중요하게 반영하고, 두 데이터가 모두 쌓이면 표시돼요. 우연히 생길 수 있는 차이는 보통으로 봐요. 상품이 모두 품절이던 날은 제외하고, 넓은 구역은 체류가 길게 나올 수 있어요.</p><div class="stf">' +
      chips('vpfl', [['', '전체']].concat(P.FLOORS.map((x) => [x, x])), fl) +
      '</div>' +
      (L.length ? L.map((f) => rows[f.id]()).join('') : '<p class="muted stempty">이 층에는 구역이 없어요.</p>')
  );
}
/* 여러 구역에 나뉘어 있던 브랜드 = 판매를 구역 수로 나눈 추정 */
function splitTxt(x) {
  return x.k > 1 ? ' <span class="small muted">' + x.k + '곳 · 나눠 계산</span>' : '';
}
function num1(n) {
  return Math.round(n * 10) / 10;
}
function fixDetail(f) {
  var w = walkTxt(f.id),
    l = level(f);
  return (
    (l ? '<p class="small vlwhy"><b>' + l.g + ' · ' + l.n + '</b> ' + esc(l.t) + '</p>' : '') +
    trendHTML(f) +
    '<p class="lbl">판매 비교</p><p class="small" style="margin:0">' +
    esc((f.enough ? '다른 위치보다 ' + pct(f.rel) + ' · ' : '') + fxSt(f)[1] + ' · ' + fxTxt(f)) +
    '</p>' +
    (w ? '<p class="small" style="margin:0">' + esc(w) + '</p>' : '') +
    '<p class="small" style="margin:0">' +
    (f.same
      ? '<b>같은 브랜드끼리 비교</b> · 여기와 다른 위치에 모두 있던 브랜드 ' +
        f.same.n +
        '개는 여기서 ' +
        pct(f.same.rel) +
        (f.same.sure ? '' : ' (아직 우연일 수 있어요)')
      : '<span class="muted">여기와 다른 위치에 7일 이상씩 있던 브랜드가 생기면 같은 브랜드끼리도 비교해요.</span>') +
    '</p>' +
    (f.brs.length
      ? table(
          ['브랜드', '배치 일수', '판매 건수', '10일에'],
          f.brs.map((x) => [
            esc(x.b) + splitTxt(x) + (f.now.indexOf(x.b) >= 0 ? ' <span class="small muted">지금</span>' : ''),
            x.days + '일',
            num1(x.n) + '건',
            qty1(x.nd * 10) + '건',
          ]),
        )
      : '<p class="small muted" style="margin:0">' +
        (f.now.length ? '현재 진열 브랜드: ' + esc(f.now.join(', ')) : '현재 진열 중인 브랜드가 없어요.') +
        '</p>')
  );
}
/* 브랜드 지금 자리 · 적재 */
function locTxt(b) {
  if (!b.locs) return '';
  var s = b.locs.map((o) => o.fl + ' ' + o.lb.join(', ')).join(' · ');
  return s ? '위치 ' + s : '위치 미등록';
}
function brandHTML(R) {
  var q = nn(V.bq || ''),
    cats = {},
    rows = {},
    all = Object.keys(R.brands).map((k) => R.brands[k]);
  all.forEach((b) => (cats[b.cat] = 1));
  if (V.bcat && !cats[V.bcat]) V.bcat = '';
  var L = all
    .filter((b) => (!V.bcat || b.cat === V.bcat) && (!q || nn(b.name).indexOf(q) >= 0))
    .sort((a, b) => b.n30 - a.n30 || b.q30 - a.q30 || a.name.localeCompare(b.name, 'ko'));
  all.forEach(function (b) {
    rows[b.name] = function () {
      return openRow({
        act: 'vpbr',
        v: b.name,
        open: V.pbr === b.name,
        num: b.n30,
        unit: '30일 건수',
        ttl:
          esc(b.name) +
          ' <span class="small muted">' +
          esc(b.cat) +
          (b.grade ? ' · 판매 ' + b.grade : '') +
          (b.keep ? ' · 배치 유지 중' : '') +
          '</span>',
        sub:
          '일평균 ' +
          qty1(b.qd) +
          '개 · ' +
          wonK(b.rd) +
          ' · 재고 ' +
          b.stock +
          (locTxt(b) ? ' · ' + esc(locTxt(b)) : ''),
        body: () => brandDetail(R, b),
      });
    };
  });
  return (
    one('vpbr', '브랜드', rows, V.pbr) ||
    '<p class="small muted rhelp">위치와 상관없이 최근 30일 판매예요. 건수 = 그날 팔린 상품마다 1건(많이 사 간 한 번도 1건) · 판매 A·B·C는 같은 카테고리 안 순위예요.</p>' +
      '<input class="inp stq" id="v-bq" type="search" placeholder="브랜드 검색" autocomplete="off" value="' +
      esc(V.bq || '') +
      '"><div class="stf">' +
      chips(
        'vbcat',
        [['', '전체']].concat(
          Object.keys(cats)
            .sort((a, b) => a.localeCompare(b, 'ko'))
            .map((c) => [c, c]),
        ),
        V.bcat || '',
      ) +
      '</div>' +
      (L.length
        ? L.slice(0, V.more || 40)
            .map((b) => rows[b.name]())
            .join('')
        : '<p class="muted stempty">일치하는 브랜드가 없어요.</p>') +
      (L.length > (V.more || 40) ? '<button class="btn ghost stmore" data-act="vmore">더 보기</button>' : '')
  );
}
/* 브랜드의 힘: 자리를 옮겨도 꾸준한가 (원제님 2026-12-31 "어느 자리로 가던 잘 팔리는 브랜드") */
function powHTML(b) {
  var p = b.pw;
  return (
    '<p class="small" style="margin:0"><b>브랜드 판매력</b> · ' +
    (!p
      ? '<span class="muted">한 구역에 7일 이상 진열한 기록이 쌓이면 표시돼요.</span>'
      : '같은 카테고리의 다른 브랜드보다 ' +
        pct(p.rel) +
        ' · ' +
        (p.n < 2
          ? '다른 위치에도 진열해 보면 위치의 영향인지 알 수 있어요'
          : p.n +
            '개 구역 중 ' +
            p.up +
            '곳에서 평균 이상' +
            (p.up === p.n ? ' · 위치가 바뀌어도 꾸준히 판매돼요' : p.up ? ' · 위치에 따라 차이가 있어요' : ''))) +
    '</p>'
  );
}
function brandDetail(R, b) {
  var logs = byDate(R.evs.filter((l) => l.brand === b.name)),
    ps = b.prods.slice(0, 15);
  return (
    (b.keep
      ? '<p class="small" style="margin:0"><b>배치 유지 중</b> · ' +
        md(b.keep.d) +
        (b.keep.why === 'new' ? ' 처음 팔렸어요. ' : ' 옮겼어요. ') +
        md(b.keep.until) +
        '까지 그대로 두면 데이터가 쌓여요.</p>'
      : '') +
    powHTML(b) +
    '<p class="lbl">위치 이력</p>' +
    (b.path && b.path.length
      ? table(
          ['위치', '기간', '배치 일수', '10일에'],
          b.path.map((x) => [
            esc(x.name) + splitTxt(x),
            mdS(x.a) + '~' + mdS(x.z),
            x.days + '일',
            qty1(x.nd * 10) + '건',
          ]),
        )
      : '<p class="small muted" style="margin:0">아직 배치 기록이 없어요. 플라노그램에 배치를 등록한 날부터 쌓여요.</p>') +
    (b.st && b.st.length ? '<p class="small muted" style="margin:0">적재 ' + esc(b.st.join(', ')) + '</p>' : '') +
    '<p class="lbl">상품별 최근 30일</p>' +
    table(
      ['상품', '건수', '수량', '금액', '재고'],
      ps.map((p) => [esc(p.n), p.c, p.q, wonK(p.r), p.stock == null ? '—' : p.stock]),
    ) +
    (b.prods.length > 15 ? '<p class="small muted" style="margin:0">외 ' + (b.prods.length - 15) + '개</p>' : '') +
    (logs.length
      ? '<p class="lbl">DP 전후 ' +
        logs.length +
        '번</p>' +
        logs
          .slice(0, 5)
          .map((l) => dpCard(R, l))
          .join('')
      : '')
  );
}
/* DP 전후: 판정하지 않고 숫자와 데이터 양만 */
function dpHTML(R) {
  var since = V.pspan === 'all' ? '' : addD(today(), -V.pspan),
    L = byDate(R.evs.filter((l) => l.date >= since && R.brands[l.brand]));
  return (
    '<p class="small muted rhelp">진열 변경 전 14일과 변경 후 14일의 판매예요. 행사·계절·재고 때문에도, 우연히도 크게 달라질 수 있어서 효과라고 단정하지 않아요. 같은 카테고리의 변화와 함께 봐 주세요.</p><div class="stf">' +
    chips('vpspan', PSPAN, V.pspan) +
    '<span class="small muted">' +
    L.length +
    '건</span></div>' +
    (L.length
      ? L.slice(0, V.more || 40)
          .map((l) => dpCard(R, l))
          .join('')
      : '<p class="muted stempty">이 기간에 이동 기록이 없어요.</p>') +
    (L.length > (V.more || 40) ? '<button class="btn ghost stmore" data-act="vmore">더 보기</button>' : '')
  );
}

export { fixHTML, resHTML };
