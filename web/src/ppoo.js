/* 🤝 1:1 면담 · 칭찬 (검수 3단계 2026-12-20, peopletab.js 에서 나눔) */
import { listen } from './listen.js';
import { S, isAdmin, sname, nameOf } from './state.js';
import { esc, dk, today, md, msOf } from './util.js';
import { dref } from './store.js';
import { ic } from './ui/icons.js';
import { P, hrAdm, staffList, stopDetail, soon, noop, fail } from './ppcore.js';
/* ── 1:1 면담 ── 함께 보는 의제·메모·다음 할 일 + 관리자만 보는 메모 */
function ooHTML() {
  var L = (P.oo || []).filter((x) => hrAdm() || x.email === S.email);
  if (P.ooNew)
    return (
      '<div class="ppform"><label>누구와 <select class="inp" id="oo-who">' +
      staffList()
        .filter((e) => e !== S.email)
        .map((e) => '<option value="' + esc(e) + '">' + esc(sname(e)) + '</option>')
        .join('') +
      '</select></label><label>날짜 <input class="inp" type="date" id="oo-date" value="' +
      today() +
      '"></label><div class="row"><button class="btn ghost" data-act="ppfcancel">취소</button><span class="sp"></span><button class="btn" data-act="ppoosave">만들기</button></div></div>'
    );
  var o = P.ooOpen && L.filter((x) => x.id === P.ooOpen)[0];
  if (o) return ooDetailHTML(o);
  if (!L.length)
    return (
      '<p class="muted stempty">' +
      (hrAdm() ? '아직 면담이 없어요. 오른쪽 위 + 면담으로 잡아요.' : '잡힌 면담이 없어요.') +
      '</p>'
    );
  return L.map(function (x) {
    var open = (x.todo || []).filter((t) => !t.done).length;
    return (
      '<button class="ocard pprow" data-act="ppooopen" data-v="' +
      esc(x.id) +
      '"><div class="ohd"><b>' +
      md(x.date) +
      '</b><span class="otl">' +
      esc(hrAdm() ? sname(x.email) : '1:1 면담') +
      '</span>' +
      (x.date >= today() ? '<b class="pill info">예정</b>' : '') +
      '</div><span class="small muted">의제 ' +
      (x.agenda || []).length +
      (open ? ' · 남은 할 일 ' + open : '') +
      '</span></button>'
    );
  }).join('');
}
function ooDetailHTML(o) {
  if (hrAdm() && P.ooL !== o.id) {
    stopDetail();
    P.ooL = o.id;
    P.ooMemo = '';
    listen(
      'ppd:oo',
      dref('oo/' + o.id + '/px/m'),
      function (d) {
        P.ooMemo = (d.data() || {}).memo || '';
        soon();
      },
      noop,
    );
  }
  var h =
    '<div class="row"><button class="btn sm ghost" data-act="ppooback">' +
    ic('back') +
    ' 목록</button><span class="sp"></span>' +
    (hrAdm()
      ? '<button class="btn sm ghost danger" data-act="ppoodel" data-v="' +
        esc(o.id) +
        '">' +
        (P.del === o.id ? '정말 지우기' : '지우기') +
        '</button>'
      : '') +
    '</div><h3 style="margin:0">' +
    md(o.date) +
    ' · ' +
    esc(sname(o.email)) +
    '</h3>';
  h += '<section><p class="lbl">의제 <span class="muted">(둘 다 적어요)</span></p>';
  (o.agenda || []).forEach(function (a, i) {
    h +=
      '<div class="ppli"><span>' +
      esc(a.t) +
      ' <small class="muted">' +
      esc(a.by ? sname(a.by) : '') +
      '</small></span><button class="btn sm ghost" data-act="ppagdel" data-v="' +
      i +
      '" aria-label="의제 지우기">' +
      ic('x') +
      '</button></div>';
  });
  h +=
    '<div class="row"><input class="inp" id="oo-ag" maxlength="200" placeholder="이야기하고 싶은 것"><button class="btn sm" data-act="ppagadd">더하기</button></div></section>';
  h +=
    '<section><p class="lbl">함께 보는 메모</p><textarea class="inp" id="oo-note" rows="5" maxlength="3000">' +
    esc(o.note || '') +
    '</textarea><div class="row"><span class="sp"></span><button class="btn sm" data-act="ppoonote">메모 저장</button></div></section>';
  h += '<section><p class="lbl">다음 할 일</p>';
  (o.todo || []).forEach(function (t, i) {
    h +=
      '<div class="ppli"><label class="row"><input type="checkbox" data-act="pptdck" data-v="' +
      i +
      '"' +
      (t.done ? ' checked' : '') +
      '> <span' +
      (t.done ? ' class="muted" style="text-decoration:line-through"' : '') +
      '>' +
      esc(t.t) +
      '</span></label><button class="btn sm ghost" data-act="pptddel" data-v="' +
      i +
      '" aria-label="할 일 지우기">' +
      ic('x') +
      '</button></div>';
  });
  h +=
    '<div class="row"><input class="inp" id="oo-td" maxlength="200" placeholder="할 일"><button class="btn sm" data-act="pptdadd">더하기</button></div></section>';
  if (hrAdm())
    h +=
      '<section><p class="lbl">🔒 관리자만 보는 메모</p><textarea class="inp" id="oo-px" rows="3" maxlength="3000">' +
      esc(P.ooMemo || '') +
      '</textarea><div class="row"><span class="sp"></span><button class="btn sm" data-act="ppoopx">저장</button></div></section>';
  return h;
}
function ooUp(d) {
  return dref('oo/' + P.ooOpen)
    .update(d)
    .catch(fail);
}

