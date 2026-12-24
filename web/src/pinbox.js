/* 🔒 PIN 4자리 넣는 칸 한 곳 (검수 2026-12-20: 관리자 탭·정산이 같이 써요 · 계정 PIN 은 pin.js 따로)
   pinBoxHTML = 칸 · pinWire = Enter·4자리 다 넣으면 바로 확인 · pinRead = 값 확인(틀리면 안내 글) */
function pinBoxHTML(id, title, desc, label, act) {
  return (
    '<div class="card admpin"><h3>' +
    title +
    '</h3><p class="small muted" style="margin:0">' +
    desc +
    '</p><div class="row"><input class="inp" id="' +
    id +
    '" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="PIN 4자리" aria-label="' +
    label +
    '"><button class="btn" data-act="' +
    act +
    '">열기</button></div><p class="small bad" id="' +
    id +
    '-err" role="alert"></p></div>'
  );
}
function pinWire(id, fn) {
  document.addEventListener('keydown', function (ev) {
    if (ev.target && ev.target.id === id && ev.key === 'Enter' && !ev.isComposing) fn();
  });
  document.addEventListener('input', function (ev) {
    if (ev.target && ev.target.id === id && /^\d{4}$/.test(ev.target.value)) fn();
  });
}
/* {v, e 입력칸, err 안내 칸} · 4자리 숫자가 아니면 안내하고 null */
function pinRead(id) {
  var e = document.getElementById(id),
    err = document.getElementById(id + '-err'),
    v = e ? e.value.trim() : '';
  if (!/^\d{4}$/.test(v)) {
    if (err) err.textContent = '숫자 4자리를 입력해 주세요';
    return null;
  }
  return { v: v, e: e, err: err };
}
export { pinBoxHTML, pinWire, pinRead };
