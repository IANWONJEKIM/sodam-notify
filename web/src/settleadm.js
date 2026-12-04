/* 💰 관리자 탭 → 정산 (원제님 2026-12-04): 정산 PIN 정하기 · 정산 메일(회사 공용 Gmail) 앱 비밀번호 연결
   원문(PIN·비밀번호)은 서버만 읽는 secrets 에 두고, 화면엔 정했는지·끝 4자리만 (st_meta, 관리자 읽기) */
import { S, UN, isAdmin } from './state.js';
import { db, fns } from './firebase.js';
import { dataPath } from './store.js';
import { esc, toast } from './util.js';
import { render } from './ui/render.js';

var ON = false,
  META = { pin: null, mail: null },
  BUSY = '';
function start() {
  if (ON || !S.u || !isAdmin()) return;
  ON = true;
  var subs = ['pin', 'mail'].map(function (k) {
    return db.doc(dataPath('st_meta/' + k)).onSnapshot(
      function (d) {
        META[k] = d.exists ? d.data() : null;
        if (S.tab === 'admin') render();
      },
      function () {},
    );
  });
  UN.push(function () {
    subs.forEach(function (f) {
      f();
    });
    ON = false;
  });
}
function when(ms) {
  if (!ms) return '';
  var d = new Date(ms);
  return d.getMonth() + 1 + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
}
function settleAdminHTML() {
  start();
  var p = META.pin,
    m = META.mail;
  return (
    '<div class="page">' +
    '<div class="card"><h3>💰 정산 PIN</h3><p class="small muted" style="margin:0">BOARD → 정산은 이 PIN 4자리를 아는 사람만 열 수 있어요(한 번 열면 12시간). ' +
    (p && p.set
      ? '지금 PIN 이 정해져 있어요 · ' + when(p.at) + ' 바꿈. 바꾸면 열려 있던 사람도 다시 넣어야 해요.'
      : '<b>아직 PIN 이 없어요.</b> 정해야 정산을 열 수 있어요.') +
    '</p><div class="row"><input class="inp" id="sp-new" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="new-password" placeholder="새 PIN 4자리" aria-label="새 정산 PIN" style="max-width:160px"><button class="btn" data-act="sppin"' +
    (BUSY === 'pin' ? ' disabled' : '') +
    '>' +
    (p && p.set ? 'PIN 바꾸기' : 'PIN 정하기') +
    '</button></div></div>' +
    '<div class="card"><h3>✉️ 정산 메일 <span class="small muted">회사 공용 Gmail · ominbpt@gmail.com</span></h3>' +
    '<p class="small muted" style="margin:0">정산 메일은 서버가 이 계정으로 보내요. 그 계정의 <b>앱 비밀번호(16자리)</b>를 넣으면 바로 아래 주소로 시험 메일을 보내 확인해요. 비밀번호는 서버만 읽는 곳에 두고 여기엔 끝 4자리만 보여요.</p>' +
    (m
      ? '<p class="small" style="margin:0">' +
        (m.test && m.test.ok ? '✅ 연결됨' : '⚠️ ' + esc((m.test && m.test.msg) || '확인 안 됨')) +
        ' · 비밀번호 끝 <b>' +
        esc(m.last4 || '') +
        '</b> · ' +
        when(m.at) +
        '</p>'
      : '<p class="small" style="margin:0"><b>아직 연결 안 됨</b></p>') +
    '<div class="row"><input class="inp" id="sm-pass" type="password" autocomplete="new-password" placeholder="앱 비밀번호 16자리" aria-label="앱 비밀번호" style="flex:1 1 180px"><input class="inp" id="sm-test" type="email" autocomplete="email" placeholder="시험 메일 받을 주소" value="' +
    esc((S.u && S.u.email) || '') +
    '" aria-label="시험 메일 받을 주소" style="flex:1 1 180px"><button class="btn" data-act="smsave"' +
    (BUSY === 'mail' ? ' disabled' : '') +
    '>' +
    (BUSY === 'mail' ? '시험하는 중…' : '저장하고 시험') +
    '</button>' +
    (m ? '<button class="btn ghost" data-act="smdel">연결 끊기</button>' : '') +
    '</div></div></div>'
  );
}
function call(name, data, k, okMsg) {
  BUSY = k;
  render();
  return fns
    .httpsCallable(name, { timeout: 70000 })(data)
    .then(
      function (r) {
        var d = r.data || {};
        toast(d.err ? d.err : okMsg);
      },
      function (e) {
        toast('하지 못했어요 · ' + ((e && e.message) || ''));
      },
    )
    .then(function () {
      BUSY = '';
      render();
    });
}
document.addEventListener('click', function (ev) {
  var b = ev.target.closest && ev.target.closest('[data-act="sppin"],[data-act="smsave"],[data-act="smdel"]');
  if (!b || !isAdmin()) return;
  var a = b.getAttribute('data-act');
  if (a === 'sppin') {
    var e = document.getElementById('sp-new'),
      v = e ? e.value.trim() : '';
    if (!/^\d{4}$/.test(v)) return toast('숫자 4자리를 넣어 주세요');
    e.value = '';
    e.blur();
    return call('settlePinSet', { pin: v }, 'pin', '정산 PIN 을 정했어요');
  }
  if (a === 'smsave') {
    var p = document.getElementById('sm-pass'),
      t = document.getElementById('sm-test');
    if (!p || !p.value.trim()) return toast('앱 비밀번호를 넣어 주세요');
    var pass = p.value;
    p.value = '';
    p.blur();
    return call(
      'settleMailKey',
      { pass: pass, test: t ? t.value.trim() : '' },
      'mail',
      '연결했어요 · 시험 메일을 확인해 주세요',
    );
  }
  if (a === 'smdel') {
    if (b.getAttribute('data-sure') !== '1') {
      b.setAttribute('data-sure', '1');
      b.textContent = '정말 끊기';
      b.classList.add('danger');
      return;
    }
    return call('settleMailKey', { del: true }, 'mail', '정산 메일 연결을 끊었어요');
  }
});

export { settleAdminHTML };
