/* 📘 매뉴얼 (원제님 2026-12-30 '앱 내에 노션같은 페이지') — 홈 목록 프로젝트 아래
   안 = [매장 매뉴얼] · [소담 앱 사용설명서] · [A to Z](고른 것만 펼침). 전 직원이 읽고, 수정은 관리자만
   PC = 왼쪽 목차(검색·소제목) + 오른쪽 내용 · 휴대폰 = 목차 → 내용 한 화면씩
   보고 있는 페이지 = S.view {k:'man', t: 페이지id} (t 로 두면 PC 에서 페이지를 바꿔도 목차 자리가 그대로예요)
   수정 = manualed.js · 가져오기 = manualimp.js · 사용설명서 자동 수정 = manualauto.js (서로 부르지 않고 여기서 골라 그려요) */
import { onActs } from './acts.js';
import { S, isAdmin, narrow, nameOf } from './state.js';
import { esc, ms } from './util.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { on as featOn } from './feat.js';
import { stopConv } from './conv.js';
import { calm } from './motion.js';
import { M, startManual, loadGuide, page, blocksHTML } from './manualcore.js';
import { autoNote } from './manualauto.js';
import { editHTML, editNew, editOpen } from './manualed.js';
import { impHTML } from './manualimp.js';
import { GROUPS, flat, opened, shown, kids, find, holders, plain } from '../../functions/manualrules.js';