/* ── 칭찬 ── */
function kudoHTML() {
  var f = P.kf || 'all',
    L = (P.kudo || []).filter(function (k) {
      return f === 'all' || (f === 'in' ? k.to === S.email : k.from === S.u.uid);
    });
  var h =
    '<div class="card ppkudo"><div class="row"><select class="inp" id="kd-to" aria-label="받는 사람">' +
    staffList()
      .filter((e) => e !== S.email)
      .map((e) => '<option value="' + esc(e) + '">' + esc(sname(e)) + '</option>')
      .join('') +
    '</select></div><textarea class="inp" id="kd-text" maxlength="300" rows="2" placeholder="고마운 점, 멋졌던 순간을 적어요"></textarea><div class="row"><span class="sp"></span><button class="btn" data-act="ppkudo">👏 칭찬 보내기</button></div></div>' +
    '<div class="chips">' +
    [
      ['all', '전체'],
      ['in', '받은 칭찬'],
      ['out', '보낸 칭찬'],
    ]
      .map(
        (c) =>
          '<button class="chip" data-act="ppkf" data-v="' +
          c[0] +
          '" aria-pressed="' +
          (f === c[0]) +
          '">' +
          c[1] +
          '</button>',
      )
      .join('') +
    '</div>';
  if (!L.length) return h + '<p class="muted stempty">아직 칭찬이 없어요.</p>';
  return (
    h +
    L.map(function (k) {
      var at = msOf(k.at);
      return (
        '<div class="ocard ppkd"><div class="ohd"><b>' +
        esc(nameOf(k.from)) +
        '</b><span class="small muted">→</span><b>' +
        esc(sname(k.to)) +
        '</b><span class="sp"></span><span class="small muted">' +
        (at ? md(dk(new Date(at))) : '') +
        '</span>' +
        (k.from === S.u.uid || isAdmin()
          ? '<button class="btn sm ghost" data-act="ppkddel" data-v="' +
            esc(k.id) +
            '" aria-label="지우기">' +
            ic('x') +
            '</button>'
          : '') +
        '</div><p>' +
        esc(k.text) +
        '</p></div>'
      );
    }).join('')
  );
}

export { ooHTML, kudoHTML, ooUp };
