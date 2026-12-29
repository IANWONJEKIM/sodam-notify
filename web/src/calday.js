/* 📅 캘린더 날짜 상세 (cal.js 에서 나눔) — PC 오른쪽 칸 · 휴대폰 한 화면 */
import { on as featOn } from './feat.js';
import { esc, today, md } from './util.js';
import { pjSpan } from './ui/pjviews.js';
import { isAdmin, narrow, chan, sname } from './state.js';
import { ic } from './ui/icons.js';
import {
  C,
  vis,
  isMe,
  pjOn,
  pjCol,
  evsOn,
  hm24,
  workers,
  offsOn,
  halfOf,
  mineOn,
  gcOn,
  HOL,
  crewById,
  halfLbl,
  brkOf,
  longDay,
  lvTag,
  PART,
  ALARMS,
} from './calcore.js';
import { tyTag, GL } from './calgrid.js';
import { stOf } from './taskcore.js';

/* ── 날짜 상세 (PC 오른쪽 칸 · 휴대폰 한 화면): 보기만 · 고치는 건 '관리'에서 ── */
function calDayHTML() {
  var k = C.sel,
    adm = isAdmin(),
    w = workers(k),
    offs = offsOn(k),
    br = brkOf(k);
  var h =
    '<div class="top"><button class="back" data-act="calclose" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>' +
    longDay(k) +
    (HOL[k] ? ' <small>' + HOL[k] + '</small>' : '') +
    '</h2><button class="btn sm ghost" data-act="calclose" style="' +
    (narrow() ? 'display:none' : '') +
    '">닫기</button></div><div class="page cdp">';
  /* 매장 일정 */
  var evs = evsOn(k);
  if (evs.length)
    h +=
      '<section><p class="lbl">매장 일정</p>' +
      evs
        .map(function (e) {
          return (
            '<div class="evc"><b>' +
            esc(e.title) +
            '</b><span class="small muted">' +
            (e.e && e.e !== e.s ? md(e.s) + ' ~ ' + md(e.e) : '') +
            (e.t1 ? ' ' + hm24(e.t1) + (e.t2 ? ' ~ ' + hm24(e.t2) : '') : '') +
            '</span>' +
            (e.memo ? '<p>' + esc(e.memo) + '</p>' : '') +
            '</div>'
          );
        })
        .join('') +
      '</section>';
  /* 근무 · 휴게조 (A/B/C 가로) */
  h += '<section><p class="lbl">근무 ' + w.length + '명</p>';
  if (!w.length) h += '<p class="small muted">근무 배치가 없어요</p>';
  else {
    var nm = function (x) {
      return (
        '<span class="pn' +
        (isMe(x.id) ? ' cme' : '') +
        '">' +
        esc((x.c && x.c.name) || '?') +
        tyTag(x.c, x.t) +
        '</span>'
      );
    };
    if (!featOn('brk')) h += '<div class="brkbox brkone"><div class="brkl">' + w.map(nm).join('') + '</div></div>';
    else if (w.length) {
      h += '<div class="brkgrid">';
      [1, 2, 3].forEach(function (g) {
        var L = br.w.filter((x) => br.m[x.id] === g);
        h +=
          '<div class="brkbox"><b>' +
          GL[g] +
          '</b><div class="brkl col">' +
          (L.length ? L.map(nm).join('') : '<span class="small muted">—</span>') +
          '</div></div>';
      });
      h += '</div>';
    }
  }
  h += '</section>';
  /* 휴무: 달력 칸엔 내 것만, 날짜 상세엔 그날 휴무 인원 전부 + 메모 (원제님 2026-12-08) */
  var myo = offs.filter((o) => isMe(o.crew))[0];
  var oth = offs
    .filter((o) => !isMe(o.crew))
    .sort(
      (p, q) =>
        (p.st === q.st ? 0 : p.st === 'ok' ? -1 : 1) || String(p.name || '').localeCompare(String(q.name || ''), 'ko'),
    );
  /* 휴무·오전 반차·오후 반차·Early Off 를 카드로 나눠요 (휴게조 A/B/C 처럼 · 원제님 2026-12-14) */
  if (myo || oth.length) {
    var all = (myo ? [myo] : []).concat(oth);
    /* '휴무 n명'은 반차·Early Off 까지 세서 헷갈려 뺐어요 (원제님 2026-12-14) */
    h += '<section><div class="brkgrid g2">';
    [
      ['', '휴무'],
      ['am', PART.am],
      ['pm', PART.pm],
      ['early', PART.early],
    ].forEach(function (g) {
      var L = all.filter((o) => halfOf(o) === g[0]);
      h +=
        '<div class="brkbox' +
        (L.length ? '' : ' none') +
        '"><b>' +
        g[1] +
        (L.length ? ' <span class="muted small">' + L.length + '</span>' : '') +
        '</b><div class="brkl col">' +
        (L.length
          ? L.map(function (o) {
              var c = crewById(o.crew),
                mine = isMe(o.crew);
              return (
                '<span class="pn offp' +
                (mine ? ' cme' : '') +
                '">' +
                esc((c && c.name) || o.name || '?') +
                lvTag(o) +
                (o.st === 'ok' ? '' : ' <small class="half">대기</small>') +
                '</span>'
              );
            }).join('')
          : '<span class="small muted">—</span>') +
        '</div></div>';
    });
    h += '</div>';
    if (myo)
      h +=
        '<div class="offr"><b>내 ' +
        (halfLbl(myo) || '휴무') +
        '</b>' +
        lvTag(myo) +
        '<span class="st st-' +
        (myo.st === 'ok' ? 'done' : 'fb') +
        '">' +
        (myo.st === 'ok' ? '승인' : '승인 대기') +
        '</span><span class="sp"></span>' +
        (myo.st === 'wait' || k >= today()
          ? '<button class="btn sm ghost" data-act="offdel" data-v="' + esc(myo.id) + '">신청 취소</button>'
          : '') +
        '</div>';
    h += '</section>';
  }
  /* 내 일정 */
  var mine = mineOn(k);
  h += '<section><p class="lbl">내 일정 <span class="muted">(나만 보여요)</span></p>';
  mine.forEach(function (e) {
    h +=
      '<div class="myev"><span>' +
      (e.e ? '<b>' + md(e.s) + '~' + md(e.e) + '</b> ' : '') +
      (e.t1 && e.s === k ? '<b>' + hm24(e.t1) + '</b> ' : '') +
      esc(e.title) +
      (e.rem ? ' <small class="muted">🔔' + alarmLabel(e.rem) + '</small>' : '') +
      '</span><button class="btn sm ghost" data-act="mydel" data-v="' +
      esc(e.id) +
      '">삭제</button></div>';
  });
  h +=
    '<button class="btn sm ghost" data-act="caladd" data-v="' +
    k +
    '">' +
    ic('plus') +
    ' 이날 일정 추가</button></section>';
  /* 프로젝트 업무 (보기 체크 '프로젝트'가 켜져 있을 때 · 범위도 같게) */
  var VV = vis(),
    pl = VV.pj ? pjOn(k, VV) : [];
  if (pl.length)
    h +=
      '<section><p class="lbl">프로젝트 업무 <span class="muted">(' +
      (VV.pjAll ? '참여한 프로젝트 전체' : '내 담당') +
      ')</span></p>' +
      pl
        .map(function (t) {
          var c = chan(t.cid),
            sp = pjSpan(t),
            st = stOf(t);
          return (
            '<button class="lkrow pjrow' +
            (st === 'done' ? ' pjd' : '') +
            '" data-act="gotask" data-v="' +
            esc(t.cid + '/' + t.id) +
            '"><i class="pjdot" style="background:' +
            pjCol(t.cid) +
            '"></i><span class="pjtx"><b>' +
            esc(t.title || '') +
            '</b><small class="muted">' +
            [
              c ? c.name : '',
              { req: '요청', prog: '진행', fb: '피드백', done: '완료', hold: '보류' }[st] || '',
              sp[0] === sp[1] ? md(sp[0]) : md(sp[0]) + ' ~ ' + md(sp[1]),
              (t.who || []).map(sname).join(', '),
            ]
              .filter(Boolean)
              .map(esc)
              .join(' · ') +
            '</small></span></button>'
          );
        })
        .join('') +
      '</section>';
  var gl = gcOn(k);
  if (gl.length) {
    h += '<section><p class="lbl">구글 캘린더 <span class="muted">(나만 보여요 · 구글에서 수정해요)</span></p>';
    gl.forEach(function (e) {
      h +=
        '<div class="myev gcev"><span>' +
        (e.t1 && e.s === k
          ? '<b>' + hm24(e.t1) + (e.t2 ? '~' + hm24(e.t2) : '') + '</b> '
          : e.e
            ? '<b>' + md(e.s) + '~' + md(e.e) + '</b> '
            : '') +
        esc(e.title) +
        '</span></div>';
    });
    h += '</section>';
  }
  if (adm)
    h += '<button class="btn sm ghost" data-act="admday" data-v="' + k + '">이날 근무·휴게조 수정 (관리)</button>';
  return h + '</div>';
}

function alarmLabel(m) {
  var a = ALARMS.filter((x) => x[0] === +m)[0];
  return a ? a[1] : m + '분 전';
}

export { calDayHTML };
