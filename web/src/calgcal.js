/* 🔗 구글 캘린더 연결(구독 주소·가져오기) · 휴대폰 보기 창 (검수 3단계 2026-12-20, cal.js 에서 나눔) */
import { fns } from './firebase.js';
import { esc, toast, errMsg } from './util.js';
import { S } from './state.js';
import { render, renderOverlay } from './redraw.js';
import { ic } from './ui/icons.js';
import { C, vis, visL, pjScope, crewAll, pickHTML } from './calcore.js';
/* 휴대폰: 보기(캘린더 켜고 끄기) 창 */
/* ── 📅 구글 캘린더에 연결 (선택) ──
   내 전용 구독 주소(.ics)를 구글 캘린더 '다른 캘린더 + → URL로 추가'에 넣으면, 내 근무·승인된 휴무·내 일정·매장 일정가 구글 캘린더에 보여요.
   한쪽 방향(앱 → 구글) · 구글이 몇 시간마다 새로 가져가요 · 서버 calFeed(주소 만들기·새로·끊기)·ical(주소) */
var GC_EMU = import.meta.env.VITE_EMU === '1';
function gcalUrl(k) {
  return (
    (GC_EMU
      ? 'http://127.0.0.1:5001/demo-sodam/asia-northeast3/ical/'
      : 'https://asia-northeast3-sodam-notify.cloudfunctions.net/ical/') +
    k +
    '.ics'
  );
}
/* 📋 보고용 근무자 명단 링크 (관리자, 원제님 2026-12-04): 로그인 없이 날짜별 근무자 이름만 보는 주소 · 서버 rosterLink·roster */
function rosterUrl(k) {
  return (
    (GC_EMU
      ? 'http://127.0.0.1:5001/demo-sodam/asia-northeast3/roster/'
      : 'https://asia-northeast3-sodam-notify.cloudfunctions.net/roster/') + k
  );
}
function rlCall(act) {
  C.rl = Object.assign(C.rl || {}, { busy: true, err: '' });
  render();
  return fns
    .httpsCallable('rosterLink')({ act: act })
    .then(
      function (r) {
        C.rl = { key: (r.data && r.data.key) || '', busy: false };
        render();
      },
      function (e) {
        C.rl = { key: (C.rl && C.rl.key) || '', busy: false, err: errMsg(e) };
        render();
      },
    );
}
function rosterLinkHTML() {
  if (!C.rl) setTimeout(() => !C.rl && rlCall('get'));
  var g = C.rl || { busy: true },
    u = g.key ? rosterUrl(g.key) : '';
  return (
    '<div class="card"><h3>📋 보고용 근무자 명단 링크</h3><p class="small muted" style="margin:0">로그인 없이 링크만 있으면 날짜별 근무자 <b>이름만</b> 보는 페이지예요(휴무 신청·휴게조·연락처 등은 안 보여요). 열 때마다 최신 근무표예요.</p>' +
    (g.busy && !g.key
      ? '<p class="small muted">불러오는 중…</p>'
      : g.key
        ? '<div class="connem"><code class="hkurl">' +
          esc(u) +
          '</code><button class="btn sm" data-act="gcalcopy" data-v="' +
          esc(u) +
          '">' +
          ic('copy') +
          ' 복사</button></div><div class="obtns"><a class="btn sm ghost" href="' +
          esc(u) +
          '" target="_blank" rel="noopener">열어 보기</a><button class="btn sm ' +
          (g.sure ? 'danger' : 'ghost') +
          '" data-act="rlnew"' +
          (g.busy ? ' disabled' : '') +
          '>' +
          (g.sure ? '정말 새로 만들기 (예전 링크 끊김)' : '새로 만들기') +
          '</button><button class="btn sm ghost" data-act="rloff"' +
          (g.busy ? ' disabled' : '') +
          '>링크 해제</button></div>'
        : '<div class="obtns"><button class="btn" data-act="rlnew"' +
          (g.busy ? ' disabled' : '') +
          '>보고용 링크 만들기</button></div>') +
    (g.err ? '<p class="small" style="color:var(--bad);margin:0">' + esc(g.err) + '</p>' : '') +
    '</div>'
  );
}
function gcalCall(act) {
  S.gcal = Object.assign(S.gcal || {}, { busy: true });
  renderOverlay();
  return fns
    .httpsCallable('calFeed')({ act: act })
    .then(
      function (r) {
        S.gcal = { key: (r.data && r.data.key) || '', busy: false };
        renderOverlay();
      },
      function (e) {
        S.gcal = { key: (S.gcal && S.gcal.key) || '', busy: false, err: errMsg(e) };
        renderOverlay();
      },
    );
}
function gcalHTML() {
  var g = S.gcal || {},
    u = g.key ? gcalUrl(g.key) : '';
  return (
    '<div class="ovbg" data-act="gcalx"></div><div class="dlg gcaldlg" role="dialog" aria-label="구글 캘린더 연결"><div class="dlg-hd"><h3>📅 구글 캘린더 연결</h3><button class="btn sm ghost" data-act="gcalx">닫기</button></div>' +
    '<h4 class="ginh first">앱 → 구글 <span class="small muted">앱 일정을 구글 캘린더에서 보기</span></h4><p class="small muted" style="margin:0">선택이에요. 연결하면 <b>내 근무 · 승인된 휴무 · 내 일정 · 매장 일정</b>가 내 구글 캘린더에 보여요. 앱 → 구글 한쪽으로만 가고, 구글이 몇 시간마다 새로 가져가요.</p>' +
    (g.busy && !g.key
      ? '<p class="small muted">불러오는 중…</p>'
      : g.key
        ? '<ol class="gcsteps small"><li>아래 주소를 복사해요</li><li>컴퓨터에서 구글 캘린더 → 왼쪽 <b>다른 캘린더 +</b> → <b>URL로 추가</b></li><li>주소를 붙여 넣고 <b>캘린더 추가</b> (휴대폰 구글 캘린더 앱에도 같이 보여요)</li></ol>' +
          '<div class="connem"><code class="hkurl">' +
          esc(u) +
          '</code><button class="btn sm" data-act="gcalcopy" data-v="' +
          esc(u) +
          '">' +
          ic('copy') +
          ' 복사</button></div>' +
          '<div class="obtns"><a class="btn ghost" href="https://calendar.google.com/calendar/r/settings/addbyurl" target="_blank" rel="noopener">구글 캘린더 열기</a></div>' +
          '<p class="small muted" style="margin:0">주소를 아는 사람은 내 일정을 볼 수 있어요. 남에게 보내지 말고, 새었으면 <b>주소 새로 만들기</b>로 바꿔요(예전 주소는 바로 끊겨요).</p>' +
          '<div class="obtns"><button class="btn sm ' +
          (g.sure ? 'danger' : 'ghost') +
          '" data-act="gcalnew"' +
          (g.busy ? ' disabled' : '') +
          '>' +
          (g.sure ? '정말 새로 만들기 (예전 주소 끊김)' : '주소 새로 만들기') +
          '</button><button class="btn sm ghost" data-act="gcaloff"' +
          (g.busy ? ' disabled' : '') +
          '>연결 해제</button></div>'
        : '<div class="obtns"><button class="btn" data-act="gcalnew"' +
          (g.busy ? ' disabled' : '') +
          '>내 주소 만들기</button></div>') +
    (g.err ? '<p class="small" style="color:var(--bad);margin:0">' + esc(g.err) + '</p>' : '') +
    ginHTML() +
    '</div>'
  );
}
/* ── 구글 → 앱: 내 구글 캘린더 일정을 앱 캘린더에서 보기 (원제님 2026-12-03) ──
   구글 캘린더의 'iCal 형식의 비공개 주소'를 붙여 넣으면 서버(gcalPull)가 30분마다 가져와요 · 나만 봐요 */
