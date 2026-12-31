/* 🧭 VMD 의 밑바탕 (vmd.js 에서 나눔) — 상태 V · 데이터 듣기 · 위치 계산 부르기 · 같이 쓰는 그리기 조각
   화면 파일(vmd·vmdperf·vmdlog·vmdgal·vmdset)은 가져오지 않아요 */
import { invItems, isStop, invVer, fixProds } from './invdb.js';
import { toast, errMsg, addD, today, nn, esc } from './util.js';
import { salesDays, salesReady, salesVer } from './salesdb.js';
import { vmdCalc, DMIN, BRMIN, dpTxt, per10 } from '../../functions/vmdrules.js';
import { mapData } from './vmdmap.js';
import { walkSum, walkBase } from './walk.js';
import { on } from './feat.js';
import { dur, walkMix, WMIN } from '../../functions/walkrules.js';
import { itemsAt, liveAt } from '../../functions/vmdlinkrules.js';
import * as P from '../../functions/vmdmaprules.js';
import { narrow } from './state.js';

/* VMD 가 다루는 상품 = 판매 중단(OPS)은 빼고 (원제님 2026-12-10: 판매 중단인데 VMD 가 계속 챙길 필요 없음) */
function vItems() {
  return (invItems() || []).filter((it) => !isStop(it));
}

var V = { v: 'todo', pv: 'br', pspan: '30', snaps: {} };
var RDEF = { cool: 14, newd: 14, daily: 5 };
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
function cfg() {
  var c = V.cfg || {};
  return {
    ex: Object.assign({ c: [], m: [], n: [] }, c.ex || {}),
    rule: Object.assign({}, RDEF, c.rule || {}),
  };
}
/* 매출: 최근 120일(신상 = 처음 팔린 날 + 그 전 4주) 또는 가장 이른 DP 기록 14일 전부터 — 앱 공용 매출(salesdb) · 옛 이름은 fixProds 로 지금 이름에 */
function salesFrom() {
  var from = addD(today(), -120);
  (V.logs || []).forEach(function (l) {
    if (l.date && addD(l.date, -15) < from) from = addD(l.date, -15);
  });
  return from;
}
/* {날짜: {t 매출, p{nn(이름): [매출, 수량, 카테고리]}}} · 띄어쓰기만 다른 이름은 더해요 */
var VS = { v: '', d: null };
function vSales() {
  var from = salesFrom();
  if (!salesReady(from)) return null;
  var key = salesVer() + '|' + invVer() + '|' + from;
  if (VS.v === key) return VS.d;
  var S0 = salesDays(),
    D = {};
  Object.keys(S0).forEach(function (d) {
    if (d < from) return;
    var x = S0[d],
      fp = fixProds(x.prods || {}),
      p = {};
    Object.keys(fp).forEach(function (n) {
      var k = nn(n),
        a = fp[n] || [],
        o = p[k];
      p[k] = o ? [(+o[0] || 0) + (+a[0] || 0), (+o[1] || 0) + (+a[1] || 0), o[2] || a[2]] : a;
    });
    D[d] = { t: +x.sales || 0, p: p };
  });
  VS = { v: key, d: D };
  return D;
}

/* 지도·위치 분석에 쓰는 지금 진열 (판매 중단은 뺌) → 블록 → 브랜드 → 상품 (등록한 상품 + 예전 기록으로 아는 만큼) · 블록 → 브랜드 */
var IA = { k: '', o: null };
function live() {
  var D = mapData(),
    k = [V.ver, V.rver, D.ver, invVer()].join('|');
  if (!D.map) return { it: {}, bb: {}, place: D.place };
  if (IA.k !== k)
    IA = {
      k: k,
      o: liveAt(
        itemsAt(V.logs || [], D.place, V.reg),
        D.map,
        D.place,
        (invItems() || []).filter((x) => x.br).map((x) => ({ br: x.br, n: x.n, id: x.id, stop: isStop(x) })),
      ),
    };
  return IA.o;
}
/* ── 계산 ── */
var CALC = null,
  CVER = '';
