/* 📄 엑셀 발주서 올리기 (order.js 에서 나눔) — 읽기 · 맞춰 보기 · 저장 */
import { O, openReqs, reqTitle, fail } from './ordercore.js';
import { dk, pad, esc, today, toast } from './util.js';
import { invItems } from './invdb.js';
import { linkHTML, linkedOf, linkWait } from './orderlink.js';
import { exact, hitter, bcOf } from '../../functions/porules.js';
import { who, CH } from './opswho.js';
import { render } from './redraw.js';
import { held, hold } from './once.js';
import { S } from './state.js';
import { dcol } from './store.js';
import { db } from './firebase.js';

var XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';
/* ── 엑셀 발주서 올리기 ── */
var PO_COLS = [
  ['n', '상품명', /상품명|품명|품목명|제품명|item|name/i, true, /상품(?!사진)|품목|제품/],
  ['q', '수량', /^\s*(발주\s*)?수량|qty|입고\s*수량/i, true, /수량|개수|ea/i],
  ['b', '바코드', /바코드|barcode|ean/i, false, /코드|sku/i],
  ['o', '옵션·규격', /옵션|규격|색상|사이즈|option|spec/i, false, null],
  ['p', '실판매가', /실판매가|소비자가|판매가/i, false, /정가|가격/],
  ['e', '기타·유통기한', /기타|비고|유통기한|보관/i, false, null],
  ['m', '업체', /업체|거래처|공급사|브랜드|vendor/i, false, null],
];
function cellS(c) {
  if (c instanceof Date) return dk(c);
  return String(c == null ? '' : c)
    .replace(/\s+/g, ' ')
    .trim();
}
function poParse(rows) {
  var hr = -1;
  for (var r = 0; r < Math.min(rows.length, 40); r++) {
    var row = (rows[r] || []).map(cellS),
      ni = -1,
      qi = -1;
    row.forEach(function (c, j) {
      if (!c || c.length > 30) return;
      if (ni < 0 && (PO_COLS[0][2].test(c) || PO_COLS[0][4].test(c))) ni = j;
      else if (qi < 0 && (PO_COLS[1][2].test(c) || PO_COLS[1][4].test(c))) qi = j;
    });
    if (ni >= 0 && qi >= 0 && ni !== qi) {
      hr = r;
      break;
    }
  }
  var map = {};
  if (hr >= 0) {
    var head = rows[hr].map(cellS),
      used = {};
    [2, 4].forEach(function (pass) {
      PO_COLS.forEach(function (k) {
        if (map[k[0]] != null || !k[pass]) return;
        for (var j = 0; j < head.length; j++) {
          if (used[j] || !head[j] || head[j].length > 30) continue;
          if (k[pass].test(head[j])) {
            map[k[0]] = j;
            used[j] = 1;
            break;
          }
        }
      });
    });
  }
  return { hr: hr, map: map };
}
/* 머리글 위 '업체명 : OOO', '입고 예정일' 같은 칸 */
function poMeta(rows, hr) {
  var out = {},
    want = [
      ['vendor', /^업체명$|^입점사명$|^브랜드명$/],
      ['phone', /담당자\s*연락처/],
      ['email', /담당자\s*e-?mail/i],
      ['eta', /입고\s*예정일/],
    ],
    lim = hr < 0 ? 20 : hr;
  for (var r = 0; r < lim; r++) {
    var row = rows[r] || [];
    for (var j = 0; j < row.length; j++) {
      var c = cellS(row[j]);
      if (!c) continue;
      want.forEach(function (w) {
        if (out[w[0]] != null || !w[1].test(c)) return;
        for (var k = j + 1; k < Math.min(row.length, j + 8); k++) {
          var v = row[k],
            vs = cellS(v);
          if (!vs || vs === ':') continue;
          if (w[0] === 'eta') {
            if (v instanceof Date) out.eta = dk(v);
            else {
              var m = vs.match(/(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/);
              out.eta = m ? m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]) : '';
            }
          } else out[w[0]] = vs;
          break;
        }
      });
    }
  }
  return out;
}
function poLines(U) {
  var rows = U.rows,
    m = U.map,
    out = [],
    lastN = '';
  if (m.n == null || m.q == null) return out;
  var g = (row, k) => (m[k] != null ? cellS(row[m[k]]) : '');
  for (var r = U.hr + 1; r < rows.length; r++) {
    var row = rows[r] || [],
      n0n = g(row, 'n'),
      n = n0n,
      q = parseFloat(String(row[m.q] == null ? '' : row[m.q]).replace(/[^0-9.-]/g, '')),
      first = row.slice(0, 3).map(cellS).join('');
    /* 합계 줄: 상품명 칸이 '합계'·'TOTAL' 그 자체이거나, 상품명이 비고 앞 칸이 합계로 시작할 때만
       ('TOTAL 크림' 같은 상품 이름은 그대로 읽어요) */
    if (
      /^(합\s*계|총\s*계|소\s*계|total|sum|비\s*고)\s*[:：]?$/i.test(n) ||
      (!n && /^(합\s*계|총\s*계|비\s*고|total)/i.test(first))
    )
      break;
    /* 상품명 칸이 병합돼 있으면(옵션별 줄) 아래 줄은 비어 있어요 → 바로 위 상품명을 이어 써요 */
    if (!n && q > 0 && lastN) n = lastN;
    if (n0n) lastN = n0n;
    if (!n || !(q > 0)) continue;
    var bv = m.b != null ? row[m.b] : '',
      b = typeof bv === 'number' ? bv.toFixed(0) : cellS(bv),
      pr = m.p != null ? parseFloat(String(row[m.p] == null ? '' : row[m.p]).replace(/[^0-9.-]/g, '')) : NaN,
      it = exact({ n: n, b: b }, invItems());
    /* 숫자로 저장된 바코드는 앞자리 0 이 빠져요 → 0 을 붙여서도 찾아봐요 */
    if (typeof bv === 'number' && b && (!it || !it.id)) {
      var it0 = exact({ n: '', b: '0' + b }, invItems());
      if (it0) {
        it = it0;
        b = '0' + b;
      }
    }
    out.push({
      k: r + '|' + n /* 상품 연결에서 이 줄을 부르는 이름 (저장 안 함) */,
      id: (it && it.id) || '',
      n: n,
      b: bcOf(b, it),
      o: g(row, 'o'),
      m: g(row, 'm'),
      e:
        m.e != null
          ? String(row[m.e] == null ? '' : row[m.e])
              .trim()
              .slice(0, 200)
          : '',
      p: isFinite(pr) ? pr : '',
      q: q,
      got: '',
      st: '',
    });
  }
  return out;
}
/* 이 발주서에 담긴 요청 미리 고르기 (바코드·상품명·브랜드가 겹치는 것) */
function autoReqs(U, L) {
  var hit = hitter(U.vendor, L);
  return openReqs()
    .filter((r) => (!r.ch || !U.ch || r.ch === U.ch) && (r.lines || []).some((l) => !l.po && hit(l)))
    .map((r) => r.id);
}
/* 이미 올린 발주서 같은지 (원제님 2026-12-03, 같은 엑셀을 두 번 올린 일이 있어서):
   같은 파일 이름 · 또는 같은 업체에 상품·수량이 똑같은 발주서 → 그 발주서 설명, 없으면 '' */
