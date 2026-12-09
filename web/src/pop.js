/* 🗗 채널·DM 새 창으로 열기 (원제님 2026-12-03, PC 전용) — 카카오톡 대화창처럼 대화만 있는 작은 창.
   주소 /app/?pop=c_{채널id} · ?pop=d_{dm id}. 같은 대화는 같은 창을 다시 써요(창 이름).
   로그인·PIN 은 연 창의 것을 그대로 (같은 기기 저장소 · sessionStorage 는 새 창에 복사돼요) */
import { APP_NAME } from './firebase.js';

var POP = (function () {
  try {
    var m = /^(c|d)_(.+)$/.exec(new URLSearchParams(location.search).get('pop') || '');
    return m ? { k: m[1], id: m[2] } : null;
  } catch {
    return null;
  }
})();
if (POP) document.documentElement.classList.add('popwin');

function popOut(key) {
  var m = /^(c|d)_(.+)$/.exec(key || '');
  if (!m) return;
  var url =
      location.origin + location.pathname + '?pop=' + encodeURIComponent(key) + '&app=' + encodeURIComponent(APP_NAME),
    w = Math.min(520, screen.availWidth - 40),
    h = Math.min(820, screen.availHeight - 40),
    x = window.open(
      url,
      'sodam_' + (APP_NAME + '_' + key).replace(/[^\w]/g, '_'),
      'popup=yes,width=' + w + ',height=' + h + ',left=' + (screen.availWidth - w - 30) + ',top=40',
    );
  if (x) x.focus();
}

export { POP, popOut };

/* 휴대폰처럼 다룰까 (길게 누르기 메뉴·Enter 줄 바꿈·자동 초점 안 함): 좁은 화면이면서 새 창이 아닐 때
   (새 창은 좁아도 PC 라서 마우스 도구 막대·Enter 보내기를 그대로 써요. 화면 넘기기는 narrow() 그대로) */
function phoneUI() {
  return window.innerWidth < 900 && !POP;
}
export { phoneUI };
