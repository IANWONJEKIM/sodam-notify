/* ⚠ 이슈·로스 목록과 처리 댓글 (rcv.js 에서 나눔) */
import { howOf, R, openIss, issPO, find, poCard, moreOf, decLines, LHOW, fail } from './rcvcore.js';
import { esc, safeUrl, md, n0, today, dk, mdS, toast } from './util.js';
import { who } from './opswho.js';
import { ic } from './ui/icons.js';
import { lossQty, lossLines, lossTitle } from '../../functions/opsrules.js';
import { S } from './state.js';
import { dcol } from './store.js';
import { FV, db } from './firebase.js';

function lsFin(r) {
  return !!(r.fin || r.done); /* done = 예전 관리자 처리 완료 */
}
function lsSteps(r) {
  return (r.vc ? 1 : 0) + (howOf(r) ? 1 : 0) + (r.ded ? 1 : 0) + (lsFin(r) ? 1 : 0);
}
function issHTML() {
  var IP = issPO(),
    h = '';
  if (IP.length)
    h +=
      '<p class="lbl">업체 확인이 필요한 입고 ' +
      IP.length +
      '</p><details class="rhelp small muted"><summary>사용법</summary><b>추가 입고</b> · 업체가 더 보내 주면 받을 수량을 적고 눌러요 (다음 차수 발주서가 검수에 생겨요). <b>입고 완료</b> · 더 오지 않으면 받은 수량으로 확정해요. 어느 쪽이든 이 발주서의 이슈는 완료로 닫혀요.</details>' +
      IP.map(function (p) {
        var D = decLines(p),
          mc = moreOf(p);
        return (
          '<div class="ocard">' +
          poCard(p, '<b class="pill bad">업체 확인</b>').replace('class="ocard opo"', 'class="opo rin"') +
          '<ul class="olines">' +
          D.map(function (x) {
            var l = x.l,
              is = l.iid ? find(R.iss, l.iid) : null;
            return (
              '<li><span>' +
              esc(l.n) +
              ' <small class="muted">발주 ' +
              n0(l.q) +
              ' · 받음 ' +
              (l.got === '' || l.got == null ? n0(l.q) : n0(l.got)) +
              (x.r ? ' · 부족 ' + x.r : '') +
              (is && (is.types || []).length ? ' · ' + esc(is.types.join(', ')) : l.note ? ' · ' + esc(l.note) : '') +
              '</small></span><input class="inp oq" type="number" min="0" inputmode="numeric" data-rmq="' +
              p.id +
              ':' +
              x.i +
              '" value="' +
              (x.r || '') +
              '" placeholder="추가" aria-label="추가 입고 수량"' +
              (mc ? ' disabled' : '') +
              '></li>'
            );
          }).join('') +
          '</ul><textarea class="inp" data-rdm="' +
          p.id +
          '" rows="2" maxlength="300" placeholder="메모 (선택) · 예: 업체 통화, 12/3 택배로 2개 추가 발송"></textarea><div class="oact">' +
          (mc
            ? '<span class="small muted">이미 추가 입고가 있어요</span>'
            : '<button class="btn sm" data-act="rdec" data-v="' + p.id + '|more">추가 입고</button>') +
          '<button class="btn sm ghost" data-act="rdec" data-v="' +
          p.id +
          '|final">입고 완료 (받은 수량으로)</button></div></div>'
        );
      }).join('');
  var oc = openIss().length,
    all = R.iss || [];
  h +=
    '<div class="row"><p class="lbl" style="margin:0">입고 이슈</p><span class="sp"></span><button class="btn sm ghost" data-act="risnew">+ 이슈 직접 기록</button></div><div class="stf">' +
    [
      ['open', '처리 중', oc],
      ['done', '완료', all.length - oc],
      ['all', '전체', all.length],
    ]
      .map(
        (x) =>
          '<button class="chip" data-act="risf" data-v="' +
          x[0] +
          '" aria-pressed="' +
          (R.isf === x[0]) +
          '">' +
          x[1] +
          ' <b>' +
          x[2] +
          '</b></button>',
      )
      .join('') +
    '</div>';
  var L = all.filter((x) => R.isf === 'all' || (R.isf === 'done' ? x.st === 'done' : x.st !== 'done'));
  if (!L.length)
    return h + '<p class="muted stempty">' + (R.isf === 'open' ? '처리 중인 이슈가 없어요.' : '없어요.') + '</p>';
  return (
    h +
    L.slice(0, R.more || 60)
      .map(function (x) {
        return (
          '<button class="ocard" data-act="risopen" data-v="' +
          x.id +
          '"><span class="ohd"><b class="pill ' +
          (x.st === 'done' ? 'ok' : 'bad') +
          '">' +
          (x.st === 'done' ? '완료' : '업체 확인 중') +
          '</b>' +
          (x.types || []).map((t) => '<b class="pill">' + esc(t) + '</b>').join('') +
          '<span class="otl">' +
          esc(x.n || '') +
          '</span><span class="small muted">' +
          [x.m, md(x.date), x.poTitle, who(x.by, x.byN)].filter(Boolean).map(esc).join(' · ') +
          '</span></span>' +
          (x.note ? '<span class="onote">' + esc(x.note) + '</span>' : '') +
          (x.res ? '<span class="onote ok">조치 · ' + esc(x.res) + '</span>' : '') +
          ((x.ph || []).length
            ? '<span class="rths">' +
              x.ph.map((f) => '<img src="' + safeUrl(f.u) + '" alt="" loading="lazy">').join('') +
              '</span>'
            : '') +
          '</button>'
        );
      })
      .join('')
  );
}
/* 로스 */
function lossHTML() {
  var L = (R.loss || []).slice(),
    mon = today().slice(0, 7),
    M = L.filter((r) => (r.date || '').slice(0, 7) === mon),
    pend = L.filter((r) => !lsFin(r));
  var h =
    '<div class="row"><p class="small muted rhelp" style="margin:0">판매 외로 나간 상품을 기록하고, 카드에서 <b>업체 소통 → 폐기·반송 → POS 출고 처리 → 처리 완료</b>를 눌러요.</p><span class="sp"></span><button class="btn sm" data-act="rlsnew">' +
    ic('plus') +
    ' 로스 기록</button></div><div class="stkpi rsum"><div><span>이번 달</span><b>' +
    M.length +
    '건</b></div><div><span>이번 달 수량</span><b>' +
    M.reduce((a, r) => a + lossQty(r), 0) +
    '개</b></div><div><span>처리 대기</span><b class="' +
    (pend.length ? 'bad' : '') +
    '">' +
    pend.length +
    '건</b></div></div>';
  if (!L.length) return h + '<p class="muted stempty">아직 로스 기록이 없어요.</p>';
  return (
    h +
    L.map(function (r) {
      return lsCard(r);
    }).join('')
  );
}
function stepTk(r, k, label, d) {
  return (
    '<button class="tk' +
    (d ? ' on' : '') +
    '" data-act="rlsstep" data-v="' +
    r.id +
    '|' +
    k +
    '" aria-pressed="' +
    !!d +
    '">' +
    (d ? ic('check') + ' ' : '') +
    label +
    (d ? '<small>' + esc(who(d.by, d.byN)) + (d.at ? ' · ' + md(dk(new Date(d.at))) : '') + '</small>' : '') +
    '</button>'
  );
}
/* 로스 카드: 위 = 기록(누르면 고치기) · 아래 = 처리 단계 버튼 3개 + 메모 */
function lsCard(r) {
  var how = howOf(r),
    fin = lsFin(r),
    tp = r.type === '업체 반송' || r.type === '폐기' ? '' : r.type,
    hd = r.how ? { by: r.howBy, at: r.howAt } : null;
  return (
    '<div class="ocard"><button class="opo rin" data-act="rlsopen" data-v="' +
    r.id +
    '"><span class="ohd">' +
    (tp ? '<b class="pill">' + esc(tp) + '</b>' : '') +
    '<b class="pill ' +
    (fin ? 'ok' : 'warn') +
    '">' +
    (fin ? '처리 완료' : '처리 ' + lsSteps(r) + '/4') +
    '</b><span class="otl">' +
    esc(lossTitle(r)) +
    ' · ' +
    lossQty(r) +
    '개</span><span class="small muted">' +
    [md(r.date), r.why, who(r.by, r.byN)].filter(Boolean).map(esc).join(' · ') +
    '</span></span>' +
    (lossLines(r).length > 1
      ? '<span class="lsls">' +
        lossLines(r)
          .map((l) => '<span>' + esc(l.n) + ' <b>' + n0(l.q) + '개</b></span>')
          .join('') +
        '</span>'
      : '') +
    ((r.ph || []).length
      ? '<span class="rths">' +
        r.ph.map((f) => '<img src="' + safeUrl(f.u) + '" alt="" loading="lazy">').join('') +
        '</span>'
      : '') +
    '</button><div class="rtasks lssteps">' +
    stepTk(r, 'vc', '업체 소통 완료', r.vc) +
    '<div class="tkseg">' +
    LHOW.map(function (t) {
      var on = how === t;
      return (
        '<button class="tk' +
        (on ? ' on' : '') +
        '" data-act="rlshow" data-v="' +
        r.id +
        '|' +
        t +
        '" aria-pressed="' +
        on +
        '">' +
        '<span>' +
        (on ? ic('check') + ' ' : '') +
        t +
        (on && hd && hd.by ? '<small> · ' + esc(who(hd.by)) + '</small>' : '') +
        '</span>' +
        '</button>'
      );
    }).join('') +
    '</div>' +
    stepTk(r, 'ded', 'POS 출고 처리 완료', r.ded ? { by: r.dedBy, at: r.dedAt } : null) +
    stepTk(r, 'fin', '처리 완료', r.fin || (r.done ? { by: r.doneBy, at: r.doneAt } : null)) +
    '</div>' +
    lsCmHTML(r) +
    '</div>'
  );
}