function calc() {
  var c = cfg(),
    items = vItems(),
    md0 = mapData(),
    key = [V.ver, salesVer(), items.length, invVer(), today(), JSON.stringify(c), md0.ver, V.rver].join(
      '|',
    ); /* 재고 수량만 바뀌어도 다시 계산 */
  if (CALC && CVER === key) return CALC;
  CVER = key;
  CALC = vmdCalc({
    cfg: c,
    items: items,
    sd: vSales(),
    logs: V.logs,
    today: today(),
    nn: nn,
    map: md0.map,
    place: live().place,
    snaps: V.snaps,
  });
  return CALC;
}
/* 👣 발길 = OPS 동선 기록 최근 90일 (판매 점수와 섞지 않아요) · 꺼져 있거나 불러오는 중이면 null */
function walks() {
  return on('walk') ? walkMix(walkSum(walkBase(), today()), walkSum(walkBase(), today(), 'new')) : null;
}
function walkZ(id) {
  var W = walks();
  return W && W.n ? W.zs.filter((z) => z.id === id)[0] : null;
}
/* '최근 90일 발길: 58팀 중 20팀(34%) 멈춤 · 45초' */
function walkTxt(id) {
  var z = walkZ(id);
  if (!z || !z.N) return '';
  return (
    '최근 90일 체류: ' +
    (z.fl === '2F' ? '2층에 간 ' : '') +
    z.N +
    '팀 중 ' +
    Math.round(z.t) +
    '팀(' +
    Math.round(z.r * 100) +
    '%)' +
    (z.t ? ' · ' + dur(z.ms) + ' · 팀당 ' + dur(z.pt) : '') +
    (z.sp > 1 ? ' · 이전 기록은 ' + z.sp + '곳으로 나눠 계산' : '')
  );
}
/* 체류 평가 한 줄 [lv, 글] · 기능을 껐거나 불러오는 중이면 null */
function stayTxt(id) {
  var W = walks(),
    z = walkZ(id);
  if (!W) return null;
  if (!z || !z.N) return ['', '체류 기록 없음'];
  if (!z.lv) return ['', '체류 수집 중 ' + Math.round(z.N) + '/' + WMIN + '팀'];
  return [z.lv, '체류 ' + { hi: '많음', mid: '보통', lo: '적음' }[z.lv] + ' 팀당 ' + dur(z.pt)];
}
/* 자리 기록이 얼마나 쌓였나 (지도·배치가 없으면 무엇부터 할지) */
function recHTML(R) {
  var md0 = mapData(),
    st = R.hasMap ? P.placeStats(md0.map, md0.place, live().bb) : null,
    h = '<div class="ocard vrec"><div class="vrecb"><b>';
  if (!R.hasMap)
    h +=
      '배치 기록이 아직 없어요</b><small class="muted">플라노그램을 만들고 블록마다 브랜드를 등록하면, 그날부터 매일 밤 배치가 기록돼요.' +
      (narrow() ? ' 플라노그램은 PC에서 만들어요.' : '') +
      '</small></div>' +
      (narrow() ? '' : '<button class="btn sm" data-act="vgedit">플라노그램 만들기</button>');
  else if (!st.done)
    h +=
      '플라노그램에 브랜드를 배치해 주세요</b><small class="muted">배치를 등록한 날부터 어느 위치에서 얼마나 팔리는지 쌓여요.</small></div><button class="btn sm" data-act="vsub" data-v="map">배치 넣기</button>';
  else
    h +=
      '배치 기록 ' +
      R.nrec +
      '일' +
      (R.nrec < DMIN ? ' / ' + DMIN + '일' : '') +
      '</b><small class="muted">' +
      (R.nrec < DMIN
        ? DMIN + '일 이상 기록되면 위치별 비교가 시작돼요. 기록 기간이 길수록 비교가 정확해져요.'
        : '기록 기간이 길수록 비교가 정확해져요.') +
      (st.done < st.total ? ' 배치를 등록한 블록 ' + st.done + '/' + st.total : '') +
      '</small></div>' +
      (R.nrec < DMIN
        ? '<i class="vbar"><i style="width:' + Math.round((100 * R.nrec) / DMIN) + '%"></i></i>'
        : V.v === 'perf'
          ? ''
          : '<button class="btn sm ghost" data-act="vsub" data-v="perf">위치 분석</button>');
  return h + '</div>';
}
function byDate(L) {
  return L.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0));
}
function moveTxt(l) {
  if (l.v === 4) return dpTxt(l);
  if (l.v === 3) {
    var f3 = l.fromNew
        ? '신규 진열'
        : l.from && l.from.fx
          ? l.from.fl + ' ' + l.from.name
          : l.lk && l.lk.from0 && l.lk.from0.z
            ? l.lk.from0.fl + ' ' + l.lk.from0.z + (l.lk.from0.s ? ' · ' + l.lk.from0.s : '')
            : '',
      t3 = l.out
        ? '진열 제외'
        : l.to && l.to.fx
          ? l.to.fl + ' ' + l.to.name + ' (' + (l.to.lb || []).join(', ') + ')' + (l.keep ? ' · 기존 위치도' : '')
          : '';
    return (f3 ? f3 + ' → ' : '') + t3;
  }
  var f = l.fromNew
      ? '신규 진열'
      : l.from && l.from.z
        ? l.from.fl + ' ' + l.from.z + (l.from.s ? ' · ' + l.from.s : '')
        : '',
    t = l.out
      ? '진열 제외'
      : l.to && (l.to.z || l.to.s)
        ? l.to.fl + ' ' + (l.to.z || '') + (l.to.s ? ' · ' + l.to.s : '')
        : l.spot
          ? (l.zone || '') + ' ' + l.spot
          : '';
  return (f ? f + ' → ' : '') + t;
}
function chips(act, list, cur) {
  return list
    .map(
      (x) =>
        '<button class="chip" data-act="' +
        act +
        '" data-v="' +
        esc(x[0]) +
        '" aria-pressed="' +
        (cur === x[0]) +
        '">' +
        esc(x[1]) +
        '</button>',
    )
    .join('');
}
/* 구역 상태 [색, 글] */
function fxSt(f) {
  return !f.bd
    ? ['', '아직 기록이 없어요']
    : f.lv === 'hi'
      ? ['ok', '판매 우수 위치']
      : f.lv === 'lo'
        ? ['warn', '판매 저조 위치']
        : f.brx
          ? ['', '브랜드 영향일 수 있어요']
          : !f.cmp
            ? ['', '비교할 같은 카테고리 위치가 없어요']
            : !f.enough
              ? [
                  '',
                  f.days < DMIN
                    ? '데이터 수집 중 ' + f.days + '/' + DMIN + '일'
                    : f.nb < BRMIN
                      ? '브랜드가 하나뿐이라 위치 비교 어려움'
                      : '판매 건수가 더 필요해요',
                ]
              : Math.abs(f.rel) >= 0.2
                ? ['', '차이가 있지만 아직 우연일 수 있어요']
                : ['', '다른 위치와 비슷해요'];
}
function fxTxt(f) {
  return f.bd ? '브랜드 하나당 ' + per10(f.nd) + ' · ' + f.days + '일 · 브랜드 ' + f.nb + '개 기록' : '기록 0일';
}

function brandsAll() {
  var o = {};
  vItems().forEach((it) => it.br && (o[it.br] = (o[it.br] || 0) + 1));
  return o;
}
/* 기록에 남기는 상품 한 줄 */
function slim(x) {
  return { n: x.n, b: String(x.b || '').split(/[,\s]+/)[0] || '', id: x.id || '' };
}
export {
  V,
  salesFrom,
  walks,
  cfg,
  calc,
  vItems,
  live,
  brandsAll,
  walkZ,
  walkTxt,
  stayTxt,
  vSales,
  byDate,
  moveTxt,
  chips,
  fxSt,
  fxTxt,
  recHTML,
  slim,
  fail,
  RDEF,
};
