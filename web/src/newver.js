/* 🆕 새 버전 안내 (원제님 2026-12-23: 켜 둔 앱은 예전 코드로 계속 돌아서 고친 것이 안 보였음)
   배포된 첫 페이지(index.html)를 다시 받아, 지금 돌고 있는 파일 이름(내용이 바뀌면 이름도 바뀜)과 다르면 안내 한 줄을 띄워요.
   - 확인하는 때: 켠 지 30초 뒤 · 앱으로 돌아올 때(1분에 한 번까지) · 보고 있는 동안 10분마다
   - 저절로 새로 열지 않아요. '새로 열기'를 눌렀을 때만 · 적던 것이 있으면 한 번 더 물어봐요
   - ✕ 를 누르면 1시간 뒤에 다시 · 안내는 #app 밖에 있어서 화면을 다시 그려도 그대로
   개발 서버(npm run dev)엔 파일 이름이 없어서 아무것도 안 해요
   main.js 가 시작할 때 newVer(S) 로 켜요 (화면을 그리기 전에 지금 버전을 읽어야 해서) */
var MIN = 60000;
/* 첫 페이지가 부르는 파일 이름들 (테스트 tests/newver.test.js) */
function verOf(html) {
  return (String(html).match(/assets\/[\w.-]+\.(?:js|css)/g) || [])
    .filter((x, i, a) => a.indexOf(x) === i)
    .sort()
    .join(' ');
}
/* 안내할까? 못 받았거나(빈 값) 같은 버전이면 아니요 */
function isNew(mine, live) {
  return !!mine && !!live && mine !== live;
}
/* 새로 열면 사라질 것: 지금 적던 칸 · 다른 대화에 쓰다 만 글 · 보내기 전 사진·파일 */
function writing(S) {
  var f = [].some.call(document.querySelectorAll('textarea, input'), function (e) {
    if (/^(file|button|submit|hidden|search)$/.test(e.type)) return false;
    if (/^(checkbox|radio)$/.test(e.type)) return e.checked !== e.defaultChecked;
    return e.value !== e.defaultValue && !!e.value.trim();
  });
  var d = S.drafts || {},
    p = S.pend || {};
  return (
    f ||
    Object.keys(d).some((k) => k !== S.lastMk && (d[k] || '').trim()) ||
    Object.keys(p).some((k) => p[k] && p[k].length)
  );
}
function newVer(S) {
  var mine = verOf(document.documentElement.outerHTML),
    url = location.href.split('#')[0],
    last = 0,
    later = 0,
    bar = null;
  if (!mine) return;
  function close() {
    var b = bar;
    bar = null;
    if (!b) return;
    b.classList.remove('on');
    setTimeout(() => b.remove(), 260);
  }
  function go(btn) {
    if (writing(S) && !btn.dataset.sure) {
      btn.dataset.sure = '1';
      bar.querySelector('span').textContent = '작성 중인 내용이 삭제돼요';
      btn.textContent = '그래도 열기';
      return;
    }
    btn.disabled = true;
    /* 브라우저가 기억해 둔 예전 첫 페이지(10분)부터 새것으로 바꾸고 열어요 */
    fetch(url, { cache: 'reload' })
      .catch(function () {})
      .then(function () {
        location.reload();
      });
  }
  function show() {
    if (bar) return;
    bar = document.createElement('div');
    bar.className = 'newver';
    bar.setAttribute('role', 'status');
    bar.innerHTML =
      '<span>새 버전이 출시됐어요</span><button type="button" class="go">업데이트</button><button type="button" class="x" aria-label="나중에">✕</button>';
    bar.querySelector('.go').addEventListener('click', function () {
      go(this);
    });
    bar.querySelector('.x').addEventListener('click', function () {
      later = Date.now() + 60 * MIN;
      close();
    });
    document.body.appendChild(bar);
    void bar.offsetWidth;
    bar.classList.add('on');
  }
  function check() {
    var now = Date.now();
    if (bar || document.hidden || now < later || now - last < MIN) return;
    last = now;
    fetch(url, { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : ''))
      .then(function (t) {
        if (isNew(mine, verOf(t))) show();
      })
      .catch(function () {});
  }
  setTimeout(check, MIN / 2);
  setInterval(check, 10 * MIN);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
}
export { newVer, verOf, isNew };
