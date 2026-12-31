// Firestore 보안 규칙 테스트 · 실제 데이터와 상관없는 에뮬레이터에서 돌아가요
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  deleteField,
} from 'firebase/firestore';

const OWNER = 'wonjea47@gmail.com';
// uid 이름은 DM id 규칙(작은 uid가 앞) 때문에 알파벳 순서를 맞춰 둬요
const P = {
  owner: { uid: 'u0owner', email: OWNER },
  a: { uid: 'uA', email: 'a@sodam.test' }, // 일반 직원 · 비공개 채널 멤버
  b: { uid: 'uB', email: 'b@sodam.test' }, // 일반 직원
  c: { uid: 'uC', email: 'c@sodam.test' }, // 일반 직원 · DM 밖 사람
  boss: { uid: 'uD', email: 'admin@sodam.test' }, // 관리자 직원
  gone: { uid: 'uE', email: 'gone@sodam.test' }, // 못 들어오게 한 직원
  stranger: { uid: 'uZ', email: 'z@sodam.test' }, // 등록 안 된 사람
};

let env;
const as = (p, verified = true) =>
  env.authenticatedContext(p.uid, { email: p.email, email_verified: verified }).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-sodam',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => env && env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const staff = (p, extra = {}) =>
      setDoc(doc(db, 'staff', p.email), { name: p.uid, teams: [], active: true, ...extra });
    await staff(P.a);
    await staff(P.b);
    await staff(P.c);
    await staff(P.boss, { admin: true });
    await staff(P.gone, { active: false });
    await setDoc(doc(db, 'users', P.a.uid), { email: P.a.email, name: 'A' });
    await setDoc(doc(db, 'users', P.a.uid, 'reads', 'c_pub'), { at: 1 });
    await setDoc(doc(db, 'channels', 'pub'), { name: '전체', priv: false });
    await setDoc(doc(db, 'channels', 'pub', 'msgs', 'm1'), { uid: P.b.uid, text: '안녕', re: {} });
    await setDoc(doc(db, 'channels', 'sec'), { name: '비밀', priv: true, mem: [P.a.email] });
    await setDoc(doc(db, 'channels', 'sec', 'msgs', 'm1'), { uid: P.a.uid, text: '멤버만' });
    await setDoc(doc(db, 'channels', 'proj'), { name: '팝업', priv: true, kind: 'proj', mem: [P.a.email, P.b.email] });
    await setDoc(doc(db, 'channels', 'proj', 'tasks', 't1'), { title: '포스터', by: P.a.uid, st: 'todo' });
    await setDoc(doc(db, 'dms', 'uA_uB'), { m: ['uA', 'uB'] });
    await setDoc(doc(db, 'dms', 'uA_uB', 'msgs', 'm1'), { uid: P.a.uid, text: '둘만' });
  });
});

describe('입장 (직원 명단)', () => {
  it('등록 안 된 사람은 명단을 못 보고, 자기 칸만 확인할 수 있어요', async () => {
    await assertFails(getDocs(collection(as(P.stranger), 'staff')));
    await assertSucceeds(getDoc(doc(as(P.stranger), 'staff', P.stranger.email)));
  });
  it('이메일 인증이 안 된 계정은 직원이어도 못 들어와요', async () => {
    await assertFails(getDocs(collection(as(P.a, false), 'staff')));
  });
  it('못 들어오게 한 직원은 채널을 못 봐요', async () => {
    await assertFails(getDoc(doc(as(P.gone), 'channels', 'pub')));
  });
  it('직원은 명단을 보지만 고치지는 못해요', async () => {
    await assertSucceeds(getDocs(collection(as(P.a), 'staff')));
    await assertFails(setDoc(doc(as(P.a), 'staff', 'new@sodam.test'), { name: '새 사람', active: true }));
  });
  it('관리자와 원제님은 직원을 등록해요 (원제님은 명단에 없어도 돼요)', async () => {
    await assertSucceeds(setDoc(doc(as(P.boss), 'staff', 'new@sodam.test'), { name: '새 사람', active: true }));
    await assertSucceeds(setDoc(doc(as(P.owner), 'staff', OWNER), { name: '원제', admin: true, active: true }));
  });
  it('소속·직급은 관리자만 정해요 (본인도 못 바꿔요)', async () => {
    await assertFails(updateDoc(doc(as(P.a), 'staff', P.a.email), { rank: '점장', teams: ['MANAGER'] }));
    await assertSucceeds(updateDoc(doc(as(P.boss), 'staff', P.a.email), { rank: '매니저', teams: ['MD'] }));
  });
});

describe('프로필 · 읽음 기록', () => {
  it('프로필은 본인 것만, 본인 이메일로만 써요', async () => {
    await assertSucceeds(setDoc(doc(as(P.b), 'users', P.b.uid), { email: P.b.email, name: 'B' }));
    await assertFails(setDoc(doc(as(P.b), 'users', P.b.uid), { email: P.a.email, name: 'B' }));
    await assertFails(setDoc(doc(as(P.b), 'users', P.a.uid), { email: P.b.email, name: '가짜' }));
  });
  it('올린 프로필 사진(pic)은 내 칸 경로로만', async () => {
    const me = { email: P.b.email, name: 'B' };
    await assertSucceeds(
      setDoc(doc(as(P.b), 'users', P.b.uid), { ...me, pic: { u: 'https://x/y.jpg', p: 'prof/uB/123.jpg' } }),
    );
    await assertFails(
      setDoc(doc(as(P.b), 'users', P.b.uid), { ...me, pic: { u: 'https://x/y.jpg', p: 'prof/uA/123.jpg' } }),
    );
    await assertFails(
      setDoc(doc(as(P.b), 'users', P.b.uid), { ...me, pic: { u: 'https://x', p: 'prof/uB/1.jpg', z: 1 } }),
    );
    await assertFails(setDoc(doc(as(P.b), 'users', P.b.uid), { ...me, pic: 'https://x/y.jpg' }));
  });
  it('프로필·상태·설정은 본인만, 정해진 칸만 고쳐요', async () => {
    const me = doc(as(P.a), 'users', P.a.uid);
    await assertSucceeds(
      updateDoc(me, {
        dname: '에이',
        title: 'MD 매니저',
        phone: '010-0000-0000',
        st: { e: '🏖', t: '휴무', until: 1 },
        on: serverTimestamp(),
        prefs: { theme: 'dark' },
      }),
    );
    await assertSucceeds(updateDoc(me, { st: null }));
    await assertSucceeds(updateDoc(me, { side: { fav: ['c_pub'], mute: [], secs: [] } }));
    await assertFails(updateDoc(me, { side: 'x' }));
    await assertFails(updateDoc(me, { admin: true }));
    await assertFails(updateDoc(me, { dname: 'x'.repeat(21) }));
    await assertFails(updateDoc(me, { st: { e: '🏖', t: '휴무', hack: 1 } }));
    await assertFails(updateDoc(doc(as(P.b), 'users', P.a.uid), { st: { e: '😈', t: '남의 상태' } }));
  });
  it('읽음 기록은 본인만 봐요', async () => {
    await assertSucceeds(getDoc(doc(as(P.a), 'users', P.a.uid, 'reads', 'c_pub')));
    await assertFails(getDoc(doc(as(P.b), 'users', P.a.uid, 'reads', 'c_pub')));
  });
});

describe('공개 채널', () => {
  it('직원은 읽고, 자기 이름으로만 보내요', async () => {
    const db = as(P.a);
    await assertSucceeds(getDocs(collection(db, 'channels', 'pub', 'msgs')));
    await assertSucceeds(
      setDoc(doc(db, 'channels', 'pub', 'msgs', 'm2'), { uid: P.a.uid, text: '네', at: serverTimestamp() }),
    );
    await assertFails(setDoc(doc(db, 'channels', 'pub', 'msgs', 'm3'), { uid: P.b.uid, text: '사칭' }));
  });
  it('남의 메시지는 반응·답글 수만 바꾸고, 내용은 못 고쳐요', async () => {
    const db = as(P.a);
    await assertSucceeds(updateDoc(doc(db, 'channels', 'pub', 'msgs', 'm1'), { 're.like': [P.a.uid], rk: 'like' }));
    await assertFails(updateDoc(doc(db, 'channels', 'pub', 'msgs', 'm1'), { text: '바꿈' }));
    await assertFails(deleteDoc(doc(db, 'channels', 'pub', 'msgs', 'm1')));
  });
  it('반응은 아무 이모지나 (예전 6개 + e코드), 그래도 남의 글 내용은 못 고쳐요', async () => {
    const ref = doc(as(P.a), 'channels', 'pub', 'msgs', 'm1');
    await assertSucceeds(updateDoc(ref, { 're.e1F44F': arrayUnion(P.a.uid), rk: 'e1F44F' }));
    await assertSucceeds(updateDoc(ref, { 're.e1F44F_1F3FB': arrayUnion(P.a.uid), rk: 'e1F44F_1F3FB' }));
    await assertFails(updateDoc(ref, { 're.e1F44F': arrayUnion(P.a.uid), text: '바꿈', rk: 'e1F44F' }));
  });
  it('관리자는 남의 메시지를 지울 수 있어요', async () => {
    await assertSucceeds(deleteDoc(doc(as(P.boss), 'channels', 'pub', 'msgs', 'm1')));
  });
  it('직원은 채널의 마지막 메시지 표시만 바꾸고(글은 안 남김), 이름은 못 바꿔요', async () => {
    await assertSucceeds(
      updateDoc(doc(as(P.a), 'channels', 'pub'), { last: { by: P.a.uid }, lastAt: serverTimestamp() }),
    );
    await assertFails(
      updateDoc(doc(as(P.a), 'channels', 'sec'), { last: { text: '비밀 글', by: P.a.uid }, lastAt: serverTimestamp() }),
    );
    await assertFails(updateDoc(doc(as(P.a), 'channels', 'pub'), { name: '바꿈' }));
    await assertSucceeds(setDoc(doc(as(P.boss), 'channels', 'x'), { name: '새', priv: false }));
  });
  it('직원도 공개 채널은 만들어요 (만든 사람 = 나, 멤버 = 나)', async () => {
    const db = as(P.a);
    const ok = { name: '새', priv: false, by: P.a.uid, mem: [P.a.email] };
    await assertSucceeds(setDoc(doc(db, 'channels', 'x'), ok));
    await assertFails(setDoc(doc(db, 'channels', 'y'), { name: '새', priv: false }));
    await assertFails(setDoc(doc(db, 'channels', 'y'), { ...ok, by: P.b.uid }));
    await assertFails(setDoc(doc(db, 'channels', 'y'), { ...ok, mem: [P.a.email, P.b.email] }));
    await assertFails(setDoc(doc(db, 'channels', 'y'), { ...ok, priv: true }));
    await assertFails(setDoc(doc(db, 'channels', 'y'), { ...ok, priv: true, kind: 'proj' }));
    await assertFails(
      setDoc(doc(as(P.stranger), 'channels', 'y'), { ...ok, by: P.stranger.uid, mem: [P.stranger.email] }),
    );
  });
});

describe('채널 들어가기 · 나가기', () => {
  it('공개 채널에 나만 들어가고 나만 나가요', async () => {
    const db = as(P.a);
    await assertSucceeds(updateDoc(doc(db, 'channels', 'pub'), { mem: arrayUnion(P.a.email) }));
    await assertFails(updateDoc(doc(db, 'channels', 'pub'), { mem: arrayUnion(P.b.email) }));
    await assertSucceeds(updateDoc(doc(as(P.b), 'channels', 'pub'), { mem: arrayUnion(P.b.email) }));
    await assertFails(updateDoc(doc(db, 'channels', 'pub'), { mem: arrayRemove(P.b.email) }));
    await assertSucceeds(updateDoc(doc(db, 'channels', 'pub'), { mem: arrayRemove(P.a.email) }));
  });
  it('들어가면서 다른 것(이름 등)은 못 바꿔요', async () => {
    await assertFails(updateDoc(doc(as(P.a), 'channels', 'pub'), { mem: arrayUnion(P.a.email), name: '바꿈' }));
  });
  it('비공개 채널은 스스로 못 들어가고, 멤버는 나가기만 돼요', async () => {
    await assertFails(updateDoc(doc(as(P.b), 'channels', 'sec'), { mem: arrayUnion(P.b.email) }));
    await assertFails(updateDoc(doc(as(P.b), 'channels', 'proj'), { mem: arrayRemove(P.a.email) }));
    await assertSucceeds(updateDoc(doc(as(P.b), 'channels', 'proj'), { mem: arrayRemove(P.b.email) }));
    await assertSucceeds(updateDoc(doc(as(P.a), 'channels', 'sec'), { mem: arrayRemove(P.a.email) }));
  });
  it('못 들어오게 한 직원은 들어가지 못해요', async () => {
    await assertFails(updateDoc(doc(as(P.gone), 'channels', 'pub'), { mem: arrayUnion(P.gone.email) }));
  });
});

