/* ✏️ 입력창 (서식 막대·보내기·예약·투표 버튼) · 글 넣기 도우미 · 칸 늘리기 — 검수 2단계 2026-12-20 ui/common.js 에서 나눔 */
import { on as featOn } from '../feat.js';
import { schedBarHTML } from '../sched.js';
import { ic } from './icons.js';
import { esc } from '../util.js';
import { prefs } from '../people.js';
import { narrow, roProj, S } from '../state.js';

/* 서식 막대: PC는 늘 보이고, 휴대폰은 + 메뉴에서 켤 때만 (키보드 위 공간 아끼기) */
var FB = [
  ['b', '<b>B</b>', '굵게 (*글*)'],
  ['i', '<i>I</i>', '기울임 (_글_)'],
  ['s', '<s>S</s>', '취소선 (~글~)'],
  ['ul', '•', '목록 (- )'],
  ['ol', '1.', '번호 목록 (1. )'],
  ['q', '❝', '인용 (> )'],
  ['code', '&lt;/&gt;', '코드 (`글`)'],
  ['pre', '▤', '코드 상자 (```)'],
];
function fbarHTML(id) {
  return (
    '<div class="fbar" role="toolbar" aria-label="서식"' +
    (narrow() && !S.fbar ? ' hidden' : '') +
    '>' +
    FB.map(function (f) {
      return (
        '<button data-act="fmt" data-v="' +
        f[0] +
        '" data-t="' +
        id +
        '" title="' +
        f[2] +
        '" aria-label="' +
        f[2] +
        '">' +
        f[1] +
        '</button>'
      );
    }).join('') +
    '</div>'
  );
}
function compHTML(id, ph) {
  /* 완료된 프로젝트: 입력칸 대신 안내 한 줄 */
  if (roProj() && /^(ta|tta|tkc)$/.test(id))
    return '<div class="robar">' + '✅ 완료된 프로젝트예요 · 읽기만 할 수 있어요' + '</div>';
  return (
    '<div class="comp"><div class="mpop" id="' +
    id +
    '-pop" hidden></div>' +
    fbarHTML(id) +
    (id === 'tkc' ? '' : schedBarHTML(id)) +
    '<div class="pend" id="' +
    id +
    '-pend" hidden></div>' +
    '<div class="cbox">' +
    (narrow()
      ? '<button class="cbt cplus" data-act="cplus" data-v="' +
        id +
        '" aria-label="추가 메뉴">' +
        ic('plus') +
        '</button>'
      : '<button class="cbt" data-act="attach" data-v="' +
        id +
        '" aria-label="사진·파일 올리기" title="사진·파일">' +
        ic('clip') +
        '</button>' +
        (canPoll(id)
          ? '<button class="cbt" data-act="pollnew" aria-label="투표 만들기" title="투표">' + ic('poll') + '</button>'
          : '')) +
    '<textarea id="' +
    id +
    '" rows="1" placeholder="' +
    esc(ph) +
    '" enterkeyhint="send"></textarea>' +
    (narrow()
      ? ''
      : '<button class="cbt" data-act="emopick" data-v="' +
        id +
        '" aria-label="이모지 추가" title="이모지">' +
        ic('smile') +
        '</button>') +
    '<button class="send" data-act="send" data-v="' +
    id +
    '" aria-label="보내기" disabled>' +
    ic('send') +
    '</button>' +
    (id === 'tkc' || narrow()
      ? ''
      : '<button class="schbtn" data-act="schopen" data-v="' +
        id +
        '" aria-label="예약 보내기" title="예약 보내기">' +
        ic('chev', 'dn') +
        '</button>') +
    '</div>' +
    (narrow()
      ? ''
      : '<p class="hint">' +
        (prefs().enter === 'newline' ? 'Ctrl+Enter 보내기 · Enter 줄 바꿈' : 'Enter 보내기 · Shift+Enter 줄 바꿈') +
        ' · @이름으로 멘션 · *굵게* _기울임_ - 목록</p>') +
    '</div>'
  );
}
const canPoll = (id) => id === 'ta' && featOn('poll');
/* 휴대폰 + 메뉴 (원제님 2027-01-01, 카카오톡 참고): 입력창이 넓어지게 왼쪽 버튼을 아래에서 올라오는 메뉴 하나로 · 이모지는 휴대폰 키보드로 */
function plusHTML(id) {
  const row = (act, icon, name, x) =>
    '<button data-act="' +
    act +
    '" data-v="' +
    id +
    '"' +
    (x || '') +
    '><span>' +
    ic(icon) +
    '</span>' +
    name +
    '</button>';
  return (
    '<div class="ovbg" data-act="ovclose"></div><div class="sheet" role="dialog" aria-label="추가 메뉴"><div class="grab"></div><div class="sheet-list">' +
    row('attach', 'image', '사진', ' data-k="image/*"') +
    row('attach', 'file', '파일') +
    (canPoll(id) ? row('pollnew', 'poll', '투표') : '') +
    (id === 'tkc' ? '' : row('schopen', 'clock', '예약 메시지')) +
    row('fbar', 'edit', S.fbar ? '서식 도구 닫기' : '서식 도구') +
    '</div><button class="btn ghost sheet-x" data-act="ovclose">닫기</button></div>'
  );
}
/* 고른 글을 기호로 감싸거나, 줄 앞에 목록·인용 기호를 붙여요 */
function applyFmt(ta, kind) {
  var v = ta.value,
    a = ta.selectionStart,
    b = ta.selectionEnd,
    sel = v.slice(a, b),
    W = { b: '*', i: '_', s: '~', code: '`' };
  if (W[kind]) {
    var m = W[kind];
    ta.setRangeText(m + sel + m, a, b, 'select');
    ta.setSelectionRange(a + 1, a + 1 + sel.length);
  } else if (kind === 'pre') {
    var pre = (a > 0 && v[a - 1] !== '\n' ? '\n' : '') + '```\n';
    ta.setRangeText(pre + sel + '\n```', a, b, 'select');
    ta.setSelectionRange(a + pre.length, a + pre.length + sel.length);
  } else {
    /* 고른 줄 전체(또는 지금 줄)에 붙이고, 이미 있으면 떼요 */
    var ls = v.lastIndexOf('\n', a - 1) + 1,
      le = v.indexOf('\n', b);
    if (le < 0) le = v.length;
    var lines = v.slice(ls, le).split('\n'),
      re = kind === 'ul' ? /^- / : kind === 'ol' ? /^\d+\. / : /^> /,
      all = lines.every(function (l) {
        return re.test(l);
      }),
      out = lines
        .map(function (l, i) {
          if (all) return l.replace(re, '');
          return (kind === 'ul' ? '- ' : kind === 'ol' ? i + 1 + '. ' : '> ') + l;
        })
        .join('\n');
    ta.setRangeText(out, ls, le, 'select'); /* 줄들을 고른 채로 둬서 한 번 더 누르면 풀려요 */
  }
  ta.focus({ preventScroll: true });
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}
/* 커서 자리에 글(이모지) 넣기 */
function insertAt(ta, text, pos) {
  var p = pos == null ? ta.selectionStart : pos;
  ta.setRangeText(text, p, p, 'end');
  ta.focus({ preventScroll: true });
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

export { compHTML, plusHTML, applyFmt, insertAt };
