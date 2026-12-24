/* 관리 → 데이터 연동 (시트 공유 방식) · 관리자만
   시트를 서버 이메일에 '보기 권한'으로 공유 → 링크 붙여 넣기 → 연결 확인 → 5분마다 자동으로 가져와요 */
import { listen, listening } from './listen.js';
import { onActs } from './acts.js';
import { fns } from './firebase.js';
import { esc, toast, hm, dayLabel } from './util.js';
import { S } from './state.js';
import { dcol } from './store.js';
import { render } from './redraw.js';
import { tossHTML, tossActs } from './toss.js';
import { plugHTML, plugActs } from './stockplug.js';
import { dayoutHTML, dayoutActs } from './dayout.js';
import { pnameHTML, pnameActs } from './pname.js';

/* 2026-12-17 원제님: 상품 DB·실시간 재고·실시간 매출 시트는 끊음 (상품·재고·제조사 = 포스 플러그인, 매출 = 토스 API) */
var ORDER = ['seller', 'weather', 'visit'];
/* API 로 바꿀 수 있는 데이터 (셀러관리 보드는 매장이 직접 쓰는 시트라 API 없음) · 원제님 2026-12-03 */
var API = {
  weather: { prov: '기상청 · 공공데이터포털 서비스키', ex: ['stn', '관측소 번호 (서울 108)'], def: '108', live: 1 },
  visit: { prov: '방문자 집계 업체', ex: ['store', '매장 ID'] },
};
function modeOf(k, c) {
  var m = (S.connMode || {})[k];
  return m || (c.api ? 'api' : 'sheet');
}
/* API 칸: 키는 가린 글자로 받고, 저장하면 서버가 바로 한 번 불러 봐요. 화면엔 끝 4자리만 */
function apiHTML(k, c) {
  var a = API[k],
    x = c.api || {},
    t = x.test || {},
    busy = S.connBusy === 'api_' + k,
    ev = (x.extra || {})[a.ex[0]] || (x.at ? '' : a.def || '');
  return (
    '<div class="connapi">' +
    '<div class="small muted">' +
    esc(a.prov) +
    '</div>' +
    (x.at
      ? '<div class="connst small">🔑 <code>••••' +
        esc(x.last4 || '') +
        '</code> · ' +
        esc(when(x.at)) +
        ' 저장 · ' +
        (t.ok === true
          ? '<span class="ok">✓ ' + esc(t.msg || '') + '</span>'
          : t.ok === false
            ? '<span class="bad">⚠ ' + esc(t.msg || '') + '</span>'
            : '<span class="muted">' + esc(t.msg || '') + '</span>') +
        '</div>'
      : '') +
    '<div class="connin"><input class="inp" type="password" id="ak-' +
    k +
    '" autocomplete="new-password" placeholder="' +
    (x.at ? '새 키로 바꿀 때만 넣어요' : 'API 키') +
    '"' +
    (busy ? ' disabled' : '') +
    '><input class="inp connex" id="ax-' +
    k +
    '" placeholder="' +
    esc(a.ex[1]) +
    '" value="' +
    esc(ev) +
    '" autocomplete="off"' +
    (busy ? ' disabled' : '') +
    '></div><div class="connin"><button class="btn sm" data-act="apisave" data-v="' +
    k +
    '"' +
    (busy ? ' disabled' : '') +
    '>' +
    (busy ? '테스트 중…' : '저장하고 테스트') +
    '</button>' +
    (x.at
      ? '<button class="btn sm ghost' +
        (S.apiDel === k ? ' bad' : '') +
        '" data-act="apidel" data-v="' +
        k +
        '">' +
        (S.apiDel === k ? '해제 확인' : '연결 해제') +
        '</button>'
      : '') +
    '</div>' +
    (a.live
      ? ''
      : '<p class="small muted" style="margin:0">키는 저장해 둬요. 가져오기는 이 API 안내 문서를 받은 뒤 붙이고, 그전까지는 시트에서 가져와요.</p>') +
    '</div>'
  );
}