describe('비공개 채널 · 프로젝트', () => {
  it('멤버만 채널과 메시지를 봐요', async () => {
    await assertSucceeds(getDoc(doc(as(P.a), 'channels', 'sec')));
    await assertSucceeds(getDocs(collection(as(P.a), 'channels', 'sec', 'msgs')));
    await assertFails(getDoc(doc(as(P.b), 'channels', 'sec')));
    await assertFails(getDocs(collection(as(P.b), 'channels', 'sec', 'msgs')));
  });
  it('관리자는 설정은 보지만 멤버가 아니면 메시지는 못 봐요', async () => {
    await assertSucceeds(getDoc(doc(as(P.boss), 'channels', 'sec')));
    await assertFails(getDocs(collection(as(P.boss), 'channels', 'sec', 'msgs')));
    await assertFails(getDocs(collection(as(P.owner), 'channels', 'sec', 'msgs')));
  });
  it('일반 직원은 공개 채널과 내가 멤버인 채널만 목록으로 받아요', async () => {
    await assertSucceeds(getDocs(query(collection(as(P.b), 'channels'), where('priv', '==', false))));
    await assertSucceeds(getDocs(query(collection(as(P.b), 'channels'), where('mem', 'array-contains', P.b.email))));
    await assertFails(getDocs(collection(as(P.b), 'channels')));
  });
  it('프로젝트 할 일: 멤버는 만들고 고치지만, 만든 사람을 바꾸거나 남의 것을 지우진 못해요', async () => {
    const db = as(P.b);
    await assertSucceeds(
      setDoc(doc(db, 'channels', 'proj', 'tasks', 't2'), { title: '전단', by: P.b.uid, st: 'todo' }),
    );
    await assertFails(setDoc(doc(db, 'channels', 'proj', 'tasks', 't3'), { title: '사칭', by: P.a.uid }));
    await assertSucceeds(updateDoc(doc(db, 'channels', 'proj', 'tasks', 't1'), { st: 'doing' }));
    await assertFails(updateDoc(doc(db, 'channels', 'proj', 'tasks', 't1'), { by: P.b.uid }));
    await assertFails(deleteDoc(doc(db, 'channels', 'proj', 'tasks', 't1')));
    await assertSucceeds(deleteDoc(doc(as(P.a), 'channels', 'proj', 'tasks', 't1')));
  });
  it('세부업무: 멤버는 만들고 체크하고 지우지만, 체크한 사람을 남으로 적진 못해요', async () => {
    const sub = (p, extra = {}) => ({ title: '조명 구매', who: '', due: '', done: false, ord: 1, by: p.uid, ...extra });
    const s1 = doc(as(P.b), 'channels', 'proj', 'tasks', 't1', 'subs', 's1');
    await assertSucceeds(setDoc(s1, sub(P.b)));
    await assertFails(setDoc(doc(as(P.b), 'channels', 'proj', 'tasks', 't1', 'subs', 's2'), sub(P.a)));
    await assertFails(setDoc(doc(as(P.b), 'channels', 'proj', 'tasks', 't1', 'subs', 's3'), sub(P.b, { x: 1 })));
    await assertFails(setDoc(doc(as(P.b), 'channels', 'proj', 'tasks', 't1', 'subs', 's4'), sub(P.b, { title: '' })));
    const s1a = doc(as(P.a), 'channels', 'proj', 'tasks', 't1', 'subs', 's1');
    await assertSucceeds(updateDoc(s1a, { done: true, doneBy: P.a.uid }));
    await assertFails(updateDoc(s1a, { doneBy: P.c.uid }));
    await assertFails(updateDoc(s1a, { by: P.a.uid }));
    await assertSucceeds(updateDoc(doc(as(P.b), 'channels', 'proj', 'tasks', 't1'), { subN: 1, subD: 1 }));
    await assertFails(getDocs(collection(as(P.c), 'channels', 'proj', 'tasks', 't1', 'subs')));
    await assertFails(setDoc(doc(as(P.c), 'channels', 'proj', 'tasks', 't1', 'subs', 's5'), sub(P.c)));
    await assertFails(getDocs(collection(as(P.boss), 'channels', 'proj', 'tasks', 't1', 'subs')));
    await assertSucceeds(deleteDoc(s1a));
  });
  it('업무 번호: 멤버는 프로젝트 다음 번호(tn)만 올리고, 업무 번호(no)는 만든 뒤 못 바꿔요', async () => {
    const pj = (p) => doc(as(p), 'channels', 'proj');
    await assertSucceeds(updateDoc(pj(P.b), { tn: 3 }));
    await assertFails(updateDoc(pj(P.b), { tn: 2 }));
    await assertFails(updateDoc(pj(P.b), { tn: 3.5 }));
    await assertFails(updateDoc(pj(P.b), { tn: 4, name: '바꿈' }));
    await assertFails(updateDoc(pj(P.c), { tn: 4 }));
    await assertFails(updateDoc(doc(as(P.a), 'channels', 'sec'), { tn: 1 }));
    await assertSucceeds(
      setDoc(doc(as(P.b), 'channels', 'proj', 'tasks', 'n1'), { title: '번호', by: P.b.uid, no: 4 }),
    );
    await assertFails(setDoc(doc(as(P.b), 'channels', 'proj', 'tasks', 'n2'), { title: '번호', by: P.b.uid, no: '5' }));
    await assertFails(updateDoc(doc(as(P.b), 'channels', 'proj', 'tasks', 'n1'), { no: 9 }));
    await assertSucceeds(updateDoc(doc(as(P.b), 'channels', 'proj', 'tasks', 'n1'), { st: 'prog' }));
  });
  it('프로젝트 멤버가 아니면 할 일을 못 봐요', async () => {
    await assertFails(getDocs(collection(as(P.c), 'channels', 'proj', 'tasks')));
  });
  it('완료된 프로젝트는 읽기 전용 (다시 진행 중이면 풀려요)', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'channels', 'proj', 'msgs', 'm1'), { uid: P.a.uid, text: '끝', re: {} });
      await setDoc(doc(db, 'channels', 'proj', 'tasks', 't1', 'subs', 's1'), { title: '조명', by: P.a.uid });
    });
    await assertSucceeds(updateDoc(doc(as(P.boss), 'channels', 'proj'), { done: true }));
    const db = as(P.a),
      t1 = doc(db, 'channels', 'proj', 'tasks', 't1');
    await assertSucceeds(getDocs(collection(db, 'channels', 'proj', 'msgs')));
    await assertSucceeds(getDoc(t1));
    await assertSucceeds(setDoc(doc(db, 'channels', 'proj', 'rd', P.a.uid), { at: serverTimestamp() }));
    await assertFails(
      setDoc(doc(db, 'channels', 'proj', 'msgs', 'm2'), { uid: P.a.uid, text: '더', at: serverTimestamp() }),
    );
    await assertFails(updateDoc(doc(db, 'channels', 'proj', 'msgs', 'm1'), { 're.like': [P.a.uid], rk: 'like' }));
    await assertFails(deleteDoc(doc(db, 'channels', 'proj', 'msgs', 'm1')));
    await assertFails(updateDoc(t1, { st: 'done' }));
    await assertFails(setDoc(doc(db, 'channels', 'proj', 'tasks', 't2'), { title: '새 업무', by: P.a.uid }));
    await assertFails(deleteDoc(doc(db, 'channels', 'proj', 'tasks', 't1', 'subs', 's1')));
    await assertFails(
      setDoc(doc(db, 'channels', 'proj', 'tasks', 't1', 'cmts', 'x1'), {
        uid: P.a.uid,
        text: '댓글',
        at: serverTimestamp(),
      }),
    );
    await assertSucceeds(updateDoc(doc(as(P.boss), 'channels', 'proj'), { done: false }));
    await assertSucceeds(updateDoc(t1, { st: 'done' }));
  });
});

describe('DM', () => {
  it('두 사람만 읽어요 (관리자·원제님도 못 봐요)', async () => {
    await assertSucceeds(getDocs(collection(as(P.a), 'dms', 'uA_uB', 'msgs')));
    await assertSucceeds(getDocs(collection(as(P.b), 'dms', 'uA_uB', 'msgs')));
    await assertFails(getDocs(collection(as(P.c), 'dms', 'uA_uB', 'msgs')));
    await assertFails(getDocs(collection(as(P.boss), 'dms', 'uA_uB', 'msgs')));
    await assertFails(getDocs(collection(as(P.owner), 'dms', 'uA_uB', 'msgs')));
    await assertFails(getDoc(doc(as(P.c), 'dms', 'uA_uB')));
  });
  it('내 DM 목록만 받아요', async () => {
    await assertSucceeds(getDocs(query(collection(as(P.a), 'dms'), where('m', 'array-contains', P.a.uid))));
    await assertFails(getDocs(collection(as(P.a), 'dms')));
  });
  it('나에게 메모(나와의 DM)를 만들고 쓰고, 남은 못 봐요', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'dms', 'uA_uA'), { m: ['uA', 'uA'] }));
    await assertSucceeds(setDoc(doc(as(P.a), 'dms', 'uA_uA', 'msgs', 'x1'), { uid: P.a.uid, text: '메모', at: 1 }));
    await assertSucceeds(getDocs(collection(as(P.a), 'dms', 'uA_uA', 'msgs')));
    await assertFails(getDocs(collection(as(P.b), 'dms', 'uA_uA', 'msgs')));
    await assertFails(setDoc(doc(as(P.b), 'dms', 'uB_uB2'), { m: ['uB', 'uB'] }));
    await assertFails(setDoc(doc(as(P.b), 'dms', 'uA_uA2'), { m: ['uA', 'uA'] }));
  });
  it('DM 방은 id 규칙(작은 uid_큰 uid)을 지켜야 만들어져요', async () => {
    await assertSucceeds(setDoc(doc(as(P.b), 'dms', 'uB_uC'), { m: ['uB', 'uC'] }));
    await assertFails(setDoc(doc(as(P.b), 'dms', 'uC_uB'), { m: ['uC', 'uB'] }));
    await assertFails(setDoc(doc(as(P.c), 'dms', 'uA_uB'), { m: ['uA', 'uB'] }));
  });
  it('DM 메시지는 내 이름으로만 보내고, 내 것만 지워요', async () => {
    await assertSucceeds(setDoc(doc(as(P.b), 'dms', 'uA_uB', 'msgs', 'm2'), { uid: P.b.uid, text: '응' }));
    await assertFails(setDoc(doc(as(P.b), 'dms', 'uA_uB', 'msgs', 'm3'), { uid: P.a.uid, text: '사칭' }));
    await assertFails(deleteDoc(doc(as(P.b), 'dms', 'uA_uB', 'msgs', 'm1')));
    await assertSucceeds(deleteDoc(doc(as(P.a), 'dms', 'uA_uB', 'msgs', 'm1')));
  });
});

describe('읽음 표시 (rd)', () => {
  it('대화를 볼 수 있는 사람만 보고, 본인 칸만 써요', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'channels', 'pub', 'rd', P.a.uid), { at: serverTimestamp() }));
    await assertFails(setDoc(doc(as(P.a), 'channels', 'pub', 'rd', P.b.uid), { at: serverTimestamp() }));
    await assertFails(setDoc(doc(as(P.a), 'channels', 'pub', 'rd', P.a.uid), { at: serverTimestamp(), x: 1 }));
    await assertSucceeds(getDocs(collection(as(P.b), 'channels', 'pub', 'rd')));
    await assertFails(getDocs(collection(as(P.b), 'channels', 'sec', 'rd')));
    await assertSucceeds(setDoc(doc(as(P.a), 'dms', 'uA_uB', 'rd', P.a.uid), { at: serverTimestamp() }));
    await assertSucceeds(getDocs(collection(as(P.b), 'dms', 'uA_uB', 'rd')));
    await assertFails(getDocs(collection(as(P.c), 'dms', 'uA_uB', 'rd')));
    await assertFails(setDoc(doc(as(P.c), 'dms', 'uA_uB', 'rd', P.c.uid), { at: serverTimestamp() }));
  });
});

