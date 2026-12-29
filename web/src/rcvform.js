/* 📝 이슈·로스 등록 양식 (rcv.js 에서 나눔) — 상품·사진·저장 */
import { safeUrl, esc, toast, n0, today, md, errMsg } from './util.js';
import { ic } from './ui/icons.js';
import { pickRes, R, fail } from './rcvcore.js';
import { render } from './redraw.js';
import { S } from './state.js';
import { who, isOrderer } from './opswho.js';
import { upStockPhotos, upProg } from './files.js';
import { held, hold } from './once.js';
import { dcol } from './store.js';
import { dirty } from './rcvdet.js';

var ISTYPES = ['수량', '불량/파손', '오배송', '옵션·색상 다름', '유통기한', '발주에 없는 상품', '샘플 누락', '기타'];
/* 로스 사유(화면 이름, 데이터는 type · 원제님 2026-12-17: 예전 '유형') · 원제님 2026-12-16: 예전 6개 → 3개, 업체 반송·폐기는 처리 단계로
   예전 기록의 유형 글자는 그대로 보여요 · 예전 '업체 반송'·'폐기' 기록을 열면 처리 유형으로 옮겨 보여 줘요 */
var LTYPES = ['불량/파손', '유통기한 만료', '분실/도난'];
var MAXPH = 3;
/* 로스에 상품이 여러 개면 사진 10장까지 */
function maxPh(f) {
  return f.k === 'ls' && (f.lines || []).length > 1 ? 10 : MAXPH;
}

