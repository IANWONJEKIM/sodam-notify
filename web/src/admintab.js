/* 🛡 관리자 탭 (원제님 2026-12-03) — BOARD 아래 탭 · 관리자에게만 보여요.
   들어갈 때 관리자 PIN(4자리)을 물어요. 이 탭(브라우저 탭)에서 한 번 통과하면 닫을 때까지 다시 묻지 않아요.
   ※ 가벼운 잠금이에요: 진짜 권한은 서버 규칙(staff.admin)이 지켜요. PIN 은 앱 코드에 해시로만 둬요. */
import { S, isAdmin } from './state.js';
import { render } from './ui/render.js';
import { adminHTML } from './admin.js';
import { ic } from './ui/icons.js';
import { mainHTML } from './ui/layout.js';
import { peopleCfgHTML, ppPage } from './peopletab.js';

var PIN_H = '2eb184eee1f370f8fee1534fb1e9a83d26f4e8ff13110c1e9ce2da8e9b695a59'; /* sha256('sodam-admin:' + PIN) */
var KEY = 'sodam_admin_ok';
var SECS = [
  ['staff', '직원', ic('users')],
  ['hr', '인력 관리', ic('doc')] /* PEOPLE 의 HR (원제님 2026-12-08) */,
  ['ch', '채널', ic('reply')],
  ['auto', '자동화', ic('clock')],
  ['data', '데이터 연동', ic('link')],
  ['settle', '정산', ic('doc')],
  ['people', 'OKR·HR 설정', ic('users')],
];
function unlocked() {
  try {
    return sessionStorage.getItem(KEY) === (S.u && S.u.uid);
  } catch {
    return false;
  }
}
/* 왼쪽 메뉴(PC) · 위쪽 칩(휴대폰) */
function adminSide() {
  if (!isAdmin() || !unlocked()) return '';
  var cur = S.admt || 'staff';
  return SECS.map(function (x) {
    return (
      '<button class="si' +
      (cur === x[0] ? ' on' : '') +
      '" data-act="admt" data-v="' +
      x[0] +
      '"><span class="hash">' +
      x[2] +
      '</span><span class="nm">' +
      x[1] +
      '</span></button>'
    );
  }).join('');
}
function pinHTML() {
  return (
    '<div class="top"><h2>관리자</h2></div><div class="page"><div class="card admpin"><h3>관리자 PIN</h3>' +
    '<p class="small muted" style="margin:0">관리 화면은 PIN 4자리를 넣어야 열려요.</p>' +
    '<div class="row"><input class="inp" id="adm-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="PIN 4자리" aria-label="관리자 PIN">' +
    '<button class="btn" data-act="admpin">열기</button></div><p class="small bad" id="adm-pin-err" role="alert"></p></div></div>'
  );
}
/* 관리자 탭 본문 */
function adminTabHTML() {
  if (!isAdmin()) return '<div class="page"><p class="muted">관리자만 볼 수 있어요.</p></div>';
  if (!unlocked()) return pinHTML();
  /* 채널 설정·워크플로 만들기 화면은 관리자 탭 안에서 그대로 */
  if (S.view && (S.view.k === 'cset' || S.view.k === 'wfed')) return mainHTML();
  if (S.admt === 'hr') {
    var r = ppPage('admin');
    return '<div class="top"><h2>' + r.t + '</h2><span class="sp"></span>' + r.btn + '</div>' + r.h;
  }
  if ((S.admt || 'staff') === 'people') return '<div class="top"><h2>관리자</h2></div>' + peopleCfgHTML();
  return '<div class="top"><h2>관리자</h2></div>' + adminHTML();
}
function hex(buf) {
  return Array.prototype.map
    .call(new Uint8Array(buf), function (b) {
      return ('0' + b.toString(16)).slice(-2);
    })
    .join('');
}
function tryPin() {
  var e = document.getElementById('adm-pin'),
    err = document.getElementById('adm-pin-err'),
    v = e ? e.value.trim() : '';
  if (!/^\d{4}$/.test(v)) {
    if (err) err.textContent = '숫자 4자리를 넣어 주세요';
    return;
  }
  crypto.subtle.digest('SHA-256', new TextEncoder().encode('sodam-admin:' + v)).then(function (b) {
    if (hex(b) !== PIN_H) {
      if (err) err.textContent = 'PIN 이 맞지 않아요';
      if (e) {
        e.value = '';
        e.focus();
      }
      return;
    }
    try {
      sessionStorage.setItem(KEY, S.u.uid);
    } catch {}
    /* 입력칸에서 빠져나와야 바로 열려요 (글 치는 중엔 다시 그리기를 미루는 규칙 때문에) */
    if (e) e.blur();
    render();
  });
}
document.addEventListener('click', function (ev) {
  var b = ev.target.closest && ev.target.closest('[data-act="admpin"]');
  if (b) tryPin();
});
document.addEventListener('keydown', function (ev) {
  if (ev.target && ev.target.id === 'adm-pin' && ev.key === 'Enter' && !ev.isComposing) tryPin();
});
/* 4자리를 다 넣으면 바로 확인 */
document.addEventListener('input', function (ev) {
  if (ev.target && ev.target.id === 'adm-pin' && /^\d{4}$/.test(ev.target.value)) tryPin();
});

export { adminTabHTML, adminSide };