describe('그룹 DM', () => {
  const g = { m: ['uA', 'uB', 'uC'], g: true };
  it('3~8명, 내가 들어 있고 g_ 로 시작하는 id면 만들어져요', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'dms', 'g_abc1'), g));
    await assertFails(setDoc(doc(as(P.boss), 'dms', 'g_abc2'), g));
    await assertFails(setDoc(doc(as(P.a), 'dms', 'uA_uB_uC'), g));
    await assertFails(setDoc(doc(as(P.a), 'dms', 'g_abc3'), { m: ['uA', 'uB'], g: true }));
    await assertFails(setDoc(doc(as(P.a), 'dms', 'g_abc4'), { m: ['uA', 'uB', 'uB'], g: true }));
    await assertFails(
      setDoc(doc(as(P.a), 'dms', 'g_abc5'), { m: ['uA', 'u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8'], g: true }),
    );
    await assertFails(setDoc(doc(as(P.a), 'dms', 'g_abc6'), { ...g, name: '덧붙인 칸' }));
  });
  it('멤버만 읽고 쓰고, 관리자·바깥 사람은 못 봐요', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'dms', 'g_x', 'msgs', 'm1'), { uid: 'uA', text: '셋이서' });
      await setDoc(doc(db, 'dms', 'g_x'), g);
    });
    await assertSucceeds(getDocs(collection(as(P.c), 'dms', 'g_x', 'msgs')));
    await assertSucceeds(setDoc(doc(as(P.c), 'dms', 'g_x', 'msgs', 'm2'), { uid: P.c.uid, text: '네' }));
    await assertFails(getDocs(collection(as(P.boss), 'dms', 'g_x', 'msgs')));
    await assertFails(getDoc(doc(as(P.owner), 'dms', 'g_x')));
  });
  it('그룹 DM은 나만 나갈 수 있어요 (남을 빼거나 1:1 DM에서 나가기는 안 돼요)', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'dms', 'g_x'), g));
    await assertFails(updateDoc(doc(as(P.a), 'dms', 'g_x'), { m: ['uA', 'uC'] }));
    await assertFails(updateDoc(doc(as(P.boss), 'dms', 'g_x'), { m: ['uA', 'uB'] }));
    await assertSucceeds(updateDoc(doc(as(P.c), 'dms', 'g_x'), { m: arrayRemove('uC') }));
    await assertFails(getDocs(collection(as(P.c), 'dms', 'g_x', 'msgs')));
    await assertFails(updateDoc(doc(as(P.a), 'dms', 'uA_uB'), { m: arrayRemove('uA') }));
  });
  it('멤버를 나중에 바꾸지 못해요', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'dms', 'g_x'), g));
    await assertFails(updateDoc(doc(as(P.a), 'dms', 'g_x'), { m: ['uA', 'uB', 'uC', 'uD'] }));
  });
});

describe('고정 · 나중에 보기', () => {
  it('멤버는 남의 메시지를 고정·해제해요 (고정한 사람은 나로만)', async () => {
    const ref = (p) => doc(as(p), 'channels', 'pub', 'msgs', 'm1');
    await assertSucceeds(updateDoc(ref(P.a), { pinAt: serverTimestamp(), pinBy: P.a.uid }));
    await assertFails(updateDoc(ref(P.a), { pinAt: serverTimestamp(), pinBy: P.c.uid }));
    await assertSucceeds(updateDoc(ref(P.c), { pinAt: deleteField(), pinBy: deleteField() }));
    await assertFails(updateDoc(ref(P.a), { pinAt: serverTimestamp(), pinBy: P.a.uid, text: '바꿈' }));
  });
  it('비공개 채널·DM 밖 사람은 고정 못 해요', async () => {
    await assertFails(
      updateDoc(doc(as(P.b), 'channels', 'sec', 'msgs', 'm1'), { pinAt: serverTimestamp(), pinBy: P.b.uid }),
    );
    await assertFails(
      updateDoc(doc(as(P.c), 'dms', 'uA_uB', 'msgs', 'm1'), { pinAt: serverTimestamp(), pinBy: P.c.uid }),
    );
    await assertSucceeds(
      updateDoc(doc(as(P.b), 'dms', 'uA_uB', 'msgs', 'm1'), { pinAt: serverTimestamp(), pinBy: P.b.uid }),
    );
  });
  it('내 스레드 목록은 본인만 보고 써요', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'users', P.a.uid, 'threads', 'c_pub_m1'), { mid: 'm1' }));
    await assertFails(getDoc(doc(as(P.b), 'users', P.a.uid, 'threads', 'c_pub_m1')));
    await assertFails(setDoc(doc(as(P.b), 'users', P.a.uid, 'threads', 'x'), { mid: 'm1' }));
  });
  it('저장 목록은 본인만 보고 써요', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'users', P.a.uid, 'saved', 'c_pub_m1'), { mid: 'm1' }));
    await assertFails(getDoc(doc(as(P.b), 'users', P.a.uid, 'saved', 'c_pub_m1')));
    await assertFails(setDoc(doc(as(P.b), 'users', P.a.uid, 'saved', 'x'), { mid: 'm1' }));
  });
});

describe('내 활동', () => {
  const act = (from, extra = {}) => ({
    t: 'men',
    from: from.uid,
    k: 'c',
    cid: 'pub',
    mid: 'm2',
    text: '@B 확인해 주세요',
    at: serverTimestamp(),
    ...extra,
  });
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', P.b.uid), { email: P.b.email, name: 'B' });
      await setDoc(doc(db, 'users', P.c.uid), { email: P.c.email, name: 'C' });
    });
  });
  it('내 이름으로, 받는 사람도 볼 수 있는 대화에만 남겨요', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'users', P.b.uid, 'act', 'x1'), act(P.a)));
    await assertFails(setDoc(doc(as(P.a), 'users', P.b.uid, 'act', 'x2'), act(P.c)));
    await assertFails(setDoc(doc(as(P.a), 'users', P.a.uid, 'act', 'x3'), act(P.a)));
    await assertFails(setDoc(doc(as(P.a), 'users', P.b.uid, 'act', 'x4'), act(P.a, { secret: 1 })));
    await assertFails(setDoc(doc(as(P.a), 'users', P.b.uid, 'act', 'x5'), act(P.a, { text: 'x'.repeat(121) })));
  });
  it('비공개 채널 내용은 멤버 아닌 사람에게 못 남겨요', async () => {
    await assertFails(setDoc(doc(as(P.a), 'users', P.b.uid, 'act', 'x6'), act(P.a, { cid: 'sec' })));
    await assertFails(setDoc(doc(as(P.c), 'users', P.a.uid, 'act', 'x7'), act(P.c, { cid: 'sec' })));
  });
  it('DM은 두 사람 사이에서만 남겨요', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'users', P.b.uid, 'act', 'x8'), act(P.a, { k: 'd', cid: 'uA_uB' })));
    await assertFails(setDoc(doc(as(P.a), 'users', P.c.uid, 'act', 'x9'), act(P.a, { k: 'd', cid: 'uA_uB' })));
  });
  it('활동은 받는 사람만 읽고, 남긴 사람은 지울 수만 있어요', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'users', P.b.uid, 'act', 'x1'), act(P.a)));
    await assertSucceeds(getDocs(collection(as(P.b), 'users', P.b.uid, 'act')));
    await assertFails(getDocs(collection(as(P.a), 'users', P.b.uid, 'act')));
    await assertFails(getDocs(collection(as(P.c), 'users', P.b.uid, 'act')));
    await assertSucceeds(deleteDoc(doc(as(P.a), 'users', P.b.uid, 'act', 'x1')));
  });
});

describe('캔버스', () => {
  const blk = (p, extra = {}) => ({ t: 'p', text: '메모', ord: 1, by: p.uid, at: serverTimestamp(), ...extra });
  it('공개 채널은 직원 누구나 쓰고, 고친 사람은 나로만 남겨요', async () => {
    await assertSucceeds(setDoc(doc(as(P.b), 'channels', 'pub', 'canvas', 'b1'), blk(P.b)));
    await assertSucceeds(getDocs(collection(as(P.c), 'channels', 'pub', 'canvas')));
    await assertSucceeds(updateDoc(doc(as(P.c), 'channels', 'pub', 'canvas', 'b1'), { text: '고침', by: P.c.uid }));
    await assertFails(updateDoc(doc(as(P.c), 'channels', 'pub', 'canvas', 'b1'), { text: '사칭', by: P.b.uid }));
    await assertFails(setDoc(doc(as(P.b), 'channels', 'pub', 'canvas', 'b2'), blk(P.b, { t: 'img' })));
    await assertFails(setDoc(doc(as(P.b), 'channels', 'pub', 'canvas', 'b3'), blk(P.b, { x: 1 })));
    await assertFails(setDoc(doc(as(P.b), 'channels', 'pub', 'canvas', 'b4'), blk(P.b, { text: 'x'.repeat(2001) })));
    await assertFails(setDoc(doc(as(P.stranger), 'channels', 'pub', 'canvas', 'b5'), blk(P.stranger)));
    await assertFails(getDocs(collection(as(P.gone), 'channels', 'pub', 'canvas')));
    await assertSucceeds(deleteDoc(doc(as(P.a), 'channels', 'pub', 'canvas', 'b1')));
  });
  it('체크한 사람은 나로만 바꾸고, 남이 글만 고치면 그대로 둬요', async () => {
    await assertSucceeds(
      setDoc(doc(as(P.a), 'channels', 'pub', 'canvas', 'k1'), blk(P.a, { t: 'ck', done: true, doneBy: P.a.uid })),
    );
    await assertSucceeds(updateDoc(doc(as(P.b), 'channels', 'pub', 'canvas', 'k1'), { text: '고침', by: P.b.uid }));
    await assertFails(updateDoc(doc(as(P.b), 'channels', 'pub', 'canvas', 'k1'), { by: P.b.uid, doneBy: P.c.uid }));
    await assertSucceeds(
      updateDoc(doc(as(P.b), 'channels', 'pub', 'canvas', 'k1'), { by: P.b.uid, done: false, doneBy: P.b.uid }),
    );
  });
  it('비공개 채널·프로젝트 캔버스는 멤버만 (관리자도 못 봐요)', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'channels', 'sec', 'canvas', 'b1'), blk(P.a)));
    await assertSucceeds(getDocs(collection(as(P.a), 'channels', 'sec', 'canvas')));
    await assertFails(getDocs(collection(as(P.b), 'channels', 'sec', 'canvas')));
    await assertFails(getDocs(collection(as(P.boss), 'channels', 'sec', 'canvas')));
    await assertFails(getDocs(collection(as(P.owner), 'channels', 'sec', 'canvas')));
    await assertFails(setDoc(doc(as(P.b), 'channels', 'sec', 'canvas', 'b2'), blk(P.b)));
    await assertFails(deleteDoc(doc(as(P.b), 'channels', 'sec', 'canvas', 'b1')));
    await assertSucceeds(setDoc(doc(as(P.b), 'channels', 'proj', 'canvas', 'b1'), blk(P.b)));
    await assertFails(getDocs(collection(as(P.c), 'channels', 'proj', 'canvas')));
  });
  it('DM 캔버스는 대화에 든 사람만 (관리자·원제님도 못 봐요)', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'dms', 'uA_uB', 'canvas', 'b1'), blk(P.a)));
    await assertSucceeds(getDocs(collection(as(P.b), 'dms', 'uA_uB', 'canvas')));
    await assertFails(getDocs(collection(as(P.c), 'dms', 'uA_uB', 'canvas')));
    await assertFails(getDocs(collection(as(P.boss), 'dms', 'uA_uB', 'canvas')));
    await assertFails(getDocs(collection(as(P.owner), 'dms', 'uA_uB', 'canvas')));
    await assertFails(setDoc(doc(as(P.c), 'dms', 'uA_uB', 'canvas', 'b2'), blk(P.c)));
    await assertFails(deleteDoc(doc(as(P.c), 'dms', 'uA_uB', 'canvas', 'b1')));
  });
});

describe('알림 기기(토큰)', () => {
  it('본인만 넣고 보고 지워요', async () => {
    const tok = { t: 'fcm-token-a', at: serverTimestamp(), dev: 'PC' };
    await assertSucceeds(setDoc(doc(as(P.a), 'users', P.a.uid, 'tokens', 't1'), tok));
    await assertSucceeds(getDocs(collection(as(P.a), 'users', P.a.uid, 'tokens')));
    await assertFails(getDocs(collection(as(P.b), 'users', P.a.uid, 'tokens')));
    await assertFails(getDocs(collection(as(P.owner), 'users', P.a.uid, 'tokens')));
    await assertFails(setDoc(doc(as(P.b), 'users', P.a.uid, 'tokens', 't2'), tok));
    await assertFails(setDoc(doc(as(P.a), 'users', P.a.uid, 'tokens', 't3'), { ...tok, x: 1 }));
    await assertFails(setDoc(doc(as(P.stranger), 'users', P.stranger.uid, 'tokens', 't4'), tok));
    await assertSucceeds(deleteDoc(doc(as(P.a), 'users', P.a.uid, 'tokens', 't1')));
  });
});

