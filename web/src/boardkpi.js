/* BOARD KPI (2026-12-11 정리: board.js 에서 떼어 냄 — 화면은 그대로 BOARD 안)
   목표·수준 계산(직전 3개월 평균 × 수준 · 지난달 달성률로 수준 조정 · 하루 목표 = 월 목표 × 요일 비중 × 날씨) · KPI 화면 · 달성 기록 · KPI 설정 저장
   숫자·기간 도구는 boardcore.js 것을 그대로 가져다 써요 */
import { isAdmin } from './state.js';
import { esc, toast, errMsg, pk, md, WD, dk, addD, mEnd } from './util.js';
import { dref } from './store.js';
import * as BR from '../../functions/boardrules.js';
import {
  LV,
  KMIN,
  lvIdx,
  prevMon,
  nextMon,
  kOpts,
  kBase,
  levelStep,
  monBack,
  div,
  datesIn,
  WX_FROM,
  grossOf,
} from '../../functions/boardrules.js';
import {
  B,
  TODAY,
  won,
  wonS,
  pct,
  num,
  noop,
  cache,
  dtype,
  DTN,
  closedSet,
  openDays,
  wxMul,
  wxTag,
  wxNote,
  agg,
  PRE,
  periodOf,
  card,
  seg,
  wkStart,
  groups,
  gLabel,
  cmpSum,
  POS,
  SH,
  WX,
  KPI,
  SET,
  LD,
  onKpi,
  isWE,
} from './boardcore.js';
/* ── KPI ── */
var KDEF = [
  { k: 'salesM', nm: '월 매출', u: '원', dir: 1, month: true },
  { k: 'salesWD', grp: 'sales', ty: 'wd', nm: '평일 일평균 매출', u: '원', dir: 1, val: (p) => p.sales },
  { k: 'salesWE', grp: 'sales', ty: 'we', nm: '주말·공휴일 일평균 매출', u: '원', dir: 1, val: (p) => p.sales },
  { k: 'ordersWD', grp: 'orders', ty: 'wd', nm: '평일 일평균 구매', u: '건', dir: 1, val: (p) => p.orders, dg: 1 },
  {
    k: 'ordersWE',
    grp: 'orders',
    ty: 'we',
    nm: '주말·공휴일 일평균 구매',
    u: '건',
    dir: 1,
    val: (p) => p.orders,
    dg: 1,
  },
  {
    k: 'convWD',
    grp: 'conv',
    ty: 'wd',
    nm: '평일 구매율',
    u: '%',
    dir: 1,
    pctv: true,
    val: (p, s) => (s && s.vis ? div(p.orders, s.vis) : null),
  },
  {
    k: 'convWE',
    grp: 'conv',
    ty: 'we',
    nm: '주말·공휴일 구매율',
    u: '%',
    dir: 1,
    pctv: true,
    val: (p, s) => (s && s.vis ? div(p.orders, s.vis) : null),
  },
  { k: 'disc', nm: '할인율 (상한)', u: '%', dir: -1, pctv: true, val: (p) => div(p.disc, p.gross) },
  { k: 'cancel', nm: '취소율 (상한)', u: '%', dir: -1, pctv: true, val: (p) => div(p.cancelN, p.orders + p.cancelN) },
];

function kfmt(def, v) {
  if (v == null || !isFinite(v)) return '—';
  if (def.pctv) return pct(v, 2);
  if (def.u === '원') return won(v) + '원';
  return num(v, def.dg || 0) + def.u;
}
function kSample(mon) {
  return BR.kSample(POS, mon);
}
function monthLevel(mon) {
  return cache('L|' + mon, () => BR.monthLevel(POS, mon, SET.hol));
}

