/* 관리 → 데이터 연동 → 📤 일별 매출 시트로 보내기 (원제님 2026-12-05) · 관리자만
   서버(dayout)가 10분마다 '일별 매출' 탭에 날짜 | 상회 결제 건수 | 상회 할인 포함 매출 | 이츠 결제 건수 | 이츠 매출 */
import { fns } from './firebase.js';
import { esc, toast, errMsg, hm, dayLabel } from './util.js';
import { S } from './state.js';
import { render } from './redraw.js';

var BUSY = false;
function call(d, ok) {
  BUSY = true;
  if (d.act !== 'info') render(); /* 처음 불러오기는 그리는 중에 불러요 → 그 화면이 이미 '불러오는 중' */
  return fns
    .httpsCallable('dayout', { timeout: 130000 })(d)
    .then(
      function (r) {
        var x = r.data || {};
        if (x.err) {
          toast(x.err);
          S.dayout = S.dayout || { fail: x.err };
        } else {
          if (ok) toast(ok);
          S.dayout = x;
        }
      },
      function (e) {
        toast('처리하지 못했어요 · ' + ((e && e.message) || ''));
        /* 못 불러왔다고 적어 둬요 → 다시 그릴 때마다 또 불러서 화면이 멈추지 않게 */
        S.dayout = S.dayout || { fail: errMsg(e) };
      },
    )
    .then(function () {
      BUSY = false;
      render();
    });
}
function when(t) {
  return t ? dayLabel(t) + ' ' + hm(t) : '';
}
export function dayoutHTML() {
  if (!S.dayout && !BUSY) call({ act: 'info' });
  var x = S.dayout || {},
    c = x.c,
    h =
      '<div class="card conncard" id="dayadm"><h3>📤 일별 매출 시트로 보내기 <span class="small muted">10분마다 자동</span></h3>' +
      '<p class="small muted" style="margin:0">한 줄에 하루: <b>날짜 · 소담상회 결제 건수 · 소담상회 할인 포함 매출 · 소담이츠 결제 건수 · 소담이츠 매출</b> (BOARD 와 같은 값 · 상회 매출은 할인 전 금액). 머리글에 <b>날짜·결제건수·매출</b> 칸이 있는 탭(예: 매출 기입)이 있으면 그 양식대로 날짜 줄을 찾아 숫자 칸만 채우고(오늘까지), 없으면 「일별 매출」 탭을 만들어 써요.</p>';
  if (!S.dayout) return h + '<p class="small muted" style="margin:0">불러오는 중…</p></div>';
  if (x.fail)
    return (
      h +
      '<div class="connrow err"><div class="connst small"><span class="bad">⚠ 불러오지 못했어요 · ' +
      esc(x.fail) +
      '</span></div><div class="connin"><button class="btn sm ghost" data-act="dayre">다시 시도</button></div></div></div>'
    );
  if (c) {
    h +=
      '<div class="connrow' +
      (c.err ? ' err' : ' ok') +
      '"><div class="connhd"><b>' +
      esc(c.title || '시트') +
      '</b><span class="small muted">「' +
      esc(c.tab || '일별 매출') +
      '」 탭' +
      (c.form ? ' · 양식에 맞춰' : '') +
      '</span></div><div class="connst small">' +
      (c.err
        ? '<span class="bad">⚠ ' + esc(c.err) + '</span>'
        : '<span class="ok">✓ ' + esc(when(c.runAt)) + ' 기록 · ' + (c.n || 0) + '일</span>') +
      '</div><div class="connin"><a class="btn sm ghost" href="https://docs.google.com/spreadsheets/d/' +
      esc(c.sheetId) +
      '" target="_blank" rel="noopener">시트 열기</a><button class="btn sm ghost" data-act="dayrun"' +
      (BUSY ? ' disabled' : '') +
      '>' +
      (BUSY ? '기록하는 중…' : '지금 기록') +
      '</button><button class="btn sm ghost' +
      (S.dayCut ? ' bad' : '') +
      '" data-act="dayoff">' +
      (S.dayCut ? '해제 확인' : '연결 해제') +
      '</button></div></div>';
    return h + '</div>';
  }
  h +=
    '<ol class="small" style="margin:0;padding-left:18px"><li>새 구글 시트를 만들어요 (데이터 연동에서 읽어 오는 시트에는 쓸 수 없어요)</li><li>공유 → 아래 서버 이메일을 <b>편집자</b>로 넣어요</li><li>시트 링크를 붙여 넣고 연결</li></ol>' +
    (x.email
      ? '<div class="connin"><code class="small" style="word-break:break-all">' +
        esc(x.email) +
        '</code><button class="btn sm ghost" data-act="daymail">복사</button></div>'
      : '') +
    '<div class="connin"><input class="inp" id="day-link" placeholder="구글 시트 링크" autocomplete="off" style="flex:1 1 220px"><button class="btn sm" data-act="daysave"' +
    (BUSY ? ' disabled' : '') +
    '>' +
    (BUSY ? '연결하는 중…' : '연결') +
    '</button></div></div>';
  return h;
}
export function dayoutActs(a) {
  if (a === 'dayre') {
    S.dayout = null;
    render();
    return true;
  }
  if (a === 'dayrun') return (call({ act: 'run' }, '시트에 다시 썼어요'), true);
  if (a === 'daysave') {
    var e = document.getElementById('day-link'),
      v = e ? e.value.trim() : '';
    if (!v) return (toast('시트 링크를 붙여넣어 주세요'), true);
    return (call({ act: 'save', link: v }, '연결했어요 · 시트에 썼어요'), true);
  }
  if (a === 'daymail') {
    var m = (S.dayout || {}).email || '';
    if (navigator.clipboard) navigator.clipboard.writeText(m).then(() => toast('복사했어요'));
    return true;
  }
  if (a === 'dayoff') {
    if (!S.dayCut) {
      S.dayCut = true;
      render();
      return true;
    }
    S.dayCut = false;
    return (call({ act: 'off' }, '연결을 해제했어요 (시트에 쓴 내용은 그대로예요)'), true);
  }
  return false;
}
