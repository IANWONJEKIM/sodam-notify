/* 🚚 STOCK 3단계 · 입고 (2026-12-01) — 예전 워크툴의 입고·검수 / 작업 / 이슈·로스를 한 탭에
   흐름: 발주서(po) 검수 → (이슈·부족 없으면) 작업 → DP 요청·적재 완료 → 입고 완료
                    → (이슈·부족 있으면) 이슈 탭 '업체 확인' → 추가 입고(n차 발주서) 또는 입고 완료(완료 대기 → 확인)
   - po {st open|checking|issue|wait|done, lines[{id,n,b,o,m,e,p,q,got,st ''|ok|issue,iid,note,img,smpRes,x}],
         chkBy/At, doneBy/At, decision more|final, decMemo, decBy, decAt, moreId, parent, root, round,
         tasks{reg|pos|bc|pop|dp: {by, at, mode req|stock|eats, reqId}} · 소담이츠는 tasks{pay|dlv|dp}}
   - iss/{id} {poId, poTitle, li, n, b, o, m, date, ordQ, gotQ, types[], note, ph[{u,p}], st open|done, res, by, at, doneBy, doneAt}
   - loss/{id} {type, lines[{id,n,b,br,q}], n, q(합계), date, why, ph[{u,p}], by, at} · 한 건에 상품 여러 개(원제님 2026-12-24, 최대 50) — 상품은 늘 opsrules.js lossLines 로 읽어요(예전 한 개 기록 pid·n·b·q 도 같은 모양으로)
       + 처리 단계(원제님 2026-12-17, 목록 카드 버튼 · 직원 누구나):
       vc{by,at} 업체 소통 완료 · how '폐기'|'반송' + howBy·howAt · ded·dedBy·dedAt POS 출고 처리 완료 · fin{by,at} 처리 완료 · cm[{id,u,t,at}] 댓글(원제님 2026-12-21, 한 건마다 쌓임 · 300자 · 100개까지 · 지우기는 쓴 사람) · memo(예전 메모, 댓글 맨 위에 보여요)
       예전 기록: how '업체 반송' = 반송 · type 이 '업체 반송'·'폐기' 면 처리 방법으로 · ok(승인자)·done(처리 완료)는 화면에서 안 씀(done 이면 끝난 것으로)
   - dpreq/{id} {poId, title, vendor, ch, rcvAt, lines[{n,o,b,m,q}], memo, st open|done, by, at} (VMD 단계에서 이어 받아요)
   - 사진: Storage stock/{iss|loss}/{uid}/{파일}.jpg (직원 읽기) */
import { held, hold } from './once.js';
import { on as featOn } from './feat.js';
import { listen, unlistenAll } from './listen.js';
import { S } from './state.js';
import { esc, safeUrl, toast, errMsg, dk, today, md, mdS, n0 } from './util.js';
import { dcol } from './store.js';
import { db, FV, stor } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { poAll, poDel } from './order.js';
import { lossLines, lossTitle, lossQty } from '../../functions/opsrules.js';
import { upStockPhotos, upProg } from './files.js';
import { who, chPill, isOrderer } from './opswho.js';
import { invItems, pickHTML } from './invdb.js';

var R = { v: 'chk', isf: 'open' };
var ON = false;
var TASKS = [
  ['reg', '상품 등록'],
  ['pos', 'POS 재고 입력'],
  ['bc', '바코드'],
  ['pop', 'POP'],
];
/* 소담이츠 발주서는 입고 후 작업이 '결제 완료'·'전달 완료' 두 개뿐 (원제님 2026-12-16)
   둘 다 하면 tasks.dp {mode 'eats'} 를 같이 넣어 입고 완료로 넘어가요 (목록·배지·업무 알림이 dp 로 봐서) */
var ETASKS = [
  ['pay', '결제 완료'],
  ['dlv', '전달 완료'],
];
function isEats(p) {
  return !!p && p.ch === '소담이츠';
}
function tasksOf(p) {
  return isEats(p) ? ETASKS : TASKS;
}
var ISTYPES = ['수량', '불량/파손', '오배송', '옵션·색상 다름', '유통기한', '발주에 없는 상품', '샘플 누락', '기타'];
/* 로스 사유(화면 이름, 데이터는 type · 원제님 2026-12-17: 예전 '유형') · 원제님 2026-12-16: 예전 6개 → 3개, 업체 반송·폐기는 처리 단계로
   예전 기록의 유형 글자는 그대로 보여요 · 예전 '업체 반송'·'폐기' 기록을 열면 처리 유형으로 옮겨 보여 줘요 */
var LTYPES = ['불량/파손', '유통기한 만료', '분실/도난'];
var LHOW = ['폐기', '반송'];
/* 예전 값까지 '폐기'|'반송'|'' 로 */
function howOf(r) {
  var h = r.how || (r.type === '업체 반송' || r.type === '폐기' ? r.type : '');
  return h === '업체 반송' ? '반송' : LHOW.indexOf(h) >= 0 ? h : '';
}
function lsFin(r) {
  return !!(r.fin || r.done); /* done = 예전 관리자 처리 완료 */
}
function lsSteps(r) {
  return (r.vc ? 1 : 0) + (howOf(r) ? 1 : 0) + (r.ded ? 1 : 0) + (lsFin(r) ? 1 : 0);
}
var MAXPH = 3;
/* 로스에 상품이 여러 개면 사진 10장까지 */
function maxPh(f) {
  return f.k === 'ls' && (f.lines || []).length > 1 ? 10 : MAXPH;
}

function day(t) {
  return !t ? '' : typeof t === 'number' ? dk(new Date(t)) : String(t).slice(0, 10);
}
function ago(t) {
  var k = day(t);
  if (!k) return 0;
  return Math.max(0, Math.round((new Date(today() + 'T00:00:00') - new Date(k + 'T00:00:00')) / 86400000));
}
function noop() {}
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
/* 받은 수량을 적는 중이면 다시 그리기를 미뤄요 (휴대폰 키보드가 닫히지 않게) · 칸을 벗어나면 그때 */
var later = false;
function soon() {
  if (S.tab !== 'stock') return;
  var a = document.activeElement;
  if (a && a.hasAttribute && (a.hasAttribute('data-rgot') || a.hasAttribute('data-rmq'))) {
    later = true;
    return;
  }
  render();
}
document.addEventListener('focusout', function (ev) {
  var t = ev.target;
  if (!later || !t || !t.hasAttribute || !(t.hasAttribute('data-rgot') || t.hasAttribute('data-rmq'))) return;
  later = false;
  setTimeout(soon, 0);
});

/* ── 데이터 ── */
function startRcv(UN) {
  if (ON) return;
  ON = true;
  UN.push(function () {
    unlistenAll('rcv:');
    ON = false;
    R.iss = R.loss = R.dpr = null;
  });
  var watch = function (c, key, n) {
    listen(
      'rcv:' + c,
      dcol(c).orderBy('at', 'desc').limit(n),
      function (s) {
        R[key] = s.docs.map(function (d) {
          var o = d.data();
          o.id = d.id;
          return o;
        });
        soon();
      },
      noop,
    );
  };
  watch('iss', 'iss', 400);
  watch('loss', 'loss', 300);
  watch('dpreq', 'dpr', 300);
}
function pos() {
  return poAll() || [];
}
function find(L, id) {
  return (L || []).filter((x) => x.id === id)[0];
}
function stat(p) {
  var L = p.lines || [],
    d = 0,
    i = 0;
  L.forEach(function (l) {
    if (l.st) d++;
    if (l.st === 'issue') i++;
  });
  return { t: L.length, d: d, i: i };
}
function short(p) {
  return (p.lines || []).filter((l) => !l.x && l.got !== '' && l.got != null && n0(l.got) < n0(l.q));
}
function tdone(p, k) {
  return !!(p.tasks && p.tasks[k]);
}
function tleft(p) {
  if (isEats(p)) return ETASKS.filter((t) => !tdone(p, t[0])).length;
  return TASKS.filter((t) => !tdone(p, t[0])).length + (tdone(p, 'dp') ? 0 : 1);
}
function chkPO() {
  return pos().filter((p) => p.st === 'open' || p.st === 'checking');
}
function waitPO() {
  return pos().filter((p) => p.st === 'wait');
}
function issPO() {
  return pos().filter((p) => p.st === 'issue');
}
/* 작업 = 최근 입고 완료 80개 중 DP 정리 전 (탭 숫자 badges.js 와 같은 기준) */
function workPO() {
  return pos()
    .filter((p) => p.st === 'done')
    .sort((a, b) => (b.at || 0) - (a.at || 0))
    .slice(0, 80)
    .filter((p) => !tdone(p, 'dp'));
}
function donePO() {
  return pos().filter((p) => p.st === 'done' && tdone(p, 'dp'));
}
function openIss() {
  return (R.iss || []).filter((x) => x.st !== 'done');
}
/* 진행 중인 발주서(검수·업체 확인)에 딸린 이슈는 그 발주서로 이미 세니까 빼요 (원제님 2026-12-23: 같은 건을 두 번 셌음) */
function looseIss() {
  var P = {};
  pos().forEach(function (p) {
    if (p.st !== 'done') P[p.id] = 1;
  });
  return openIss().filter((x) => !P[x.poId]);
}
function canDel(p) {
  return (
    isOrderer() &&
    p.st === 'open' &&
    !p.parent &&
    !p.moreId &&
    (R.pol || p.lines || []).every((l) => !l.st && (l.got === '' || l.got == null))
  );
}
function moreOf(p) {
  return p.moreId ? find(pos(), p.moreId) : null;
}
/* STOCK [입고] 탭 숫자: 검수 대기 + 완료 대기 + 업체 확인 + 작업 */
function rcvBadge() {
  return chkPO().length + waitPO().length + issPO().length + looseIss().length + workPO().length;
}