/* 로스 댓글 (원제님 2026-12-21, 예전 메모 칸 대신) · 예전 memo 는 맨 위 댓글로 · 처음엔 최근 3개 */
var CM_SHOW = 3,
  CM_ALL = {},
  CM_NEW = '';
function cmList(r) {
  var L = (r.cm || []).slice();
  if (r.memo) L.unshift({ id: '', u: r.memoBy || r.by, t: r.memo, at: r.memoAt || 0, old: true });
  return L;
}
function cmTime(t) {
  if (!t) return '';
  var d = new Date(t);
  return mdS(dk(d)) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
function lsCmHTML(r) {
  var L = cmList(r),
    more = L.length - CM_SHOW,
    open = CM_ALL[r.id],
    V = open || more <= 0 ? L : L.slice(-CM_SHOW);
  return (
    '<div class="lscm">' +
    (more > 0
      ? '<button class="lk lscmmore" data-act="rlscmall" data-v="' +
        r.id +
        '">' +
        (open ? '접기' : '댓글 ' + more + '개 더 보기') +
        '</button>'
      : '') +
    V.map(function (c) {
      var mine = !c.old && c.u === S.u.uid;
      return (
        '<div class="lscmi' +
        (c.id && c.id === CM_NEW ? ' new' : '') +
        '"><span class="lscmh"><b>' +
        esc(who(c.u)) +
        '</b><span class="small muted">' +
        esc(cmTime(c.at)) +
        '</span>' +
        (mine
          ? '<button class="lscmx" data-act="rlscmdel" data-v="' +
            r.id +
            '|' +
            c.id +
            '" aria-label="댓글 삭제">' +
            ic('x') +
            '</button>'
          : '') +
        '</span><span class="lscmt">' +
        esc(c.t) +
        '</span></div>'
      );
    }).join('') +
    '<div class="lscmin"><input class="inp" id="lc-' +
    r.id +
    '" data-keep data-lscm="' +
    r.id +
    '" maxlength="300" placeholder="댓글 달기" autocomplete="off"><button class="btn sm" data-act="rlscm" data-v="' +
    r.id +
    '">등록</button></div></div>'
  );
}
function cmAdd(id) {
  var el = document.getElementById('lc-' + id),
    t = el
      ? String(el.value || '')
          .trim()
          .slice(0, 300)
      : '',
    lr = find(R.loss, id);
  if (!t || !lr) return;
  if ((lr.cm || []).length >= 100) return toast('댓글은 100개까지예요');
  var c = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), u: S.u.uid, t: t, at: Date.now() };
  el.value = '';
  CM_NEW = c.id; /* 새 댓글만 한 번 떠오르게 (다시 그릴 때마다 움직이지 않게) */
  setTimeout(function () {
    if (CM_NEW === c.id) CM_NEW = '';
  }, 1500);
  dcol('loss')
    .doc(id)
    .update({ cm: FV.arrayUnion(c) })
    .catch(function (e) {
      el.value = t;
      fail(e);
    });
}
function cmDel(id, cid) {
  var ref = dcol('loss').doc(id);
  db.runTransaction(function (tx) {
    return tx.get(ref).then(function (d) {
      var L = ((d.data() || {}).cm || []).filter(function (c) {
        return !(c.id === cid && c.u === S.u.uid);
      });
      tx.update(ref, { cm: L });
    });
  }).catch(fail);
}

export { issHTML, CM_ALL, cmAdd, cmDel, lossHTML };