function recommend(def, mon) {
  return cache('R|' + def.k + '|' + mon, function () {
    var Sm = kSample(mon),
      win = md(Sm.from) + ' ~ ' + md(Sm.to) + (Sm.lyN ? ' + 작년 ' + +Sm.ly.slice(5) + '월 ' + Sm.lyN + '일' : '');
    if (Sm.days.length < KMIN)
      return {
        opts: [],
        why:
          '목표 달 직전 3개월 매출 기록이 ' +
          Sm.days.length +
          '일뿐이라 자동 계산을 하지 않아요 (최소 ' +
          KMIN +
          '일). 직접 넣을 수 있어요.',
      };
    var mk = (base) => kOpts(def, base);
    if (def.month) {
      var lv = monthLevel(mon),
        od = openDays(mon),
        base = 0;
      od.forEach((d) => (base += lv(d)));
      return {
        opts: mk(base),
        base: base,
        why:
          mon.slice(5) * 1 +
          '월 영업일 ' +
          od.length +
          '일 × 요일별 일평균 매출(' +
          win +
          ', ' +
          Sm.days.length +
          '일) = ' +
          won(base) +
          '원',
      };
    }
    var nd = def.ty ? Sm.days.filter((d) => dtype(d) === def.ty) : Sm.days,
      vals = [];
    nd.forEach(function (d) {
      var v = def.val(POS[d], SH[d]);
      if (v != null && isFinite(v)) vals.push(v);
    });
    if (!vals.length)
      return {
        opts: [],
        why: win + '에 ' + (def.ty ? DTN[def.ty] + ' ' : '') + '데이터가 없어요. 직접 입력해 주세요.',
      };
    var base2 = kBase(def, nd, POS, SH, vals);
    return {
      opts: mk(base2),
      base: base2,
      why:
        '평균 = ' +
        win +
        '의 ' +
        (def.ty ? DTN[def.ty] + ' ' : '') +
        vals.length +
        '일 → ' +
        kfmt(def, base2) +
        (def.dir < 0 ? ' · 낮을수록 좋아서 수준만큼 나눠요' : ''),
    };
  });
}

function ruleLevel(mon) {
  return cache('RL|' + mon + '|' + JSON.stringify(KPI[prevMon(mon)] || {}), function () {
    var pm = prevMon(mon);
    if (!Object.keys(POS).some((d) => d.slice(0, 7) === pm))
      return { lv: 'keep', why: +pm.slice(5) + '월 기록이 없어 유지로 시작해요.' };
    var P = achSum(datesIn(pm + '-01', mEnd(pm)));
    if (!P.hitN) return { lv: 'keep', why: +pm.slice(5) + '월에는 일일 목표가 없어서 유지로 시작해요.' };
    var r = P.hit / P.hitN,
      pl = lvIdx((KPI[pm] && KPI[pm].auto) || (pm < '2026-09' ? 'keep' : ruleLevel(pm).lv)),
      nl = levelStep(pl, r);
    return {
      lv: LV[nl][0],
      why:
        +pm.slice(5) +
        '월 일일 목표 매출 ' +
        P.hit +
        '/' +
        P.hitN +
        '일 달성(' +
        Math.round(r * 100) +
        '%) → ' +
        (nl > pl ? LV[pl][1] + '에서 한 단계 올려 ' : nl < pl ? LV[pl][1] + '에서 한 단계 내려 ' : '') +
        LV[nl][1] +
        (nl === pl ? ' 그대로' : ''),
    };
  });
}
function kpiT(mon) {
  return cache('T|' + mon + '|' + JSON.stringify(KPI[mon] || {}), function () {
    var K = KPI[mon] || {},
      man = K.t || {},
      li = lvIdx(K.auto || ruleLevel(mon).lv),
      out = { v: {}, src: {}, lvl: LV[li] };
    KDEF.forEach(function (def) {
      var m = man[def.k];
      if (m != null && m !== '' && isFinite(+m)) {
        out.v[def.k] = +m;
        out.src[def.k] = '직접';
        return;
      }
      var R = recommend(def, mon);
      if (R && R.opts.length && R.opts[li].v != null) {
        out.v[def.k] = R.opts[li].v;
        out.src[def.k] = '자동';
      }
    });
    return out;
  });
}
function dayTarget(d, k) {
  var mon = d.slice(0, 7);
  return BR.dayTargetOf(kpiT(mon).v, d, k, {
    closed: SET.closed,
    hol: SET.hol,
    wm: () => wxMul(d),
    lv: () => monthLevel(mon),
    od: () => openDays(mon),
  });
}
function dayT(d) {
  var mon = d.slice(0, 7),
    K = KPI[mon];
  if (mon < TODAY().slice(0, 7) && K && K.fin && K.fin.dt && (!K.at || K.fin.at >= K.at)) {
    var x = K.fin.dt[d];
    return x ? { s: x[0], o: x[1], c: x[2] } : { s: null, o: null, c: null };
  }
  return { s: dayTarget(d, 'sales'), o: dayTarget(d, 'orders'), c: dayTarget(d, 'conv') };
}
function dayA(d) {
  var p = POS[d],
    s = SH[d];
  if (!p) return null;
  return { s: p.sales, o: p.orders, v: s && s.vis ? s.vis : 0 };
}
function achSum(ds) {
  return BR.achSum(ds, TODAY(), dayT, dayA);
}
/* 관리자가 열면: 이번 달 자동 수준을 정해 저장 · 지난달 하루 목표를 고정 */
var FROZE = {};
function freezeKPI() {
  if (!isAdmin() || !LD.pos || !LD.kpi || !LD.sh || !LD.cfg) return;
  var cm = TODAY().slice(0, 7),
    ks = Object.keys(POS).sort();
  if (!ks.length) return;
  if (!FROZE['d' + cm] && !(KPI[cm] && KPI[cm].auto)) {
    FROZE['d' + cm] = 1;
    var RL = ruleLevel(cm);
    dref('kpi/' + cm)
      .set(
        { t: (KPI[cm] && KPI[cm].t) || {}, auto: RL.lv, lvSrc: 'rule', why: RL.why, at: new Date().toISOString() },
        { merge: true },
      )
      .catch(noop);
  }
  for (var m = ks[0].slice(0, 7); m < cm; m = nextMon(m)) {
    if (FROZE[m]) continue;
    var K = KPI[m] || {};
    if (K.fin && K.fin.dt && Object.keys(K.fin.dt).length && (!K.at || K.fin.at >= K.at)) continue;
    FROZE[m] = 1;
    var dt = {};
    datesIn(m + '-01', mEnd(m)).forEach(function (d) {
      var t = { s: dayTarget(d, 'sales'), o: dayTarget(d, 'orders'), c: dayTarget(d, 'conv') };
      if (t.s != null || t.o != null || t.c != null) dt[d] = [t.s == null ? null : Math.round(t.s), t.o, t.c];
    });
    if (!Object.keys(dt).length) continue;
    dref('kpi/' + m)
      .set(
        {
          t: K.t || {},
          auto: K.auto || ruleLevel(m).lv,
          fin: { at: new Date().toISOString(), dt: dt, lvl: kpiT(m).lvl[1] },
        },
        { merge: true },
      )
      .catch(noop);
  }
}

