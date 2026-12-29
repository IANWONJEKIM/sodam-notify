/* 🎯 OKR (검수 3단계 2026-12-20, peopletab.js 에서 나눔): 대시보드 · 회사·팀 트리 · 상세(연결 업무·주간 보고·기록) · 만들기·고치기 · 체크인 */
import { S, isAdmin, sname, roleOfEmail } from './state.js';
import { esc, dk, today, md, WD, msOf } from './util.js';
import { pav } from './ui/common.js';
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
} from './ppcore.js';
import { on } from './feat.js';
import { okrConf, treeRow } from './ppokrdt.js';
/* ── OKR 대시보드 (원제님 2026-12-18, 플로우 OKR 처럼) ──
   숫자 4칸(전체 목표 · 평균 달성률 · 주의 목표 · 이번 주 체크인) + 목표 카드 · [전체 | 회사 | 팀 | 나의] (P.df, 기기에서만) */
var DF = [
  ['all', '전체'],
  ['co', '회사'],
  ['team', '팀'],
  ['me', '나의'],
];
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

/* ── OKR 만들기·고치기 ── */
function newKr() {
  return { id: Math.random().toString(36).slice(2, 8), t: '', k: 'num', s: 0, g: 0, c: 0, conf: '', auto: '' };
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

export { myOkrHTML, treeHTML, ckBoardHTML, newKr };
