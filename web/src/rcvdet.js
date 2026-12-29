/* 📥 입고 화면 (rcv.js 에서 나눔) — 확인 전 · 작업 중 · 완료 · 발주서 하나의 입고/검수 */
import {
  ETASKS,
  isEats,
  tdone,
  pos,
  chkPO,
  waitPO,
  stat,
  poCard,
  R,
  find,
  workPO,
  canDel,
  moreOf,
  round,
  cur,
  fail,
} from './rcvcore.js';
import { dk, today, esc, md, safeUrl, n0 } from './util.js';
import { ic } from './ui/icons.js';
import { on as featOn } from './feat.js';
import { who, chPill } from './opswho.js';
import { dcol } from './store.js';
import { db } from './firebase.js';

var TASKS = [
  ['reg', '상품 등록'],
  ['pos', 'POS 재고 입력'],
  ['bc', '바코드'],
  ['pop', 'POP'],
];
function tasksOf(p) {
  return isEats(p) ? ETASKS : TASKS;
}

function day(t) {
  return !t ? '' : typeof t === 'number' ? dk(new Date(t)) : String(t).slice(0, 10);
}
function ago(t) {
  var k = day(t);
  if (!k) return 0;
  return Math.max(0, Math.round((new Date(today() + 'T00:00:00') - new Date(k + 'T00:00:00')) / 86400000));
}
function tleft(p) {
  if (isEats(p)) return ETASKS.filter((t) => !tdone(p, t[0])).length;
  return TASKS.filter((t) => !tdone(p, t[0])).length + (tdone(p, 'dp') ? 0 : 1);
}
function donePO() {
  return pos().filter((p) => p.st === 'done' && tdone(p, 'dp'));
}
function chkHTML() {
  var W = waitPO(),
    L = chkPO().sort((a, b) => (a.eta || a.date || '').localeCompare(b.eta || b.date || ''));
  var h =
    '<details class="rhelp small muted"><summary>사용법</summary>받은 수량을 입력하고 품목마다 <b>완료</b> 또는 <b>이슈</b>를 눌러요. 다 확인하면 <b>검수 완료</b>.</details>';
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
    (l.xn ? '<small class="muted rle">발주서 표기 · ' + esc(l.xn) + '</small>' : '') +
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

export { chkHTML, workHTML, doneHTML, detailHTML, saveT, dirty, save };
