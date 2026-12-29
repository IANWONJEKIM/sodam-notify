/* 🎯 OKR (검수 3단계 2026-12-20, peopletab.js 에서 나눔): 대시보드 · 회사·팀 트리 · 상세(연결 업무·주간 보고·기록) · 만들기·고치기 · 체크인 */
import { held, hold } from './once.js';
import { listen } from './listen.js';
import { S, isAdmin, sname, roleOfEmail, nameOf, narrow } from './state.js';
import { esc, toast, dk, today, addD, md, mdS, WD, msOf } from './util.js';
import { pav } from './ui/common.js';
import { dref, dcol } from './store.js';
import { db } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import {
  lastCk,
  cycOf,
  cfg,
  wkOf,
  curCyc,
  P,
  loadSales,
  okrsOf,
  cycBar,
  okrProg,
  LV,
  CONF,
  bar,
  okr,
  cycShift,
  cycName,
  krProg,
  fmtV,
  krVal,
  FV,
  noop,
  canEdit,
  stopDetail,
  soon,
  snap,
  teams,
  staffList,
  KK,
  AUTO,
  fail,
} from './ppcore.js';
import { stOf } from './taskcore.js';
import { on } from './feat.js';
/* ── OKR 대시보드 (원제님 2026-12-18, 플로우 OKR 처럼) ──
   숫자 4칸(전체 목표 · 평균 달성률 · 주의 목표 · 이번 주 체크인) + 목표 카드 · [전체 | 회사 | 팀 | 나의] (P.df, 기기에서만) */
var DF = [
  ['all', '전체'],
  ['co', '회사'],
  ['team', '팀'],
  ['me', '나의'],
];
/* 신호등: KR 중 가장 나쁜 것 (빨강 > 노랑 > 초록) */
function okrConf(o) {
  var c = '';
  (o.krs || []).forEach(function (kr) {
    if (kr.conf === 'r' || (kr.conf === 'y' && c !== 'r') || (kr.conf === 'g' && !c)) c = kr.conf;
  });
  return c;
}
/* 주의 = 진행 중인데 빨강·노랑이거나, 지금 주기인데 이번 주 체크인이 없음 */
function okrWarn(o) {
  if (o.st === 'closed') return '';
  var cf = okrConf(o);
  if (cf === 'r' || cf === 'y') return cf;
  var lc = lastCk(o.id);
  if (on('ck') && o.cyc === cycOf(today(), cfg().unit).id && !(lc && lc.wk === wkOf(today()))) return 'ck';
  return '';
}
function myOkrHTML() {
  var c = curCyc(),
    f = P.df || 'all',
    cur = c.id === cycOf(today(), cfg().unit).id,
    wk = wkOf(today());
  loadSales(c);
  var all = okrsOf(c.id),
    L = all.filter((o) => (f === 'me' ? o.owner === S.email : f === 'all' || o.lv === f));
  var h =
    cycBar() +
    '<div class="ppchips okdf" role="tablist">' +
    DF.map(function (x) {
      var n =
        x[0] === 'all' ? all.length : all.filter((o) => (x[0] === 'me' ? o.owner === S.email : o.lv === x[0])).length;
      return (
        '<button class="chip" role="tab" data-act="ppdf" data-v="' +
        x[0] +
        '" aria-pressed="' +
        (f === x[0]) +
        '">' +
        x[1] +
        ' <small class="muted">' +
        n +
        '</small></button>'
      );
    }).join('') +
    '</div>';
  if (!L.length && f === 'me')
    return (
      h +
      '<div class="card ppempty"><h3>이번 ' +
      (cfg().unit === 'm' ? '달' : cfg().unit === 'h' ? '반기' : '분기') +
      ' 내 OKR이 없어요</h3><p class="small muted" style="margin:0">목표(O) 하나에 결과로 잴 수 있는 핵심 결과(KR) 2~4개를 적어요. 예) O 단골이 늘어나는 매장 · KR 재방문 고객 30% → 40%</p>' +
      '<div class="row"><button class="btn" data-act="ppokrnew" data-v="me">' +
      ic('plus') +
      ' OKR 만들기</button></div></div>'
    );
  var live = L.filter((o) => o.st !== 'closed'),
    avg = L.length ? Math.round((L.reduce((t, o) => t + okrProg(o), 0) / L.length) * 100) : 0,
    warn = live.filter((o) => okrWarn(o)).length,
    ckN = live.filter((o) => (P.ck || []).some((k) => k.okr === o.id && k.wk === wk)).length,
    ckP = live.length ? Math.round((ckN / live.length) * 100) : 0;
  var tile = (k, v, s, cls) =>
    '<div class="oktile' +
    (cls ? ' ' + cls : '') +
    '"><span>' +
    k +
    '</span><b>' +
    v +
    '</b><small class="muted">' +
    s +
    '</small></div>';
  h +=
    '<div class="oktiles">' +
    tile('전체 목표', L.length + '개', '진행 ' + live.length + ' · 마감 ' + (L.length - live.length)) +
    tile('평균 달성률', avg + '%', 'KR 진척 평균') +
    tile('주의 목표', warn + '개', '🔴🟡 또는 체크인 아직', warn ? 'bad' : '') +
    tile(
      '이번 주 체크인',
      on('ck') && cur ? ckP + '%' : '—',
      on('ck') && cur ? live.length + '개 중 ' + ckN + '개' : cur ? '체크인 꺼짐' : '지난·다음 주기',
    ) +
    '</div>';
  if (!L.length) return h + '<p class="muted stempty">이 주기에 보이는 목표가 없어요.</p>';
  var ord = { r: 0, y: 1, ck: 2, '': 3 };
  L = L.slice().sort(function (a, b) {
    return (
      (a.st === 'closed') - (b.st === 'closed') ||
      ord[okrWarn(a)] - ord[okrWarn(b)] ||
      'co team me'.indexOf(a.lv) - 'co team me'.indexOf(b.lv) ||
      String(a.title).localeCompare(String(b.title), 'ko')
    );
  });
  return h + '<div class="okgrid">' + L.map(okrMiniHTML).join('') + '</div>';
}
/* 대시보드 목표 카드: 단계 · 제목 · 담당 · 달성률 · 신호등 · 마지막 체크인 */
function okrMiniHTML(o) {
  var lc = lastCk(o.id),
    w = okrWarn(o),
    cf = okrConf(o),
    cur = o.cyc === cycOf(today(), cfg().unit).id,
    done = lc && lc.wk === wkOf(today()),
    mine = o.owner === S.email && on('ck') && o.st !== 'closed' && cur;
  return (
    '<div class="ocard okmini' +
    (w === 'r' ? ' wr' : w ? ' wy' : '') +
    '" data-act="ppopen" data-v="' +
    esc(o.id) +
    '"><div class="ohd"><b class="pill">' +
    LV[o.lv] +
    (o.lv === 'team' && o.team ? ' · ' + esc(o.team) : '') +
    '</b>' +
    (o.st === 'closed'
      ? '<b class="pill ok">마감' + (o.score != null ? ' ' + (+o.score).toFixed(1) : '') + '</b>'
      : cf
        ? '<span class="okcf" title="신호등">' + CONF[cf] + '</span>'
        : '') +
    '<span class="sp"></span><span class="okown">' +
    pav(o.owner) +
    '<span>' +
    esc(sname(o.owner)) +
    '</span></span></div><p class="oktl">' +
    esc(o.title) +
    '</p><div class="ppprog">' +
    bar(okrProg(o)) +
    '</div><div class="okft small"><span class="' +
    (w === 'ck' ? 'warnt' : 'muted') +
    '">KR ' +
    (o.krs || []).length +
    '개 · ' +
    (lc ? '체크인 ' + md(dk(new Date(msOf(lc.at)))) : '체크인 없음') +
    (w === 'ck' ? ' · 이번 주 아직' : '') +
    '</span>' +
    (mine && !done
      ? '<span class="sp"></span><button class="btn sm" data-act="ppck" data-v="' + esc(o.id) + '">체크인</button>'
      : '') +
    '</div></div>'
  );
}
/* ── 회사·팀 OKR (트리) ── */
function treeHTML() {
  var c = curCyc();
  loadSales(c);
  var L = okrsOf(c.id),
    co = L.filter((o) => o.lv === 'co'),
    tm = L.filter((o) => o.lv === 'team'),
    me = L.filter((o) => o.lv === 'me');
  var h = cycBar();
  if (!co.length && !tm.length)
    h +=
      '<p class="muted stempty">' +
      (isAdmin()
        ? '아직 회사·팀 OKR이 없어요. 오른쪽 위 + 회사 / + 팀 으로 만들어요.'
        : '아직 회사·팀 OKR이 없어요. 관리자가 만들면 여기 보여요.') +
      '</p>';
  var kids = function (pid, lvl) {
    var out = '';
    tm.concat(me)
      .filter((o) => o.parent === pid)
      .forEach(function (o) {
        out += treeRow(o, lvl) + kids(o.id, lvl + 1);
      });
    return out;
  };
  co.forEach(function (o) {
    h += '<div class="pptree">' + treeRow(o, 0) + kids(o.id, 1) + '</div>';
  });
  var loose = tm.filter((o) => !o.parent || !okr(o.parent));
  if (loose.length) {
    h += '<p class="lbl">연결 안 된 팀 OKR</p><div class="pptree">';
    loose.forEach(function (o) {
      h += treeRow(o, 0) + kids(o.id, 1);
    });
    h += '</div>';
  }
  if (isAdmin()) {
    var lm = me.filter((o) => !o.parent || !okr(o.parent));
    if (lm.length) {
      h += '<p class="lbl">연결 안 된 개인 OKR <span class="muted">(관리자만 보여요)</span></p><div class="pptree">';
      lm.forEach(function (o) {
        h += treeRow(o, 0);
      });
      h += '</div>';
    }
  }
  return h;
}
function treeRow(o, lvl) {
  return (
    '<button class="pptrow" style="--lv:' +
    lvl +
    '" data-act="ppopen" data-v="' +
    esc(o.id) +
    '"><b class="pill">' +
    LV[o.lv] +
    (o.lv === 'team' && o.team ? ' · ' + esc(o.team) : '') +
    '</b><span class="pptt">' +
    esc(o.title) +
    '<small class="muted"> · ' +
    esc(sname(o.owner)) +
    '</small></span>' +
    bar(okrProg(o), 'sm') +
    '</button>'
  );
}