function lineKey(L) {
  return L.map((l) => (l.id || l.b || l.n) + '×' + l.q)
    .sort()
    .join('|');
}
function dupOf(U, L) {
  var v = (U.vendor || '').trim(),
    k = lineKey(L),
    p = (O.po || []).filter(function (x) {
      if (U.file && x.file === U.file) return true;
      return v && (x.vendor || '').trim() === v && lineKey(x.lines || []) === k;
    })[0];
  if (!p) return '';
  return (p.title || p.vendor || '발주서') + ' · ' + (p.date || '') + ' 등록';
}
/* 미리 보기 (발주서에 저장될 줄) */
function prevHTML(L) {
  var nob = L.filter((l) => !l.b).length,
    sum = L.reduce((a, l) => a + l.q, 0),
    h = '<p class="lbl">미리 보기 · 품목 ' + L.length + '개 · 수량 ' + sum + '개</p>';
  if (nob)
    h +=
      '<p class="small warnt" style="margin:0">바코드가 없는 상품이 ' +
      nob +
      '개 있어요. 입고 전에 자체 바코드를 만들어 붙여야 해요.</p>';
  h += L.length
    ? '<ul class="olines">' +
      L.slice(0, 12)
        .map(
          (l) =>
            '<li><span>' +
            esc(l.n) +
            (l.b ? ' <small class="muted">' + esc(l.b) + '</small>' : ' <small class="warnt">바코드 없음</small>') +
            (l.id ? '' : ' <small class="warnt">· 상품 미연결</small>') +
            '</span><b>' +
            l.q +
            '개</b></li>',
        )
        .join('') +
      (L.length > 12 ? '<li class="muted">외 ' + (L.length - 12) + '개</li>' : '') +
      '</ul>'
    : '<p class="muted">상품명과 수량 열을 선택해 주세요. 수량이 0이거나 빈 줄, 합계 줄은 제외돼요.</p>';
  return h;
}
/* 나눈 수량을 입력하는 동안: 다시 그리면 다음 칸을 누를 때 입력이 끊겨서, 바뀌는 곳만 고쳐요 */
function upSum() {
  var U = O.form.U,
    L0 = poLines(U),
    w = linkWait(U, L0),
    set = (id, f) => {
      var e = document.getElementById(id);
      if (e) f(e);
    };
  set('up-prev', (e) => (e.innerHTML = prevHTML(linkedOf(U, L0))));
  set('up-wait', (e) => (e.textContent = w));
  set('up-save', (e) => (e.disabled = !!w || !L0.length));
}
function upFormHTML(f) {
  var U = f.U,
    L0 = poLines(U),
    L = linkedOf(U, L0),
    head = U.hr >= 0 ? U.rows[U.hr] : U.rows[0] || [];
  if (U.title == null) {
    var vs = {};
    L.forEach((l) => l.m && (vs[l.m] = 1));
    var vk = Object.keys(vs);
    U.vendor = (U.meta && U.meta.vendor) || (vk.length === 1 ? vk[0] : '');
    U.eta = (U.meta && U.meta.eta) || '';
    U.title = U.vendor ? U.vendor + ' 입고' : U.file.replace(/\.[^.]+$/, '');
    U.date = today();
    U.ch = U.ch || CH[0];
  }
  if (U.reqs == null) U.reqs = autoReqs(U, L);
  var dupW = dupOf(U, L);
  var h =
    '<div class="ocard"><h3>발주서 확인' +
    (f.n > 1 ? ' · ' + f.i + '/' + f.n : '') +
    '</h3><p class="small muted" style="margin:0">' +
    esc(U.file) +
    ' · 머리글 ' +
    (U.hr >= 0 ? U.hr + 1 + '번째 줄' : '찾을 수 없음') +
    (U.sheet ? ' · 시트 「' + esc(U.sheet) + '」' : '') +
    '</p><div class="ochs">' +
    CH.map(
      (c, i) =>
        '<button class="chip chpk ch' +
        (i + 1) +
        '" data-act="uch" data-v="' +
        esc(c) +
        '" aria-pressed="' +
        (U.ch === c) +
        '">' +
        esc(c) +
        '</button>',
    ).join('') +
    '</div><div class="ogrid"><label class="fld">발주서 이름<input class="inp" id="up-title" maxlength="60" value="' +
    esc(U.title) +
    '"></label><label class="fld">업체<input class="inp" id="up-vendor" maxlength="40" value="' +
    esc(U.vendor || '') +
    '"></label><label class="fld">발주일<input class="inp" type="date" id="up-date" value="' +
    esc(U.date) +
    '"></label><label class="fld">입고 예정일 (선택)<input class="inp" type="date" id="up-eta" value="' +
    esc(U.eta || '') +
    '"></label></div>';
  h +=
    '<details class="oman"' +
    (U.map.n == null || U.map.q == null ? ' open' : '') +
    '><summary class="small muted">엑셀 열 맞추기' +
    (U.map.n != null && U.map.q != null ? ' · 자동으로 맞췄어요' : ' · 상품명·수량 열을 선택해 주세요') +
    '</summary><div class="ogrid">' +
    PO_COLS.map(
      (k) =>
        '<label class="fld">' +
        k[1] +
        (k[3] ? ' *' : '') +
        '<select class="inp" data-map="' +
        k[0] +
        '"><option value="">' +
        (k[3] ? '선택해 주세요' : '없음') +
        '</option>' +
        head
          .map(
            (c, j) =>
              '<option value="' +
              j +
              '"' +
              (U.map[k[0]] === j ? ' selected' : '') +
              '>' +
              esc(cellS(c) || j + 1 + '번째 열') +
              '</option>',
          )
          .join('') +
        '</select></label>',
    ).join('') +
    '</div></details>';
  h += linkHTML(U, L0);
  h += '<div id="up-prev" class="upprev">' + prevHTML(L) + '</div>';
  var op = openReqs();
  if (op.length)
    h +=
      '<p class="lbl">발주 완료로 변경할 요청 · 이 발주서에 담긴 요청을 선택해요</p><div class="ochs">' +
      op
        .map(
          (r) =>
            '<button class="chip" data-act="ureq" data-v="' +
            r.id +
            '" aria-pressed="' +
            (U.reqs.indexOf(r.id) >= 0) +
            '">' +
            (r.ch ? '[' + esc(r.ch) + '] ' : '') +
            esc(reqTitle(r)) +
            ' · ' +
            (r.lines || []).length +
            '품목 · ' +
            esc(who(r.by, r.byN)) +
            '</button>',
        )
        .join('') +
      '</div>';
  h +=
    '<textarea class="inp" id="up-memo" rows="2" maxlength="300" placeholder="발주 메모 (선택) · 예: 업체 재고 부족으로 블루는 8개만">' +
    esc(U.memo || '') +
    '</textarea>' +
    (dupW
      ? '<p class="small bad" role="alert" style="margin:0">⚠ 이미 등록한 발주서로 보여요 · ' +
        esc(dupW) +
        ' · 중복 등록이면 ' +
        (f.n > 1 ? '건너뛰기' : '돌아가기') +
        '를 눌러 주세요</p>'
      : '') +
    '<div class="row">' +
    (f.n > 1
      ? '<button class="btn ghost" data-act="uskip">건너뛰기</button>'
      : dupW
        ? '<button class="btn ghost" data-act="oclose">돌아가기</button>'
        : '') +
    '<span class="sp"></span><span class="small warnt" id="up-wait">' +
    linkWait(U, L0) +
    '</span><button class="btn' +
    (dupW ? ' danger' : '') +
    '" id="up-save" data-act="usave"' +
    (L.length && !linkWait(U, L0) ? '' : ' disabled') +
    '>' +
    (dupW ? '그래도 올리기' : f.i < f.n ? '올리고 다음' : '발주서 올리기') +
    '</button></div></div>';
  return h;
}
function upKeep() {
  var U = O.form && O.form.U;
  if (!U) return;
  ['title', 'vendor', 'date', 'eta', 'memo'].forEach(function (k) {
    var e = document.getElementById('up-' + k);
    if (e) U[k] = e.value;
  });
}
/* 파일 고르기: 다시 그려도 사라지지 않게 body에 하나 둬요 */
function pickFiles() {
  var inp = document.getElementById('po-file');
  if (!inp) {
    inp = document.createElement('input');
    inp.type = 'file';
    inp.id = 'po-file';
    inp.accept = '.xlsx,.xls,.csv';
    inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var fs = [].slice.call(inp.files || []);
      inp.value = '';
      if (fs.length) readFiles(fs);
    });
  }
  inp.click();
}
function readFiles(files) {
  toast(files.length > 1 ? '엑셀 ' + files.length + '개를 읽는 중이에요…' : '엑셀을 읽는 중이에요…');
  import(/* @vite-ignore */ XLSX_URL).then(
    function (X) {
      Promise.all(
        files.map(function (f) {
          /* CSV는 글자로 읽어요 (한글 깨짐 방지) */
          var csv = /\.csv$/i.test(f.name);
          return (csv ? f.text() : f.arrayBuffer()).then(
            function (buf) {
              var wb = X.read(buf, csv ? { type: 'string', cellDates: true } : { type: 'array', cellDates: true }),
                best = null;
              wb.SheetNames.forEach(function (sn) {
                var rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '', raw: true });
                if (!rows.length) return;
                var pp = poParse(rows);
                if (!best || (best.p.hr < 0 && pp.hr >= 0)) best = { rows: rows, p: pp, sn: sn };
              });
              if (!best) return { bad: f.name };
              return {
                file: f.name,
                rows: best.rows,
                hr: best.p.hr,
                map: best.p.map,
                sheet: best.sn,
                meta: poMeta(best.rows, best.p.hr),
              };
            },
            () => ({ bad: f.name }),
          );
        }),
      ).then(function (list) {
        var ok = list.filter((x) => !x.bad),
          bad = list.filter((x) => x.bad).map((x) => x.bad);
        if (!ok.length) return toast('엑셀(.xlsx) 파일을 읽지 못했어요');
        O.upq = ok.slice(1);
        O.form = { k: 'up', U: ok[0], n: ok.length, i: 1 };
        render();
        if (bad.length) toast('읽지 못한 파일: ' + bad.join(', '));
      });
    },
    function () {
      toast('엑셀 읽기 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요');
    },
  );
}
function upNext() {
  if (O.upq && O.upq.length) {
    O.form = { k: 'up', U: O.upq.shift(), n: O.form.n, i: O.form.i + 1 };
  } else {
    O.form = null;
    O.v = 'po';
  }
  render();
}
function upSave(btn) {
  upKeep();
  var U = O.form.U,
    L0 = poLines(U),
    w = linkWait(U, L0),
    L = linkedOf(U, L0);
  if (w) return toast(w);
  if (!L.length || held('po')) return;
  btn.disabled = true;
  var ref = dcol('po').doc(),
    t = Date.now(),
    title = (U.title || '').trim() || U.file,
    b = db.batch();
  b.set(ref, {
    ch: U.ch || CH[0],
    title: title,
    vendor: (U.vendor || '').trim(),
    file: U.file,
    date: U.date || today(),
    eta: U.eta || '',
    memo: (U.memo || '').trim().slice(0, 300),
    phone: (U.meta && U.meta.phone) || '',
    email: (U.meta && U.meta.email) || '',
    lines: L,
    st: 'open',
    by: S.u.uid,
    at: t,
  });
  /* 고른 요청: 이 발주서와 겹치는 줄만 '발주됨(po)' 표시 · 모든 줄이 발주됐을 때만 요청이 '발주 완료'
     (겹치는 줄이 하나도 없는데 직접 고른 요청이면 요청 전체를 이 발주서로 봐요) */
  var hit = hitter(U.vendor, L),
    nAll = 0,
    nPart = 0;
  (U.reqs || []).forEach(function (id) {
    var r = (O.req || []).filter((x) => x.id === id)[0];
    if (!r || r.st === 'ordered' || r.st === 'rejected') return;
    var any = (r.lines || []).some((l) => !l.po && hit(l)),
      lines = (r.lines || []).map((l) => (!l.po && (!any || hit(l)) ? Object.assign({}, l, { po: ref.id }) : l)),
      done = lines.every((l) => l.po),
      o = { lines: lines };
    if (done) {
      nAll++;
      Object.assign(o, {
        st: 'ordered',
        poId: ref.id,
        poTitle: title,
        ordMemo: (U.memo || '').trim().slice(0, 300),
        ordBy: S.u.uid,
        ordAt: t,
      });
    } else nPart++;
    if (!r.chkBy) {
      o.chkBy = S.u.uid;
      o.chkAt = t;
    }
    b.update(dcol('oreq').doc(id), o);
  });
  hold('po', b.commit()).then(
    function () {
      toast(
        '발주서를 올렸어요 · ' +
          title +
          (nAll ? ' · 요청 ' + nAll + '건 발주 완료' : '') +
          (nPart ? ' · ' + nPart + '건은 일부만 (나머지 상품은 요청에 남아요)' : ''),
      );
      upNext();
    },
    function (e) {
      btn.disabled = false;
      fail(e);
    },
  );
}

export { poLines, upFormHTML, upKeep, pickFiles, upNext, upSave, upSum, readFiles };
