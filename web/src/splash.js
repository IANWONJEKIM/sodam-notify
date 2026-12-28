/* 앱 여는 화면 (원제님 2026-12-28): 카드·문구·아이콘 상자 없이 SODAM 글자만.
   그림은 index.html 의 #splash(글꼴·CSS 가 오기 전에도 보여요). #app 에 무엇이든 그려지면(로그인·PIN·앱) 저절로 사라져요. */
var box = document.getElementById('app'),
  el = document.getElementById('splash'),
  t = 0;

function hide() {
  if (!el || !box.firstElementChild || el.classList.contains('out')) return;
  el.classList.add('out');
  t = setTimeout(function () {
    el.hidden = true;
  }, 260);
}
/* 다시 글자만: 로그인 확인 중·계정을 바꾼 직후 */
function splash() {
  if (!el) return;
  clearTimeout(t);
  box.innerHTML = '';
  el.hidden = false;
  el.classList.remove('out');
}
if (box && el) new MutationObserver(hide).observe(box, { childList: true });

export { splash };
