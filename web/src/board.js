/* 📊 BOARD (2026-12-01) — 예전 '성과 대시보드'를 앱 안으로. 직원 모두 봐요(원제님 결정)
   - 매출 = sales/{날짜} (서버가 실시간 매출 시트에서 5분마다 · 9/30~11/3은 예전 대시보드 기록, old:true)
   - 방문자·비고 = tables/visit (방문자 DB 시트) · 날씨 = tables/weather (날씨 시트) — 서버가 30분마다
   - 브랜드 = 상품 DB 제조사 (STOCK 재고 목록의 br, 상품 이름으로 맞춤)
   - kpi/{YYYY-MM} {t{지표:값}(직접 입력), auto(keep|grow|chal|adv), lvSrc(rule|manual), why, at, fin{at, dt{날짜:[매출,건수,구매율]}, lvl}} 관리자만 씀
     · 자동 목표 = 목표 달 직전 3개월(+작년 같은 달) 평균 × 수준(유지 1 · 성장 1.1 · 도전 1.2 · 모험 1.5)
     · 자동 수준 = 지난달 하루 목표 매출 달성일 70%↑ 한 단계 올림 · 50~70% 그대로 · 50%↓ 내림 (관리자가 그 달 처음 열 때 정해 저장)
     · 하루 목표 매출 = 월 목표 × (그 요일 평소 매출 ÷ 그 달 영업일 평소 매출 합) × 날씨 보정(12월부터)
     · 지난달은 관리자가 열 때 하루 목표를 fin.dt 에 고정 (규칙이 바뀌어도 기록은 그대로)
   - board/cfg {closed[요일], hol[날짜]} 정기 휴무·임시 공휴일 (관리자) */
import { onActs } from './acts.js';
import { S, isAdmin, narrow } from './state.js';
import { needSales, salesReady } from './salesdb.js';
import { topCls, esc, toast, errMsg, addD, md, mdS } from './util.js';
import { dref } from './store.js';
import { render } from './redraw.js';
import { play } from './motion.js';
import { ic } from './ui/icons.js';
import { walkSum } from './walk.js';
import { ppPage, ckDue } from './peopletab.js';
import { on as featOn } from './feat.js';
import { xlsExport, xlsPanel } from './boardxls.js';
import { kmon, kpiSetHTML, kpiViewHTML, saveKPI } from './boardkpi.js';
import { walkPane, walkHow } from './boardwalk.js';
import { walkDiff, dur } from '../../functions/walkrules.js';
import * as BR from '../../functions/boardrules.js';
import { datesIn } from '../../functions/boardrules.js';
import {
  cmpOn,
  SET,
  B,
  POS,
  agg,
  num,
  TODAY,
  wonS,
  pct,
  withPane,
  startBoard,
  BA,
  BB,
  period,
  prevOf,
  setBB,
  setCMPS,
  PRE,
  STO,
  LD,
  withStore,
  salesFrom,
  CMPS,
  CMPV,
  onSales,
  seg,
  KPI,
} from './boardcore.js';
import { startPeople } from './ppcore.js';
import { chkHTML, homeHTML } from './boardhome.js';
import { salesHTML, prodHTML, searchRes } from './boardsales.js';
import { brandHTML, custHTML } from './boardbrand.js';
import { discHTML } from './boarddisc.js';
/* 누른 버튼·바꾼 칸이 어느 쪽인지 */
function paneOf(el) {
  return cmpOn() && el && el.closest && el.closest('[data-pane="b"]') ? 'b' : 'a';
}
var STORES = [
  ['sang', '소담상회'],
  ['eats', '소담이츠'],
  ['all', '통합'],
];
var STORE_V = ['sales', 'prod'];
/* 지금 화면이 쓰는 매장 (매출·상품·카테고리만 고를 수 있어요, 나머지는 늘 상회) */
function storeOf() {
  return STORE_V.indexOf(B.v) >= 0 ? B.store : 'sang';
}

