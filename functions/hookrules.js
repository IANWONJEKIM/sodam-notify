/* 들어오는 웹훅 규칙 (서버 index.js 와 테스트가 같이 써요 · 다른 모듈을 불러오지 않아요) */
export const HOOK_LIMIT = 30; /* 1분에 한 주소로 받을 수 있는 수 */

/* 주소의 열쇠: /hook/{열쇠} 또는 ?k={열쇠} · 영문·숫자·-_ 24~64자 */
export function hookKey(path, q) {
  const k = String(
    String(path || '')
      .split('/')
      .filter(Boolean)
      .pop() ||
      (q && q.k) ||
      '',
  );
  return /^[A-Za-z0-9_-]{24,64}$/.test(k) ? k : '';
}
/* 받은 내용 → 글 + 칸들. JSON · 폼 · 글(text/plain) 모두 받아요 */
export function readBody(body, raw) {
  let o = body;
  const isObj = o && typeof o === 'object' && !Array.isArray(o) && !Buffer.isBuffer(o);
  const ks = isObj ? Object.keys(o) : [];
  /* 폼으로 잘못 읽힌 글: 칸이 없거나, 값이 빈 칸 하나뿐이면 원래 바이트를 다시 읽어요 */
  if (isObj && raw && raw.length && (ks.length === 0 || (ks.length === 1 && o[ks[0]] === ''))) o = String(raw);
  if (o && typeof o === 'object' && !Array.isArray(o) && !Buffer.isBuffer(o)) {
    /* 그대로 */
  } else {
    const s = Buffer.isBuffer(o) ? o.toString('utf8') : typeof o === 'string' ? o : raw ? String(raw) : '';
    try {
      o = JSON.parse(s);
      if (!o || typeof o !== 'object' || Array.isArray(o)) o = { text: s };
    } catch (e) {
      o = { text: s };
    }
  }
  const fields = {};
  Object.keys(o)
    .slice(0, 30)
    .forEach((k) => {
      const kk = String(k).trim().slice(0, 40);
      if (!kk) return;
      const v = o[k];
      fields[kk] = (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)).slice(0, 1000);
    });
  const text = String(o.text != null ? o.text : o.message != null ? o.message : o.content != null ? o.content : '')
    .trim()
    .slice(0, 4000);
  return { text, fields };
}
/* 1분 창 안에서 몇 번 받았는지: {ok, win, n} */
export function rateNext(prev, now) {
  const win = Math.floor(now / 60000);
  const n = prev && prev.win === win ? (prev.n || 0) + 1 : 1;
  return { ok: n <= HOOK_LIMIT, win, n };
}
