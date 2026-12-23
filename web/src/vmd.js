/* 🪟 VMD — 어느 자리가 잘 팔리는지 알고 진열에 참고 (단순하게 다시 만듦 · 원제님 2026-12-23, 계획 docs/plan-vmd-simple.md · 공식 docs/vmd-formulas.md)
   - 지시·판정 대신 근거와 생각거리: 진열 제안(todo) · 자리 분석(perf: 진열대 | 브랜드 | DP 기록) · 매장 지도(vmdmap.js) · DP 요청 · DP 기록 · 설정
   - 계산은 functions/vmdrules.js (주간 알림 functions/vmdweek.js 도 같은 계산)
   - 자리 기록 = vmdday/{YYYY-MM} {d{날짜: JSON 배치}} (서버가 매일 밤, functions/vmdday.js · 앱은 읽기만)
   - dplog/{id} v3(지도) {date, brand, items[{n,b,id}], from·to = 그때 모습 사본 {fx, fl, name, kind, cats, bl[블록 id], lb[이름표], t 'led'|'n', h}, fromNew, out, keep(원래 자리도 둠), rs[], why, result, bf[{u,p}], af[{u,p}], reqId, by, at}
     v2(지도가 없을 때)는 from·to = {fl, z 구역, s} · v1(예전)은 zone·spot 글 — 새 v3 기록을 저장하면 vmd/place 배치도 같이(트랜잭션)
   - vmd/cfg {zones{'1F':[], '2F':[]}(지도 전 구역), ex{c[],m[],n[]}, rule{cool 자리 지키기, newd 신상 기간, daily 제안 수}} · dpreq (입고에서 넘어옴) */
import { listen, unlistenAll } from './listen.js';
import { onActs } from './acts.js';
import { DMIN, wonK, pct, qty1, per10, guessZone, locOf, vmdCalc } from '../../functions/vmdrules.js';
import * as P from '../../functions/vmdmaprules.js';
import { S, UN, narrow } from './state.js';
import { esc, safeUrl, toast, errMsg, dk, addD, today, md, mdS, nn } from './util.js';
import { dref, dcol } from './store.js';
import { db, firebase } from './firebase.js';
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

var V = { v: 'todo', pv: 'fx', pspan: '30', snaps: {} };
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
var RDEF = { cool: 14, newd: 14, daily: 5 };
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
    V.snaps = {};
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
  /* 하루 배치 (최근 다섯 달 · 규칙 게시 전이면 비어 있음) */
  listen(
    'vmd:vmdday',
    dcol('vmdday').where(firebase.firestore.FieldPath.documentId(), '>=', addD(today(), -120).slice(0, 7)),
    function (s) {
      V.snaps = P.snapsOf(s.docs.map((d) => d.data()));
      V.ver = (V.ver || 0) + 1;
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
/* 매출: 최근 120일(신상 = 처음 팔린 날 + 그 전 4주) 또는 가장 이른 DP 기록 14일 전부터 — 앱 공용 매출(salesdb) · 옛 이름은 fixProds 로 지금 이름에 */
function salesFrom() {
  var from = addD(today(), -120);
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
    snaps: V.snaps,
  });
  return CALC;
}
/* 넘긴 제안은 이 기기에서 2주 동안 안 보임 {열쇠: 다시 보일 날} */
function dismissed() {
  try {
    return JSON.parse(localStorage.getItem('sodam_vmdskip2') || '{}');
  } catch {
    return {};
  }
}
function skip(key) {
  var k = dismissed(),
    t = today();
  Object.keys(k).forEach((x) => k[x] <= t && delete k[x]);
  k[key] = addD(t, 14);
  try {
    localStorage.setItem('sodam_vmdskip2', JSON.stringify(k));
  } catch {}
}
function hintList(R) {
  var sk = dismissed(),
    t = today();
  return R.hints.filter((x) => !(sk[x.k + '|' + x.key] > t)).slice(0, cfg().rule.daily);
}

