/* 휴대폰 키보드 (원제님 2026-12-16: 스레드 답글 칸을 누르면 화면 전체가 위로 밀려 답글 달 글이 사라졌음)
   키보드가 올라오면 브라우저가 페이지째 위로 밀어 올려요 → 앱 높이를 '지금 보이는 칸'(visualViewport)에 맞추고
   페이지는 늘 맨 위에 둬요. 머리·스레드 원글은 그대로, 대화 칸만 키보드 위까지 줄어요.
   큰 대화(#msgs)는 맨 아래를 보고 있었으면 줄어든 뒤에도 맨 아래 그대로 (최근 글이 키보드에 가리지 않게)
   한 번에 움직이기(원제님 2026-12-16: '위로 올라갔다가 머리·메시지만 제자리로' 두 번 움직였음):
   키보드 높이를 기기에 기억(sodam_kb, 세로·가로 따로)해 두고, 입력칸을 눌렀다 떼는 순간 앱이 직접 입력칸을 열고(focus) 바로 그만큼 줄여요.
   입력칸이 이미 키보드 위에 있으니 브라우저가 페이지를 밀어 올리지 않아요. 기기에서 처음 한 번은 예전처럼 맞춰요.
   (원제님 2026-12-17: 누르는 순간(touchstart) 줄였더니 입력칸이 손가락 아래에서 비켜나 키보드가 아예 안 떴음
    → 손을 뗄 때(touchend) 브라우저 기본 동작을 막고 앱이 먼저 focus → 그다음 줄이기)
   부드럽게(원제님 2026-12-17: '화면이 툭 튐'): 앱이 미리 줄이거나 늘릴 땐 키보드가 올라오고 내려가는 속도에 맞춰
   0.26초 동안 높이를 바꿔요(html.kbm). 맨 아래를 보던 큰 대화는 그동안 매 순간 맨 아래로. 내려갈 때도 키보드가 다 내려갈 때까지
   기다리지 않고 입력칸을 벗어나는 순간 함께 늘려요.
   키보드 높이는 기종·키보드 앱마다 달라요: 기억한 높이는 처음 한순간만 쓰고, 키보드가 다 올라오면 실제 높이(visualViewport)로 맞춰요
   (다르면 0.26초 동안 부드럽게 · 기억도 새 값으로, 원제님 2026-12-23). 키보드가 열린 채 높이가 바뀌어도(이모지 키보드 등) 바로 따라가요.
   안드로이드 크롬은 viewport 의 interactive-widget=resizes-content 로 처음부터 화면이 줄어요(밀어 올림 없음). */
var vv = window.visualViewport;
if (vv) {
  var lastH = 0,
    pre = 0,
    post = 0,
    anT = 0;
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
  var setH = function (h, anim) {
    var de = document.documentElement,
      m = document.getElementById('msgs'),
      atBot = m && m.scrollHeight - m.scrollTop - m.clientHeight < 80;
    lastH = h;
    clearTimeout(anT);
    if (anim && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      de.classList.add('kbm');
      anT = setTimeout(function () {
        de.classList.remove('kbm');
      }, 320);
      /* 높이가 바뀌는 동안 맨 아래 그대로 */
      if (atBot) {
        var end = Date.now() + 330;
        var keep = function () {
          m.scrollTop = m.scrollHeight;
          if (Date.now() < end) requestAnimationFrame(keep);
        };
        requestAnimationFrame(keep);
      }
    } else de.classList.remove('kbm');
    de.style.setProperty('--vvh', h + 'px');
    /* 키보드가 떠 있으면 아래 홈 막대 자리(safe-area)를 비우지 않아요 — 입력칸이 키보드에 딱 붙게 */
    de.classList.toggle('kbo', h < window.innerHeight - 150);
    if (atBot) m.scrollTop = m.scrollHeight;
  };
  var fit = function () {
    var h = Math.round(vv.height),
      kb = Math.round(window.innerHeight - vv.height);
    var fix = false;
    if (kb > 150 && kb < window.innerHeight * 0.7) {
      /* 키보드가 떠 있어요 → 높이 기억 · 미리 줄인 높이가 이 키보드와 다르면(기종·키보드 앱·추천 줄) 부드럽게 맞춤 */
      fix = !!pre;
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
    /* 미리 늘려 둔 동안엔 키보드가 다 내려갈 때까지 그대로 */
    if (post && kb > 150 && Date.now() - post < 1000) h = lastH;
    else post = 0;
    if (h !== lastH) setH(h, fix);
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
      post = 0;
      setH(Math.round(window.innerHeight - kb), true);
      /* 키보드가 끝내 안 올라오면(외부 키보드) 1.3초 뒤 맞추기 */
      setTimeout(fit, 1300);
    },
    { passive: false, capture: true },
  );
  /* 입력칸을 벗어나면 바로 맞추기 */
  document.addEventListener('focusout', function () {
    setTimeout(function () {
      pre = 0;
      /* 다른 입력칸으로 옮긴 게 아니고 키보드가 떠 있던 중이면 → 내려가는 것과 함께 늘리기 */
      if (!editable(document.activeElement) && lastH < window.innerHeight - 150 && kbAll()[ori()]) {
        post = Date.now();
        setH(window.innerHeight, true);
        return;
      }
      fit();
    }, 50);
  });
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  window.addEventListener('resize', fit);
  fit();
}
