/* 🛡 관리자 탭 (원제님 2026-12-03) — BOARD 아래 탭 · 관리자에게만 보여요.
   들어갈 때 관리자 PIN(4자리)을 물어요. 이 탭(브라우저 탭)에서 한 번 통과하면 닫을 때까지 다시 묻지 않아요.
   ※ 가벼운 잠금이에요: 진짜 권한은 서버 규칙(staff.admin)이 지켜요. PIN 은 앱 코드에 해시로만 둬요. */
import { S, isAdmin } from './state.js';
import { render } from './ui/render.js';
import { adminHTML } from './admin.js';
import { ic } from './ui/icons.js';
import { mainHTML } from './ui/layout.js';
import { ppAdmin, featHTML, okrCfgHTML } from './peopletab.js';
import { calAdmPage, calWaitN } from './cal.js';
import { attWaitN } from './att.js';
import { badgeN } from './badges.js';
import { healthBad } from './health.js';
import { esc } from './util.js';
import { stockGo } from './stock.js';
import { vmdGo } from './vmd.js';
import { boardGo } from './board.js';

var PIN_H = '2eb184eee1f370f8fee1534fb1e9a83d26f4e8ff13110c1e9ce2da8e9b695a59'; /* sha256('sodam-admin:' + PIN) */
var KEY = 'sodam_admin_ok';
/* 관리자 기능 한곳에 (원제님 2026-12-20): 처리할 것 + 사람 · 매장 운영 · 소통 · 시스템
   [키, 이름, 아이콘] · 예전 키 hr(인력 관리) · people(OKR·HR 설정)은 cur() 에서 새 키로 */