/* ── 그리기 ── */
var MENU = [
  ['todo', 'layout', '진열 제안'],
  ['map', 'layout', '매장 지도'],
  ['req', 'box', 'DP 요청'],
  ['log', 'image', 'DP 기록'],
  ['perf', 'chart', '자리 분석'],
];
function vmdSide() {
  startVmd();
  var on = S.tpane !== 'list' || !narrow(),
    openReq = (V.req || []).filter((r) => r.st !== 'done').length,
    L = MENU.concat([['set', 'edit', '설정']]); /* 직원 누구나 (원제님 2026-12-20) */
  return L.map(function (m) {
    var n = m[0] === 'req' ? openReq : 0;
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
  else body = hintHTML(R);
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
          var f = R.ok && R.fx[id];
          if (!f) return {};
          return { lv: f.lv, rel: f.enough ? pct(f.rel) : '', txt: fxTxt(f) + ' · ' + fxSt(f)[1] };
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
/* ── 진열 제안 (생각거리) ── */
var KIND = {
  lift: ['잘 팔리는 자리', 'ok'],
  try: ['덜 팔리는 자리', 'warn'],
  after: ['옮긴 뒤', 'info'],
  long: ['비교해 보기', ''],
};
/* 자리 기록이 얼마나 쌓였나 (지도·배치가 없으면 무엇부터 할지) */
function recHTML(R) {
  var md0 = mapData(),
    st = R.hasMap ? P.placeStats(md0.map, md0.place) : null,
    h = '<div class="ocard vrec"><div class="vrecb"><b>';
  if (!R.hasMap)
    h +=
      '자리 기록이 아직 없어요</b><small class="muted">매장 지도를 만들고 블록마다 브랜드를 넣으면, 그날부터 매일 밤 배치가 기록돼요.' +
      (narrow() ? ' 지도는 PC에서 만들어요.' : '') +
      '</small></div>' +
      (narrow() ? '' : '<button class="btn sm" data-act="vgedit">매장 지도 만들기</button>');
  else if (!st.done)
    h +=
      '지도에 브랜드를 넣어 주세요</b><small class="muted">배치를 넣은 날부터 어느 자리에서 얼마나 팔리는지 쌓여요.</small></div><button class="btn sm" data-act="vsub" data-v="map">배치 넣기</button>';
  else
    h +=
      '자리 기록 ' +
      R.nrec +
      '일' +
      (R.nrec < DMIN ? ' / ' + DMIN + '일' : '') +
      '</b><small class="muted">' +
      (R.nrec < DMIN
        ? DMIN + '일이 쌓이면 자리끼리 비교하기 시작해요. 오래 쌓일수록 믿을 만해져요.'
        : '오래 쌓일수록 믿을 만해져요.') +
      (st.done < st.total ? ' 배치를 넣은 블록 ' + st.done + '/' + st.total : '') +
      '</small></div>' +
      (R.nrec < DMIN
        ? '<i class="vbar"><i style="width:' + Math.round((100 * R.nrec) / DMIN) + '%"></i></i>'
        : V.v === 'perf'
          ? ''
          : '<button class="btn sm ghost" data-act="vsub" data-v="perf">자리 분석</button>');
  return h + '</div>';
}
function hintHTML(R) {
  var L = hintList(R),
    h =
      '<p class="small muted rhelp">지금까지의 데이터로 본 <b>생각거리</b>예요. 정답이 아니니 매장을 함께 보고 판단해 주세요.</p>' +
      recHTML(R);
  h += L.map(function (x, i) {
    var kd = KIND[x.k];
    return (
      '<div class="ocard vhint"><div class="vhb"><div class="ohd"><b class="pill ' +
      kd[1] +
      '">' +
      kd[0] +
      '</b><span class="otl">' +
      esc(x.hd) +
      '</span></div><p class="vq">' +
      esc(x.q) +
      '</p><p class="small muted">' +
      esc(x.t) +
      '</p></div><div class="oact">' +
      (x.k === 'after'
        ? '<button class="btn sm ghost" data-act="vopen" data-v="' + x.log + '">DP 기록 보기</button>'
        : x.mv
          ? '<button class="btn sm" data-act="vdo" data-v="' + i + '">옮기기 · DP 기록</button>'
          : '') +
      '<button class="btn sm ghost" data-act="vskip" data-v="' +
      esc(x.k + '|' + x.key) +
      '">넘기기</button></div></div>'
    );
  }).join('');
  if (!L.length)
    h +=
      '<p class="muted stempty">지금 데이터로는 따로 제안할 것이 없어요.<br>그대로 두고 데이터를 쌓아도 좋은 날이에요.</p>';
  return h + keepHTML(R) + topHTML(R);
}
/* 자리 지키기: 처음 팔렸거나 옮긴 지 얼마 안 된 브랜드 */
function keepHTML(R) {
  if (!R.keep.length) return '';
  return (
    '<button class="ocard vprow' +
    (V.kopen ? ' on' : '') +
    '" data-act="vkeep" aria-expanded="' +
    !!V.kopen +
    '"><span class="vpb"><b>자리 지키는 중 ' +
    R.keep.length +
    '</b><small class="muted">막 팔리기 시작했거나 옮긴 지 얼마 안 됐어요. 데이터가 쌓이도록 그대로 두면 좋아요.</small></span><span class="vpch">' +
    ic('chev') +
    '</span></button>' +
    (V.kopen
      ? '<div class="ocard vkeep' +
        (V.pjust === 'keep' ? ' vpsub in' : '') +
        '">' +
        R.keep
          .map(function (b) {
            var k = R.brands[b].keep;
            return (
              '<div class="vkr"><b>' +
              esc(b) +
              '</b><span class="small muted">' +
              md(k.d) +
              (k.why === 'new' ? ' 처음 팔림' : ' 옮김') +
              '</span><span class="small">' +
              md(k.until) +
              '까지</span></div>'
            );
          })
          .join('') +
        '</div>'
      : '')
  );
}
/* 자리와 상관없이 요즘 판매 (기록이 쌓이기 전에도 볼 것) */
function topHTML(R) {
  var L = Object.keys(R.brands).map((b) => R.brands[b]),
    S0 = L.filter((b) => b.n30).sort((a, b) => b.n30 - a.n30 || b.q30 - a.q30),
    zero = L.filter((b) => !b.n30 && b.stock > 0).length;
  return (
    '<div class="ocard"><div class="ohd"><b class="otl">요즘 많이 팔린 브랜드</b><span class="small muted">최근 30일 판매 건수</span></div><div class="vtops">' +
    S0.slice(0, 6)
      .map(
        (b) =>
          '<button class="chip" data-act="vbrgo" data-v="' +
          esc(b.name) +
          '">' +
          esc(b.name) +
          ' <b>' +
          b.n30 +
          '</b></button>',
      )
      .join('') +
    '</div>' +
    (zero ? '<p class="small muted" style="margin:0">재고가 있는데 30일 동안 안 팔린 브랜드 ' + zero + '개</p>' : '') +
    '<div class="oact"><button class="btn sm ghost" data-act="vbrgo" data-v="">브랜드별로 보기</button></div></div>'
  );
}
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
/* ── 자리 분석: [진열대 | 브랜드 | DP 기록] ── */
var PSPAN = [
  ['30', '최근 30일'],
  ['90', '90일'],
  ['all', '전체'],
];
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
/* 방금 펼친 것만 움직임 (데이터가 와서 다시 그릴 땐 그대로) */
function pJust(k) {
  V.pjust = k;
  setTimeout(function () {
    if (V.pjust === k) V.pjust = '';
  }, 400);
}
function perfHTML(R) {
  var mode = V.pv,
    h =
      '<div class="stf">' +
      chips(
        'vpv',
        [
          ['fx', '진열대'],
          ['br', '브랜드'],
          ['dp', 'DP 전후'],
        ],
        mode,
      ) +
      '</div>';
  return h + (mode === 'br' ? brandHTML(R) : mode === 'dp' ? dpHTML(R) : fixHTML(R));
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
/* 진열대 상태 [색, 글] */
function fxSt(f) {
  return !f.bd
    ? ['', '아직 기록이 없어요']
    : f.lv === 'hi'
      ? ['ok', '잘 팔리는 자리']
      : f.lv === 'lo'
        ? ['warn', '덜 팔리는 자리']
        : !f.cmp
          ? ['', '비교할 같은 카테고리 자리가 없어요']
          : !f.enough
            ? ['', '쌓이는 중' + (f.days < DMIN ? ' ' + f.days + '/' + DMIN + '일' : '')]
            : Math.abs(f.rel) >= 0.2
              ? ['', '차이가 있지만 아직 우연일 수 있어요']
              : ['', '다른 자리와 비슷해요'];
}
function fxTxt(f) {
  return f.bd ? '브랜드 하나당 ' + per10(f.nd) + ' · ' + f.days + '일 · 브랜드 ' + f.nb + '개 기록' : '기록 0일';
}
function fixHTML(R) {
  if (!R.hasMap) return recHTML(R);
  var fl = V.pfl || '',
    rows = {},
    L = Object.keys(R.fx)
      .map((k) => R.fx[k])
      .filter((f) => !fl || f.fl === fl)
      .sort((a, b) => b.enough - a.enough || (a.enough ? b.rel - a.rel : (b.nd || 0) - (a.nd || 0)));
  L.forEach(function (f) {
    rows[f.id] = function () {
      return openRow({
        act: 'vpfx',
        v: f.id,
        open: V.pfx === f.id,
        cls: f.lv,
        num: f.rel == null || !f.enough ? '—' : pct(f.rel),
        unit: '다른 자리보다',
        ttl:
          esc(f.fl + ' ' + f.name) +
          ' <span class="small muted">' +
          (f.kind === 'pub' ? '공용' : esc(f.cats.join(' · '))) +
          '</span>',
        sub: '<b class="' + (f.lv ? 'vlv ' + f.lv : 'vlv') + '">' + fxSt(f)[1] + '</b> · ' + fxTxt(f),
        body: () => fixDetail(f),
      });
    };
  });
  return (
    one('vpfx', '진열대', rows, V.pfx) ||
    recHTML(R) +
      '<p class="small muted rhelp">같은 카테고리 브랜드가 <b>다른 자리</b>에 있을 때보다 얼마나 팔렸는지 비교해요. 어떤 브랜드가 놓였는지도 섞인 숫자라, 줄을 펼쳐 브랜드를 같이 봐 주세요. 우연히 생길 만한 차이에는 이름을 붙이지 않아요.</p><div class="stf">' +
      chips('vpfl', [['', '전체']].concat(P.FLOORS.map((x) => [x, x])), fl) +
      '</div>' +
      (L.length ? L.map((f) => rows[f.id]()).join('') : '<p class="muted stempty">이 층에는 진열대가 없어요.</p>')
  );
}
function fixDetail(f) {
  return (
    '<p class="small" style="margin:0">' +
    (f.same
      ? '<b>같은 브랜드끼리 비교</b> · 여기와 다른 자리에 모두 있던 브랜드 ' +
        f.same.n +
        '개는 여기서 ' +
        pct(f.same.rel) +
        (f.same.sure ? '' : ' (아직 우연일 수 있어요)')
      : '<span class="muted">여기와 다른 자리에 7일 이상씩 있던 브랜드가 생기면 같은 브랜드끼리도 비교해요.</span>') +
    '</p>' +
    (f.brs.length
      ? table(
          ['브랜드', '있던 날', '팔린 건수', '10일에'],
          f.brs.map((x) => [
            esc(x.b) + (f.now.indexOf(x.b) >= 0 ? ' <span class="small muted">지금</span>' : ''),
            x.days + '일',
            x.n + '건',
            qty1(x.nd * 10) + '건',
          ]),
        )
      : '<p class="small muted" style="margin:0">' +
        (f.now.length ? '지금 놓인 브랜드: ' + esc(f.now.join(', ')) : '아직 놓인 브랜드가 없어요.') +
        '</p>')
  );
}
/* 브랜드 지금 자리 · 적재 */
function locTxt(b) {
  if (!b.locs) return '';
  var s = b.locs.map((o) => o.fl + ' ' + o.lb.join(', ')).join(' · ');
  return s ? '자리 ' + s : '자리 미등록';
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
          (b.keep ? ' · 자리 지키는 중' : '') +
          '</span>',
        sub:
          '하루 평균 ' +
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
    '<p class="small muted rhelp">자리와 상관없이 최근 30일 판매예요. 건수 = 그날 팔린 상품마다 1건(많이 사 간 한 번도 1건) · 판매 A·B·C는 같은 카테고리 안 순위예요.</p>' +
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
        : '<p class="muted stempty">맞는 브랜드가 없어요.</p>') +
      (L.length > (V.more || 40) ? '<button class="btn ghost stmore" data-act="vmore">더 보기</button>' : '')
  );
}
function brandDetail(R, b) {
  var logs = (V.logs || []).filter((l) => l.brand === b.name && l.date).sort((x, y) => y.date.localeCompare(x.date)),
    ps = b.prods.slice(0, 15);
  return (
    (b.keep
      ? '<p class="small" style="margin:0"><b>자리 지키는 중</b> · ' +
        md(b.keep.d) +
        (b.keep.why === 'new' ? ' 처음 팔렸어요. ' : ' 옮겼어요. ') +
        md(b.keep.until) +
        '까지 그대로 두면 데이터가 쌓여요.</p>'
      : '') +
    '<p class="lbl">지나온 자리</p>' +
    (b.path && b.path.length
      ? table(
          ['자리', '기간', '있던 날', '10일에'],
          b.path.map((x) => [esc(x.name), mdS(x.a) + '~' + mdS(x.z), x.days + '일', qty1(x.nd * 10) + '건']),
        )
      : '<p class="small muted" style="margin:0">아직 자리 기록이 없어요. 지도에 배치를 넣은 날부터 쌓여요.</p>') +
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
    L = (V.logs || [])
      .filter((l) => l.date && l.date >= since && l.brand && R.brands[l.brand])
      .sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  return (
    '<p class="small muted rhelp">진열을 바꾸기 전 14일과 뒤 14일의 판매예요. 행사·계절·재고 때문에도, 우연히도 크게 달라질 수 있어서 효과라고 단정하지 않아요. 같은 카테고리의 변화와 함께 봐 주세요.</p><div class="stf">' +
    chips('vpspan', PSPAN, V.pspan) +
    '<span class="small muted">' +
    L.length +
    '건</span></div>' +
    (L.length
      ? L.slice(0, V.more || 40)
          .map((l) => dpCard(R, l))
          .join('')
      : '<p class="muted stempty">이 기간에 DP 기록이 없어요.</p>') +
    (L.length > (V.more || 40) ? '<button class="btn ghost stmore" data-act="vmore">더 보기</button>' : '')
  );
}
/* [큰 글, 작은 글] */
function dpNum(o) {
  if (!o.fin) return ['D+' + Math.min(14, o.dn), '쌓이는 중'];
  if (o.rel == null) return ['—', o.bn ? '기록 모자람' : o.an ? '전 판매 없음' : '판매 없음'];
  return [pct(o.rel), o.few ? '판매 적음' : '건수 변화'];
}
function dpCard(R, l) {
  var o = R.perf[l.id],
    c = dpNum(o),
    b = R.brands[l.brand];
  return (
    '<button class="ocard vperf" data-act="vopen" data-v="' +
    l.id +
    '"><span class="vbig"><b>' +
    c[0] +
    '</b><small>' +
    c[1] +
    '</small></span><span class="vpb"><b>' +
    esc(l.brand) +
    '</b><small class="muted">' +
    md(l.date) +
    (moveTxt(l) ? ' · ' + esc(moveTxt(l)) : '') +
    '</small><small>전 ' +
    o.bn +
    '건 → 뒤 ' +
    o.an +
    '건 · 하루 ' +
    wonK(o.ba) +
    ' → ' +
    wonK(o.aa) +
    '</small><small class="muted">' +
    (o.cf != null ? '같은 카테고리 ' + pct(o.cf) + ' · ' : '') +
    '요즘 평소 ' +
    per10(b.nd) +
    '</small></span></button>'
  );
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
          c = o ? dpNum(o) : null;
        return (
          '<button class="ocard vlog" data-act="vopen" data-v="' +
          l.id +
          '"><span class="ohd"><b class="small">' +
          md(l.date) +
          '</b>' +
          (c && (o.rel != null || !o.fin) ? '<b class="pill">' + c[1] + ' ' + c[0] + '</b>' : '') +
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
      '</div>' +
      (hasMap()
        ? '<div>'
        : '<div class="ocard"><h3>구역 목록</h3><p class="small muted" style="margin:0">매장 지도를 만들기 전까지 DP 기록에서 고르는 구역이에요.</p>');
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
    '</div><div class="ocard"><h3>VMD 제외</h3><p class="small muted" style="margin:0">제안·분석 계산에서 빼요 (행사·팝업·VMD 담당이 아닌 브랜드).</p>';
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
      ['cool', '옮긴 뒤 자리 지키기(일)', r.cool],
      ['newd', '처음 팔린 뒤 자리 지키기(일)', r.newd],
      ['daily', '한 번에 보여 줄 제안 수', r.daily],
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
      '</div>' +
      keepNote(f);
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
/* 막 팔리기 시작했거나 옮긴 지 얼마 안 된 브랜드를 또 옮길 때 (막지는 않고 알려만 줌) */
function keepNote(f) {
  var R = f.id ? {} : calc(),
    k = R.ok && R.brands[f.brand] && R.brands[f.brand].keep;
  return k
    ? '<p class="small rhelp">' +
        md(k.d) +
        (k.why === 'new' ? ' 처음 팔리기 시작한 브랜드예요. ' : ' 옮긴 브랜드예요. ') +
        '<b>' +
        md(k.until) +
        '까지</b> 그대로 두면 이 자리의 데이터가 쌓여요. 그래도 옮길 까닭이 있으면 옮겨도 돼요.</p>'
    : '';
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
      toast('DP 기록을 저장했어요 · 14일 뒤 전후를 비교해 봐요');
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
      toast('DP 기록을 저장했어요 · 매장 지도 배치도 바꿨어요');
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
    V.pfx = V.pbr = '';
    V.more = 0;
    render();
    return true;
  }
  if (a === 'vpfx' || a === 'vpbr') {
    var pk = a === 'vpfx' ? 'pfx' : 'pbr';
    V[pk] = V[pk] === v ? '' : v;
    pJust(v);
    render();
    return true;
  }
  if (a === 'vpfl' || a === 'vbcat') {
    V[a === 'vpfl' ? 'pfl' : 'bcat'] = v;
    V.more = 0;
    render();
    return true;
  }
  if (a === 'vbrgo') {
    V.v = 'perf';
    V.pv = 'br';
    V.pbr = v;
    V.bq = v;
    V.bcat = '';
    V.more = 0;
    render();
    return true;
  }
  if (a === 'vkeep') {
    V.kopen = !V.kopen;
    pJust('keep');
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
    var x = hintList(calc())[+v];
    if (!x || !x.mv) return true;
    var f = newForm(),
      q0 = x.mv.to && P.findFx(mapData().map, x.mv.to);
    setBrand(f, x.mv.b);
    if (q0) f.to = { fl: q0.fl, fx: q0.fx.id, bl: [] };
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
  if (t.id === 'v-q' || t.id === 'v-bq') {
    V[t.id === 'v-q' ? 'q' : 'bq'] = t.value;
    var k = t.selectionStart;
    render();
    var e = document.getElementById(t.id);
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
    rule[k] = Math.max(1, Math.round(v) || RDEF[k]);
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
