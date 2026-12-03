/* ⓘ 탭 설명 (원제님 2026-12-03) — 홈·활동·STOCK·VMD·BOARD 머리 오른쪽 ⓘ 를 누르면 아래로 펼쳐져요.
   '이럴 땐 → 이렇게' 다섯 줄 정도로 짧게 · 자세한 사용법은 나중에 노션 링크(GUIDE)로 */
import { esc } from './util.js';
import { S } from './state.js';
import { render } from './ui/render.js';

/* 자세한 사용법(노션) 주소가 생기면 여기에 넣어요: { home: 'https://…', stock: '…' } 또는 { all: '…' } */
var GUIDE = {};

var INFO = {
  home: [
    ['대화할 땐', '채널(#)이나 다이렉트 메시지를 눌러요. @이름으로 부르면 그 사람에게 알림이 가요.'],
    ['근무·휴무가 궁금할 땐', '📅 캘린더를 열어요. 휴무 신청도 여기서 해요.'],
    ['내 할 일은', "✅ To Do List에 모여요. 메시지 ⋯ 메뉴의 '할 일로 만들기'로도 넣어요."],
    ['빨리 하고 싶을 땐', '입력창에 / 를 쳐요. 예) /휴무 · /할일 우유 채우기 · /발주'],
    ['메시지를 다룰 땐', '휴대폰은 길게 누르고, PC는 마우스를 올려요. 반응·답글·나중에 보기가 나와요.'],
  ],
  act: [
    ['누가 나를 불렀을 땐', '멘션 칸에 모여요.'],
    ['내 글에 답이 달리면', '답글·반응 칸에서 봐요.'],
    ['이어지는 대화는', '스레드 칸에서 한 번에 봐요.'],
    ['저장해 둔 글은', '🔖 나중에 보기, 보내기로 예약한 글은 ⏰ 예약 칸에 있어요.'],
    ['탭의 숫자는', '아직 안 본 활동 수예요.'],
  ],
  stock: [
    ['재고가 궁금할 땐', '상품에서 이름이나 바코드 끝자리로 찾아요.'],
    ['물건이 필요할 땐', "상품을 눌러 '발주 요청에 담기' → 발주 칸에서 요청을 보내요."],
    ['물건이 들어왔을 땐', '입고/검수에서 받은 수량을 적고 품목마다 완료 또는 이슈를 눌러요.'],
    ['검수가 끝나면', '작업 칸에서 상품 등록·POS 재고·바코드·POP를 체크하고 DP 요청 또는 적재 완료.'],
    ['탭의 숫자는', '처리할 발주 요청·검수·작업 수예요.'],
  ],
  vmd: [
    ['오늘 뭘 바꿀지', '오늘 할 일에서 추천 순서대로 봐요 (재고 보충 → 신상 노출 → 급락·급증).'],
    ['입고된 상품을 진열할 땐', "DP 요청에서 골라 진열하고 '진열 완료'를 눌러요."],
    ['진열을 바꿨으면', '+ DP 기록으로 어디서 어디로, 전·후 사진을 남겨요.'],
    ['바꾼 효과는', '성과에서 봐요 (14일이 지나면 판정). 자리별 효과는 구역에서요.'],
    ['탭의 숫자는', '진열을 기다리는 DP 요청 수예요.'],
  ],
  board: [
    ['오늘·이번 달 실적은', '개요에서 목표와 같이 봐요.'],
    ['언제 잘 팔리는지', '매출에서 시간대·요일별로 봐요.'],
    ['잘 팔리는·안 팔리는 건', '상품·카테고리, 브랜드에서 정렬을 바꿔 봐요.'],
    ['손님 흐름과 목표는', '방문·전환, KPI에서 봐요.'],
    ['파일로 받을 땐', '오른쪽 위 ⬇ 엑셀에서 기간을 정해 받아요.'],
  ],
};
var NAME = { home: '홈', act: '활동', stock: 'STOCK', vmd: 'VMD', board: 'BOARD' };

function tabKey(t) {
  return INFO[t] ? t : 'home';
}
/* 머리 오른쪽 ⓘ 버튼 (44px 누르는 칸) */
function infoBtn(t) {
  t = tabKey(t);
  var on = !!(S.tinfo && S.tinfo[t]);
  return (
    '<button class="tinfob" data-act="tinfo" data-v="' +
    t +
    '" aria-expanded="' +
    on +
    '" aria-label="' +
    NAME[t] +
    ' 탭 설명 ' +
    (on ? '접기' : '보기') +
    '" title="' +
    NAME[t] +
    ' 탭 설명">ⓘ</button>'
  );
}
/* 펼친 설명 (접혀 있으면 빈칸) */
function infoBox(t) {
  t = tabKey(t);
  if (!(S.tinfo && S.tinfo[t])) return '';
  var g = GUIDE[t] || GUIDE.all;
  return (
    '<div class="tinfo" role="note"><ul>' +
    INFO[t]
      .map(function (x) {
        return '<li><b>' + esc(x[0]) + '</b> → ' + esc(x[1]) + '</li>';
      })
      .join('') +
    '</ul>' +
    (g ? '<a class="tinfog" href="' + esc(g) + '" target="_blank" rel="noopener">📖 자세한 사용법 보기</a>' : '') +
    '</div>'
  );
}
/* 누르면 펼치고 다시 누르면 접어요 (이 기기의 이번 접속 동안만 기억) */
document.addEventListener('click', function (ev) {
  var b = ev.target.closest && ev.target.closest('[data-act="tinfo"]');
  if (!b) return;
  var t = tabKey(b.getAttribute('data-v'));
  S.tinfo = S.tinfo || {};
  S.tinfo[t] = !S.tinfo[t];
  render();
});

export { infoBtn, infoBox };