function kpiProgHTML() {
  var td = TODAY(),
    mon = td.slice(0, 7),
    KT = kpiT(mon),
    tg = KT.v.salesM;
  if (tg == null)
    return card(
      +mon.slice(5) + '월 KPI',
      '',
      '<p class="muted small">아직 이번 달 목표가 없어요. 매출 기록이 쌓이면 자동으로 정해져요.</p>',
    );
  var T = agg(mon + '-01', td),
    od = openDays(mon),
    done = od.filter((d) => d < td),
    lvl = monthLevel(mon),
    totW = 0,
    doneW = 0,
    rem = 0;
  od.forEach(function (d) {
    var l = lvl(d) * wxMul(d);
    totW += l;
    if (d < td) doneW += l;
    else rem += l;
  });
  var exp = totW ? (tg * doneW) / totW : null,
    ratio = T.sales / tg,
    pace = exp ? T.sales / exp : null,
    st = pace == null ? '' : pace >= 1 ? 'ok' : pace >= 0.9 ? 'warn' : 'bad',
    fc = T.sales + (totW ? (tg * rem) / totW : 0) * (pace || 1),
    S2 = achSum(datesIn(mon + '-01', td));
  return card(
    +mon.slice(5) + '월 매출 목표',
    '실 결제 기준 · 영업일 ' + done.length + '/' + od.length + '일 · ' + KT.lvl[1] + ' · ' + KT.src.salesM,
    '<div class="bkp"><b>' +
      won(T.sales) +
      '원</b><span class="muted"> / ' +
      won(tg) +
      '원 · ' +
      pct(ratio, 0) +
      '</span>' +
      (st
        ? '<span class="pill ' +
          st +
          '">' +
          (st === 'ok' ? '페이스 이상' : st === 'warn' ? '조금 부족' : '부족') +
          '</span>'
        : '') +
      '</div>' +
      '<div class="bmeter"><i class="' +
      st +
      '" style="width:' +
      Math.min(100, ratio * 100) +
      '%"></i>' +
      (exp ? '<b style="left:' + Math.min(100, (exp / tg) * 100) + '%"></b>' : '') +
      '</div>' +
      '<p class="small muted">' +
      (done.length
        ? '지금까지 목표 페이스 ' +
          wonS(exp) +
          '원 · 이대로면 마감 약 ' +
          wonS(fc) +
          '원 · 일일 목표 달성 ' +
          S2.hit +
          '/' +
          S2.hitN +
          '일'
        : '일일 목표 오늘 ' + wonS(dayTarget(td, 'sales')) + '원부터 시작해요') +
      '</p>',
  );
}
/* KPI */
function kmon() {
  return B.kmon || TODAY().slice(0, 7);
}
/* KPI 설정 (관리자 · 'KPI 설정' 버튼): 목표 수준 · 월 목표 · 영업 설정 */
function kpiSetHTML() {
  var mon = kmon(),
    K = KPI[mon] || {},
    man = K.t || {},
    KT = kpiT(mon),
    li = lvIdx(K.auto || ruleLevel(mon).lv),
    adm = isAdmin(),
    mons = [],
    d = pk(TODAY().slice(0, 8) + '01');
  d.setMonth(d.getMonth() - 2);
  for (var i = 0; i < 4; i++) {
    mons.push(dk(d).slice(0, 7));
    d.setMonth(d.getMonth() + 1);
  }
  var h =
    '<div class="bpbar">' +
    seg(
      'bkmon',
      mon,
      mons.map((m) => [m, +m.slice(5) + '월']),
    ) +
    '</div>';
  var Sm = kSample(mon),
    rl = ruleLevel(mon);
  h += card(
    +mon.slice(5) + '월 목표 수준',
    (K.lvSrc === 'manual' ? '직접 선택' : '자동') + ' · 실 결제 기준',
    (adm
      ? seg(
          'bklv',
          LV[li][0],
          LV.map((l) => [l[0], l[1] + ' ×' + l[2]]),
        )
      : '<p><span class="pill ok">' + LV[li][1] + ' ×' + LV[li][2] + '</span></p>') +
      '<p class="small muted">' +
      esc(K.lvSrc === 'manual' ? '자동 규칙 기준: ' + rl.why : K.why || rl.why) +
      '</p>' +
      '<p class="small muted">기준(평균) = ' +
      md(Sm.from) +
      ' ~ ' +
      md(Sm.to) +
      (Sm.lyN ? ' + 작년 같은 달' : '') +
      ' 매출 기록 ' +
      Sm.days.length +
      '일. 규칙: 지난달 일일 목표 매출 달성일 70% 이상 → 한 단계 상향, 50~70% 그대로, 50% 미만 → 한 단계 하향(유지 아래로는 안 내려감).' +
      '</p>' +
      wxNote(mon),
  );
  h += card(
    +mon.slice(5) + '월 목표',
    '실 결제 기준' + (adm ? ' · 칸을 비우면 자동' : ''),
    '<div class="brows">' +
      KDEF.map(function (def) {
        var R = recommend(def, mon),
          m = man[def.k],
          isMan = m != null && m !== '' && isFinite(+m),
          autoV = R.opts.length ? R.opts[li].v : null;
        return (
          '<div class="bkrow"><div class="nm"><b>' +
          def.nm +
          '</b>' +
          (def.dir < 0 ? ' <span class="pill warn">낮을수록 좋음</span>' : '') +
          '<p class="small muted">' +
          esc(R.why) +
          '</p></div>' +
          '<div class="kv"><b>' +
          (KT.v[def.k] != null ? kfmt(def, KT.v[def.k]) : '없음') +
          '</b> <span class="pill' +
          (isMan ? ' warn' : '') +
          '">' +
          (isMan ? '직접' : '자동') +
          '</span>' +
          (adm
            ? '<label class="kin"><input class="inp" type="number" step="any" inputmode="decimal" id="bk-' +
              def.k +
              '" value="' +
              (isMan ? (def.pctv ? +(+m * 100).toFixed(3) : m) : '') +
              '" placeholder="' +
              (autoV != null ? '자동 ' + (def.pctv ? +(autoV * 100).toFixed(2) : autoV) : '숫자') +
              '"><span class="small muted">' +
              (def.pctv ? '%' : def.u) +
              '</span></label>'
            : '') +
          '</div></div>'
        );
      }).join('') +
      '</div>' +
      (adm
        ? '<div class="obtns"><button class="btn" data-act="bksave">' + +mon.slice(5) + '월 목표 저장</button></div>'
        : ''),
  );
  if (adm) {
    var cl = closedSet();
    h += card(
      '영업 설정',
      '목표·평균 계산에 써요',
      '<p class="small"><b>정기 휴무 요일</b></p>' +
        seg(
          'bclosed',
          '',
          [1, 2, 3, 4, 5, 6, 0].map((w) => [String(w), WD[w]]),
        )
          .replace(/aria-pressed="(true|false)"/g, '')
          .replace(/data-v="(\d)"/g, (a, w) => 'data-v="' + w + '" aria-pressed="' + !!cl[w] + '"') +
        '<p class="small"><b>임시 공휴일</b> <span class="muted">(법정 공휴일은 이미 들어 있어요)</span></p><div class="stf">' +
        (SET.hol || [])
          .map(
            (d2) =>
              '<button class="chip" data-act="bholx" data-v="' +
              d2 +
              '" aria-label="' +
              d2 +
              ' 삭제">' +
              md(d2) +
              ' ×</button>',
          )
          .join('') +
        '</div>' +
        '<div class="bsel2"><input class="inp" type="date" id="b-hol"><button class="btn sm" data-act="bhol">추가</button></div>',
    );
  }
  return h;
}
/* KPI 기간 (원제님 2026-12-08: 기간별로 · 직접 설정) — 다른 메뉴의 기간과 따로 기억 · 처음은 이번 달 */
function kPeriod() {
  return periodOf(B.kpre || 'month', B.kcf, B.kct);
}
/* 그 기간의 KPI 목표·실적
   · 매출 = 기간 하루 목표의 합 vs 기간 매출 · 하루 지표 = 그 종류 날(평일·주말)의 하루 목표 평균 vs 끝난 날 하루 평균
   · 할인율·취소율 = 날마다 그 달 목표의 평균 vs 기간 비율 */
