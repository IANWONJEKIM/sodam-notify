/* 🕙 근태 관리자 화면 (att.js 에서 나눔) — 오늘 현황 · 수정 요청 · 근무표 · 설정 · 엑셀 */
import { S, sname, narrow } from './state.js';
import {
  A,
  crewOf,
  dayA,
  offOf,
  planFor,
  attOn,
  hmOf,
  planTxt,
  dayOf,
  ymNow,
  weekDays,
  minsOf,
  rowsOf,
  ymBar,
  rowHTML,
  ac,
} from './attcore.js';
import { today, esc, md, msOf, addD, mdS, mEnd, WD } from './util.js';
import { onDayOf } from '../../functions/calrules.js';
import { judge, kstMin, dayMark, DEF } from '../../functions/attrules.js';
import { HOLI } from '../../functions/holidays.js';
import { ic } from './ui/icons.js';

function staffEmails() {
  var seen = {},
    L = [];
  (A.crew || []).forEach(function (c) {
    var e = String(c.email || '').toLowerCase();
    if (!e || c.gone || seen[e]) return;
    if (S.staff && S.staff[e] && S.staff[e].active === false) return;
    seen[e] = 1;
    L.push(e);
  });
  (A.att || []).forEach(function (a) {
    if (!seen[a.email] && S.staff && S.staff[a.email] && S.staff[a.email].active !== false) {
      seen[a.email] = 1;
      L.push(a.email);
    }
  });
  return L.sort((a, b) => sname(a).localeCompare(sname(b), 'ko'));
}
/* 관리자: 오늘 근무 현황 */
var TS = [
  ['in', '출근', 'ok'],
  ['late', '지각', 'warn'],
  ['miss', '미출근', 'bad'],
  ['wait', '출근 전', ''],
  ['out', '퇴근', ''],
  ['off', '휴무', ''],
];
function todayList(c0) {
  var t = today(),
    now = kstMin(Date.now()),
    L = [];
  staffEmails().forEach(function (e) {
    var c = crewOf(e),
      a = attOn(e, t),
      off = c ? offOf(c, t) : null,
      p = planFor(e, t, c0);
    if (off && !off.kind && c && onDayOf(c, (dayA(t).a || {})[c.id], t)) return L.push({ e: e, s: 'off' });
    if (!p && !a) return;
    var s;
    if (a && a.out) s = 'out';
    else if (a && a.in) s = judge(a, p, c0.grace).late ? 'late' : 'in';
    else {
      var f = p && p.from ? p.from.split(':') : null;
      s = f && now <= +f[0] * 60 + +f[1] + c0.grace ? 'wait' : 'miss';
    }
    L.push({ e: e, s: s, p: p, a: a });
  });
  return L;
}
function todayHTML(c0) {
  var L = todayList(c0),
    n = {};
  L.forEach((x) => (n[x.s] = (n[x.s] || 0) + 1));
  var f = A.tf || '',
    show = L.filter((x) => !f || x.s === f || (f === 'in' && x.s === 'late'));
  var h =
    '<div class="card att-today"><div class="row"><h3>오늘 근무 현황</h3><span class="sp"></span><span class="small muted">' +
    md(today()) +
    '</span></div><div class="att-chips">';
  TS.forEach(function (s) {
    var c = (n[s[0]] || 0) + (s[0] === 'in' ? n.late || 0 : 0);
    h +=
      '<button class="att-chip' +
      (f === s[0] ? ' on' : '') +
      '" data-act="ppattf" data-v="' +
      (f === s[0] ? '' : s[0]) +
      '"><b class="' +
      s[2] +
      '">' +
      c +
      '</b><span>' +
      s[1] +
      '</span></button>';
  });
  h += '</div>';
  if (!L.length) return h + '<p class="small muted">오늘 근무가 잡힌 사람이 없어요.</p></div>';
  h += '<div class="att-tl">';
  show.forEach(function (x) {
    var s = TS.filter((y) => y[0] === x.s)[0];
    h +=
      '<button class="att-tr" data-act="ppatwho" data-v="' +
      esc(x.e) +
      '"><b>' +
      esc(sname(x.e)) +
      '</b><span class="small muted">' +
      (x.p ? planTxt(x.p) : x.s === 'off' ? '' : '근무 외') +
      '</span><span class="sp"></span><span class="small">' +
      (x.a ? hmOf(msOf(x.a.in)) + (x.a.out ? '~' + hmOf(msOf(x.a.out)) : '') : '') +
      '</span><b class="pill ' +
      s[2] +
      '">' +
      s[1] +
      '</b></button>';
  });
  return h + '</div></div>';
}
function reqHTML() {
  var L = (A.fix || []).filter((f) => f.st === 'wait').sort((a, b) => (a.at || 0) - (b.at || 0));
  if (!L.length) return '';
  return (
    '<div class="card"><h3>수정 요청 <b class="pill info">' +
    L.length +
    '</b></h3>' +
    L.map(function (f) {
      return (
        '<div class="att-rq"><div><b>' +
        esc(sname(f.email)) +
        '</b> <span class="small">' +
        md(f.date) +
        (f.in ? ' · 출근 ' + esc(f.in) : '') +
        (f.out ? ' · 퇴근 ' + esc(f.out) : '') +
        '</span>' +
        (f.why ? '<div class="small muted">' + esc(f.why) + '</div>' : '') +
        '</div><span class="sp"></span><button class="btn sm ghost" data-act="ppatno" data-v="' +
        esc(f.id) +
        '">반려</button><button class="btn sm" data-act="ppatok" data-v="' +
        esc(f.id) +
        '">승인</button></div>'
      );
    }).join('') +
    '</div>'
  );
}
/* 🗓 직원별 근태 (원제님 2026-12-28, 출석부처럼): 직원 한 줄 · 날짜 한 칸 + 그달 합계 · PC 는 한 달, 휴대폰은 7일씩 */
var GM = {
  o: ['', '정상'],
  l: ['지', '지각'],
  e: ['조', '조퇴'],
  le: ['지조', '지각·조퇴'],
  m: ['!', '누락'],
  v: ['휴', '휴무'],
  n: ['', '근무 중'],
  f: ['', '근무 예정'],
  u: ['–', '기록 없음'],
};
function markOf(e, k, c0) {
  var c = crewOf(e, k),
    d = dayOf(e, k, c0),
    o = c ? offOf(c, k) : null;
  d.off = !!(o && !o.kind && onDayOf(c, (dayA(k).a || {})[c.id], k));
  var s = dayMark(d, k, today()),
    a = d.a;
  return {
    s: s,
    /* PC: 칸에 마우스를 올리면 시각까지 */
    tip:
      md(k) +
      (s ? ' ' + GM[s][1] : ' 근무 없음') +
      (a ? ' · ' + (hmOf(msOf(a.in)) || '--:--') + ' ~ ' + (hmOf(msOf(a.out)) || '--:--') : ''),
  };
}
function gridCard(c0) {
  var ym = ymNow(),
    t = today(),
    ph = narrow(),
    D = [],
    used = {},
    GF = [
      ['', '전체'],
      ['late', '지각'],
      ['early', '조퇴'],
      ['ms', '누락'],
    ];
  if (ph) D = weekDays();
  else for (var k = ym + '-01'; k <= mEnd(ym); k = addD(k, 1)) D.push(k);
  var P = staffEmails().map(function (e) {
    var R = rowsOf(e, ym, c0);
    return {
      e: e,
      days: R.filter((r) => r.a && r.a.in).length,
      min: R.reduce((x, r) => x + minsOf(r.a), 0),
      late: R.filter((r) => r.j.late).length,
      early: R.filter((r) => r.j.early).length,
      ms: R.filter((r) => r.m).length,
    };
  });
  var f = A.gf || '',
    show = P.filter((p) => !f || p[f]);
  var hd = function (k) {
    var w = new Date(k + 'T00:00:00').getDay();
    return {
      c: (k === t ? ' td' : '') + (w === 0 || HOLI[k] ? ' sun' : w === 6 ? ' sat' : ''),
      d: +k.slice(8),
      w: WD[w],
    };
  };
  var cell = function (p, k) {
    var m = markOf(p.e, k, c0);
    if (m.s) used[m.s] = 1;
    return (
      '<i class="ag' +
      (m.s ? ' g-' + m.s : '') +
      '" title="' +
      esc(m.tip) +
      '" aria-label="' +
      esc(m.tip) +
      '">' +
      (m.s ? GM[m.s][0] : '') +
      '</i>'
    );
  };
  var sum = function (p) {
    return '<span class="small muted">' + p.days + '일 · ' + Math.round(p.min / 60) + '시간' + '</span>';
  };
  var pl = function (p) {
    return (
      (p.late ? '<b class="pill warn">지각 ' + p.late + '</b>' : '') +
      (p.early ? '<b class="pill warn">조퇴 ' + p.early + '</b>' : '') +
      (p.ms ? '<b class="pill bad">누락 ' + p.ms + '</b>' : '')
    );
  };
  var h =
    '<div class="card att-g"><div class="row"><h3>직원별 근태</h3><span class="sp"></span>' +
    (ph
      ? '<div class="ppcyc"><button class="btn sm ghost" data-act="ppatwk" data-v="-7" aria-label="이전 7일">‹</button><b>' +
        mdS(D[0]) +
        ' ~ ' +
        mdS(D[6]) +
        '</b><button class="btn sm ghost" data-act="ppatwk" data-v="7" aria-label="다음 7일"' +
        (D[6] >= t ? ' disabled' : '') +
        '>›</button></div>'
      : ymBar()) +
    '</div><div class="row agf">' +
    GF.map(function (x) {
      return (
        '<button class="chip" data-act="ppatgf" data-v="' +
        x[0] +
        '" aria-pressed="' +
        (f === x[0]) +
        '">' +
        x[1] +
        ' ' +
        (x[0] ? P.filter((p) => p[x[0]]).length : P.length) +
        '명</button>'
      );
    }).join('') +
    (ph ? '<span class="small muted">합계는 ' + +ym.slice(5) + '월 기준</span>' : '') +
    '</div>';
  if (!show.length) h += '<p class="small muted">' + (P.length ? '해당하는 직원이 없어요.' : '직원이 없어요.') + '</p>';
  else if (ph)
    h += show
      .map(function (p) {
        return (
          '<button class="agp" data-act="ppatwho" data-v="' +
          esc(p.e) +
          '"><span class="agn"><b>' +
          esc(sname(p.e)) +
          '</b>' +
          sum(p) +
          '<span class="sp"></span>' +
          pl(p) +
          '</span><span class="agw">' +
          D.map(function (k) {
            var x = hd(k);
            return '<span class="' + x.c + '"><small>' + x.d + ' ' + x.w + '</small>' + cell(p, k) + '</span>';
          }).join('') +
          '</span></button>'
        );
      })
      .join('');
  else
    h +=
      '<div class="agx"><table class="agt"><thead><tr><th class="nm">직원</th>' +
      D.map(function (k) {
        var x = hd(k);
        return '<th class="' + x.c + '">' + x.d + '<small>' + x.w + '</small></th>';
      }).join('') +
      '<th class="s">' +
      +ym.slice(5) +
      '월 합계</th></tr></thead><tbody>' +
      show
        .map(function (p) {
          return (
            '<tr data-act="ppatwho" data-v="' +
            esc(p.e) +
            '"><td class="nm"><button data-act="ppatwho" data-v="' +
            esc(p.e) +
            '">' +
            esc(sname(p.e)) +
            '</button></td>' +
            D.map((k) => '<td' + (k === t ? ' class="td"' : '') + '>' + cell(p, k) + '</td>').join('') +
            '<td class="s">' +
            sum(p) +
            pl(p) +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table></div>';
  h +=
    '<div class="agl small muted">' +
    ['o', 'l', 'e', 'le', 'm', 'v', 'n', 'f', 'u']
      .filter((s) => used[s])
      .map((s) => '<span><i class="ag g-' + s + '">' + GM[s][0] + '</i>' + GM[s][1] + '</span>')
      .join('') +
    '</div>';
  return h + cfgLine(c0) + '</div>';
}
/* 기준 안내 + 엑셀 */
function cfgLine(c0) {
  return (
    '<div class="row"><span class="small muted">근무 종류 시간 기준 · 지각 유예 ' +
    c0.grace +
    '분' +
    (c0.from ? ' · 누락은 ' + md(c0.from) + '부터' : ' · 누락은 시작일을 정하면 세요') +
    (c0.geo.on ? ' · 📍 GPS 확인 켜짐' : '') +
    '</span><span class="sp"></span><button class="btn sm ghost" data-act="ppatcsv">' +
    ic('download') +
    ' 엑셀(CSV)</button></div>'
  );
}
function admHTML(c0) {
  var ym = ymNow();
  if (A.who) {
    var R = rowsOf(A.who, ym, c0);
    return (
      ymBar() +
      cfgLine(c0) +
      '<div class="row"><button class="btn sm ghost" data-act="ppatwho" data-v="">' +
      ic('back') +
      ' 모두</button><b>' +
      esc(sname(A.who)) +
      '</b></div><p class="small muted">시각을 수정하면 바로 저장돼요 · 누락된 날도 시각을 넣으면 기록이 생겨요.</p>' +
      (R.length
        ? R.map((r) => rowHTML(A.who, r, 'edit')).join('')
        : '<p class="small muted">이 달엔 근무·기록이 없어요.</p>')
    );
  }
  var miss = [];
  staffEmails().forEach(function (e) {
    rowsOf(e, ym, c0).forEach(function (r) {
      if (r.m) miss.push({ e: e, r: r });
    });
  });
  var mh = miss.length
    ? '<div class="card"><h3>출퇴근 누락 <b class="pill bad">' +
      miss.length +
      '</b></h3>' +
      miss
        .sort((a, b) => b.r.k.localeCompare(a.r.k))
        .slice(0, 30)
        .map(
          (x) =>
            '<button class="att-tr" data-act="ppatwho" data-v="' +
            esc(x.e) +
            '"><b>' +
            esc(sname(x.e)) +
            '</b><span class="small">' +
            md(x.r.k) +
            '</span><span class="sp"></span><b class="pill bad">' +
            (x.r.m === 'in' ? '출근 누락' : '퇴근 누락') +
            '</b></button>',
        )
        .join('') +
      '</div>'
    : '';
  /* 근무 명단에 Gmail 이 없으면 근태에서 빠지고 본인 화면엔 근무가 안 보여요 */
  var t = today(),
    no = A.crew.filter((c) => !String(c.email || '').trim() && !(c.gone && c.gone <= t) && !(c.ce && c.ce < t));
  var nh = no.length
    ? '<p class="small muted">Gmail이 연결되지 않은 근무자 ' +
      no.length +
      '명: ' +
      no.map((c) => esc(c.name)).join(', ') +
      ' · 근무 → 근무 명단에서 연결하면 근태에 표시돼요.</p>'
    : '';
  return todayHTML(c0) + nh + gridCard(c0) + reqHTML() + mh;
}
/* 관리자 탭 → OKR·HR 설정: 근태 칸 */
function attCfgHTML(pc) {
  var c0 = ac(pc),
    g = c0.geo,
    set = typeof g.lat === 'number';
  return (
    '<div class="card"><h3>근태 설정</h3><p class="small muted" style="margin:0">지각·조퇴는 사람마다 그날 근무 종류 시간으로 따져요. 근무 시간과 반차 시각은 관리자 탭 → 근무 → 근무 명단 → 근무 종류에서 바꿔요. 연장·야간은 표시하지 않아요.</p>' +
    '<label class="row small">지각 유예 <input class="inp" type="number" id="pa-grace" min="0" max="60" value="' +
    c0.grace +
    '" style="width:80px"> 분</label><label class="row small">누락 집계 시작일 <input class="inp" type="date" id="pa-from" value="' +
    esc(c0.from) +
    '"></label><p class="small muted" style="margin:0">이날부터 근무인데 출퇴근 기록이 없으면 누락으로 표시하고 다음 날 아침 본인에게 알려요. 비워 두면 누락을 세지 않아요.</p><h4 style="margin:6px 0 0">📍 GPS 출퇴근 확인</h4>' +
    '<div class="row"><span class="small">' +
    (g.on ? '<b class="pill ok">켜짐</b>' : '<b class="pill">꺼짐</b>') +
    '</span><span class="sp"></span><button class="btn sm' +
    (g.on ? ' ghost' : '') +
    '" data-act="ppatgeo">' +
    (g.on ? '끄기' : A.geoArm ? '한 번 더 누르면 켜져요' : '켜기') +
    '</button></div>' +
    '<div class="row"><span class="small">매장 위치 ' +
    (set
      ? '정해 둠 <span class="muted">(' + g.lat.toFixed(5) + ', ' + g.lng.toFixed(5) + ')</span>'
      : '<b>아직 안 정함</b>') +
    '</span><span class="sp"></span><button class="btn sm ghost" data-act="ppatgeohere"' +
    (A.hereBusy ? ' disabled' : '') +
    '>' +
    (A.hereBusy ? '위치 확인 중…' : '지금 위치를 매장으로') +
    '</button></div><label class="row small">반경 <input class="inp" type="number" id="pa-r" min="30" max="1000" step="10" value="' +
    (g.r || DEF.r) +
    '" style="width:90px"> m</label>' +
    '<p class="small muted" style="margin:0">켜면 매장 반경 안에서만 출근·퇴근이 기록돼요(처음 한 번 위치 확인 동의). 좌표는 저장하지 않고 거리만 남겨요. 실내에선 위치가 수십 m 튈 수 있어 100m 안팎을 권해요. 켜기 전에 서버 배포와 보안 규칙 게시가 끝나 있어야 해요.</p>' +
    '<div class="row"><span class="sp"></span><button class="btn" data-act="ppatcfgsave">저장</button></div></div>'
  );
}
function attCsv(pc) {
  var c0 = ac(pc),
    ym = ymNow(),
    rows = [['이름', '날짜', '근무', '출근', '퇴근', '근무(분)', '지각(분)', '조퇴(분)', '누락', '수정됨']];
  staffEmails().forEach(function (e) {
    rowsOf(e, ym, c0)
      .slice()
      .reverse()
      .forEach(function (r) {
        rows.push([
          sname(e),
          r.k,
          r.p ? planTxt(r.p) : '근무 외',
          hmOf(msOf(r.a && r.a.in)),
          hmOf(msOf(r.a && r.a.out)),
          Math.round(minsOf(r.a)),
          r.j.late || '',
          r.j.early || '',
          r.m === 'in' ? '출근' : r.m === 'out' ? '퇴근' : '',
          r.a && r.a.fix ? 'O' : '',
        ]);
      });
  });
  var csv = '﻿' + rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = '근태_' + ym + '.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export { admHTML, attCsv, attCfgHTML };