/* ── 그리기 ── */
function rcvHTML() {
  if (R.f) return formHTML();
  if (R.sel && find(pos(), R.sel)) return detailHTML();
  var cnt = { chk: chkPO().length + waitPO().length, work: workPO().length, iss: issPO().length + looseIss().length };
  var h =
    '<div class="osub">' +
    [
      ['chk', '검수'],
      ['work', '작업'],
      ['iss', '이슈'],
      ['done', '입고 완료'],
    ]
      .map(
        (x) =>
          '<button class="chip" data-act="rv" data-v="' +
          x[0] +
          '" aria-pressed="' +
          (R.v === x[0]) +
          '">' +
          x[1] +
          (cnt[x[0]] ? ' <b class="cnt' + (x[0] === 'chk' ? ' calm' : '') + '">' + cnt[x[0]] + '</b>' : '') +
          '</button>',
      )
      .join('') +
    '</div>';
  if (!poAll()) return h + '<p class="muted stempty">불러오는 중…</p>';
  if (R.v === 'work') return h + workHTML();
  if (R.v === 'iss') return h + issHTML();
  if (R.v === 'done') return h + doneHTML();
  return h + chkHTML();
}
function names(p) {
  var L = (p.lines || []).filter((l) => l.n);
  return (
    '<p class="small muted onames">' +
    L.slice(0, 4)
      .map((l) => esc(l.n) + ' ' + n0(l.q))
      .join(' · ') +
    (L.length > 4 ? ' 외 ' + (L.length - 4) : '') +
    '</p>'
  );
}
function round(p) {
  return p.round > 1 ? '<span class="pill info">' + p.round + '차</span>' : '';
}
function poCard(p, extra) {
  var s = stat(p),
    late = (p.st === 'open' || p.st === 'checking') && p.eta && p.eta < today();
  return (
    '<button class="ocard opo" data-act="ropen" data-v="' +
    p.id +
    '"><span class="ohd">' +
    chPill(p.ch) +
    round(p) +
    (extra || '') +
    (late ? '<b class="pill bad">입고 지연</b>' : '') +
    (s.i ? '<b class="pill bad">이슈 ' + s.i + '</b>' : '') +
    '<span class="otl">' +
    esc(p.title || p.vendor || '발주서') +
    '</span><span class="small muted">' +
    s.t +
    '품목 · ' +
    (p.lines || []).reduce((a, l) => a + n0(l.q), 0) +
    '개 · ' +
    (p.eta ? '입고 예정 ' + md(p.eta) : '발주 ' + md(p.date)) +
    '</span></span>' +
    names(p) +
    '</button>'
  );
}
function chkHTML() {
  var W = waitPO(),
    L = chkPO().sort((a, b) => (a.eta || a.date || '').localeCompare(b.eta || b.date || ''));
  var h =
    '<details class="rhelp small muted"><summary>사용법</summary>받은 수량을 적고 품목마다 <b>완료</b> 또는 <b>이슈</b>를 눌러요. 다 확인하면 <b>검수 완료</b>.</details>';
  if (W.length)
    h +=
      '<p class="lbl">완료 대기 · 확인하고 <b>확인 완료</b></p>' +
      W.map(
        (p) =>
          poCard(p, '<b class="pill warn">완료 대기</b>') +
          (p.decMemo ? '<p class="onote">업체 확인 · ' + esc(p.decMemo) + '</p>' : '') +
          '<div class="oact"><button class="btn sm" data-act="rwaitok" data-v="' +
          p.id +
          '">' +
          ic('check') +
          ' 확인 완료 · 작업으로</button></div>',
      ).join('');
  h += '<p class="lbl">검수할 발주서 ' + L.length + '</p>';
  h += L.length
    ? L.map((p) => {
        var s = stat(p);
        return poCard(
          p,
          s.d ? '<b class="pill info">검수 중 ' + s.d + '/' + s.t + '</b>' : '<b class="pill warn">검수 대기</b>',
        );
      }).join('')
    : '<p class="muted stempty">검수할 발주서가 없어요.</p>';
  return h;
}
function taskRow(p) {
  var h = '<div class="rtasks">';
  tasksOf(p).forEach(function (t) {
    var d = p.tasks && p.tasks[t[0]];
    h +=
      '<button class="tk' +
      (d ? ' on' : '') +
      '" data-act="rtask" data-v="' +
      p.id +
      '|' +
      t[0] +
      '" aria-pressed="' +
      !!d +
      '">' +
      (d ? ic('check') + ' ' : '') +
      t[1] +
      (d ? '<small>' + esc(who(d.by, d.byN)) + ' · ' + md(d.at) + '</small>' : '') +
      '</button>';
  });
  var dp = p.tasks && p.tasks.dp;
  if (isEats(p)) return h + '</div>';
  if (!dp)
    h +=
      (featOn('vmd')
        ? '<button class="tk dp" data-act="rdp" data-v="' +
          p.id +
          '|req">DP 요청<small>VMD에 진열 요청</small></button>'
        : '') +
      '<button class="tk dp" data-act="rdp" data-v="' +
      p.id +
      '|stock">적재 완료<small>진열 없이 보관</small></button>';
  else {
    var rq = dp.reqId ? find(R.dpr, dp.reqId) : null;
    h +=
      '<button class="tk on dp2" data-act="rdpx" data-v="' +
      p.id +
      '" aria-pressed="true">' +
      ic('check') +
      ' ' +
      (dp.mode === 'stock'
        ? '적재 완료'
        : rq && rq.st === 'done'
          ? 'DP 완료'
          : dp.mode === 'req'
            ? 'DP 요청함'
            : 'DP 완료') +
      '<small>' +
      esc(who(dp.by, dp.byN)) +
      ' · ' +
      md(dp.at) +
      (rq && rq.st === 'done' ? '' : ' · 누르면 취소') +
      '</small></button>';
  }
  return h + '</div>';
}
function workHTML() {
  var L = workPO().sort((a, b) => ago(b.doneAt) - ago(a.doneAt));
  var h =
    '<details class="rhelp small muted"><summary>사용법</summary>상품 등록 · POS 재고 · 바코드 · POP를 하고, 마지막에 <b>DP 요청</b> 또는 <b>적재 완료</b>를 누르면 입고 완료로 넘어가요. 소담이츠 발주서는 <b>결제 완료</b> · <b>전달 완료</b> 두 가지를 다 누르면 입고 완료예요.</details>';
  if (!L.length) return h + '<p class="muted stempty">남은 입고 후 작업이 없어요.</p>';
  var old = L.filter((p) => ago(p.doneAt) >= 1).length;
  if (old) h += '<p class="onote bad">검수 후 하루가 지난 발주서 ' + old + '건 · 위에서부터 먼저 끝내 주세요</p>';
  return (
    h +
    L.map(function (p) {
      var a = ago(p.doneAt);
      return (
        '<div class="ocard">' +
        poCard(
          p,
          (a >= 1 ? '<b class="pill bad">검수 후 ' + a + '일</b>' : '') +
            '<b class="pill warn">남은 작업 ' +
            tleft(p) +
            '</b>',
        ).replace('class="ocard opo"', 'class="opo rin"') +
        (p.decMemo ? '<p class="onote">업체 확인 · ' + esc(p.decMemo) + '</p>' : '') +
        taskRow(p) +
        '</div>'
      );
    }).join('')
  );
}
function doneHTML() {
  var q = String(R.q || '')
      .trim()
      .toLowerCase(),
    L = donePO()
      .filter(function (p) {
        if (!q) return true;
        var t = [p.title, p.vendor, p.ch, p.file]
          .concat((p.lines || []).map((l) => l.n + ' ' + (l.b || '') + ' ' + (l.m || '')))
          .join(' ')
          .toLowerCase();
        return t.indexOf(q) >= 0;
      })
      .sort((a, b) => day(b.doneAt || b.at).localeCompare(day(a.doneAt || a.at)));
  var h =
    '<input class="inp stq" id="r-q" type="search" placeholder="업체·발주서·상품명·바코드 검색" autocomplete="off" value="' +
    esc(R.q || '') +
    '"><div id="rres"><p class="small muted stcnt">' +
    L.length +
    '건</p>';
  h += L.slice(0, R.more || 40)
    .map((p) =>
      poCard(
        p,
        '<b class="pill ok">입고 완료 ' +
          md(p.doneAt) +
          '</b>' +
          (tleft(p) ? '<b class="pill warn">남은 작업 ' + tleft(p) + '</b>' : ''),
      ),
    )
    .join('');
  if (L.length > (R.more || 40)) h += '<button class="btn ghost stmore" data-act="rmore">더 보기</button>';
  return h + '</div>';
}

