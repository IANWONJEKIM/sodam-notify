/* 🔀 OPS · 이동/로스 (원제님 2026-12-09) — [재고 이동 | 로스]
   - 재고 이동: mv/{id} {pack 패킹 날짜, date 이동 날짜, br 브랜드, n 상품명, pid 상품 ID, q 수량, smp 샘플,
     from 출고지, to 목적지, why 이동 사유, by, at, ub, upAt} · 직원 누구나 기록·고치기, 지우기는 기록한 사람·발주 담당
     한 양식에 상품 여러 줄 → 상품마다 한 건씩 저장. 재고 숫자는 바꾸지 않아요(기록만).
   - 로스: 예전 입고/검수 안 로스 그대로 (rcv.js lossView · 기록 loss/{id}) */
import { S } from './state.js';
import { esc, toast, errMsg } from './util.js';
import { dcol } from './store.js';
import { db } from './firebase.js';
import { render } from './ui/render.js';
import { ic } from './ui/icons.js';
import { who, isOrderer } from './order.js';
import { invItems } from './stock.js';
import { lossView, rcvGo } from './rcv.js';

var M = { v: 'mv', list: null, pre: 'm', cf: '', ct: '', q: '', f: null };
var ON = false,
  CU = [];
var WD = ['일', '월', '화', '수', '목', '금', '토'];
var PLACES = ['소담상회', '소담이츠', '창고'];
var PRES = [
  ['m', '이번 달'],
  ['pm', '지난 달'],
  ['7', '최근 7일'],
  ['all', '전체'],
  ['cus', '기간 선택'],
];

function pad(n) {
  return (n < 10 ? '0' : '') + n;
}
function ymd(d) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
function today() {
  return ymd(new Date());
}
function md(k) {
  if (!/^\d{4}-\d\d-\d\d$/.test(k || '')) return '';
  var d = new Date(k + 'T00:00:00');
  return d.getMonth() + 1 + '/' + d.getDate() + ' (' + WD[d.getDay()] + ')';
}
function n0(v) {
  var x = Math.round(+v);
  return isFinite(x) ? x : 0;
}
function fail(e) {
  toast(errMsg(e));
}
function noop() {}

function startMove(UN) {
  if (ON) return;
  ON = true;
  UN.push(function () {
    CU.forEach(function (f) {
      try {
        f();
      } catch {}
    });
    CU = [];
    ON = false;
    M.list = null;
  });
  CU.push(
    dcol('mv')
      .orderBy('date', 'desc')
      .limit(3000)
      .onSnapshot(function (s) {
        M.list = s.docs.map(function (d) {
          var o = d.data();
          o.id = d.id;
          return o;
        });
        if (S.tab === 'stock') render();
      }, noop),
  );
}

/* ── 기간·검색 ── */
function range() {
  var t = new Date(),
    y = t.getFullYear(),
    m = t.getMonth();
  if (M.pre === 'm') return [ymd(new Date(y, m, 1)), today()];
  if (M.pre === 'pm') return [ymd(new Date(y, m - 1, 1)), ymd(new Date(y, m, 0))];
  if (M.pre === '7') return [ymd(new Date(y, m, t.getDate() - 6)), today()];
  if (M.pre === 'cus') return [M.cf || '0000-00-00', M.ct || '9999-99-99'];
  return ['0000-00-00', '9999-99-99'];
}
function rows() {
  var r = range(),
    ws = String(M.q || '')
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
  return (M.list || [])
    .filter(function (x) {
      var d = x.date || '';
      if (d < r[0] || d > r[1]) return false;
      var t = ((x.br || '') + ' ' + (x.n || '')).toLowerCase();
      return ws.every((w) => t.indexOf(w) >= 0);
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0));
}

