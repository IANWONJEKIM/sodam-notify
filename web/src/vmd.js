/* 🪟 VMD (2026-12-01) — 대형 유통 공간 관리 방식 · 구역 등급은 사람이 정하지 않고 데이터로
   - 브랜드(상품 DB 제조사) 단위로 매일 계산: 매출 등급 ABC(30일, 상위 20%·다음 30%·나머지) · 추세(최근 7일 vs 8~35일 전, 매장 흐름 보정)
     · 재고 일수 · 신상(이전 4주 판매 없음) · 지금 자리(마지막 DP 기록)
   - 구역 효과 = 그 구역으로 옮긴 DP의 전후 14일 매출 변화(같은 기간 옮기지 않은 브랜드들 흐름으로 보정) · 한 브랜드 한 표 · 평균 쪽으로 당김(k=3) · 5표 이상만 A/B/C(1/3씩, 5~7 참고·8+ 확실)
     빼는 이동: 이유 판매 부진·신상 입고·시즌·행사·진열 손봄 / 같은 구역 안 / 같은 브랜드 이동 겹침 / 옮기기 전부터 ±50% 오르내림 (전문가 검토 2026-12-01, docs/review-log.md)
   - 오늘 할 일(우선순위): 재고 보충 → (14일 쿨다운 제외) 신상 노출 → 자리 맞바꾸기 → 급락(진열 손보기 → 그래도면 자리 옮기기) → 급증(키우기) → 재고 과다(행사·묶음) · 하루 최대 n건 + 시험 진열 1건
   - dplog v3(지도, 2026-12-21): from·to = 그때 모습 사본 {fx, fl, name, kind, cats, bl[블록 id], lb[이름표], t 'led'|'n', h} · keep(원래 자리도 둠) — 새 기록을 저장하면 vmd/place 배치도 같이(트랜잭션)
   - dplog/{id} {v:2, date, brand, items[{n,b,id}], from{fl,z,s}|null, fromNew, to{fl,z,s}, out, rs[], why, result, bf[{u,p}], af[{u,p}], reqId, by, at}
     (예전 기록 v:1 은 zone·spot 글을 구역으로 맞춘 to 를 같이 저장)
   - vmd/cfg {zones{'1F':[], '2F':[]}, ex{c[],m[],n[]}, rule{cool,newd,down,up,over,daily}} · dpreq (입고에서 넘어옴) */
import { listen, unlistenAll } from './listen.js';
import { onActs } from './acts.js';
import { ZMIN, wonK, pct, qty1, guessZone, locOf, vmdCalc } from '../../functions/vmdrules.js';
import * as P from '../../functions/vmdmaprules.js';
import { S, UN, narrow } from './state.js';
import { esc, safeUrl, toast, errMsg, dk, addD, today, md, nn, ddiff } from './util.js';
import { dref, dcol } from './store.js';
import { db } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { who } from './order.js';
import { invItems, invVer, fixProds, startStock, isStop } from './stock.js';
import { needSales, salesDays, salesReady, salesVer } from './salesdb.js';
/* VMD 가 다루는 상품 = 판매 중단(OPS)은 빼고 (원제님 2026-12-10: 판매 중단인데 VMD 가 계속 챙길 필요 없음) */
function vItems() {
  return (invItems() || []).filter((it) => !isStop(it));
}
import { upStockPhotos, upProg } from './files.js';
import { startMap, resetMap, mapPage, mapLeave, mapData } from './vmdmap.js';

var V = { v: 'todo', pf: 'all', pv: 'cat', pspan: '30' };
var ON = false;
var ZDEF = {
  '1F': [
    'FANCY',
    'LIVING',
    '로컬렉',
    '전통주 코너',
    '냉장/냉동식품',
    '소담잇츠',
    '소담 스테이지',
    '로컬팝업존',
    '캐셔',
    'AI스냅코인',
    '인포메이션 DID',
    'NFC MEDIA',
  ],
  '2F': [
    '뷰티',
    '프레그런스',
    '퍼퓸',
    '쥬얼리',
    '라이프스타일',
    '아일랜드',
    'K-GOODS',
    '로컬센트룸',
    '벨리곰 굿즈',
    '테라스',
    'AI사주',
    '인포메이션',
  ],
};
var RDEF = { cool: 14, newd: 14, down: -0.4, up: 0.5, over: 60, daily: 5, stk: 3 };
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

/* ── 날짜 ── */
function noop() {}
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
function soon() {
  if (S.tab === 'vmd') render();
}

/* ── 데이터 ── */
function startVmd() {
  if (ON) return;
  ON = true;
  startStock();
  UN.push(function () {
    unlistenAll('vmd:');
    ON = false;
    V.logs = V.req = V.cfg = null;
    resetMap();
  });
  startMap();
  listen(
    'vmd:dplog',
    dcol('dplog').orderBy('at', 'desc').limit(1500),
    function (s) {
      V.logs = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      V.ver = (V.ver || 0) + 1;
      loadSales();
      soon();
    },
    noop,
  );
  listen(
    'vmd:dpreq',
    dcol('dpreq').orderBy('at', 'desc').limit(300),
    function (s) {
      V.req = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      soon();
    },
    noop,
  );
  listen(
    'vmd:vmd/cfg',
    dref('vmd/cfg'),
    function (d) {
      V.cfg = d.data() || {};
      V.ver = (V.ver || 0) + 1;
      soon();
    },
    noop,
  );
}
function cfg() {
  var c = V.cfg || {};
  return {
    zones: c.zones && (c.zones['1F'] || c.zones['2F']) ? c.zones : ZDEF,
    ex: Object.assign({ c: [], m: [], n: [] }, c.ex || {}),
    rule: Object.assign({}, RDEF, c.rule || {}),
  };
}
/* 매출: 가장 이른 DP 기록 14일 전(또는 42일 전)부터 — 앱 공용 매출(salesdb) · 옛 이름은 fixProds 로 지금 이름에 (BOARD·OPS 와 같은 방법) */
function salesFrom() {
  var from = addD(today(), -Math.max(42, (+cfg().rule.newd || 14) + 28)); /* 신상 = 처음 팔린 날 + 그 전 4주 기록 */
  (V.logs || []).forEach(function (l) {
    if (l.date && addD(l.date, -15) < from) from = addD(l.date, -15);
  });
  return from;
}
function loadSales() {
  needSales(salesFrom(), onSales);
}
function onSales() {
  V.ver = (V.ver || 0) + 1;
  soon();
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

/* ── 계산 ── */
var CALC = null,
  CVER = '';
function calc() {
  var c = cfg(),
    items = vItems(),
    md0 = mapData(),
    key = [V.ver, salesVer(), items.length, invVer(), today(), JSON.stringify(c), md0.ver].join(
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
    place: md0.place,
  });
  return CALC;
}
function dismissed() {
  try {
    var o = JSON.parse(localStorage.getItem('sodam_vmdskip') || '{}');
    return o.d === today() ? o.k || {} : {};
  } catch {
    return {};
  }
}
function skip(key) {
  var k = dismissed();
  k[key] = 1;
  try {
    localStorage.setItem('sodam_vmdskip', JSON.stringify({ d: today(), k: k }));
  } catch {}
}
function todoList(R) {
  var sk = dismissed(),
    L = R.todo.filter((x) => !sk[x.k + '|' + x.b]),
    main = L.filter((x) => x.k !== 'test').slice(0, cfg().rule.daily),
    t = L.filter((x) => x.k === 'test').slice(0, 1);
  return main.concat(t);
}
function vmdBadge() {
  if (!ON) return 0;
  var R = calc();
  return R.ok ? todoList(R).length : 0;
}