/* 검수 상세 */
function cur() {
  var p = find(pos(), R.sel);
  if (!p) return null;
  if (!R.pol || R.polId !== p.id || (!R.dirty && R.polAt !== (p.updatedAt || p.at))) {
    R.pol = JSON.parse(JSON.stringify(p.lines || []));
    R.base = JSON.parse(JSON.stringify(p.lines || [])); /* 서버에서 받은 그대로 (내가 바꾼 줄 찾기용) */
    R.polId = p.id;
    R.polAt = p.updatedAt || p.at;
  }
  return p;
}
function detailHTML() {
  var p = cur(),
    L = R.pol,
    edit = p.st === 'open' || p.st === 'checking',
    s = { t: L.length, d: 0, i: 0 };
  L.forEach((l) => {
    if (l.st) s.d++;
    if (l.st === 'issue') s.i++;
  });
  var par = p.parent ? find(pos(), p.parent) : null,
    mc = moreOf(p);
  var h =
    '<div class="row"><button class="btn sm ghost" data-act="rback">' +
    ic('back') +
    ' 목록</button><span class="sp"></span><span class="small muted" id="rsave">' +
    (R.dirty ? '저장 대기' : '') +
    '</span></div>';
  if (par || mc)
    h +=
      '<div class="row">' +
      (par
        ? '<button class="btn sm ghost" data-act="ropen" data-v="' +
          par.id +
          '">' +
          (par.round || 1) +
          '차 발주서 보기</button>'
        : '') +
      (mc
        ? '<button class="btn sm ghost" data-act="ropen" data-v="' +
          mc.id +
          '">추가 입고(' +
          (mc.round || 2) +
          '차) 보기</button>'
        : '') +
      '</div>';
  var stl =
    p.st === 'done'
      ? '<b class="pill ok">검수 완료 · ' + esc(who(p.doneBy, p.doneByN)) + '</b>'
      : p.st === 'wait'
        ? '<b class="pill warn">완료 대기</b>'
        : p.st === 'issue'
          ? '<b class="pill bad">업체 확인 중</b>'
          : '<b class="pill info">검수 ' + s.d + '/' + s.t + '</b>';
  h +=
    '<div class="ocard"><div class="ohd">' +
    chPill(p.ch) +
    round(p) +
    stl +
    (s.i ? '<b class="pill bad">이슈 ' + s.i + '</b>' : '') +
    '<span class="otl">' +
    esc(p.title || p.vendor || '발주서') +
    '</span><span class="small muted">' +
    [
      '발주 ' + md(p.date),
      p.eta ? '입고 예정 ' + md(p.eta) : '',
      p.phone ? '업체 ' + p.phone : '',
      '등록 ' + who(p.by, p.byN),
    ]
      .filter(Boolean)
      .map(esc)
      .join(' · ') +
    '</span></div>' +
    (p.memo ? '<p class="onote">' + esc(p.memo) + '</p>' : '') +
    (p.decision
      ? '<p class="onote">업체 확인 · ' +
        (p.decision === 'more' ? '추가 입고' : '받은 수량으로 확정') +
        ' · ' +
        esc(who(p.decBy, p.decByN)) +
        (p.decMemo ? ' · ' + esc(p.decMemo) : '') +
        '</p>'
      : '') +
    (p.st === 'issue'
      ? '<p class="onote bad">이슈·부족이 있어 업체 확인을 기다려요. <b>이슈</b> 탭에서 추가 입고 또는 입고 완료를 선택해요.</p>'
      : '') +
    '<div class="rprog"><i style="width:' +
    (s.t ? Math.round((s.d / s.t) * 100) : 0) +
    '%"></i></div>' +
    (edit
      ? '<div class="oact"><button class="btn sm ghost" data-act="rallok">남은 품목 모두 발주 수량대로 받음</button><button class="btn sm ghost" data-act="rextra">+ 발주에 없는 상품</button></div>'
      : '') +
    '</div>';
  if (R.extra)
    h +=
      '<div class="ocard"><input class="inp" id="r-xq" type="search" placeholder="발주에 없이 들어온 상품 찾기 · 바코드 끝자리·상품명" autocomplete="off"><div id="r-xres"></div></div>';
  h += '<div class="rlines">' + L.map((l, i) => lineHTML(p, l, i, edit)).join('') + '</div>';
  if (p.st === 'done')
    h += '<div class="ocard"><p class="lbl">입고 후 작업 · 남은 ' + tleft(p) + '</p>' + taskRow(p) + '</div>';
  h += '<div class="row rfoot">';
  if (p.st === 'done' || p.st === 'issue' || p.st === 'wait')
    h += '<button class="btn ghost" data-act="rreopen">검수 다시 열기</button>';
  /* 잘못 올라간 발주서 지우기 (원제님 2026-12-15): 발주 담당만 · 검수 전(받은 수량·완료·이슈 하나도 없음)만 · 두 번 눌러 */
  if (canDel(p))
    h += '<button class="btn ghost" data-act="rpodel">' + (R.delAsk ? '삭제 확인' : '발주서 삭제') + '</button>';
  h += '<span class="sp"></span>';
  if (p.st === 'wait')
    h += '<button class="btn" data-act="rwaitok" data-v="' + p.id + '">확인 완료 · 작업으로</button>';
  if (edit)
    h +=
      '<button class="btn" data-act="rdone"' +
      (s.d < s.t ? ' disabled' : '') +
      '>' +
      (s.d < s.t ? '남은 품목 ' + (s.t - s.d) + '개' : '검수 완료') +
      '</button>';
  return h + '</div>';
}
function lineHTML(p, l, i, edit) {
  var diff = l.got !== '' && l.got != null && n0(l.got) !== n0(l.q),
    is = l.iid ? find(R.iss, l.iid) : null;
  return (
    '<div class="rln' +
    (l.st === 'ok' ? ' ok' : l.st === 'issue' ? ' bad' : '') +
    '">' +
    (l.img
      ? '<a class="rimg" href="' +
        safeUrl(l.img) +
        '" target="_blank" rel="noopener" data-lbg="po" data-n="' +
        esc(l.n || '상품 사진') +
        '"><img src="' +
        safeUrl(l.img) +
        '" alt="" loading="lazy"></a>'
      : '<span class="rimg none"></span>') +
    '<div class="rlb"><b>' +
    esc(l.n) +
    (l.x ? ' <small class="warnt">발주에 없음</small>' : '') +
    (l.smpRes ? ' <small class="pill info">' + esc(l.smpRes) + '</small>' : '') +
    '</b><small class="muted">' +
    [l.o, l.m, l.p !== '' && l.p != null ? Number(l.p).toLocaleString('ko-KR') + '원' : '']
      .filter(Boolean)
      .map(esc)
      .join(' · ') +
    (l.b
      ? ' · <span class="bcd">' + esc(String(l.b).slice(0, -4)) + '<b>' + esc(String(l.b).slice(-4)) + '</b></span>'
      : ' · <span class="warnt">바코드 없음</span>') +
    '</small>' +
    (l.e ? '<small class="muted rle">' + esc(l.e) + '</small>' : '') +
    (is
      ? '<button class="isline" data-act="risopen" data-v="' +
        is.id +
        '"><b class="pill ' +
        (is.st === 'done' ? 'ok' : 'bad') +
        '">' +
        (is.st === 'done' ? '완료' : '처리 중') +
        '</b> ' +
        esc((is.types || []).join(', ')) +
        (is.note ? ' · ' + esc(is.note) : '') +
        ((is.ph || []).length ? ' · 사진 ' + is.ph.length : '') +
        '</button>'
      : l.note && l.st === 'issue'
        ? '<small class="warnt">' + esc(l.note) + '</small>'
        : '') +
    '</div><div class="rnum"><span class="small muted">발주 ' +
    n0(l.q) +
    '</span><input class="inp oq" type="number" inputmode="numeric" min="0" data-rgot="' +
    i +
    '" value="' +
    esc(l.got == null ? '' : l.got) +
    '" placeholder="' +
    esc(l.q) +
    '" aria-label="받은 수량"' +
    (edit ? '' : ' disabled') +
    '><span class="small ' +
    (diff ? 'warnt' : 'muted') +
    '" id="rd-' +
    i +
    '">' +
    (diff ? (n0(l.got) - n0(l.q) > 0 ? '+' : '') + (n0(l.got) - n0(l.q)) : '') +
    '</span></div>' +
    (edit
      ? '<div class="rbtn"><button class="btn sm' +
        (l.st === 'ok' ? '' : ' ghost') +
        '" data-act="rok" data-v="' +
        i +
        '">' +
        ic('check') +
        ' 완료</button><button class="btn sm' +
        (l.st === 'issue' ? ' bad' : ' ghost') +
        '" data-act="ris" data-v="' +
        i +
        '">! 이슈</button></div>'
      : '') +
    '</div>'
  );
}
var saveT = null;
function dirty() {
  R.dirty = true;
  var e = document.getElementById('rsave');
  if (e) e.textContent = '저장 대기';
  clearTimeout(saveT);
  saveT = setTimeout(save, 900);
}
/* 저장: 내가 바꾼 줄만 서버 것에 합쳐요 (두 사람이 같은 발주서를 나눠 검수해도 서로 지우지 않게)
   상태는 '검수 전(open)'일 때만 '검수 중'으로 바꾸고, 그 밖에는 건드리지 않아요 */
