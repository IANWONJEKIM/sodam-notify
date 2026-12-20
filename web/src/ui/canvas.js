/* 캔버스 그리기: PC 오른쪽 칸 · 휴대폰 한 화면 */
import { ic } from './icons.js';
import { esc, ms, hm, dayLabel } from '../util.js';
import { nameOf, narrow, chan, dm, dmName, typingIn, redoLater, S } from '../state.js';
import { fmt } from './common.js';
import { grow } from './compose.js';

var TL = { h1: '큰 제목', h2: '작은 제목', p: '글', li: '목록', ck: '체크', hr: '구분선' },
  TI = { h1: 'H1', h2: 'H2', p: '¶', li: '•', ck: '☑', hr: '—' },
  TO = { h1: '큰 제목으로', h2: '작은 제목으로', p: '글로', li: '목록으로', ck: '체크로', hr: '구분선으로' };

function when(t) {
  var d = dayLabel(t);
  return (d === '오늘' ? '' : d + ' ') + hm(t);
}
function cvTitle() {
  var v = S.view;
  if (!v) return '';
  if (v.k === 'c') return '# ' + ((chan(v.id) || {}).name || '');
  var d = dm(v.id);
  return d ? dmName(d) : '';
}
function lastLine() {
  var last = null;
  S.cvb.forEach(function (b) {
    if (b.at && (!last || ms(b.at) > ms(last.at))) last = b;
  });
  return last ? '마지막 수정: ' + esc(nameOf(last.by)) + ' · ' + when(last.at) : '';
}
function addBar(after) {
  return (
    '<div class="cvadd" role="group" aria-label="줄 추가">' +
    ['h1', 'p', 'li', 'ck', 'hr']
      .map(function (t) {
        return (
          '<button class="btn sm ghost" data-act="cvadd" data-v="' +
          t +
          '"' +
          (after ? ' data-id="' + esc(after) + '"' : '') +
          '><span class="cvi">' +
          TI[t] +
          '</span>' +
          TL[t] +
          '</button>'
        );
      })
      .join('') +
    '</div>'
  );
}
function menuHTML(b, i) {
  var h = '<div class="cvmenu">';
  h +=
    '<button class="btn sm ghost" data-act="cvup" data-id="' +
    esc(b.id) +
    '"' +
    (i === 0 ? ' disabled' : '') +
    '>↑ 위로</button><button class="btn sm ghost" data-act="cvdown" data-id="' +
    esc(b.id) +
    '"' +
    (i === S.cvb.length - 1 ? ' disabled' : '') +
    '>↓ 아래로</button>';
  ['h1', 'h2', 'p', 'li', 'ck', 'hr'].forEach(function (t) {
    if (t !== b.t)
      h +=
        '<button class="btn sm ghost" data-act="cvtype" data-id="' +
        esc(b.id) +
        '" data-v="' +
        t +
        '"><span class="cvi">' +
        TI[t] +
        '</span>' +
        TO[t] +
        '</button>';
  });
  h +=
    '<button class="btn sm ' +
    (S.cvDel === b.id ? 'danger' : 'ghost') +
    '" data-act="cvdel" data-id="' +
    esc(b.id) +
    '">' +
    (S.cvDel === b.id ? '정말 지울까요?' : '🗑 지우기') +
    '</button></div>';
  return h;
}
function blockHTML(b, i) {
  var id = esc(b.id),
    ed = S.cvEdit === b.id,
    h = '<div class="cvb t-' + b.t + (ed ? ' ed' : '') + (b.done ? ' done' : '') + '" data-id="' + id + '">';
  if (b.t === 'ck')
    h +=
      '<button class="cvck" data-act="cvck" data-id="' +
      id +
      '" role="checkbox" aria-checked="' +
      !!b.done +
      '" aria-label="' +
      esc(b.text || '체크') +
      '">' +
      (b.done ? '✓' : '') +
      '</button>';
  if (b.t === 'li') h += '<span class="cvdot" aria-hidden="true">•</span>';
  h += '<div class="cvbody">';
  if (b.t === 'hr') h += '<hr>';
  else if (ed)
    h +=
      '<textarea id="cve" class="cve" data-id="' +
      id +
      '" rows="1" maxlength="2000" placeholder="' +
      TL[b.t] +
      ' 쓰기 · *굵게* _기울임_ ~취소선~">' +
      esc(b.text) +
      '</textarea><div class="cvedbar"><span class="small muted">' +
      (narrow() ? '' : 'Enter 다음 줄 · Shift+Enter 줄 바꿈 · Esc 끝') +
      '</span><button class="btn sm" data-act="cvdone" data-id="' +
      id +
      '">완료</button></div>';
  else
    h +=
      '<div class="cvtx tx" data-act="cvedit" data-id="' +
      id +
      '" role="button" tabindex="0" title="눌러서 고치기">' +
      (b.text ? fmt(b.text) : '<span class="muted">' + TL[b.t] + '</span>') +
      '</div>';
  if (b.t === 'ck' && b.done && b.doneBy)
    h +=
      '<div class="cvwho small muted">✓ ' + esc(nameOf(b.doneBy)) + (b.doneAt ? ' · ' + when(b.doneAt) : '') + '</div>';
  h +=
    '</div><button class="cvmore" data-act="cvmenu" data-id="' +
    id +
    '" aria-label="줄 메뉴" aria-expanded="' +
    (S.cvMenu === b.id) +
    '">' +
    ic('more') +
    '</button></div>';
  if (S.cvMenu === b.id) h += menuHTML(b, i);
  return h;
}
function bodyHTML() {
  if (!S.cvLoaded) return '<p class="muted cvempty">불러오는 중…</p>';
  var h = '';
  if (!S.cvb.length)
    h +=
      '<div class="cvempty"><p><b>아직 비어 있어요</b></p><p class="muted small">공지·체크리스트·매장 메모처럼 같이 보는 글을 적어 두세요. 아래에서 첫 줄을 추가해요.</p></div>';
  S.cvb.forEach(function (b, i) {
    h += blockHTML(b, i);
  });
  return h + addBar();
}
function canvasHTML() {
  return (
    '<div class="top"><button class="back" data-act="tclose" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>캔버스 <span class="small muted">' +
    esc(cvTitle()) +
    '</span></h2><button class="btn sm ghost" data-act="tclose" style="' +
    (narrow() ? 'display:none' : '') +
    '">닫기</button></div><div class="page canvas"><div class="cvlast small muted" id="cvlast">' +
    lastLine() +
    '</div><div id="cvbody">' +
    bodyHTML() +
    '</div></div>'
  );
}
/* 캔버스만 다시 그리기 · 고치던 글과 커서는 그대로 */
function renderCanvas() {
  var el = document.getElementById('cvbody');
  if (!el || !S.cv) return;
  /* 캔버스 줄을 고치는 중이면 다 친 뒤에 (다른 사람이 고친 줄이 와도 내 입력칸은 그대로) */
  if (typingIn(el)) return redoLater('canvas', renderCanvas);
  var t = document.getElementById('cve'),
    keep = t
      ? { id: t.getAttribute('data-id'), v: t.value, f: document.activeElement === t, s: t.selectionStart }
      : null,
    sc = el.closest('.page'),
    top = sc ? sc.scrollTop : 0;
  el.innerHTML = bodyHTML();
  var l = document.getElementById('cvlast');
  if (l) l.innerHTML = lastLine();
  if (sc) sc.scrollTop = top;
  t = document.getElementById('cve');
  if (!t) return;
  if (keep && keep.id === t.getAttribute('data-id')) {
    t.value = keep.v;
    grow(t);
    if (keep.f) {
      t.focus();
      try {
        t.setSelectionRange(keep.s, keep.s);
      } catch {}
    }
    return;
  }
  /* 방금 고치기 시작한 줄: 커서를 글 끝으로 */
  grow(t);
  t.focus();
  t.setSelectionRange(t.value.length, t.value.length);
  if (t.scrollIntoView) t.scrollIntoView({ block: 'nearest' });
}

export { canvasHTML, renderCanvas };
