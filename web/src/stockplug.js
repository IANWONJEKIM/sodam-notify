/* 관리 → 데이터 연동 → 🟦 포스 플러그인 재고 (소담상회) · 관리자만 (원제님 2026-12-05)
   연결 열쇠 만들기(한 번만 보여 줘요 → 포스 설정에 붙여 넣기) · 받은 상태 · 시트와 비교 · STOCK 재고 출처 [시트 | 포스 플러그인] */
import { fns } from './firebase.js';
import { esc, toast, hm, dayLabel } from './util.js';
import { S } from './state.js';
import { render } from './ui/render.js';

var loading = false;
function rerender() {
  if (S.tab === 'admin' || (S.view && S.view.k === 'admin')) render();
}
function load() {
  if (loading) return;
  loading = true;
  fns
    .httpsCallable('stockPlug', { timeout: 130000 })({ act: 'info' })
    .then(
      function (r) {
        loading = false;
        S.plug = r.data || {};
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
    '</div></div>';
  /* 연결 열쇠 */
  h +=
    '<div class="connrow"><div class="connhd"><b>연결 열쇠</b><span class="small muted">포스 → 설정 → 외부 서비스 설정 → 소담 재고 연동에 붙여 넣어요</span></div>';
  if (S.plugKey)
    h +=
      '<div class="connem"><code>' +
      esc(S.plugKey) +
      '</code><button class="btn sm" data-act="plugcopy">복사</button></div>' +
      '<p class="small bad" style="margin:0">이 화면을 닫으면 다시 볼 수 없어요. 포스에 붙여 넣은 뒤 닫아 주세요 (메신저·채팅엔 올리지 마세요)</p>';
  else
    h +=
      '<div class="connin">' +
      (k
        ? '<span class="small muted" style="align-self:center">🔑 ••••' +
          esc(k.last4) +
          ' · ' +
          esc(when(k.at)) +
          '</span>'
        : '') +
      '<button class="btn sm' +
      (k && S.plugNew ? ' bad' : '') +
      '" data-act="plugkey">' +
      (k ? (S.plugNew ? '정말 새로 만들기 (예전 열쇠 끊김)' : '새로 만들기') : '열쇠 만들기') +
      '</button></div>';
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
    load();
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
          S.plugKey = (r.data || {}).key || '';
          S.plug = Object.assign({}, S.plug, { key: { last4: S.plugKey.slice(-4), at: Date.now() } });
          render();
        },
        function (e) {
          toast(e.message || '만들지 못했어요');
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
