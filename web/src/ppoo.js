/* 🤝 1:1 면담 · 칭찬 (검수 3단계 2026-12-20, peopletab.js 에서 나눔) */
import { kudoTo, kudoDoc } from '../../functions/peoplerules.js';
import { listen } from './listen.js';
import { S, isAdmin, sname, nameOf } from './state.js';
import { esc, toast, dk, today, md, mdS, msOf, safeUrl, pad } from './util.js';
import { dref, dcol } from './store.js';
import { FV, stor, db } from './firebase.js';
import { upStockPhotos, upProg } from './files.js';
import { render } from './redraw.js';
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
        (P.del === o.id ? '삭제 확인' : '삭제') +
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
      '" aria-label="의제 삭제">' +
      ic('x') +
      '</button></div>';
  });
  h +=
    '<div class="row"><input class="inp" id="oo-ag" maxlength="200" placeholder="이야기하고 싶은 것"><button class="btn sm" data-act="ppagadd">추가</button></div></section>';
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
      '" aria-label="할 일 삭제">' +
      ic('x') +
      '</button></div>';
  });
  h +=
    '<div class="row"><input class="inp" id="oo-td" maxlength="200" placeholder="할 일"><button class="btn sm" data-act="pptdadd">추가</button></div></section>';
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
/* ── 칭찬 댓글 (원제님 2026-12-23) ── 글·이모티콘·사진(4장) · 최근 3개 먼저 · 삭제 = 쓴 사람·관리자
   쓰던 글·사진은 P.kcf[칭찬 id] {t, ph[{u,p}], up} 에 (다른 사람 댓글이 와서 다시 그려도 그대로) */
var KC_SHOW = 3,
  KC_PH = 4,
  KC_NEW = '';
