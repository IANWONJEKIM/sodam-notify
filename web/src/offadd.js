/* 📝 관리자 휴무 등록 (원제님 2026-12-29): 신청 제한에 걸리는 날도 관리자가 직접 등록할 수 있어요 — 근무 배치의 휴무 칸 (work.js) */
import { esc, today, toast } from './util.js';
import { S, isAdmin } from './state.js';
import { onActs } from './acts.js';
import { render } from './redraw.js';
import { db } from './firebase.js';
import { dcol } from './store.js';
import { held, hold } from './once.js';
import { ic } from './ui/icons.js';
import { C, crewOn, crewById, dayData, offsOn, lvArgs, lvMine, OFF_KINDS, PART, fail } from './calcore.js';
import { lvCheck, lvType } from '../../functions/leaverules.js';
import { twins } from '../../functions/calrules.js';
import { offBlock } from '../../functions/offrules.js';

var OPEN = false;
function offAddHTML() {
  return (
    '<button class="btn ghost ofabtn" data-act="ofaopen" aria-expanded="' +
    OPEN +
    '">' +
    (OPEN ? '닫기' : ic('plus') + '휴무 등록') +
    '</button>' +
    (OPEN
      ? '<div class="ofa"><select class="inp" id="ofa-who" aria-label="직원"><option value="">직원 선택</option>' +
        crewOn(today())
          .map((c) => '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>')
          .join('') +
        '</select><input class="inp" type="date" id="ofa-day" aria-label="날짜"><select class="inp" id="ofa-kind" aria-label="휴무 종류">' +
        OFF_KINDS.map((x) => '<option value="' + x[0] + '">' + x[1] + '</option>').join('') +
        '</select><input class="inp" id="ofa-memo" maxlength="60" placeholder="메모" aria-label="메모 (선택)"><p class="small muted">바로 승인된 휴무로 등록돼요. 신청이 제한된 날도 등록할 수 있어요.</p><button class="btn" data-act="ofasave">등록</button></div>'
      : '')
  );
}
function save() {
  if (held('offadd')) return;
  var val = (id) => ((document.getElementById(id) || {}).value || '').trim(),
    c = crewById(val('ofa-who')),
    k = val('ofa-day'),
    pick = val('ofa-kind'),
    kind = PART[pick] ? pick : '';
  if (!c || !k) return toast('직원과 날짜를 선택해 주세요');
  var ids = twins(C.crew || [], c.id),
    email = String(c.email || '')
      .trim()
      .toLowerCase();
  if (offsOn(k).some((o) => ids.indexOf(o.crew) >= 0)) return toast('이날 이미 등록되거나 신청한 휴무가 있어요');
  /* 연차·월차: 관리하는 사람만 · 종일은 모자라면 막고, 반차는 모자라면 무급으로 (신청 화면과 같음) */
  var lt = '';
  if (lvMine(email) && kind !== 'early' && pick !== 'off') {
    var a = lvArgs(email);
    lt = lvType(a.cfg, a.lv);
    var why = lvCheck(a.cfg, a.lv, a.hire, C.off, email, [k], kind, lt);
    if (why && !kind) return toast(why);
    if (why) lt = 'free';
  }
  var o = { email: email, crew: c.id, name: c.name, date: k, memo: val('ofa-memo'), st: 'ok' };
  Object.assign(o, { at: Date.now(), by: S.u.uid, dec: S.u.uid, decAt: Date.now() });
  if (kind) o.kind = kind;
  if (lt) o.lt = lt;
  var hit = offBlock({ k: k, kind: kind, me: c.id, crew: C.crew || [], a: dayData(k).a, offs: C.off || [] }),
    bt = db.batch();
  bt.set(dcol('offreq').doc(), o);
  hold('offadd', bt.commit()).then(function () {
    OPEN = false;
    render();
    toast('휴무를 등록했어요' + (hit ? ' · ' + hit : ''));
  }, fail);
}
onActs('offadd', 61, function (a) {
  if ((a !== 'ofaopen' && a !== 'ofasave') || !isAdmin()) return false;
  if (a === 'ofasave') save();
  else {
    OPEN = !OPEN;
    render();
  }
  return true;
});
export { offAddHTML };
