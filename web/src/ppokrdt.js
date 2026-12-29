/* 🎯 OKR 상세 (ppokr.js 에서 나눔) — KR · 추이 · 연결된 업무 · 주간 보고 · 기록 */
import { sname, narrow, S, nameOf, isAdmin } from './state.js';
import { esc, today, md, mdS, msOf, addD, dk } from './util.js';
import {
  okrProg,
  LV,
  bar,
  P,
  lastCk,
  cycOf,
  cfg,
  CONF,
  okr,
  cycShift,
  cycName,
  krProg,
  fmtV,
  krVal,
  wkOf,
  canEdit,
  noop,
  stopDetail,
  soon,
  snap,
} from './ppcore.js';
import { pav } from './ui/common.js';
import { stOf } from './taskcore.js';
import { ic } from './ui/icons.js';
import { on } from './feat.js';
import { listen } from './listen.js';
import { dcol } from './store.js';
import { db } from './firebase.js';

/* 신호등: KR 중 가장 나쁜 것 (빨강 > 노랑 > 초록) */
function okrConf(o) {
  var c = '';
  (o.krs || []).forEach(function (kr) {
    if (kr.conf === 'r' || (kr.conf === 'y' && c !== 'r') || (kr.conf === 'g' && !c)) c = kr.conf;
  });
  return c;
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

export { okrConf, treeRow, okrDetailHTML };