function startConn() {
  if (listening('adm:conn')) return; /* 로그아웃하면 state.off 가 꺼서 다시 켜져요 */
  S.conn = S.conn || {};
  listen(
    'adm:conn',
    dcol('conn'),
    function (s) {
      S.conn = {};
      s.forEach(function (d) {
        S.conn[d.id] = d.data();
      });
      if (S.tab === 'admin' || (S.view && S.view.k === 'admin')) render();
    },
    function () {},
  );
  fns
    .httpsCallable('connInfo')()
    .then(
      function (r) {
        S.connInfo = r.data;
        if (S.tab === 'admin' || (S.view && S.view.k === 'admin')) render();
      },
      function (e) {
        S.connInfo = { email: '', err: e.message };
        if (S.tab === 'admin' || (S.view && S.view.k === 'admin')) render();
      },
    );
}
function when(t) {
  if (!t) return '';
  return dayLabel(t) + ' ' + hm(t);
}
function connHTML() {
  startConn();
  var info = S.connInfo || {},
    src = info.sources || {},
    em = info.email;
  var h =
    '<div class="card conncard" id="connadm"><h3>데이터 연동 <span class="small muted">구글 시트 · 30분마다 자동</span></h3>' +
    '<ol class="connhow small"><li>구글 클라우드에서 <b>Google Sheets API</b>가 켜져 있어야 해요 (처음 한 번)</li><li>아래 이메일에 시트를 <b>보기 권한</b>으로 공유해요</li><li>시트 링크를 붙여 넣고 <b>연결</b>을 눌러요</li></ol>' +
    '<div class="connem">' +
    (em
      ? '<code>' +
        esc(em) +
        '</code><button class="btn sm ghost" data-act="conncopy" data-v="' +
        esc(em) +
        '">복사</button>'
      : '<span class="small muted">' +
        (info.err
          ? '서버 이메일을 불러오지 못했어요 · ' + esc(info.err)
          : info.sources
            ? '서버 이메일을 확인하지 못했어요 (에뮬레이터에서는 안 보여요. 배포한 앱에서 보여요)'
            : '서버 이메일을 불러오는 중…') +
        '</span>') +
    '</div>';
  ORDER.forEach(function (k) {
    var s = src[k] || { label: k },
      c = (S.conn || {})[k] || {},
      on = !!c.sheetId,
      busy = S.connBusy === k;
    var isApi = !!API[k] && modeOf(k, c) === 'api';
    var sheet =
      (on
        ? '<div class="connst small">' +
          (c.err
            ? '<span class="bad">⚠ ' + esc(c.err) + '</span>'
            : c.at
              ? '<span class="ok">✓ ' + esc(when(c.at)) + ' · ' + (c.n || 0) + '줄' + '</span>'
              : '<span class="muted">처음 가져오는 중…</span>') +
          ' · <span class="muted">' +
          esc(c.title || '') +
          (c.tab ? ' / ' + esc(c.tab) : '') +
          '</span></div>'
        : '') +
      '<div class="connin"><input class="inp" id="cn-' +
      k +
      '" placeholder="https://docs.google.com/spreadsheets/d/…" autocomplete="off" value="' +
      (on ? esc('https://docs.google.com/spreadsheets/d/' + c.sheetId) : '') +
      '"' +
      (busy ? ' disabled' : '') +
      '><button class="btn sm" data-act="connsave" data-v="' +
      k +
      '"' +
      (busy ? ' disabled' : '') +
      '>' +
      (busy ? '확인 중…' : on ? '다시 연결' : '연결') +
      '</button>' +
      (on
        ? '<button class="btn sm ghost" data-act="connsync" data-v="' +
          k +
          '"' +
          (busy ? ' disabled' : '') +
          '>지금 가져오기</button>'
        : '') +
      '</div>';
    /* 가져오는 방법: 구글 시트 | API (셀러관리 보드는 시트만) */
    var mode = API[k]
      ? '<div class="chips connmode"><button class="chip" data-act="connmode" data-v="' +
        k +
        '" data-id="sheet" aria-pressed="' +
        !isApi +
        '">구글 시트</button><button class="chip" data-act="connmode" data-v="' +
        k +
        '" data-id="api" aria-pressed="' +
        isApi +
        '">API' +
        (c.api ? ' 🔑' : '') +
        '</button></div>'
      : '';
    h +=
      '<div class="connrow' +
      (c.err ? ' err' : on ? ' ok' : '') +
      '"><div class="connhd"><b>' +
      esc(s.label) +
      '</b><span class="small muted">' +
      esc(s.hint || '') +
      '</span></div>' +
      mode +
      (isApi ? apiHTML(k, c) : sheet) +
      '</div>';
  });
  return (
    fold(
      'sheet',
      h +
        '<p class="small muted" style="margin:0">시트에는 쓰지 않아요(보기 권한만 받아요). 30분마다 새로 가져와요. 매출은 토스플레이스 API, 상품·재고·브랜드는 포스 플러그인에서 받아요.</p></div>',
    ) +
    fold('toss', tossHTML()) +
    fold('plug', plugHTML()) +
    fold('dayout', dayoutHTML()) +
    fold('pname', pnameHTML())
  );
}
/* 카드 접기·펼치기 (원제님 2026-12-05: 데이터 연동 내용이 많아져서) — 카드 제목 줄을 누르면 접혀요.
   제목 안 버튼(새로 보기 등)은 그 버튼 동작만. 펼친 카드는 이 기기에 기억(localStorage sodam_cfold), 처음엔 모두 접힘 */
