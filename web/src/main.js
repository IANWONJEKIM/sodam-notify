/* 소담상회 올인원 앱 시작점 · 왼쪽 목록(채널·DM) + 가운데 대화 + 오른쪽 스레드. 휴대폰에서는 한 화면씩 넘겨 봐요 */
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './style.css';
import './firebase.js';
import './ui/render.js'; // 화면 그리기 (render 신호를 맡아요 · redraw.js)
import './auth.js'; // 로그인 상태를 보고 화면을 시작해요
import './conv.js'; // 화면으로 돌아오면 읽음 처리
import './manualgo.js'; // 매뉴얼 안의 링크 → 앱 화면
import './events.js'; // 입력 · 클릭 · 스크롤 · 화면 크기
import './vv.js'; // 휴대폰 키보드: 페이지가 위로 밀리지 않게
import './gesture.js'; // 휴대폰: 두 번 톡톡 👍 · 당기면 스레드
import { S } from './state.js';
import { newVer } from './newver.js'; // 새 버전이 올라오면 '새로 열기' 안내

newVer(S);

/* 휴대폰 화면 확대 막기 (원제님 2026-12-05): 아이폰 사파리는 user-scalable=no 를 무시해서 두 손가락 확대를 직접 막아요 */
['gesturestart', 'gesturechange'].forEach(function (n) {
  document.addEventListener(
    n,
    function (e) {
      e.preventDefault();
    },
    { passive: false },
  );
});