describe('예약 보내기 · 나중에 알려줘', () => {
  const sc = (extra = {}) => ({
    k: 'c',
    cid: 'pub',
    th: '',
    text: '내일 오픈 전 확인',
    men: [],
    at: 1,
    st: 'wait',
    ...extra,
  });
  const rm = (extra = {}) => ({
    k: 'c',
    cid: 'pub',
    mid: 'm1',
    rid: '',
    text: '안녕',
    from: P.b.uid,
    at: 1,
    st: 'wait',
    ...extra,
  });
  it('예약은 본인만 넣고 보고 지우고, 앱은 보냄(sent)으로 못 바꿔요', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'users', P.a.uid, 'sched', 's1'), sc()));
    await assertSucceeds(getDocs(collection(as(P.a), 'users', P.a.uid, 'sched')));
    await assertFails(getDocs(collection(as(P.b), 'users', P.a.uid, 'sched')));
    await assertFails(setDoc(doc(as(P.b), 'users', P.a.uid, 'sched', 's2'), sc()));
    await assertFails(setDoc(doc(as(P.a), 'users', P.a.uid, 'sched', 's3'), sc({ st: 'sent' })));
    await assertFails(setDoc(doc(as(P.a), 'users', P.a.uid, 'sched', 's4'), sc({ uid: P.b.uid })));
    await assertSucceeds(updateDoc(doc(as(P.a), 'users', P.a.uid, 'sched', 's1'), { at: 2 }));
    await assertSucceeds(deleteDoc(doc(as(P.a), 'users', P.a.uid, 'sched', 's1')));
  });
  it('리마인더도 본인만', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'users', P.a.uid, 'rem', 'r1'), rm()));
    await assertFails(getDocs(collection(as(P.b), 'users', P.a.uid, 'rem')));
    await assertFails(setDoc(doc(as(P.b), 'users', P.a.uid, 'rem', 'r2'), rm()));
    await assertFails(setDoc(doc(as(P.a), 'users', P.a.uid, 'rem', 'r3'), rm({ text: 'x'.repeat(121) })));
    await assertFails(setDoc(doc(as(P.a), 'users', P.a.uid, 'rem', 'r4'), rm({ st: 'done' })));
  });
  it('앱은 활동에 리마인더(rem)를 직접 못 남겨요 (서버만)', async () => {
    await assertFails(
      setDoc(doc(as(P.b), 'users', P.a.uid, 'act', 'rem_x'), {
        t: 'rem',
        from: P.b.uid,
        k: 'c',
        cid: 'pub',
        mid: 'm1',
        rid: '',
        text: '',
        at: serverTimestamp(),
      }),
    );
  });
});

describe('시트 연동 데이터', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'conn', 'stock'), { sheetId: 'x', title: '재고' });
      await setDoc(doc(db, 'tables', 'stock'), { cols: ['a'], n: 1 });
      await setDoc(doc(db, 'tables', 'stock', 'rows', '0'), { j: '[]' });
      await setDoc(doc(db, 'sales', '2026-11-30'), { sales: 1 });
    });
  });
  it('연결 정보는 관리자만 보고, 아무도 앱에서 못 써요', async () => {
    await assertSucceeds(getDoc(doc(as(P.boss), 'conn', 'stock')));
    await assertFails(getDoc(doc(as(P.a), 'conn', 'stock')));
    await assertFails(setDoc(doc(as(P.boss), 'conn', 'stock'), { sheetId: 'y' }));
  });
  it('가져온 표·매출은 직원만 읽고, 쓰기는 막혀요', async () => {
    await assertSucceeds(getDoc(doc(as(P.a), 'tables', 'stock')));
    await assertSucceeds(getDocs(collection(as(P.a), 'tables', 'stock', 'rows')));
    await assertSucceeds(getDoc(doc(as(P.a), 'sales', '2026-11-30')));
    await assertFails(getDoc(doc(as(P.stranger), 'sales', '2026-11-30')));
    await assertFails(getDoc(doc(as(P.gone), 'tables', 'stock')));
    await assertFails(setDoc(doc(as(P.boss), 'sales', '2026-11-30'), { sales: 2 }));
    await assertFails(setDoc(doc(as(P.boss), 'tables', 'stock', 'rows', '0'), { j: 'x' }));
  });
});

describe('STOCK', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'inv', 'meta'), { n: 1, chunks: 1 });
      await setDoc(doc(db, 'inv', 'meta', 'rows', '0'), { j: '[]' });
    });
  });
  it('재고는 직원만 읽고 아무도 앱에서 못 써요', async () => {
    await assertSucceeds(getDoc(doc(as(P.a), 'inv', 'meta')));
    await assertSucceeds(getDocs(collection(as(P.a), 'inv', 'meta', 'rows')));
    await assertFails(getDoc(doc(as(P.stranger), 'inv', 'meta')));
    await assertFails(setDoc(doc(as(P.boss), 'inv', 'meta'), { n: 2 }));
  });
  it('최소 재고·유통기한은 직원 누구나, 정해진 칸만', async () => {
    const ok = { min: 3, exp: [{ d: '2026-12-31', q: 2 }], memo: '창고 위', by: P.a.uid, at: 1 };
    await assertSucceeds(setDoc(doc(as(P.a), 'stockx', '123'), ok));
    await assertSucceeds(getDoc(doc(as(P.b), 'stockx', '123')));
    await assertFails(setDoc(doc(as(P.a), 'stockx', '124'), { ...ok, by: P.b.uid }));
    await assertFails(setDoc(doc(as(P.a), 'stockx', '125'), { ...ok, min: -1 }));
    await assertFails(setDoc(doc(as(P.a), 'stockx', '126'), { ...ok, x: 1 }));
    /* 판매 중단 (2026-12-04) */
    await assertSucceeds(setDoc(doc(as(P.a), 'stockx', '127'), { ...ok, stop: true, stopAt: 1 }));
    await assertFails(setDoc(doc(as(P.a), 'stockx', '128'), { ...ok, stop: 'yes' }));
    await assertFails(setDoc(doc(as(P.stranger), 'stockx', '127'), { min: 1, by: P.stranger.uid }));
    /* 판매 재개: 다른 칸 없이 중단만 걸린 상품도 다른 직원이 풀 수 있어요 (지우지 않고 칸만 비움, 2026-12-15) */
    await assertSucceeds(setDoc(doc(as(P.a), 'stockx', '129'), { stop: true, stopAt: 1, by: P.a.uid, at: 1 }));
    await assertSucceeds(setDoc(doc(as(P.b), 'stockx', '129'), { by: P.b.uid, at: 2 }));
    /* 통째로 지우기는 관리자만 (2026-12-11 검수 A7) */
    await assertFails(deleteDoc(doc(as(P.b), 'stockx', '123')));
    await assertSucceeds(deleteDoc(doc(as(P.boss), 'stockx', '123')));
  });
});

describe('STOCK 발주', () => {
  const req = (p, extra = {}) => ({
    ch: '소담상회',
    lines: [{ n: '머그컵', q: 2 }],
    memo: '',
    st: 'open',
    by: p.uid,
    at: 1,
    ...extra,
  });
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'staff', 'md@sodam.test'), { name: 'MD', teams: ['MD'], active: true });
      await setDoc(doc(db, 'oreq', 'r1'), req(P.a));
    });
  });
  const md = { uid: 'uM', email: 'md@sodam.test' };
  it('직원 누구나 진행 중으로 요청, 남의 이름·다른 상태는 안 돼요', async () => {
    await assertSucceeds(setDoc(doc(as(P.b), 'oreq', 'n1'), req(P.b)));
    await assertFails(setDoc(doc(as(P.b), 'oreq', 'n2'), req(P.a)));
    await assertFails(setDoc(doc(as(P.b), 'oreq', 'n3'), req(P.b, { st: 'ordered' })));
    await assertFails(setDoc(doc(as(P.b), 'oreq', 'n4'), req(P.b, { lines: [] })));
    await assertFails(setDoc(doc(as(P.stranger), 'oreq', 'n5'), req(P.stranger)));
  });
  it('요청한 사람은 발주 전까지 고치고 취소, 다른 직원은 못 해요', async () => {
    await assertSucceeds(updateDoc(doc(as(P.a), 'oreq', 'r1'), { lines: [{ n: '머그컵', q: 3 }], memo: '급해요' }));
    await assertFails(updateDoc(doc(as(P.a), 'oreq', 'r1'), { st: 'ordered' }));
    await assertFails(updateDoc(doc(as(P.b), 'oreq', 'r1'), { memo: 'x' }));
    await assertFails(deleteDoc(doc(as(P.b), 'oreq', 'r1')));
    await assertSucceeds(deleteDoc(doc(as(P.a), 'oreq', 'r1')));
  });
  it('확인·발주 완료·발주서는 발주 담당(관리자·MD)만', async () => {
    await assertSucceeds(updateDoc(doc(as(md), 'oreq', 'r1'), { st: 'checked', chkBy: md.uid }));
    await assertSucceeds(updateDoc(doc(as(P.boss), 'oreq', 'r1'), { st: 'ordered' }));
    await assertFails(updateDoc(doc(as(P.a), 'oreq', 'r1'), { lines: [{ n: '머그컵', q: 9 }] }));
    await assertSucceeds(setDoc(doc(as(md), 'po', 'p1'), { title: '발주서', lines: [] }));
    await assertFails(setDoc(doc(as(P.b), 'po', 'p2'), { title: '발주서', lines: [] }));
    await assertSucceeds(getDoc(doc(as(P.b), 'po', 'p1')));
  });
});

describe('STOCK 입고', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'po', 'p1'), { title: '발주서', lines: [], st: 'open' });
    });
  });
  it('검수·작업은 직원 누구나, 새 발주서는 담당만(추가 입고분은 직원도)', async () => {
    await assertSucceeds(
      updateDoc(doc(as(P.a), 'po', 'p1'), { st: 'checking', lines: [{ n: 'x', q: 1, got: 1, st: 'ok' }] }),
    );
    await assertFails(setDoc(doc(as(P.a), 'po', 'p2'), { title: 'x', lines: [], st: 'open' }));
    await assertSucceeds(
      setDoc(doc(as(P.a), 'po', 'p3'), { title: 'x · 추가 입고 (2차)', parent: 'p1', lines: [], st: 'open' }),
    );
    await assertFails(deleteDoc(doc(as(P.a), 'po', 'p1')));
    /* 발주서 머리(업체·제목 등)는 직원이 못 바꿔요 (2026-12-11 검수 A7) */
    await assertFails(updateDoc(doc(as(P.a), 'po', 'p1'), { vendor: '다른 업체' }));
    await assertFails(updateDoc(doc(as(P.a), 'po', 'p1'), { title: 'x' }));
    await assertSucceeds(updateDoc(doc(as(P.a), 'po', 'p1'), { 'tasks.reg': { by: P.a.uid, at: 1 }, updatedAt: 1 }));
    await assertFails(updateDoc(doc(as(P.stranger), 'po', 'p1'), { st: 'done' }));
  });
  it('이슈·로스는 직원 누구나 기록, 지우기는 기록한 사람·담당', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'iss', 'i1'), { n: 'x', by: P.a.uid, st: 'open' }));
    await assertFails(setDoc(doc(as(P.a), 'iss', 'i2'), { n: 'x', by: P.b.uid }));
    await assertSucceeds(updateDoc(doc(as(P.b), 'iss', 'i1'), { st: 'done', res: '교환' }));
    await assertFails(deleteDoc(doc(as(P.b), 'iss', 'i1')));
    await assertSucceeds(setDoc(doc(as(P.b), 'loss', 'l1'), { n: 'x', q: 1, by: P.b.uid }));
    await assertSucceeds(deleteDoc(doc(as(P.b), 'loss', 'l1')));
    /* 로스 댓글(원제님 2026-12-21): 직원 누구나 cm 에 더함 · 직원 아니면 못 함 */
    await assertSucceeds(setDoc(doc(as(P.b), 'loss', 'l2'), { n: 'x', q: 1, by: P.b.uid }));
    await assertSucceeds(updateDoc(doc(as(P.a), 'loss', 'l2'), { cm: [{ id: 'c1', u: P.a.uid, t: '통화함', at: 1 }] }));
    await assertFails(updateDoc(doc(as(P.stranger), 'loss', 'l2'), { cm: [] }));
    await assertSucceeds(setDoc(doc(as(P.c), 'dpreq', 'd1'), { poId: 'p1', st: 'open' }));
    /* DP 요청 취소: 진열 전이면 직원도 지워요 · 진열을 마친 건 담당만 */
    await assertSucceeds(deleteDoc(doc(as(P.b), 'dpreq', 'd1')));
    await assertSucceeds(setDoc(doc(as(P.c), 'dpreq', 'd2'), { poId: 'p1', st: 'done' }));
    await assertFails(deleteDoc(doc(as(P.b), 'dpreq', 'd2')));
  });
  it('매뉴얼은 직원 모두 읽고, 관리자만 써요', async () => {
    const p = (x) => doc(as(x), 'manual', 'm1');
    await assertSucceeds(setDoc(p(P.boss), { g: 'shop', t: '근무', b: [] }));
    await assertSucceeds(getDoc(p(P.b)));
    await assertSucceeds(getDocs(collection(as(P.b), 'manual')));
    await assertFails(updateDoc(p(P.b), { t: '바꿈' }));
    await assertFails(setDoc(doc(as(P.b), 'manual', 'm2'), { t: 'x' }));
    await assertFails(deleteDoc(p(P.b)));
    await assertFails(getDoc(p(P.gone)));
    await assertFails(getDoc(p(P.stranger)));
    await assertSucceeds(deleteDoc(p(P.owner)));
  });
  it('재고 이동은 직원 누구나 기록·고치기, 기록한 사람은 못 바꾸고, 지우기는 기록한 사람·담당', async () => {
    const mv = (p, x = {}) => ({
      date: '2026-12-09',
      n: '머그컵',
      br: '소담',
      q: 3,
      smp: false,
      from: '창고',
      to: '소담상회',
      by: p.uid,
      at: 1,
      ...x,
    });
    await assertSucceeds(setDoc(doc(as(P.a), 'mv', 'm1'), mv(P.a)));
    await assertFails(setDoc(doc(as(P.a), 'mv', 'm2'), mv(P.b)));
    await assertFails(setDoc(doc(as(P.a), 'mv', 'm3'), mv(P.a, { q: 0 })));
    await assertFails(setDoc(doc(as(P.stranger), 'mv', 'm4'), mv(P.stranger)));
    await assertSucceeds(getDoc(doc(as(P.b), 'mv', 'm1')));
    await assertSucceeds(updateDoc(doc(as(P.b), 'mv', 'm1'), { q: 5, ub: P.b.uid }));
    await assertFails(updateDoc(doc(as(P.b), 'mv', 'm1'), { by: P.b.uid }));
    await assertFails(updateDoc(doc(as(P.b), 'mv', 'm1'), { q: -2 }));
    await assertFails(deleteDoc(doc(as(P.b), 'mv', 'm1')));
    await assertSucceeds(deleteDoc(doc(as(P.boss), 'mv', 'm1')));
    await assertSucceeds(setDoc(doc(as(P.b), 'mv', 'm5'), mv(P.b)));
    await assertSucceeds(deleteDoc(doc(as(P.b), 'mv', 'm5')));
  });
});

