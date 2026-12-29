/* 🗂 연차 · 연차·월차 관리 · 직원 카드·내 정보 (검수 3단계 2026-12-20, peopletab.js 에서 나눔) */
import { listen } from './listen.js';
import { S, sname, roleOfEmail } from './state.js';
import { esc, dk, pk, today, md, msOf, ddiff } from './util.js';
import { dref, dcol } from './store.js';
import { ic } from './ui/icons.js';
import { DEF, lvOn, lvBal, lvType } from '../../functions/leaverules.js';
import { P, staffList, CTYPE, stopDetail, snap, soon, noop, hrAdm, DOCK } from './ppcore.js';
import { on } from './feat.js';
/* ── 근태: 출퇴근 버튼 · 이번 달 기록 · 지각(기준보다 늦게)·연장(기준보다 30분 넘게) ── */
/* ── 연차: 입사일로 법정 연차(1년 미만 = 다 채운 달마다 1일, 최대 11 · 1년 이상 = 15일 + 2년마다 1일, 최대 25)
   쓴 날 = 이번 연차 기간(입사 기념일부터)의 승인된 휴무(종일 1 · 반차 0.5) · 관리자 조정 al 더함 ── */
function leaveOf(email) {
  var c = (P.hr || {})[email] || {};
  if (!c.hire) return null;
  var t = today(),
    h = pk(c.hire),
    now = pk(t),
    months =
      (now.getFullYear() - h.getFullYear()) * 12 +
      now.getMonth() -
      h.getMonth() -
      (now.getDate() < h.getDate() ? 1 : 0),
    yrs = Math.floor(months / 12),
    from,
    give;
  if (months < 0) return null;
  if (yrs < 1) {
    from = c.hire;
    give = Math.min(11, months);
  } else {
    var a = new Date(h);
    a.setFullYear(h.getFullYear() + yrs);
    from = dk(a);
    give = Math.min(25, 15 + Math.floor((yrs - 1) / 2));
  }
  /* 이번 기간(다음 기념일 전날까지)에 승인된 휴무 · 앞으로 쉴 날도 미리 빼요 */
  var nx = pk(from);
  nx.setFullYear(nx.getFullYear() + 1);
  var until = dk(nx);
  var used = (P.offs || [])
    .filter((o) => o.email === email && o.st === 'ok' && o.date >= from && o.date < until)
    .filter((o) => o.kind !== 'early') /* Early Off 는 연차에서 안 뺌 */
    .reduce((s, o) => s + (o.kind === 'am' || o.kind === 'pm' ? 0.5 : 1), 0);
  var adj = +c.al || 0;
  return { from: from, give: give, adj: adj, used: used, left: give + adj - used, yrs: yrs, months: months };
}
/* 연차·월차 관리가 켜진 사람은 새 계산 하나로 (원제님 2026-12-14) */
function lvArgsP(email) {
  var h = (P.hr || {})[email] || {};
  return { cfg: P.lvc || {}, lv: h.lv || {}, hire: h.hire || '' };
}
function lvBox(email) {
  var a = lvArgsP(email),
    b = lvBal(a.cfg, a.lv, a.hire, P.offs, email, today());
  return { b: b, t: lvType(a.cfg, a.lv) };
}
/* 남은 날 한 줄: '연차 13/15' · '12월 월차 1/1' */
function lvShort(x, full) {
  var b = x.b;
  return x.t === 'mon'
    ? +b.mon.ym.slice(5) + '월 월차 ' + (full ? '<b>' + b.mon.left + '</b>/' + b.mon.q : b.mon.left)
    : '연차 ' + (full ? '<b>' + b.ann.left + '</b>/' + b.ann.q : b.ann.left);
}
function leaveHTML(email, adm) {
  var la = lvArgsP(email);
  if (lvOn(la.cfg, la.lv)) {
    var x = lvBox(email),
      b = x.b;
    if (x.t === 'mon')
      return (
        '<div class="ppleave"><div><b>' +
        b.mon.left +
        '일</b><span class="small muted">' +
        +b.mon.ym.slice(5) +
        '월 월차 남음</span></div><div><b>' +
        b.mon.q +
        '</b><span class="small muted">이번 달 월차</span></div><div><b>' +
        b.mon.u +
        '</b><span class="small muted">사용한 월차</span></div></div><p class="small muted" style="margin:0">달이 바뀌면 새로 생겨요(미사용분은 이월되지 않아요) · 휴무 신청 때 월차로 선택한 날(승인 대기 포함, 반차 0.5일)을 빼요' +
        (adm ? ' · 개수는 관리자 탭 → 연차·월차에서' : '') +
        '</p>'
      );
    return (
      '<div class="ppleave"><div><b>' +
      b.ann.left +
      '일</b><span class="small muted">' +
      b.ann.y +
      '년 연차 남음</span></div><div><b>' +
      b.ann.q +
      '</b><span class="small muted">올해 연차</span></div><div><b>' +
      b.ann.u +
      '</b><span class="small muted">사용한 연차</span></div>' +
      '</div><p class="small muted" style="margin:0">1월 1일부터 · 휴무 신청 때 연차로 선택한 날(승인 대기 포함, 반차 0.5일)을 빼요' +
      (adm ? ' · 개수는 관리자 탭 → 연차·월차에서' : '') +
      '</p>'
    );
  }
  var L = leaveOf(email);
  if (!L) return '<p class="small muted">입사일을 넣으면 연차가 계산돼요.</p>';
  return (
    '<div class="ppleave"><div><b>' +
    L.left +
    '일</b><span class="small muted">남음</span></div><div><b>' +
    L.give +
    '</b><span class="small muted">' +
    (L.yrs < 1 ? '발생일 (' + L.months + '개월)' : '올해 발생일수') +
    '</span></div><div><b>' +
    L.used +
    '</b><span class="small muted">사용일</span></div>' +
    (L.adj ? '<div><b>' + (L.adj > 0 ? '+' : '') + L.adj + '</b><span class="small muted">조정</span></div>' : '') +
    '</div><p class="small muted" style="margin:0">' +
    md(L.from) +
    '부터 · 승인된 휴무(앞으로 쉴 날 포함, 반차 0.5일)를 빼요' +
    (adm ? ' · 조정은 아래 입력란에서' : '') +
    '</p>'
  );
}

