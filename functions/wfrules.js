/* 워크플로 규칙 (서버 wf.js 와 테스트가 같이 써요 · 다른 모듈을 불러오지 않아요) */
const WD = '일월화수목금토';

/* 서울 기준 지금 {date 'YYYY-MM-DD', dow, hm 'HH:MM', min(하루 중 분)} */
export function seoulNow(ms) {
  const p = {};
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  })
    .formatToParts(new Date(ms))
    .forEach((x) => (p[x.type] = x.value));
  const h = p.hour === '24' ? '00' : p.hour;
  return {
    date: p.year + '-' + p.month + '-' + p.day,
    dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday),
    hm: h + ':' + p.minute,
    min: +h * 60 + +p.minute,
  };
}
/* 정해진 시각 워크플로를 지금 돌려야 하나: 그 요일이고, 시각이 지났고(10분 안), 오늘 이 시각에 아직 안 돌렸으면 */
export function schedDue(trig, lastKey, now) {
  if (!trig || trig.k !== 'sched' || !/^\d\d:\d\d$/.test(trig.time || '')) return '';
  if ((trig.days || []).indexOf(now.dow) < 0) return '';
  const t = +trig.time.slice(0, 2) * 60 + +trig.time.slice(3);
  if (now.min < t || now.min - t > 10) return '';
  const key = now.date + ' ' + trig.time;
  return lastKey === key ? '' : key;
}
/* 글 속 {바꾸기} */
export function fill(text, ctx) {
  const ans = ctx.ans || {};
  return String(text || '')
    .replace(/\{사람\}/g, ctx.pname ? '@' + ctx.pname : '')
    .replace(/\{채널\}/g, ctx.cname ? '#' + ctx.cname : '')
    .replace(/\{날짜\}/g, ctx.date ? +ctx.date.slice(5, 7) + '/' + +ctx.date.slice(8) + ' (' + WD[ctx.dow] + ')' : '')
    .replace(/\{답변\}/g, () =>
      Object.keys(ans)
        .filter((k) => String(ans[k]).trim())
        .map((k) => '• ' + k + ': ' + ans[k])
        .join('\n'),
    )
    .replace(/\{([^{}\n]{1,40})\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(ans, k) ? String(ans[k]) : m))
    .slice(0, 4000);
}

/* 반응이 새로 달린 사람들: {emo: [uid]} */
export function newReacts(before, after) {
  const a = (before && before.re) || {},
    b = (after && after.re) || {},
    out = {};
  Object.keys(b).forEach((k) => {
    const add = (b[k] || []).filter((u) => (a[k] || []).indexOf(u) < 0);
    if (add.length) out[k] = add;
  });
  return out;
}
