/* 프로젝트 업무 보기 (원제님 2026-12-17, 플로우처럼) — 간트차트 · 월 캘린더 막대
   프로젝트 업무 탭 [목록 | 간트차트 | 캘린더] 과 홈 캘린더 '프로젝트' 가 같이 써요.
   막대 = 시작일~마감일 (한쪽만 있으면 그날 하루) · 같은 업무는 한 주 안에서 같은 줄 */
import { esc, addD, pk, today, WD, mdS } from '../util.js';
import { stOf } from '../taskcore.js';

/* 업무 기간 [시작, 끝] · 날짜가 하나도 없으면 null */
function pjSpan(t) {
  var s = t.start || t.due,
    e = t.due || t.start;
  if (!s) return null;
  return s > e ? [e, s] : [s, e];
}
function tkey(t) {
  return (t.cid || '') + '/' + t.id;
}
/* 그 주의 줄 나누기: onDay(k) = 그날 걸친 업무(정렬된) → 그날 줄 순서대로 [업무 | null] */
function laneRow(k, onDay) {
  var ws = addD(k, -pk(k).getDay()),
    we = addD(ws, 6),
    seen = {},
    W = [];
  for (var i = 0; i < 7; i++)
    onDay(addD(ws, i)).forEach(function (t) {
      if (!seen[tkey(t)]) {
        seen[tkey(t)] = 1;
        W.push(t);
      }
    });
  var ends = [],
    lane = {};
  W.forEach(function (t) {
    var sp = pjSpan(t),
      s = sp[0] < ws ? ws : sp[0],
      e = sp[1] > we ? we : sp[1],
      j = 0;
    while (ends[j] && ends[j] >= s) j++;
    ends[j] = e;
    lane[tkey(t)] = j;
  });
  var row = [];
  onDay(k).forEach(function (t) {
    row[lane[tkey(t)]] = t;
  });
  return Array.from(row, (t) => t || null); /* 빈 줄도 칸으로 (map 이 구멍을 건너뛰지 않게) */
}
/* 그날 걸친 업무 (시작일 → 이름 순) */
function onDayOf(L) {
  var M = {};
  return function (k) {
    if (M[k]) return M[k];
    return (M[k] = L.filter(function (t) {
      var sp = pjSpan(t);
      return sp && k >= sp[0] && k <= sp[1];
    }).sort(function (a, b) {
      var x = pjSpan(a)[0],
        y = pjSpan(b)[0];
      return x < y ? -1 : x > y ? 1 : (a.title || '').localeCompare(b.title || '');
    }));
  };
}
/* 달력 칸 하나의 막대들: o = {nw 휴대폰(글자 없는 얇은 막대), color(t) 색(없으면 상태 색), attr(t) 누를 때, max 줄 수} */
function barsHTML(k, onDay, o) {
  var P = onDay(k);
  if (!P.length) return '';
  var R = laneRow(k, onDay),
    max = o.max || 3,
    hid = P.length - R.slice(0, max).filter(Boolean).length,
    wd = pk(k).getDay(),
    nw = o.nw;
  return (
    R.slice(0, max)
      .map(function (t) {
        if (!t)
          return (
            '<span class="ce pjgap' + (nw ? ' pjthin' : '') + '">&nbsp;</span>'
          ); /* 빈 줄: 다른 날 막대와 높이 맞춤 */
        var sp = pjSpan(t),
          st = stOf(t),
          head = k === sp[0] || wd === 0 || k.slice(8) === '01',
          col = o.color ? o.color(t) : '';
        return (
          '<span class="ce pjb' +
          (col ? '' : ' st-' + st) +
          (nw ? ' pjthin' : '') +
          (k !== sp[0] && wd !== 0 ? ' pl' : '') +
          (k !== sp[1] && wd !== 6 ? ' pr' : '') +
          (st === 'done' ? ' pjd' : '') +
          '"' +
          (col ? ' style="background:' + col + '"' : '') +
          ' title="' +
          esc(t.title || '') +
          '"' +
          (o.attr ? o.attr(t) : '') +
          '>' +
          (nw ? '' : head ? esc(t.title || '') : '&nbsp;') +
          '</span>'
        );
      })
      .join('') + (hid > 0 ? '<span class="ce more">+' + hid + '</span>' : '')
  );
}