var OPN = null; /* 지난번에 펼쳐져 있던 페이지 {id: 1} (바뀐 때만 움직이게) */
var FO = {}; /* 직접 접거나 펼친 페이지 {id: 펼침} */
var GO = null; /* 그린 뒤 갈 자리 {id, i} */
function manSideHTML() {
  if (!featOn('manual')) return '';
  return (
    '<button class="si' +
    (S.view && S.view.k === 'man' ? ' on' : '') +
    '" data-act="manual"><span class="hash">📘</span><span class="nm">매뉴얼</span></button>'
  );
}
function first() {
  for (var i = 0; i < GROUPS.length; i++) {
    var L = flat(M.P, GROUPS[i][0]);
    if (L.length) return L[0][0].id;
  }
  return '';
}
/* 지금 볼 페이지 (PC 는 고르지 않았으면 첫 페이지 · 휴대폰은 목차) */
function curId() {
  var id = (S.view && S.view.t) || '';
  return id && page(id) ? id : narrow() ? '' : first();
}
function dateTx(t) {
  var d = new Date(ms(t)),
    y = d.getFullYear();
  return (y !== new Date().getFullYear() ? y + '년 ' : '') + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
}
/* 아래로 펼칠 것(하위 페이지 · PC 는 소제목도)이 있는 페이지 → 이름 오른쪽에 화살표 */
function secs(p) {
  return !narrow() && (p.b || []).some((b) => b.t === 'h2' && !b.d);
}
function canFold(p) {
  return kids(M.P, p.g, p.id).length > 0 || secs(p);
}
/* 소제목은 보고 있는 페이지에서만 펼쳐요 */
function isOpen(p, open, on) {
  return open.has(p.id) && (on || kids(M.P, p.g, p.id).length > 0);
}
function fold(p) {
  var L = flat(M.P, p.g);
  FO[p.id] = !isOpen(p, opened(L, p.g, curId(), FO), p.id === curId());
  render();
}
/* 목차 (검색할 땐 이 안만 바꿔요: 한글 입력이 끊기지 않게) */
function tocBody() {
  if (M.q.trim()) {
    var R = find(M.P, M.q);
    return (
      '<p class="mnnote">' +
      (R.length ? '검색 결과 ' + R.length + '개' : '일치하는 내용이 없어요') +
      '</p>' +
      (R.length
        ? '<div class="mngr">' +
          R.map(
            (r) =>
              '<button class="mnrow mnhit" data-act="mnopen" data-id="' +
              esc(r.p.id) +
              '" data-v="' +
              r.i +
              '"><span><b>' +
              esc(((r.p.ic || '') + ' ' + r.p.t).trim()) +
              '</b>' +
              (r.s ? '<small>' + esc(r.s) + '</small>' : '') +
              '</span></button>',
          ).join('') +
          '</div>'
        : '')
    );
  }
  var id = curId(),
    old = OPN;
  OPN = {};
  return GROUPS.map(function (g) {
    var A = flat(M.P, g[0]),
      open = opened(A, g[0], id, FO),
      L = shown(A, open);
    if (!L.length) return '';
    return (
      '<h4>' +
      g[1] +
      '</h4><div class="mngr">' +
      L.map(function (x) {
        var p = x[0],
          on = p.id === id,
          op = canFold(p) && isOpen(p, open, on),
          mv = (k) => (old && !old[k] ? ' mv-open' : '');
        if (op) OPN[p.id] = 1;
        return (
          '<div class="mnrw' +
          (x[1] ? mv(p.up) : '') +
          '"><button class="mnrow' +
          (on ? ' on' : '') +
          (x[1] ? ' sub' : '') +
          '" data-act="mnopen" data-id="' +
          esc(p.id) +
          '"' +
          (on ? ' aria-current="page"' : '') +
          '><span>' +
          esc(((p.ic || '') + ' ' + p.t).trim()) +
          '</span>' +
          (narrow() && !canFold(p) ? ic('chev') : '') +
          '</button>' +
          (canFold(p)
            ? '<button class="mnfo' +
              (old && !!old[p.id] !== op ? ' mv' : '') +
              '" data-act="mnfold" data-id="' +
              esc(p.id) +
              '" aria-expanded="' +
              op +
              '" aria-label="' +
              esc(p.t) +
              (op ? ' 접기' : ' 펼치기') +
              '">' +
              ic('chev') +
              '</button>'
            : '') +
          '</div>' +
          (on && op && !narrow()
            ? (p.b || [])
                .map((b, i) =>
                  b.t === 'h2' && !b.d
                    ? '<button class="mnrow h' +
                      mv(p.id) +
                      '" data-act="mnsec" data-v="' +
                      i +
                      '"><span>' +
                      esc(plain(b.x)) +
                      '</span></button>'
                    : '',
                )
                .join('')
            : '')
        );
      }).join('') +
      '</div>'
    );
  }).join('');
}
function tocHTML() {
  return (
    '<nav class="mntoc" data-sk="man:toc" aria-label="매뉴얼 목차"><input class="inp" id="mn-q" type="search" placeholder="매뉴얼 검색" aria-label="매뉴얼 검색" autocomplete="off" value="' +
    esc(M.q) +
    '"><div id="mn-toc">' +
    tocBody() +
    '</div></nav>'
  );
}
function pageHTML(p) {
  var sub = kids(M.P, p.g, p.id);
  return (
    '<article class="mnpg" data-sk="man:' +
    esc(p.id) +
    '"><div class="mnin"><h1>' +
    esc(((p.ic || '') + ' ' + p.t).trim()) +
    '</h1><p class="mnby">' +
    esc([p.by ? nameOf(p.by) : '', p.at ? dateTx(p.at) + ' 수정' : ''].filter(Boolean).join(' · ')) +
    '</p>' +
    autoNote(p) +
    blocksHTML(p) +
    (sub.length
      ? '<div class="mngr mnsubs">' +
        sub
          .map(
            (s) =>
              '<button class="mnrow" data-act="mnopen" data-id="' +
              esc(s.id) +
              '"><span>' +
              esc(((s.ic || '') + ' ' + s.t).trim()) +
              '</span>' +
              ic('chev') +
              '</button>',
          )
          .join('') +
        '</div>'
      : '') +
    '</div></article>'
  );
}
function topHTML(p) {
  var ad = isAdmin(),
    m = narrow();
  return (
    '<div class="top"><button class="back" data-act="' +
    (p && m ? 'mnback' : 'back') +
    '" aria-label="' +
    (p && m ? '목차로' : '목록으로') +
    '">' +
    ic('back') +
    '</button><h2>매뉴얼</h2><span class="sp"></span>' +
    (ad && (!m || !p)
      ? '<button class="btn sm ghost" data-act="mnimp">가져오기</button><button class="btn sm ghost" data-act="mnnew">' +
        ic('plus') +
        ' 페이지</button>'
      : '') +
    (ad && p ? '<button class="btn sm ghost" data-act="mnedit" data-id="' + esc(p.id) + '">수정</button>' : '') +
    '</div>'
  );
}
function manualHTML() {
  startManual();
  if (M.ed) return editHTML();
  if (M.imp) return impHTML();
  var p = page(curId());
  if (!M.ok || !M.P.length)
    return (
      topHTML(null) +
      '<div class="empty">' +
      (M.err
        ? '매뉴얼을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.'
        : !M.ok
          ? '매뉴얼을 불러오는 중…'
          : isAdmin()
            ? '아직 페이지가 없어요. 가져오기나 + 페이지로 시작해요.'
            : '아직 등록된 매뉴얼이 없어요.') +
      '</div>'
    );
  if (GO) setTimeout(jump);
  if (narrow()) return topHTML(p) + (p ? pageHTML(p) : tocHTML());
  return topHTML(p) + '<div class="mnbox">' + tocHTML() + (p ? pageHTML(p) : '') + '</div>';
}
/* 검색 결과·소제목 자리로 (접힌 칸 안이면 펼치고) */
function jump() {
  var g = GO;
  GO = null;
  if (!g) return;
  var e = document.querySelector('#app .mnpg [data-b="' + g.i + '"]'),
    box = e && e.closest('.mnpg');
  if (!e) return;
  box.scrollTo({
    top: e.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 16,
    behavior: g.soft && !calm() ? 'smooth' : 'auto',
  });
  if (g.soft) return;
  e.classList.add('mnhl');
  setTimeout(() => e.classList.remove('mnhl'), 1600);
}
function openPage(id, i) {
  var p = page(id);
  if (!p) return;
  if (i >= 0) {
    holders(p.b, i).forEach((j) => (M.open[id + ':' + j] = true));
    GO = { id: id, i: i };
  }
  delete FO[id];
  stopConv();
  S.tab = 'home';
  S.calDay = false;
  S.view = { k: 'man', t: id, sub: !!p.up };
  S.pane = 'conv';
  render();
}
function manActs(a, b, id, v) {
  if (a === 'manual') {
    stopConv();
    S.calDay = false;
    /* 수정하던 것이 있으면 그 화면 그대로 */
    S.view = { k: 'man', t: M.ed ? M.ed.id : M.back || '' };
    M.back = '';
    S.pane = 'conv';
    if (M.err) M.ok = false;
    else if (M.D) loadGuide(); /* 지난번에 설명서를 못 읽었으면 다시 */
    render();
    return true;
  }
  if (a === 'mnopen') {
    var q = page(id);
    /* 보고 있는 페이지를 목차에서 다시 누르면 접고 펼쳐요 (원제님 2026-12-31) */
    if (q && !v && !narrow() && id === curId() && b.closest('.mntoc') && canFold(q)) fold(q);
    else openPage(id, v ? +v : -1);
    return true;
  }
  if (a === 'mnfold') {
    var r = page(id);
    if (!r) return true;
    /* 소제목만 있는 다른 페이지 = 그 페이지를 열면서 펼쳐요 */
    if (id !== curId() && !kids(M.P, r.g, id).length) openPage(id, -1);
    else fold(r);
    return true;
  }
  if (a === 'mnsec') {
    GO = { i: +v, soft: true };
    jump();
    return true;
  }
  if (a === 'mnback') {
    var p = page(curId());
    S.view = p && p.up && page(p.up) ? { k: 'man', t: p.up, sub: !!page(p.up).up } : { k: 'man', t: '' };
    render();
    return true;
  }
  if (a === 'mnedit' && isAdmin()) {
    editOpen(page(id));
    return true;
  }
  if (a === 'mnnew' && isAdmin()) {
    editNew(page(curId()));
    return true;
  }
  return false;
}
document.addEventListener('input', function (ev) {
  if (!ev.target || ev.target.id !== 'mn-q') return;
  M.q = ev.target.value;
  var e = document.getElementById('mn-toc');
  if (e) e.innerHTML = tocBody();
});
onActs('manual', 79, manActs);
export { manSideHTML, manualHTML };