/* ── 화면 ── */
var MENU = [
  ['home', 'home', '개요'],
  ['sales', 'chart', '매출'],
  ['prod', 'box', '카테고리'] /* 예전 상품·카테고리 → 카테고리만 (원제님 2026-12-16) */,
  ['brand', 'layout', '브랜드/상품'],
  ['traffic', 'users', '고객 분석'] /* 예전 방문·전환 · 안에 [방문·전환 | 동선] (원제님 2026-12-29) */,
  ['disc', 'tag', '할인'] /* 원제님 2026-12-29: KPI 바로 위 */,
  ['kpi', 'check', 'KPI'],
  ['okr', 'target', 'OKR'] /* PEOPLE 탭의 OKR 을 BOARD 로 (원제님 2026-12-08) */,
  ['chk', 'edit', '검산'] /* 관리자만 (원제님 2026-12-10) */,
];
function menuL() {
  /* 기능 켜고 끄기에서 OKR 을 끄면 메뉴에서도 빠져요 */
  return MENU.filter(
    (m) => (m[0] !== 'chk' || isAdmin()) && featOn(m[0] === 'okr' ? 'okr' : m[0] === 'kpi' ? 'kpi' : 'board'),
  );
}
function boardSide() {
  return withPane('a', sideHTML);
}
function sideHTML() {
  startBoard();
  startPeople();
  var on = S.tpane !== 'list' || !narrow();
  return menuL()
    .map(
      (m) =>
        '<button class="si' +
        (on && B.v === m[0] ? ' on' : '') +
        '" data-act="bsub" data-v="' +
        m[0] +
        '"><span class="hash">' +
        ic(m[1]) +
        '</span><span class="nm">' +
        m[2] +
        '</span>' +
        (m[0] === 'okr' && ckDue() ? '<span class="cnt">' + ckDue() + '</span>' : '') +
        '</button>',
    )
    .join('');
}
/* same = 위 메뉴 칩과 같은 제목 (휴대폰에선 제목을 빼요) */
function top(title, extra, same) {
  return (
    '<div class="' +
    (same ? topCls(extra) : 'top') +
    '">' +
    (narrow() ? '<button class="back" data-act="tback" aria-label="BOARD 메뉴">' + ic('back') + '</button>' : '') +
    '<h2>' +
    title +
    '</h2>' +
    (cmpOn() || narrow() ? '' : storeChips()) +
    '<span class="sp"></span>' +
    (extra || '') +
    '</div>'
  );
}
function storeChips() {
  if (STORE_V.indexOf(B.v) < 0) return '';
  return (
    '<div class="bstore" role="group" aria-label="매장">' +
    STORES.map(
      (x) =>
        '<button class="chip" data-act="bstore" data-v="' +
        x[0] +
        '" aria-pressed="' +
        (B.store === x[0]) +
        '">' +
        x[1] +
        '</button>',
    ).join('') +
    '</div>'
  );
}
function boardHTML() {
  return withPane('a', boardPage);
}
function cmpOpen() {
  var P = period(),
    Q = B.pre === 'all' ? null : prevOf(P);
  setBB(Object.assign({}, BA, { sd2: '-b', sel: null, hsel: null, bro: null, bpo: null, psq: '', xo: false }));
  if (!Q) BB.pre = 'month';
  else if (B.pre === 'today') BB.pre = 'yday';
  else Object.assign(BB, { pre: 'cus', cf: Q.f, ct: Q.t });
  setCMPS('a');
}
function vName(v) {
  return (MENU.filter((m) => m[0] === v)[0] || MENU[0])[2];
}
/* 그 화면이 보고 있는 것 한 줄: '매출 · 소담이츠 · 오늘' */
function paneLbl(full) {
  var P = period(),
    pre = PRE.filter((x) => x[0] === B.pre)[0];
  return (
    (full ? vName(B.v) + ' · ' : '') +
    (STORE_V.indexOf(B.v) >= 0 ? STORES.filter((x) => x[0] === B.store)[0][1] + ' · ' : '') +
    (B.pre === 'cus' ? (P.f === P.t ? mdS(P.f) : mdS(P.f) + '~' + mdS(P.t)) : pre[1])
  );
}
/* 한쪽 화면의 합계 (차이 줄이 써요) · 아직 못 불러왔으면 null */
function paneSum() {
  return withStore(storeOf(), function () {
    if (!LD.pos || !LD.cfg || (STO !== 'sang' && !LD.eats) || !salesReady(salesFrom())) return null;
    var P = period(),
      T = agg(P.f, P.t);
    return {
      T: T,
      n: datesIn(P.f, P.t).length,
      open: T.days.filter((d) => POS[d] && POS[d].sales > 0).length,
      live: P.t >= TODAY(),
      lbl: paneLbl(),
    };
  });
}
function diffHTML() {
  var wk = BA.v === 'traffic' && BB.v === 'traffic' ? [walkPane(BA), walkPane(BB)] : [];
  if (wk[0] !== wk[1])
    return '<p class="small muted">A와 B를 같은 보기(방문·전환 | 동선)로 맞추면 여기에 차이가 나와요.</p>';
  if (BA.v !== BB.v) return '<p class="small muted">A와 B를 같은 메뉴로 맞추면 여기에 차이가 나와요.</p>';
  var one = wk[0]
      ? function () {
          var P = period();
          return walkSum(P.f, P.t, walkHow(B));
        }
      : paneSum,
    X = withPane('a', one),
    Y = withPane('b', one);
  if (!X || !Y) return '<p class="small muted">불러오는 중…</p>';
  var R = wk[0] ? { rows: walkDiff(X, Y) } : BR.cmpDiff(BA.v, X, Y),
    show = (v, u) =>
      v == null
        ? '—'
        : u === 'ms'
          ? dur(v)
          : u === '%'
            ? pct(v, 2)
            : u === '원'
              ? wonS(v) + '원'
              : num(v, R.avg ? 1 : 0) + u,
    sgn = (r) =>
      r.d == null
        ? '비교 없음'
        : (r.d > 0 ? '+' : r.d < 0 ? '-' : '') +
          (r.u === '%' ? (Math.abs(r.d) * 100).toFixed(2) + '%p' : show(Math.abs(r.d), r.u)) +
          (r.p == null ? '' : ' (' + (r.p > 0 ? '+' : '') + (r.p * 100).toFixed(1) + '%)');
  return (
    '<div class="bcdf">' +
    R.rows
      .map(
        (r) =>
          '<div><span class="k">' +
          r.k +
          (R.avg && r.sum ? ' <small>일평균</small>' : '') +
          '</span><b class="' +
          (!r.d ? '' : r.d * r.dir > 0 ? 'up' : 'down') +
          '">' +
          sgn(r) +
          '</b><span class="ab">A ' +
          show(r.a, r.u) +
          ' · B ' +
          show(r.b, r.u) +
          '</span></div>',
      )
      .join('') +
    '</div><p class="small muted">A − B' +
    (R.avg ? ' · 날 수가 달라서(A ' + X.n + '일 · B ' + Y.n + '일) 합계 대신 영업일 일평균으로 비교' : '') +
    (X.live !== Y.live ? ' · 오늘은 아직 영업 중' : '') +
    '</p>'
  );
}
function paneHTML(p) {
  return withPane(p, function () {
    var sto = storeOf();
    return (
      '<section class="bcpane bmain' +
      (CMPS === p ? ' cur' : '') +
      '" data-pane="' +
      p +
      '" data-sk="' +
      p +
      B.v +
      '" aria-label="' +
      p.toUpperCase() +
      ' 화면"><div class="bchead"><i class="bctag">' +
      p.toUpperCase() +
      '</i><select class="inp" id="bcv' +
      B.sd2 +
      '" aria-label="' +
      p.toUpperCase() +
      ' 메뉴">' +
      CMPV.map((v) => '<option value="' + v + '"' + (B.v === v ? ' selected' : '') + '>' + vName(v) + '</option>').join(
        '',
      ) +
      '</select>' +
      storeChips() +
      '</div>' +
      withStore(sto, () => boardBody(sto)) +
      '</section>'
    );
  });
}
function cmpPage() {
  return (
    top('비교', '<button class="btn sm" data-act="bcmp">' + ic('x') + ' 비교 닫기</button>') +
    '<div class="stwrap"><div class="bcout"><div class="bcbar"><div class="bcsw" role="group" aria-label="보는 화면">' +
    ['a', 'b']
      .map(
        (p) =>
          '<button class="chip" data-act="bcside" data-v="' +
          p +
          '" aria-pressed="' +
          (CMPS === p) +
          '"><b>' +
          p.toUpperCase() +
          '</b> ' +
          withPane(p, () => paneLbl(BA.v !== BB.v)) +
          '</button>',
      )
      .join('') +
    '</div>' +
    diffHTML() +
    '</div><div class="stmain"><div class="bcgrid">' +
    paneHTML('a') +
    paneHTML('b') +
    '</div></div></div></div>'
  );
}
function boardPage() {
  startBoard();
  var froms = [salesFrom()];
  if (cmpOn()) froms.push(withPane('b', salesFrom));
  needSales(froms.sort()[0], onSales);
  if (B.v === 'settle') B.v = 'home'; /* 정산은 OPS 로 옮겼어요 (2026-12-08) */
  if (B.v === 'ach') B.v = 'kpi'; /* 달성 기록은 KPI 안으로 (2026-12-08) */
  /* 끈 메뉴를 보고 있었으면 켜진 첫 메뉴로 (비교하기의 B 쪽도) */
  var ML = menuL();
  [BA, BB].forEach(function (x) {
    if (x && !ML.some((m) => m[0] === x.v)) x.v = (ML[0] || MENU[0])[0];
  });
  if (B.v === 'okr') {
    var r = ppPage('board');
    return top(r.t, r.btn, r.t === 'OKR') + r.h;
  }
  if (cmpOn()) return cmpPage();
  var title = (MENU.filter((m) => m[0] === B.v)[0] || MENU[0])[2],
    sto = storeOf(),
    body = withStore(sto, function () {
      return boardBody(sto);
    });
  /* 엑셀은 소담상회만 (내보내기 칸은 상회 기록으로 만들어요) */
  var xb =
    LD.pos && B.v !== 'kpi' && B.v !== 'ach' && B.v !== 'chk' && sto === 'sang'
      ? '<button class="btn sm' +
        (B.xo ? '' : ' ghost') +
        '" data-act="bxls" aria-expanded="' +
        !!B.xo +
        '">' +
        ic('download') +
        ' 엑셀</button>'
      : '';
  if (B.v === 'kpi' && isAdmin())
    xb = B.kset
      ? '<button class="btn sm ghost" data-act="bkset">' + ic('back') + ' KPI</button>'
      : '<button class="btn sm ghost" data-act="bkset">KPI 설정</button>';
  if (B.v === 'kpi' && B.kset) title = 'KPI 설정';
  if (CMPV.indexOf(B.v) >= 0) xb = '<button class="btn sm ghost" data-act="bcmp">비교하기</button>' + xb;
  return (
    top(title, xb, title !== 'KPI 설정') +
    '<div class="stwrap"><div class="stmain ord bmain">' +
    (narrow() ? storeChips() : '') /* 휴대폰은 제목 줄이 좁아서 아래 줄로 */ +
    body +
    '</div></div>'
  );
}
function boardBody(sto) {
  var body;
  if (!LD.pos || !LD.cfg || (sto !== 'sang' && !LD.eats) || !salesReady(salesFrom()))
    body = '<p class="muted stempty">매출을 불러오는 중…</p>';
  else if (!Object.keys(POS).length)
    body =
      '<p class="muted stempty">아직 매출 기록이 없어요. ' +
      (isAdmin() ? '관리자 탭 → 데이터 연동에서 매출을 연결해 주세요.' : '관리자가 매출을 연결하면 보여요.') +
      '</p>';
  else {
    var P = period(),
      pbar =
        '<div class="bpbar">' +
        seg('bpre', B.pre, PRE) +
        (B.pre === 'cus'
          ? '<div class="row xrange"><input class="inp" type="date" id="bp-f' +
            B.sd2 +
            '" max="' +
            TODAY() +
            '" value="' +
            esc(P.f) +
            '" aria-label="시작일"><span>~</span><input class="inp" type="date" id="bp-t' +
            B.sd2 +
            '" max="' +
            TODAY() +
            '" value="' +
            esc(P.t) +
            '" aria-label="종료일"></div>'
          : '<span class="small muted">' + (P.f === P.t ? md(P.f) : md(P.f) + ' ~ ' + md(P.t)) + '</span>') +
        (B.v === 'disc' ? '' : '<span class="small muted">매출 = 할인 포함</span>') +
        '</div>' +
        (sto === 'sang' && !cmpOn() ? xlsPanel(P) : '');
    body =
      B.v === 'sales'
        ? pbar + salesHTML(P)
        : B.v === 'disc'
          ? pbar + discHTML(P)
          : B.v === 'prod'
            ? pbar + prodHTML(P)
            : B.v === 'brand'
              ? pbar + brandHTML(P)
              : B.v === 'traffic'
                ? pbar + custHTML(P)
                : B.v === 'chk'
                  ? chkHTML()
                  : B.v === 'kpi'
                    ? B.kset && isAdmin()
                      ? kpiSetHTML()
                      : kpiViewHTML()
                    : homeHTML(P, pbar);
  }
  return body;
}
function saveSet(patch) {
  dref('board/cfg')
    .set(Object.assign({ closed: SET.closed, hol: SET.hol }, patch), { merge: true })
    .catch((e) => toast('저장하지 못했어요 · ' + errMsg(e)));
}
function boardActs(a, b, id, v) {
  return withPane(paneOf(b), () => paneActs(a, b, id, v));
}
function paneActs(a, b, id, v) {
  if (a === 'bcmp') {
    if (BB) setBB(null);
    else cmpOpen();
    render();
    if (BB) play(document.querySelector('#app .bcout'), 'mv-side');
    return true;
  }
  if (a === 'bcside') {
    setCMPS(v);
    render();
    play(document.querySelector('#app .bcpane.cur'), 'mv-fade');
    return true;
  }
  if (a === 'bsub') {
    /* 비교 중 왼쪽 메뉴: 둘이 같은 메뉴였으면 같이, 다르면 A 만 */
    if (BB && CMPV.indexOf(v) >= 0 && (BB.v === BA.v || !cmpOn())) BB.v = v;
    B.v = v;
    S.tpane = 'conv';
    render();
    return true;
  }
  if (a === 'bstore') return ((B.store = v), (B.sel = null), (B.hsel = null), render(), true);
  if (a === 'bpre') return ((B.pre = v), (B.sel = null), render(), true);
  if (a === 'bcv') {
    B.cv = v;
    render();
    play(document.querySelector('#app .bcust'), 'mv-fade');
    return true;
  }
  if (a === 'bcw') {
    B.cw = v;
    render();
    play(document.querySelector('#app .bcust'), 'mv-fade');
    return true;
  }
  if (a === 'bdtf') return ((B.dtf = v), render(), true);
  if (a === 'bcmpall') return ((B.cmpAll = v === '1'), render(), true);
  if (a === 'bcmpv') return ((B.cmpv = v), render(), true);
  if (a === 'bachv') return ((B.achv = v), render(), true);
  if (a === 'bkmon') return ((B.kmon = v), render(), true);
  if (a === 'bkset') return ((B.kset = !B.kset), render(), true);
  if (a === 'bkpre') return ((B.kpre = v), render(), true);
  if (a === 'bdaysel') return ((B.sel = B.sel === v ? null : v), render(), true);
  if (a === 'bheat') return ((B.hsel = B.hsel === v ? null : v), render(), true);
  if (a === 'bbro') return ((B.bro = B.bro === v ? null : v), render(), true);
  if (a === 'bdkall') return ((B.dkAll = !B.dkAll), render(), true);
  if (a === 'bfold') return ((B.fold = Object.assign({}, B.fold, { [v]: !B.fold[v] })), render(), true);
  if (a === 'bpo') return ((B.bpo = B.bpo === v ? null : v), render(), true);
  if (a === 'bppn') return ((B.ppn = +v), render(), true);
  if (a === 'bbrall') return ((B.brAll = !B.brAll), render(), true);
  if (a === 'bsd') {
    var td = TODAY();
    B.sd = v === '0' ? null : addD(B.sd || td, +v);
    if (B.sd === td) B.sd = null;
    render();
    return true;
  }
  if (a === 'bklv') {
    if (!isAdmin()) return true;
    var mon = kmon();
    dref('kpi/' + mon)
      .set(
        { auto: v, lvSrc: 'manual', at: new Date().toISOString(), t: (KPI[mon] && KPI[mon].t) || {} },
        { merge: true },
      )
      .then(
        () => toast(+mon.slice(5) + '월 수준을 변경했어요'),
        (e) => toast('저장하지 못했어요 · ' + errMsg(e)),
      );
    return true;
  }
  if (a === 'bksave') return (saveKPI(b), true);
  if (a === 'bxls') {
    B.xo = !B.xo;
    render();
    /* 아래쪽을 보다가 눌러도 고르는 칸이 보이게 */
    var xt = document.getElementById('bxls-t');
    if (xt) xt.closest('.bcard').scrollIntoView({ block: 'center' });
    return true;
  }
  if (a === 'bxcus') {
    if (v && !B.xcus) {
      var P0 = period();
      B.xf = B.xf || P0.f;
      B.xt = B.xt || P0.t;
    }
    B.xcus = !!v;
    render();
    return true;
  }
  if (a === 'bxpick') return ((B.xopt[v] = !B.xopt[v]), render(), true);
  if (a === 'bxgo') return (xlsExport(b), true);
  if (a === 'bclosed') {
    var w = +v,
      c = (SET.closed || []).slice(),
      i = c.indexOf(w);
    if (i >= 0) c.splice(i, 1);
    else c.push(w);
    saveSet({ closed: c });
    return true;
  }
  if (a === 'bhol') {
    var e = document.getElementById('b-hol'),
      dv = e && e.value;
    if (!dv) return (toast('날짜를 선택해 주세요'), true);
    e.value = '';
    if ((SET.hol || []).indexOf(dv) < 0) saveSet({ hol: (SET.hol || []).concat([dv]).sort() });
    return true;
  }
  if (a === 'bholx') {
    saveSet({ hol: (SET.hol || []).filter((x) => x !== v) });
    return true;
  }
  return false;
}
document.addEventListener('input', function (ev) {
  if (!/^b-psq(-b)?$/.test(ev.target.id)) return;
  withPane(paneOf(ev.target), function () {
    B.psq = ev.target.value;
    var el = document.getElementById('b-pres' + B.sd2);
    if (el)
      el.innerHTML = withStore(storeOf(), function () {
        return searchRes();
      });
  });
});
document.addEventListener('change', function (ev) {
  withPane(paneOf(ev.target), () => onChange(ev.target));
});
function onChange(t) {
  var id = String(t.id || '').replace(/-b$/, '');
  if (id === 'bcv') {
    B.v = t.value;
    B.sel = null;
    render();
    return;
  }
  /* 엑셀 기간 직접 정하기 */
  if (t.id === 'bx-f' || t.id === 'bx-t') {
    B[t.id === 'bx-f' ? 'xf' : 'xt'] = t.value;
    render();
    return;
  }
  /* KPI 기간 직접 */
  if (t.id === 'bk-f' || t.id === 'bk-t') {
    if (!t.value) return;
    B[t.id === 'bk-f' ? 'kcf' : 'kct'] = t.value;
    if (B.kcf && B.kct && B.kcf > B.kct) {
      var sk = B.kcf;
      B.kcf = B.kct;
      B.kct = sk;
    }
    render();
    return;
  }
  /* 기간 선택 */
  if (id === 'bp-f' || id === 'bp-t') {
    if (!t.value) return;
    B[id === 'bp-f' ? 'cf' : 'ct'] = t.value;
    if (B.cf && B.ct && B.cf > B.ct) {
      var sw = B.cf;
      B.cf = B.ct;
      B.ct = sw;
    }
    B.sel = null;
    render();
    return;
  }
  if (id === 'b-brc') B.brc = t.value;
  else if (id === 'b-brs') B.brs = t.value;
  else if (id === 'b-prs') B.prs = t.value;
  else if (id === 'b-ppc') B.ppc = t.value;
  else if (id === 'b-pps') B.pps = t.value;
  else return;
  render();
}
/* 링크(#board)로 들어올 때 */

onActs('board', 100, boardActs);
export { boardHTML, boardSide };
/* boardxls.js(엑셀)·boardkpi.js(KPI)가 같은 계산을 쓰게 */