/* ── 간트차트: 왼쪽 업무 이름(고정) | 오른쪽 날짜 칸 막대(상태 색) · 오늘 세로선 · 휴대폰은 옆으로 밀어 보기 ── */
function ganttHTML(L, NO, o) {
  o = o || {};
  var D = L.filter(pjSpan),
    N = L.filter(function (t) {
      return !pjSpan(t);
    }),
    t0 = today();
  if (!L.length) return '';
  var from = t0,
    to = t0;
  D.forEach(function (t) {
    var sp = pjSpan(t);
    if (sp[0] < from) from = sp[0];
    if (sp[1] > to) to = sp[1];
  });
  from = addD(from, -3);
  to = addD(to, 7);
  var n = Math.round((pk(to) - pk(from)) / 864e5) + 1;
  if (n > 400) {
    /* 너무 길면 오늘 앞뒤로 (반년 넘게 걸친 업무는 칸 밖으로 잘려요) */
    from = addD(t0, -120);
    n = 400;
    to = addD(from, n - 1);
  }
  var W = o.nw ? 26 : 30,
    idx = function (k) {
      return Math.round((pk(k) - pk(from)) / 864e5);
    },
    days = [];
  for (var i = 0; i < n; i++) days.push(addD(from, i));
  var mon = '',
    dayh = '';
  days.forEach(function (k, i) {
    var d = pk(k),
      w = d.getDay();
    if (i === 0 || k.slice(8) === '01')
      mon += '<span class="gtm" style="left:' + i * W + 'px">' + (d.getMonth() + 1) + '월</span>';
    dayh +=
      '<span class="gtd' +
      (w === 0 ? ' sun' : w === 6 ? ' sat' : '') +
      (k === t0 ? ' now' : '') +
      '" style="width:' +
      W +
      'px"><b>' +
      d.getDate() +
      '</b><small>' +
      WD[w] +
      '</small></span>';
  });
  var tl = idx(t0) * W + W / 2,
    track = 'width:' + n * W + 'px;--gw:' + W + 'px';
  function row(t) {
    var sp = pjSpan(t),
      st = stOf(t),
      bar = '';
    if (sp) {
      var a = Math.max(0, idx(sp[0])),
        b = Math.min(n - 1, idx(sp[1]));
      bar =
        '<button class="gtb st-' +
        st +
        (st === 'done' ? ' pjd' : '') +
        '" style="left:' +
        (a * W + 2) +
        'px;width:' +
        ((b - a + 1) * W - 4) +
        'px" data-act="tkopen" data-id="' +
        esc(t.id) +
        '" title="' +
        esc((t.title || '') + ' · ' + mdS(sp[0]) + (sp[1] !== sp[0] ? ' ~ ' + mdS(sp[1]) : '')) +
        '"><span>' +
        esc(t.title || '') +
        '</span></button>';
    }
    return (
      '<div class="gtr' +
      (o.sel === t.id ? ' sel' : '') +
      '"><button class="gtn" data-act="tkopen" data-id="' +
      esc(t.id) +
      '"><small>#' +
      (NO[t.id] || '') +
      '</small><span>' +
      esc(t.title || '') +
      '</span></button><div class="gtt" style="' +
      track +
      '">' +
      (sp ? '' : '<span class="gtno">기간을 정하면 막대가 생겨요</span>') +
      bar +
      '</div></div>'
    );
  }
  return (
    '<div class="gt" data-k="' +
    esc(o.key || '') +
    '" data-x="' +
    Math.max(0, tl - 160) +
    '"><div class="gti" style="--gn:' +
    (o.nw ? 116 : 220) +
    'px"><div class="gtr gth"><div class="gtn gtc">업무</div><div class="gtt" style="' +
    track +
    '"><div class="gtms">' +
    mon +
    '</div><div class="gtds">' +
    dayh +
    '</div></div></div>' +
    D.map(row).join('') +
    N.map(row).join('') +
    '<i class="gtnow" style="left:calc(var(--gn) + ' +
    tl +
    'px)"></i></div></div>'
  );
}

/* ── 프로젝트 월 캘린더: 업무 막대(상태 색) · 날짜를 누르면 아래(휴대폰)·옆 목록에 그날 업무 ── */
function pjMonthHTML(L, ym, sel, nw) {
  var onDay = onDayOf(L),
    first = pk(ym + '-01'),
    start = addD(ym + '-01', -first.getDay()),
    t = today(),
    h = '<div class="mgrid pjm" data-ym="' + ym + '">';
  WD.forEach(function (w, i) {
    h += '<div class="mwd' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') + '">' + w + '</div>';
  });
  for (var i = 0; i < 42; i++) {
    var k = addD(start, i),
      d = pk(k),
      out = k.slice(0, 7) !== ym;
    if (i >= 35 && out && d.getDay() === 0) break;
    h +=
      '<div class="mc' +
      (out ? ' out' : '') +
      (k === t ? ' today' : '') +
      (k === sel ? ' sel' : '') +
      (d.getDay() === 0 ? ' sun' : d.getDay() === 6 ? ' sat' : '') +
      '" role="button" tabindex="0" data-act="pjday" data-v="' +
      k +
      '"><span class="mn"><b>' +
      d.getDate() +
      '</b></span>' +
      barsHTML(k, onDay, {
        nw: nw,
        attr: nw
          ? null
          : function (x) {
              return ' data-act="tkopen" data-id="' + esc(x.id) + '"';
            },
      }) +
      '</div>';
  }
  return h + '</div>';
}

export { pjSpan, onDayOf, barsHTML, ganttHTML, pjMonthHTML };