/* ── OKR 상세: KR · 체크인 기록 · 댓글·응원 · 마감 ── */
/* ── OKR 상세 (원제님 2026-12-18, 플로우처럼 한 장): 개요 · 핵심 지표 표 · 주별 추이 · 연결 프로젝트 · 체크인 기록 · 마감 · 응원 ── */
function kidsOf(o) {
  return (P.okr || []).filter((x) => x.parent === o.id);
}
function okrOverHTML(o) {
  var c = (function () {
      for (var i = -8; i <= 4; i++) {
        var x = cycShift(cycOf(today(), cfg().unit), i);
        if (x.id === o.cyc) return x;
      }
      return null;
    })(),
    par = o.parent && okr(o.parent),
    kids = kidsOf(o),
    cf = okrConf(o),
    lc = lastCk(o.id),
    kAvg = kids.length ? Math.round((kids.reduce((t, x) => t + okrProg(x), 0) / kids.length) * 100) : 0;
  var row = (k, v) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>';
  return (
    '<div class="ocard okov"><div class="ohd"><b class="pill">' +
    LV[o.lv] +
    (o.lv === 'team' && o.team ? ' · ' + esc(o.team) : '') +
    '</b>' +
    (o.st === 'closed'
      ? '<b class="pill ok">마감' + (o.score != null ? ' ' + (+o.score).toFixed(1) : '') + '</b>'
      : cf
        ? '<span class="okcf">' + CONF[cf] + '</span>'
        : '') +
    '</div><h3 class="okh">' +
    esc(o.title) +
    '</h3><div class="ppprog okbig">' +
    bar(okrProg(o)) +
    '</div><dl class="okdl">' +
    row('기간', esc(c ? c.n + ' · ' + md(c.from) + ' ~ ' + md(c.to) : cycName(o.cyc))) +
    row('담당', '<span class="okown">' + pav(o.owner) + '<span>' + esc(sname(o.owner)) + '</span></span>') +
    row('마지막 체크인', lc ? md(lc.wk) + ' 주' : '없음') +
    ((o.pp || []).length
      ? row(
          '참여자 ' + o.pp.length,
          '<span class="okpps">' +
            o.pp.map((e) => '<span class="okown">' + pav(e) + '<span>' + esc(sname(e)) + '</span></span>').join('') +
            '</span>',
        )
      : '') +
    (par
      ? row(
          '상위 목표',
          '<button class="oklink" data-act="ppopen" data-v="' +
            esc(par.id) +
            '">' +
            esc(par.title) +
            ' · ' +
            Math.round(okrProg(par) * 100) +
            '%</button>',
        )
      : '') +
    (kids.length ? row('하위 목표', kids.length + '개 · 평균 ' + kAvg + '%') : '') +
    '</dl>' +
    (kids.length ? '<div class="okkids">' + kids.map((x) => treeRow(x, 0)).join('') + '</div>' : '') +
    '</div>'
  );
}
/* 핵심 지표 표: KR · 목표 · 실적 · 달성률 · 신호 */
function krTblHTML(o) {
  var L = o.krs || [];
  if (!L.length) return '<p class="small muted">핵심 결과(KR)가 없어요.</p>';
  return (
    '<div class="oktw"><table class="oktbl"><thead><tr><th>핵심 결과</th><th class="r">목표</th><th class="r">실적</th><th class="r">달성률</th><th>신호</th></tr></thead><tbody>' +
    L.map(function (kr) {
      var p = Math.round(krProg(o, kr) * 100);
      return (
        '<tr><td><span class="krt">' +
        esc(kr.t) +
        '</span>' +
        (kr.k !== 'done'
          ? '<small class="muted">시작 ' + fmtV(kr, kr.s) + (kr.auto ? ' · BOARD 자동' : '') + '</small>'
          : '') +
        '</td><td class="r">' +
        (kr.k === 'done' ? '완료' : fmtV(kr, kr.g)) +
        '</td><td class="r"><b>' +
        fmtV(kr, krVal(o, kr)) +
        '</b></td><td class="r">' +
        p +
        '%</td><td class="c">' +
        (kr.conf ? CONF[kr.conf] : '<span class="muted">-</span>') +
        '</td></tr>'
      );
    }).join('') +
    '</tbody></table></div>'
  );
}
/* 주별 추이: 체크인 값(주마다 마지막 것)을 잇고, 목표는 점선 · 한 번에 KR 하나 */
function trendHTML(o) {
  var L = (o.krs || []).filter((k) => k.k !== 'done');
  if (!L.length) return '';
  var kr = L.filter((k) => k.id === P.dkr)[0] || L[0],
    wk = {};
  (P.dck || []).forEach(function (c) {
    var x = (c.vals || []).filter((v) => v.kr === kr.id)[0];
    if (!x) return;
    if (!wk[c.wk] || msOf(c.at) > wk[c.wk].at) wk[c.wk] = { v: +x.v || 0, at: msOf(c.at), conf: x.conf };
  });
  var pts = Object.keys(wk)
    .sort()
    .map((k) => ({ k: k, v: wk[k].v }));
  var h =
    '<section><p class="lbl">주별 추이</p>' +
    (L.length > 1
      ? '<div class="ppchips">' +
        L.map(
          (k) =>
            '<button class="chip" data-act="ppdkr" data-v="' +
            esc(k.id) +
            '" aria-pressed="' +
            (k.id === kr.id) +
            '">' +
            esc(k.t.length > 14 ? k.t.slice(0, 14) + '…' : k.t) +
            '</button>',
        ).join('') +
        '</div>'
      : '');
  if (!pts.length) return h + '<p class="small muted">체크인을 하면 주마다 값이 쌓여 그래프가 그려져요.</p></section>';
  var W = narrow() ? 330 : 600,
    H = 170,
    pl = 8,
    pr = 56,
    pt = 14,
    pb = 26,
    g = +kr.g || 0,
    s = +kr.s || 0,
    vs = pts.map((p) => p.v).concat([g, s]),
    lo = Math.min.apply(null, vs),
    hi = Math.max.apply(null, vs);
  if (hi === lo) hi = lo + 1;
  var pad = (hi - lo) * 0.08;
  lo -= pad;
  hi += pad;
  var X = (i) => pl + (pts.length === 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (pts.length - 1)),
    Y = (v) => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb),
    fv = (v) => fmtV(kr, v),
    last = pts[pts.length - 1];
  var svg =
    '<svg class="oktr" viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" width="' +
    W +
    '" height="' +
    H +
    '" role="img" aria-label="' +
    esc(kr.t) +
    ' 주별 추이"><line class="ax" x1="' +
    pl +
    '" x2="' +
    (W - pr) +
    '" y1="' +
    (H - pb) +
    '" y2="' +
    (H - pb) +
    '"/><line class="gl" x1="' +
    pl +
    '" x2="' +
    (W - pr) +
    '" y1="' +
    Y(g) +
    '" y2="' +
    Y(g) +
    '"/><text class="gt" x="' +
    (W - pr + 4) +
    '" y="' +
    (Y(g) + 4) +
    '">목표 ' +
    esc(fv(g)) +
    '</text>' +
    (pts.length > 1
      ? '<polyline points="' + pts.map((p, i) => X(i).toFixed(1) + ',' + Y(p.v).toFixed(1)).join(' ') + '"/>'
      : '') +
    pts
      .map(
        (p, i) =>
          '<g><circle class="hit" cx="' +
          X(i) +
          '" cy="' +
          Y(p.v) +
          '" r="14"/><circle class="pt" cx="' +
          X(i) +
          '" cy="' +
          Y(p.v) +
          '" r="4.5"/><title>' +
          md(p.k) +
          ' 주 · ' +
          esc(fv(p.v)) +
          '</title></g>',
      )
      .join('') +
    '<text class="lv" x="' +
    (X(pts.length - 1) + 8) +
    '" y="' +
    (Y(last.v) - 8) +
    '">' +
    esc(fv(last.v)) +
    '</text>' +
    pts
      .map((p, i) =>
        pts.length <= 6 || i === 0 || i === pts.length - 1 || i % Math.ceil(pts.length / 5) === 0
          ? '<text class="xl" x="' +
            X(i) +
            '" y="' +
            (H - 8) +
            '" text-anchor="' +
            (i === 0 && pts.length > 1 ? 'start' : 'middle') +
            '">' +
            mdS(p.k) +
            '</text>'
          : '',
      )
      .join('') +
    '</svg>';
  return h + '<div class="oktrw">' + svg + '</div></section>';
}
/* ── 연결된 프로젝트·업무 + 자동 주간 보고 (원제님 2026-12-18, 숫자만 · AI 없음) ──
   KR.pj 로 연결한 프로젝트의 업무를 상세를 여는 동안만 구독 (P.dtk{cid:[업무]}, 참여하지 않은 프로젝트는 규칙이 막아 비어 있어요) */
