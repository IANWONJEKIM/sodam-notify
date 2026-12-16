/* 휴대폰 키보드 (원제님 2026-12-16: 스레드 답글 칸을 누르면 화면 전체가 위로 밀려 답글 달 글이 사라졌음)
   키보드가 올라오면 브라우저가 페이지째 위로 밀어 올려요 → 앱 높이를 '지금 보이는 칸'(visualViewport)에 맞추고
   페이지는 늘 맨 위에 둬요. 머리·스레드 원글은 그대로, 대화 칸만 키보드 위까지 줄어요.
   큰 대화(#msgs)는 맨 아래를 보고 있었으면 줄어든 뒤에도 맨 아래 그대로 (최근 글이 키보드에 가리지 않게) */
var vv = window.visualViewport;
if (vv) {
  var lastH = 0;
  var fit = function () {
    var h = Math.round(vv.height);
    if (h !== lastH) {
      var m = document.getElementById('msgs'),
        atBot = m && m.scrollHeight - m.scrollTop - m.clientHeight < 80;
      lastH = h;
      document.documentElement.style.setProperty('--vvh', h + 'px');
      if (atBot) m.scrollTop = m.scrollHeight;
    }
    if (window.scrollY || vv.offsetTop) window.scrollTo(0, 0);
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  window.addEventListener('resize', fit);
  fit();
}