/* ── 기록 양식 (이슈 · 로스) ── */
function phHTML(f) {
  return (
    '<div class="rph">' +
    (f.ph || [])
      .map(
        (x, i) =>
          '<span class="rphi"><a href="' +
          safeUrl(x.u) +
          '" target="_blank" rel="noopener" data-lbg="rph"><img src="' +
          safeUrl(x.u) +
          '" alt="사진 ' +
          (i + 1) +
          '"></a><button class="ib" data-act="rphrm" data-v="' +
          i +
          '" aria-label="사진 삭제">' +
          ic('x') +
          '</button></span>',
      )
      .join('') +
    (f.up ? '<span class="rphi up">올리는 중…</span>' : '') +
    ((f.ph || []).length < maxPh(f)
      ? '<button class="rphi add" data-act="rphadd">' + ic('image') + '<small>사진</small></button>'
      : '') +
    '</div>'
  );
}
function prodPick(f) {
  return (
    '<div class="fld">상품' +
    (f.n
      ? '<div class="row"><b>' +
        esc(f.n) +
        '</b>' +
        (f.b ? '<small class="muted">' + esc(f.b) + '</small>' : '') +
        (f.poId ? '' : '<button class="btn sm ghost" data-act="rpclr">변경</button>') +
        '</div>'
      : '<input class="inp" id="r-pq" type="search" placeholder="바코드 끝자리 · 상품명" autocomplete="off"><div id="r-pres"></div>') +
    '</div>'
  );
}
/* 로스 상품: 발주 요청처럼 여러 개 담기 (원제님 2026-12-24) */
function lsProds(f) {
  var L = f.lines || [];
  return (
    '<div class="fld">상품' +
    (L.length ? ' · ' + L.length + '품목' : '') +
    (L.length
      ? '<ul class="olines lsadd">' +
        L.map(
          (l, i) =>
            '<li' +
            (l.id && l.id === LS_NEW ? ' class="new"' : '') +
            '><span>' +
            esc(l.n) +
            (l.br ? ' <small class="muted">' + esc(l.br) + '</small>' : '') +
            '</span><span class="oqx"><input class="inp oq" type="number" inputmode="numeric" min="1" data-lsq="' +
            i +
            '" value="' +
            esc(l.q == null ? '' : l.q) +
            '" aria-label="' +
            esc(l.n) +
            ' 수량"><button class="ib" data-act="rlsrm" data-v="' +
            i +
            '" aria-label="' +
            esc(l.n) +
            ' 삭제">' +
            ic('x') +
            '</button></span></li>',
        ).join('') +
        '</ul>'
      : '') +
    '<div class="opick"><input class="inp" id="r-pq" type="search" placeholder="' +
    (L.length ? '상품 추가' : '상품 찾아 담기') +
    ' · 바코드 끝자리·상품명·브랜드" autocomplete="off" value="' +
    esc(f.pq || '') +
    '"><div id="r-pres">' +
    pickRes(f.pq) +
    '</div></div></div>'
  );
}
var LS_NEW = '';
/* 담기: 같은 상품이면 수량 +1 · 목록이 길어져도 누른 자리는 그대로 */
function lsAdd(it) {
  var f = R.f,
    L = f.lines || (f.lines = []),
    old = L.filter((l) => (it.id ? l.id === it.id : !l.id && l.n === it.n))[0],
    top = function () {
      var e = document.getElementById('r-pres');
      return e ? e.getBoundingClientRect().top : 0;
    },
    y = top();
  if (old) old.q = n0(old.q) + 1;
  else if (L.length >= 50) return toast('한 번에 50품목까지 등록할 수 있어요');
  else L.push({ id: it.id || '', n: it.n, b: String(it.b || '').split(/[,\s]+/)[0] || '', br: it.br || '', q: 1 });
  LS_NEW = it.id || '';
  render();
  LS_NEW = '';
  var pg = document.querySelector('.stmain');
  if (pg) pg.scrollTop += top() - y;
}
function formHTML() {
  var f = R.f,
    h =
      '<div class="row"><button class="btn sm ghost" data-act="rfclose">' +
      ic('back') +
      ' 돌아가기</button></div><div class="ocard rform">';
  if (f.k === 'is') {
    h += '<h3>' + (f.id ? '입고 이슈' : '입고 이슈 기록') + '</h3>';
    if (f.poTitle)
      h +=
        '<p class="small muted" style="margin:0">발주서 · ' +
        esc(f.poTitle) +
        (f.ordQ != null && f.ordQ !== '' ? ' · 발주 ' + f.ordQ + '개' : '') +
        '</p>';
    h += prodPick(f);
    if (f.poId && f.li != null)
      h +=
        '<label class="fld">실제로 들어온 수량 *<input class="inp oq" type="number" min="0" inputmode="numeric" id="rf-got" value="' +
        esc(f.gotQ == null ? '' : f.gotQ) +
        '"><small class="muted">불량·파손이어도 실제로 들어온 개수를 적어요</small></label>';
    h +=
      '<label class="fld">입고일<input class="inp" type="date" id="rf-date" value="' +
      esc(f.date || today()) +
      '"></label><div class="fld">이슈 유형 · 여러 개<div class="ochs">' +
      ISTYPES.map(
        (t) =>
          '<button class="chip" data-act="rftype" data-v="' +
          t +
          '" aria-pressed="' +
          ((f.types || []).indexOf(t) >= 0) +
          '">' +
          t +
          '</button>',
      ).join('') +
      '</div></div><label class="fld">이슈 내용<textarea class="inp" id="rf-note" rows="3" maxlength="500" placeholder="예: 2개 박스째 찌그러짐, 블루 대신 그린으로 옴">' +
      esc(f.note || '') +
      '</textarea></label><div class="fld">사진 · ' +
      (f.ph || []).length +
      '/' +
      MAXPH +
      phHTML(f) +
      '</div>';
    if (f.id)
      h +=
        '<div class="fld">처리 상태<div class="ochs"><button class="chip" data-act="rfst" data-v="open" aria-pressed="' +
        (f.st !== 'done') +
        '">업체 확인 중</button><button class="chip" data-act="rfst" data-v="done" aria-pressed="' +
        (f.st === 'done') +
        '">완료</button></div></div><label class="fld">조치 내용' +
        (f.st === 'done' ? ' · 완료하려면 꼭 적어요 *' : '') +
        '<textarea class="inp" id="rf-res" rows="2" maxlength="500" placeholder="예: 업체에서 2개 추가 발송 / 반송 완료">' +
        esc(f.res || '') +
        '</textarea></label><p class="small muted" style="margin:0">기록 ' +
        esc(who(f.by, f.byN)) +
        ' · ' +
        md(f.at) +
        (f.doneAt ? ' · 완료 ' + esc(who(f.doneBy, f.doneByN)) + ' ' + md(f.doneAt) : '') +
        '</p>';
  } else {
    h +=
      '<h3>' +
      (f.id ? '로스 기록' : '로스 기록하기') +
      '</h3>' +
      lsProds(f) +
      '<div class="fld">사유<div class="ochs">' +
      LTYPES.map(
        (t) =>
          '<button class="chip" data-act="rftype1" data-v="' +
          t +
          '" aria-pressed="' +
          (f.type === t) +
          '">' +
          t +
          '</button>',
      ).join('') +
      '</div></div><label class="fld">상세 사유<input class="inp" id="rf-why" maxlength="120" value="' +
      esc(f.why || '') +
      '" placeholder="예: 진열 중 낙하 파손, 유통기한 경과"></label><div class="fld">사진 · ' +
      (f.ph || []).length +
      '/' +
      maxPh(f) +
      phHTML(f) +
      '</div>';
  }
  h += '<div class="row">';
  /* 지우기는 기록한 사람이나 발주 담당만 (규칙과 같게) */
  if (f.id && (f.by === S.u.uid || isOrderer()))
    h += '<button class="btn ghost" data-act="rfdel">' + (f.del ? '삭제 확인' : '삭제') + '</button>';
  return (
    h +
    '<span class="sp"></span><button class="btn" data-act="rfsave"' +
    (f.up ? ' disabled' : '') +
    '>저장</button></div></div>'
  );
}
function keepF() {
  var f = R.f;
  if (!f) return;
  [
    ['rf-got', 'gotQ'],
    ['rf-date', 'date'],
    ['rf-note', 'note'],
    ['rf-res', 'res'],
    ['rf-why', 'why'],
  ].forEach(function (x) {
    var e = document.getElementById(x[0]);
    if (e) f[x[1]] = e.value;
  });
  if (f.k !== 'ls') return;
  var pq = document.getElementById('r-pq');
  if (pq) f.pq = pq.value;
  document.querySelectorAll('[data-lsq]').forEach(function (e) {
    var l = (f.lines || [])[+e.getAttribute('data-lsq')];
    if (l) l.q = e.value;
  });
}
/* 사진 올리기: 다시 그려도 사라지지 않게 body에 하나 */
function pickPhotos() {
  var inp = document.getElementById('r-ph');
  if (!inp) {
    inp = document.createElement('input');
    inp.type = 'file';
    inp.id = 'r-ph';
    inp.accept = 'image/*';
    inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var fs = [].slice.call(inp.files || []);
      inp.value = '';
      if (fs.length) upPhotos(fs);
    });
  }
  inp.click();
}
function upPhotos(files) {
  var f = R.f;
  if (!f) return;
  keepF();
  var room = maxPh(f) - (f.ph || []).length;
  files = files.slice(0, room);
  if (!files.length) return;
  f.up = true;
  render();
  var kind = f.k === 'is' ? 'iss' : 'loss';
  upStockPhotos(files, 'stock/' + kind, upProg).then(
    function (L) {
      if (R.f !== f) return;
      f.ph = (f.ph || []).concat(L);
      f.up = false;
      render();
    },
    function (e) {
      f.up = false;
      toast('사진을 올리지 못했어요 · ' + errMsg(e));
      render();
    },
  );
}
function saveForm(btn) {
  keepF();
  var f = R.f,
    t = Date.now();
  if (f.k === 'is') {
    if (!f.n) return toast('상품을 선택해 주세요');
    if (!(f.types || []).length) return toast('이슈 유형을 선택해 주세요');
    if (f.poId && f.li != null && (f.gotQ === '' || f.gotQ == null)) return toast('실제로 들어온 수량을 입력해 주세요');
    if (f.id && f.st === 'done' && !String(f.res || '').trim()) return toast('완료하려면 조치 내용을 입력해 주세요');
    var o = {
      poId: f.poId || '',
      poTitle: f.poTitle || '',
      li: f.li == null ? null : f.li,
      pid: f.id0 || f.pid || '',
      n: f.n,
      b: f.b || '',
      o: f.o || '',
      m: f.m || '',
      date: f.date || today(),
      ordQ: f.ordQ == null ? '' : f.ordQ,
      gotQ: f.gotQ === '' || f.gotQ == null ? '' : n0(f.gotQ),
      types: f.types || [],
      note: String(f.note || '').slice(0, 500),
      ph: f.ph || [],
      st: f.st || 'open',
      res: String(f.res || '').slice(0, 500),
      updatedAt: t,
    };
    if (f.id && f.st === 'done' && !f.doneAt) {
      o.doneBy = S.u.uid;
      o.doneAt = t;
    }
    var ref = f.id ? dcol('iss').doc(f.id) : dcol('iss').doc();
    if (!f.id) {
      o.by = S.u.uid;
      o.at = t;
    }
    if (held('iss')) return;
    btn.disabled = true;
    hold('iss', f.id ? ref.update(o) : ref.set(o)).then(
      function () {
        /* 검수 중인 줄에 이슈 표시 */
        if (f.poId && f.li != null && R.pol && R.polId === f.poId && R.pol[f.li]) {
          var l = R.pol[f.li];
          l.st = 'issue';
          l.iid = ref.id;
          l.note = (f.types || []).join(', ');
          if (o.gotQ !== '') l.got = o.gotQ;
          dirty();
        }
        R.f = null;
        toast('이슈를 저장했어요');
        render();
      },
      function (e) {
        btn.disabled = false;
        fail(e);
      },
    );
    return;
  }
  var L = (f.lines || []).map((l) => ({
    id: l.id || '',
    n: l.n || '',
    b: l.b || '',
    br: l.br || '',
    q: Math.round(n0(l.q)),
  }));
  if (!L.length) return toast('상품을 선택해 주세요');
  var bad = L.filter((l) => !(l.q > 0))[0];
  if (bad) return toast(bad.n + ' 수량을 1개 이상 입력해 주세요');
  if (!f.type) return toast('사유를 선택해 주세요');
  var o2 = {
    type: f.type,
    lines: L,
    /* 예전 버전 앱도 읽게: 첫 상품 · 합계 수량 */
    pid: L[0].id,
    n: L[0].n + (L.length > 1 ? ' 외 ' + (L.length - 1) + '품목' : ''),
    b: L[0].b,
    q: L.reduce((a, l) => a + l.q, 0),
    date: f.id ? f.date || today() : today() /* 날짜는 고르지 않고 등록한 날 (원제님 2026-12-17) */,
    why: String(f.why || '').slice(0, 120),
    ph: f.ph || [],
    updatedAt: t,
  };
  var ref2 = f.id ? dcol('loss').doc(f.id) : dcol('loss').doc();
  if (!f.id) {
    o2.by = S.u.uid;
    o2.at = t;
  }
  if (held('loss')) return;
  btn.disabled = true;
  hold('loss', f.id ? ref2.update(o2) : ref2.set(o2)).then(
    function () {
      R.f = null;
      toast('로스를 저장했어요' + (L.length > 1 ? ' · ' + L.length + '품목' : ''));
      render(); /* 새로 등록한 카드가 맨 위에 보이게 */
      var pg = document.querySelector('.stmain');
      if (pg && !f.id) pg.scrollTop = 0;
    },
    function (e) {
      btn.disabled = false;
      fail(e);
    },
  );
}

export { formHTML, lsAdd, keepF, pickPhotos, saveForm };
