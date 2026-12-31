/* 🔄 앱 사용설명서 자동 수정 (원제님 2026-12-31) — 설명서는 앱과 함께 배포돼서 가져오기가 필요 없어요
   앱에서 직접 수정한 페이지는 덮어쓰지 않고, 그 뒤 설명서가 바뀌면 관리자에게만 알려요
   내용 = web/public/manual/app.json · 합치기 = functions/manualrules.js withGuide */
import { onActs } from './acts.js';
import { isAdmin } from './state.js';
import { esc, toast, errMsg } from './util.js';
import { render } from './redraw.js';
import { dref } from './store.js';
import { held, hold } from './once.js';
import { M, page, join, dropFiles } from './manualcore.js';
import { paths } from '../../functions/manualrules.js';

var SURE = ''; /* 한 번 누른 페이지 (다른 페이지로 가면 처음부터) */
function autoNote(p) {
  if (SURE !== p.id) SURE = '';
  if (!p.stale || !isAdmin()) return '';
  var B = (a, t, c) =>
    '<button class="btn sm' + c + '" data-act="' + a + '" data-id="' + esc(p.id) + '">' + t + '</button>';
  return (
    '<div class="mnauto"><span>직접 수정한 페이지예요. 그 뒤 설명서 내용이 새로 나왔어요. 변경하면 직접 수정한 내용은 삭제돼요.</span><div>' +
    B('mnafresh', SURE ? '한 번 더 누르면 변경' : '새 내용으로 변경', '') +
    B('mnakeep', '지금 내용 유지', ' ghost') +
    '</div></div>'
  );
}
/* 직접 수정한 내용을 지우면 설명서 원래 내용이 보여요 */
function toGuide(id) {
  var p = page(id);
  if (!p || !p.auto || held('mansave')) return Promise.resolve(false);
  return hold('mansave', dref('manual/' + id).delete()).then(
    function () {
      dropFiles(paths(p.b));
      M.D = M.D.filter((x) => x.id !== id);
      toast('새 내용으로 변경했어요');
      join();
      return true;
    },
    function (e) {
      toast(errMsg(e));
      return false;
    },
  );
}
onActs('manualauto', 78, function (a, b, id) {
  if ((a !== 'mnafresh' && a !== 'mnakeep') || !isAdmin()) return false;
  var p = page(id);
  if (!p) return true;
  if (a === 'mnafresh') {
    if (SURE !== id) {
      SURE = id;
      render();
      return true;
    }
    SURE = '';
    toGuide(id);
  } else if (!held('mansave'))
    hold('mansave', dref('manual/' + id).update({ imp: p.mk })).then(
      () => toast('지금 내용을 유지해요'),
      (e) => toast(errMsg(e)),
    );
  return true;
});
export { autoNote, toGuide };