function save() {
  if (!R.dirty || !R.polId) return Promise.resolve();
  R.dirty = false;
  var id = R.polId,
    mine = JSON.parse(JSON.stringify(R.pol)),
    base = R.base || [],
    pol = R.pol,
    t = Date.now(),
    e = document.getElementById('rsave'),
    chg = [];
  mine.forEach(function (l, i) {
    if (JSON.stringify(l) !== JSON.stringify(base[i])) chg.push(i);
  });
  if (e) e.textContent = '저장 중…';
  var ref = dcol('po').doc(id),
    merged = null;
  return db
    .runTransaction(function (tx) {
      return tx.get(ref).then(function (d) {
        if (!d.exists) throw new Error('발주서가 삭제됐어요');
        var o = d.data(),
          L = (o.lines || []).slice();
        chg.forEach(function (i) {
          /* 원래 있던 줄은 그 자리에, 검수 중에 더한 상품(발주에 없던 것)은 맨 뒤에 */
          if (i < base.length) {
            if (i < L.length) L[i] = mine[i];
          } else L.push(mine[i]);
        });
        merged = L;
        var up = { lines: L, updatedAt: t };
        if (o.st === 'open') up.st = 'checking';
        tx.update(ref, up);
      });
    })
    .then(
      function () {
        /* 저장하는 사이 내가 더 고치지 않은 줄은 서버(다른 사람 것 포함) 값으로 */
        if (R.polId === id && R.pol === pol && JSON.stringify(R.pol) === JSON.stringify(mine))
          R.pol = JSON.parse(JSON.stringify(merged));
        else if (R.polId === id && R.pol === pol)
          merged.forEach(function (l, i) {
            if (JSON.stringify(R.pol[i]) === JSON.stringify(mine[i])) R.pol[i] = JSON.parse(JSON.stringify(l));
          });
        if (R.polId === id) R.base = JSON.parse(JSON.stringify(merged));
        R.polAt = t;
        var e2 = document.getElementById('rsave');
        if (e2) e2.textContent = R.dirty ? '저장 대기' : '저장됨';
      },
      function (er) {
        R.dirty = true;
        fail(er);
      },
    );
}

/* 이슈 탭: 업체 확인이 필요한 입고 + 이슈 목록 */
function decLines(p) {
  var o = [];
  (p.lines || []).forEach(function (l, i) {
    var r = !l.x && l.got !== '' && l.got != null ? Math.max(0, n0(l.q) - n0(l.got)) : 0;
    if (l.st === 'issue' || r > 0) o.push({ l: l, i: i, r: r });
  });
  return o;
}
function issHTML() {
  var IP = issPO(),
    h = '';
  if (IP.length)
    h +=
      '<p class="lbl">업체 확인이 필요한 입고 ' +
      IP.length +
      '</p><details class="rhelp small muted"><summary>사용법</summary><b>추가 입고</b> · 업체가 더 보내 주면 받을 수량을 적고 눌러요 (다음 차수 발주서가 검수에 생겨요). <b>입고 완료</b> · 더 오지 않으면 받은 수량으로 확정해요. 어느 쪽이든 이 발주서의 이슈는 완료로 닫혀요.</details>' +
      IP.map(function (p) {
        var D = decLines(p),
          mc = moreOf(p);
        return (
          '<div class="ocard">' +
          poCard(p, '<b class="pill bad">업체 확인</b>').replace('class="ocard opo"', 'class="opo rin"') +
          '<ul class="olines">' +
          D.map(function (x) {
            var l = x.l,
              is = l.iid ? find(R.iss, l.iid) : null;
            return (
              '<li><span>' +
              esc(l.n) +
              ' <small class="muted">발주 ' +
              n0(l.q) +
              ' · 받음 ' +
              (l.got === '' || l.got == null ? n0(l.q) : n0(l.got)) +
              (x.r ? ' · 부족 ' + x.r : '') +
              (is && (is.types || []).length ? ' · ' + esc(is.types.join(', ')) : l.note ? ' · ' + esc(l.note) : '') +
              '</small></span><input class="inp oq" type="number" min="0" inputmode="numeric" data-rmq="' +
              p.id +
              ':' +
              x.i +
              '" value="' +
              (x.r || '') +
              '" placeholder="추가" aria-label="추가 입고 수량"' +
              (mc ? ' disabled' : '') +
              '></li>'
            );
          }).join('') +
          '</ul><textarea class="inp" data-rdm="' +
          p.id +
          '" rows="2" maxlength="300" placeholder="메모 (선택) · 예: 업체 통화, 12/3 택배로 2개 추가 발송"></textarea><div class="oact">' +
          (mc
            ? '<span class="small muted">이미 추가 입고가 있어요</span>'
            : '<button class="btn sm" data-act="rdec" data-v="' + p.id + '|more">추가 입고</button>') +
          '<button class="btn sm ghost" data-act="rdec" data-v="' +
          p.id +
          '|final">입고 완료 (받은 수량으로)</button></div></div>'
        );
      }).join('');
  var oc = openIss().length,
    all = R.iss || [];
  h +=
    '<div class="row"><p class="lbl" style="margin:0">입고 이슈</p><span class="sp"></span><button class="btn sm ghost" data-act="risnew">+ 이슈 직접 기록</button></div><div class="stf">' +
    [
      ['open', '처리 중', oc],
      ['done', '완료', all.length - oc],
      ['all', '전체', all.length],
    ]
      .map(
        (x) =>
          '<button class="chip" data-act="risf" data-v="' +
          x[0] +
          '" aria-pressed="' +
          (R.isf === x[0]) +
          '">' +
          x[1] +
          ' <b>' +
          x[2] +
          '</b></button>',
      )
      .join('') +
    '</div>';
  var L = all.filter((x) => R.isf === 'all' || (R.isf === 'done' ? x.st === 'done' : x.st !== 'done'));
  if (!L.length)
    return h + '<p class="muted stempty">' + (R.isf === 'open' ? '처리 중인 이슈가 없어요.' : '없어요.') + '</p>';
  return (
    h +
    L.slice(0, R.more || 60)
      .map(function (x) {
        return (
          '<button class="ocard" data-act="risopen" data-v="' +
          x.id +
          '"><span class="ohd"><b class="pill ' +
          (x.st === 'done' ? 'ok' : 'bad') +
          '">' +
          (x.st === 'done' ? '완료' : '업체 확인 중') +
          '</b>' +
          (x.types || []).map((t) => '<b class="pill">' + esc(t) + '</b>').join('') +
          '<span class="otl">' +
          esc(x.n || '') +
          '</span><span class="small muted">' +
          [x.m, md(x.date), x.poTitle, who(x.by, x.byN)].filter(Boolean).map(esc).join(' · ') +
          '</span></span>' +
          (x.note ? '<span class="onote">' + esc(x.note) + '</span>' : '') +
          (x.res ? '<span class="onote ok">조치 · ' + esc(x.res) + '</span>' : '') +
          ((x.ph || []).length
            ? '<span class="rths">' +
              x.ph.map((f) => '<img src="' + safeUrl(f.u) + '" alt="" loading="lazy">').join('') +
              '</span>'
            : '') +
          '</button>'
        );
      })
      .join('')
  );
}
/* 로스 */
function lossHTML() {
  var L = (R.loss || []).slice(),
    mon = today().slice(0, 7),
    M = L.filter((r) => (r.date || '').slice(0, 7) === mon),
    pend = L.filter((r) => !lsFin(r));
  var h =
    '<div class="row"><p class="small muted rhelp" style="margin:0">판매 외로 나간 상품을 기록하고, 카드에서 <b>업체 소통 → 폐기·반송 → POS 출고 처리 → 처리 완료</b>를 눌러요.</p><span class="sp"></span><button class="btn sm" data-act="rlsnew">' +
    ic('plus') +
    ' 로스 기록</button></div><div class="stkpi rsum"><div><span>이번 달</span><b>' +
    M.length +
    '건</b></div><div><span>이번 달 수량</span><b>' +
    M.reduce((a, r) => a + lossQty(r), 0) +
    '개</b></div><div><span>처리 대기</span><b class="' +
    (pend.length ? 'bad' : '') +
    '">' +
    pend.length +
    '건</b></div></div>';
  if (!L.length) return h + '<p class="muted stempty">아직 로스 기록이 없어요.</p>';
  return (
    h +
    L.map(function (r) {
      return lsCard(r);
    }).join('')
  );
}
function stepTk(r, k, label, d) {
  return (
    '<button class="tk' +
    (d ? ' on' : '') +
    '" data-act="rlsstep" data-v="' +
    r.id +
    '|' +
    k +
    '" aria-pressed="' +
    !!d +
    '">' +
    (d ? ic('check') + ' ' : '') +
    label +
    (d ? '<small>' + esc(who(d.by, d.byN)) + (d.at ? ' · ' + md(dk(new Date(d.at))) : '') + '</small>' : '') +
    '</button>'
  );
}
/* 로스 카드: 위 = 기록(누르면 고치기) · 아래 = 처리 단계 버튼 3개 + 메모 */
function lsCard(r) {
  var how = howOf(r),
    fin = lsFin(r),
    tp = r.type === '업체 반송' || r.type === '폐기' ? '' : r.type,
    hd = r.how ? { by: r.howBy, at: r.howAt } : null;
  return (
    '<div class="ocard"><button class="opo rin" data-act="rlsopen" data-v="' +
    r.id +
    '"><span class="ohd">' +
    (tp ? '<b class="pill">' + esc(tp) + '</b>' : '') +
    '<b class="pill ' +
    (fin ? 'ok' : 'warn') +
    '">' +
    (fin ? '처리 완료' : '처리 ' + lsSteps(r) + '/4') +
    '</b><span class="otl">' +
    esc(lossTitle(r)) +
    ' · ' +
    lossQty(r) +
    '개</span><span class="small muted">' +
    [md(r.date), r.why, who(r.by, r.byN)].filter(Boolean).map(esc).join(' · ') +
    '</span></span>' +
    (lossLines(r).length > 1
      ? '<span class="lsls">' +
        lossLines(r)
          .map((l) => '<span>' + esc(l.n) + ' <b>' + n0(l.q) + '개</b></span>')
          .join('') +
        '</span>'
      : '') +
    ((r.ph || []).length
      ? '<span class="rths">' +
        r.ph.map((f) => '<img src="' + safeUrl(f.u) + '" alt="" loading="lazy">').join('') +
        '</span>'
      : '') +
    '</button><div class="rtasks lssteps">' +
    stepTk(r, 'vc', '업체 소통 완료', r.vc) +
    '<div class="tkseg">' +
    LHOW.map(function (t) {
      var on = how === t;
      return (
        '<button class="tk' +
        (on ? ' on' : '') +
        '" data-act="rlshow" data-v="' +
        r.id +
        '|' +
        t +
        '" aria-pressed="' +
        on +
        '">' +
        '<span>' +
        (on ? ic('check') + ' ' : '') +
        t +
        (on && hd && hd.by ? '<small> · ' + esc(who(hd.by)) + '</small>' : '') +
        '</span>' +
        '</button>'
      );
    }).join('') +
    '</div>' +
    stepTk(r, 'ded', 'POS 출고 처리 완료', r.ded ? { by: r.dedBy, at: r.dedAt } : null) +
    stepTk(r, 'fin', '처리 완료', r.fin || (r.done ? { by: r.doneBy, at: r.doneAt } : null)) +
    '</div>' +
    lsCmHTML(r) +
    '</div>'
  );
}