function kcf(k) {
  P.kcf = P.kcf || {};
  return P.kcf[k] || (P.kcf[k] = { t: '', ph: [], up: 0 });
}
function kcOf(k) {
  return (P.kcm || [])
    .filter((c) => c.k === k)
    .sort((a, b) => (msOf(a.at) || Infinity) - (msOf(b.at) || Infinity) || 0);
}
function phLink(x, grp) {
  return (
    '<a href="' +
    safeUrl(x.u) +
    '" target="_blank" rel="noopener" data-lbg="' +
    grp +
    '"><img src="' +
    safeUrl(x.u) +
    '" alt="사진" loading="lazy"></a>'
  );
}
function kcHTML(k) {
  var id = esc(k.id),
    L = kcOf(k.id),
    more = L.length - KC_SHOW,
    open = (P.kcall || {})[k.id],
    f = kcf(k.id);
  return (
    '<div class="lscm">' +
    (more > 0
      ? '<button class="lk lscmmore" data-act="ppkcall" data-v="' +
        id +
        '">' +
        (open ? '접기' : '댓글 ' + more + '개 더 보기') +
        '</button>'
      : '') +
    (open || more <= 0 ? L : L.slice(-KC_SHOW))
      .map(function (c) {
        var at = msOf(c.at),
          d = new Date(at);
        return (
          '<div class="lscmi' +
          (c.id === KC_NEW ? ' new' : '') +
          '"><span class="lscmh"><b>' +
          esc(nameOf(c.uid)) +
          '</b><span class="small muted">' +
          (at ? mdS(dk(d)) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) : '') +
          '</span>' +
          (c.uid === S.u.uid || isAdmin()
            ? '<button class="lscmx" data-act="ppkcdel" data-v="' +
              esc(c.id) +
              '" aria-label="댓글 삭제">' +
              ic('x') +
              '</button>'
            : '') +
          '</span>' +
          (c.text ? '<span class="lscmt">' + esc(c.text) + '</span>' : '') +
          ((c.ph || []).length
            ? '<span class="rths">' + c.ph.map((x) => phLink(x, 'kc' + esc(c.id))).join('') + '</span>'
            : '') +
          '</div>'
        );
      })
      .join('') +
    (f.ph.length || f.up
      ? '<div class="rph kcph">' +
        f.ph
          .map(
            (x, i) =>
              '<span class="rphi">' +
              phLink(x, 'kcf' + id) +
              '<button class="ib" data-act="ppkcphx" data-v="' +
              id +
              '|' +
              i +
              '" aria-label="사진 삭제">' +
              ic('x') +
              '</button></span>',
          )
          .join('') +
        (f.up ? '<span class="rphi up">올리는 중…</span>' : '') +
        '</div>'
      : '') +
    '<div class="lscmin kcin"><input class="inp" id="kc-' +
    id +
    '" data-keep data-own data-kc="' +
    id +
    '" value="' +
    esc(f.t) +
    '" maxlength="300" placeholder="댓글 달기" autocomplete="off" enterkeyhint="send"><button class="ib" data-act="emopick" data-v="kc-' +
    id +
    '" aria-label="이모티콘">' +
    ic('smile') +
    '</button><button class="ib" data-act="ppkcph" data-v="' +
    id +
    '" aria-label="사진">' +
    ic('image') +
    '</button><button class="btn sm" data-act="ppkc" data-v="' +
    id +
    '">등록</button></div></div>'
  );
}
function kcAdd(k) {
  var f = kcf(k),
    el = document.getElementById('kc-' + k),
    t = String((el ? el.value : f.t) || '')
      .trim()
      .slice(0, 300),
    ph = f.ph;
  if (f.up) return toast('사진을 올리는 중이에요. 잠시 뒤에 등록해 주세요.');
  if (!t && !ph.length) return;
  var ref = dcol('kudocm').doc();
  P.kcf[k] = null;
  if (el) el.value = '';
  KC_NEW = ref.id; /* 새 댓글만 한 번 떠오르게 */
  setTimeout(function () {
    if (KC_NEW === ref.id) KC_NEW = '';
  }, 1500);
  ref.set({ k: k, uid: S.u.uid, text: t, ph: ph, at: FV.serverTimestamp() }).catch(function (e) {
    /* 실패하면 쓰던 것을 되돌려요 */
    P.kcf[k] = { t: t, ph: ph, up: 0 };
    render();
    fail(e);
  });
  render();
}
function phRm(L) {
  (L || []).forEach(function (x) {
    if (x.p && x.p.indexOf('/' + S.u.uid + '/') > 0) stor.ref(x.p).delete().catch(noop);
  });
}
function kcDel(id) {
  var c = (P.kcm || []).filter((x) => x.id === id)[0];
  dref('kudocm/' + id)
    .delete()
    .then(function () {
      phRm(c && c.ph);
    }, fail);
}
/* 칭찬을 지우면 딸린 댓글도 같이 */
function kudoDel(k) {
  var L = kcOf(k),
    b = db.batch();
  L.forEach((c) => b.delete(dref('kudocm/' + c.id)));
  b.delete(dref('kudo/' + k));
  b.commit().then(function () {
    L.forEach((c) => phRm(c.ph));
  }, fail);
}
function kcAll(k) {
  P.kcall = P.kcall || {};
  P.kcall[k] = !P.kcall[k];
  render();
}
function kcPhDel(v) {
  var w = v.split('|'),
    f = kcf(w[0]);
  phRm(f.ph.splice(+w[1], 1));
  render();
}
var KC_AT = '';
function kcPick(k) {
  if (kcf(k).ph.length >= KC_PH) return toast('사진은 ' + KC_PH + '장까지예요');
  KC_AT = k;
  var inp = document.getElementById('kc-file');
  if (!inp) {
    inp = document.createElement('input');
    inp.type = 'file';
    inp.id = 'kc-file';
    inp.accept = 'image/*';
    inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var fs = [].slice.call(inp.files || []);
      inp.value = '';
      if (fs.length) kcUp(KC_AT, fs);
    });
  }
  inp.click();
}
function kcUp(k, files) {
  var f = kcf(k),
    room = KC_PH - f.ph.length;
  if (files.length > room) toast('사진은 ' + KC_PH + '장까지예요');
  files = files.slice(0, room);
  if (!files.length || f.up) return;
  f.up = 1;
  render();
  upStockPhotos(files, 'stock/kudo', upProg).then(
    function (L) {
      f.ph = f.ph.concat(L);
      f.up = 0;
      render();
    },
    function (e) {
      f.up = 0;
      render();
      fail(e);
    },
  );
}
document.addEventListener('input', function (ev) {
  var k = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-kc');
  if (k) kcf(k).t = ev.target.value;
  if (ev.target && ev.target.id === 'kd-text') P.kdt = ev.target.value;
});
/* Enter 로 등록 (한글 조합 중 Enter 는 빼고) */
document.addEventListener('keydown', function (ev) {
  var k = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-kc');
  if (!k || ev.key !== 'Enter' || ev.isComposing || ev.keyCode === 229) return;
  ev.preventDefault();
  kcAdd(k);
});
/* 받는 사람 (원제님 2026-12-24): 여러 명 고르기 · '모두' = 전부 고르기/풀기
   고른 사람 = P.kt[Gmail 목록], 적던 글 = P.kdt · 누르면 다시 그리지 않고 칩만 바꿔요(밀어 둔 자리·적던 글 그대로) */
