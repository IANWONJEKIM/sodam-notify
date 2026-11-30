/* 관리 → 데이터 연동 (시트 공유 방식) · 관리자만
   시트를 서버 이메일에 '보기 권한'으로 공유 → 링크 붙여 넣기 → 연결 확인 → 5분마다 자동으로 가져와요 */
import { fns } from './firebase.js';
import { esc, toast, hm, dayLabel } from './util.js';
import { S } from './state.js';
import { dcol } from './store.js';
import { render } from './ui/render.js';

var ORDER = ['sales', 'stock', 'pdb', 'seller', 'weather', 'visit'];
var UN = null;

function startConn() {
  if (UN) return;
  S.conn = S.conn || {};
  UN = dcol('conn').onSnapshot(
    function (s) {
      S.conn = {};
      s.forEach(function (d) {
        S.conn[d.id] = d.data();
      });
      if (S.view && S.view.k === 'admin') render();
    },
    function () {},
  );
  fns
    .httpsCallable('connInfo')()
    .then(
      function (r) {
        S.connInfo = r.data;
        if (S.view && S.view.k === 'admin') render();
      },
      function (e) {
        S.connInfo = { email: '', err: e.message };
        if (S.view && S.view.k === 'admin') render();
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
    '<div class="card conncard" id="connadm"><h3>데이터 연동 <span class="small muted">구글 시트 · 5분마다 자동</span></h3>' +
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
    h +=
      '<div class="connrow' +
      (c.err ? ' err' : on ? ' ok' : '') +
      '"><div class="connhd"><b>' +
      esc(s.label) +
      '</b><span class="small muted">' +
      esc(s.hint || '') +
      '</span></div>' +
      (on
        ? '<div class="connst small">' +
          (c.err
            ? '<span class="bad">⚠ ' + esc(c.err) + '</span>'
            : c.at
              ? '<span class="ok">✓ ' + esc(when(c.at)) + ' · ' + (c.n || 0) + (k === 'sales' ? '일' : '줄') + '</span>'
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
      '</div></div>';
  });
  return (
    h +
    '<p class="small muted" style="margin:0">시트에는 쓰지 않아요(보기 권한만 받아요). 매출은 5분, 나머지는 30분마다 새로 가져와요.</p></div>'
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
    } catch (e) {
      toast(v);
    }
    return true;
  }
  if (a === 'connsave' || a === 'connsync') {
    var inp = document.getElementById('cn-' + v),
      link = inp ? inp.value.trim() : '';
    if (a === 'connsave' && !link) {
      toast('시트 링크를 붙여 넣어 주세요');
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
        else toast('가져왔어요 · ' + ((s && s.n) || 0) + (v === 'sales' ? '일' : '줄'));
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
export { connHTML, connActs };