var TKN = { req: '요청', prog: '진행', fb: '피드백', done: '완료', hold: '보류' };
function linkPj(o) {
  var seen = {};
  return (o.krs || [])
    .map((k) => k.pj)
    .filter((id) => id && !seen[id] && (seen[id] = 1) && S.channels.some((c) => c.id === id))
    .map((id) => S.channels.filter((c) => c.id === id)[0]);
}
function tkRow(t) {
  var st = stOf(t),
    late = t.due && st !== 'done' && t.due < today();
  return (
    '<button class="lkrow pjrow' +
    (st === 'done' ? ' pjd' : '') +
    '" data-act="gotask" data-v="' +
    esc(t.cid + '/' + t.id) +
    '"><span class="pjtx"><b>' +
    (t.no ? '<small class="tkno">#' + t.no + '</small>' : '') +
    esc(t.title || '') +
    '</b><small class="muted">' +
    [
      '<span class="st st-' + st + '">' + TKN[st] + '</span>',
      t.due ? (late ? '<span class="late">지남 ' + md(t.due) + '</span>' : '~' + md(t.due)) : '',
      esc((t.who || []).map(sname).join(', ')),
    ]
      .filter(Boolean)
      .join(' · ') +
    '</small></span></button>'
  );
}
function linkHTML(o) {
  var L = linkPj(o);
  if (!L.length) return '';
  var w0 = wkOf(today()),
    w1 = addD(w0, 6);
  return (
    '<section><p class="lbl">연결된 프로젝트·업무</p>' +
    L.map(function (c) {
      var T = (P.dtk || {})[c.id];
      if (!T)
        return (
          '<div class="ocard oklk"><div class="ohd"><b>▦ ' +
          esc(c.name) +
          '</b><span class="sp"></span><button class="btn sm ghost" data-act="ppproj" data-v="' +
          esc(c.id) +
          '">열기</button></div><p class="small muted" style="margin:0">' +
          ((c.mem || []).indexOf(S.email) >= 0 ? '불러오는 중…' : '참여하지 않은 프로젝트라 업무는 안 보여요.') +
          '</p></div>'
        );
      var d = T.filter((t) => stOf(t) === 'done').length,
        wk = T.filter((t) => stOf(t) !== 'done' && t.due && t.due <= w1).sort((a, b) => a.due.localeCompare(b.due));
      return (
        '<div class="ocard oklk"><div class="ohd"><b>▦ ' +
        esc(c.name) +
        '</b><span class="sp"></span><button class="btn sm ghost" data-act="ppproj" data-v="' +
        esc(c.id) +
        '">열기</button></div><div class="ppprog">' +
        bar(T.length ? d / T.length : 0) +
        '<small class="muted">업무 ' +
        d +
        '/' +
        T.length +
        '</small></div>' +
        (wk.length
          ? '<p class="small muted okmn">이번 주까지 마감 · 지난 것 포함 ' +
            wk.length +
            '</p>' +
            wk.slice(0, 8).map(tkRow).join('')
          : '<p class="small muted okmn">이번 주까지 마감인 업무가 없어요.</p>') +
        '</div>'
      );
    }).join('') +
    '</section>'
  );
}
/* 주간 보고: 체크인한 주마다 자동 · KR 지난 체크인 → 이번 값(▲▼) · 연결 업무(전주 완료·금주 진행·차주 예정) · 담당자별 · 막힌 점·메모
   업무 칸은 지금 업무 상태로 계산해요(예전 주의 그때 상태는 남지 않아요) */