/* 로스 댓글 (원제님 2026-12-21, 예전 메모 칸 대신) · 예전 memo 는 맨 위 댓글로 · 처음엔 최근 3개 */
var CM_SHOW = 3,
  CM_ALL = {},
  CM_NEW = '';
function cmList(r) {
  var L = (r.cm || []).slice();
  if (r.memo) L.unshift({ id: '', u: r.memoBy || r.by, t: r.memo, at: r.memoAt || 0, old: true });
  return L;
}
function cmTime(t) {
  if (!t) return '';
  var d = new Date(t);
  return mdS(dk(d)) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
function lsCmHTML(r) {
  var L = cmList(r),
    more = L.length - CM_SHOW,
    open = CM_ALL[r.id],
    V = open || more <= 0 ? L : L.slice(-CM_SHOW);
  return (
    '<div class="lscm">' +
    (more > 0
      ? '<button class="lk lscmmore" data-act="rlscmall" data-v="' +
        r.id +
        '">' +
        (open ? '접기' : '댓글 ' + more + '개 더 보기') +
        '</button>'
      : '') +
    V.map(function (c) {
      var mine = !c.old && c.u === S.u.uid;
      return (
        '<div class="lscmi' +
        (c.id && c.id === CM_NEW ? ' new' : '') +
        '"><span class="lscmh"><b>' +
        esc(who(c.u)) +
        '</b><span class="small muted">' +
        esc(cmTime(c.at)) +
        '</span>' +
        (mine
          ? '<button class="lscmx" data-act="rlscmdel" data-v="' +
            r.id +
            '|' +
            c.id +
            '" aria-label="댓글 삭제">' +
            ic('x') +
            '</button>'
          : '') +
        '</span><span class="lscmt">' +
        esc(c.t) +
        '</span></div>'
      );
    }).join('') +
    '<div class="lscmin"><input class="inp" id="lc-' +
    r.id +
    '" data-keep data-lscm="' +
    r.id +
    '" maxlength="300" placeholder="댓글 달기" autocomplete="off"><button class="btn sm" data-act="rlscm" data-v="' +
    r.id +
    '">등록</button></div></div>'
  );
}
function cmAdd(id) {
  var el = document.getElementById('lc-' + id),
    t = el
      ? String(el.value || '')
          .trim()
          .slice(0, 300)
      : '',
    lr = find(R.loss, id);
  if (!t || !lr) return;
  if ((lr.cm || []).length >= 100) return toast('댓글은 100개까지예요');
  var c = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), u: S.u.uid, t: t, at: Date.now() };
  el.value = '';
  CM_NEW = c.id; /* 새 댓글만 한 번 떠오르게 (다시 그릴 때마다 움직이지 않게) */
  setTimeout(function () {
    if (CM_NEW === c.id) CM_NEW = '';
  }, 1500);
  dcol('loss')
    .doc(id)
    .update({ cm: FV.arrayUnion(c) })
    .catch(function (e) {
      el.value = t;
      fail(e);
    });
}
function cmDel(id, cid) {
  var ref = dcol('loss').doc(id);
  db.runTransaction(function (tx) {
    return tx.get(ref).then(function (d) {
      var L = ((d.data() || {}).cm || []).filter(function (c) {
        return !(c.id === cid && c.u === S.u.uid);
      });
      tx.update(ref, { cm: L });
    });
  }).catch(fail);
}

/* ── 기록 양식 (이슈 · 로스) ── */
function phHTML(f) {
  return (
    '<div class="rph">' +
    (f.ph || [])
      .map(
        (x, i) =>
          '<span class="rphi"><a href="' +
          safeUrl(x.u) +
          '" target="_blank" rel="noopener" data-lbg="rph"><img src="' +
          safeUrl(x.u) +
          '" alt="사진 ' +
          (i + 1) +
          '"></a><button class="ib" data-act="rphrm" data-v="' +
          i +
          '" aria-label="사진 삭제">' +
          ic('x') +
          '</button></span>',
      )
      .join('') +
    (f.up ? '<span class="rphi up">올리는 중…</span>' : '') +
    ((f.ph || []).length < maxPh(f)
      ? '<button class="rphi add" data-act="rphadd">' + ic('image') + '<small>사진</small></button>'
      : '') +
    '</div>'
  );
}
function prodPick(f) {
  return (
    '<div class="fld">상품' +
    (f.n
      ? '<div class="row"><b>' +
        esc(f.n) +
        '</b>' +
        (f.b ? '<small class="muted">' + esc(f.b) + '</small>' : '') +
        (f.poId ? '' : '<button class="btn sm ghost" data-act="rpclr">변경</button>') +
        '</div>'
      : '<input class="inp" id="r-pq" type="search" placeholder="바코드 끝자리 · 상품명" autocomplete="off"><div id="r-pres"></div>') +
    '</div>'
  );
}
/* 로스 상품: 발주 요청처럼 여러 개 담기 (원제님 2026-12-24) */
function lsProds(f) {
  var L = f.lines || [];
  return (
    '<div class="fld">상품' +
    (L.length ? ' · ' + L.length + '품목' : '') +
    (L.length
      ? '<ul class="olines lsadd">' +
        L.map(
          (l, i) =>
            '<li' +
            (l.id && l.id === LS_NEW ? ' class="new"' : '') +
            '><span>' +
            esc(l.n) +
            (l.br ? ' <small class="muted">' + esc(l.br) + '</small>' : '') +
            '</span><span class="oqx"><input class="inp oq" type="number" inputmode="numeric" min="1" data-lsq="' +
            i +
            '" value="' +
            esc(l.q == null ? '' : l.q) +
            '" aria-label="' +
            esc(l.n) +
            ' 수량"><button class="ib" data-act="rlsrm" data-v="' +
            i +
            '" aria-label="' +
            esc(l.n) +
            ' 삭제">' +
            ic('x') +
            '</button></span></li>',
        ).join('') +
        '</ul>'
      : '') +
    '<div class="opick"><input class="inp" id="r-pq" type="search" placeholder="' +
    (L.length ? '상품 추가' : '상품 찾아 담기') +
    ' · 바코드 끝자리·상품명·브랜드" autocomplete="off" value="' +
    esc(f.pq || '') +
    '"><div id="r-pres">' +
    pickRes(f.pq) +
    '</div></div></div>'
  );
}
var LS_NEW = '';
/* 담기: 같은 상품이면 수량 +1 · 목록이 길어져도 누른 자리는 그대로 */
function lsAdd(it) {
  var f = R.f,
    L = f.lines || (f.lines = []),
    old = L.filter((l) => (it.id ? l.id === it.id : !l.id && l.n === it.n))[0],
    top = function () {
      var e = document.getElementById('r-pres');
      return e ? e.getBoundingClientRect().top : 0;
    },
    y = top();
  if (old) old.q = n0(old.q) + 1;
  else if (L.length >= 50) return toast('한 번에 50품목까지 등록할 수 있어요');
  else L.push({ id: it.id || '', n: it.n, b: String(it.b || '').split(/[,\s]+/)[0] || '', br: it.br || '', q: 1 });
  LS_NEW = it.id || '';
  render();
  LS_NEW = '';
  var pg = document.querySelector('.stmain');
  if (pg) pg.scrollTop += top() - y;
}
function formHTML() {
  var f = R.f,
    h =
      '<div class="row"><button class="btn sm ghost" data-act="rfclose">' +
      ic('back') +
      ' 돌아가기</button></div><div class="ocard rform">';
  if (f.k === 'is') {
    h += '<h3>' + (f.id ? '입고 이슈' : '입고 이슈 기록') + '</h3>';
    if (f.poTitle)
      h +=
        '<p class="small muted" style="margin:0">발주서 · ' +
        esc(f.poTitle) +
        (f.ordQ != null && f.ordQ !== '' ? ' · 발주 ' + f.ordQ + '개' : '') +
        '</p>';
    h += prodPick(f);
    if (f.poId && f.li != null)
      h +=
        '<label class="fld">실제로 들어온 수량 *<input class="inp oq" type="number" min="0" inputmode="numeric" id="rf-got" value="' +
        esc(f.gotQ == null ? '' : f.gotQ) +
        '"><small class="muted">불량·파손이어도 실제로 들어온 개수를 적어요</small></label>';
    h +=
      '<label class="fld">입고일<input class="inp" type="date" id="rf-date" value="' +
      esc(f.date || today()) +
      '"></label><div class="fld">이슈 유형 · 여러 개<div class="ochs">' +
      ISTYPES.map(
        (t) =>
          '<button class="chip" data-act="rftype" data-v="' +
          t +
          '" aria-pressed="' +
          ((f.types || []).indexOf(t) >= 0) +
          '">' +
          t +
          '</button>',
      ).join('') +
      '</div></div><label class="fld">이슈 내용<textarea class="inp" id="rf-note" rows="3" maxlength="500" placeholder="예: 2개 박스째 찌그러짐, 블루 대신 그린으로 옴">' +
      esc(f.note || '') +
      '</textarea></label><div class="fld">사진 · ' +
      (f.ph || []).length +
      '/' +
      MAXPH +
      phHTML(f) +
      '</div>';
    if (f.id)
      h +=
        '<div class="fld">처리 상태<div class="ochs"><button class="chip" data-act="rfst" data-v="open" aria-pressed="' +
        (f.st !== 'done') +
        '">업체 확인 중</button><button class="chip" data-act="rfst" data-v="done" aria-pressed="' +
        (f.st === 'done') +
        '">완료</button></div></div><label class="fld">조치 내용' +
        (f.st === 'done' ? ' · 완료하려면 꼭 적어요 *' : '') +
        '<textarea class="inp" id="rf-res" rows="2" maxlength="500" placeholder="예: 업체에서 2개 추가 발송 / 반송 완료">' +
        esc(f.res || '') +
        '</textarea></label><p class="small muted" style="margin:0">기록 ' +
        esc(who(f.by, f.byN)) +
        ' · ' +
        md(f.at) +
        (f.doneAt ? ' · 완료 ' + esc(who(f.doneBy, f.doneByN)) + ' ' + md(f.doneAt) : '') +
        '</p>';
  } else {
    h +=
      '<h3>' +
      (f.id ? '로스 기록' : '로스 기록하기') +
      '</h3>' +
      lsProds(f) +
      '<div class="fld">사유<div class="ochs">' +
      LTYPES.map(
        (t) =>
          '<button class="chip" data-act="rftype1" data-v="' +
          t +
          '" aria-pressed="' +
          (f.type === t) +
          '">' +
          t +
          '</button>',
      ).join('') +
      '</div></div><label class="fld">상세 사유<input class="inp" id="rf-why" maxlength="120" value="' +
      esc(f.why || '') +
      '" placeholder="예: 진열 중 낙하 파손, 유통기한 경과"></label><div class="fld">사진 · ' +
      (f.ph || []).length +
      '/' +
      maxPh(f) +
      phHTML(f) +
      '</div>';
  }
  h += '<div class="row">';
  /* 지우기는 기록한 사람이나 발주 담당만 (규칙과 같게) */
  if (f.id && (f.by === S.u.uid || isOrderer()))
    h += '<button class="btn ghost" data-act="rfdel">' + (f.del ? '삭제 확인' : '삭제') + '</button>';
  return (
    h +
    '<span class="sp"></span><button class="btn" data-act="rfsave"' +
    (f.up ? ' disabled' : '') +
    '>저장</button></div></div>'
  );
}
function keepF() {
  var f = R.f;
  if (!f) return;
  [
    ['rf-got', 'gotQ'],
    ['rf-date', 'date'],
    ['rf-note', 'note'],
    ['rf-res', 'res'],
    ['rf-why', 'why'],
  ].forEach(function (x) {
    var e = document.getElementById(x[0]);
    if (e) f[x[1]] = e.value;
  });
  if (f.k !== 'ls') return;
  var pq = document.getElementById('r-pq');
  if (pq) f.pq = pq.value;
  document.querySelectorAll('[data-lsq]').forEach(function (e) {
    var l = (f.lines || [])[+e.getAttribute('data-lsq')];
    if (l) l.q = e.value;
  });
}
function pickRes(q) {
  return pickHTML(q, 'rppick');
}
/* 사진 올리기: 다시 그려도 사라지지 않게 body에 하나 */
function pickPhotos() {
  var inp = document.getElementById('r-ph');
  if (!inp) {
    inp = document.createElement('input');
    inp.type = 'file';
    inp.id = 'r-ph';
    inp.accept = 'image/*';
    inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var fs = [].slice.call(inp.files || []);
      inp.value = '';
      if (fs.length) upPhotos(fs);
    });
  }
  inp.click();
}
function upPhotos(files) {
  var f = R.f;
  if (!f) return;
  keepF();
  var room = maxPh(f) - (f.ph || []).length;
  files = files.slice(0, room);
  if (!files.length) return;
  f.up = true;
  render();
  var kind = f.k === 'is' ? 'iss' : 'loss';
  upStockPhotos(files, 'stock/' + kind, upProg).then(
    function (L) {
      if (R.f !== f) return;
      f.ph = (f.ph || []).concat(L);
      f.up = false;
      render();
    },
    function (e) {
      f.up = false;
      toast('사진을 올리지 못했어요 · ' + errMsg(e));
      render();
    },
  );
}