function agoTxt(ms) {
  var m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? '방금' : m < 60 ? m + '분 전' : Math.round(m / 60) + '시간 전';
}
function ginHTML() {
  var G = S.gin || {},
    on = !!(C.gc && C.gc.list);
  var h = '<h4 class="ginh">구글 → 앱 <span class="small muted">내 구글 일정을 앱 캘린더에서 보기</span></h4>';
  if (on)
    h +=
      '<p class="small" style="margin:0">✅ 구글 일정 <b>' +
      (C.gc.n || 0) +
      '개</b>를 보고 있어요 · ' +
      agoTxt(C.gc.at || 0) +
      ' 가져옴 · 30분마다 새로 가져와요</p>' +
      (C.gc.err
        ? '<p class="small" style="color:var(--bad);margin:0">마지막 가져오기 실패: ' + esc(C.gc.err) + '</p>'
        : '') +
      '<div class="obtns"><button class="btn sm ghost" data-act="ginsync"' +
      (G.busy ? ' disabled' : '') +
      '>지금 다시 가져오기</button><button class="btn sm ' +
      (G.sure ? 'danger' : 'ghost') +
      '" data-act="ginoff"' +
      (G.busy ? ' disabled' : '') +
      '>' +
      (G.sure ? '정말 해제' : '연결 해제') +
      '</button></div>';
  else
    h +=
      '<ol class="gcsteps small"><li>컴퓨터에서 구글 캘린더 → 오른쪽 위 ⚙ <b>설정</b></li><li>왼쪽 <b>내 캘린더의 설정</b>에서 내 캘린더 → <b>캘린더 통합</b></li><li><b>iCal 형식의 비공개 주소</b>를 복사해서 아래에 붙여 넣어요</li></ol>' +
      '<div class="obtns"><a class="btn sm ghost" href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noopener">구글 캘린더 설정 열기</a></div>' +
      '<div class="row"><input class="inp" id="gin-url" type="url" autocomplete="off" spellcheck="false" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" aria-label="구글 캘린더 비공개 주소" style="flex:1 1 200px"><button class="btn" data-act="ginsave"' +
      (G.busy ? ' disabled' : '') +
      '>' +
      (G.busy ? '가져오는 중…' : '가져오기') +
      '</button></div>' +
      '<p class="small muted" style="margin:0">이 주소는 서버에만 두고 아무도(나도) 앱에서 다시 볼 수 없어요. 가져온 일정은 나만 봐요.</p>';
  if (G.err) h += '<p class="small" style="color:var(--bad);margin:0">' + esc(G.err) + '</p>';
  return h;
}
function ginCall(d) {
  S.gin = Object.assign(S.gin || {}, { busy: true, err: '' });
  renderOverlay();
  return fns
    .httpsCallable('gcalPull')(d)
    .then(
      function (r) {
        var x = r.data || {};
        S.gin = { busy: false, err: x.err || '' };
        var gu = document.getElementById('gin-url');
        if (gu && !x.err) gu.value = '';
        if (!x.err && d.act === 'save') toast('구글 일정 ' + (x.n || 0) + '개를 가져왔어요');
        if (!x.err && d.act === 'sync') toast('다시 가져왔어요 · ' + (x.n || 0) + '개');
        if (!x.err && d.act === 'off') toast('구글 캘린더 연결을 해제했어요');
      },
      function (e) {
        S.gin = { busy: false, err: errMsg(e) };
      },
    )
    .then(function () {
      renderOverlay();
      render();
    });
}
function calVisSheet() {
  var V = vis();
  return (
    '<div class="ovbg" data-act="calvis"></div><div class="cdrawer" role="dialog" aria-label="보일 캘린더"><div class="cdr-h"><b>캘린더</b><button class="ib" data-act="calvis" aria-label="닫기">' +
    ic('x') +
    '</button></div><p class="lbl">보일 캘린더</p><div class="calvis sh">' +
    visL()
      .map(function (x) {
        return (
          '<label class="cvl cv-' +
          x[0] +
          '"><input type="checkbox" data-act="calvisck" data-v="' +
          x[0] +
          '"' +
          (V[x[0]] ? ' checked' : '') +
          '><i></i>' +
          x[1] +
          '</label>'
        );
      })
      .join('') +
    pjScope(V) +
    '</div>' +
    '<button class="cvgc" data-act="gcal">' +
    ic('link') +
    ' 구글 캘린더 연결</button>' +
    (crewAll().length ? '<p class="lbl">사람 골라 보기</p>' + pickHTML('sh') : '') +
    '</div>'
  );
}

/* 전체 업무 묶기 */
document.addEventListener('change', function (ev) {
  if (ev.target.id !== 'atg') return;
  C.atg = ev.target.value;
  render();
});
export { rosterLinkHTML, gcalCall, ginCall, rlCall, calVisSheet, gcalHTML };