/* ── 연차·월차 관리 (관리자 탭 → 인력 관리, 원제님 2026-12-14) ──
   leave/cfg {on, ann, mon} · 사람별 hr/{email}.lv {no, ann, mon, adj{연도}} · 칸을 바꾸면 바로 저장 */
function leaveAdmHTML() {
  var c = P.lvc || {},
    y = today().slice(0, 4);
  var h =
    '<div class="card lvcard"><div class="row"><h3 style="margin:0">연차·월차 관리</h3><span class="sp"></span>' +
    '<button class="btn sm ' +
    (c.on ? '' : 'ghost') +
    '" data-act="pplvon" aria-pressed="' +
    !!c.on +
    '">' +
    (c.on ? '켜짐' : P.lvAsk ? '한 번 더 눌러 켜기' : '꺼짐') +
    '</button></div>' +
    '<p class="small muted" style="margin:0">직원마다 <b>연차</b> 또는 <b>월차</b> 하나로 관리해요. 켜면 휴무 신청 때 [연차(또는 월차) · 무급]을 선택해요. 잔여 일수가 부족하면 무급만 돼요. 연차 = 1월 1일 기준(입사한 해는 남은 달만큼) · 월차 = 달이 바뀌면 새로 생기고 안 사용일은 사라져요. 반차 0.5일, Early Off 는 안 빼요. 켜기 전에 쉰 날은 빼지 않아요 → 아래 \'조정\'으로 맞춰요.</p>' +
    '<div class="lvdef"><label>기본 방식 <select class="inp" data-lvc="t">' +
    ['ann', 'mon']
      .map(
        (t) =>
          '<option value="' +
          t +
          '"' +
          (lvType(c, {}) === t ? ' selected' : '') +
          '>' +
          (t === 'ann' ? '연차' : '월차') +
          '</option>',
      )
      .join('') +
    '</select></label><label>기본 연차 <input class="inp" type="number" min="0" max="60" step="0.5" data-lvc="ann" value="' +
    (c.ann === undefined ? DEF.ann : c.ann) +
    '"> 일/년</label><label>기본 월차 <input class="inp" type="number" min="0" max="10" step="0.5" data-lvc="mon" value="' +
    (c.mon === undefined ? DEF.mon : c.mon) +
    '"> 일/달</label></div></div>';
  h +=
    '<div class="card lvcard"><h3 style="margin:0">직원별 · ' +
    y +
    '년</h3><p class="small muted" style="margin:0">비워 두면 기본값 · 조정 = 연차는 올해, 월차는 이번 달에 더하거나 빼요(예: 이미 쓴 3일 → -3)</p>';
  staffList().forEach(function (e) {
    var hr = (P.hr || {})[e] || {},
      lv = hr.lv || {},
      x = lvBox(e),
      off = !!lv.no,
      adjK = x.t === 'ann' ? y : today().slice(0, 7);
    h +=
      '<div class="lvrow' +
      (off ? ' lvoff' : '') +
      '"><div class="lvname"><b>' +
      esc(sname(e)) +
      '</b>' +
      (hr.hire ? '<span class="small muted">' + esc(hr.hire) + ' 입사</span>' : '') +
      '</div><label class="lvck"><input type="checkbox" data-lv="no" data-email="' +
      esc(e) +
      '"' +
      (off ? '' : ' checked') +
      '> 관리</label>' +
      (off
        ? '<span class="small muted">관리 안 함 (휴무 신청에서 선택하지 않아요)</span>'
        : '<select class="inp lvt-sel" data-lv="t" data-email="' +
          esc(e) +
          '" aria-label="방식">' +
          ['ann', 'mon']
            .map(
              (t) =>
                '<option value="' +
                t +
                '"' +
                (x.t === t ? ' selected' : '') +
                '>' +
                (t === 'ann' ? '연차' : '월차') +
                '</option>',
            )
            .join('') +
          '</select><label>' +
          (x.t === 'ann' ? '일/년' : '일/달') +
          ' <input class="inp" type="number" min="0" max="' +
          (x.t === 'ann' ? 60 : 10) +
          '" step="0.5" data-lv="' +
          x.t +
          '" data-email="' +
          esc(e) +
          '" placeholder="' +
          (c[x.t] === undefined ? DEF[x.t] : c[x.t]) +
          '" value="' +
          (lv[x.t] === undefined || lv[x.t] === null ? '' : lv[x.t]) +
          '"></label><label>조정 <input class="inp" type="number" min="-60" max="60" step="0.5" data-lv="adj" data-k="' +
          adjK +
          '" data-email="' +
          esc(e) +
          '" placeholder="0" value="' +
          ((lv.adj && lv.adj[adjK]) || '') +
          '"></label><span class="lvleft">' +
          lvShort(x, true) +
          '</span>') +
      '</div>';
  });
  return h + '</div>';
}

