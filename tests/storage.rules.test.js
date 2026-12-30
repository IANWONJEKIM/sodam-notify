// Storage(사진·파일) 보안 규칙 테스트 · 대화를 볼 수 있는 사람만 보고, 본인 칸에만 올려요
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';

const P = {
  a: { uid: 'uA', email: 'a@sodam.test' }, // 비공개 채널 멤버
  b: { uid: 'uB', email: 'b@sodam.test' },
  c: { uid: 'uC', email: 'c@sodam.test' }, // DM 밖 사람
  boss: { uid: 'uD', email: 'admin@sodam.test' },
  gone: { uid: 'uE', email: 'gone@sodam.test' },
  stranger: { uid: 'uZ', email: 'z@sodam.test' },
};
let env;
const st = (p) => env.authenticatedContext(p.uid, { email: p.email, email_verified: true }).storage();
const bytes = (n = 10) => new Uint8Array(n);
const img = { contentType: 'image/jpeg' };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-sodam',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
    storage: { rules: readFileSync('storage.rules', 'utf8'), host: '127.0.0.1', port: 9199 },
  });
});
afterAll(async () => env && env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const p of [P.a, P.b, P.c]) await setDoc(doc(db, 'staff', p.email), { name: p.uid, active: true });
    await setDoc(doc(db, 'staff', P.boss.email), { name: 'boss', admin: true, active: true });
    await setDoc(doc(db, 'staff', P.gone.email), { name: 'gone', active: false });
    await setDoc(doc(db, 'channels', 'pub'), { name: '전체', priv: false });
    await setDoc(doc(db, 'channels', 'sec'), { name: '비밀', priv: true, mem: [P.a.email] });
    await setDoc(doc(db, 'dms', 'uA_uB'), { m: ['uA', 'uB'] });
    const s = ctx.storage();
    await uploadBytes(ref(s, 'chat/c/sec/uA/f1'), bytes(), img);
    await uploadBytes(ref(s, 'chat/d/uA_uB/uA/f1'), bytes(), img);
    await uploadBytes(ref(s, 'chat/c/pub/uB/f1'), bytes(), img);
  });
});