/* ── 화면 ── */
function moveHTML() {
  var h =
    '<div class="osub">' +
    [
      ['mv', '재고 이동'],
      ['loss', '로스'],
    ]
      .map(
        (x) =>
          '<button class="chip" data-act="mvv" data-v="' +
          x[0] +
          '" aria-pressed="' +
          (M.v === x[0]) +
          '">' +
          x[1] +
          '</button>',
      )
      .join('') +
    '</div>';
  if (M.v === 'loss') return h + lossView();
  if (M.f) return formHTML();
  return h + listHTML();
}
function listHTML() {
  var h =
    '<div class="row"><p class="small muted rhelp" style="margin:0">매장·창고 사이로 옮긴 재고를 기록해요. 재고 숫자는 바뀌지 않아요.</p><span class="sp"></span><button class="btn sm ghost" data-act="mvxls"' +
    (M.list && M.list.length ? '' : ' disabled') +
    '>' +
    ic('download') +
    ' 엑셀</button><button class="btn sm" data-act="mvnew">' +
    ic('plus') +
    ' 이동 기록</button></div><div class="osub mvpre">' +
    PRES.map(
      (p) =>
        '<button class="chip" data-act="mvpre" data-v="' +
        p[0] +
        '" aria-pressed="' +
        (M.pre === p[0]) +
        '">' +
        p[1] +
        '</button>',
    ).join('') +
    '</div>';
  if (M.pre === 'cus')
    h +=
      '<div class="mvcus"><input class="inp" type="date" id="mv-cf" value="' +
      esc(M.cf) +
      '" aria-label="시작 날짜"><span class="muted">~</span><input class="inp" type="date" id="mv-ct" value="' +
      esc(M.ct) +
      '" aria-label="끝 날짜"></div>';
  h += '<input class="inp mvq" id="mv-q" type="search" placeholder="브랜드·상품명 검색" value="' + esc(M.q) + '">';
  if (!M.list) return h + '<p class="muted stempty">불러오는 중…</p>';
  var L = rows();
  h +=
    '<div class="stkpi rsum"><div><span>건수</span><b>' +
    L.length +
    '건</b></div><div><span>이동 수량</span><b>' +
    L.reduce((a, r) => a + n0(r.q), 0).toLocaleString() +
    '개</b></div><div><span>샘플</span><b>' +
    L.filter((r) => r.smp)
      .reduce((a, r) => a + n0(r.q), 0)
      .toLocaleString() +
    '개</b></div></div>';
  if (!L.length)
    return (
      h +
      '<p class="muted stempty">' +
      (M.list.length ? '이 기간·검색에 맞는 기록이 없어요.' : '아직 재고 이동 기록이 없어요.') +
      '</p>'
    );
  return (
    h +
    '<div class="mvlist">' +
    L.slice(0, 500)
      .map(function (r) {
        return (
          '<button class="mvrow" data-act="mvopen" data-v="' +
          esc(r.id) +
          '"><span class="mvt"><b>' +
          esc(r.n || '') +
          '</b>' +
          (r.br ? '<small class="muted">' + esc(r.br) + '</small>' : '') +
          '<span class="sp"></span>' +
          (r.smp ? '<b class="pill warn">샘플</b>' : '') +
          '<b class="mvqn">' +
          n0(r.q) +
          '개</b></span><span class="small muted">' +
          [
            md(r.date) +
              ' 이동' +
              (r.pack && r.pack !== r.date ? ' (패킹 ' + md(r.pack).replace(/ \(.\)$/, '') + ')' : ''),
            (r.from || '?') + ' → ' + (r.to || '?'),
            r.why || '',
            who(r.by, r.byN),
          ]
            .filter(Boolean)
            .map(esc)
            .join(' · ') +
          '</span></button>'
        );
      })
      .join('') +
    '</div>' +
    (L.length > 500 ? '<p class="small muted">처음 500건만 보여요. 기간을 좁혀 주세요(엑셀엔 전부).</p>' : '')
  );
}
function places() {
  var o = {};
  PLACES.forEach((p) => (o[p] = 1));
  (M.list || []).forEach(function (r) {
    if (r.from) o[r.from] = 1;
    if (r.to) o[r.to] = 1;
  });
  return Object.keys(o);
}
function formHTML() {
  var f = M.f,
    edit = !!f.id;
  var h =
    '<div class="row"><button class="btn sm ghost" data-act="mvclose">' +
    ic('back') +
    ' 돌아가기</button></div><div class="ocard rform"><h3>' +
    (edit ? '재고 이동 기록' : '재고 이동 기록하기') +
    '</h3><datalist id="mv-pl">' +
    places()
      .map((p) => '<option value="' + esc(p) + '">')
      .join('') +
    '</datalist><div class="ogrid"><label class="fld">패킹 날짜<input class="inp" type="date" id="mf-pack" value="' +
    esc(f.pack || '') +
    '"></label><label class="fld">이동 날짜 *<input class="inp" type="date" id="mf-date" value="' +
    esc(f.date || '') +
    '"></label></div><div class="ogrid"><label class="fld">출고지 *<input class="inp" id="mf-from" list="mv-pl" maxlength="30" value="' +
    esc(f.from || '') +
    '" placeholder="예: 창고"></label><label class="fld">목적지 *<input class="inp" id="mf-to" list="mv-pl" maxlength="30" value="' +
    esc(f.to || '') +
    '" placeholder="예: 소담상회"></label></div><label class="fld">이동 사유<input class="inp" id="mf-why" maxlength="120" value="' +
    esc(f.why || '') +
    '" placeholder="예: 매장 진열 보충, 팝업 행사"></label><div class="fld">상품' +
    (edit ? '' : ' · ' + f.lines.length + '개') +
    f.lines
      .map(function (l, i) {
        return (
          '<div class="mvln"><input class="inp" data-mfl="' +
          i +
          '" data-k="br" maxlength="60" value="' +
          esc(l.br || '') +
          '" placeholder="브랜드명" aria-label="브랜드명"><input class="inp" data-mfl="' +
          i +
          '" data-k="n" maxlength="120" value="' +
          esc(l.n || '') +
          '" placeholder="상품명 *" aria-label="상품명"><input class="inp mvlq" type="number" min="1" inputmode="numeric" data-mfl="' +
          i +
          '" data-k="q" value="' +
          esc(l.q == null ? '' : l.q) +
          '" placeholder="수량" aria-label="이동 수량"><label class="mvsmp"><input type="checkbox" data-mfl="' +
          i +
          '" data-k="smp"' +
          (l.smp ? ' checked' : '') +
          '> 샘플</label>' +
          (edit
            ? ''
            : '<button class="btn sm ghost mvrm" data-act="mvlrm" data-v="' +
              i +
              '" aria-label="이 줄 빼기">' +
              ic('x') +
              '</button>') +
          '</div>'
        );
      })
      .join('') +
    '</div>';
  if (!edit)
    h +=
      '<div class="fld">상품 찾아 담기<input class="inp" id="mf-pq" type="search" placeholder="상품명·브랜드·바코드 끝자리" autocomplete="off"><div id="mf-pres"></div><button class="btn sm ghost" data-act="mvladd" style="align-self:flex-start">' +
      ic('plus') +
      ' 목록에 없는 상품 직접 적기</button></div>';
  else
    h +=
      '<p class="small muted" style="margin:0">기록 ' +
      esc(who(f.by, f.byN)) +
      (f.ub && f.ub !== f.by ? ' · 고침 ' + esc(who(f.ub)) : '') +
      '</p>';
  h += '<div class="row">';
  if (edit && (f.by === S.u.uid || isOrderer()))
    h += '<button class="btn ghost" data-act="mvdel">' + (f.del ? '정말 지우기' : '지우기') + '</button>';
  return h + '<span class="sp"></span><button class="btn" data-act="mvsave">저장</button></div></div>';
}
function pickRes(q) {
  q = String(q || '').trim();
  if (!q) return '';
  var dq = q.replace(/\s+/g, ''),
    ws = q.toLowerCase().split(/\s+/);
  var L = (invItems() || []).filter(function (it) {
    if (/^\d{3,}$/.test(dq))
      return String(it.b || '')
        .split(/[,\s]+/)
        .some((b) => b.slice(-dq.length) === dq);
    var t = (it.n + ' ' + (it.br || '')).toLowerCase();
    return ws.every((w) => t.indexOf(w) >= 0);
  });
  return (
    '<div class="opres">' +
    L.slice(0, 8)
      .map(
        (it) =>
          '<button class="str" data-act="mvpick" data-v="' +
          esc(it.key) +
          '"><span class="stn"><b>' +
          esc(it.n) +
          '</b><small>' +
          esc(it.br || '') +
          '</small></span><span class="stqn">' +
          it.q +
          '</span><span class="sts">' +
          ic('plus') +
          '</span></button>',
      )
      .join('') +
    (L.length ? '' : '<p class="small muted">찾는 상품이 없어요. 아래에서 직접 적어 주세요.</p>') +
    '</div>'
  );
}

