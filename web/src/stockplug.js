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
  if (!g) return '<div class="small muted">포스 소식: 아직 없어요 (포스가 켜지면 알려 줘요)</div>';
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
  /* 포스 연결 (원제님 2026-12-05: 손으로 넣는 열쇠 없이) — 포스가 스스로 연결 요청 → 여기서 승인 · 기기 여러 대 */
  /* 서버가 아직 예전 버전이면 요청이 하나짜리 모양 → 목록으로 */
  var pr = Array.isArray(p.pair) ? p.pair : p.pair ? [p.pair] : [],
    fps = (k && (k.fps || (k.fp ? [k.fp] : []))) || [];
  h +=
    '<div class="connrow"><div class="connhd"><b>포스 연결</b><span class="small muted">플러그인이 켜진 포스가 연결을 요청해요 → 승인</span></div>';
  if (pr.length)
    h +=
      '<div class="plugpair"><div class="small"><b>🔔 연결 요청 ' +
      pr.length +
      '대</b></div>' +
      pr
        .map(function (x) {
          return (
            '<div class="small">기기 ' +
            esc(x.fp) +
            ' · ' +
            esc(when(x.at)) +
            ' · 상품 ' +
            n(x.n) +
            '개' +
            (x.v ? ' · 플러그인 ' + esc(x.v) : '') +
            '</div>'
          );
        })
        .join('') +
      '<p class="small muted" style="margin:0">테스트 단말기마다 한 대씩 와요. 방금 켠 우리 포스가 맞으면 승인해 주세요</p>' +
      '<div class="connin"><button class="btn sm" data-act="plugok">' +
      (pr.length > 1 ? '모두 승인' : '승인') +
      '</button><button class="btn sm ghost" data-act="plugno">거절</button></div></div>';
  if (fps.length)
    h +=
      '<div class="small"><span class="ok">✓ 연결됨</span> · 기기 ' +
      fps.length +
      '대 (' +
      esc(fps.join(', ')) +
      ') · ' +
      esc(when(k.at)) +
      '</div>';
  else if (!pr.length)
    h += '<div class="small muted">아직 연결 요청이 없어요. 포스를 켜 두면 1~2분 안에 여기에 떠요 (새로 보기)</div>';
  h +=
    '<div class="connin"><button class="btn sm ghost' +
    (S.plugCut ? ' bad' : '') +
    '" data-act="plugcut">' +
    (S.plugCut ? '정말 처음부터 (연결·요청 모두 지움)' : '처음부터 다시') +
    '</button></div>';
  h += '</div>';
  /* 포스 제조사 (1.0.9부터, 원제님 2026-12-17) — 상품 DB 시트를 앱에서 빼기 전 확인 */
  var mk = p.mk;
  if (mk) {
    h +=
      '<div class="connrow"><div class="connhd"><b>포스 제조사</b><span class="small muted">상품 ID 로 상품 DB 제조사와 맞춰 봐요</span></div>';
    if (mk.err) h += '<div class="small bad">⚠ ' + esc(mk.err) + '</div>';
    else if (!mk.has)
      h +=
        '<div class="small muted">아직 포스에서 받은 제조사가 없어요 (플러그인 1.0.9부터 보내요) · 상품 ' +
        n(mk.tot) +
        '개</div>';
    else {
      h +=
        '<div class="small">제조사 있음 <b>' +
        n(mk.has) +
        '</b> / ' +
        n(mk.tot) +
        '개 · <span class="ok">상품 DB와 같음 ' +
        n(mk.same) +
        '</span> · <span class="' +
        (mk.diff ? 'bad' : 'muted') +
        '">다름 ' +
        n(mk.diff) +
        '</span> · <span class="muted">포스에만 ' +
        n(mk.posOnly) +
        ' · 상품 DB에만 ' +
        n(mk.dbOnly) +
        ' · 둘 다 없음 ' +
        n(mk.none) +
        '</span></div>';
      if (mk.ex && mk.ex.length)
        h +=
          '<div class="plugex">' +
          mk.ex
            .map(function (x) {
              return (
                '<div class="small"><span class="nm">' +
                esc(x.n) +
                '</span> <span class="muted">포스 ' +
                esc(x.pos) +
                ' · 상품 DB ' +
                esc(x.db) +
                '</span></div>'
              );
            })
            .join('') +
          '</div>';
    }
    h += '</div>';
  }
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
    '<div class="connrow"><div class="connhd"><b>OPS 재고</b><span class="small muted">' +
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
  if (a === 'plugcut' && !S.plugCut) {
    S.plugCut = true;
    render();
    return true;
  }
  if (a === 'plugok' || a === 'plugno' || a === 'plugcut') {
    S.plugCut = false;
    var act = a === 'plugok' ? 'approve' : a === 'plugno' ? 'reject' : 'reset';
    fns
      .httpsCallable('stockPlug', { timeout: 130000 })({ act: act })
      .then(
        function () {
          toast(
            act === 'approve'
              ? '승인했어요. 1분 안에 재고가 들어와요'
              : act === 'reject'
                ? '연결 요청을 거절했어요'
                : '처음부터 다시 시작해요 (OPS 재고는 시트로) · 포스를 껐다 켜면 연결 요청이 와요',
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
          toast(v2 === 'plugin' ? 'OPS 재고를 포스 플러그인으로 바꿨어요' : 'OPS 재고를 시트로 되돌렸어요');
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
