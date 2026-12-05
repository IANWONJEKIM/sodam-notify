/* 관리 → 데이터 연동 → 🟦 포스 플러그인 재고 (소담상회) · 관리자만 (원제님 2026-12-05)
   포스 연결 요청 승인·거절·끊기 · 받은 상태 · 시트와 비교 · STOCK 재고 출처 [시트 | 포스 플러그인] */
import { fns } from './firebase.js';
import { esc, toast, hm, dayLabel } from './util.js';
import { S } from './state.js';
import { render } from './ui/render.js';

var loading = false;
function rerender() {
  if (S.tab === 'admin' || (S.view && S.view.k === 'admin')) render();
}
function load(say) {
  if (loading) return;
  loading = true;
  fns
    .httpsCallable('stockPlug', { timeout: 130000 })({ act: 'info' })
    .then(
      function (r) {
        loading = false;
        S.plug = r.data || {};
        if (say)
          toast(
            S.plug.pair ? '🔔 연결 요청이 왔어요' : S.plug.plug ? '새로 불러왔어요' : '아직 포스에서 온 소식이 없어요',
          );
        rerender();
      },
      function (e) {
        loading = false;
        S.plug = { err: e.message || '불러오지 못했어요' };
        rerender();
      },
    );
}
function when(t) {
  return t ? dayLabel(t) + ' ' + hm(t) : '';
}
function n(x) {
  return Number(x || 0).toLocaleString('ko-KR');
}
var EV = {
  mid: '매장 확인',
  key: '열쇠 읽기',
  catalog: '상품 목록 읽기',
  push: '보내기',
  merchant: '매장 정보 읽기',
  main: '시작',
};
function diagHTML(g) {
  if (!g) return '<div class="small muted">포스 소식: 아직 없어요 (플러그인 1.0.2 부터 켜지면 알려 줘요)</div>';
  var h =
    '<div class="small muted">포스 소식: ' +
    (g.startAt ? '켜짐 ' + esc(when(g.startAt)) : '켜짐 기록 없음') +
    (g.v ? ' · 플러그인 ' + esc(g.v) : '') +
    '</div>';
  if (g.mid && g.mid !== '668938')
    h +=
      '<div class="small bad">⚠ 소담상회가 아닌 매장 포스에서 왔어요 (매장 번호 ' +
      esc(g.mid) +
      (g.mid === '645347' ? ' · 소담이츠' : '') +
      ') — 소담상회 포스에 플러그인을 깔아 주세요</div>';
  if (g.err && (!g.startAt || g.errAt >= g.startAt))
    h +=
      '<div class="small bad">⚠ ' +
      esc(when(g.errAt)) +
      ' ' +
      esc(EV[g.errEv] || g.errEv) +
      ' 오류: ' +
      esc(g.err) +
      '</div>';
  return h;
}
export function plugHTML() {
  if (!S.plug && !loading) load();
  var p = S.plug || {},
    pl = p.plug,
    k = p.key,
    on = p.src === 'plugin',
    fresh = !!(pl && Date.now() - pl.at < 30 * 60000);
  var h =
    '<div class="card conncard" id="plugadm"><h3>포스 플러그인 재고 <span class="small muted">소담상회 · 포스에서 바로</span>' +
    '<button class="btn sm ghost" data-act="plugre" style="margin-left:auto">새로 보기</button></h3>';
  if (p.err) h += '<p class="small bad">⚠ ' + esc(p.err) + '</p>';
  if (!S.plug) return h + '<p class="small muted">불러오는 중…</p></div>';
  /* 받은 상태 */
  h +=
    '<div class="connrow"><div class="connhd"><b>받은 재고</b></div><div class="connst small">' +
    (pl
      ? (fresh ? '<span class="ok">✓ ' : '<span class="bad">⚠ ') +
        esc(when(pl.at)) +
        ' · 상품 ' +
        n(pl.n) +
        '개</span>' +
        (pl.chAt ? ' · <span class="muted">재고 바뀜 ' + esc(when(pl.chAt)) + '</span>' : '') +
        (pl.v ? ' · <span class="muted">플러그인 ' + esc(pl.v) + '</span>' : '') +
        (fresh ? '' : ' · <span class="bad">30분 넘게 소식이 없어요 (포스가 꺼졌을 수 있어요)</span>')
      : '<span class="muted">아직 포스에서 받은 재고가 없어요</span>') +
    '</div>' +
    diagHTML(p.diag) +
    '</div>';
  /* 포스 연결 (플러그인이 스스로 만든 열쇠 → 연결 요청 → 승인) */
  var pr = p.pair;
  h +=
    '<div class="connrow"><div class="connhd"><b>포스 연결</b><span class="small muted">플러그인을 깔면 포스가 연결을 요청해요 → 여기서 승인</span></div>';
  if (pr)
    h +=
      '<div class="plugpair"><div class="small"><b>🔔 연결 요청</b> · 기기 ' +
      esc(pr.fp) +
      ' · ' +
      esc(when(pr.at)) +
      ' · 상품 ' +
      n(pr.n) +
      '개' +
      (pr.v ? ' · 플러그인 ' + esc(pr.v) : '') +
      '</div>' +
      (pr.multi
        ? '<p class="small bad" style="margin:0">⚠ 하루 안에 서로 다른 기기에서 요청이 왔어요. 방금 포스에 플러그인을 깐 게 아니면 승인하지 마세요</p>'
        : '') +
      '<div class="connin"><button class="btn sm" data-act="plugok">승인</button><button class="btn sm ghost" data-act="plugno">거절</button></div></div>';
  if (k)
    h +=
      '<div class="connin"><span class="small" style="align-self:center"><span class="ok">✓ 연결됨</span> · 기기 ' +
      esc(k.fp || '') +
      ' · ' +
      esc(when(k.at)) +
      '</span><button class="btn sm ghost' +
      (S.plugCut ? ' bad' : '') +
      '" data-act="plugcut">' +
      (S.plugCut ? '정말 끊기' : '연결 끊기') +
      '</button></div>';
  if (S.plugKey)
    h +=
      '<div class="connem"><code>' +
      esc(S.plugKey) +
      '</code><button class="btn sm" data-act="plugcopy">복사</button></div>' +
      '<p class="small bad" style="margin:0">포스 → 설정 → 기타설정 → 서비스 연동 → 소담상회 서울숲a(스톡) → 설정 탭 「소담 연결 열쇠」에 붙여 넣어요. 이 화면을 닫으면 다시 볼 수 없어요 (메신저·채팅엔 올리지 마세요)</p>';
  else
    h +=
      '<div class="connin"><button class="btn sm ghost' +
      (k && S.plugNew ? ' bad' : '') +
      '" data-act="plugkey">' +
      (k && S.plugNew ? '정말 새 열쇠 만들기 (지금 연결 끊김)' : '포스 설정 칸용 열쇠 만들기') +
      '</button></div>';
  if (!k && !pr && !S.plugKey)
    h +=
      '<div class="small muted">아직 연결 요청이 없어요. 포스에 플러그인을 깔고 켜 두면 1분 안에 여기에 떠요 (새로 보기)</div>';
  h += '</div>';
  /* 비교 */
  var c = p.cmp;
  h +=
    '<div class="connrow"><div class="connhd"><b>시트와 비교</b><span class="small muted">상품 ID 로 맞춰 재고 수량</span></div>';
  if (!c) h += '<div class="small muted">포스에서 재고를 받으면 보여요</div>';
  else if (c.err) h += '<div class="small bad">⚠ ' + esc(c.err) + '</div>';
  else {
    h +=
      '<div class="small"><span class="ok">같음 ' +
      n(c.same) +
      '</span> · <span class="' +
      (c.diff ? 'bad' : 'muted') +
      '">다름 ' +
      n(c.diff) +
      '</span> · <span class="muted">시트에만 ' +
      n(c.onlySheet) +
      ' · 포스에만 ' +
      n(c.onlyPlug) +
      '</span></div>';
    if (c.ex && c.ex.length)
      h +=
        '<div class="plugex">' +
        c.ex
          .map(function (x) {
            return (
              '<div class="small"><span class="nm">' +
              esc(x.n) +
              '</span> <span class="muted">시트 ' +
              n(x.s) +
              ' → 포스 ' +
              n(x.p) +
              '</span></div>'
            );
          })
          .join('') +
        '</div>';
  }
  h += '</div>';
  /* 재고 출처 */
  h +=
    '<div class="connrow"><div class="connhd"><b>STOCK 재고</b><span class="small muted">' +
    (on
      ? p.invSrc === 'plugin'
        ? '포스 플러그인으로 보여 줘요'
        : '포스 소식이 없어 잠시 시트로 보여 줘요'
      : '지금은 시트로 보여 줘요') +
    '</span></div><div class="chips"><button class="chip" data-act="plugsrc" data-v="sheet" aria-pressed="' +
    !on +
    '">구글 시트</button><button class="chip" data-act="plugsrc" data-v="plugin" aria-pressed="' +
    on +
    '"' +
    (!on && !fresh ? ' disabled title="포스에서 30분 안에 받은 재고가 있어야 해요"' : '') +
    '>포스 플러그인</button></div></div>';
  return h + '</div>';
}
export function plugActs(a, b) {
  if (a === 'plugre') {
    load(true);
    return true;
  }
  if (a === 'plugcopy') {
    var v = S.plugKey || '';
    try {
      navigator.clipboard.writeText(v).then(
        function () {
          toast('열쇠를 복사했어요');
        },
        function () {
          toast('복사하지 못했어요. 길게 눌러 복사해 주세요');
        },
      );
    } catch {
      toast('복사하지 못했어요. 길게 눌러 복사해 주세요');
    }
    return true;
  }
  if (a === 'plugkey') {
    if ((S.plug || {}).key && !S.plugNew) {
      S.plugNew = true;
      render();
      return true;
    }
    S.plugNew = false;
    fns
      .httpsCallable('stockPlug')({ act: 'key' })
      .then(
        function (r) {
          var kk = (r.data || {}).key;
          if (typeof kk !== 'string' || kk.length < 20) {
            toast('서버가 아직 예전 버전이에요. 함수 배포 뒤 다시 눌러 주세요');
            return load();
          }
          S.plugKey = kk;
          load();
        },
        function (e) {
          toast(e.message || '만들지 못했어요');
        },
      );
    return true;
  }
  if (a === 'plugcut' && !S.plugCut) {
    S.plugCut = true;
    render();
    return true;
  }
  if (a === 'plugok' || a === 'plugno' || a === 'plugcut') {
    S.plugCut = false;
    var act = a === 'plugok' ? 'approve' : a === 'plugno' ? 'reject' : 'unlink';
    fns
      .httpsCallable('stockPlug', { timeout: 130000 })({ act: act })
      .then(
        function () {
          toast(
            act === 'approve'
              ? '승인했어요. 1분 안에 재고가 들어와요'
              : act === 'reject'
                ? '연결 요청을 거절했어요'
                : '연결을 끊었어요 (STOCK 재고는 시트로)',
          );
          load();
        },
        function (e) {
          toast(e.message || '하지 못했어요');
        },
      );
    return true;
  }
  if (a === 'plugsrc') {
    var v2 = b.getAttribute('data-v');
    if (v2 === ((S.plug || {}).src || 'sheet')) return true;
    fns
      .httpsCallable('stockPlug', { timeout: 130000 })({ act: 'src', src: v2 })
      .then(
        function () {
          toast(v2 === 'plugin' ? 'STOCK 재고를 포스 플러그인으로 바꿨어요' : 'STOCK 재고를 시트로 되돌렸어요');
          load();
        },
        function (e) {
          toast(e.message || '바꾸지 못했어요');
        },
      );
    return true;
  }
  return false;
}