function kpiRange(def, P) {
  var td = TODAY(),
    cl = closedSet(),
    ds = datesIn(P.f, P.t),
    T = agg(P.f, P.t);
  if (def.month) {
    var sum = 0,
      n = 0;
    ds.forEach(function (d) {
      var x = dayT(d).s;
      if (x != null) {
        sum += x;
        n++;
      }
    });
    return { tg: n ? sum : null, av: T.sales };
  }
  var open = ds.filter((d) => !cl[pk(d).getDay()] && (!def.ty || dtype(d) === def.ty)),
    tgs = open.map((d) => kpiT(d.slice(0, 7)).v[def.k]).filter((v) => v != null && isFinite(v)),
    tg = tgs.length ? tgs.reduce((a, b) => a + b, 0) / tgs.length : null;
  if (def.k === 'disc') return { tg: tg, av: div(T.disc, T.gross) };
  if (def.k === 'cancel') return { tg: tg, av: div(T.cancelN, T.orders + T.cancelN) };
  var vs = open
    .filter((d) => d < td && POS[d] && POS[d].sales > 0)
    .map((d) => def.val(POS[d], SH[d]))
    .filter((v) => v != null && isFinite(v));
  return { tg: tg, av: vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null };
}
/* 표 칸이 두 줄로 꺾이지 않게 금액은 짧게 (173만) */
function kshort(def, v) {
  return def.u === '원' ? wonS(v) + '원' : kfmt(def, v);
}
/* KPI 보기 (원제님 2026-12-08): 영역별 목표·실적·달성률 → 오늘 → 월 매출 페이스 → 일별 달성 → 달성 기록 */
function kpiViewHTML() {
  var P = kPeriod(),
    td = TODAY(),
    live = P.t >= td,
    one = P.f.slice(0, 7) === P.t.slice(0, 7),
    KT = kpiT(P.t.slice(0, 7));
  var h =
    '<div class="bpbar">' +
    seg('bkpre', B.kpre || 'month', PRE) +
    ((B.kpre || 'month') === 'cus'
      ? '<div class="row xrange"><input class="inp" type="date" id="bk-f" max="' +
        td +
        '" value="' +
        esc(P.f) +
        '" aria-label="시작일"><span>~</span><input class="inp" type="date" id="bk-t" max="' +
        td +
        '" value="' +
        esc(P.t) +
        '" aria-label="종료일"></div>'
      : '<span class="small muted">' + (P.f === P.t ? md(P.f) : md(P.f) + ' ~ ' + md(P.t)) + '</span>') +
    '</div>';
  h += card(
    '영역별 KPI',
    '실 결제 기준' +
      (one || live ? ' · ' : '') +
      (one ? KT.lvl[1] + ' ×' + KT.lvl[2] : '') +
      (live ? (one ? ' · ' : '') + '오늘까지' : ''),
    '<div class="bkpi"><div class="bkr hd"><span>영역</span><span>목표</span><span>실적</span><span>달성률</span></div>' +
      KDEF.map(function (def) {
        var X = kpiRange(def, P),
          tg = X.tg,
          av = X.av,
          r = tg != null && av != null && tg > 0 ? (def.dir < 0 ? (av > 0 ? tg / av : 1) : av / tg) : null;
        return (
          '<div class="bkr"><span class="nm">' +
          (def.month ? '매출 (기간 합)' : def.nm) +
          '</span><span class="muted">' +
          (tg != null ? kshort(def, tg) : '—') +
          '</span><b>' +
          (av != null ? kshort(def, av) : '—') +
          '</b><span class="dl">' +
          (r != null
            ? '<b class="' + (r >= 1 ? 'up' : 'down') + '">' + pct(Math.min(r, 9.99), 0) + '</b> ' + achPill(r, live)
            : '') +
          '</span></div>'
        );
      }).join('') +
      '</div><p class="small muted">매출 목표 = 기간 안 일일 목표의 합. 일별 지표(평일·주말 매출·건수·구매율)는 그 종류 날의 일평균(오늘은 마감 전이라 빼요). 할인율·취소율은 상한이라 목표보다 낮으면 달성이에요.</p>',
  );
  if (live) h += todayHTML(true) + kpiProgHTML();
  h += kpiDailyHTML(P) + achHTML();
  return h;
}
function achPill(r, live) {
  if (r == null) return '';
  if (live) return '<span class="pill">' + (r >= 1 ? '목표 이상' : '진행 중') + '</span>';
  return (
    '<span class="pill ' +
    (r >= 1 ? 'ok' : r >= 0.95 ? 'warn' : 'bad') +
    '">' +
    (r >= 1 ? '달성' : r >= 0.95 ? '근접' : '미달') +
    '</span>'
  );
}
/* 일별 달성: 고른 기간의 날마다 (최근 92일까지) */
function kpiDailyHTML(P) {
  var td = TODAY(),
    all = datesIn(P.f, P.t).filter((d) => d <= td),
    ds = all.slice(-92).reverse(),
    cl = closedSet(),
    mon = P.t.slice(0, 7);
  if (!ds.length) return '';
  var Sm = achSum(all);
  return card(
    '일별 달성',
    '실 결제 기준 · 일일 목표 매출 달성 ' + Sm.hit + '/' + Sm.hitN + '일',
    '<div class="brows">' +
      ds
        .map(function (d) {
          var t = dayT(d),
            a = dayA(d),
            live = d === td;
          if (cl[pk(d).getDay()] && !a)
            return (
              '<div class="brow off"><span class="nm">' +
              md(d) +
              '</span><span class="muted small w">정기 휴무</span></div>'
            );
          var sr = t.s && a ? a.s / t.s : null,
            cA = a && a.v ? a.o / a.v : null;
          return (
            '<div class="brow' +
            (live ? ' now' : '') +
            '"><span class="nm">' +
            md(d) +
            (WX && WX[d] ? ' ' + wxTag(d) : '') +
            '</span><span class="muted small w">목표 ' +
            (t.s != null ? wonS(t.s) : '—') +
            (cA != null ? ' · 구매율 ' + pct(cA, 1) + (t.c ? '/' + pct(t.c, 1) : '') : '') +
            '</span><b>' +
            (a ? won(a.s) : '—') +
            '</b><span class="dl">' +
            achPill(sr, live) +
            '</span></div>'
          );
        })
        .join('') +
      '</div><p class="small muted">일일 목표 = 월 목표를 요일별 평소 매출 비중으로 나눈 값' +
      (mon >= WX_FROM ? '(날씨 보정 포함)' : '') +
      '. 오늘은 마감 전이라 진행 중이에요.</p>',
  );
}
/* 달성 기록 */
function achHTML() {
  var lv = B.achv,
    gs = groups(lv).slice(0, lv === 'd' ? 60 : 24),
    td = TODAY(),
    cur = lv === 'm' ? td.slice(0, 7) : lv === 'w' ? wkStart(td) : td;
  var done = gs
      .filter((g) => g.k !== cur)
      .map((g) => achSum(g.ds))
      .filter((R) => R.sR != null),
    hitP = done.filter((R) => R.sR >= 1).length;
  return card(
    'KPI 달성 기록',
    '실 결제 기준' + (done.length ? ' · 지난 ' + done.length + '개 중 목표 매출 달성 ' + hitP + '개' : ''),
    '<div class="brows">' +
      gs
        .map(function (g) {
          var R = achSum(g.ds),
            live = g.k === cur;
          if (lv === 'd' && closedSet()[pk(g.k).getDay()] && !POS[g.k])
            return (
              '<div class="brow off"><span class="nm">' +
              md(g.k) +
              '</span><span class="muted small w">정기 휴무</span></div>'
            );
          return (
            '<div class="brow' +
            (live ? ' now' : '') +
            '"><span class="nm">' +
            gLabel(lv, g.k) +
            (live ? ' <span class="muted small">진행 중</span>' : '') +
            '</span><span class="muted small w">' +
            (R.sN ? '목표 ' + wonS(R.sT) : R.tAny ? '' : '목표 없음') +
            (R.cT != null ? ' · 구매율 ' + pct(R.cA, 1) + '/' + pct(R.cT, 1) : '') +
            (lv !== 'd' && R.hitN ? ' · ' + R.hit + '/' + R.hitN + '일' : '') +
            '</span><b>' +
            (R.sN ? won(R.sA) : won(cmpSum(g.ds).s)) +
            '</b><span class="dl">' +
            (R.sR != null ? '<b class="' + (R.sR >= 1 ? 'up' : 'down') + '">' + pct(R.sR, 0) + '</b> ' : '') +
            achPill(R.sR, live) +
            '</span></div>'
          );
        })
        .join('') +
      '</div><p class="small muted">목표가 있는 날만 더해서 비교해요. 주 = 월~일. 진행 중인 기간은 어제까지만 비교해요. 지난달 기록은 그 달이 끝날 때의 목표로 고정돼요.</p>',
    seg('bachv', lv, [
      ['m', '월'],
      ['w', '주'],
      ['d', '일'],
    ]),
  );
}