describe('VMD', () => {
  it('DP 기록·VMD 설정은 직원 누구나 (설정 지우기는 관리자만)', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'dplog', 'd1'), { brand: 'x', by: P.a.uid }));
    await assertFails(setDoc(doc(as(P.a), 'dplog', 'd2'), { brand: 'x', by: P.b.uid }));
    await assertSucceeds(updateDoc(doc(as(P.b), 'dplog', 'd1'), { result: '효과 있음' }));
    await assertFails(deleteDoc(doc(as(P.b), 'dplog', 'd1')));
    await assertSucceeds(deleteDoc(doc(as(P.boss), 'dplog', 'd1')));
  });
  it('갤러리: 직원 모두 올리고, 수정·삭제는 올린 사람과 관리자만 · 사진과 브랜드가 있어야 저장', async () => {
    const g = { by: P.a.uid, ph: [{ u: 'x' }], ch: [{ b: '가', items: [] }] },
      at = (p) => doc(as(p), 'gal', 'g1');
    await assertFails(setDoc(at(P.b), g));
    await assertFails(setDoc(at(P.a), { ...g, ph: [] }));
    await assertFails(setDoc(at(P.a), { ...g, ch: [] }));
    await assertSucceeds(setDoc(at(P.a), g));
    await assertSucceeds(getDoc(at(P.b)));
    await assertFails(getDoc(at(P.gone)));
    await assertFails(updateDoc(at(P.b), { memo: 'x' }));
    await assertSucceeds(updateDoc(at(P.a), { memo: 'x' }));
    await assertFails(updateDoc(at(P.a), { by: P.b.uid }));
    await assertFails(deleteDoc(at(P.b)));
    await assertSucceeds(deleteDoc(at(P.boss)));
  });
  it('VMD 설정', async () => {
    await assertSucceeds(getDoc(doc(as(P.a), 'vmd', 'cfg')));
    await assertSucceeds(setDoc(doc(as(P.a), 'vmd', 'cfg'), { zones: {} }));
    await assertSucceeds(setDoc(doc(as(P.boss), 'vmd', 'cfg'), { zones: {} }));
    await assertFails(setDoc(doc(as(P.gone), 'vmd', 'cfg'), { zones: {} }));
    await assertFails(deleteDoc(doc(as(P.a), 'vmd', 'cfg')));
    await assertSucceeds(deleteDoc(doc(as(P.boss), 'vmd', 'cfg')));
  });
  it('고객 동선: 직원이 본인 이름으로만 기록 (다시 보내기 가능), 지우기는 본인·관리자', async () => {
    const w = (u, o) => ({
      v: 1,
      date: '2026-12-29',
      start: 1,
      end: 2,
      party: 2,
      fr: false,
      st: false,
      pet: false,
      out: 'none',
      ev: [{ t: 'in', at: 1 }],
      z: {},
      by: u.uid,
      at: 2,
      ...o,
    });
    await assertSucceeds(setDoc(doc(as(P.a), 'walk', 'w1'), w(P.a)));
    await assertSucceeds(setDoc(doc(as(P.a), 'walk', 'w1'), w(P.a)));
    await assertFails(setDoc(doc(as(P.a), 'walk', 'w2'), w(P.b)));
    await assertFails(setDoc(doc(as(P.b), 'walk', 'w1'), w(P.b)));
    for (const o of [{ party: 0 }, { party: 5 }, { out: 'x' }, { ev: [] }, { end: 0 }, { date: '오늘' }])
      await assertFails(setDoc(doc(as(P.a), 'walk', 'w3'), w(P.a, o)));
    await assertSucceeds(getDoc(doc(as(P.b), 'walk', 'w1')));
    await assertFails(getDoc(doc(as(P.gone), 'walk', 'w1')));
    await assertFails(setDoc(doc(as(P.gone), 'walk', 'w4'), w(P.gone)));
    await assertFails(deleteDoc(doc(as(P.b), 'walk', 'w1')));
    await assertSucceeds(deleteDoc(doc(as(P.a), 'walk', 'w1')));
    await assertSucceeds(setDoc(doc(as(P.a), 'walk', 'w1'), w(P.a)));
    await assertSucceeds(deleteDoc(doc(as(P.boss), 'walk', 'w1')));
  });
  it('하루 배치 기록은 직원 읽기만 (쓰기는 서버만, 관리자도 못 씀)', async () => {
    await assertSucceeds(getDoc(doc(as(P.a), 'vmdday', '2026-12')));
    await assertFails(getDoc(doc(as(P.gone), 'vmdday', '2026-12')));
    await assertFails(setDoc(doc(as(P.a), 'vmdday', '2026-12'), { d: {} }));
    await assertFails(setDoc(doc(as(P.boss), 'vmdday', '2026-12'), { d: {} }));
    await assertSucceeds(getDoc(doc(as(P.a), 'vmdblk', '2026-12')));
    await assertFails(getDoc(doc(as(P.gone), 'vmdblk', '2026-12')));
    await assertFails(setDoc(doc(as(P.boss), 'vmdblk', '2026-12'), { d: {} }));
  });
});

describe('BOARD', () => {
  it('매출·KPI는 직원이 보고, KPI 목표·설정은 관리자만', async () => {
    await assertSucceeds(getDoc(doc(as(P.a), 'kpi', '2026-12')));
    await assertFails(setDoc(doc(as(P.a), 'kpi', '2026-12'), { auto: 'adv' }));
    await assertSucceeds(setDoc(doc(as(P.boss), 'kpi', '2026-12'), { auto: 'grow', t: {} }));
    await assertSucceeds(getDoc(doc(as(P.b), 'board', 'cfg')));
    await assertFails(setDoc(doc(as(P.b), 'board', 'cfg'), { closed: [] }));
    await assertSucceeds(setDoc(doc(as(P.boss), 'board', 'cfg'), { closed: [1] }));
    await assertSucceeds(getDoc(doc(as(P.a), 'sales', '2026-11-30')));
    await assertFails(setDoc(doc(as(P.boss), 'sales', '2026-11-30'), { sales: 1 }));
  });
});

describe('워크플로', () => {
  it('직원은 보기만, 관리자만 만들고 고쳐요', async () => {
    await assertSucceeds(
      setDoc(doc(as(P.boss), 'wf', 'w1'), { name: '주간 회의', on: true, trig: { k: 'sched' }, acts: [] }),
    );
    await assertSucceeds(getDoc(doc(as(P.a), 'wf', 'w1')));
    await assertFails(setDoc(doc(as(P.a), 'wf', 'w2'), { name: 'x', on: true }));
    await assertFails(updateDoc(doc(as(P.a), 'wf', 'w1'), { on: false }));
    await assertSucceeds(updateDoc(doc(as(P.boss), 'wf', 'w1'), { on: false }));
  });
  it('웹훅 주소(열쇠)는 관리자만 보고 만들어요', async () => {
    const k = 'k'.repeat(32);
    await assertSucceeds(setDoc(doc(as(P.boss), 'hooks', k), { name: '재고', kind: 'ch', cid: 'c1', on: true }));
    await assertFails(getDoc(doc(as(P.a), 'hooks', k)));
    await assertFails(setDoc(doc(as(P.a), 'hooks', 'x'.repeat(32)), { kind: 'ch' }));
    await assertSucceeds(getDoc(doc(as(P.boss), 'hooks', k)));
  });
});

describe('계정 PIN', () => {
  it('본인만 읽고 쓰고, 관리자도 못 봐요', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'users', P.a.uid, 'priv', 'pin'), { h: 'x', s: 'y' }));
    await assertSucceeds(getDoc(doc(as(P.a), 'users', P.a.uid, 'priv', 'pin')));
    await assertFails(getDoc(doc(as(P.b), 'users', P.a.uid, 'priv', 'pin')));
    await assertFails(getDoc(doc(as(P.boss), 'users', P.a.uid, 'priv', 'pin')));
    await assertFails(setDoc(doc(as(P.b), 'users', P.a.uid, 'priv', 'pin'), { h: 'z' }));
  });
});

describe('내 캘린더 구독 주소', () => {
  it('관리자도 앱에서는 못 읽고 못 써요 (서버만)', async () => {
    await assertFails(getDoc(doc(as(P.boss), 'calfeed', 'k'.repeat(32))));
    await assertFails(setDoc(doc(as(P.a), 'calfeed', 'k'.repeat(32)), { uid: P.a.uid }));
  });
});

describe('보고용 근무자 명단 주소', () => {
  it('관리자도 앱에서는 못 읽고 못 써요 (서버만)', async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), 'roster', 'r'.repeat(32)), { by: P.boss.uid }),
    );
    await assertFails(getDoc(doc(as(P.boss), 'roster', 'r'.repeat(32))));
    await assertFails(getDocs(collection(as(P.boss), 'roster')));
    await assertFails(setDoc(doc(as(P.boss), 'roster', 'n'.repeat(32)), { by: P.boss.uid }));
    await assertFails(deleteDoc(doc(as(P.boss), 'roster', 'r'.repeat(32))));
    await assertFails(getDoc(doc(as(P.a), 'roster', 'r'.repeat(32))));
  });
});