var FOLD = (function () {
  try {
    return JSON.parse(localStorage.getItem('sodam_cfold') || '{}') || {};
  } catch {
    return {};
  }
})();
function fold(k, html) {
  var open = !!FOLD[k];
  return html
    .replace('class="card conncard"', 'class="card conncard fold' + (open ? '' : ' folded') + '"')
    .replace(
      '<h3>',
      '<h3 data-act="cfold" data-v="' + k + '" role="button" tabindex="0" aria-expanded="' + open + '">',
    );
}
function keepInputs() {
  var o = {};
  ORDER.forEach(function (k) {
    var e = document.getElementById('cn-' + k);
    if (e) o[k] = e.value;
  });
  return o;
}
function restoreInputs(o) {
  Object.keys(o).forEach(function (k) {
    var e = document.getElementById('cn-' + k);
    if (e && o[k]) e.value = o[k];
  });
}
function connActs(a, b, id, v) {
  if (a === 'cfold') {
    if (FOLD[v]) delete FOLD[v];
    else FOLD[v] = 1;
    try {
      localStorage.setItem('sodam_cfold', JSON.stringify(FOLD));
    } catch {}
    render();
    return true;
  }
  if (tossActs(a, b, id, v)) return true;
  if (plugActs(a, b)) return true;
  if (dayoutActs(a)) return true;
  if (pnameActs(a, b)) return true;
  /* 가져오는 방법 고르기 (화면만 바꿔요 · API 키를 저장해야 API 로 바뀌어요) */
  if (a === 'connmode') {
    S.connMode = S.connMode || {};
    S.connMode[v] = b.getAttribute('data-id');
    S.apiDel = null;
    render();
    return true;
  }
  if (a === 'apisave') {
    var ki = document.getElementById('ak-' + v),
      xi = document.getElementById('ax-' + v),
      secret = ki ? ki.value.trim() : '',
      ex = {};
    if (!secret && !((S.conn || {})[v] || {}).api) {
      toast('API 키를 입력해 주세요');
      return true;
    }
    ex[API[v].ex[0]] = xi ? xi.value.trim() : '';
    S.connBusy = 'api_' + v;
    render();
    fns
      .httpsCallable('apiKeySave', { timeout: 70000 })({ key: v, secret: secret, extra: ex })
      .then(
        function (r) {
          S.connBusy = null;
          var t = r.data || {};
          toast(t.ok === true ? '✓ ' + t.msg : t.ok === false ? '저장했어요 · ⚠ ' + t.msg : t.msg || '저장했어요');
          render();
        },
        function (e) {
          S.connBusy = null;
          toast(e.message || '저장하지 못했어요');
          render();
        },
      );
    return true;
  }
  /* 연결 끊기: 두 번 눌러요 → 키를 지우고 시트로 */
  if (a === 'apidel') {
    if (S.apiDel !== v) {
      S.apiDel = v;
      render();
      return true;
    }
    S.apiDel = null;
    fns
      .httpsCallable('apiKeyDel')({ key: v })
      .then(
        function () {
          S.connMode = S.connMode || {};
          S.connMode[v] = 'sheet';
          toast('API 연결을 해제했어요 · 키도 삭제했어요');
          render();
        },
        function (e) {
          toast(e.message || '해제하지 못했어요');
        },
      );
    return true;
  }
  if (a === 'conncopy') {
    try {
      navigator.clipboard.writeText(v).then(
        function () {
          toast('이메일을 복사했어요');
        },
        function () {
          toast(v);
        },
      );
    } catch {
      toast(v);
    }
    return true;
  }
  if (a === 'connsave' || a === 'connsync') {
    var inp = document.getElementById('cn-' + v),
      link = inp ? inp.value.trim() : '';
    if (a === 'connsave' && !link) {
      toast('시트 링크를 붙여넣어 주세요');
      return true;
    }
    var keep = keepInputs();
    S.connBusy = v;
    render();
    restoreInputs(keep);
    var call =
      a === 'connsave'
        ? fns.httpsCallable('connSave', { timeout: 130000 })({ key: v, link: link })
        : fns.httpsCallable('connSync', { timeout: 300000 })({ key: v });
    call.then(
      function (r) {
        S.connBusy = null;
        var d = r.data || {},
          s = a === 'connsave' ? d.sync : d[v];
        if (s && !s.ok) toast('연결은 됐지만 가져오지 못했어요 · ' + s.err);
        else if (a === 'connsave')
          toast(
            '연결했어요 · ' +
              (d.title || '') +
              (d.guessed ? " ('" + d.tab + "' 탭으로 맞췄어요. 아니면 알려 주세요)" : ''),
          );
        else toast('가져왔어요 · ' + ((s && s.n) || 0) + '줄');
        render();
      },
      function (e) {
        S.connBusy = null;
        toast(e.message || '연결하지 못했어요');
        render();
        restoreInputs(keep);
      },
    );
    return true;
  }
  return false;
}
onActs('conn', 50, connActs);
export { connHTML };
