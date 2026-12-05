/* 💰 관리자 탭 → 정산 (원제님 2026-12-04): 정산 PIN 정하기 · 정산 메일(회사 공용 Gmail) 앱 비밀번호 연결
   원문(PIN·비밀번호)은 서버만 읽는 secrets 에 두고, 화면엔 정했는지·끝 4자리만 (st_meta, 관리자 읽기) */
import { S, UN, isAdmin } from './state.js';
import { db, fns } from './firebase.js';
import { dataPath } from './store.js';
import { esc, toast } from './util.js';
import { render } from './ui/render.js';

var ON = false,
  META = { pin: null, mail: null },
  BUSY = '',
  SRC = null /* 정산 매출 출처 + 시트 vs API 비교 (settleSrc) */,
  SRCL = false,
  SURE = false;
/* 정산 매출 출처 (원제님 2026-12-05): 12월부터 토스플레이스 API · 바꾸기 전에 정산 계산 그대로 시트와 비교 */
function loadSrc(say) {
  if (SRCL) return;
  SRCL = true;
  fns
    .httpsCallable('settleSrc', { timeout: 130000 })({ act: 'info' })
    .then(
      function (r) {
        SRC = r.data || {};
        if (say) toast('새로 비교했어요');
      },
      function (e) {
        SRC = { err: (e && e.message) || '불러오지 못했어요' };
      },
    )
    .then(function () {
      SRCL = false;
      if (S.tab === 'admin') render();
    });
}
function won(n) {
  return Math.round(n || 0).toLocaleString('ko-KR');
}
function md(d) {
  return +d.slice(5, 7) + '/' + +d.slice(8);
}
function srcHTML() {
  if (!SRC && !SRCL) loadSrc();
  var x = SRC || {},
    api = x.src === 'api',
    c = x.cmp,
    h =
      '<div class="card" id="stsrc"><h3>📊 정산 매출 출처 <button class="btn sm ghost" data-act="stsre" style="margin-left:auto"' +
      (SRCL ? ' disabled' : '') +
      '>' +
      (SRCL ? '비교하는 중…' : '새로 비교') +
      '</button></h3>' +
      '<p class="small muted" style="margin:0">정산의 \'실시간 매출 불러오기\'가 읽는 곳이에요. API 로 바꾸면 <b>' +
      (x.cut ? md(x.cut) : '12/1') +
      "부터</b>는 토스플레이스 API 주문, 그 전은 지금처럼 매출 시트예요. 바꾼 뒤엔 정산 화면에서 '실시간 매출 불러오기'를 다시 눌러 주세요.</p>";
  if (x.err) h += '<p class="small bad" style="margin:0">⚠ ' + esc(x.err) + '</p>';
  if (!SRC) return h + '<p class="small muted" style="margin:0">불러오는 중…</p></div>';
  /* 비교 */
  if (c) {
    h +=
      '<p class="small" style="margin:0"><b>시트 vs API</b> ' +
      md(c.from) +
      ' ~ ' +
      md(c.to) +
      ' · 정산 계산 그대로(판매·0원, 상품 줄마다 수량·정가·실판매금액·카테고리) · ' +
      (c.ok
        ? '<span class="ok">✓ 모두 같아요 (상품 줄 ' + c.same + ')</span>'
        : '<span class="ok">같음 ' +
          c.same +
          '</span> · <span class="' +
          (c.diff ? 'bad' : 'muted') +
          '">다름 ' +
          c.diff +
          '</span> · <span class="' +
          (c.onlySheet ? 'bad' : 'muted') +
          '">시트에만 ' +
          c.onlySheet +
          '</span> · <span class="' +
          (c.onlyApi ? 'bad' : 'muted') +
          '">API 에만 ' +
          c.onlyApi +
          '</span>') +
      '</p>';
    var ds = Object.keys(c.days || {}).sort();
    if (ds.length)
      h +=
        '<div class="stsday">' +
        ds
          .map(function (d) {
            var t = c.days[d],
              same = t.s.net === t.a.net && t.s.g === t.a.g && t.s.q === t.a.q;
            return (
              '<div class="small"><span class="nm">' +
              md(d) +
              '</span><span>시트 ' +
              won(t.s.net) +
              '</span><span>API ' +
              won(t.a.net) +
              '</span><span class="' +
              (same ? 'ok' : 'bad') +
              '">' +
              (same ? '✓' : '차이 ' + won(t.a.net - t.s.net)) +
              '</span></div>'
            );
          })
          .join('') +
        '</div><p class="small muted" style="margin:0">금액 = 실판매금액 합 (정가 − 할인)</p>';
    if (c.ex && c.ex.length)
      h +=
        '<div class="stsex">' +
        c.ex
          .map(function (e) {
            var w =
              e.k === 'diff'
                ? '시트 ' +
                  e.s[0] +
                  '개·' +
                  won(e.s[2]) +
                  ' / API ' +
                  e.a[0] +
                  '개·' +
                  won(e.a[2]) +
                  (e.s[3] !== e.a[3] ? ' · 카테고리 ' + esc(e.s[3]) + '→' + esc(e.a[3]) : '')
                : e.k === 'sheet'
                  ? '시트에만 · ' + e.s[0] + '개·' + won(e.s[2])
                  : 'API 에만 · ' + e.a[0] + '개·' + won(e.a[2]);
            return (
              '<div class="small"><span class="muted">' +
              md(e.d) +
              '</span> ' +
              esc(e.n) +
              ' <span class="bad">' +
              w +
              '</span></div>'
            );
          })
          .join('') +
        '</div>';
  } else if (!x.err)
    h +=
      '<p class="small muted" style="margin:0">비교할 날이 아직 없어요 (' +
      (x.cut ? md(x.cut) : '') +
      '부터 어제까지)</p>';
  h +=
    '<div class="chips"><button class="chip" data-act="stsrc" data-v="sheet" aria-pressed="' +
    !api +
    '">구글 시트</button><button class="chip' +
    (SURE ? ' bad' : '') +
    '" data-act="stsrc" data-v="api" aria-pressed="' +
    api +
    '">' +
    (SURE
      ? c && c.ok
        ? '한 번 더 누르면 API 로'
        : c
          ? '다른 줄이 있어요 · 그래도 API 로'
          : '비교를 못 했어요 · 그래도 API 로'
      : 'API (' + (x.cut ? md(x.cut) : '12/1') + '부터)') +
    '</button></div></div>';
  return h;
}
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
    srcHTML() +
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
        ' · 받는 분께 <b>' +
        esc((m.name ? m.name + ' <' + (m.from || 'semd@omin.co.kr') + '>' : m.from) || 'semd@omin.co.kr') +
        '</b>로 보여요 · 비밀번호 끝 <b>' +
        esc(m.last4 || '') +
        '</b> · ' +
        when(m.at) +
        '</p>'
      : '<p class="small" style="margin:0"><b>아직 연결 안 됨</b></p>') +
    '<div class="row"><input class="inp" id="sm-from" type="email" autocomplete="off" placeholder="보내는 사람 주소" value="' +
    esc((m && m.from) || 'semd@omin.co.kr') +
    '" aria-label="받는 분께 보일 보내는 사람 주소" style="flex:1 1 180px"><input class="inp" id="sm-name" maxlength="40" placeholder="보내는 사람 이름" value="' +
    esc(m && m.name != null ? m.name : '소담상회') +
    '" aria-label="보내는 사람 이름" style="flex:1 1 140px"></div>' +
    '<p class="small muted" style="margin:0">보내는 사람 주소는 ominbpt Gmail 설정 → 계정 및 가져오기 → <b>다른 주소에서 메일 보내기</b>에 등록된 주소여야 그대로 보여요(아니면 ominbpt@gmail.com 으로 바뀌어요).</p>' +
    '<div class="row"><input class="inp" id="sm-pass" type="password" autocomplete="new-password" placeholder="' +
    (m ? '앱 비밀번호 (바꿀 때만)' : '앱 비밀번호 16자리') +
    '" aria-label="앱 비밀번호" style="flex:1 1 180px"><input class="inp" id="sm-test" type="email" autocomplete="email" placeholder="시험 메일 받을 주소" value="' +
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
  var b =
    ev.target.closest &&
    ev.target.closest(
      '[data-act="sppin"],[data-act="smsave"],[data-act="smdel"],[data-act="stsre"],[data-act="stsrc"]',
    );
  if (!b || !isAdmin()) return;
  var a = b.getAttribute('data-act');
  if (a === 'stsre') return loadSrc(true);
  if (a === 'stsrc') {
    var sv = b.getAttribute('data-v');
    if (sv === ((SRC && SRC.src) || 'sheet')) return;
    if (sv === 'api' && !SURE) {
      SURE = true;
      return render();
    }
    SURE = false;
    return fns
      .httpsCallable('settleSrc', { timeout: 70000 })({ act: 'set', src: sv })
      .then(
        function () {
          toast(
            sv === 'api'
              ? '정산 매출을 API 로 바꿨어요 · 정산에서 실시간 매출 불러오기를 다시 눌러 주세요'
              : '정산 매출을 시트로 되돌렸어요',
          );
          SRC = Object.assign({}, SRC, { src: sv });
          render();
        },
        function (e) {
          toast('바꾸지 못했어요 · ' + ((e && e.message) || ''));
        },
      );
  }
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
    if ((!p || !p.value.trim()) && !META.mail) return toast('앱 비밀번호를 넣어 주세요');
    var pass = p ? p.value : '',
      fr = document.getElementById('sm-from'),
      nm = document.getElementById('sm-name');
    if (p) {
      p.value = '';
      p.blur();
    }
    return call(
      'settleMailKey',
      {
        pass: pass,
        test: t ? t.value.trim() : '',
        from: fr ? fr.value.trim() : '',
        name: nm ? nm.value.trim() : '',
      },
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
