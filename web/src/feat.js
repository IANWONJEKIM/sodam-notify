/* 🔌 기능 켜고 끄기 (원제님 2026-12-24) — 앱 어디서든 on('기능') 하나로만 물어봐요. 목록·규칙 = functions/featrules.js
   앱을 켤 때부터 people/cfg 를 들어서, 관리자가 바꾸면 모두의 화면이 바로 바뀌어요.
   마지막 값을 기기에 기억(sodam_feat) → 켜자마자 꺼 둔 메뉴가 잠깐 보였다 사라지지 않아요.
   저장: 누르면 화면에 바로 보이고, 저장에 실패하면 원래대로 돌아오고 알려요 (Firestore 가 되돌려 줘요) */
import { listen } from './listen.js';
import { dref } from './store.js';
import { auth, FV } from './firebase.js';
import { toast, errMsg } from './util.js';
import { render } from './redraw.js';
import { feat, isOn, swOn, blockedBy, stopsWith, offPatch, tabOn as tabOnR } from '../../functions/featrules.js';

var OFF = {},
  RAW = null,
  SAVING = {};
try {
  OFF = JSON.parse(localStorage.getItem('sodam_feat') || '{}') || {};
} catch {}
function on(k) {
  return isOn(OFF, k);
}
function tabOn(t) {
  return tabOnR(OFF, t);
}
/* people/cfg 전체 (주기·체크인 요일 등 · 아직 안 왔으면 null) */
function featCfg() {
  return RAW;
}
function startFeat() {
  listen(
    'app:feat',
    dref('people/cfg'),
    function (d) {
      RAW = d.data() || {};
      var was = JSON.stringify(OFF);
      OFF = RAW.off || {};
      try {
        localStorage.setItem('sodam_feat', JSON.stringify(OFF));
      } catch {}
      if (was !== JSON.stringify(OFF)) render();
    },
    function () {
      /* 설정을 못 읽으면 모두 켜진 것으로 (기능이 사라져 못 쓰는 일이 없게) */
      OFF = {};
      render();
    },
  );
}
/* 켜기·끄기 저장 */
function setFeat(k, turnOn) {
  var p = offPatch(k, turnOn),
    f = feat(k),
    n = (SAVING[k] = (SAVING[k] || 0) + 1);
  if (!p) return Promise.resolve(false);
  var slow = setTimeout(function () {
    if (SAVING[k] === n) toast('아직 저장되지 않았어요 · 인터넷 연결을 확인해 주세요');
  }, 8000);
  return dref('people/cfg')
    .set(Object.assign(p, { by: auth.currentUser.uid, at: FV.serverTimestamp() }), { merge: true })
    .then(
      function () {
        clearTimeout(slow);
        if (SAVING[k] === n) toast(f.n + (turnOn ? ' 기능을 켰어요' : ' 기능을 껐어요'));
        return true;
      },
      function (e) {
        clearTimeout(slow);
        toast('변경하지 못했어요 · 원래대로 두었어요 · ' + errMsg(e));
        render();
        return false;
      },
    );
}
function featState(k) {
  return { sw: swOn(OFF, k), on: on(k), by: blockedBy(OFF, k), stops: stopsWith(OFF, k) };
}
export { on, tabOn, startFeat, setFeat, featState, featCfg };
