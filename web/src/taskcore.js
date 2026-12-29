/* ▦ 업무 계산 도우미 (tasks.js 에서 옮김) — 상태·진척률·번호. 저장·듣기는 tasks.js */
import { ms } from './util.js';
import { S } from './state.js';

function stOf(t) {
  var s = (t && t.st) || 'req';
  return s === 'todo' ? 'req' : s === 'doing' ? 'prog' : s;
}
/* 진척률: 세부업무가 있으면 끝난 비율, 없으면 완료면 100 */
function progOf(t) {
  if (t.subN > 0) return Math.round(((t.subD || 0) / t.subN) * 100);
  return stOf(t) === 'done' ? 100 : 0;
}

/* 업무 번호 (원제님 2026-12-17, 플로우처럼 #12): 새 업무 = 만들 때 no (프로젝트 channels.tn 다음 번호, 트랜잭션) ·
   번호가 없던 예전 업무는 만든 순서로 1, 2, 3… → 새 번호는 그 뒤부터 */
function numMap(list) {
  var m = {},
    i = 0;
  (list || [])
    .slice()
    .sort(function (a, b) {
      return ms(a.at) - ms(b.at);
    })
    .forEach(function (t) {
      m[t.id] = t.no > 0 ? t.no : ++i;
    });
  return m;
}
function nextBase(list) {
  var old = 0,
    mx = 0;
  (list || []).forEach(function (t) {
    if (t.no > 0) mx = Math.max(mx, t.no);
    else old++;
  });
  return Math.max(old, mx);
}
function tk(id) {
  for (var i = 0; i < S.tasks.length; i++) if (S.tasks[i].id === id) return S.tasks[i];
  return null;
}

export { tk, nextBase, stOf, progOf, numMap };
