/* 화면 검사 공용: 에뮬레이터에 가짜 데이터 넣기 · 가짜 구글 계정 만들기 (진짜 Firebase 와는 상관없어요) */
const DB = 'http://127.0.0.1:8080/v1/projects/demo-sodam/databases/(default)/documents';
const H = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

/* 자바스크립트 값 → Firestore REST 값 */
function val(x) {
  if (x === null) return { nullValue: null };
  if (typeof x === 'number') return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (typeof x === 'boolean') return { booleanValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(val) } };
  if (x instanceof Date) return { timestampValue: x.toISOString() };
  if (typeof x === 'object')
    return { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, v]) => [k, val(v)])) } };
  return { stringValue: String(x) };
}
async function call(url, method, body) {
  const r = await fetch(url, { method, headers: H, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(url + ' → ' + r.status + ' ' + (await r.text()).slice(0, 300));
  return r.json();
}
/* 데이터·계정을 모두 비워요 (demo- 프로젝트라 에뮬레이터 안에서만) */
export async function clear() {
  await call(DB.replace('/v1/', '/emulator/v1/'), 'DELETE');
  await call('http://127.0.0.1:9099/emulator/v1/projects/demo-sodam/accounts', 'DELETE');
}
/* docs = {경로: 내용} 을 한꺼번에 */
export async function putAll(docs) {
  const W = Object.entries(docs).map(([p, o]) => ({
    update: { name: DB.split('/v1/')[1] + '/' + p, fields: val(o).mapValue.fields },
  }));
  for (let i = 0; i < W.length; i += 300) await call(DB + ':commit', 'POST', { writes: W.slice(i, i + 300) });
  return W.length;
}
/* 앱의 __as(메일) 과 같은 가짜 구글 로그인 → uid */
export async function makeUser(email) {
  const id = JSON.stringify({ sub: 'g-' + email, email, email_verified: true, name: email.split('@')[0] });
  const r = await call(
    'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo',
    'POST',
    {
      postBody: 'id_token=' + encodeURIComponent(id) + '&providerId=google.com',
      requestUri: 'http://localhost',
      returnSecureToken: true,
    },
  );
  return r.localId;
}