/* ── 직원 카드 (관리자) · 내 정보 (직원) ── */
function cardListHTML() {
  var t = today(),
    h = '<div class="pplist">';
  staffList().forEach(function (e) {
    var c = (P.hr || {})[e] || {},
      warn = [];
    if (c.cto && c.cto >= t && ddiff(c.cto) <= 30) warn.push('계약 D-' + ddiff(c.cto));
    if (c.cto && c.cto < t) warn.push('계약 종료됨');
    if (c.hcExp && ddiff(c.hcExp) <= 30) warn.push(c.hcExp < t ? '보건증 만료' : '보건증 D-' + ddiff(c.hcExp));
    var L = leaveOf(e),
      cl = (P.cl || {})[e],
      clOpen = cl && (cl.on || []).filter((x) => !x.done).length;
    h +=
      '<button class="pprow2" data-act="ppwho" data-v="' +
      esc(e) +
      '"><b>' +
      esc(sname(e)) +
      '</b><span class="small muted">' +
      esc(roleOfEmail(e)) +
      (c.ctype ? ' · ' + CTYPE[c.ctype] : '') +
      (c.hire ? ' · ' + c.hire.slice(2).replace(/-/g, '.') + ' 입사' : '') +
      '</span><span class="sp"></span>' +
      warn.map((w) => '<b class="pill warn">' + w + '</b>').join('') +
      (clOpen && on('cl') ? '<b class="pill info">입사 할 일 ' + clOpen + '</b>' : '') +
      (on('leave') && lvOn(lvArgsP(e).cfg, lvArgsP(e).lv)
        ? '<span class="small">' + lvShort(lvBox(e)) + '</span>'
        : L && on('leave')
          ? '<span class="small">연차 ' + L.left + '</span>'
          : '') +
      '</button>';
  });
  return h + '</div>';
}
function personListen(email) {
  if (P.pL === email) return;
  stopDetail();
  P.pL = email;
  P.pdocs = null;
  P.pmemo = '';
  listen(
    'ppd:docs',
    dcol('hr/' + email + '/docs'),
    function (s) {
      P.pdocs = snap(s).sort((a, b) => msOf(b.at) - msOf(a.at));
      soon();
    },
    noop,
  );
  if (hrAdm())
    listen(
      'ppd:hrx',
      dref('hrx/' + email),
      function (d) {
        P.pmemo = (d.data() || {}).memo || '';
        soon();
      },
      noop,
    );
}
function personHTML(email) {
  personListen(email);
  var adm = hrAdm(),
    c = (P.hr || {})[email] || {},
    em = c.emerg || {},
    dis = adm ? '' : ' disabled',
    h = '';
  if (adm)
    h +=
      '<div class="row"><button class="btn sm ghost" data-act="ppwho" data-v="">' +
      ic('back') +
      ' 모두</button><b>' +
      esc(sname(email)) +
      '</b><span class="small muted">' +
      esc(roleOfEmail(email)) +
      '</span></div>';
  if (on('card')) {
    h +=
      '<div class="card"><h3>직원 카드</h3><div class="ppform ppgrid">' +
      '<label>입사일 <input class="inp" type="date" id="hr-hire" value="' +
      esc(c.hire || '') +
      '"' +
      dis +
      '></label><label>계약 형태 <select class="inp" id="hr-ctype"' +
      dis +
      '><option value="">-</option>' +
      Object.keys(CTYPE)
        .map((k) => '<option value="' + k + '"' + (c.ctype === k ? ' selected' : '') + '>' + CTYPE[k] + '</option>')
        .join('') +
      '</select></label><label>계약 시작 <input class="inp" type="date" id="hr-cfrom" value="' +
      esc(c.cfrom || '') +
      '"' +
      dis +
      '></label><label>계약 종료 <input class="inp" type="date" id="hr-cto" value="' +
      esc(c.cto || '') +
      '"' +
      dis +
      '></label><label>근무 요일·시간 <input class="inp" id="hr-days" maxlength="60" value="' +
      esc(c.days || '') +
      '" placeholder="예) 화~토 11~20시"' +
      dis +
      '></label><label>보건증 만료 <input class="inp" type="date" id="hr-hc" value="' +
      esc(c.hcExp || '') +
      '"' +
      dis +
      '></label><label>생일 <input class="inp" type="date" id="hr-birth" value="' +
      esc(c.birth || '') +
      '"></label><label>비상 연락 (이름·관계) <input class="inp" id="hr-en" maxlength="30" value="' +
      esc([em.n, em.rel].filter(Boolean).join(' · ')) +
      '" placeholder="예) 김OO · 어머니"></label><label>비상 연락처 <input class="inp" id="hr-ep" maxlength="20" inputmode="tel" value="' +
      esc(em.p || '') +
      '"></label>' +
      (adm
        ? '<label>연차 조정 (일) <input class="inp" type="number" step="0.5" id="hr-al" value="' +
          esc(c.al || '') +
          '"></label>'
        : '') +
      '</div><div class="row"><span class="small muted">' +
      (adm ? '' : '생일·비상 연락만 직접 수정해요. 나머지는 관리자가 적어요.') +
      '</span><span class="sp"></span><button class="btn" data-act="pphrsave" data-v="' +
      esc(email) +
      '">저장</button></div></div>';
    if (on('leave')) h += '<div class="card"><h3>연차</h3>' + leaveHTML(email, adm) + '</div>';
    if (adm)
      h +=
        '<div class="card"><h3>🔒 관리자 메모 <small class="muted">(본인에게 안 보여요)</small></h3><textarea class="inp" id="hr-memo" rows="3" maxlength="2000">' +
        esc(P.pmemo || '') +
        '</textarea><div class="row"><span class="sp"></span><button class="btn sm" data-act="ppmemo" data-v="' +
        esc(email) +
        '">저장</button></div></div>';
    /* 서류함 */
    h += '<div class="card"><h3>서류함</h3>';
    var D = P.pdocs || [];
    if (!D.length) h += '<p class="small muted" style="margin:0">올린 서류가 없어요.</p>';
    D.forEach(function (d) {
      var ex = d.exp ? ddiff(d.exp) : null;
      h +=
        '<div class="ppdoc"><a href="' +
        esc(d.u) +
        '" target="_blank" rel="noopener">' +
        ic('file') +
        ' <b>' +
        esc(d.k) +
        '</b> <span class="small muted">' +
        esc(d.n) +
        '</span></a>' +
        (d.exp
          ? '<b class="pill' +
            (ex < 0 ? ' bad' : ex <= 30 ? ' warn' : '') +
            '">' +
            (ex < 0 ? '만료' : '~' + md(d.exp)) +
            '</b>'
          : '') +
        '<span class="sp"></span>' +
        (adm || d.by === S.u.uid
          ? '<button class="btn sm ghost" data-act="ppdocdel" data-v="' +
            esc(d.id) +
            '" aria-label="삭제">' +
            ic('trash') +
            '</button>'
          : '') +
        '</div>';
    });
    h +=
      '<div class="row ppdocadd"><select class="inp" id="dc-k" aria-label="서류 종류">' +
      DOCK.map((k) => '<option>' + k + '</option>').join('') +
      '</select><input class="inp" type="date" id="dc-exp" aria-label="만료일 (선택)" title="만료일 (선택)"><label class="btn sm">' +
      ic('clip') +
      ' 파일 올리기<input type="file" id="dc-file" data-email="' +
      esc(email) +
      '" accept="image/*,application/pdf" hidden></label></div><p class="small muted" style="margin:0">본인과 관리자만 봐요 · 10MB 아래 · 만료일을 넣으면 30일 전부터 표시</p></div>';
  }
  if (on('cl')) h += clHTML(email);
  return h;
}
/* 입사·퇴사 체크리스트: 관리자가 양식으로 시작 · 직원은 입사 체크리스트만 체크 */
function clHTML(email) {
  var adm = hrAdm(),
    c = (P.cl || {})[email] || {},
    h = '<div class="card"><h3>입사·퇴사 체크리스트</h3>';
  [
    ['on', '입사'],
    ['off', '퇴사'],
  ].forEach(function (x) {
    var L = c[x[0]] || [];
    if (!L.length) {
      if (adm)
        h +=
          '<button class="btn sm ghost" data-act="ppclstart" data-v="' +
          esc(email + '|' + x[0]) +
          '">' +
          ic('plus') +
          ' ' +
          x[1] +
          ' 체크리스트 시작</button> ';
      return;
    }
    if (x[0] === 'off' && !adm) return;
    var done = L.filter((t) => t.done).length;
    h += '<p class="lbl">' + x[1] + ' ' + done + '/' + L.length + '</p>';
    L.forEach(function (t, i) {
      var can = adm || x[0] === 'on';
      h +=
        '<label class="ppli row"><input type="checkbox" data-act="ppclck" data-v="' +
        esc(email + '|' + x[0] + '|' + i) +
        '"' +
        (t.done ? ' checked' : '') +
        (can ? '' : ' disabled') +
        '> <span' +
        (t.done ? ' class="muted" style="text-decoration:line-through"' : '') +
        '>' +
        esc(t.t) +
        '</span></label>';
    });
  });
  if (!adm && !(c.on || []).length) h += '<p class="small muted" style="margin:0">아직 없어요.</p>';
  return h + '</div>';
}

export { personHTML, cardListHTML, leaveAdmHTML };
