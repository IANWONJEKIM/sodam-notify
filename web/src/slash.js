/* / 명령어 (2단계) — 입력창 맨 앞에 / 를 치면 명령 목록이 떠요 (@멘션 고르기와 같은 자리)
   고르면 바로 실행하거나(인자 없는 것), '/할일 ' 처럼 채워 두고 Enter 로 실행해요.
   실행은 이미 있는 버튼 동작(data-act)을 그대로 눌러서 해요 → 화면마다 따로 만들지 않아요 */
import { S } from './state.js';
import { db } from './firebase.js';
import { toast, errMsg } from './util.js';
import { on as featOn } from './feat.js';

/* [이름, 설명, 인자 이름(있으면 Enter 로 실행), 실행] */
var CMDS = [
  ['할일', 'To Do List에 추가', '할 일', (x) => todo(x)],
  ['휴무', '휴무 신청하기', '', () => run([['cal'], ['calmode', 'off']])],
  ['일정', '내 일정 추가', '', () => run([['cal'], ['calmode', 'add']])],
  ['캘린더', '캘린더 열기', '', () => run([['cal']])],
  ['발주', '발주 요청 작성', '', () => run([['tabgo', 'stock'], ['stsub', 'order'], ['onew']])],
  ['갤러리', '갤러리에 진열 사진 추가', '', () => run([['tabgo', 'vmd'], ['ganew']])],
  ['상태', '내 상태 변경', '', () => run([['stopen']])],
  [
    '워크플로',
    '이 채널의 ⚡ 바로가기',
    '',
    () => (S.view && S.view.k === 'c' ? run([['wfpick', '', S.view.id]]) : toast('채널에서 쓸 수 있어요')),
  ],
  ['캔버스', '이 대화의 캔버스 열기', '', () => run([['cvopen']])],
  ['투표', '투표 만들기', '', () => run([['pollnew']])],
  ['검색', '메시지·사람·채널 찾기', '검색어', (x) => search(x)],
];
/* 명령 → 기능 (꺼 두면 목록에서 빠져요) */
var CF = {
  휴무: 'leave',
  일정: 'cal',
  캘린더: 'cal',
  발주: 'order',
  DP: 'vmd',
  워크플로: 'wf',
  캔버스: 'canvas',
  투표: 'poll',
};
function cmdOn(c) {
  return !CF[c[0]] || featOn(CF[c[0]]);
}
/* 버튼을 누른 것처럼 (이미 있는 동작을 그대로 써요) */
function run(steps) {
  steps.forEach(function (s) {
    var b = document.createElement('button');
    b.setAttribute('data-act', s[0]);
    if (s[1]) b.setAttribute('data-v', s[1]);
    if (s[2]) b.setAttribute('data-id', s[2]);
    b.hidden = true;
    document.body.appendChild(b);
    b.click();
    b.remove();
  });
}
function todo(x) {
  var t = String(x || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (!t) return run([['todoopen']]);
  db.collection('users')
    .doc(S.u.uid)
    .collection('todo')
    .add({ title: t, due: '', dueT: '', done: false, memo: '', rem: 0, at: Date.now() })
    .then(
      () => toast('✅ To Do List 에 추가했어요 · ' + t),
      (e) => toast('추가하지 못했어요 · ' + errMsg(e)),
    );
}
function search(x) {
  run([['search']]);
  setTimeout(function () {
    var q = document.getElementById('sq');
    if (!q || !x) return;
    q.value = x;
    q.dispatchEvent(new Event('input', { bubbles: true }));
  }, 60);
}
/* 입력칸 글 → 고를 명령들 ('/' 다음 글자로 걸러요) · 줄 바꿈·띄어쓰기 전까지만 */
function slashList(pre) {
  var m = /^\/(\S{0,10})$/.exec(pre);
  if (!m) return null;
  var q = m[1].toLowerCase();
  return CMDS.filter((c) => cmdOn(c) && (c[0].toLowerCase().indexOf(q) === 0 || c[1].indexOf(q) >= 0));
}
function find(name) {
  return CMDS.filter((c) => c[0].toLowerCase() === String(name).toLowerCase())[0];
}
/* 보내려는 글이 명령이면 실행하고 true (보내지 않아요) · 명령 이름과 같은 글을 보내고 싶으면 '//' 로 시작 */
function runSlash(text) {
  var m = /^\/(\S+)(?:\s+([\s\S]*))?$/.exec(String(text || '').trim());
  if (!m) return false;
  var c = find(m[1]);
  /* 없는 명령이면 그냥 글로 보내요 (예: /path · 쓰던 글이 사라지지 않게) */
  if (!c) return false;
  if (!cmdOn(c)) {
    toast('현재 사용하지 않는 기능이에요 · /' + c[0]);
    return true;
  }
  c[3](m[2] || '');
  return true;
}
export { slashList, runSlash, find };