function saveKPI(btn) {
  var mon = kmon(),
    t = {},
    bad = '';
  KDEF.forEach(function (def) {
    var e = document.getElementById('bk-' + def.k);
    if (!e) return;
    var v = e.value.trim();
    if (v === '') return;
    var x = +v;
    if (!isFinite(x) || x < 0) return (bad = def.nm);
    t[def.k] = def.pctv ? x / 100 : x;
  });
  if (bad) return toast(bad + ' 값을 확인해 주세요');
  btn.disabled = true;
  dref('kpi/' + mon)
    .set(
      { t: t, at: new Date().toISOString(), auto: (KPI[mon] && KPI[mon].auto) || ruleLevel(mon).lv },
      /* t 는 통째로 바꿔요 (merge 는 t 안쪽까지 합쳐서, 비운 칸이 자동으로 안 돌아가요) · 나머지 칸(fin 등)은 그대로 */
      { mergeFields: ['t', 'at', 'auto'] },
    )
    .then(
      () => toast(+mon.slice(5) + '월 목표를 저장했어요'),
      (e) => toast('저장하지 못했어요 · ' + errMsg(e)),
    )
    .then(() => (btn.disabled = false));
}

/* 개요 */
/* pay = 실 결제(KPI) · 아니면 할인 포함(개요) */
function dayVals(d, pay) {
  var p = POS[d],
    s = SH[d] || {};
  if (!p) return null;
  return { sales: pay ? p.sales : grossOf(p), orders: p.orders, conv: s.vis ? div(p.orders, s.vis) : null };
}
function wdAvg(w, before, pay) {
  var b0 = monBack(before.slice(0, 8) + '01', 14) /* 최근 14달만 (검수 A4) */,
    ds = Object.keys(POS).filter(
      (d) => d < before && d >= b0 && pk(d).getDay() === w && POS[d].sales > 0 && !(SH[d] && SH[d].note),
    ),
    A = { n: ds.length, sales: 0, orders: 0, vis: 0, vo: 0 };
  ds.forEach(function (d) {
    var p = POS[d],
      s = SH[d];
    A.sales += pay ? p.sales : grossOf(p);
    A.orders += p.orders;
    if (s && s.vis) {
      A.vis += s.vis;
      A.vo += p.orders;
    }
  });
  if (!A.n) return null;
  return { n: A.n, sales: A.sales / A.n, orders: A.orders / A.n, conv: div(A.vo, A.vis) };
}
var DK = [
  { k: 'sales', nm: '매출', u: '원' },
  { k: 'orders', nm: '구매 건수', u: '건', dg: 1 },
  { k: 'conv', nm: '구매율', pctv: true },
];
function dfmt(x, v) {
  if (v == null || !isFinite(v)) return '—';
  if (x.pctv) return pct(v, 2);
  if (x.u === '원') return wonS(v);
  return num(v, x.k === 'orders' && v % 1 ? 1 : 0);
}
function todayHTML(withT) {
  var td = TODAY(),
    d = B.sd || td,
    w = pk(d).getDay(),
    lw = addD(d, -7),
    L = dayVals(lw, withT),
    A = wdAvg(w, d, withT),
    V = d > td ? null : dayVals(d, withT),
    closed = closedSet()[w],
    first = Object.keys(POS).sort()[0] || td;
  var dl = d === td ? '오늘' : d === addD(td, -1) ? '어제' : d === addD(td, 1) ? '내일' : '';
  var cell = function (x, v, tg) {
    if (v == null) return '<span class="muted">—</span>';
    return (
      '<b>' +
      dfmt(x, v) +
      '</b>' +
      (tg
        ? '<em class="' +
          (v >= tg ? 'up' : 'down') +
          '">' +
          (v >= tg ? '목표 이상' : Math.floor((v / tg) * 100) + '%') +
          '</em>'
        : '')
    );
  };
  var rows = DK.map(function (x) {
    var tg = withT ? dayTarget(d, x.k) : null;
    return (
      '<div class="bts' +
      (withT ? '' : ' not') +
      '"><span class="nm">' +
      x.nm +
      '</span>' +
      (withT
        ? '<span class="tk">' + (tg == null ? '<span class="muted">—</span>' : '<b>' + dfmt(x, tg) + '</b>') + '</span>'
        : '') +
      '<span>' +
      cell(x, V ? V[x.k] : null, tg) +
      '</span><span>' +
      cell(x, L ? L[x.k] : null, tg) +
      '</span><span>' +
      cell(x, A ? A[x.k] : null, tg) +
      '</span></div>'
    );
  }).join('');
  return card(
    (dl ? dl + ' ' : '') + md(d),
    (withT ? '실 결제 기준 · ' : '') +
      (isWE(d) ? '주말·공휴일' : '평일') +
      (closed ? ' · 정기 휴무' : '') +
      (d === td && POS[d] ? ' · 실시간' : '') +
      /* 날씨는 날짜 줄 오른쪽에 (카드를 얇게 · 원제님 2026-12-04) */
      (WX && WX[d] && !closed ? ' <span class="bwx">' + wxTag(d) + '</span>' : ''),
    '<div class="btstrip"><div class="bts hd' +
      (withT ? '' : ' not') +
      '"><span></span>' +
      (withT ? '<span class="tk">목표</span>' : '') +
      '<span>실적</span><span>지난주 ' +
      WD[w] +
      '</span><span>' +
      WD[w] +
      ' 평균</span></div>' +
      rows +
      '</div>' +
      (L && SH[lw] && SH[lw].note ? '<p class="small muted">지난주 비고: ' + esc(SH[lw].note) + '</p>' : ''),
    '<span class="bnav"><button class="btn sm ghost" data-act="bsd" data-v="-1" aria-label="전날"' +
      (d <= first ? ' disabled' : '') +
      '>‹</button>' +
      (d === td ? '' : '<button class="btn sm ghost" data-act="bsd" data-v="0">오늘</button>') +
      '<button class="btn sm ghost" data-act="bsd" data-v="1" aria-label="다음 날"' +
      (d >= addD(td, 30) ? ' disabled' : '') +
      '>›</button></span>',
  );
}

onKpi(freezeKPI, () => Object.keys(FROZE).forEach((k) => delete FROZE[k]));
export { kmon, kpiSetHTML, kpiViewHTML, saveKPI, todayHTML };