/* ── 클릭 ── */
function rcvActs(a, b, id, v) {
  if (a === 'rv') {
    R.v = v;
    R.more = 0;
    render();
    return true;
  }
  if (a === 'rmore') {
    R.more = (R.more || 40) + 40;
    render();
    return true;
  }
  if (a === 'ropen') {
    save();
    R.sel = v;
    R.delAsk = false;
    R.pol = null;
    R.dirty = false;
    R.extra = false;
    render();
    var pg = document.querySelector('.stmain');
    if (pg) pg.scrollTop = 0;
    return true;
  }
  if (a === 'rpodel') {
    var dp = find(pos(), R.sel);
    if (!dp || !canDel(dp)) return (toast('검수를 시작한 발주서는 지울 수 없어요'), true);
    if (!R.delAsk) {
      R.delAsk = true;
      render();
      return true;
    }
    R.delAsk = false;
    R.dirty = false;
    poDel(dp.id).then(function () {
      R.sel = null;
      R.pol = null;
      toast('발주서를 삭제했어요 · 묶여 있던 발주 요청은 다시 발주 요청에 보여요');
      render();
    }, fail);
    return true;
  }
  if (a === 'rback') {
    R.delAsk = false;
    save();
    R.sel = null;
    R.pol = null;
    render();
    return true;
  }
  if (a === 'rok') {
    var l = R.pol[+v];
    l.st = l.st === 'ok' ? '' : 'ok';
    if (l.st && (l.got === '' || l.got == null)) l.got = l.q;
    dirty();
    render();
    return true;
  }
  if (a === 'rallok') {
    R.pol.forEach(function (l) {
      if (!l.st) {
        l.st = 'ok';
        if (l.got === '' || l.got == null) l.got = l.q;
      }
    });
    dirty();
    render();
    return true;
  }
  if (a === 'ris') {
    var p0 = cur(),
      li = +v,
      l2 = R.pol[li];
    if (l2.iid && find(R.iss, l2.iid)) return rcvActs('risopen', b, id, l2.iid);
    if (l2.st === 'issue') {
      l2.st = '';
      dirty();
      render();
      return true;
    }
    var gq = l2.got === '' || l2.got == null ? null : n0(l2.got),
      ty = [];
    if (l2.x) ty.push('발주에 없는 상품');
    else if (gq != null && gq !== n0(l2.q)) ty.push('수량');
    R.f = {
      k: 'is',
      poId: p0.id,
      poTitle: p0.title || p0.vendor || '',
      li: li,
      id0: l2.id || '',
      n: l2.n,
      b: l2.b || '',
      o: l2.o || '',
      m: l2.m || p0.vendor || '',
      ordQ: l2.q,
      gotQ: l2.got == null ? '' : l2.got,
      types: ty,
      note: '',
      ph: [],
      date: today(),
    };
    render();
    return true;
  }
  if (a === 'rextra') {
    R.extra = !R.extra;
    render();
    return true;
  }
  if (a === 'rxpick') {
    var it = (invItems() || []).filter((x) => x.key === v)[0];
    if (it) {
      R.pol.push({
        id: it.id || '',
        n: it.n,
        b: String(it.b || '').split(/[,\s]+/)[0] || '',
        o: it.o || '',
        m: it.br || '',
        q: 0,
        got: 1,
        st: '',
        x: true,
      });
      R.extra = false;
      dirty();
      render();
    }
    return true;
  }
  if (a === 'rdone') {
    var p1 = cur();
    /* 완료로 표시했는데 받은 수량이 빈 품목이 있으면 막아요 (빈 칸을 '다 받음'으로 보면 부족을 놓쳐요) */
    var emp = (R.pol || []).filter((l) => l.st === 'ok' && (l.got === '' || l.got == null)).length;
    if (emp) return (toast('받은 수량이 빈 품목이 ' + emp + '개 있어요 · 수량을 입력해 주세요'), true);
    clearTimeout(saveT);
    R.dirty = true;
    b.disabled = true;
    save()
      .then(function () {
        var ni = R.pol.filter((x) => x.st === 'issue').length,
          ns = short({ lines: R.pol }).length,
          go = ni || ns;
        return dcol('po')
          .doc(p1.id)
          .update(
            go
              ? { st: 'issue', chkBy: S.u.uid, chkAt: Date.now() }
              : { st: 'done', doneBy: S.u.uid, doneAt: Date.now() },
          )
          .then(function () {
            toast(
              go
                ? (ni ? '이슈 ' + ni + '건' : '부족 품목 ' + ns + '개') + '이 있어 이슈 탭의 업체 확인으로 옮겼어요'
                : '검수를 마쳤어요 · 작업으로 옮겼어요',
            );
            R.sel = null;
            R.v = go ? 'iss' : 'work';
            render();
          });
      })
      .catch(function (e) {
        b.disabled = false;
        fail(e);
      });
    return true;
  }
  if (a === 'rreopen') {
    dcol('po')
      .doc(R.sel)
      .update({ st: 'checking', doneBy: '', doneAt: 0, chkBy: '', chkAt: 0 })
      .then(function () {
        toast('검수를 다시 열었어요');
      }, fail);
    return true;
  }
  if (a === 'rwaitok') {
    dcol('po')
      .doc(v)
      .update({ st: 'done', doneBy: S.u.uid, doneAt: Date.now() })
      .then(function () {
        toast('작업으로 옮겼어요');
        R.sel = null;
        R.v = 'work';
        render();
      }, fail);
    return true;
  }
  if (a === 'rtask') {
    var tp = v.split('|'),
      pp = find(pos(), tp[0]),
      on = tdone(pp, tp[1]),
      up = {};
    up['tasks.' + tp[1]] = on ? FV.delete() : { by: S.u.uid, at: Date.now() };
    if (isEats(pp)) {
      /* 이츠: 둘 다 끝나면 입고 완료(dp eats), 하나라도 풀면 다시 작업으로 */
      var rest = ETASKS.filter((t) => t[0] !== tp[1] && !tdone(pp, t[0])).length;
      if (!on && !rest) up['tasks.dp'] = { by: S.u.uid, at: Date.now(), mode: 'eats' };
      if (on && tdone(pp, 'dp')) up['tasks.dp'] = FV.delete();
    }
    dcol('po').doc(tp[0]).update(up).catch(fail);
    return true;
  }
  if (a === 'rdp') {
    if (held('rdp')) return true;
    var dp2 = v.split('|'),
      p2 = find(pos(), dp2[0]),
      t = Date.now(),
      bt = db.batch(),
      o = { by: S.u.uid, at: t, mode: dp2[1] };
    if (dp2[1] === 'req') {
      var rref = dcol('dpreq').doc();
      o.reqId = rref.id;
      bt.set(rref, {
        poId: p2.id,
        title: p2.title || p2.vendor || '발주서',
        vendor: p2.vendor || '',
        ch: p2.ch || '',
        rcvAt: p2.doneAt || t,
        lines: (p2.lines || [])
          .filter((l) => n0(l.got === '' || l.got == null ? l.q : l.got) > 0)
          .map((l) => ({
            n: l.n,
            o: l.o || '',
            b: l.b || '',
            m: l.m || '',
            q: n0(l.got === '' || l.got == null ? l.q : l.got),
          })),
        memo: '',
        st: 'open',
        by: S.u.uid,
        at: t,
      });
    }
    bt.update(dcol('po').doc(p2.id), { 'tasks.dp': o });
    hold('rdp', bt.commit()).then(function () {
      toast(dp2[1] === 'req' ? 'VMD에 DP 요청했어요 · 입고 완료로 옮겼어요' : '적재 완료 · 입고 완료로 옮겼어요');
    }, fail);
    return true;
  }
  if (a === 'rdpx') {
    var p3 = find(pos(), v),
      d3 = p3.tasks && p3.tasks.dp,
      rq = d3 && d3.reqId ? find(R.dpr, d3.reqId) : null;
    if (rq && rq.st === 'done') return (toast('VMD에서 이미 진열을 마쳐서 취소할 수 없어요'), true);
    var bt2 = db.batch();
    bt2.update(dcol('po').doc(v), { 'tasks.dp': FV.delete() });
    if (rq) bt2.delete(dcol('dpreq').doc(rq.id));
    bt2.commit().catch(fail);
    return true;
  }
  if (a === 'rdec') {
    var dv = v.split('|'),
      rp = find(pos(), dv[0]),
      mk = dv[1] === 'more',
      add = [];
    if (mk) {
      decLines(rp).forEach(function (x) {
        var e = document.querySelector('[data-rmq="' + rp.id + ':' + x.i + '"]'),
          q = e ? Math.round(n0(e.value)) : 0;
        if (q > 0) add.push({ l: x.l, q: q });
      });
      if (!add.length) return (toast('추가로 받을 수량을 1개 이상 입력해 주세요'), true);
    }
    var dmE = document.querySelector('[data-rdm="' + rp.id + '"]'),
      dm = dmE ? dmE.value.trim().slice(0, 300) : '',
      tn = Date.now(),
      tq = add.reduce((s2, x) => s2 + x.q, 0),
      /* 두 사람이 같이 눌러도 한 번만 되게: 모아 두었다가 트랜잭션에서 '아직 업체 확인 중'일 때만 써요 */
      bt3 = {
        ops: [],
        update: function (r, d) {
          this.ops.push((t) => t.update(r, d));
        },
        set: function (r, d) {
          this.ops.push((t) => t.set(r, d));
        },
      },
      cref = mk ? dcol('po').doc() : null,
      res =
        (mk ? '업체 확인 · 추가 입고 ' + tq + '개 예정' : '업체 확인 · 받은 수량으로 입고 확정') +
        (dm ? ' · ' + dm : '');
    bt3.update(
      dcol('po').doc(rp.id),
      Object.assign(mk ? { st: 'done', doneBy: S.u.uid, doneAt: tn, moreId: cref.id } : { st: 'wait' }, {
        decision: mk ? 'more' : 'final',
        decMemo: dm,
        decBy: S.u.uid,
        decAt: tn,
      }),
    );
    (R.iss || [])
      .filter((x) => x.poId === rp.id && x.st !== 'done')
      .forEach(function (x) {
        bt3.update(dcol('iss').doc(x.id), {
          st: 'done',
          res: x.res ? x.res + ' · ' + res : res,
          doneBy: S.u.uid,
          doneAt: tn,
        });
      });
    if (mk) {
      var rd = (rp.round || 1) + 1,
        base = String(rp.title || rp.vendor || '발주서').replace(/\s*·?\s*추가 입고 \(\d+차\)$/, '');
      bt3.set(cref, {
        title: base + ' · 추가 입고 (' + rd + '차)',
        vendor: rp.vendor || '',
        phone: rp.phone || '',
        ch: rp.ch || '',
        memo: dm ? '업체 확인 메모 · ' + dm : '',
        file: rp.file || '',
        date: rp.date || today(),
        eta: '',
        parent: rp.id,
        root: rp.root || rp.id,
        round: rd,
        lines: add.map(function (x) {
          var l = x.l,
            o2 = {};
          ['id', 'n', 'b', 'o', 'm', 'p', 'img', 'e'].forEach(
            (k) => l[k] !== undefined && l[k] !== '' && (o2[k] = l[k]),
          );
          o2.q = x.q;
          o2.got = '';
          o2.st = '';
          return o2;
        }),
        st: 'open',
        by: S.u.uid,
        at: tn,
      });
    }
    b.disabled = true;
    var pref = dcol('po').doc(rp.id);
    db.runTransaction(function (tx) {
      return tx.get(pref).then(function (d) {
        if (!d.exists || d.data().st !== 'issue' || d.data().moreId) throw new Error('이미 처리된 항목이에요');
        bt3.ops.forEach((f) => f(tx));
      });
    }).then(
      function () {
        toast(mk ? '추가 입고 ' + tq + '개를 검수에 올렸어요' : '받은 수량으로 확정 · 검수의 완료 대기로 옮겼어요');
      },
      function (e) {
        b.disabled = false;
        fail(e);
      },
    );
    return true;
  }
  if (a === 'risf') {
    R.isf = v;
    render();
    return true;
  }
  if (a === 'risnew') {
    R.f = { k: 'is', types: [], ph: [], date: today() };
    render();
    return true;
  }
  if (a === 'risopen') {
    var x0 = find(R.iss, v);
    if (x0) {
      R.f = JSON.parse(JSON.stringify(x0));
      R.f.k = 'is';
      render();
    }
    return true;
  }
  if (a === 'rlsnew') {
    R.f = { k: 'ls', type: '', lines: [], ph: [], date: today() };
    render();
    return true;
  }
  if (a === 'rlsopen') {
    var y0 = find(R.loss, v);
    if (y0) {
      R.f = JSON.parse(JSON.stringify(y0));
      R.f.k = 'ls';
      R.f.lines = lossLines(R.f).map((l) => Object.assign({}, l));
      if (R.f.type === '업체 반송' || R.f.type === '폐기') R.f.type = '';
      render();
    }
    return true;
  }
  /* 로스 처리 단계 (원제님 2026-12-17) · 다시 누르면 풀림 */
  if (a === 'rlsstep' || a === 'rlshow') {
    var sp = v.split('|'),
      lr = find(R.loss, sp[0]);
    if (!lr) return true;
    var lu = {},
      now = Date.now();
    if (a === 'rlshow') {
      if (howOf(lr) === sp[1]) Object.assign(lu, { how: '', howBy: '', howAt: 0 });
      else Object.assign(lu, { how: sp[1], howBy: S.u.uid, howAt: now });
    } else if (sp[1] === 'vc') lu.vc = lr.vc ? FV.delete() : { by: S.u.uid, at: now };
    else if (sp[1] === 'fin') {
      /* 예전 관리자 처리 완료(done)는 관리자만 풀 수 있어요 (규칙) */
      if (!lr.fin && lr.done) return (toast('예전에 관리자가 처리 완료한 기록이에요'), true);
      lu.fin = lr.fin ? FV.delete() : { by: S.u.uid, at: now };
    } else if (sp[1] === 'ded')
      Object.assign(lu, lr.ded ? { ded: false, dedBy: '', dedAt: 0 } : { ded: true, dedBy: S.u.uid, dedAt: now });
    dcol('loss').doc(lr.id).update(lu).catch(fail);
    return true;
  }
  if (a === 'rlscm') return (cmAdd(v), true);
  if (a === 'rlscmdel') {
    var cp = v.split('|');
    cmDel(cp[0], cp[1]);
    return true;
  }
  if (a === 'rlscmall') {
    CM_ALL[v] = !CM_ALL[v];
    render();
    return true;
  }
  if (a === 'rfclose') {
    R.f = null;
    render();
    return true;
  }
  if (a === 'rftype') {
    keepF();
    var T = R.f.types || (R.f.types = []),
      k = T.indexOf(v);
    if (k >= 0) T.splice(k, 1);
    else T.push(v);
    render();
    return true;
  }
  if (a === 'rftype1') {
    keepF();
    R.f.type = v;
    render();
    return true;
  }
  if (a === 'rfst') {
    keepF();
    R.f.st = v;
    render();
    return true;
  }
  if (a === 'rpclr') {
    keepF();
    R.f.n = R.f.b = R.f.id0 = '';
    render();
    return true;
  }
  if (a === 'rppick') {
    keepF();
    var it2 = (invItems() || []).filter((x) => x.key === v)[0];
    if (it2 && R.f.k === 'ls') return (lsAdd(it2), true);
    if (it2) {
      R.f.n = it2.n;
      R.f.b = String(it2.b || '').split(/[,\s]+/)[0] || '';
      R.f.id0 = it2.id || '';
      R.f.m = R.f.m || it2.br || '';
    }
    render();
    return true;
  }
  if (a === 'rlsrm') {
    keepF();
    R.f.lines.splice(+v, 1);
    render();
    return true;
  }
  if (a === 'rphadd') return (pickPhotos(), true);
  if (a === 'rphrm') {
    keepF();
    var gone = R.f.ph.splice(+v, 1)[0],
      saved = R.f.id ? find(R.f.k === 'is' ? R.iss : R.loss, R.f.id) : null;
    /* 저장된 기록에 없는(방금 올린) 사진이면 파일도 지워요 (버킷에 주인 없이 남지 않게) */
    if (gone && gone.p && !((saved && saved.ph) || []).some((x) => x.p === gone.p))
      stor
        .ref(gone.p)
        .delete()
        .catch(function () {});
    render();
    return true;
  }
  if (a === 'rfdel') {
    var f0 = R.f;
    if (!f0.del) {
      f0.del = true;
      render();
      return true;
    }
    dcol(f0.k === 'is' ? 'iss' : 'loss')
      .doc(f0.id)
      .delete()
      .then(function () {
        /* 기록의 사진 파일도 같이 지워요 (실패해도 기록은 지워요) */
        (f0.ph || []).forEach(function (x) {
          if (x.p)
            stor
              .ref(x.p)
              .delete()
              .catch(function () {});
        });
        R.f = null;
        toast('삭제했어요');
        render();
      }, fail);
    return true;
  }
  if (a === 'rfsave') return (saveForm(b), true);
  return false;
}
function saveForm(btn) {
  keepF();
  var f = R.f,
    t = Date.now();
  if (f.k === 'is') {
    if (!f.n) return toast('상품을 선택해 주세요');
    if (!(f.types || []).length) return toast('이슈 유형을 선택해 주세요');
    if (f.poId && f.li != null && (f.gotQ === '' || f.gotQ == null)) return toast('실제로 들어온 수량을 입력해 주세요');
    if (f.id && f.st === 'done' && !String(f.res || '').trim()) return toast('완료하려면 조치 내용을 입력해 주세요');
    var o = {
      poId: f.poId || '',
      poTitle: f.poTitle || '',
      li: f.li == null ? null : f.li,
      pid: f.id0 || f.pid || '',
      n: f.n,
      b: f.b || '',
      o: f.o || '',
      m: f.m || '',
      date: f.date || today(),
      ordQ: f.ordQ == null ? '' : f.ordQ,
      gotQ: f.gotQ === '' || f.gotQ == null ? '' : n0(f.gotQ),
      types: f.types || [],
      note: String(f.note || '').slice(0, 500),
      ph: f.ph || [],
      st: f.st || 'open',
      res: String(f.res || '').slice(0, 500),
      updatedAt: t,
    };
    if (f.id && f.st === 'done' && !f.doneAt) {
      o.doneBy = S.u.uid;
      o.doneAt = t;
    }
    var ref = f.id ? dcol('iss').doc(f.id) : dcol('iss').doc();
    if (!f.id) {
      o.by = S.u.uid;
      o.at = t;
    }
    if (held('iss')) return;
    btn.disabled = true;
    hold('iss', f.id ? ref.update(o) : ref.set(o)).then(
      function () {
        /* 검수 중인 줄에 이슈 표시 */
        if (f.poId && f.li != null && R.pol && R.polId === f.poId && R.pol[f.li]) {
          var l = R.pol[f.li];
          l.st = 'issue';
          l.iid = ref.id;
          l.note = (f.types || []).join(', ');
          if (o.gotQ !== '') l.got = o.gotQ;
          dirty();
        }
        R.f = null;
        toast('이슈를 저장했어요');
        render();
      },
      function (e) {
        btn.disabled = false;
        fail(e);
      },
    );
    return;
  }
  var L = (f.lines || []).map((l) => ({
    id: l.id || '',
    n: l.n || '',
    b: l.b || '',
    br: l.br || '',
    q: Math.round(n0(l.q)),
  }));
  if (!L.length) return toast('상품을 선택해 주세요');
  var bad = L.filter((l) => !(l.q > 0))[0];
  if (bad) return toast(bad.n + ' 수량을 1개 이상 입력해 주세요');
  if (!f.type) return toast('사유를 선택해 주세요');
  var o2 = {
    type: f.type,
    lines: L,
    /* 예전 버전 앱도 읽게: 첫 상품 · 합계 수량 */
    pid: L[0].id,
    n: L[0].n + (L.length > 1 ? ' 외 ' + (L.length - 1) + '품목' : ''),
    b: L[0].b,
    q: L.reduce((a, l) => a + l.q, 0),
    date: f.id ? f.date || today() : today() /* 날짜는 고르지 않고 등록한 날 (원제님 2026-12-17) */,
    why: String(f.why || '').slice(0, 120),
    ph: f.ph || [],
    updatedAt: t,
  };
  var ref2 = f.id ? dcol('loss').doc(f.id) : dcol('loss').doc();
  if (!f.id) {
    o2.by = S.u.uid;
    o2.at = t;
  }
  if (held('loss')) return;
  btn.disabled = true;
  hold('loss', f.id ? ref2.update(o2) : ref2.set(o2)).then(
    function () {
      R.f = null;
      toast('로스를 저장했어요' + (L.length > 1 ? ' · ' + L.length + '품목' : ''));
      render(); /* 새로 등록한 카드가 맨 위에 보이게 */
      var pg = document.querySelector('.stmain');
      if (pg && !f.id) pg.scrollTop = 0;
    },
    function (e) {
      btn.disabled = false;
      fail(e);
    },
  );
}
/* 로스 댓글: Enter 로 등록 (한글 조합 중 Enter 는 빼고) */
document.addEventListener('keydown', function (ev) {
  var t = ev.target,
    id = t && t.getAttribute && t.getAttribute('data-lscm');
  if (!id || ev.key !== 'Enter' || ev.isComposing || ev.keyCode === 229) return;
  ev.preventDefault();
  cmAdd(id);
});
document.addEventListener('input', function (ev) {
  var t = ev.target;
  if (!t) return;
  if (t.hasAttribute && t.hasAttribute('data-rgot') && R.pol) {
    var i = +t.getAttribute('data-rgot'),
      l = R.pol[i];
    if (!l) return;
    l.got = t.value === '' ? '' : Math.max(0, Math.round(n0(t.value)));
    var d = l.got !== '' && l.got !== n0(l.q),
      e = document.getElementById('rd-' + i);
    if (e) {
      e.textContent = d ? (l.got - n0(l.q) > 0 ? '+' : '') + (l.got - n0(l.q)) : '';
      e.className = 'small ' + (d ? 'warnt' : 'muted');
    }
    dirty();
  }
  if (t.id === 'r-pq') {
    var r = document.getElementById('r-pres');
    if (R.f && R.f.k === 'ls') R.f.pq = t.value;
    if (r) r.innerHTML = pickRes(t.value);
  }
  if (t.id === 'r-xq') {
    var r2 = document.getElementById('r-xres');
    if (r2) r2.innerHTML = pickRes(t.value).replace(/data-act="rppick"/g, 'data-act="rxpick"');
  }
  if (t.id === 'r-q') {
    R.q = t.value;
    var keep = t.selectionStart;
    render();
    var e2 = document.getElementById('r-q');
    if (e2) {
      e2.focus();
      try {
        e2.setSelectionRange(keep, keep);
      } catch {}
    }
  }
});
function rcvGo(v, sel) {
  R.v = v || 'chk';
  R.sel = sel || null;
  R.f = null;
}
/* 로스/이동 메뉴의 로스 칸 (move.js · 원제님 2026-12-09: 입고/검수에서 옮김) */
function lossView() {
  return R.f && R.f.k === 'ls' ? formHTML() : lossHTML();
}
export { rcvHTML, rcvActs, startRcv, rcvBadge, rcvGo, lossView };
