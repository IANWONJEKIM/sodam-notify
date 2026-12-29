/* 📅 달력 칸 그리기 공용 (검수 3단계 2026-12-20, cal.js 에서 나눔): 달 이동 막대 · 날짜 칸 · 휴게조 이름 · 근무 종류 표시 · 매장 일정 양식 — 캘린더(cal.js)와 근무 관리(work.js)가 같이 써요 */
import { esc, pk, today, WD, addD } from './util.js';
import { barsHTML } from './ui/pjviews.js';
import { narrow } from './state.js';
import { ic } from './ui/icons.js';
import { rkOf } from '../../functions/calrules.js';
import { typeOf } from '../../functions/attrules.js';
import {
  C,
  myCrew,
  isMe,
  pjOn,
  pjCol,
  evsOn,
  hm24,
  workers,
  RKC,
  given,
  offsOn,
  halfLbl,
  crewById,
  halfOf,
  mineOn,
  gcOn,
  HOL,
  types,
} from './calcore.js';
var GL = ['', 'A', 'B', 'C']; /* 휴게조 이름 (저장은 1·2·3) */
function navHTML() {
  return (
    '<div class="calnav"><button class="ib" data-act="calym" data-v="-1" aria-label="지난달">' +
    ic('back') +
    '</button><b>' +
    C.ym.replace('-', '년 ') +
    '월</b><button class="ib" data-act="calym" data-v="1" aria-label="다음 달">' +
    ic('chev') +
    '</button><button class="chip" data-act="caltoday">오늘</button></div>'
  );
}
var FOLD = 12; /* 하루 근무자가 이보다 많으면 이름을 접어요 */
/* 근무자 이름표 (캘린더·근무 배치 공용) · pick = 이 사람만 진하게 */
function tagsHTML(w, pick) {
  return (
    '<span class="ce sh shl">' +
    w
      .map(function (x) {
        return (
          '<i class="' +
          RKC[rkOf(x.c)] +
          (isMe(x.id) ? ' cme' : '') +
          (pick && pick !== x.id ? ' dim' : '') +
          '">' +
          esc(given(x.c)) +
          '</i>'
        );
      })
      .join('') +
    '</span>'
  );
}
/* 그날 휴무·반차·Early Off (원제님 2026-12-24: 겹치지 않게 보고 신청) · 나도 동료도 똑같이 이름과 종류(나 = 연두색, 맨 위), 메모·연차 구분은 안 보여요 */
function offNames(k, others) {
  return offsOn(k)
    .filter(function (o) {
      var c = crewById(o.crew);
      return !(c && c.gone && c.gone <= k) && !(others && isMe(o.crew));
    })
    .sort((a, b) => isMe(b.crew) - isMe(a.crew))
    .map(function (o) {
      return (
        '<span class="ce off ofo' +
        (o.st === 'wait' ? ' wait' : '') +
        (isMe(o.crew) ? ' ofm' : '') +
        '"><b>' +
        esc(given(crewById(o.crew) || o)) +
        '</b> ' +
        (halfLbl(o) || '휴무') +
        '</span>'
      );
    })
    .join('');
}
function cellBits(k, V) {
  var b = [],
    me = myCrew();
  if (V.pj) {
    b.push(
      barsHTML(
        k,
        function (x) {
          return pjOn(x, V);
        },
        {
          nw: narrow(),
          color: function (t) {
            return pjCol(t.cid);
          },
        },
      ),
    );
  }
  if (V.ev)
    evsOn(k)
      .slice(0, 2)
      .forEach(function (e) {
        b.push('<span class="ce ev">' + (e.t1 && e.s === k ? hm24(e.t1) + ' ' : '') + esc(e.title) + '</span>');
      });
  if (V.shift) {
    var w = workers(k);
    if (w.length) {
      var mine = w.some((x) => isMe(x.id));
      var cnt = '<span class="ce sh shn' + (mine ? ' cme' : '') + '">근무 ' + w.length + '</span>';
      /* 사람이 많은 날은 이름 대신 '근무 14명' (누르면 이름 · 원제님 2026-12-24) · 골라 보는 사람은 이름도 */
      var many = w.length > FOLD;
      if (many) {
        b.push('<span class="ce sh shc' + (mine ? ' cme' : '') + '">근무 ' + w.length + '명</span>');
        w = C.pick ? w.filter((x) => x.id === C.pick) : [];
      }
      if (w.length) b.push((w.length > 1 || !many ? cnt : '') + tagsHTML(w, C.pick));
    }
  }
  /* 내 휴무는 늘 보여요 */
  var myo = me && offsOn(k).filter((x) => isMe(x.crew))[0];
  /* '민아 휴무' · '민아 오후 반차' · '민아 Early Off day' (원제님 2026-12-14, 예전엔 모두 '내 휴무') */
  if (myo)
    b.push(
      '<span class="ce off cme">' +
        esc(given(me)) +
        ' ' +
        ({ am: '오전 반차', pm: '오후 반차', early: 'Early Off day' }[halfOf(myo)] || '휴무') +
        (myo.st === 'wait' ? ' (대기)' : '') +
        '</span>',
    );
  /* 보기 체크 '휴무' = 동료의 휴무·반차·Early Off 도 (원제님 2026-12-29) */
  if (V.offs) b.push(offNames(k, true));
  if (V.mine) {
    var L = mineOn(k);
    if (L.length)
      b.push(
        narrow()
          ? '<span class="cdots">' +
              L.slice(0, 4)
                .map(() => '<i class="d-mine"></i>')
                .join('') +
              '</span>'
          : L.slice(0, 3)
              .map(
                (e) =>
                  '<span class="ce d-mine">' + (e.t1 && e.s === k ? hm24(e.t1) + ' ' : '') + esc(e.title) + '</span>',
              )
              .join('') + (L.length > 3 ? '<span class="ce more">+' + (L.length - 3) + '</span>' : ''),
      );
  }
  if (V.gc) {
    var G = gcOn(k);
    if (G.length)
      b.push(
        narrow()
          ? '<span class="cdots">' +
              G.slice(0, 4)
                .map(() => '<i class="d-gc"></i>')
                .join('') +
              '</span>'
          : G.slice(0, 3)
              .map(
                (e) =>
                  '<span class="ce d-gc">' + (e.t1 && e.s === k ? hm24(e.t1) + ' ' : '') + esc(e.title) + '</span>',
              )
              .join('') + (G.length > 3 ? '<span class="ce more">+' + (G.length - 3) + '</span>' : ''),
      );
  }
  return b.join('');
}
/* 달력 칸 공통: fn(k) → {cls, act, v, body, dis} */
function gridHTML(fn) {
  var first = pk(C.ym + '-01'),
    start = addD(C.ym + '-01', -first.getDay()),
    t = today(),
    h = '<div class="mgrid" data-ym="' + C.ym + '">';
  WD.forEach(function (w, i) {
    h += '<div class="mwd' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') + '">' + w + '</div>';
  });
  for (var i = 0; i < 42; i++) {
    var k = addD(start, i),
      d = pk(k),
      out = k.slice(0, 7) !== C.ym;
    if (i >= 35 && out && d.getDay() === 0) break;
    var c = fn(k, out) || {};
    h +=
      '<button class="mc' +
      (out ? ' out' : '') +
      (k === t ? ' today' : '') +
      (c.cls || '') +
      (d.getDay() === 0 || HOL[k] ? ' sun' : d.getDay() === 6 ? ' sat' : '') +
      '"' +
      (c.dis ? ' disabled' : ' data-act="' + c.act + '" data-v="' + k + '"') +
      (c.pressed !== undefined ? ' aria-pressed="' + c.pressed + '"' : '') +
      '><span class="mn"><b>' +
      d.getDate() +
      '</b>' +
      (HOL[k] ? '<small>' + HOL[k] + '</small>' : '') +
      '</span>' +
      (c.body || '') +
      '</button>';
  }
  return h + '</div>';
}
function toMonthBtn() {
  return narrow() ? '' : '<button class="btn sm ghost" data-act="calmode" data-v="month">캘린더로</button>';
}
function tyTag(c, v, grid) {
  var T = types();
  if (T.length < 2 || !c) return '';
  var t = typeOf(c, v, T);
  if (t === T[0].id) return '';
  return '<small class="' + (grid ? 'pkty' : 'pty') + '">' + esc(t) + '</small>';
}
function evFormHTML() {
  var f = C.evForm;
  return (
    '<div class="evform"><input class="inp" id="ev-title" maxlength="60" placeholder="일정 이름" value="' +
    esc(f.title || '') +
    '"><div class="row"><label class="small">시작<input class="inp" type="date" id="ev-s" value="' +
    esc(f.s || today()) +
    '"></label><label class="small">종료일(여러 날)<input class="inp" type="date" id="ev-e" value="' +
    esc(f.e || '') +
    '"></label></div><div class="row"><label class="small">시각<input class="inp" type="time" id="ev-t1" value="' +
    esc(f.t1 || '') +
    '"></label><label class="small">~<input class="inp" type="time" id="ev-t2" value="' +
    esc(f.t2 || '') +
    '"></label></div><textarea class="inp" id="ev-memo" rows="2" maxlength="500" placeholder="메모 (직원 안내)">' +
    esc(f.memo || '') +
    '</textarea><div class="row"><button class="btn" data-act="evsave">저장</button><button class="btn ghost" data-act="evcancel">취소</button></div></div>'
  );
}
export { navHTML, gridHTML, cellBits, offNames, tagsHTML, toMonthBtn, tyTag, GL, evFormHTML };