/* ── 그리기 ── */
var MENU = [
  ['todo', 'check', '오늘 할 일'],
  ['map', 'layout', '매장 지도'],
  ['req', 'box', 'DP 요청'],
  ['log', 'image', 'DP 기록'],
  ['perf', 'chart', '성과'],
  ['zone', 'chart', '예전 구역'],
];
function vmdSide() {
  startVmd();
  var on = S.tpane !== 'list' || !narrow(),
    openReq = (V.req || []).filter((r) => r.st !== 'done').length,
    L = MENU.concat([['set', 'edit', '설정']]); /* 직원 누구나 (원제님 2026-12-20) */
  return L.map(function (m) {
    var n = m[0] === 'todo' ? vmdBadge() : m[0] === 'req' ? openReq : 0;
    return (
      '<button class="si' +
      (on && V.v === m[0] ? ' on' : '') +
      '" data-act="vsub" data-v="' +
      m[0] +
      '"><span class="hash">' +
      ic(m[1]) +
      '</span><span class="nm">' +
      m[2] +
      '</span>' +
      (n ? '<span class="cnt">' + n + '</span>' : '') +
      '</button>'
    );
  }).join('');
}
function top(title, extra) {
  return (
    '<div class="top">' +
    (narrow() ? '<button class="back" data-act="tback" aria-label="VMD 메뉴">' + ic('back') + '</button>' : '') +
    '<h2>' +
    title +
    '</h2><span class="sp"></span>' +
    (extra || '') +
    '</div>'
  );
}
function vmdHTML() {
  startVmd();
  if (V.logs) loadSales(); /* 날짜가 바뀌면 필요한 범위도 바뀌어요 (이미 받은 범위면 아무것도 안 함) */
  var body;
  if (V.f)
    return (
      top(V.f.id ? 'DP 기록' : 'DP 기록 남기기') +
      '<div class="stwrap"><div class="stmain ord">' +
      formHTML() +
      '</div></div>'
    );
  if (V.v === 'map' || V.v === 'mapedit') return mapView();
  var R = calc(),
    title = (MENU.concat([['set', '', '설정']]).filter((m) => m[0] === V.v)[0] || MENU[0])[2],
    newBtn = '<button class="btn sm" data-act="vnew">' + ic('plus') + ' DP 기록</button>';
  if (V.v === 'req') body = reqHTML();
  else if (V.v === 'log') body = logHTML(R);
  else if (V.v === 'set') body = setHTML();
  else if (!R.ok) body = '<p class="muted stempty">매출·재고·DP 기록을 불러오는 중…</p>';
  else if (V.v === 'perf') body = perfHTML(R);
  else if (V.v === 'zone') body = zoneHTML(R);
  else body = todoHTML(R);
  return (
    top(title, V.v === 'log' || V.v === 'todo' ? newBtn : '') +
    '<div class="stwrap"><div class="stmain ord">' +
    body +
    '</div></div>'
  );
}
/* 매장 지도·플라노그램 편집 (vmdmap.js) */
function mapView() {
  var R = calc(),
    edit = V.v === 'mapedit',
    ex = {},
    cs = {};
  cfg().ex.c.forEach((x) => (ex[x] = 1));
  vItems().forEach((it) => it.c && !ex[it.c] && (cs[it.c] = 1));
  return (
    top(
      edit ? '플라노그램 편집' : '매장 지도',
      edit ? '<button class="btn sm" data-act="vsub" data-v="set">완료</button>' : '',
    ) +
    mapPage(
      {
        brands: brandsAll(),
        cats: Object.keys(cs).sort((a, b) => a.localeCompare(b, 'ko')),
        grade: (b) => (R.ok && R.brands[b] ? R.brands[b].grade : ''),
        fxg: function (id) {
          var z = R.ok && R.hasMap && R.zones['fx:' + id];
          if (!z) return {};
          return {
            grade: z.grade,
            txt: z.n >= ZMIN ? pct(z.eff) + ' · ' + z.n + '표 · ' + z.conf : '측정 중 · ' + z.n + '/' + ZMIN + '건',
          };
        },
        dpTo: function (id) {
          var x = P.findBl(mapData().map, id);
          if (!x) return;
          var f = newForm();
          f.to = { fl: x.fl, fx: x.fx.id, bl: [id] };
          V.f = f;
          render();
        },
      },
      edit,
    )
  );
}
var KIND = {
  stock: ['재고', 'bad'],
  new: ['신상', 'info'],
  swap: ['자리', 'warn'],
  down: ['급락', 'bad'],
  up: ['급증', 'ok'],
  over: ['재고 과다', 'warn'],
  spot: ['자리', 'warn'],
  test: ['시험', 'info'],
};
function todoHTML(R) {
  var L = todoList(R),
    h =
      '<p class="small muted rhelp">브랜드 판매 수량(최근 30일, 같은 카테고리 안 순위)·추세(최근 7일 vs 이전 4주, 같은 카테고리 흐름 보정)·재고·구역 효과로 매일 다시 계산해요. DP를 바꾼 브랜드는 ' +
      cfg().rule.cool +
      '일 동안 판정만 해요.</p>';
  if (!L.length) return h + '<p class="muted stempty">오늘 손볼 곳이 없어요. 👍</p>';
  return (
    h +
    L.map(function (x, i) {
      var kd = KIND[x.k],
        b = R.brands[x.b] || {};
      return (
        '<div class="ocard vtodo"><div class="ohd"><b class="vrk">' +
        (x.k === 'test' ? '?' : i + 1) +
        '</b><b class="pill ' +
        kd[1] +
        '">' +
        kd[0] +
        '</b><span class="otl">' +
        esc(x.b) +
        (x.b2 ? ' ↔ ' + esc(x.b2) : '') +
        '</span>' +
        (b.grade ? '<b class="pill">판매 ' + b.grade + '</b>' : '') +
        '</div><div class="vact"><span>' +
        esc(x.t) +
        (x.to ? ' → <b>' + esc(x.toN || x.to) + '</b>' : '') +
        '</span>' +
        (x.k === 'stock' ? '' : '<button class="btn sm" data-act="vdo" data-v="' + i + '">실행</button>') +
        '<button class="btn sm ghost" data-act="vskip" data-v="' +
        esc(x.k + '|' + x.b) +
        '">넘기기</button></div><p class="small muted" style="margin:0">' +
        esc(x.why) +
        (x.gain ? ' · 하루 약 ' + wonK(x.gain) + ' 영향' : '') +
        '</p></div>'
      );
    }).join('')
  );
}
var PST = {
  up: ['ok', '효과 있음'],
  flat: ['', '비슷'],
  down: ['bad', '떨어짐'],
  wait: ['info', '측정 중'],
  upish: ['', '오름 · 불확실'],
  downish: ['', '내림 · 불확실'],
  gone: ['', '판매 멈춤'],
  nobase: ['', '비교 불가'],
  new: ['info', '새 진열'],
  few: ['', '판매 적음'],
};
function moveTxt(l) {
  if (l.v === 3) {
    var f3 = l.fromNew ? '신규 진열' : l.from && l.from.fx ? l.from.fl + ' ' + l.from.name : '',
      t3 = l.out
        ? '진열 제외'
        : l.to && l.to.fx
          ? l.to.fl + ' ' + l.to.name + ' (' + (l.to.lb || []).join(', ') + ')' + (l.keep ? ' · 원래 자리도' : '')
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
/* 성과 (원제님 2026-12-21): [카테고리별 | DP별] · 기간 30일·90일·전체 · 판정 = 수량(오차 고려), 금액은 옆에 */
var PSPAN = [
  ['30', '최근 30일'],
  ['90', '90일'],
  ['all', '전체'],
];
var PDONE = { up: 1, upish: 1, flat: 1, downish: 1, down: 1 };
function perfLogs(R) {
  var since = V.pspan === 'all' ? '' : addD(today(), -(+V.pspan || 30));
  return (V.logs || []).filter((l) => l.date && l.date >= since && l.brand && R.brands[l.brand]);
}
/* 효과 평균 (수량 무게 · 로그) — 끝난 판정만 */
function avgEff(R, L) {
  var sw = 0,
    sv = 0;
  L.forEach(function (l) {
    var o = R.perf[l.id] || {};
    if (!PDONE[o.st]) return;
    var w = o.w || 1;
    sw += w;
    sv += w * Math.log(1 + Math.max(-0.9, Math.min(3, o.rel)));
  });
  return sw ? Math.exp(sv / sw) - 1 : null;
}
function cntOf(R, L) {
  var c = { all: L.length, up: 0, ish: 0, flat: 0, down: 0, wait: 0, etc: 0 };
  L.forEach(function (l) {
    var s = (R.perf[l.id] || {}).st;
    if (s === 'upish' || s === 'downish') c.ish++;
    else if (c[s] != null) c[s]++;
    else c.etc++;
  });
  return c;
}
function cntTxt(c) {
  return [
    ['up', '효과'],
    ['ish', '불확실'],
    ['flat', '비슷'],
    ['down', '떨어짐'],
    ['wait', '측정 중'],
  ]
    .filter((x) => c[x[0]])
    .map((x) => x[1] + ' ' + c[x[0]])
    .join(' · ');
}
function perfCard(R, l) {
  var o = R.perf[l.id] || {},
    c = PST[o.st] || ['', ''];
  return (
    '<button class="ocard vperf" data-act="vopen" data-v="' +
    l.id +
    '"><span class="vbig ' +
    (o.st || '') +
    '"><b>' +
    (o.rel != null ? pct(o.rel) : o.st === 'wait' ? 'D+' + -ddiff(l.date) : '—') +
    '</b><small>' +
    c[1] +
    '</small></span><span class="vpb"><b>' +
    esc(l.brand) +
    '</b><small class="muted">' +
    md(l.date) +
    ' · ' +
    esc(moveTxt(l)) +
    '</small><small>하루 ' +
    (o.nb ? qty1(o.bn / o.nb) + '건 → ' : '') +
    (o.na ? qty1(o.an / o.na) + '건' : '—') +
    (o.nb && o.na ? ' · ' + wonK(o.ba) + ' → ' + wonK(o.aa) : '') +
    (o.fb ? ' · 보정 없이' : '') +
    '</small></span></button>'
  );
}
/* 방금 펼친 것만 움직임 (데이터가 와서 다시 그릴 땐 그대로) */
function pJust(k) {
  V.pjust = k;
  setTimeout(function () {
    if (V.pjust === k) V.pjust = '';
  }, 400);
}
function perfHTML(R) {
  var L = perfLogs(R),
    mode = V.pv || 'cat',
    h =
      '<p class="small muted rhelp">DP 전 14일과 후 14일의 하루 <b>판매 건수</b>(그날 팔린 상품마다 1건 · 대량 구매 한 번 = 1건)를 비교해요. 같은 카테고리에서 옮기지 않은 브랜드들의 흐름만큼 빼요(판매가 적은 카테고리는 보정 없이). ±15%를 넘고 판매량에 비해 확실할 때만 효과 있음·떨어짐이에요. 불확실은 평소에도 흔히 생기는 변화라 효과로 보지 않아요. 후 14일에 하나도 안 팔리면 품절·판매 종료일 수 있어 판매 멈춤으로 따로 둬요.</p>' +
      '<div class="stf">' +
      [
        ['cat', '카테고리별'],
        ['pos', '자리별'],
        ['dp', 'DP별'],
      ]
        .map(
          (x) =>
            '<button class="chip" data-act="vpv" data-v="' +
            x[0] +
            '" aria-pressed="' +
            (mode === x[0]) +
            '">' +
            x[1] +
            '</button>',
        )
        .join('') +
      '<span class="sp"></span>' +
      PSPAN.map(
        (x) =>
          '<button class="chip" data-act="vpspan" data-v="' +
          x[0] +
          '" aria-pressed="' +
          ((V.pspan || '30') === x[0]) +
          '">' +
          x[1] +
          '</button>',
      ).join('') +
      '</div>';
  if (mode === 'dp') return h + perfDpHTML(R, L);
  if (mode === 'pos') return h + posHTML(R);
  return h + perfCatHTML(R, L);
}
function perfDpHTML(R, L) {
  var cnt = cntOf(R, L),
    F = L.filter(function (l) {
      var s = (R.perf[l.id] || {}).st;
      return (
        V.pf === 'all' ||
        s === V.pf ||
        (V.pf === 'ish' && (s === 'upish' || s === 'downish')) ||
        (V.pf === 'etc' && !(s in PDONE) && s !== 'wait')
      );
    }).sort((a, b) => b.date.localeCompare(a.date));
  var h =
    '<div class="stf">' +
    [
      ['all', '전체'],
      ['up', '효과 있음'],
      ['ish', '불확실'],
      ['flat', '비슷'],
      ['down', '떨어짐'],
      ['wait', '측정 중'],
      ['etc', '판단 보류'],
    ]
      .map(
        (x) =>
          '<button class="chip" data-act="vpf" data-v="' +
          x[0] +
          '" aria-pressed="' +
          (V.pf === x[0]) +
          '">' +
          x[1] +
          ' <b>' +
          cnt[x[0]] +
          '</b></button>',
      )
      .join('') +
    '</div>';
  if (!F.length) return h + '<p class="muted stempty">해당하는 DP가 없어요.</p>';
  return h + F.map((l) => perfCard(R, l)).join('');
}
/* 카테고리 → 브랜드 → DP (PC 그 자리에서 펼침 · 휴대폰 한 화면씩) */
function perfCatHTML(R, L) {
  var byC = {};
  L.forEach(function (l) {
    var c = (R.perf[l.id] || {}).cat || R.brands[l.brand].cat || '기타';
    (byC[c] = byC[c] || []).push(l);
  });
  var cats = Object.keys(byC).sort((a, b) => byC[b].length - byC[a].length || a.localeCompare(b, 'ko'));
  if (!cats.length) return '<p class="muted stempty">이 기간에 DP 기록이 없어요.</p>';
  var phone = narrow();
  if (phone && V.pcat && byC[V.pcat])
    return (
      '<button class="btn ghost sm vpback" data-act="vpcat" data-v="">' +
      ic('back') +
      ' 카테고리</button>' +
      catRow(R, V.pcat, byC[V.pcat], true) +
      brandRows(R, byC[V.pcat])
    );
  return cats
    .map(function (c) {
      var open = !phone && V.pcat === c;
      return (
        catRow(R, c, byC[c], open) +
        (open ? '<div class="vpsub' + (V.pjust === 'c:' + c ? ' in' : '') + '">' + brandRows(R, byC[c]) + '</div>' : '')
      );
    })
    .join('');
}
function catRow(R, c, L, open) {
  var e = avgEff(R, L),
    cnt = cntOf(R, L),
    fin = L.filter((l) => PDONE[(R.perf[l.id] || {}).st]),
    ba = fin.reduce((a, l) => a + (R.perf[l.id].ba || 0), 0),
    aa = fin.reduce((a, l) => a + (R.perf[l.id].aa || 0), 0);
  return (
    '<button class="ocard vprow' +
    (open ? ' on' : '') +
    '" data-act="vpcat" data-v="' +
    esc(c) +
    '" aria-expanded="' +
    !!open +
    '"><span class="vpe ' +
    (e == null ? '' : e >= 0.15 ? 'up' : e <= -0.15 ? 'down' : '') +
    '">' +
    (e == null ? '—' : pct(e)) +
    '</span><span class="vpb"><b>' +
    esc(c) +
    ' <span class="small muted">DP ' +
    L.length +
    '건</span></b><small class="muted">' +
    (cntTxt(cnt) || '판단 보류') +
    (fin.length ? ' · 하루 금액 ' + wonK(ba) + ' → ' + wonK(aa) : '') +
    '</small></span>' +
    '<span class="vpch">' +
    ic('chev') +
    '</span>' +
    '</button>'
  );
}
/* 브랜드 지금 자리 (지도) · 적재 */
function locTxt(b) {
  if (!b || !b.locs) return '';
  var s = b.locs.map((o) => o.lb.join(', ')).join(', ');
  return (s ? '자리 ' + s + ' · ' : '') + (b.st && b.st.length ? '적재 ' + b.st.join(', ') + ' · ' : '');
}
function brandRows(R, L) {
  var byB = {};
  L.forEach((l) => (byB[l.brand] = byB[l.brand] || []).push(l));
  return Object.keys(byB)
    .sort((a, b) => byB[b].length - byB[a].length || a.localeCompare(b, 'ko'))
    .map(function (bn) {
      var BL = byB[bn].sort((a, b) => b.date.localeCompare(a.date)),
        e = avgEff(R, BL),
        o = R.perf[BL[0].id] || {},
        open = V.pbr === bn,
        g = R.brands[bn] && R.brands[bn].grade;
      return (
        '<button class="ocard vprow sub' +
        (open ? ' on' : '') +
        '" data-act="vpbr" data-v="' +
        esc(bn) +
        '" aria-expanded="' +
        open +
        '"><span class="vpe ' +
        (e == null ? '' : e >= 0.15 ? 'up' : e <= -0.15 ? 'down' : '') +
        '">' +
        (e == null ? '—' : pct(e)) +
        '</span><span class="vpb"><b>' +
        esc(bn) +
        (g ? ' <span class="small muted">판매 ' + g + '</span>' : '') +
        '</b><small class="muted">' +
        locTxt(R.brands[bn]) +
        'DP ' +
        BL.length +
        '번 · 마지막 ' +
        md(BL[0].date) +
        ' ' +
        ((PST[o.st] || [])[1] || '') +
        '</small></span>' +
        '<span class="vpch">' +
        ic('chev') +
        '</span>' +
        '</button>' +
        (open
          ? '<div class="vpsub' +
            (V.pjust === 'b:' + bn ? ' in' : '') +
            '">' +
            BL.map((l) => perfCard(R, l)).join('') +
            '</div>'
          : '')
      );
    })
    .join('');
}
/* 자리별 (지도): 자리 효과(LED·높이) + 진열대 등급 — 기간과 상관없이 지도를 만든 뒤 DP 전부 */
var PG = [
  ['led', 'LED 블록'],
  ['n', '일반 블록'],
  ['eye', '눈높이'],
  ['up', '눈높이 위'],
  ['down', '눈높이 아래'],
];
function posHTML(R) {
  if (!R.hasMap)
    return '<p class="muted stempty">매장 지도(VMD 설정 → 플라노그램 편집)를 만들면 진열대 등급과 자리 효과가 보여요.</p>';
  var pos = R.pos || {},
    cats = Object.keys(pos)
      .filter((k) => k)
      .sort((a, b) => a.localeCompare(b, 'ko')),
    pc = V.pcatp && pos[V.pcatp] ? V.pcatp : '',
    G = pos[pc] || {},
    Z = R.zones,
    fl = V.pfl || '1F',
    ks = Object.keys(Z)
      .filter((k) => Z[k].fl === fl)
      .sort((a, b) => (Z[b].n >= ZMIN) - (Z[a].n >= ZMIN) || Z[b].eff - Z[a].eff);
  var h =
    '<div class="ocard vpos"><h3>자리 효과</h3><p class="small muted" style="margin:0">매장 지도를 만든 뒤 옮긴 DP의 전후 14일 판매 수량 변화를 자리 종류별로 모았어요. 여러 블록에 걸치면 가장 좋은 자리(LED·눈높이)로 셈 · 기간과 상관없이 전부 · ' +
    ZMIN +
    '건부터 숫자를 믿어요.</p>' +
    (cats.length
      ? '<div class="stf"><button class="chip" data-act="vpcp" data-v="" aria-pressed="' +
        !pc +
        '">전체</button>' +
        cats
          .map(
            (k) =>
              '<button class="chip" data-act="vpcp" data-v="' +
              esc(k) +
              '" aria-pressed="' +
              (pc === k) +
              '">' +
              esc(k) +
              '</button>',
          )
          .join('') +
        '</div>'
      : '') +
    '<table><tbody>' +
    PG.map(function (g) {
      var o = G[g[0]];
      return (
        '<tr><th>' +
        g[1] +
        '</th><td class="n ' +
        (o && o.n >= ZMIN ? (o.eff >= 0.15 ? 'up' : o.eff <= -0.15 ? 'down' : '') : '') +
        '">' +
        (o ? pct(o.eff) : '—') +
        '</td><td class="n small muted">' +
        (!o ? '0건' : o.n >= ZMIN ? o.n + '건' : '측정 중 ' + o.n + '/' + ZMIN) +
        '</td></tr>'
      );
    }).join('') +
    '</tbody></table></div>' +
    '<div class="stf">' +
    P.FLOORS.map(
      (x) =>
        '<button class="chip" data-act="vpfl" data-v="' + x + '" aria-pressed="' + (fl === x) + '">' + x + '</button>',
    ).join('') +
    '<span class="sp"></span><span class="small muted">진열대 등급 · 공용·카테고리 진열대 한 줄로</span></div>' +
    (R.nodiff ? '<p class="small rhelp"><b>지금은 진열대 사이에 뚜렷한 차이가 없어요.</b></p>' : '');
  if (!ks.length) return h + '<p class="muted stempty">이 층에는 진열대가 없어요.</p>';
  return h + ks.map((k) => zcard(R, Z[k], Z[k].z + (Z[k].kind === 'pub' ? ' · 공용' : ''))).join('');
}
function zcard(R, z, name) {
  return (
    '<div class="ocard vzone"><div class="ohd"><b class="vzg ' +
    (z.grade || 'n') +
    '">' +
    (z.grade || '–') +
    '</b><span class="otl">' +
    esc(name) +
    '</span><span class="small muted">' +
    (z.n >= ZMIN
      ? pct(z.eff) + ' · ' + z.n + '표 · ' + z.conf
      : z.n
        ? pct(z.eff) + ' · 측정 중 ' + z.n + '/' + ZMIN + '표'
        : '측정 중 · 0/' + ZMIN + '표') +
    '</span></div>' +
    (z.brands.length
      ? '<p class="small muted" style="margin:0">지금 ' +
        z.brands.length +
        '개 브랜드: ' +
        z.brands
          .slice(0, 8)
          .map((b) => esc(b) + (R.brands[b].grade ? '(' + R.brands[b].grade + ')' : ''))
          .join(', ') +
        (z.brands.length > 8 ? ' 외' : '') +
        '</p>'
      : '') +
    '</div>'
  );
}
/* 예전 구역 (설정 구역 이름 · 지도 전 DP 기록) */
function zoneHTML(R) {
  var Z = R.ozones,
    ks = Object.keys(Z).sort((a, b) => (Z[b].n >= ZMIN) - (Z[a].n >= ZMIN) || Z[b].eff - Z[a].eff),
    sk = R.oskip || {};
  var h =
    '<p class="small muted rhelp">구역 효과 = 그 구역으로 옮긴 DP들의 전후 14일 <b>판매 건수</b> 변화예요. 같은 카테고리에서 옮기지 않은 브랜드들의 흐름만큼 빼고, 한 브랜드는 구역마다 한 표예요. 많이 팔리는 브랜드의 표일수록 무게가 커요. 표가 적으면 평균(' +
    pct(R.ozmean) +
    ') 쪽으로 당기고, <b>' +
    ZMIN +
    '표 이상</b>인 구역만 등급을 매겨요. 평균과 확실히 차이 나야 A·C예요. 사람이 정하지 않아요.</p>' +
    (R.hasMap
      ? '<p class="small rhelp">매장 지도가 생겨서 새 DP는 진열대로 재요(성과 → 자리별). 여기는 지도 전 기록이에요.</p>'
      : '') +
    (R.onodiff ? '<p class="small rhelp"><b>지금은 구역 사이에 뚜렷한 차이가 없어요.</b></p>' : '') +
    '<p class="small muted rhelp">구역 점수에서 뺀 이동: 이유가 판매 부진·신상 입고·시즌·행사·진열 손봄 ' +
    (sk.why || 0) +
    '건 · 같은 구역 안 ' +
    (sk.same || 0) +
    '건 · 같은 브랜드 이동이 겹침 ' +
    (sk.overlap || 0) +
    '건 · 옮기기 전부터 크게 오르내리던 중 ' +
    (sk.trend || 0) +
    '건</p>';
  return h + ks.map((k) => zcard(R, Z[k], k)).join('');
}
function thumbs(l) {
  var b = (l.bf || [])[0],
    a = (l.af || [])[0];
  if (!a && !b) return '';
  return (
    '<span class="vths">' +
    (b ? '<img src="' + safeUrl(b.u) + '" alt="전" loading="lazy">' : '') +
    (b && a ? '<i>→</i>' : '') +
    (a ? '<img src="' + safeUrl(a.u) + '" alt="후" loading="lazy">' : '') +
    '</span>'
  );
}
function logHTML(R) {
  var q = String(V.q || '')
      .trim()
      .toLowerCase(),
    L = (V.logs || [])
      .filter(function (l) {
        if (!q) return true;
        return (
          [l.brand, moveTxt(l), (l.rs || []).join(' '), l.why, l.result, (l.items || []).map((x) => x.n).join(' ')]
            .join(' ')
            .toLowerCase()
            .indexOf(q) >= 0
        );
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0));
  var h =
    '<input class="inp stq" id="v-q" type="search" placeholder="브랜드·상품·위치·메모 검색" autocomplete="off" value="' +
    esc(V.q || '') +
    '"><p class="small muted stcnt">' +
    L.length +
    '건</p>';
  return (
    h +
    L.slice(0, V.more || 40)
      .map(function (l) {
        var o = R.ok ? R.perf[l.id] : null,
          c = o ? PST[o.st] : null;
        return (
          '<button class="ocard vlog" data-act="vopen" data-v="' +
          l.id +
          '"><span class="ohd"><b class="small">' +
          md(l.date) +
          '</b>' +
          (c && c[1] ? '<b class="pill ' + c[0] + '">' + c[1] + (o.rel != null ? ' ' + pct(o.rel) : '') + '</b>' : '') +
          (l.rs || []).map((r) => '<b class="pill">' + esc(r) + '</b>').join('') +
          '<span class="otl">' +
          esc(l.brand || '(브랜드 없음)') +
          '</span><span class="small muted">' +
          esc(moveTxt(l)) +
          ' · ' +
          esc(who(l.by, l.byN)) +
          '</span></span>' +
          thumbs(l) +
          (l.why ? '<span class="onote">' + esc(l.why) + '</span>' : '') +
          '</button>'
        );
      })
      .join('') +
    (L.length > (V.more || 40) ? '<button class="btn ghost stmore" data-act="vmore">더 보기</button>' : '')
  );
}
function reqHTML() {
  var L = (V.req || []).filter((r) => (V.rqDone ? r.st === 'done' : r.st !== 'done'));
  var h =
    '<p class="small muted rhelp">입고·검수에서 DP 요청한 발주가 모여요. 진열을 마치면 <b>진열 완료 · 기록하기</b>로 DP 기록을 남겨요.</p><div class="stf"><button class="chip" data-act="vrq" data-v="0" aria-pressed="' +
    !V.rqDone +
    '">진열 대기 <b>' +
    (V.req || []).filter((r) => r.st !== 'done').length +
    '</b></button><button class="chip" data-act="vrq" data-v="1" aria-pressed="' +
    !!V.rqDone +
    '">완료</button></div>';
  if (!L.length)
    return h + '<p class="muted stempty">' + (V.rqDone ? '없어요.' : '진열을 기다리는 요청이 없어요.') + '</p>';
  return (
    h +
    L.slice(0, 60)
      .map(function (r) {
        var ls = r.lines || [];
        return (
          '<div class="ocard"><div class="ohd"><b class="pill ' +
          (r.st === 'done' ? 'ok">DP 완료' : 'warn">진열 대기') +
          '</b><span class="otl">' +
          esc(r.title || '') +
          '</span><span class="small muted">' +
          ls.length +
          '품목 · ' +
          ls.reduce((a, l) => a + (+l.q || 0), 0) +
          '개 · 입고 ' +
          md(r.rcvAt ? dk(new Date(r.rcvAt)) : '') +
          ' · ' +
          esc(who(r.by, r.byN)) +
          '</span></div><p class="small muted onames">' +
          ls
            .slice(0, 5)
            .map((l) => esc(l.n) + ' ' + l.q)
            .join(' · ') +
          '</p>' +
          (r.st === 'done'
            ? ''
            : '<div class="oact"><button class="btn sm" data-act="vreqdo" data-v="' +
              r.id +
              '">진열 완료 · 기록하기</button></div>') +
          '</div>'
        );
      })
      .join('')
  );
}
function setHTML() {
  var c = cfg(),
    h =
      '<div class="ocard"><h3>플라노그램</h3><p class="small muted" style="margin:0">층마다 진열대를 만들고, 진열대 면마다 블록(일반·LED·적재)을 만들어요. 직원 누구나 수정해요.</p>' +
      (narrow()
        ? '<p class="small" style="margin:0">편집은 PC에서 해요.</p>'
        : '<div class="row"><button class="btn" data-act="vgedit">플라노그램 편집</button></div>') +
      '</div><div class="ocard"><h3>예전 구역 목록</h3><p class="small muted" style="margin:0">DP 기록에서 고르는 구역이에요. 등급은 데이터로 매겨요.</p>';
  ['1F', '2F'].forEach(function (fl) {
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
    '</div><div class="ocard"><h3>VMD 제외</h3><p class="small muted" style="margin:0">지시·성과 계산에서 빼요 (행사·팝업·VMD 담당이 아닌 브랜드).</p>';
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
    '</div><div class="ocard"><h3>규칙 숫자</h3><div class="ogrid">' +
    [
      ['cool', 'DP 후 판정 기간(일)', r.cool],
      ['newd', '신상 기간(일)', r.newd],
      ['down', '급락 기준(%)', Math.round(r.down * 100)],
      ['up', '급증 기준(%)', Math.round(r.up * 100)],
      ['over', '재고 과다(일분)', r.over],
      ['stk', '재고 보충 기준(일분)', r.stk],
      ['daily', '하루 지시 수', r.daily],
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

/* ── DP 기록 양식 ── */
/* 지도가 있으면 새 기록은 v3 (자리 = 블록 고르기) */
function hasMap() {
  var d = mapData();
  return !!(d.map && P.allFx(d.map).length);
}
function newForm() {
  var v3 = hasMap();
  return {
    date: today(),
    rs: [],
    bf: [],
    af: [],
    v3: v3,
    from: v3 ? null : { fl: '1F' },
    to: v3 ? { fl: '1F', fx: '', bl: [] } : { fl: '1F' },
  };
}
function snapTxt(s) {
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
/* 옮긴 자리: 층 → 진열대(그 브랜드 카테고리 진열대 + 공용) → 블록 여러 개 (적재 블록은 빼요) */
function blockPick(f) {
  var m = mapData().map,
    t = f.to || (f.to = { fl: '1F', fx: '', bl: [] }),
    R = calc(),
    cat = R.ok && R.brands[f.brand] ? R.brands[f.brand].cat : '',
    FX = P.allFx(m),
    fits = (q) => !cat || q.fx.kind === 'pub' || q.fx.cats.indexOf(cat) >= 0,
    anyFit = FX.some(fits),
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
      .map(
        (q) =>
          '<button class="chip" data-act="vtfx" data-v="' +
          q.fx.id +
          '" aria-pressed="' +
          (t.fx === q.fx.id) +
          '"' +
          (anyFit && !fits(q) ? ' disabled' : '') +
          '>' +
          esc(P.fxName(q.fx)) +
          (q.fx.kind === 'pub' ? ' · 공용' : '') +
          '</button>',
      )
      .join('') || '<span class="small muted">이 층에는 진열대가 없어요.</span>') +
    '</div>' +
    (cat && anyFit
      ? '<p class="small muted" style="margin:0">' + esc(cat) + ' 진열대와 공용 진열대만 고를 수 있어요.</p>'
      : '');
  if (cur) {
    var fx = cur.fx,
      bs = '';
    fx.faces.forEach(function (fc) {
      var fn = P.FACES.filter((q) => q[0] === fc.id)[0][1];
      fc.bl
        .filter((b) => b.t !== 'st')
        .forEach(function (b) {
          var hh = P.heightOf(fc, b),
            sub = [b.t === 'led' ? 'LED' : '', hh ? P.HT[hh] : '', fx.faces.length > 1 ? fn : '']
              .filter(Boolean)
              .join(' · ');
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
      ? '<p class="lbl" style="margin:8px 0 0">블록 고르기 · ' +
        t.bl.length +
        '개</p><div class="vtbl">' +
        bs +
        '</div>'
      : '<p class="small muted">이 진열대에는 진열 블록이 없어요. 플라노그램 편집에서 블록을 만들어요.</p>';
  }
  return h;
}
function brandsAll() {
  var o = {};
  vItems().forEach((it) => it.br && (o[it.br] = (o[it.br] || 0) + 1));
  return o;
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
function formHTML() {
  var f = V.f,
    h =
      '<div class="row"><button class="btn sm ghost" data-act="vfclose">' +
      ic('back') +
      ' 돌아가기</button></div><div class="ocard rform">';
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
      '</b><span class="sp"></span><button class="btn sm ghost" data-act="vbx">바꾸기</button></div><p class="small muted" style="margin:0">옮긴 상품 ' +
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
      '</div>';
  }
  h += '</div></div>';
  /* 2 원래 자리 */
  h +=
    '<div class="vstep"><b>2</b><div><div class="row"><p class="lbl" style="margin:0">원래 자리</p><span class="sp"></span><label class="rchk small"><input type="checkbox" id="vf-new"' +
    (f.fromNew ? ' checked' : '') +
    '> 신규 진열</label></div>' +
    (f.fromNew
      ? '<p class="small muted" style="margin:0">처음 진열해요.</p>'
      : !f.v3
        ? locPick('from', f.from || {})
        : f.from && f.from.fx
          ? '<p class="small vfrom">' + esc(snapTxt(f.from)) + '</p>'
          : '<p class="small muted" style="margin:0">' +
            (f.brand
              ? '매장 지도에 이 브랜드 배치가 없어요. 처음이면 신규 진열에 체크해요.'
              : '브랜드를 고르면 지금 자리가 나와요.') +
            '</p>') +
    '</div></div>';
  /* 3 옮긴 자리 */
  h +=
    '<div class="vstep"><b>3</b><div><div class="row"><p class="lbl" style="margin:0">옮긴 자리</p><span class="sp"></span><label class="rchk small"><input type="checkbox" id="vf-out"' +
    (f.out ? ' checked' : '') +
    '> 진열 제외</label></div>' +
    (f.out
      ? '<p class="small muted" style="margin:0">창고로 빼거나 진열을 내렸어요.</p>'
      : f.v3
        ? blockPick(f) +
          (f.from && f.from.fx && !f.fromNew && !f.id
            ? '<label class="rchk small"><input type="checkbox" id="vf-keep"' +
              (f.keep ? ' checked' : '') +
              '> 원래 자리도 그대로 둠 (진열을 늘렸어요)</label>'
            : '')
        : locPick('to', f.to || {})) +
    '</div></div>';
  /* 4 이유 */
  h +=
    '<div class="vstep"><b>4</b><div><p class="lbl">변경 이유</p><div class="ochs">' +
    DPRS.map(
      (r) =>
        '<button class="chip" data-act="vrs" data-v="' +
        esc(r) +
        '" aria-pressed="' +
        ((f.rs || []).indexOf(r) >= 0) +
        '">' +
        esc(r) +
        '</button>',
    ).join('') +
    '</div><textarea class="inp" id="vf-why" rows="2" maxlength="500" placeholder="메모 (선택) · 예: 눈높이 단으로 올리고 컬러 순서로">' +
    esc(f.why || '') +
    '</textarea></div></div>';
  /* 5 사진 */
  h +=
    '<div class="vstep"><b>5</b><div>' +
    phSlots('bf', '원래 진열 모습') +
    phSlots('af', '변경 후 진열 모습') +
    (f.bfAuto
      ? '<p class="small muted" style="margin:0">' +
        md(f.bfAuto) +
        ' 기록의 변경 후 사진을 가져왔어요. 지금 모습과 다르면 빼고 새로 찍어요.</p>'
      : '') +
    '</div></div>';
  if (f.id)
    h +=
      '<label class="fld">결과 메모 (선택)<textarea class="inp" id="vf-result" rows="2" maxlength="600">' +
      esc(f.result || '') +
      '</textarea></label>';
  h +=
    '<div class="row">' +
    (f.id ? '<button class="btn ghost" data-act="vfdel">' + (f.del ? '정말 삭제' : '삭제') + '</button>' : '') +
    '<span class="sp"></span><button class="btn" data-act="vfsave"' +
    (f.up ? ' disabled' : '') +
    '>저장</button></div>';
  return h + '</div>';
}
function brandRes(q) {
  q = String(q || '')
    .trim()
    .toLowerCase();
  if (!q) return '<p class="small muted">브랜드명 일부를 적어 주세요.</p>';
  var o = brandsAll(),
    L = Object.keys(o)
      .filter((b) => b.toLowerCase().indexOf(q) >= 0)
      .sort((a, b) => a.localeCompare(b, 'ko'))
      .slice(0, 20);
  return L.length
    ? '<div class="opres">' +
        L.map(
          (b) =>
            '<button class="str" data-act="vbpick" data-v="' +
            esc(b) +
            '"><span class="stn"><b>' +
            esc(b) +
            '</b></span><span class="sts">' +
            o[b] +
            '</span><span></span></button>',
        ).join('') +
        '</div>'
    : '<p class="small muted">맞는 브랜드가 없어요.</p>';
}
function setBrand(f, b) {
  f.brand = b;
  f.items = vItems()
    .filter((x) => x.br === b)
    .map((x) => ({ n: x.n, b: String(x.b || '').split(/[,\s]+/)[0] || '', id: x.id || '' }));
  /* 원래 자리·사진: 그 브랜드 마지막 기록에서 */
  var last = (V.logs || [])
    .filter((l) => l.brand === b && l.id !== f.id)
    .sort((a, c) => (c.date || '').localeCompare(a.date || '') || (c.at || 0) - (a.at || 0))[0];
  if (f.v3 && !f.id) {
    var md = mapData(),
      ids = P.brandIds(md.map, md.place, b).show;
    f.from = ids.length ? P.snapOf(md.map, ids) : null;
    f.fromNew = !f.from;
  }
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
  if (g('vf-keep')) f.keep = g('vf-keep').checked;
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
  if (!f.brand) return toast('브랜드를 골라 주세요');
  if (f.v3) return saveF3(btn);
  if (!f.out && !(f.to && f.to.z)) return toast('옮긴 자리의 구역을 골라 주세요 (진열 제외면 체크)');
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
  btn.disabled = true;
  var b = db.batch();
  if (f.id) b.update(ref, o);
  else b.set(ref, o);
  if (f.reqId && !f.id) b.update(dcol('dpreq').doc(f.reqId), { st: 'done', doneBy: S.u.uid, doneAt: t, dpId: ref.id });
  b.commit().then(
    function () {
      V.f = null;
      V.v = f.reqId ? 'req' : 'log';
      toast('DP 기록을 저장했어요 · 14일 뒤 성과가 나와요');
      render();
    },
    function (e) {
      btn.disabled = false;
      fail(e);
    },
  );
}

/* v3: 기록 + 배치(vmd/place)를 한 번에 (새 기록만 배치를 바꿔요 · 고치거나 지워도 배치는 그대로 = 물건은 이미 옮겨졌으니) */
function saveF3(btn) {
  var f = V.f,
    t = Date.now();
  if (!f.out && !(f.to && f.to.bl && f.to.bl.length)) return toast('옮긴 블록을 골라 주세요 (진열 제외면 체크)');
  var o = {
      v: 3,
      date: f.date || today(),
      brand: f.brand,
      items: f.items || [],
      from: f.fromNew ? null : f.from || null,
      fromNew: !!f.fromNew,
      out: !!f.out,
      keep: !!(f.keep && !f.fromNew && !f.out),
      rs: f.rs || [],
      why: String(f.why || '').slice(0, 500),
      result: String(f.result || '').slice(0, 600),
      bf: f.bf || [],
      af: f.af || [],
      reqId: f.reqId || '',
      updatedAt: t,
    },
    ref = f.id ? dcol('dplog').doc(f.id) : dcol('dplog').doc(),
    mr = dref('vmd/map'),
    pr = dref('vmd/place');
  if (!f.id) {
    o.by = S.u.uid;
    o.at = t;
  }
  btn.disabled = true;
  db.runTransaction(function (tr) {
    return Promise.all([tr.get(mr), tr.get(pr)]).then(function (ds) {
      var m = P.normMap(ds[0].data()),
        pl = ds[1].data() || { m: {} },
        to = f.out ? null : P.snapOf(m, f.to.bl);
      if (!f.out && !to) {
        var e = new Error('고른 블록이 지도에서 없어졌어요. 다시 골라 주세요');
        e.vg = 1;
        throw e;
      }
      o.to = to;
      if (f.id) tr.update(ref, o);
      else {
        tr.set(ref, o);
        tr.set(pr, { m: P.moveBrand(m, pl, f.brand, to ? to.bl : [], o.keep), by: S.u.uid, at: t });
      }
      if (f.reqId && !f.id)
        tr.update(dcol('dpreq').doc(f.reqId), { st: 'done', doneBy: S.u.uid, doneAt: t, dpId: ref.id });
    });
  }).then(
    function () {
      V.f = null;
      V.v = f.reqId ? 'req' : V.v === 'map' ? 'map' : 'log';
      toast('DP 기록을 저장했어요 · 매장 지도 배치도 바꿨어요 · 14일 뒤 성과가 나와요');
      render();
    },
    function (e) {
      btn.disabled = false;
      if (e && e.vg) toast(e.message);
      else fail(e);
    },
  );
}

/* ── 클릭 ── */
function saveCfg(patch) {
  return dref('vmd/cfg')
    .set(Object.assign({}, V.cfg || {}, patch, { at: Date.now() }))
    .catch(fail);
}
function vmdActs(a, b, id, v) {
  if (a === 'vgedit') {
    mapLeave();
    V.v = 'mapedit';
    V.f = null;
    render();
    return true;
  }
  if (a === 'vsub') {
    if (v !== V.v) mapLeave();
    V.v = v;
    V.f = null;
    V.more = 0;
    S.tpane = 'conv';
    render();
    return true;
  }
  if (a === 'vskip') {
    skip(v);
    render();
    return true;
  }
  if (a === 'vpv' || a === 'vpspan') {
    V[a === 'vpv' ? 'pv' : 'pspan'] = v;
    V.pcat = V.pbr = '';
    render();
    return true;
  }
  if (a === 'vpcat') {
    V.pcat = V.pcat === v && !narrow() ? '' : v;
    V.pbr = '';
    pJust('c:' + v);
    render();
    return true;
  }
  if (a === 'vpcp' || a === 'vpfl') {
    V[a === 'vpcp' ? 'pcatp' : 'pfl'] = v;
    render();
    return true;
  }
  if (a === 'vpbr') {
    V.pbr = V.pbr === v ? '' : v;
    pJust('b:' + v);
    render();
    return true;
  }
  if (a === 'vpf') {
    V.pf = v;
    render();
    return true;
  }
  if (a === 'vrq') {
    V.rqDone = v === '1';
    render();
    return true;
  }
  if (a === 'vmore') {
    V.more = (V.more || 40) + 40;
    render();
    return true;
  }
  if (a === 'vnew') {
    V.f = newForm();
    render();
    return true;
  }
  if (a === 'vdo') {
    var x = todoList(calc())[+v];
    if (!x) return true;
    var f = newForm();
    f.rs = x.rs ? [x.rs] : [];
    setBrand(f, x.b);
    if (f.v3) {
      var q0 = x.to && x.to.indexOf('fx:') === 0 && P.findFx(mapData().map, x.to.slice(3));
      if (x.same && f.from && f.from.fx) f.to = { fl: f.from.fl, fx: f.from.fx, bl: f.from.bl.slice() };
      else if (q0) f.to = { fl: q0.fl, fx: q0.fx.id, bl: [] };
    } else if (x.same && f.from && f.from.z) f.to = Object.assign({}, f.from);
    else if (x.to) {
      var sp = x.to.split(' ');
      f.to = { fl: sp[0], z: sp.slice(1).join(' ') };
    }
    V.f = f;
    render();
    return true;
  }
  if (a === 'vreqdo') {
    var r = (V.req || []).filter((q) => q.id === v)[0];
    if (!r) return true;
    var f2 = Object.assign(newForm(), { rs: ['신상 입고'], fromNew: true, reqId: r.id }),
      it = null,
      inv = invItems() || [];
    (r.lines || []).some(function (l) {
      it = inv.filter(
        (x) =>
          (l.b &&
            String(x.b || '')
              .split(/[,\s]+/)
              .indexOf(l.b) >= 0) ||
          nn(x.n) === nn(l.n),
      )[0];
      return !!it;
    });
    if (it && it.br) setBrand(f2, it.br);
    f2.fromNew = !(f2.v3 && f2.from);
    V.f = f2;
    render();
    return true;
  }
  if (a === 'vopen') {
    var l = (V.logs || []).filter((q) => q.id === v)[0];
    if (!l) return true;
    V.f = JSON.parse(JSON.stringify(l));
    if (l.v === 3) {
      V.f.v3 = true;
      V.f.to = l.to ? { fl: l.to.fl, fx: l.to.fx, bl: (l.to.bl || []).slice() } : { fl: '1F', fx: '', bl: [] };
    } else {
      V.f.from = V.f.from || { fl: '1F' };
      V.f.to = V.f.to || (l.v !== 2 ? guessZone(l.zone, l.spot) || { fl: '1F' } : { fl: '1F' });
    }
    render();
    return true;
  }
  if (a === 'vfclose') {
    V.f = null;
    render();
    return true;
  }
  if (a === 'vbpick') {
    keepF();
    setBrand(V.f, v);
    render();
    return true;
  }
  if (a === 'vbx') {
    keepF();
    V.f.brand = '';
    V.f.items = [];
    render();
    return true;
  }
  if (a === 'vit' || a === 'vitall') {
    keepF();
    var its = vItems().filter((q) => q.br === V.f.brand),
      cur = V.f.items || [];
    if (a === 'vitall')
      V.f.items =
        cur.length === its.length
          ? []
          : its.map((q) => ({ n: q.n, b: String(q.b || '').split(/[,\s]+/)[0] || '', id: q.id || '' }));
    else {
      var k = cur.findIndex((q) => q.n === v);
      if (k >= 0) cur.splice(k, 1);
      else {
        var q2 = its.filter((q) => q.n === v)[0];
        if (q2) cur.push({ n: q2.n, b: String(q2.b || '').split(/[,\s]+/)[0] || '', id: q2.id || '' });
      }
      V.f.items = cur;
    }
    render();
    return true;
  }
  if (a === 'vfl' || a === 'vz') {
    keepF();
    var p = v.split('|'),
      o = (V.f[p[0]] = V.f[p[0]] || {});
    if (a === 'vfl') {
      if (o.fl !== p[1]) o.z = '';
      o.fl = p[1];
    } else o.z = o.z === p[1] ? '' : p[1];
    render();
    return true;
  }
  if (a === 'vtfl' || a === 'vtfx' || a === 'vtbl') {
    keepF();
    var tt = V.f.to || (V.f.to = { fl: '1F', fx: '', bl: [] });
    tt.bl = tt.bl || [];
    if (a === 'vtfl') {
      if (tt.fl !== v) ((tt.fx = ''), (tt.bl = []));
      tt.fl = v;
    } else if (a === 'vtfx') {
      if (tt.fx !== v) tt.bl = [];
      tt.fx = tt.fx === v ? '' : v;
    } else {
      var bi = tt.bl.indexOf(v);
      if (bi >= 0) tt.bl.splice(bi, 1);
      else tt.bl.push(v);
    }
    render();
    return true;
  }
  if (a === 'vrs') {
    keepF();
    var R = (V.f.rs = V.f.rs || []),
      i = R.indexOf(v);
    if (i >= 0) R.splice(i, 1);
    else R.push(v);
    render();
    return true;
  }
  if (a === 'vphadd') return (pickPh(v), true);
  if (a === 'vphrm') {
    keepF();
    var pp = v.split('|');
    V.f[pp[0]].splice(+pp[1], 1);
    if (pp[0] === 'bf') V.f.bfAuto = '';
    render();
    return true;
  }
  if (a === 'vfsave') return (saveF(b), true);
  if (a === 'vfdel') {
    if (!V.f.del) {
      V.f.del = true;
      render();
      return true;
    }
    dcol('dplog')
      .doc(V.f.id)
      .delete()
      .then(function () {
        V.f = null;
        toast('삭제했어요');
        render();
      }, fail);
    return true;
  }
  if (a === 'vzadd' || a === 'vzrm') {
    var c = cfg(),
      Zs = JSON.parse(JSON.stringify(c.zones));
    if (a === 'vzadd') {
      var e = document.getElementById('vz-' + v),
        nm = e ? e.value.trim().slice(0, 30) : '';
      if (!nm || Zs[v].indexOf(nm) >= 0) return true;
      Zs[v].push(nm);
    } else {
      var zp = v.split('|');
      Zs[zp[0]] = Zs[zp[0]].filter((z) => z !== zp[1]);
    }
    saveCfg({ zones: Zs });
    return true;
  }
  if (a === 'vxadd' || a === 'vxrm') {
    var X = JSON.parse(JSON.stringify(cfg().ex));
    if (a === 'vxadd') {
      var e2 = document.getElementById('vx-' + v),
        nm2 = e2 ? e2.value.trim() : '';
      if (!nm2 || X[v].indexOf(nm2) >= 0) return true;
      X[v].push(nm2);
    } else {
      var xp = v.split('|');
      X[xp[0]] = X[xp[0]].filter((z) => z !== xp.slice(1).join('|'));
    }
    saveCfg({ ex: X });
    return true;
  }
  return false;
}
document.addEventListener('input', function (ev) {
  var t = ev.target;
  if (!t) return;
  if (t.id === 'vf-bq' && V.f) {
    V.f.bq = t.value;
    var r = document.getElementById('vf-bres');
    if (r) r.innerHTML = brandRes(t.value);
  }
  if (t.id === 'v-q') {
    V.q = t.value;
    var k = t.selectionStart;
    render();
    var e = document.getElementById('v-q');
    if (e) {
      e.focus();
      try {
        e.setSelectionRange(k, k);
      } catch {}
    }
  }
});
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t) return;
  if ((t.id === 'vf-new' || t.id === 'vf-out' || t.id === 'vf-keep') && V.f) {
    keepF();
    render();
  }
  if (t.hasAttribute && t.hasAttribute('data-vrule')) {
    var k = t.getAttribute('data-vrule'),
      v = +t.value,
      rule = Object.assign({}, cfg().rule);
    rule[k] = k === 'down' || k === 'up' ? v / 100 : Math.max(1, Math.round(v));
    saveCfg({ rule: rule });
  }
});
function vmdGo(v) {
  S.tab = 'vmd';
  V.v = v;
  V.f = null;
  S.tpane = 'conv';
}
onActs('vmd', 80, vmdActs);
export { vmdHTML, vmdSide, vmdGo };