describe('사진·파일 (Storage)', () => {
  it('공개 채널: 직원은 올리고 보고, 등록 안 된·막힌 사람은 못 해요', async () => {
    await assertSucceeds(uploadBytes(ref(st(P.a), 'chat/c/pub/uA/f2'), bytes(), img));
    await assertSucceeds(getBytes(ref(st(P.c), 'chat/c/pub/uB/f1')));
    await assertFails(getBytes(ref(st(P.stranger), 'chat/c/pub/uB/f1')));
    await assertFails(getBytes(ref(st(P.gone), 'chat/c/pub/uB/f1')));
    await assertFails(uploadBytes(ref(st(P.stranger), 'chat/c/pub/uZ/f2'), bytes(), img));
  });
  it('남의 칸에는 못 올리고, 남의 것도 못 지워요', async () => {
    await assertFails(uploadBytes(ref(st(P.a), 'chat/c/pub/uB/f9'), bytes(), img));
    await assertFails(deleteObject(ref(st(P.a), 'chat/c/pub/uB/f1')));
    await assertSucceeds(deleteObject(ref(st(P.b), 'chat/c/pub/uB/f1')));
  });
  it('비공개 채널은 멤버만 (관리자도 못 봐요)', async () => {
    await assertSucceeds(getBytes(ref(st(P.a), 'chat/c/sec/uA/f1')));
    await assertFails(getBytes(ref(st(P.b), 'chat/c/sec/uA/f1')));
    await assertFails(getBytes(ref(st(P.boss), 'chat/c/sec/uA/f1')));
    await assertFails(uploadBytes(ref(st(P.b), 'chat/c/sec/uB/f2'), bytes(), img));
  });
  it('DM은 두 사람만', async () => {
    await assertSucceeds(getBytes(ref(st(P.b), 'chat/d/uA_uB/uA/f1')));
    await assertSucceeds(uploadBytes(ref(st(P.b), 'keep/d/uA_uB/uB/f2'), bytes(), img));
    await assertFails(getBytes(ref(st(P.c), 'chat/d/uA_uB/uA/f1')));
    await assertFails(getBytes(ref(st(P.boss), 'chat/d/uA_uB/uA/f1')));
    await assertFails(uploadBytes(ref(st(P.c), 'chat/d/uA_uB/uC/f2'), bytes(), img));
  });
  it('STOCK 사진: 직원이 보고 본인 칸에만, 사진만', async () => {
    await assertSucceeds(uploadBytes(ref(st(P.a), 'stock/iss/uA/p1.jpg'), bytes(), img));
    await assertSucceeds(getBytes(ref(st(P.b), 'stock/iss/uA/p1.jpg')));
    await assertFails(uploadBytes(ref(st(P.a), 'stock/iss/uB/p2.jpg'), bytes(), img));
    await assertFails(uploadBytes(ref(st(P.a), 'stock/po/uA/p3.jpg'), bytes(), img));
    await assertSucceeds(uploadBytes(ref(st(P.a), 'stock/dp/uA/p5.jpg'), bytes(), img));
    await assertSucceeds(uploadBytes(ref(st(P.a), 'stock/kudo/uA/k1.jpg'), bytes(), img));
    await assertFails(uploadBytes(ref(st(P.b), 'stock/kudo/uA/k2.jpg'), bytes(), img));
    await assertFails(uploadBytes(ref(st(P.a), 'stock/loss/uA/p4.txt'), bytes(), { contentType: 'text/plain' }));
    await assertFails(getBytes(ref(st(P.stranger), 'stock/iss/uA/p1.jpg')));
  });
  it('프로필 사진: 직원이 보고 본인 칸에만, 2MB 아래 사진만', async () => {
    await assertSucceeds(uploadBytes(ref(st(P.a), 'prof/uA/1.jpg'), bytes(), img));
    await assertSucceeds(getBytes(ref(st(P.b), 'prof/uA/1.jpg')));
    await assertFails(getBytes(ref(st(P.stranger), 'prof/uA/1.jpg')));
    await assertFails(uploadBytes(ref(st(P.b), 'prof/uA/2.jpg'), bytes(), img));
    await assertFails(uploadBytes(ref(st(P.a), 'prof/uA/3.txt'), bytes(), { contentType: 'text/plain' }));
    await assertFails(uploadBytes(ref(st(P.a), 'prof/uA/4.jpg'), bytes(2 * 1024 * 1024 + 1), img));
    await assertFails(deleteObject(ref(st(P.b), 'prof/uA/1.jpg')));
    await assertSucceeds(deleteObject(ref(st(P.a), 'prof/uA/1.jpg')));
  });
  it('PEOPLE 서류함: 본인과 관리자만', async () => {
    await assertSucceeds(uploadBytes(ref(st(P.a), 'hr/' + P.a.email + '/d1.pdf'), bytes(), img));
    await assertFails(getBytes(ref(st(P.b), 'hr/' + P.a.email + '/d1.pdf')));
    await assertSucceeds(getBytes(ref(st(P.boss), 'hr/' + P.a.email + '/d1.pdf')));
    await assertFails(uploadBytes(ref(st(P.b), 'hr/' + P.a.email + '/d2.pdf'), bytes(), img));
    await assertSucceeds(uploadBytes(ref(st(P.boss), 'hr/' + P.a.email + '/d3.pdf'), bytes(), img));
  });
  it('매뉴얼 사진·PDF: 직원 모두 보고, 관리자만 올리고 지워요', async () => {
    const pdf = { contentType: 'application/pdf' };
    await assertSucceeds(uploadBytes(ref(st(P.boss), 'manual/p1/a.jpg'), bytes(), img));
    await assertSucceeds(uploadBytes(ref(st(P.boss), 'manual/p1/b.pdf'), bytes(), pdf));
    await assertFails(uploadBytes(ref(st(P.boss), 'manual/p1/c.html'), bytes(), { contentType: 'text/html' }));
    await assertFails(uploadBytes(ref(st(P.b), 'manual/p1/d.jpg'), bytes(), img));
    await assertSucceeds(getBytes(ref(st(P.b), 'manual/p1/a.jpg')));
    await assertFails(getBytes(ref(st(P.stranger), 'manual/p1/a.jpg')));
    await assertFails(deleteObject(ref(st(P.b), 'manual/p1/a.jpg')));
    await assertSucceeds(deleteObject(ref(st(P.boss), 'manual/p1/a.jpg')));
  });
  it('50MB 넘는 파일과 정해지지 않은 곳은 안 돼요 (50MB 아래는 돼요)', async () => {
    await assertSucceeds(uploadBytes(ref(st(P.a), 'chat/c/pub/uA/mid'), bytes(11 * 1024 * 1024), img));
    await assertFails(uploadBytes(ref(st(P.a), 'chat/c/pub/uA/big'), bytes(50 * 1024 * 1024 + 1), img));
    await assertFails(uploadBytes(ref(st(P.a), 'other/c/pub/uA/f'), bytes(), img));
    await assertFails(uploadBytes(ref(st(P.a), 'f'), bytes(), img));
  });
});