function reportHTML(o) {
  var byWk = {};
  (P.dck || []).forEach(function (c) {
    if (!byWk[c.wk] || msOf(c.at) > msOf(byWk[c.wk].at)) byWk[c.wk] = c;
  });
  var W = Object.keys(byWk).sort().reverse();
  if (!W.length) return '';
  var T = [];
  linkPj(o).forEach((c) => ((P.dtk || {})[c.id] || []).forEach((t) => T.push(t)));
  var h = '<section><p class="lbl">주간 보고 <span class="muted">· 체크인하면 자동으로 만들어져요</span></p>';
  W.slice(0, 8).forEach(function (wk, i) {
    var ck = byWk[wk],
      prev = byWk[W[i + 1]],
      nx = addD(wk, 7),
      pw = addD(wk, -7);
    var krs = (o.krs || [])
      .map(function (kr) {
        var x = (ck.vals || []).filter((v) => v.kr === kr.id)[0];
        if (!x) return '';
        var y = prev && (prev.vals || []).filter((v) => v.kr === kr.id)[0],
          dv = y && kr.k !== 'done' ? (+x.v || 0) - (+y.v || 0) : null;
        return (
          '<tr><td>' +
          (x.conf ? CONF[x.conf] + ' ' : '') +
          esc(kr.t) +
          '</td><td class="r muted">' +
          (y ? fmtV(kr, y.v) : '-') +
          '</td><td class="r"><b>' +
          fmtV(kr, x.v) +
          '</b></td><td class="r ' +
          (dv > 0 ? 'up' : dv < 0 ? 'down' : 'muted') +
          '">' +
          (dv == null ? '' : dv > 0 ? '▲ ' + fmtV(kr, dv) : dv < 0 ? '▼ ' + fmtV(kr, -dv) : '-') +
          '</td></tr>'
        );
      })
      .join('');
    var dIn = (t, a, b) => {
        var k = t.doneAt ? dk(new Date(msOf(t.doneAt))) : '';
        return stOf(t) === 'done' && k >= a && k < b;
      },
      done = T.filter((t) => dIn(t, pw, wk)),
      prog = T.filter((t) => stOf(t) === 'prog' || stOf(t) === 'fb' || dIn(t, wk, nx)),
      next = T.filter(
        (t) =>
          stOf(t) !== 'done' &&
          ((t.start && t.start >= nx && t.start < addD(nx, 7)) || (t.due && t.due >= nx && t.due < addD(nx, 7))),
      ),
      ppl = {};
    T.forEach(function (t) {
      var s = stOf(t),
        k = s === 'done' ? 0 : s === 'prog' || s === 'fb' ? 1 : 2;
      (t.who || []).forEach((e) => ((ppl[e] = ppl[e] || [0, 0, 0])[k] += 1));
    });
    var col = (nm, L) =>
      '<div><b>' +
      nm +
      ' ' +
      L.length +
      '</b>' +
      (L.length ? L.slice(0, 6).map(tkRow).join('') : '<p class="small muted">없음</p>') +
      '</div>';
    h +=
      '<details class="okrep"' +
      (i === 0 ? ' open' : '') +
      '><summary>' +
      md(wk) +
      ' 주' +
      (ck.block ? ' <span class="warnt small">· 장애 요인 있음</span>' : '') +
      '</summary><div class="okrepb">' +
      (krs
        ? '<div class="oktw"><table class="oktbl"><thead><tr><th>핵심 결과</th><th class="r">지난 체크인</th><th class="r">이번</th><th class="r">변화</th></tr></thead><tbody>' +
          krs +
          '</tbody></table></div>'
        : '') +
      (T.length
        ? '<div class="okcols">' +
          col('전주 완료', done) +
          col('금주 진행', prog) +
          col('차주 예정', next) +
          '</div><p class="small muted okmn">담당자별 (지금) · 완료 · 진행 · 대기</p><div class="okppl">' +
          Object.keys(ppl)
            .sort((a, b) => sname(a).localeCompare(sname(b), 'ko'))
            .map(
              (e) =>
                '<span>' +
                pav(e) +
                esc(sname(e)) +
                ' <b>' +
                ppl[e][0] +
                '</b> · ' +
                ppl[e][1] +
                ' · <span class="muted">' +
                ppl[e][2] +
                '</span></span>',
            )
            .join('') +
          '</div>'
        : '') +
      (ck.block ? '<p class="small warnt">장애 요인: ' + esc(ck.block) + '</p>' : '') +
      (ck.note ? '<p class="small">메모: ' + esc(ck.note) + '</p>' : '') +
      '</div></details>';
  });
  return h + '</section>';
}
/* ── 기록 (원제님 2026-12-18): 만듦 · 고침(KR 목표·제목·참여자…) · 체크인 · 마감·다시 열기 — 시간순 ── */
var LOGT = { new: '생성', edit: '수정됨', close: '마감', reopen: '다시 열기', ck: '체크인' };
function okrLog(id, t, text) {
  dcol('okr/' + id + '/log')
    .add({ uid: S.u.uid, t: t, text: String(text).slice(0, 300), at: FV.serverTimestamp() })
    .catch(noop);
}
/* 고친 것 한 줄로: 제목 · 상위 목표 · 참여자 · KR 더함·뺌·목표·시작·이름 */
function okrDiff(a, b) {
  var out = [];
  if (a.title !== b.title) out.push('목표 이름 → ' + b.title);
  if ((a.parent || '') !== (b.parent || '')) out.push('상위 목표 ' + (b.parent ? '연결' : '해제'));
  if (a.owner !== b.owner) out.push('담당 → ' + sname(b.owner));
  var pa = a.pp || [],
    pb = b.pp || [],
    pin = pb.filter((e) => pa.indexOf(e) < 0),
    pout = pa.filter((e) => pb.indexOf(e) < 0);
  if (pin.length) out.push('참여자 +' + pin.map(sname).join(', '));
  if (pout.length) out.push('참여자 −' + pout.map(sname).join(', '));
  var ka = {};
  (a.krs || []).forEach((k) => (ka[k.id] = k));
  (b.krs || []).forEach(function (k) {
    var x = ka[k.id];
    delete ka[k.id];
    if (!x) return out.push('KR 추가: ' + k.t);
    if (x.t !== k.t) out.push('KR 이름 ' + x.t + ' → ' + k.t);
    if (k.k !== 'done' && +x.g !== +k.g) out.push(k.t + ' 목표 ' + fmtV(k, x.g) + ' → ' + fmtV(k, k.g));
    if (k.k !== 'done' && +x.s !== +k.s) out.push(k.t + ' 시작 ' + fmtV(k, x.s) + ' → ' + fmtV(k, k.s));
    if ((x.pj || '') !== (k.pj || '')) out.push(k.t + ' 프로젝트 ' + (k.pj ? '연결' : '해제'));
  });
  Object.keys(ka).forEach((id) => out.push('KR 삭제: ' + ka[id].t));
  return out.join(' · ');
}
function logHTML(o) {
  var L = (P.dlog || []).map((x) => ({ at: msOf(x.at), t: x.t, who: nameOf(x.uid), text: x.text }));
  if (!L.some((x) => x.t === 'new') && o.at) L.push({ at: msOf(o.at), t: 'new', who: '', text: 'OKR 을 만들었어요' });
  (P.dck || []).forEach(function (c) {
    L.push({
      at: msOf(c.at),
      t: 'ck',
      who: sname(c.owner),
      text:
        md(c.wk) +
        ' 주 · ' +
        (c.vals || [])
          .map(function (x) {
            var kr = (o.krs || []).filter((k) => k.id === x.kr)[0];
            return kr ? kr.t + ' ' + fmtV(kr, x.v) : '';
          })
          .filter(Boolean)
          .join(' · '),
    });
  });
  L.sort((a, b) => b.at - a.at);
  if (!L.length) return '';
  var more = P.dlogAll ? L.length : 10;
  return (
    '<section><p class="lbl">기록 ' +
    L.length +
    '</p><div class="oklog">' +
    L.slice(0, more)
      .map(
        (x) =>
          '<div class="okli"><b class="pill' +
          (x.t === 'ck' ? ' info' : x.t === 'close' ? ' ok' : '') +
          '">' +
          LOGT[x.t] +
          '</b><span class="oklt">' +
          esc(x.text || '') +
          '</span><small class="muted">' +
          (x.who ? esc(x.who) + ' · ' : '') +
          (x.at ? md(dk(new Date(x.at))) : '') +
          '</small></div>',
      )
      .join('') +
    '</div>' +
    (L.length > more
      ? '<button class="btn sm ghost" data-act="pplogall">' + (L.length - more) + '개 더 보기</button>'
      : '') +
    '</section>'
  );
}
function okrDetailHTML(o) {
  if (P.dId !== o.id + '|' + S.email) listenDetail(o);
  var ed = canEdit(o),
    cur = o.cyc === cycOf(today(), cfg().unit).id,
    lc0 = lastCk(o.id),
    h =
      '<div class="row"><button class="btn sm ghost" data-act="ppclose">' +
      ic('back') +
      ' 목록</button><span class="sp"></span>' +
      (o.owner === S.email && on('ck') && o.st !== 'closed' && cur
        ? '<button class="btn sm' +
          (lc0 && lc0.wk === wkOf(today()) ? ' ghost' : '') +
          '" data-act="ppck" data-v="' +
          esc(o.id) +
          '">체크인</button>'
        : '') +
      (ed && o.st !== 'closed'
        ? '<button class="btn sm ghost" data-act="ppokred" data-v="' + esc(o.id) + '">' + ic('edit') + ' 수정</button>'
        : '') +
      '</div>';
  h += okrOverHTML(o) + '<section><p class="lbl">핵심 지표</p>' + krTblHTML(o) + '</section>' + trendHTML(o);
  h += linkHTML(o) + reportHTML(o);
  h += logHTML(o);
  /* 체크인 기록 */
  var L = P.dck || [];
  h += '<section><p class="lbl">체크인 기록 ' + L.length + '</p>';
  if (!L.length) h += '<p class="small muted">아직 체크인이 없어요.</p>';
  L.slice(0, 20).forEach(function (c) {
    h +=
      '<div class="ppckh"><b>' +
      md(c.wk) +
      ' 주</b><span class="small muted">' +
      esc(sname(c.owner)) +
      '</span><div class="small">' +
      (c.vals || [])
        .map(function (x) {
          var kr = (o.krs || []).filter((k) => k.id === x.kr)[0];
          return kr ? (x.conf ? CONF[x.conf] + ' ' : '') + esc(kr.t) + ' ' + fmtV(kr, x.v) : '';
        })
        .filter(Boolean)
        .join(' · ') +
      '</div>' +
      (c.note ? '<p>' + esc(c.note) + '</p>' : '') +
      (c.block ? '<p class="warnt small">장애 요인: ' + esc(c.block) + '</p>' : '') +
      '</div>';
  });
  h += '</section>';
  /* 마감 */
  if (o.st === 'closed')
    h +=
      '<section><p class="lbl">마감 · 점수 ' +
      (o.score != null ? (+o.score).toFixed(1) : '-') +
      '</p>' +
      (o.retro
        ? ['good', 'bad', 'next']
            .map(function (k) {
              return o.retro[k]
                ? '<p class="small"><b>' +
                    { good: '잘된 점', bad: '아쉬운 점', next: '다음엔' }[k] +
                    '</b> ' +
                    esc(o.retro[k]) +
                    '</p>'
                : '';
            })
            .join('')
        : '') +
      (isAdmin()
        ? '<button class="btn sm ghost" data-act="ppreopen" data-v="' + esc(o.id) + '">다시 열기</button>'
        : '') +
      '</section>';
  else if (ed)
    h +=
      '<details class="ppclosebox"><summary>마감하기 (점수 · 회고)</summary><div class="ppform">' +
      '<label>점수 (0~1.0, 비우면 진척률) <input class="inp" id="pp-score" type="number" min="0" max="1" step="0.1" placeholder="' +
      okrProg(o).toFixed(1) +
      '"></label><label>잘된 점 <textarea class="inp" id="pp-rg" maxlength="500"></textarea></label><label>아쉬운 점 <textarea class="inp" id="pp-rb" maxlength="500"></textarea></label><label>다음엔 <textarea class="inp" id="pp-rn" maxlength="500"></textarea></label>' +
      '<button class="btn" data-act="ppdone" data-v="' +
      esc(o.id) +
      '">마감</button></div></details>';
  /* 댓글·응원 */
  var C = P.dcm || [],
    cheers = C.filter((x) => x.emo),
    mine = cheers.filter((x) => x.uid === S.u.uid)[0];
  h +=
    '<section><p class="lbl">댓글</p><div class="row"><button class="btn sm' +
    (mine ? '' : ' ghost') +
    '" data-act="ppcheer" data-v="' +
    esc(o.id) +
    '" aria-pressed="' +
    !!mine +
    '">👏 ' +
    cheers.length +
    '</button><span class="small muted">' +
    cheers
      .slice(0, 5)
      .map((x) => esc(nameOf(x.uid)))
      .join(', ') +
    '</span></div>';
  C.filter((x) => !x.emo).forEach(function (x) {
    h +=
      '<div class="ppcm"><b>' +
      esc(nameOf(x.uid)) +
      '</b> <span>' +
      esc(x.text) +
      '</span>' +
      (x.uid === S.u.uid || isAdmin()
        ? ' <button class="btn sm ghost" data-act="ppcmdel" data-v="' + esc(o.id + '|' + x.id) + '">삭제</button>'
        : '') +
      '</div>';
  });
  h +=
    '<div class="row"><input class="inp" id="pp-cm" maxlength="300" placeholder="댓글 남기기"><button class="btn sm" data-act="ppcm" data-v="' +
    esc(o.id) +
    '">남기기</button></div></section>';
  if (ed && o.st !== 'closed')
    h +=
      '<div class="row"><span class="sp"></span><button class="btn sm ghost danger" data-act="ppokrdel" data-v="' +
      esc(o.id) +
      '">' +
      (P.del === o.id ? '삭제 확인' : 'OKR 삭제') +
      '</button></div>';
  return h;
}
function listenDetail(o) {
  stopDetail();
  P.dId = o.id + '|' + S.email; /* 계정을 바꾸면 다시 구독 */
  P.dck = null;
  P.dcm = null;
  P.dtk = {};
  linkPj(o).forEach(function (c) {
    if ((c.mem || []).indexOf(S.email) < 0) return;
    listen(
      'ppd:pj:' + c.id,
      db.collection('channels').doc(c.id).collection('tasks'),
      function (s) {
        P.dtk[c.id] = s.docs.map(function (x) {
          var t = x.data();
          t.id = x.id;
          t.cid = c.id;
          return t;
        });
        soon();
      },
      noop,
    );
  });
  var q = dcol('okrck').where('okr', '==', o.id);
  q =
    o.vis === 'all'
      ? q.where('vis', '==', 'all')
      : isAdmin()
        ? q
        : o.owner === S.email
          ? q.where('owner', '==', S.email)
          : q.where('pp', 'array-contains', S.email);
  P.dlog = null;
  P.dlogAll = false;
  listen(
    'ppd:log',
    dcol('okr/' + o.id + '/log'),
    function (s) {
      P.dlog = snap(s);
      soon();
    },
    noop,
  );
  listen(
    'ppd:ck',
    q,
    function (s) {
      P.dck = snap(s).sort((a, b) => msOf(b.at) - msOf(a.at));
      soon();
    },
    noop,
  );
  listen(
    'ppd:cm',
    dcol('okr/' + o.id + '/cm'),
    function (s) {
      P.dcm = snap(s).sort((a, b) => msOf(a.at) - msOf(b.at));
      soon();
    },
    noop,
  );
}

