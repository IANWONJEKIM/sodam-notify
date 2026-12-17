/* 휴대폰 키보드 (원제님 2026-12-16: 스레드 답글 칸을 누르면 화면 전체가 위로 밀려 답글 달 글이 사라졌음)
   키보드가 올라오면 브라우저가 페이지째 위로 밀어 올려요 → 앱 높이를 '지금 보이는 칸'(visualViewport)에 맞추고
   페이지는 늘 맨 위에 둬요. 머리·스레드 원글은 그대로, 대화 칸만 키보드 위까지 줄어요.
   큰 대화(#msgs)는 맨 아래를 보고 있었으면 줄어든 뒤에도 맨 아래 그대로 (최근 글이 키보드에 가리지 않게)
   한 번에 움직이기(원제님 2026-12-16: '위로 올라갔다가 머리·메시지만 제자리로' 두 번 움직였음):
   키보드 높이를 기기에 기억(sodam_kb, 세로·가로 따로)해 두고, 입력칸을 눌렀다 떼는 순간 앱이 직접 입력칸을 열고(focus) 바로 그만큼 줄여요.
   입력칸이 이미 키보드 위에 있으니 브라우저가 페이지를 밀어 올리지 않아요. 기기에서 처음 한 번은 예전처럼 맞춰요.
   (원제님 2026-12-17: 누르는 순간(touchstart) 줄였더니 입력칸이 손가락 아래에서 비켜나 키보드가 아예 안 떴음
    → 손을 뗄 때(touchend) 브라우저 기본 동작을 막고 앱이 먼저 focus → 그다음 줄이기)
   안드로이드 크롬은 viewport 의 interactive-widget=resizes-content 로 처음부터 화면이 줄어요(밀어 올림 없음). */
var vv = window.visualViewport;
if (vv) {
  var lastH = 0,
    pre = 0;
  var ori = function () {
    return window.innerWidth > window.innerHeight ? 'l' : 'p';
  };
  var kbAll = function () {
    try {
      return JSON.parse(localStorage.getItem('sodam_kb') || '{}') || {};
    } catch {
      return {};
    }
  };
  var setH = function (h) {
    var m = document.getElementById('msgs'),
      atBot = m && m.scrollHeight - m.scrollTop - m.clientHeight < 80;
    lastH = h;
    document.documentElement.style.setProperty('--vvh', h + 'px');
    if (atBot) m.scrollTop = m.scrollHeight;
  };
  var fit = function () {
    var h = Math.round(vv.height),
      kb = Math.round(window.innerHeight - vv.height);
    if (kb > 150 && kb < window.innerHeight * 0.7) {
      /* 키보드가 떠 있어요 → 높이 기억 */
      pre = 0;
      var a = kbAll();
      if (a[ori()] !== kb) {
        a[ori()] = kb;
        try {
          localStorage.setItem('sodam_kb', JSON.stringify(a));
        } catch {}
      }
    }
    /* 미리 줄여 둔 동안엔 키보드가 다 올라올 때까지 그대로 (줄였다 늘였다 하지 않게) */
    if (pre && kb < 150 && Date.now() - pre < 1200) h = lastH;
    else pre = 0;
    if (h !== lastH) setH(h);
    if (window.scrollY || vv.offsetTop) window.scrollTo(0, 0);
  };
  var editable = function (t) {
    return (
      t &&
      t.closest &&
      t.closest('textarea, [contenteditable="true"], input:not([type]), input[type="text"], input[type="search"]')
    );
  };
  /* 누른 곳만 기억 (여기선 화면을 바꾸지 않아요) */
  var tap = null;
  document.addEventListener(
    'touchstart',
    function (e) {
      var t = editable(e.target),
        p = e.touches && e.touches[0];
      tap = t && p && e.touches.length === 1 ? { t: t, x: p.clientX, y: p.clientY } : null;
    },
    { passive: true, capture: true },
  );
  /* 손을 뗄 때: 밀지 않은 '톡'이고, 아직 안 열린 입력칸이고, 키보드 높이를 알면 → 앱이 먼저 열고 줄이기 */
  document.addEventListener(
    'touchend',
    function (e) {
      var g = tap,
        p = e.changedTouches && e.changedTouches[0];
      tap = null;
      if (!g || !p || Math.abs(p.clientX - g.x) > 10 || Math.abs(p.clientY - g.y) > 10) return;
      var t = g.t;
      if (t.disabled || t.readOnly || document.activeElement === t) return;
      if (window.innerHeight - vv.height > 150) return;
      var kb = kbAll()[ori()];
      if (!kb) return;
      if (e.cancelable) e.preventDefault(); /* 브라우저의 늦은 누르기(click)가 비켜난 자리에 떨어지지 않게 */
      try {
        t.focus({ preventScroll: true });
        if (t.setSelectionRange && typeof t.value === 'string') t.setSelectionRange(t.value.length, t.value.length);
      } catch {}
      if (document.activeElement !== t) return; /* 못 열었으면 화면도 그대로 */
      pre = Date.now();
      setH(Math.round(window.innerHeight - kb));
      /* 키보드가 끝내 안 올라오면(외부 키보드) 1.3초 뒤 맞추기 */
      setTimeout(fit, 1300);
    },
    { passive: false, capture: true },
  );
  /* 입력칸을 벗어나면 바로 맞추기 */
  document.addEventListener('focusout', function () {
    setTimeout(function () {
      pre = 0;
      fit();
    }, 50);
  });
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  window.addEventListener('resize', fit);
  fit();
}