function kdAll() {
  return staffList().filter((e) => e !== S.email);
}
function kdSel() {
  var A = kdAll();
  return (P.kt || []).filter((e) => A.indexOf(e) >= 0);
}
function kdCnt(n, all) {
  return n ? (n === all && n > 1 ? '모두 ' : '') + n + '명 선택' : '여러 명 선택 가능';
}
function kudoPick(v) {
  var A = kdAll(),
    L = kdSel(),
    i = L.indexOf(v);
  if (v === '*') L = L.length === A.length ? [] : A;
  else if (i >= 0) L.splice(i, 1);
  else L.push(v);
  P.kt = L;
  document.querySelectorAll('[data-act="ppkto"]').forEach(function (b) {
    var x = b.getAttribute('data-v');
    b.setAttribute('aria-pressed', String(x === '*' ? L.length === A.length : L.indexOf(x) >= 0));
  });
  var c = document.getElementById('kd-n');
  if (c) c.textContent = kdCnt(L.length, A.length);
}
function kudoSend() {
  var el = document.getElementById('kd-text'),
    sel = kdSel(),
    raw = (el ? el.value : P.kdt) || '',
    tx = raw.trim().slice(0, 300);
  if (!sel.length) return toast('받는 사람을 선택해 주세요');
  if (!tx) return toast('칭찬 내용을 입력해 주세요');
  /* 두 번 눌러도 한 번만 (검수 C5): 먼저 비우고, 실패하면 되돌려요 */
  P.kt = [];
  P.kdt = '';
  if (P.kf === 'in') P.kf = 'all'; /* 방금 보낸 칭찬이 보이게 */
  if (el) el.value = '';
  dcol('kudo')
    .doc()
    .set(Object.assign({ from: S.u.uid, text: tx, at: FV.serverTimestamp() }, kudoDoc(sel, kdAll().length)))
    .then(
      () => toast('👏 ' + (sel.length > 1 ? sel.length + '명에게 ' : '') + '칭찬을 보냈어요'),
      function (e) {
        if (!P.kdt && !(P.kt || []).length) {
          P.kt = sel;
          P.kdt = raw;
        }
        render();
        fail(e);
      },
    );
  render();
}
/* 카드의 받는 사람: 3명까지 이름 · 넘으면 '외 n명', 모두면 '모두' (누르면 이름 전부) */
function kudoWho(id) {
  P.kwho = P.kwho || {};
  P.kwho[id] = !P.kwho[id];
  render();
}
function kdToHTML(k) {
  var L = kudoTo(k),
    nm = L.map(sname),
    open = (P.kwho || {})[k.id];
  if (L.length <= 3 && !k.all) return '<b>' + esc(nm.join(', ')) + '</b>';
  return (
    '<button class="lk kdwho" data-act="ppkwho" data-v="' +
    esc(k.id) +
    '" aria-expanded="' +
    !!open +
    '"><b>' +
    esc(k.all ? '모두 ' + L.length + '명' : nm.slice(0, 2).join(', ') + ' 외 ' + (L.length - 2) + '명') +
    '</b></button>'
  );
}
function kudoHTML() {
  var f = P.kf || 'all',
    A = kdAll(),
    sel = kdSel(),
    L = (P.kudo || []).filter(function (k) {
      return f === 'all' || (f === 'in' ? kudoTo(k).indexOf(S.email) >= 0 : k.from === S.u.uid);
    }),
    chip = (v, t, on) =>
      '<button class="chip" data-act="ppkto" data-v="' + esc(v) + '" aria-pressed="' + on + '">' + esc(t) + '</button>';
  var h =
    '<div class="card ppkudo"><p class="lbl">받는 사람 <span class="muted" id="kd-n" role="status">' +
    kdCnt(sel.length, A.length) +
    '</span></p><div class="chips okpp kdto" data-sk="kdto">' +
    (A.length > 1 ? chip('*', '모두', sel.length === A.length) : '') +
    A.map((e) => chip(e, sname(e), sel.indexOf(e) >= 0)).join('') +
    '</div><textarea class="inp" id="kd-text" data-own maxlength="300" rows="2" placeholder="고마운 점, 인상 깊었던 순간을 입력해 주세요">' +
    esc(P.kdt || '') +
    '</textarea><div class="row"><span class="sp"></span><button class="btn" data-act="ppkudo">👏 칭찬 보내기</button></div></div>' +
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
        '</b><span class="small muted">→</span>' +
        kdToHTML(k) +
        '<span class="sp"></span><span class="small muted">' +
        (at ? md(dk(new Date(at))) : '') +
        '</span>' +
        (k.from === S.u.uid || isAdmin()
          ? '<button class="btn sm ghost" data-act="ppkddel" data-v="' +
            esc(k.id) +
            '" aria-label="삭제">' +
            ic('x') +
            '</button>'
          : '') +
        '</div>' +
        ((P.kwho || {})[k.id] ? '<p class="small muted">' + esc(kudoTo(k).map(sname).join(', ')) + '</p>' : '') +
        '<p>' +
        esc(k.text) +
        '</p>' +
        kcHTML(k) +
        '</div>'
      );
    }).join('')
  );
}

export { ooHTML, kudoHTML, kudoPick, kudoSend, kudoWho, ooUp, kudoDel, kcAdd, kcDel, kcPick, kcPhDel, kcAll };