/* ── OKR 만들기·고치기 ── */
function newKr() {
  return { id: Math.random().toString(36).slice(2, 8), t: '', k: 'num', s: 0, g: 0, c: 0, conf: '', auto: '' };
}
function okrFormHTML() {
  var f = P.f,
    adm = isAdmin(),
    c = curCyc(),
    parents = okrsOf(f.cyc || c.id).filter((o) => o.id !== f.id && (o.lv === 'co' || o.lv === 'team'));
  var h = '<div class="ppform">';
  if (adm)
    h +=
      '<label>단계 <select class="inp" id="pf-lv">' +
      ['co', 'team', 'me']
        .map(
          (k) =>
            '<option value="' +
            k +
            '"' +
            (f.lv === k ? ' selected' : '') +
            '>' +
            (k === 'me' ? '나의' : LV[k]) +
            ' OKR</option>',
        )
        .join('') +
      '</select></label>';
  if (f.lv === 'team')
    h +=
      '<label>팀 <input class="inp" id="pf-team" list="pf-teams" maxlength="20" value="' +
      esc(f.team || '') +
      '"><datalist id="pf-teams">' +
      teams()
        .map((t) => '<option value="' + esc(t) + '">')
        .join('') +
      '</datalist></label>';
  if (adm)
    h +=
      '<label>담당 <select class="inp" id="pf-owner">' +
      staffList()
        .map(
          (e) =>
            '<option value="' + esc(e) + '"' + (f.owner === e ? ' selected' : '') + '>' + esc(sname(e)) + '</option>',
        )
        .join('') +
      '</select></label>';
  h +=
    '<label>목표 (O) <input class="inp" id="pf-title" maxlength="120" value="' +
    esc(f.title || '') +
    '" placeholder="예) 단골이 늘어나는 매장"></label>';
  if (f.lv !== 'co')
    h +=
      '<label>상위 목표 연결 <select class="inp" id="pf-parent"><option value="">연결 안 함</option>' +
      parents
        .map(
          (o) =>
            '<option value="' +
            esc(o.id) +
            '"' +
            (f.parent === o.id ? ' selected' : '') +
            '>' +
            LV[o.lv] +
            ' · ' +
            esc(o.title) +
            '</option>',
        )
        .join('') +
      '</select></label>';
  /* 참여자: 같이 보는 사람 (개인 OKR 도 보여요 · 고치기·체크인은 담당만) */
  var pp = f.pp || [],
    own = adm ? f.owner || S.email : S.email;
  h +=
    '<p class="lbl">참여자 <span class="muted">· 함께 확인하고 댓글을 남겨요 (수정·체크인은 담당만)</span></p><div class="chips okpp">' +
    staffList()
      .filter((e) => e !== own)
      .map(
        (e) =>
          '<button class="chip" data-act="pppp" data-v="' +
          esc(e) +
          '" aria-pressed="' +
          (pp.indexOf(e) >= 0) +
          '">' +
          esc(sname(e)) +
          '</button>',
      )
      .join('') +
    '</div>';
  h += '<p class="lbl">핵심 결과 (KR)</p>';
  (f.krs || []).forEach(function (kr, i) {
    h +=
      '<div class="ppkrf" data-i="' +
      i +
      '"><input class="inp kt" maxlength="100" placeholder="예) 재방문 고객 비율" value="' +
      esc(kr.t) +
      '"><div class="row"><select class="inp kk" aria-label="종류">' +
      Object.keys(KK)
        .map((k) => '<option value="' + k + '"' + (kr.k === k ? ' selected' : '') + '>' + KK[k] + '</option>')
        .join('') +
      '</select>' +
      (kr.k === 'done'
        ? ''
        : '<input class="inp ks" type="number" aria-label="시작값" placeholder="시작" value="' +
          esc(kr.s) +
          '"><span>→</span><input class="inp kg" type="number" aria-label="목표값" placeholder="목표" value="' +
          esc(kr.g) +
          '">') +
      '<button class="btn sm ghost" data-act="ppkrdel" data-v="' +
      i +
      '" aria-label="KR 삭제">' +
      ic('x') +
      '</button></div>' +
      (kr.k === 'done'
        ? ''
        : '<label class="small">값 가져오기 <select class="inp ka">' +
          Object.keys(AUTO)
            .map(
              (k) =>
                '<option value="' + k + '"' + ((kr.auto || '') === k ? ' selected' : '') + '>' + AUTO[k] + '</option>',
            )
            .join('') +
          '</select></label>') +
      '<label class="small">프로젝트 연결 <select class="inp kp"><option value="">없음</option>' +
      S.channels
        .filter((x) => x.kind === 'proj' && !x.done && (x.mem || []).indexOf(S.email) >= 0)
        .map(
          (x) =>
            '<option value="' +
            esc(x.id) +
            '"' +
            (kr.pj === x.id ? ' selected' : '') +
            '>▦ ' +
            esc(x.name) +
            '</option>',
        )
        .join('') +
      '</select></label></div>';
  });
  if ((f.krs || []).length < 6)
    h += '<button class="btn sm ghost" data-act="ppkradd">' + ic('plus') + ' KR 추가</button>';
  h +=
    '<div class="row"><button class="btn ghost" data-act="ppfcancel">취소</button><span class="sp"></span><button class="btn" data-act="ppokrsave">저장</button></div></div>';
  return h;
}
/* 입력칸 값을 P.f 로 (다시 그리기 전에) */
function readForm() {
  var f = P.f;
  if (!f) return;
  var g = (id) => document.getElementById(id);
  if (g('pf-lv')) f.lv = g('pf-lv').value;
  if (g('pf-team')) f.team = g('pf-team').value.trim();
  if (g('pf-owner')) f.owner = g('pf-owner').value;
  if (g('pf-title')) f.title = g('pf-title').value;
  if (g('pf-parent')) f.parent = g('pf-parent').value;
  document.querySelectorAll('.ppkrf').forEach(function (el) {
    var kr = f.krs[+el.getAttribute('data-i')];
    if (!kr) return;
    var q = (c) => el.querySelector('.' + c);
    kr.t = q('kt').value;
    kr.k = q('kk').value;
    if (q('ks')) kr.s = q('ks').value === '' ? 0 : +q('ks').value;
    if (q('kg')) kr.g = q('kg').value === '' ? 0 : +q('kg').value;
    kr.auto = q('ka') ? q('ka').value : '';
    kr.pj = q('kp') ? q('kp').value : '';
  });
}
function okrSave() {
  readForm();
  var f = P.f,
    adm = isAdmin();
  var title = String(f.title || '').trim();
  if (!title) return toast('목표를 입력해 주세요.');
  var krs = (f.krs || [])
    .filter((k) => String(k.t || '').trim())
    .map(function (k) {
      var o = {
        id: k.id,
        t: String(k.t).trim().slice(0, 100),
        k: KK[k.k] ? k.k : 'num',
        s: +k.s || 0,
        g: +k.g || 0,
        c: k.c == null || k.c === '' ? +k.s || 0 : k.c,
        conf: k.conf || '',
        auto: k.k === 'done' ? '' : k.auto || '',
        pj: k.pj || '',
      };
      if (o.k === 'done') o.c = !!k.c && k.c !== 0;
      return o;
    });
  if (!krs.length) return toast('핵심 결과(KR)를 하나 이상 입력해 주세요.');
  if (!adm) f.lv = 'me';
  if (f.lv === 'team' && !f.team) return toast('팀 이름을 입력해 주세요.');
  var d = {
    lv: f.lv,
    team: f.lv === 'team' ? f.team : '',
    owner: adm ? f.owner || S.email : S.email,
    vis: f.lv === 'me' ? 'me' : 'all',
    cyc: f.cyc,
    title: title.slice(0, 120),
    parent: f.lv === 'co' ? '' : f.parent || '',
    krs: krs,
  };
  d.pp = (f.pp || []).filter((e) => e !== d.owner).slice(0, 20);
  if (held('okr')) return;
  var old = f.id && okr(f.id),
    nref = f.id ? dref('okr/' + f.id) : dcol('okr').doc();
  var p = f.id ? nref.update(d) : nref.set(Object.assign(d, { st: 'on', by: S.u.uid, at: FV.serverTimestamp() }));
  hold('okr', p).then(function () {
    var why = old ? okrDiff(old, d) : 'OKR 을 만들었어요';
    if (why) okrLog(nref.id, old ? 'edit' : 'new', why);
    toast('저장했어요');
    P.f = null;
    render();
  }, fail);
}