describe('토스플레이스 API 매출', () => {
  it('하루 요약은 직원 읽기 · 주문 원본·웹훅 기록은 서버만 · 상태는 관리자만', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'pos', 'sang'), { syncAt: 1 });
      await setDoc(doc(db, 'pos', 'sang', 'days', '2026-12-05'), { sales: 1000 });
      await setDoc(doc(db, 'pos', 'sang', 'orders', 'o1'), { j: '{}' });
      await setDoc(doc(db, 'tosswh', 'w1'), { at: 1 });
    });
    await assertSucceeds(getDoc(doc(as(P.a), 'pos', 'sang', 'days', '2026-12-05')));
    await assertFails(getDoc(doc(as(P.stranger), 'pos', 'sang', 'days', '2026-12-05')));
    await assertFails(setDoc(doc(as(P.boss), 'pos', 'sang', 'days', '2026-12-05'), { sales: 1 }));
    await assertFails(getDoc(doc(as(P.boss), 'pos', 'sang', 'orders', 'o1')));
    await assertFails(getDoc(doc(as(P.owner), 'tosswh', 'w1')));
    await assertFails(getDoc(doc(as(P.a), 'pos', 'sang')));
    await assertSucceeds(getDoc(doc(as(P.boss), 'pos', 'sang')));
    await assertFails(setDoc(doc(as(P.boss), 'pos', 'cfg'), { src: 'api' }));
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'pstock', 'meta'), { n: 1 }));
    await assertFails(getDoc(doc(as(P.owner), 'pstock', 'meta')));
    await assertFails(setDoc(doc(as(P.boss), 'pstock', 'meta', 'rows', '0'), { j: '[]' }));
  });
});

describe('캘린더 · 휴무 신청 · 내 일정·할 일', () => {
  const off = (p, extra = {}) => ({
    email: p.email,
    crew: 'c1',
    name: 'A',
    date: '2026-12-05',
    memo: '',
    st: 'wait',
    at: 1,
    by: p.uid,
    ...extra,
  });
  it('근무 명단·근무 배치·이벤트는 직원이 보고 관리자만 써요', async () => {
    await assertSucceeds(setDoc(doc(as(P.boss), 'cal', 'crew'), { list: [] }));
    await assertSucceeds(setDoc(doc(as(P.boss), 'shifts', '2026-12'), { d: {} }));
    await assertSucceeds(getDoc(doc(as(P.a), 'shifts', '2026-12')));
    await assertFails(setDoc(doc(as(P.a), 'shifts', '2026-12'), { d: {} }));
    await assertFails(setDoc(doc(as(P.a), 'cal', 'events'), { list: [] }));
    await assertFails(getDoc(doc(as(P.stranger), 'cal', 'crew')));
  });
  it('휴무 신청: 본인 것만 대기로 신청·취소, 승인은 관리자', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'offreq', 'o1'), off(P.a)));
    await assertFails(setDoc(doc(as(P.a), 'offreq', 'o2'), off(P.b, { by: P.a.uid })));
    await assertFails(setDoc(doc(as(P.a), 'offreq', 'o3'), off(P.a, { st: 'ok' })));
    await assertFails(updateDoc(doc(as(P.a), 'offreq', 'o1'), { st: 'ok' }));
    await assertSucceeds(updateDoc(doc(as(P.boss), 'offreq', 'o1'), { st: 'ok', dec: P.boss.uid, decAt: 1 }));
    await assertFails(updateDoc(doc(as(P.boss), 'offreq', 'o1'), { date: '2026-12-06' }));
    await assertFails(deleteDoc(doc(as(P.b), 'offreq', 'o1')));
    await assertSucceeds(deleteDoc(doc(as(P.a), 'offreq', 'o1')));
  });
  it('반차·Early Off 신청: 종류는 am·pm·early 만', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'offreq', 'h1'), off(P.a, { kind: 'am' })));
    await assertSucceeds(setDoc(doc(as(P.a), 'offreq', 'h2'), off(P.a, { kind: 'pm' })));
    await assertSucceeds(setDoc(doc(as(P.a), 'offreq', 'h4'), off(P.a, { kind: 'early' })));
    await assertFails(setDoc(doc(as(P.a), 'offreq', 'h3'), off(P.a, { kind: 'night' })));
  });
  it('연차·월차 (2026-12-14): 신청 종류는 ann·mon·free 만 · 설정은 관리자만 · 사람별 개수(hr.lv)는 관리자만', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'offreq', 'l1'), off(P.a, { lt: 'ann' })));
    await assertSucceeds(setDoc(doc(as(P.a), 'offreq', 'l2'), off(P.a, { lt: 'mon', kind: 'am' })));
    await assertSucceeds(setDoc(doc(as(P.a), 'offreq', 'l3'), off(P.a, { lt: 'free' })));
    await assertFails(setDoc(doc(as(P.a), 'offreq', 'l4'), off(P.a, { lt: 'gift' })));
    await assertFails(updateDoc(doc(as(P.a), 'offreq', 'l1'), { lt: 'free' }));
    await assertSucceeds(updateDoc(doc(as(P.boss), 'offreq', 'l1'), { lt: 'free' }));
    await assertSucceeds(setDoc(doc(as(P.boss), 'leave', 'cfg'), { on: true, ann: 15, mon: 1 }));
    await assertSucceeds(getDoc(doc(as(P.a), 'leave', 'cfg')));
    await assertFails(setDoc(doc(as(P.a), 'leave', 'cfg'), { on: false }));
    await assertFails(setDoc(doc(as(P.a), 'hr', P.a.email), { lv: { ann: 99 } }, { merge: true }));
    await assertSucceeds(setDoc(doc(as(P.boss), 'hr', P.a.email), { lv: { ann: 10 } }, { merge: true }));
    await assertSucceeds(getDoc(doc(as(P.a), 'hr', P.a.email)));
    await assertFails(getDoc(doc(as(P.b), 'hr', P.a.email)));
  });
  it('내 일정·할 일은 본인만 (관리자도 못 봐요)', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'users', P.a.uid, 'cal', 'e1'), { title: '병원' }));
    await assertSucceeds(setDoc(doc(as(P.a), 'users', P.a.uid, 'todo', 't1'), { title: '발주 확인' }));
    await assertFails(getDocs(collection(as(P.boss), 'users', P.a.uid, 'cal')));
    await assertFails(getDocs(collection(as(P.owner), 'users', P.a.uid, 'todo')));
    await assertFails(setDoc(doc(as(P.b), 'users', P.a.uid, 'todo', 't2'), { title: 'x' }));
  });
});

describe('메시지 위조 막기 (2026-12-02 검수)', () => {
  it('반응은 내 이름만 넣고 빼요 (남을 넣거나 빼지 못해요) · 이상한 이모지 열쇠는 안 돼요', async () => {
    const ref = doc(as(P.a), 'channels', 'pub', 'msgs', 'm1');
    await assertSucceeds(updateDoc(ref, { 're.ok': arrayUnion(P.a.uid), rk: 'ok' }));
    await assertFails(updateDoc(ref, { 're.ok': arrayUnion(P.c.uid), rk: 'ok' }));
    await assertFails(updateDoc(ref, { 're.heart': [P.a.uid, P.c.uid], rk: 'heart' }));
    await assertFails(updateDoc(ref, { ['re.x" onfocus="alert(1)']: arrayUnion(P.a.uid), rk: 'x" onfocus="alert(1)' }));
    await assertSucceeds(
      updateDoc(doc(as(P.c), 'channels', 'pub', 'msgs', 'm1'), { 're.ok': arrayUnion(P.c.uid), rk: 'ok' }),
    );
    await assertFails(updateDoc(ref, { 're.ok': arrayRemove(P.c.uid), rk: 'ok' }));
    await assertSucceeds(updateDoc(ref, { 're.ok': arrayRemove(P.a.uid), rk: 'ok' }));
    /* 이미 rk='ok' 가 적힌 문서에서 다른 이모지를 rk 없이 바꾸면 안 돼요 */
    await assertFails(updateDoc(ref, { 're.like': arrayUnion(P.a.uid) }));
    await assertFails(updateDoc(ref, { 're.ok': arrayUnion(P.a.uid), rk: 'like' }));
  });
  it('스레드 참여자(ru)는 나만 더해요', async () => {
    const ref = doc(as(P.a), 'channels', 'pub', 'msgs', 'm1');
    await assertSucceeds(updateDoc(ref, { ru: arrayUnion(P.a.uid) }));
    await assertFails(updateDoc(ref, { ru: arrayUnion(P.c.uid) }));
  });
  it('새 메시지에 봇·링크 미리보기·다른 sys 를 넣지 못해요', async () => {
    const db = as(P.a);
    const m = (x) => setDoc(doc(db, 'channels', 'pub', 'msgs', 'n' + Math.random()), { uid: P.a.uid, text: 'x', ...x });
    await assertSucceeds(m({ men: [], files: [], hasF: false }));
    await assertFails(m({ bot: { n: '급여 안내', k: 'hook' } }));
    await assertFails(m({ lp: [{ u: 'https://evil.test', t: '로그인' }] }));
    await assertFails(m({ sys: 'admin' }));
    await assertFails(m({ text: 'x'.repeat(4001) }));
    await assertSucceeds(setDoc(doc(as(P.a), 'dms', 'uA_uB', 'msgs', 'l1'), { uid: P.a.uid, text: '', sys: 'left' }));
  });
  it('내 메시지를 고칠 때 글쓴이·봇·미리보기는 못 바꿔요', async () => {
    const ref = doc(as(P.a), 'dms', 'uA_uB', 'msgs', 'm1');
    await assertSucceeds(updateDoc(ref, { text: '고침', ed: serverTimestamp(), men: [] }));
    await assertSucceeds(updateDoc(ref, { lpOff: true }));
    await assertFails(updateDoc(ref, { uid: P.b.uid }));
    await assertFails(updateDoc(ref, { bot: { n: '공지' } }));
    await assertFails(updateDoc(ref, { lp: [{ u: 'https://evil.test' }] }));
  });
  it('전달은 원래 메시지와 글쓴이·글이 맞고, 내가 볼 수 있는 곳에서만', async () => {
    const db = as(P.a);
    const fwd = (f) =>
      setDoc(doc(db, 'channels', 'pub', 'msgs', 'f' + Math.random()), { uid: P.a.uid, text: '', men: [], fwd: f });
    const ok = { uid: P.b.uid, text: '안녕', k: 'c', cid: 'pub', mid: 'm1', rid: '', at: null };
    await assertSucceeds(fwd(ok));
    await assertFails(fwd({ ...ok, uid: P.owner.uid }));
    await assertFails(fwd({ ...ok, text: '월급 올려 드려요' }));
    await assertFails(fwd({ ...ok, mid: 'nope' }));
    /* 비공개 채널 글: 멤버(A)만 전달, 멤버 아닌 B 는 못 해요 */
    const sec = { uid: P.a.uid, text: '멤버만', k: 'c', cid: 'sec', mid: 'm1', rid: '', at: null };
    await assertSucceeds(fwd(sec));
    await assertFails(
      setDoc(doc(as(P.b), 'channels', 'pub', 'msgs', 'fb'), { uid: P.b.uid, text: '', men: [], fwd: sec }),
    );
  });
});

describe('기록한 사람·추가 입고·예약 주소 (2026-12-02 3차 검수)', () => {
  it('이슈·로스·DP 기록의 기록한 사람(by)은 못 바꿔요', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'iss', 'i9'), { n: 'x', by: P.a.uid });
      await setDoc(doc(db, 'loss', 'l9'), { n: 'x', by: P.a.uid });
      await setDoc(doc(db, 'dplog', 'd9'), { brand: 'x', by: P.a.uid });
    });
    for (const c of ['iss', 'loss']) {
      const id = c === 'iss' ? 'i9' : 'l9';
      await assertSucceeds(updateDoc(doc(as(P.b), c, id), { memo: '확인' }));
      await assertFails(updateDoc(doc(as(P.b), c, id), { by: P.b.uid }));
    }
    await assertSucceeds(updateDoc(doc(as(P.b), 'dplog', 'd9'), { why: '메모' }));
    await assertFails(updateDoc(doc(as(P.b), 'dplog', 'd9'), { by: P.b.uid }));
  });
  it('로스 처리 단계·처리 완료는 직원 누구나 (원제님 2026-12-17) · 기록한 사람은 못 바꿔요', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'loss', 'l8'), { n: 'x', q: 1, by: P.a.uid });
    });
    await assertSucceeds(updateDoc(doc(as(P.b), 'loss', 'l8'), { vc: { by: P.b.uid, at: 1 }, ded: true, why: '고침' }));
    await assertSucceeds(updateDoc(doc(as(P.b), 'loss', 'l8'), { fin: { by: P.b.uid, at: 1 } }));
    await assertSucceeds(updateDoc(doc(as(P.a), 'loss', 'l8'), { fin: null }));
    await assertFails(updateDoc(doc(as(P.b), 'loss', 'l8'), { by: P.b.uid }));
    await assertFails(setDoc(doc(as(P.b), 'loss', 'l7'), { n: 'x', q: 1, by: P.a.uid }));
  });
  it('추가 입고 발주서는 부모 발주서가 실제로 있어야 해요', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'po', 'p1'), { st: 'issue', lines: [] });
    });
    await assertSucceeds(setDoc(doc(as(P.c), 'po', 'p2'), { parent: 'p1', st: 'open', lines: [] }));
    await assertFails(setDoc(doc(as(P.c), 'po', 'p3'), { parent: 'nope', st: 'open', lines: [] }));
  });
  it('예약 보내기의 대화 주소에 / 를 넣지 못해요', async () => {
    const ref = (id) => doc(as(P.a), 'users', P.a.uid, 'sched', id);
    const ok = { k: 'c', cid: 'pub', text: '안녕', at: Date.now() + 60000, st: 'wait' };
    await assertSucceeds(setDoc(ref('s1'), ok));
    await assertFails(setDoc(ref('s2'), { ...ok, cid: 'sec/msgs/m1' }));
  });
});

