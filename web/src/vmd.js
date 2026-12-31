/* 🪟 VMD — 어느 자리가 잘 팔리는지 알고 진열에 참고 (단순하게 다시 만듦 · 원제님 2026-12-23, 계획 docs/plan-vmd-simple.md · 공식 docs/vmd-formulas.md)
   - 지시·판정 대신 근거와 생각거리: 진열 제안(todo) · 자리 분석(perf: 구역 | 브랜드 | DP 기록) · 매장 지도(vmdmap.js) · DP 요청 · DP 기록 · 설정
   - 계산은 functions/vmdrules.js (주간 알림 functions/vmdweek.js 도 같은 계산)
   - 자리 기록 = vmdday/{YYYY-MM} {d{날짜: JSON 배치}} (서버가 매일 밤, functions/vmdday.js · 앱은 읽기만)
   - dplog/{id} v4(위치 기준, 원제님 2026-12-28) = 양식·저장 vmddp.js, 모양 functions/vmdrules.js dpEvents · 아래 v1~v3 은 예전 브랜드 기준 기록(보기·고치기만)
     v3(지도) {date, brand, items[{n,b,id}], from·to = 그때 모습 사본 {fx, fl, name, bl[블록 id], lb[이름표], t 'led'|'n', h}, fromNew, out, keep(원래 자리도 둠), rs[], why, result, bf[{u,p}], af[{u,p}], reqId, by, at}
     v2(지도가 없을 때)는 from·to = {fl, z 구역, s} · v1(예전)은 zone·spot 글 — 새 v3 기록을 저장하면 vmd/place 배치도 같이(트랜잭션)
   - vmd/cfg {zones{'1F':[], '2F':[]}(지도 전 구역), ex{c[],m[],n[]}, rule{cool 자리 지키기, newd 신상 기간, daily 제안 수}} · dpreq (입고에서 넘어옴) */
import { listen, unlistenAll } from './listen.js';
import { onActs } from './acts.js';
import { pct, guessZone, dpSum } from '../../functions/vmdrules.js';
import * as P from '../../functions/vmdmaprules.js';
import { S, UN, narrow } from './state.js';
import { topCls, esc, safeUrl, toast, addD, today, md, nn } from './util.js';
import { dref, dcol } from './store.js';
import { firebase } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { play } from './motion.js';
import { needSales } from './salesdb.js';
import { startMap, mapPage, mapLeave, mapData } from './vmdmap.js';
import { newLoc, editLoc, atBlock, moveLoc, addIn, delLoc, blockLogs, blockTxt } from './vmddp.js';
import { WMIN, walkHints } from '../../functions/walkrules.js';
import { on } from './feat.js';
import { regHTML, todoBtn, leftHTML } from './vmdreg.js';
import { itemsAt, lastPhoto } from '../../functions/vmdlinkrules.js';
import { invItems, startStock } from './invdb.js';
import {
  V,
  salesFrom,
  walks,
  cfg,
  calc,
  vItems,
  brandsAll,
  walkZ,
  walkTxt,
  byDate,
  moveTxt,
  chips,
  fxSt,
  fxTxt,
  recHTML,
  hasMap,
  slim,
  brandRes,
  fail,
  RDEF,
} from './vmdcore.js';
import { formHTML, setBrand, keepF, pickPh, saveF } from './vmdform.js';
import { fixHTML, resHTML } from './vmdperf.js';
import { logHTML, reqHTML } from './vmdlog.js';
import { setHTML, saveCfg } from './vmdset.js';
var ON = false;