/* ── 체크인 ── */
function ckFormHTML() {
  var o = okr(P.ckf);
  if (!o) return '';
  var h = '<div class="ppform"><p><b>' + esc(o.title) + '</b></p>';
  (o.krs || []).forEach(function (kr) {
    h +=
      '<div class="ppckf" data-kr="' +
      esc(kr.id) +
      '"><span class="ppkt">' +
      esc(kr.t) +
      '</span><div class="row">' +
      (kr.auto
        ? '<span class="small muted">자동 ' + fmtV(kr, krVal(o, kr)) + '</span>'
        : kr.k === 'done'
          ? '<label class="row small"><input type="checkbox" class="cv"' + (kr.c ? ' checked' : '') + '> 완료</label>'
          : '<input class="inp cv" type="number" aria-label="지금 값" value="' +
            esc(kr.c) +
            '"><span class="small muted">/ ' +
            fmtV(kr, kr.g) +
            '</span>') +
      '<span class="sp"></span>' +
      ['g', 'y', 'r']
        .map(
          (c) =>
            '<button class="btn sm ghost ppconf" data-act="ppconf" data-v="' +
            c +
            '" aria-pressed="' +
            ((kr.conf || 'g') === c) +
            '" aria-label="자신감 ' +
            { g: '높음', y: '보통', r: '낮음' }[c] +
            '">' +
            CONF[c] +
            '</button>',
        )
        .join('') +
      '</div></div>';
  });
  h +=
    '<label>이번 주 요약 <textarea class="inp" id="ck-note" maxlength="500" placeholder="무엇을 했고, 다음 주엔 무엇을 할지"></textarea></label>' +
    '<label>장애 요인 (선택) <input class="inp" id="ck-block" maxlength="200" placeholder="도움이 필요한 것"></label>' +
    '<div class="row"><button class="btn ghost" data-act="ppfcancel">취소</button><span class="sp"></span><button class="btn" data-act="ppcksave" data-v="' +
    esc(o.id) +
    '">체크인 저장</button></div></div>';
  return h;
}
function ckSave(id) {
  var o = okr(id);
  if (!o || held('okrck')) return;
  var vals = [],
    krs = (o.krs || []).map(function (kr) {
      var el = document.querySelector('.ppckf[data-kr="' + kr.id + '"]');
      if (!el) return kr;
      var cv = el.querySelector('.cv'),
        cf = el.querySelector('.ppconf[aria-pressed="true"]'),
        n = Object.assign({}, kr);
      if (cv) n.c = cv.type === 'checkbox' ? cv.checked : cv.value === '' ? 0 : +cv.value;
      n.conf = cf ? cf.getAttribute('data-v') : 'g';
      vals.push({ kr: kr.id, v: kr.auto ? krVal(o, kr) : n.c, conf: n.conf });
      return n;
    });
  var note = ((document.getElementById('ck-note') || {}).value || '').trim().slice(0, 500),
    block = ((document.getElementById('ck-block') || {}).value || '').trim().slice(0, 200);
  var bt = db.batch();
  bt.update(dref('okr/' + id), { krs: krs });
  bt.set(dcol('okrck').doc(), {
    okr: id,
    owner: o.owner,
    vis: o.vis,
    pp: o.pp || [],
    cyc: o.cyc,
    wk: wkOf(today()),
    vals: vals,
    note: note,
    block: block,
    by: S.u.uid,
    at: FV.serverTimestamp(),
  });
  hold('okrck', bt.commit()).then(function () {
    toast('체크인을 저장했어요');
    P.ckf = null;
    render();
  }, fail);
}
/* 체크인 현황 (관리자): 이번 주 OKR 담당자별 */
function ckBoardHTML() {
  var c = cycOf(today(), cfg().unit),
    wk = wkOf(today()),
    L = okrsOf(c.id).filter((o) => o.st !== 'closed'),
    by = {};
  L.forEach(function (o) {
    (by[o.owner] = by[o.owner] || []).push(o);
  });
  var ppl = Object.keys(by).sort((a, b) => sname(a).localeCompare(sname(b), 'ko')),
    doneN = ppl.filter((e) => by[e].every((o) => (P.ck || []).some((k) => k.okr === o.id && k.wk === wk))).length;
  var h =
    '<p class="small muted">' +
    md(wk) +
    ' 주 · ' +
    ppl.length +
    '명 중 <b>' +
    doneN +
    '명</b> 체크인 · 알림 ' +
    WD[cfg().ckDay] +
    '요일 ' +
    cfg().ckTime +
    '</p>';
  if (!ppl.length) return h + '<p class="muted stempty">이번 주기에 OKR이 있는 사람이 없어요.</p>';
  ppl.forEach(function (e) {
    var cks = (P.ck || []).filter((k) => k.wk === wk && by[e].some((o) => o.id === k.okr)),
      ok = by[e].every((o) => cks.some((k) => k.okr === o.id)),
      reds = 0,
      blocks = [];
    cks.forEach(function (k) {
      (k.vals || []).forEach((x) => x.conf === 'r' && reds++);
      if (k.block) blocks.push(k.block);
    });
    h +=
      '<div class="ocard"><div class="ohd"><b>' +
      esc(sname(e)) +
      '</b><span class="small muted">' +
      esc(roleOfEmail(e)) +
      '</span><span class="sp"></span><b class="pill ' +
      (ok ? 'ok' : 'warn') +
      '">' +
      (ok ? '했어요' : '아직') +
      '</b>' +
      (reds ? '<b class="pill bad">🔴 ' + reds + '</b>' : '') +
      '</div>' +
      by[e]
        .map(
          (o) =>
            '<button class="pptrow" data-act="ppopen" data-v="' +
            esc(o.id) +
            '"><span class="pptt">' +
            esc(o.title) +
            '</span>' +
            bar(okrProg(o), 'sm') +
            '</button>',
        )
        .join('') +
      (blocks.length ? '<p class="small warnt" style="margin:0">장애 요인: ' + esc(blocks.join(' / ')) + '</p>' : '') +
      '</div>';
  });
  return h;
}

export {
  okrFormHTML,
  ckFormHTML,
  okrDetailHTML,
  myOkrHTML,
  treeHTML,
  ckBoardHTML,
  newKr,
  readForm,
  okrSave,
  ckSave,
  okrLog,
};