var GROUPS = [
  ['', [['todo', '처리할 것', 'check']]],
  [
    '사람',
    [
      ['staff', '직원', 'users'],
      ['work', '근무', 'clock'],
      ['att', '근태', 'clock'],
      ['leave', '연차·월차', 'clock'],
      ['card', '직원 카드', 'doc'],
      ['eval', '평가', 'doc'],
      ['oo', '1:1 면담', 'reply'],
      ['okr', 'OKR', 'chart'],
    ],
  ],
  [
    '매장 운영',
    [
      ['ev', '매장 일정', 'clock'],
      ['kpi', 'KPI 설정', 'chart'],
      ['vmdset', 'VMD 설정', 'edit'],
      ['settle', '정산', 'doc'],
    ],
  ],
  ['소통', [['ch', '채널', 'reply']]],
  [
    '시스템',
    [
      ['auto', '자동화', 'clock'],
      ['data', '데이터 연동', 'link'],
      ['feat', '기능 켜고 끄기', 'users'],
    ],
  ],
];
var KEYS = [].concat.apply(
  [],
  GROUPS.map((g) => g[1].map((x) => x[0])),
);
var NAME = {};
GROUPS.forEach((g) => g[1].forEach((x) => (NAME[x[0]] = x[1])));
var PPV = ['att', 'leave', 'card', 'eval', 'oo'];
function cur() {
  var a = S.admt || 'todo';
  if (a === 'hr') a = 'card';
  if (a === 'people') a = 'feat';
  return KEYS.indexOf(a) >= 0 ? a : 'todo';
}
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
  var c = cur();
  return GROUPS.map(function (g) {
    return (
      (g[0] ? '<p class="admgrp">' + g[0] + '</p>' : '') +
      g[1]
        .map(function (x) {
          return (
            '<button class="si' +
            (c === x[0] ? ' on' : '') +
            '" data-act="admt" data-v="' +
            x[0] +
            '"><span class="hash">' +
            ic(x[2]) +
            '</span><span class="nm">' +
            x[1] +
            '</span>' +
            (x[0] === 'todo' && todoN() ? '<b class="cnt">' + todoN() + '</b>' : '') +
            '</button>'
          );
        })
        .join('')
    );
  }).join('');
}
/* ── 처리할 것: 관리자가 손대야 하는 것만 한 줄씩 · 누르면 그 화면으로 ── */
function todoRows() {
  var b = badgeN();
  return [
    ['off', '휴무 승인 대기', calWaitN(), '근무 → 근무 배치'],
    ['fix', '출퇴근 고치기 요청', attWaitN(), '근태'],
    ['req', '발주 요청 (아직 발주 전)', b.req, 'OPS → 발주'],
    ['rcv', '입고·검수 진행 중', b.rcv, 'OPS → 입고/검수'],
    ['dp', 'DP 요청 진열 대기', b.dp, 'VMD → DP 요청'],
    ['sys', '확인할 서버 작업', healthBad(), '자동화 → 서버 상태'],
  ];
}
function todoN() {
  return todoRows()
    .filter((r) => r[0] === 'off' || r[0] === 'fix' || r[0] === 'sys')
    .reduce((n, r) => n + r[2], 0);
}
function todoHTML() {
  var L = todoRows(),
    any = L.some((r) => r[2] > 0);
  return (
    '<div class="page"><div class="card admtodo">' +
    (any ? '' : '<p class="small muted" style="margin:0">지금 처리할 게 없어요.</p>') +
    L.map(function (r) {
      return (
        '<button class="admtr' +
        (r[2] ? '' : ' zero') +
        '" data-act="admgo" data-v="' +
        r[0] +
        '"><span class="admtn">' +
        esc(r[1]) +
        '</span><span class="small muted">' +
        esc(r[3]) +
        '</span><b class="admtc">' +
        r[2] +
        '</b><span class="admtg">' +
        ic('chev') +
        '</span></button>'
      );
    }).join('') +
    '</div></div>'
  );
}
/* KPI·VMD 설정은 그 탭 데이터가 있어야 해서 그 자리에 두고, 여기선 바로 가기 */
function jumpHTML(k) {
  var T = {
    kpi: [
      'KPI 설정',
      '월 목표·목표 수준·영업 설정(정기 휴무·임시 공휴일)은 BOARD → KPI 화면에서 매출 기록과 같이 봐요.',
      'BOARD KPI 설정 열기',
    ],
    vmdset: [
      'VMD 설정',
      '구역 목록·VMD 제외 상품·오늘 할 일 규칙은 VMD 탭에서 재고·DP 기록과 같이 봐요.',
      'VMD 설정 열기',
    ],
  }[k];
  return (
    '<div class="page"><div class="card"><h3>' +
    T[0] +
    '</h3><p class="small muted" style="margin:0">' +
    T[1] +
    '</p><div class="row"><button class="btn" data-act="admgo" data-v="' +
    k +
    '">' +
    T[2] +
    '</button></div></div></div>'
  );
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
  var k = cur(),
    hd = (t, btn) => '<div class="top"><h2>' + t + '</h2><span class="sp"></span>' + (btn || '') + '</div>';
  S.admt = k;
  if (PPV.indexOf(k) >= 0) {
    var r = ppAdmin(k);
    return hd(r.t, r.btn) + r.h;
  }
  if (k === 'work' || k === 'ev') {
    var c = calAdmPage(k);
    return hd(c.t) + c.h;
  }
  if (k === 'todo') return hd('처리할 것') + todoHTML();
  if (k === 'okr') return hd('OKR') + okrCfgHTML();
  if (k === 'feat') return hd('기능 켜고 끄기') + featHTML();
  if (k === 'kpi' || k === 'vmdset') return hd(NAME[k]) + jumpHTML(k);
  return hd(NAME[k]) + adminHTML();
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
  var g = ev.target.closest && ev.target.closest('[data-act="admgo"]');
  if (g && isAdmin()) admGo(g.getAttribute('data-v'));
});
/* 설정 접기·펼치기를 기억 (다시 그려도 열린 채로) */
document.addEventListener(
  'toggle',
  function (ev) {
    var d = ev.target;
    if (!d.classList || !d.classList.contains('admcfg')) return;
    S.admOpen = S.admOpen || {};
    S.admOpen[d.getAttribute('data-k')] = d.open;
  },
  true,
);
/* 처리할 것 · 바로 가기 */
function admGo(v) {
  var IN = { off: 'work', fix: 'att', sys: 'auto' };
  S.view = null;
  S.tpane = 'conv';
  if (IN[v]) S.admt = IN[v];
  else if (v === 'req') stockGo('order');
  else if (v === 'rcv') stockGo('rcv');
  else if (v === 'dp') vmdGo('req');
  else if (v === 'vmdset') vmdGo('set');
  else if (v === 'kpi') boardGo('kpi', true);
  render();
  var pg = document.querySelector('.main .page, .stmain');
  if (pg) pg.scrollTop = 0;
}
document.addEventListener('keydown', function (ev) {
  if (ev.target && ev.target.id === 'adm-pin' && ev.key === 'Enter' && !ev.isComposing) tryPin();
});
/* 4자리를 다 넣으면 바로 확인 */
document.addEventListener('input', function (ev) {
  if (ev.target && ev.target.id === 'adm-pin' && /^\d{4}$/.test(ev.target.value)) tryPin();
});

export { adminTabHTML, adminSide, KEYS as ADMIN_KEYS };