/* ── 날짜 ── */
function noop() {}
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
    V.logs = V.req = V.cfg = V.reg = null;
    V.snaps = {};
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
  /* 상품마다 등록한 블록 (vmdreg.js) · 판매 계산과 상관없어서 V.ver 는 그대로 */
  listen(
    'vmd:items',
    dref('vmd/items'),
    function (d) {
      V.reg = d.data() || { m: {} };
      V.rver = (V.rver || 0) + 1;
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
function loadSales() {
  needSales(salesFrom(), onSales);
}
function onSales() {
  V.ver = (V.ver || 0) + 1;
  soon();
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
function walkTips(R) {
  var W = walks();
  return W && R.hasMap ? walkHints(W, R.fx, (b) => ((R.brands[b] || {}).locs || []).length) : [];
}
/* 매장 지도 색: 판매 | 발길 */
function mapMode() {
  return on('walk') && V.mm === 'walk' ? 'walk' : 'sale';
}
function walkKey() {
  var W = walks(),
    n = W ? W.fl[mapData().fl] || 0 : 0,
    who = mapData().fl === '2F' ? '2층에 간 ' : '';
  if (!W) return '동선 기록을 불러오는 중…';
  if (!n) return '최근 90일 동안 이 층의 동선 기록이 없어요. OPS → 동선 기록에서 남겨요.';
  return (
    '% = 최근 90일 동안 ' +
    who +
    n +
    '팀 중 멈춘 팀' +
    (W.old ? ' · 이전 관찰 기록 ' + W.old + '팀 포함' : '') +
    (n < WMIN
      ? ' · ' + WMIN + '팀부터 많고 적음을 색으로 비교해요'
      : '<br>색이 진할수록 체류가 많은 구역 <span class="pgkey lv-lo"></span> 적음 <span class="pgkey lv-mid"></span> 비슷 <span class="pgkey lv-hi"></span> 많음')
  );
}
function hintList(R) {
  var sk = dismissed(),
    t = today();
  return walkTips(R)
    .concat(R.hints)
    .filter((x) => !(sk[x.k + '|' + x.key] > t))
    .slice(0, cfg().rule.daily);
}

/* ── 그리기 ── */
var MENU = [
  ['todo', 'layout', '진열 제안'],
  ['map', 'layout', '매장 지도'],
  ['req', 'box', 'DP 요청'],
  ['log', 'image', 'DP 기록'],
  ['perf', 'pin', '위치 분석'],
  ['res', 'chart', '성과 분석'],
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
      (on && (V.v === m[0] || (V.v === 'left' && m[0] === 'map')) ? ' on' : '') +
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
function top(title, extra, same) {
  return (
    '<div class="' +
    (same ? topCls(extra) : 'top') +
    '">' +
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
  if (V.logs && mapData().map) P.relabel(V.logs, mapData().map); /* 위치 이름표를 지금 블록 번호로 */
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
  if (V.v === 'left')
    return (
      top('미등록 상품', '', true) + '<div class="stwrap"><div class="stmain ord vgmain">' + leftHTML() + '</div></div>'
    );
  var R = calc(),
    title = (MENU.concat([['set', '', '설정']]).filter((m) => m[0] === V.v)[0] || MENU[0])[2],
    newBtn = '<button class="btn sm" data-act="vnew">' + ic('plus') + ' DP 기록</button>';
  if (V.v === 'req') body = reqHTML();
  else if (V.v === 'log') body = logHTML(R);
  else if (V.v === 'set') body = setHTML();
  else if (!R.ok) body = '<p class="muted stempty">매출·재고·DP 기록을 불러오는 중…</p>';
  else if (V.v === 'perf') body = fixHTML(R);
  else if (V.v === 'res') body = resHTML(R);
  else body = hintHTML(R);
  return (
    top(title, V.v === 'log' || V.v === 'todo' ? newBtn : '', true) +
    '<div class="stwrap"><div class="stmain ord">' +
    body +
    '</div></div>'
  );
}
/* 블록 → 브랜드 → 상품 (등록한 상품 + DP 기록으로 아는 만큼) */
var IA = { k: '', o: {} };
function blItems(id) {
  var k = [V.ver, V.rver, mapData().ver].join('|');
  if (IA.k !== k) IA = { k: k, o: itemsAt(V.logs || [], mapData().place, V.reg) };
  return IA.o[id] || {};
}
/* 블록에 있는 상품의 최근 진열 사진 기록 */
var PH = { k: '', f: null };
function blPhotos(id) {
  var k = String(V.ver);
  if (PH.k !== k) PH = { k: k, f: lastPhoto(V.logs || []) };
  return PH.f(blItems(id));
}
/* 블록 상세의 기록 줄 (최근 5개) · txt 가 비면 '브랜드 위치' */
function dpRows(L, txt) {
  return (
    '<div class="vdlogs">' +
    L.slice(0, 5)
      .map(
        (l) =>
          '<button class="vdlog" data-act="vopen" data-v="' +
          l.id +
          '"><b>' +
          md(l.date) +
          '</b><span>' +
          esc(txt(l) || l.brand + ' ' + moveTxt(l)) +
          '</span>' +
          ((l.af || [])[0] ? '<img src="' + safeUrl(l.af[0].u) + '" alt="" loading="lazy">' : '') +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}
/* 매장 지도·플라노그램 편집 (vmdmap.js) */
function mapView() {
  var R = calc(),
    edit = V.v === 'mapedit',
    walk = mapMode() === 'walk';
  return (
    top(
      edit ? '플라노그램 편집' : '매장 지도',
      edit ? '<button class="btn sm" data-act="vsub" data-v="set">완료</button>' : '',
      !edit,
    ) +
    mapPage(
      {
        brands: brandsAll(),
        grade: (b) => (R.ok && R.brands[b] ? R.brands[b].grade : ''),
        modes: on('walk')
          ? '<span class="vgmm">' +
            chips(
              'vmm',
              [
                ['sale', '판매'],
                ['walk', '체류'],
              ],
              mapMode(),
            ) +
            '</span>'
          : '',
        key: walk ? walkKey() : '',
        fxg: function (id) {
          if (walk) {
            var z = walkZ(id);
            return z && z.N ? { lv: z.lv, rel: Math.round(z.r * 100) + '%' } : {};
          }
          var f = R.ok && R.fx[id];
          return f ? { lv: f.lv, rel: f.enough ? pct(f.rel) : '' } : {};
        },
        /* 구역·블록 상세의 기록 줄: 판매, 발길 따로 */
        fxTxt: function (id) {
          var f = R.ok && R.fx[id];
          return [
            f ? '지금까지의 판매 기록: ' + (f.enough ? pct(f.rel) + ' · ' : '') + fxTxt(f) + ' · ' + fxSt(f)[1] : '',
            walkTxt(id),
          ].filter(Boolean);
        },
        dpTo: function (id) {
          V.f = atBlock(id);
          render();
        },
        items: blItems,
        reg: regHTML,
        todo: todoBtn(),
        /* 이 위치의 지난 DP 기록 (최근 5개) */
        dpLog: function (id) {
          var L = byDate(blockLogs(V.logs || [], id)),
            /* 여기 상품의 최근 사진이 다른 기록에 있으면 따로 (연결 안 된 기록·사진 없는 마지막 기록) */
            ph = blPhotos(id).filter((l) => L.indexOf(l) < 0);
          return (
            (L.length
              ? '<p class="lbl">DP 기록 ' + L.length + '</p>' + dpRows(L, (l) => (l.v === 4 ? blockTxt(l, id) : ''))
              : '') +
            (ph.length ? '<p class="lbl">이전 진열 사진</p>' + dpRows(ph, (l) => (l.v === 4 ? dpSum(l) : '')) : '')
          );
        },
      },
      edit,
    )
  );
}
/* ── 진열 제안 (생각거리) ── */
var KIND = {
  walk: ['체류 대비 판매 저조', 'warn'],
  lift: ['판매 우수 위치', 'ok'],
  try: ['판매 저조 위치', 'warn'],
  after: ['이동 후', 'info'],
  long: ['비교 검토', ''],
};
function hintHTML(R) {
  var L = hintList(R),
    h =
      '<p class="small muted rhelp">지금까지의 데이터로 본 <b>인사이트</b>예요. 참고 자료이니 매장 상황을 함께 고려해 주세요.</p>' +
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
          ? '<button class="btn sm" data-act="vdo" data-v="' + i + '">위치 이동 · DP 기록</button>'
          : '') +
      '<button class="btn sm ghost" data-act="vskip" data-v="' +
      esc(x.k + '|' + x.key) +
      '">숨기기</button></div></div>'
    );
  }).join('');
  if (!L.length)
    h +=
      '<p class="muted stempty">현재 데이터 기준으로 제안할 내용이 없어요.<br>현재 배치를 유지하며 데이터를 수집해 주세요.</p>';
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
    '"><span class="vpb"><b>배치 유지 중 ' +
    R.keep.length +
    '</b><small class="muted">판매를 시작했거나 이동한 지 얼마 되지 않았어요. 데이터가 쌓일 때까지 배치 유지를 권장해요.</small></span><span class="vpch">' +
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
              (k.why === 'new' ? ' 첫 판매' : ' 이동') +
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
    '<div class="ocard"><div class="ohd"><b class="otl">최근 판매 상위 브랜드</b><span class="small muted">최근 30일 판매 건수</span></div><div class="vtops">' +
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
    (zero
      ? '<p class="small muted" style="margin:0">재고가 있는데 30일 동안 판매 없는 브랜드 ' + zero + '개</p>'
      : '') +
    '<div class="oact"><button class="btn sm ghost" data-act="vbrgo" data-v="">브랜드별로 보기</button></div></div>'
  );
}
/* 방금 펼친 것만 움직임 (데이터가 와서 다시 그릴 땐 그대로) */
function pJust(k) {
  V.pjust = k;
  setTimeout(function () {
    if (V.pjust === k) V.pjust = '';
  }, 400);
}
function newForm() {
  return hasMap() ? newLoc() : { date: today(), rs: [], bf: [], af: [], from: { fl: '1F' }, to: { fl: '1F' } };
}
function vmdActs(a, b, id, v) {
  if (a === 'vgedit') {
    mapLeave();
    V.v = 'mapedit';
    V.f = null;
    render();
    return true;
  }
  if (a === 'vmm') {
    V.mm = v;
    render();
    play(document.querySelector('#app .vgg.floor'), 'mv-fade');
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
    V.v = 'res';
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
    V.f = moveLoc(x.mv.b, x.mv.to, x.fx);
    render();
    return true;
  }
  if (a === 'vreqdo') {
    var r = (V.req || []).filter((q) => q.id === v)[0];
    if (!r) return true;
    var f2 = Object.assign(newForm(), { rs: ['신상 입고'], fromNew: true, reqId: r.id }),
      inv = invItems() || [],
      BR = {}; /* 브랜드 → 요청한 상품 */
    (r.lines || []).forEach(function (l) {
      var it = inv.filter(
        (x) =>
          (l.b &&
            String(x.b || '')
              .split(/[,\s]+/)
              .indexOf(l.b) >= 0) ||
          nn(x.n) === nn(l.n),
      )[0];
      if (it && it.br) (BR[it.br] = BR[it.br] || []).push(slim(it));
    });
    if (f2.loc) Object.keys(BR).forEach((k) => addIn(f2, k, BR[k]));
    else if (Object.keys(BR)[0]) {
      setBrand(f2, Object.keys(BR)[0]);
      f2.fromNew = true;
    }
    V.f = f2;
    render();
    return true;
  }
  if (a === 'vopen') {
    var l = (V.logs || []).filter((q) => q.id === v)[0];
    if (!l) return true;
    if (l.v === 4) {
      V.f = editLoc(l);
      render();
      return true;
    }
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
    if (V.f.loc) addIn(V.f, v);
    else setBrand(V.f, v);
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
    if (a === 'vitall') V.f.items = cur.length === its.length ? [] : its.map(slim);
    else {
      var k = cur.findIndex((q) => q.n === v);
      if (k >= 0) cur.splice(k, 1);
      else {
        var q2 = its.filter((q) => q.n === v)[0];
        if (q2) cur.push(slim(q2));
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
    (V.f.loc ? delLoc(V.f) : dcol('dplog').doc(V.f.id).delete()).then(
      function (m) {
        V.f = null;
        toast(m || '삭제했어요');
        render();
      },
      (e) => (e && e.vg ? toast(e.message) : fail(e)),
    );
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
      e.value = '';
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
      e2.value = '';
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
  if ((t.id === 'vf-new' || t.id === 'vf-out' || t.id === 'vf-rqd') && V.f) {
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