describe('API 키 (2026-12-03)', () => {
  it('키 원문(secrets)은 관리자·원제님도 앱에서 못 읽고 못 써요', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'secrets', 'weather'), { secret: 'abcd1234' });
    });
    await assertFails(getDoc(doc(as(P.owner), 'secrets', 'weather')));
    await assertFails(getDoc(doc(as(P.boss), 'secrets', 'weather')));
    await assertFails(setDoc(doc(as(P.owner), 'secrets', 'weather'), { secret: 'x' }));
  });
});

describe('업무 알림 설정 (2026-12-03)', () => {
  it('관리자만 읽고 써요', async () => {
    const ref = (p) => doc(as(p), 'bizn', 'cfg');
    await assertSucceeds(setDoc(ref(P.boss), { ch: { oreq: 'pub' } }));
    await assertSucceeds(getDoc(ref(P.owner)));
    await assertFails(getDoc(ref(P.a)));
    await assertFails(setDoc(ref(P.a), { ch: {} }));
  });
});

describe('서버 상태 sys/health (2026-12-11)', () => {
  it('관리자만 읽고, 아무도 앱에서 못 써요', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'sys', 'health'), { jobs: {} });
    });
    await assertSucceeds(getDoc(doc(as(P.boss), 'sys', 'health')));
    await assertSucceeds(getDoc(doc(as(P.owner), 'sys', 'health')));
    await assertFails(getDoc(doc(as(P.a), 'sys', 'health')));
    await assertFails(setDoc(doc(as(P.owner), 'sys', 'health'), { jobs: {} }));
  });
});

describe('🗳 투표 (2026-12-20)', () => {
  it('투표 표(polls)는 관리자도 못 봐요 · 내가 고른 것은 나만 · 투표 메시지는 앱이 못 만들고 못 바꿔요', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore();
      const poll = {
        q: '점심',
        o: [
          { t: '김밥', n: 1 },
          { t: '라면', n: 0 },
        ],
        anon: true,
        n: 1,
        by: P.a.uid,
      };
      await setDoc(doc(f, 'channels', 'pub', 'msgs', 'pv'), { uid: P.a.uid, text: '🗳 투표 · 점심', poll });
      await setDoc(doc(f, 'polls', 'pv'), { k: 'c', cid: 'pub', by: P.a.uid, anon: true });
      await setDoc(doc(f, 'polls', 'pv', 'v', P.b.uid), { o: [0] });
      await setDoc(doc(f, 'users', P.b.uid, 'pollv', 'pv'), { o: [0] });
    });
    await assertFails(getDoc(doc(as(P.owner), 'polls', 'pv')));
    await assertFails(getDoc(doc(as(P.owner), 'polls', 'pv', 'v', P.b.uid)));
    await assertFails(getDocs(collection(as(P.boss), 'polls', 'pv', 'v')));
    await assertFails(setDoc(doc(as(P.b), 'polls', 'pv', 'v', P.b.uid), { o: [1] }));
    await assertSucceeds(getDoc(doc(as(P.b), 'users', P.b.uid, 'pollv', 'pv')));
    await assertFails(getDoc(doc(as(P.a), 'users', P.b.uid, 'pollv', 'pv')));
    await assertFails(getDoc(doc(as(P.owner), 'users', P.b.uid, 'pollv', 'pv')));
    await assertFails(setDoc(doc(as(P.b), 'users', P.b.uid, 'pollv', 'pv'), { o: [1] }));
    // 메시지: 직접 poll 을 붙여 만들거나, 만든 사람이 표를 고치거나, 남이 반응처럼 고치지 못해요
    await assertFails(
      setDoc(doc(as(P.a), 'channels', 'pub', 'msgs', 'px'), { uid: P.a.uid, text: '가짜', at: 1, poll: { q: 'x' } }),
    );
    await assertFails(updateDoc(doc(as(P.a), 'channels', 'pub', 'msgs', 'pv'), { 'poll.n': 9 }));
    await assertFails(updateDoc(doc(as(P.b), 'channels', 'pub', 'msgs', 'pv'), { 'poll.n': 9 }));
    await assertSucceeds(getDoc(doc(as(P.b), 'channels', 'pub', 'msgs', 'pv')));
  });
});

describe('구글 캘린더 가져오기 (2026-12-03)', () => {
  it('비공개 주소(gcal)는 본인·관리자도 앱에서 못 읽고 못 써요 · 가져온 일정은 본인만', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore();
      await setDoc(doc(f, 'gcal', P.a.uid), { url: 'https://calendar.google.com/x' });
      await setDoc(doc(f, 'users', P.a.uid, 'priv', 'gcalev'), { list: [] });
    });
    await assertFails(getDoc(doc(as(P.a), 'gcal', P.a.uid)));
    await assertFails(getDoc(doc(as(P.owner), 'gcal', P.a.uid)));
    await assertFails(setDoc(doc(as(P.a), 'gcal', P.a.uid), { url: 'x' }));
    await assertSucceeds(getDoc(doc(as(P.a), 'users', P.a.uid, 'priv', 'gcalev')));
    await assertFails(getDoc(doc(as(P.b), 'users', P.a.uid, 'priv', 'gcalev')));
  });
});

describe('정산 (2026-12-04)', () => {
  it('PIN 을 넣은 사람(settleok.until 이 남음)만 st_* 를 읽고 써요', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore();
      await setDoc(doc(f, 'st_vendors', 'v1'), { name: '업체', account: '은행 123' });
      await setDoc(doc(f, 'settleok', P.a.uid), { until: Date.now() + 3600e3 });
      await setDoc(doc(f, 'settleok', P.b.uid), { until: Date.now() - 1000 });
      await setDoc(doc(f, 'st_meta', 'pin'), { set: true });
    });
    await assertSucceeds(getDoc(doc(as(P.a), 'st_vendors', 'v1')));
    await assertSucceeds(setDoc(doc(as(P.a), 'st_config', 'main'), { rate: 10 }));
    await assertFails(getDoc(doc(as(P.b), 'st_vendors', 'v1')));
    await assertFails(getDoc(doc(as(P.c), 'st_vendors', 'v1')));
    await assertFails(getDoc(doc(as(P.owner), 'st_vendors', 'v1')));
    /* 열림 기록은 본인만 읽고 아무도 못 써요 · st_meta 는 쓰기 불가 */
    await assertSucceeds(getDoc(doc(as(P.a), 'settleok', P.a.uid)));
    await assertFails(getDoc(doc(as(P.b), 'settleok', P.a.uid)));
    await assertFails(setDoc(doc(as(P.b), 'settleok', P.b.uid), { until: Date.now() + 9e9 }));
    await assertFails(setDoc(doc(as(P.a), 'st_meta', 'pin'), { set: false }));
    await assertSucceeds(getDoc(doc(as(P.owner), 'st_meta', 'pin')));
  });
});

