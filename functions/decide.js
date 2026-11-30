/* 알림을 보낼지 정하는 규칙 (서버·앱·테스트가 같이 써요 · 다른 파일을 부르지 않아요)
   원제님 결정(2026-11-29, 슬랙 방식):
   - 알림 시간 기본 매일 11:00~20:00, 각자 늘리거나 줄이되 최소 9시간
   - '휴무일에도 알림 받기' 끄면 휴무 요일에는 안 받음, '알림 잠깐 끄기'(pause)도 있음
   - 시간 밖·휴무일에 온 알림은 보내지 않음(안 읽음으로만 쌓임). DM '그래도 알리기'(urg)는 받는 사람이 허용하면 보냄
   - 종류: all 모든 새 메시지 · men 멘션·DM·내 스레드 답글만 · off 끄기 · 음소거한 대화는 나를 직접 부를 때만 */

export var NT_DEF = { mode: 'all', from: '11:00', to: '20:00', off: [], offOK: false, urgOK: true, pause: 0 };
export var MIN_HOURS = 9;

export function ntOf(prefs) {
  var n = (prefs && prefs.nt) || {};
  return {
    mode: n.mode || NT_DEF.mode,
    from: n.from || NT_DEF.from,
    to: n.to || NT_DEF.to,
    off: Array.isArray(n.off) ? n.off : [],
    offOK: !!n.offOK,
    urgOK: n.urgOK !== false,
    pause: +n.pause || 0,
    kw: Array.isArray(n.kw) ? n.kw : [],
  };
}
/* 키워드 알림: 등록한 단어가 글에 들어 있으면 (대소문자 상관없이) */
export function kwHit(prefs, text) {
  var t = String(text || '').toLowerCase();
  if (!t) return false;
  return ntOf(prefs).kw.some(function (k) {
    k = String(k || '')
      .trim()
      .toLowerCase();
    return k.length > 0 && t.indexOf(k) >= 0;
  });
}
function mins(hm) {
  var p = String(hm || '0:0').split(':');
  return +p[0] * 60 + (+p[1] || 0);
}
/* 알림 시간 길이(분) · 끝이 시작보다 이르면 다음 날로 넘어가는 시간 */
export function spanMin(from, to) {
  var a = mins(from),
    b = mins(to);
  return b > a ? b - a : b + 1440 - a;
}
export function spanOk(from, to) {
  return spanMin(from, to) >= MIN_HOURS * 60;
}
/* 한국 시각: { day 0(일)~6(토), min 하루 중 분 } */
export function seoul(ms) {
  var d = new Date(ms + 9 * 3600000);
  return { day: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
/* 지금 알림을 받는 시간인가 (꺼 둔 이유도 같이) */
export function ntState(prefs, ms) {
  var n = ntOf(prefs),
    t = seoul(ms);
  if (n.mode === 'off') return { on: false, why: 'off' };
  if (n.pause > ms) return { on: false, why: 'pause', until: n.pause };
  var a = mins(n.from),
    b = mins(n.to),
    inside = b > a ? t.min >= a && t.min < b : t.min >= a || t.min < b;
  /* 밤을 넘기는 시간대(예: 22:00~09:00)의 새벽 부분은 전날 기준 휴무를 봐요 */
  var day = b <= a && t.min < b ? (t.day + 6) % 7 : t.day;
  if (n.off.indexOf(day) >= 0 && !n.offOK) return { on: false, why: 'dayoff' };
  if (!inside) return { on: false, why: 'hours' };
  return { on: true };
}

/* 이 사람에게 이 메시지 알림을 보낼지
   r: { prefs, mute(대화 음소거), self }
   m: { kind:'c'|'d'|'thread', men:[uid|'*'], urg, uid(보낸 사람), mine(받는 사람이 스레드에 참여·업무 담당), text(키워드용) } */
export function shouldNotify(r, m, uid, ms) {
  if (!r || uid === m.uid) return false;
  var n = ntOf(r.prefs),
    men = m.men || [],
    direct = men.indexOf(uid) >= 0,
    all = men.indexOf('*') >= 0,
    kw = kwHit(r.prefs, m.text);
  if (n.mode === 'off') return false;
  var want;
  /* thread = 스레드 답글·업무 댓글(mine = 참여한 사람·담당자) · 음소거한 대화는 나를 직접 부를 때만(키워드도 안 받음, 슬랙처럼) */
  if (m.kind === 'd') want = !r.mute || direct;
  else if (m.kind === 'thread') want = r.mute ? direct : m.mine || direct || all || kw;
  else if (r.mute) want = direct;
  else want = n.mode === 'all' || direct || all || kw;
  if (!want) return false;
  var st = ntState(r.prefs, ms);
  if (st.on) return true;
  /* 그래도 알리기: DM에서만, 받는 사람이 허용했을 때 (알림을 아예 '끄기'로 둔 사람은 안 보냄) */
  return m.kind === 'd' && !!m.urg && n.urgOK && st.why !== 'off';
}