/* 다시 그리기 전에 적던 값 붙잡기 */
function keepF() {
  var f = M.f;
  if (!f) return;
  [
    ['mf-pack', 'pack'],
    ['mf-date', 'date'],
    ['mf-from', 'from'],
    ['mf-to', 'to'],
    ['mf-why', 'why'],
  ].forEach(function (x) {
    var e = document.getElementById(x[0]);
    if (e) f[x[1]] = e.value;
  });
  document.querySelectorAll('[data-mfl]').forEach(function (e) {
    var l = f.lines[+e.getAttribute('data-mfl')],
      k = e.getAttribute('data-k');
    if (!l) return;
    l[k] = k === 'smp' ? e.checked : e.value;
  });
}

/* ── 엑셀 ── */
var XLS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js',
  xlsP = null;
function loadExcel() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (xlsP) return xlsP;
  xlsP = new Promise(function (res, rej) {
    var sc = document.createElement('script');
    sc.src = XLS_URL;
    sc.onload = () => (window.ExcelJS ? res(window.ExcelJS) : rej(new Error('exceljs')));
    sc.onerror = function () {
      xlsP = null;
      rej(new Error('exceljs'));
    };
    document.head.appendChild(sc);
  });
  return xlsP;
}
function preName() {
  var r = range();
  if (M.pre === 'all') return '전체';
  return (r[0] === '0000-00-00' ? '처음' : r[0]) + '~' + (r[1] === '9999-99-99' ? '끝' : r[1]);
}
function exportXls() {
  var L = rows();
  if (!L.length) return toast('내보낼 기록이 없어요');
  toast('엑셀을 만드는 중…');
  loadExcel()
    .then(function (EX) {
      var wb = new EX.Workbook();
      wb.creator = '소담 OPS';
      wb.created = new Date();
      var ws = wb.addWorksheet('재고 이동', { views: [{ state: 'frozen', ySplit: 3 }] });
      var cols = [
        ['패킹 날짜', 12],
        ['이동 날짜', 12],
        ['브랜드명', 18],
        ['상품명', 36],
        ['이동 수량', 10],
        ['샘플', 7],
        ['출고지', 12],
        ['목적지', 12],
        ['이동 사유', 30],
        ['기록한 사람', 12],
      ];
      ws.columns = cols.map((c) => ({ width: c[1] }));
      var F = '맑은 고딕';
      ws.mergeCells(1, 1, 1, cols.length);
      var t = ws.getCell(1, 1);
      t.value = '재고 이동 내역 · ' + preName() + (M.q ? ' · 검색 "' + M.q + '"' : '');
      t.font = { name: F, size: 13, bold: true, color: { argb: 'FF1E3A8A' } };
      ws.getRow(2).values = [
        '',
        '',
        '',
        '합계 ' + L.length + '건',
        L.reduce((a, r) => a + n0(r.q), 0),
        L.filter((r) => r.smp).length + '건',
      ];
      ws.getRow(2).font = { name: F, size: 10, bold: true };
      var hr = ws.getRow(3);
      hr.values = cols.map((c) => c[0]);
      hr.eachCell(function (c) {
        c.font = { name: F, bold: true, color: { argb: 'FFFFFFFF' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
        c.alignment = { vertical: 'middle', horizontal: 'center' };
      });
      L.forEach(function (r) {
        var row = ws.addRow([
          r.pack || '',
          r.date || '',
          r.br || '',
          r.n || '',
          n0(r.q),
          r.smp ? '샘플' : '',
          r.from || '',
          r.to || '',
          r.why || '',
          who(r.by, r.byN),
        ]);
        row.font = { name: F, size: 10 };
        row.getCell(5).numFmt = '#,##0';
      });
      ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: cols.length } };
      return wb.xlsx.writeBuffer();
    })
    .then(function (buf) {
      var url = URL.createObjectURL(
          new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
        ),
        a = document.createElement('a');
      a.href = url;
      a.download = '재고이동_' + preName().replace(/[~]/g, '_') + '.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    })
    .catch(function () {
      toast('엑셀을 만들지 못했어요. 인터넷 연결을 확인해 주세요');
    });
}

/* ── 저장 ── */
function save(btn) {
  keepF();
  var f = M.f,
    t = Date.now();
  var from = String(f.from || '').trim(),
    to = String(f.to || '').trim();
  if (!f.date) return toast('이동 날짜를 골라 주세요');
  if (!from || !to) return toast('출고지와 목적지를 적어 주세요');
  var L = f.lines.filter((l) => String(l.n || '').trim() || String(l.q || '').trim());
  if (!L.length) return toast('상품을 하나 이상 담아 주세요');
  for (var i = 0; i < L.length; i++) {
    if (!String(L[i].n || '').trim()) return toast('상품명을 적어 주세요');
    if (!(n0(L[i].q) > 0)) return toast((L[i].n || '상품') + ' 수량을 1개 이상 적어 주세요');
  }
  var base = {
    pack: f.pack || '',
    date: f.date,
    from: from.slice(0, 30),
    to: to.slice(0, 30),
    why: String(f.why || '')
      .trim()
      .slice(0, 120),
  };
  var one = function (l) {
    return Object.assign({}, base, {
      br: String(l.br || '')
        .trim()
        .slice(0, 60),
      n: String(l.n || '')
        .trim()
        .slice(0, 120),
      pid: l.pid || '',
      q: n0(l.q),
      smp: !!l.smp,
    });
  };
  if (btn) btn.disabled = true;
  var done = function () {
      M.f = null;
      toast(L.length > 1 ? '재고 이동 ' + L.length + '건을 저장했어요' : '재고 이동을 저장했어요');
      render();
    },
    bad = function (e) {
      if (btn) btn.disabled = false;
      fail(e);
    };
  if (f.id) {
    var o = one(L[0]);
    o.ub = S.u.uid;
    o.upAt = t;
    dcol('mv').doc(f.id).update(o).then(done, bad);
    return;
  }
  var b = db.batch();
  L.forEach(function (l) {
    var o = one(l);
    o.by = S.u.uid;
    o.at = t;
    b.set(dcol('mv').doc(), o);
  });
  b.commit().then(done, bad);
}

/* ── 클릭 ── */
function moveActs(a, b, id, v) {
  if (a === 'mvv') {
    M.v = v;
    M.f = null;
    rcvGo('chk');
    render();
    return true;
  }
  if (a === 'mvpre') {
    M.pre = v;
    render();
    return true;
  }
  if (a === 'mvnew') {
    var last = (M.list || []).filter((x) => x.by === S.u.uid)[0];
    M.f = {
      pack: '',
      date: today(),
      from: last ? last.from : '',
      to: last ? last.to : '',
      why: '',
      lines: [],
    };
    render();
    setTimeout(() => {
      var e = document.getElementById('mf-pq');
      if (e) e.focus();
    }, 30);
    return true;
  }
  if (a === 'mvopen') {
    var x = (M.list || []).filter((r) => r.id === v)[0];
    if (x) {
      M.f = JSON.parse(JSON.stringify(x));
      M.f.lines = [{ br: x.br, n: x.n, pid: x.pid, q: x.q, smp: !!x.smp }];
      render();
    }
    return true;
  }
  if (a === 'mvclose') {
    M.f = null;
    render();
    return true;
  }
  if (a === 'mvpick') {
    keepF();
    var it = (invItems() || []).filter((z) => z.key === v)[0];
    if (it) {
      M.f.lines.push({ br: it.br || '', n: it.n, pid: it.id || '', q: '', smp: false });
      render();
      var qs = document.querySelectorAll('.mvlq');
      if (qs.length) qs[qs.length - 1].focus();
    }
    return true;
  }
  if (a === 'mvladd') {
    keepF();
    M.f.lines.push({ br: '', n: '', pid: '', q: '', smp: false });
    render();
    var ns = document.querySelectorAll('[data-k="br"]');
    if (ns.length) ns[ns.length - 1].focus();
    return true;
  }
  if (a === 'mvlrm') {
    keepF();
    M.f.lines.splice(+v, 1);
    render();
    return true;
  }
  if (a === 'mvdel') {
    var f0 = M.f;
    if (!f0.del) {
      keepF();
      f0.del = true;
      render();
      return true;
    }
    dcol('mv')
      .doc(f0.id)
      .delete()
      .then(function () {
        M.f = null;
        toast('지웠어요');
        render();
      }, fail);
    return true;
  }
  if (a === 'mvsave') return (save(b), true);
  if (a === 'mvxls') return (exportXls(), true);
  return false;
}
document.addEventListener('input', function (ev) {
  var t = ev.target;
  if (!t || !t.id) return;
  if (t.id === 'mf-pq') {
    var r = document.getElementById('mf-pres');
    if (r) r.innerHTML = pickRes(t.value);
    return;
  }
  if (t.id === 'mv-q' || t.id === 'mv-cf' || t.id === 'mv-ct') {
    if (t.id === 'mv-q') M.q = t.value;
    if (t.id === 'mv-cf') M.cf = t.value;
    if (t.id === 'mv-ct') M.ct = t.value;
    var keep = t.selectionStart,
      tid = t.id;
    render();
    var e2 = document.getElementById(tid);
    if (e2 && tid === 'mv-q') {
      e2.focus();
      try {
        e2.setSelectionRange(keep, keep);
      } catch {}
    }
  }
});
function moveGo(v) {
  M.v = v === 'loss' ? 'loss' : 'mv';
  M.f = null;
  rcvGo('chk');
}
export { moveHTML, moveActs, startMove, moveGo };