describe('👥 PEOPLE: OKR · 직원 카드 · 근태 · 평가 · 면담 · 칭찬 (2026-12-08)', () => {
  const okrMe = (p, x = {}) => ({
    lv: 'me',
    vis: 'me',
    owner: p.email,
    by: p.uid,
    cyc: '2026-Q4',
    title: 'O',
    krs: [],
    st: 'on',
    ...x,
  });
  it('OKR: 직원은 개인 OKR 만 만들고, 남의 개인 OKR 은 못 봐요 · 회사 OKR 은 모두 봐요', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'okr', 'm1'), okrMe(P.a)));
    await assertFails(setDoc(doc(as(P.a), 'okr', 'c1'), okrMe(P.a, { lv: 'co', vis: 'all' })));
    await assertFails(setDoc(doc(as(P.a), 'okr', 'm2'), okrMe(P.b, { by: P.a.uid })));
    await assertFails(getDoc(doc(as(P.b), 'okr', 'm1')));
    await assertSucceeds(getDoc(doc(as(P.boss), 'okr', 'm1')));
    await assertSucceeds(
      setDoc(doc(as(P.boss), 'okr', 'c1'), okrMe(P.boss, { lv: 'co', vis: 'all', owner: P.a.email })),
    );
    await assertSucceeds(getDoc(doc(as(P.b), 'okr', 'c1')));
    await assertFails(updateDoc(doc(as(P.b), 'okr', 'c1'), { title: 'x' }));
    /* 담당자(a)는 값을 고치지만 보기 범위·담당은 못 바꿔요 */
    await assertSucceeds(updateDoc(doc(as(P.a), 'okr', 'c1'), { krs: [{ id: 'k', c: 3 }] }));
    await assertFails(updateDoc(doc(as(P.a), 'okr', 'm1'), { vis: 'all' }));
    await assertFails(updateDoc(doc(as(P.a), 'okr', 'm1'), { owner: P.b.email }));
    await assertFails(deleteDoc(doc(as(P.a), 'okr', 'c1')));
    await assertSucceeds(deleteDoc(doc(as(P.a), 'okr', 'm1')));
  });
  it('체크인: 담당자만 · 개인 OKR 체크인은 본인·관리자만 봐요', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'okr', 'm1'), okrMe(P.a)));
    const ck = (x = {}) => ({ okr: 'm1', owner: P.a.email, vis: 'me', by: P.a.uid, wk: '2026-12-07', vals: [], ...x });
    await assertSucceeds(setDoc(doc(as(P.a), 'okrck', 'k1'), ck()));
    await assertFails(setDoc(doc(as(P.a), 'okrck', 'k2'), ck({ vis: 'all' })));
    await assertFails(setDoc(doc(as(P.b), 'okrck', 'k3'), ck({ by: P.b.uid })));
    await assertFails(getDoc(doc(as(P.b), 'okrck', 'k1')));
    await assertSucceeds(getDoc(doc(as(P.boss), 'okrck', 'k1')));
    /* 댓글: 볼 수 있는 사람만 */
    await assertFails(setDoc(doc(as(P.b), 'okr', 'm1', 'cm', 'x'), { uid: P.b.uid, text: '굿' }));
    await assertSucceeds(setDoc(doc(as(P.boss), 'okr', 'm1', 'cm', 'x'), { uid: P.boss.uid, text: '굿' }));
  });
  it('OKR 참여자(2026-12-18): 개인 OKR·체크인·댓글을 봐요 · 고치기·체크인은 못 해요 · 기록은 담당자만', async () => {
    await assertSucceeds(setDoc(doc(as(P.a), 'okr', 'm1'), okrMe(P.a, { pp: [P.b.email] })));
    await assertSucceeds(getDoc(doc(as(P.b), 'okr', 'm1')));
    await assertFails(updateDoc(doc(as(P.b), 'okr', 'm1'), { title: 'x' }));
    await assertFails(updateDoc(doc(as(P.a), 'okr', 'm1'), { pp: 'x' }));
    const ck = (x = {}) => ({ okr: 'm1', owner: P.a.email, vis: 'me', by: P.a.uid, wk: '2026-12-14', vals: [], ...x });
    await assertFails(setDoc(doc(as(P.a), 'okrck', 'k0'), ck()));
    await assertSucceeds(setDoc(doc(as(P.a), 'okrck', 'k1'), ck({ pp: [P.b.email] })));
    await assertFails(setDoc(doc(as(P.b), 'okrck', 'k2'), ck({ pp: [P.b.email], by: P.b.uid })));
    await assertSucceeds(getDoc(doc(as(P.b), 'okrck', 'k1')));
    await assertSucceeds(setDoc(doc(as(P.b), 'okr', 'm1', 'cm', 'x'), { uid: P.b.uid, text: '굿' }));
    await assertSucceeds(
      setDoc(doc(as(P.a), 'okr', 'm1', 'log', 'l1'), { uid: P.a.uid, t: 'kr', text: '목표 40 → 45' }),
    );
    await assertFails(setDoc(doc(as(P.b), 'okr', 'm1', 'log', 'l2'), { uid: P.b.uid, t: 'kr', text: 'x' }));
    await assertFails(setDoc(doc(as(P.a), 'okr', 'm1', 'log', 'l3'), { uid: P.b.uid, t: 'kr', text: 'x' }));
    await assertSucceeds(getDoc(doc(as(P.b), 'okr', 'm1', 'log', 'l1')));
    await assertFails(updateDoc(doc(as(P.a), 'okr', 'm1', 'log', 'l1'), { text: 'y' }));
    /* 참여자가 아닌 사람은 못 봐요 */
    await assertSucceeds(updateDoc(doc(as(P.a), 'okr', 'm1'), { pp: [] }));
    await assertFails(getDoc(doc(as(P.b), 'okr', 'm1')));
    await assertFails(getDoc(doc(as(P.b), 'okr', 'm1', 'log', 'l1')));
  });
  it('직원 카드·관리자 메모·서류: 본인은 생일·비상 연락만, 관리자 메모는 관리자만', async () => {
    await assertSucceeds(setDoc(doc(as(P.boss), 'hr', P.a.email), { hire: '2026-01-01', ctype: 'part' }));
    await assertSucceeds(getDoc(doc(as(P.a), 'hr', P.a.email)));
    await assertFails(getDoc(doc(as(P.b), 'hr', P.a.email)));
    await assertSucceeds(
      updateDoc(doc(as(P.a), 'hr', P.a.email), { birth: '1999-01-01', emerg: { n: '엄마', p: '010' } }),
    );
    await assertFails(updateDoc(doc(as(P.a), 'hr', P.a.email), { al: 10 }));
    await assertFails(getDoc(doc(as(P.a), 'hrx', P.a.email)));
    await assertSucceeds(setDoc(doc(as(P.boss), 'hrx', P.a.email), { memo: '비공개' }));
    await assertSucceeds(setDoc(doc(as(P.a), 'hr', P.a.email, 'docs', 'd1'), { k: '보건증', by: P.a.uid }));
    await assertFails(getDoc(doc(as(P.b), 'hr', P.a.email, 'docs', 'd1')));
  });
  it('출퇴근: 본인 오늘 출근은 서버 시각으로 한 번 · 퇴근 한 번 · 남의 것은 못 봐요', async () => {
    const id = P.a.email + '_2026-12-08';
    await assertFails(setDoc(doc(as(P.a), 'att', id), { email: P.a.email, date: '2026-12-08', in: 1, by: P.a.uid }));
    await assertSucceeds(
      setDoc(doc(as(P.a), 'att', id), { email: P.a.email, date: '2026-12-08', in: serverTimestamp(), by: P.a.uid }),
    );
    await assertFails(
      setDoc(doc(as(P.b), 'att', 'x'), { email: P.a.email, date: '2026-12-08', in: serverTimestamp(), by: P.b.uid }),
    );
    await assertFails(getDoc(doc(as(P.b), 'att', id)));
    await assertSucceeds(updateDoc(doc(as(P.a), 'att', id), { out: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(P.a), 'att', id), { out: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as(P.boss), 'att', id), { out: 5, fix: P.boss.uid }));
  });
  it('출퇴근: GPS 확인을 켜면 직원은 직접 못 찍어요 (서버만) · 관리자는 고쳐요', async () => {
    const id = P.a.email + '_2026-12-09';
    await assertSucceeds(setDoc(doc(as(P.boss), 'people', 'cfg'), { geo: { on: true, lat: 37.5, lng: 127, r: 100 } }));
    await assertFails(
      setDoc(doc(as(P.a), 'att', id), { email: P.a.email, date: '2026-12-09', in: serverTimestamp(), by: P.a.uid }),
    );
    await assertSucceeds(
      setDoc(doc(as(P.boss), 'att', id), { email: P.a.email, date: '2026-12-09', in: 1, by: P.boss.uid }),
    );
    await assertFails(updateDoc(doc(as(P.a), 'att', id), { out: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(as(P.boss), 'people', 'cfg'), { geo: { on: false } }));
    await assertSucceeds(updateDoc(doc(as(P.a), 'att', id), { out: serverTimestamp() }));
  });
  it('출퇴근 고치기 요청: 본인이 대기로 · 남은 못 봐요 · 승인은 관리자 · 대기 중엔 지움', async () => {
    const ok = {
      email: P.a.email,
      date: '2026-12-08',
      in: '',
      out: '19:30',
      why: '퇴근 깜빡',
      st: 'wait',
      by: P.a.uid,
      at: 1,
    };
    await assertSucceeds(setDoc(doc(as(P.a), 'attfix', 'f1'), ok));
    await assertFails(setDoc(doc(as(P.a), 'attfix', 'f2'), Object.assign({}, ok, { st: 'ok' })));
    await assertFails(setDoc(doc(as(P.b), 'attfix', 'f3'), Object.assign({}, ok, { by: P.b.uid })));
    await assertFails(setDoc(doc(as(P.a), 'attfix', 'f4'), Object.assign({}, ok, { out: '19:30:00' })));
    await assertFails(setDoc(doc(as(P.a), 'attfix', 'f5'), Object.assign({}, ok, { x: 1 })));
    await assertFails(getDoc(doc(as(P.b), 'attfix', 'f1')));
    await assertSucceeds(getDoc(doc(as(P.a), 'attfix', 'f1')));
    await assertFails(updateDoc(doc(as(P.a), 'attfix', 'f1'), { st: 'ok' }));
    await assertSucceeds(updateDoc(doc(as(P.boss), 'attfix', 'f1'), { st: 'ok', dec: P.boss.uid, decAt: 2 }));
    await assertFails(deleteDoc(doc(as(P.a), 'attfix', 'f1')));
    await assertSucceeds(setDoc(doc(as(P.a), 'attfix', 'f6'), ok));
    await assertSucceeds(deleteDoc(doc(as(P.a), 'attfix', 'f6')));
  });
  it('평가: 자기 평가는 그 단계에서만 · 평가자 평가는 공유해야 본인이 봐요', async () => {
    await assertSucceeds(setDoc(doc(as(P.boss), 'evc', 'e1'), { name: '하반기', st: 'self', items: [] }));
    await assertFails(setDoc(doc(as(P.a), 'evc', 'e2'), { name: 'x' }));
    await assertSucceeds(setDoc(doc(as(P.a), 'evc', 'e1', 'self', P.a.email), { a: { 성과: 4 } }));
    await assertFails(setDoc(doc(as(P.a), 'evc', 'e1', 'self', P.b.email), { a: {} }));
    await assertFails(getDoc(doc(as(P.b), 'evc', 'e1', 'self', P.a.email)));
    await assertSucceeds(setDoc(doc(as(P.boss), 'evc', 'e1', 'mgr', P.a.email), { a: { 성과: 3 }, shared: false }));
    await assertFails(getDoc(doc(as(P.a), 'evc', 'e1', 'mgr', P.a.email)));
    await assertSucceeds(updateDoc(doc(as(P.boss), 'evc', 'e1', 'mgr', P.a.email), { shared: true }));
    await assertSucceeds(getDoc(doc(as(P.a), 'evc', 'e1', 'mgr', P.a.email)));
    await assertFails(setDoc(doc(as(P.a), 'evc', 'e1', 'mgr', P.a.email), { a: { 성과: 5 } }));
    await assertSucceeds(updateDoc(doc(as(P.boss), 'evc', 'e1'), { st: 'mgr' }));
    await assertFails(setDoc(doc(as(P.a), 'evc', 'e1', 'self', P.a.email), { a: { 성과: 5 } }));
  });
  it('1:1 면담·칭찬·체크리스트', async () => {
    await assertSucceeds(setDoc(doc(as(P.boss), 'oo', 'o1'), { email: P.a.email, date: '2026-12-10', agenda: [] }));
    await assertFails(setDoc(doc(as(P.a), 'oo', 'o2'), { email: P.a.email }));
    await assertSucceeds(updateDoc(doc(as(P.a), 'oo', 'o1'), { agenda: [{ t: '휴무 이야기' }] }));
    await assertFails(updateDoc(doc(as(P.a), 'oo', 'o1'), { email: P.b.email }));
    await assertFails(getDoc(doc(as(P.b), 'oo', 'o1')));
    await assertSucceeds(setDoc(doc(as(P.boss), 'oo', 'o1', 'px', 'm'), { memo: '비공개' }));
    await assertFails(getDoc(doc(as(P.a), 'oo', 'o1', 'px', 'm')));
    await assertSucceeds(setDoc(doc(as(P.a), 'kudo', 'k1'), { from: P.a.uid, to: P.b.email, text: '고마워요', at: 1 }));
    await assertFails(setDoc(doc(as(P.a), 'kudo', 'k2'), { from: P.b.uid, to: P.a.email, text: '셀프', at: 1 }));
    /* 여러 명·모두에게 (2026-12-24) */
    const kd = (o) => Object.assign({ from: P.a.uid, to: '', text: '고마워요', at: 1 }, o);
    await assertSucceeds(setDoc(doc(as(P.a), 'kudo', 'k3'), kd({ tos: [P.b.email, P.c.email] })));
    await assertSucceeds(setDoc(doc(as(P.a), 'kudo', 'k4'), kd({ tos: [P.b.email, P.c.email], all: true })));
    await assertFails(setDoc(doc(as(P.a), 'kudo', 'k5'), kd({ tos: [P.b.email] })));
    await assertFails(setDoc(doc(as(P.a), 'kudo', 'k5'), kd({ tos: 'x' })));
    await assertFails(setDoc(doc(as(P.a), 'kudo', 'k5'), kd({ to: P.b.email, tos: [P.b.email, P.c.email] })));
    await assertFails(setDoc(doc(as(P.a), 'kudo', 'k5'), kd({ to: P.b.email, all: true })));
    await assertFails(setDoc(doc(as(P.b), 'kudo', 'k5'), kd({ tos: [P.b.email, P.c.email] })));
    await assertSucceeds(getDocs(query(collection(as(P.b), 'kudo'), where('tos', 'array-contains', P.b.email))));
    await assertSucceeds(getDoc(doc(as(P.b), 'kudo', 'k1')));
    await assertFails(deleteDoc(doc(as(P.b), 'kudo', 'k1')));
    /* 칭찬 댓글: 직원 누구나 · 내 이름으로만 · 있는 칭찬에만 · 글이나 사진 하나는 있어야 · 고치기 없음 */
    const cm = (o) => Object.assign({ k: 'k1', uid: P.b.uid, text: '👏', ph: [], at: 1 }, o);
    await assertSucceeds(setDoc(doc(as(P.b), 'kudocm', 'x1'), cm()));
    await assertSucceeds(
      setDoc(doc(as(P.b), 'kudocm', 'x2'), cm({ text: '', ph: [{ u: 'https://x', p: 'stock/kudo/uB/1.jpg' }] })),
    );
    await assertFails(setDoc(doc(as(P.b), 'kudocm', 'x3'), cm({ uid: P.a.uid })));
    await assertFails(setDoc(doc(as(P.b), 'kudocm', 'x3'), cm({ k: '없음' })));
    await assertFails(setDoc(doc(as(P.b), 'kudocm', 'x3'), cm({ text: '' })));
    await assertFails(setDoc(doc(as(P.b), 'kudocm', 'x3'), cm({ text: 'ㅋ'.repeat(301) })));
    await assertFails(setDoc(doc(as(P.b), 'kudocm', 'x3'), cm({ ph: [1, 2, 3, 4, 5] })));
    await assertFails(setDoc(doc(as(P.stranger), 'kudocm', 'x3'), cm({ uid: P.stranger.uid })));
    await assertSucceeds(getDoc(doc(as(P.a), 'kudocm', 'x1')));
    await assertFails(getDoc(doc(as(P.stranger), 'kudocm', 'x1')));
    await assertFails(updateDoc(doc(as(P.b), 'kudocm', 'x1'), { text: '바꿈' }));
    await assertFails(deleteDoc(doc(as(P.c), 'kudocm', 'x1')));
    await assertSucceeds(deleteDoc(doc(as(P.b), 'kudocm', 'x1')));
    await assertSucceeds(deleteDoc(doc(as(P.a), 'kudocm', 'x2'))); /* 칭찬을 보낸 사람 (칭찬과 같이 지울 때) */
    await assertSucceeds(setDoc(doc(as(P.boss), 'cl', P.a.email), { on: [{ t: '계약서', done: false }], off: [] }));
    await assertSucceeds(updateDoc(doc(as(P.a), 'cl', P.a.email), { on: [{ t: '계약서', done: true }] }));
    await assertFails(updateDoc(doc(as(P.a), 'cl', P.a.email), { off: [{ t: 'x', done: true }] }));
    await assertFails(getDoc(doc(as(P.b), 'cl', P.a.email)));
    await assertFails(setDoc(doc(as(P.a), 'people', 'cfg'), { off: {} }));
    await assertSucceeds(getDoc(doc(as(P.a), 'people', 'cfg')));
  });
});
