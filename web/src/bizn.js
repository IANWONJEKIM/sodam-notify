/* 🔔 업무 알림 설정 (원제님 2026-12-03) — 관리자 탭 → 자동화. 종류마다 글을 올릴 채널을 골라요.
   bizn/cfg {ch:{종류:채널id}, by, at} 관리자만 · 글은 서버(functions/biz.js)가 'SODAM STORE' 이름으로 표 카드를 올려요.
   종류·글 규칙은 functions/bizrules.js (서버와 같은 것) */
import { listen, unlisten } from './listen.js';
import { S, UN, isAdmin } from './state.js';
import { dref } from './store.js';
import { esc, toast, errMsg } from './util.js';
import { render } from './redraw.js';
import { BIZ as BIZ0, bizCh } from '../../functions/bizrules.js';
import { BIZ_FEAT } from '../../functions/featrules.js';
import { on as featOn } from './feat.js';

var ON = false;
function startBiz() {
  if (ON || !S.u || !isAdmin()) return;
  ON = true;
  listen(
    'adm:bizn',
    dref('bizn/cfg'),
    function (d) {
      var ch = bizCh((d.exists && d.data().ch) || {}),
        sig = JSON.stringify(ch);
      if (sig === S.bizSig) return;
      S.bizSig = sig;
      S.biz = ch;
      if (S.tab === 'admin') render();
    },
    function () {},
  );
  UN.push(function () {
    unlisten('adm:bizn');
    ON = false;
    S.biz = null;
    S.bizSig = '';
  });
}
function chOpts(cur, chs) {
  return (
    '<option value="">보내지 않음</option>' +
    chs
      .map(function (c) {
        return (
          '<option value="' +
          esc(c.id) +
          '"' +
          (cur === c.id ? ' selected' : '') +
          '>' +
          (c.kind === 'proj' ? '▦ ' : c.priv ? '🔒 ' : '# ') +
          esc(c.name) +
          '</option>'
        );
      })
      .join('')
  );
}
function bizAdminHTML() {
  startBiz();
  var ch = S.biz || {},
    chs = (S.channels || []).filter(function (c) {
      return !c.gone;
    }),
    BIZ = BIZ0.filter((b) => featOn(BIZ_FEAT[b[0]])) /* 꺼 둔 기능의 알림은 안 보여요 (고른 채널은 그대로) */,
    grp = '',
    n = 0,
    h = '';
  BIZ.forEach(function (b) {
    if (b[2] !== grp) {
      grp = b[2];
      h += '<div class="bzgrp">' + esc(grp) + '</div>';
    }
    if (ch[b[0]]) n++;
    h +=
      '<label class="bzrow"><span>' +
      esc(b[1]) +
      '</span><select class="inp" data-bz="' +
      b[0] +
      '">' +
      chOpts(ch[b[0]] || '', chs) +
      '</select></label>';
  });
  return (
    '<div class="card" id="bizadm"><h3>🔔 업무 알림 <span class="small muted">' +
    n +
    '/' +
    BIZ.length +
    '개 켜짐</span></h3><p class="small muted" style="margin:0">이벤트가 발생하면 선택한 채널에 ‘SODAM STORE’ 이름으로 표가 올라가요. 그 채널 멤버에게 휴대폰 알림이 가요(각자 알림 설정대로). 매일·매주 알림은 오전 11시에 한 번.</p>' +
    h +
    '</div>'
  );
}
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t || !t.getAttribute || !t.getAttribute('data-bz') || !isAdmin()) return;
  var k = t.getAttribute('data-bz'),
    ch = Object.assign({}, S.biz || {});
  if (t.value) ch[k] = t.value;
  else ch[k] = '';
  dref('bizn/cfg')
    .set({ ch: ch, by: S.u.uid, at: Date.now() })
    .then(
      function () {
        toast(t.value ? '저장했어요' : '이 알림은 보내지 않아요');
      },
      function (e) {
        toast(errMsg(e));
      },
    );
});

export { bizAdminHTML };
