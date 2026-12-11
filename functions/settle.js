/* 💰 정산 서버 (원제님 2026-12-04) — 예전 정산 아티팩트를 BOARD → 정산 안으로 옮기며, 아티팩트가 쓰던 것을 서버가 대신해요.
   · PIN: 관리자가 관리자 탭에서 정해요(secrets/settle_pin {salt, h}). 맞으면 settleok/{uid} {until} → 규칙이 st_* 문서를 이 사람에게만 열어요.
   · 시트 읽기: 예전 앱이 읽던 시트·범위만(settlerules.SHEETS, 읽기만).
   · 메일: 회사 공용 Gmail(ominbpt@gmail.com) + 앱 비밀번호(secrets/settle_mail {user, pass}) → SMTP 로 보내요. */
import { getFirestore } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { randomBytes } from 'crypto';
import nodemailer from 'nodemailer';
import { dataPath, sheetValues } from './sheets.js';
import { OWNER } from './owner.js';
import {
  sheetOk,
  pinHash,
  pinOk,
  OPEN_MS,
  TRY_MAX,
  TRY_WIN,
  mailCheck,
  mailOk,
  RT_ID,
  RT_LINES,
  RT_ORD,
  SETTLE_CUT,
  mixRT,
  settleCmp,
} from './settlerules.js';

const db = () => getFirestore();
/* index.js 의 setGlobalOptions 보다 먼저 읽혀서 지역을 직접 적어요 */
const R = { region: 'asia-northeast3', maxInstances: 5 };
const EMU = process.env.FUNCTIONS_EMULATOR === 'true';
const MAIL_USER = 'ominbpt@gmail.com';
/* 받는 사람에게 보이는 보내는 사람 (원제님 2026-12-04): semd@omin.co.kr
   · ominbpt Gmail 에 '다른 주소에서 메일 보내기'로 등록돼 있어야 그대로 나가요(아니면 Gmail 이 ominbpt 로 바꿔요) */
const FROM_DEF = 'semd@omin.co.kr';
const NAME_DEF = '소담상회';

function emailOf(req) {
  return req.auth && req.auth.token && req.auth.token.email_verified
    ? String(req.auth.token.email || '').toLowerCase()
    : '';
}
async function staffOf(req) {
  const e = emailOf(req);
  if (!e) return null;
  if (e === OWNER) return { admin: true };
  const st = (
    await db()
      .doc('staff/' + e)
      .get()
  ).data();
  return st && st.active !== false ? st : null;
}
async function needStaff(req) {
  const st = await staffOf(req);
  if (!st) throw new HttpsError('permission-denied', '직원만 쓸 수 있어요');
  return st;
}
async function needAdmin(req) {
  const st = await needStaff(req);
  if (!(st.admin === true || emailOf(req) === OWNER))
    throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
}
/* PIN 으로 열린 사람만 */
async function needOpen(req) {
  await needStaff(req);
  const o = (
    await db()
      .doc('settleok/' + req.auth.uid)
      .get()
  ).data();
  if (!o || !(o.until > Date.now())) throw new HttpsError('permission-denied', '정산 PIN 을 다시 넣어 주세요');
}
const secret = (k) => db().doc(dataPath('secrets/' + k));

/* 관리자: 정산 PIN 정하기·바꾸기 */
export const settlePinSet = onCall(R, async (req) => {
  await needAdmin(req);
  const pin = String((req.data || {}).pin || '');
  if (!pinOk(pin)) return { err: '숫자 4자리를 넣어 주세요' };
  const salt = randomBytes(12).toString('hex');
  await secret('settle_pin').set({ salt, h: pinHash(salt, pin), at: Date.now(), by: req.auth.uid });
  /* 바꾸면 이미 열려 있던 사람도 다시 넣어야 해요 */
  const s = await db().collection(dataPath('settleok')).get();
  await Promise.all(s.docs.map((d) => d.ref.delete()));
  await db().doc(dataPath('st_meta/pin')).set({ set: true, at: Date.now() });
  return { ok: true };
});

/* 직원: PIN 넣기 → 12시간 열림 (10분에 5번까지) */
export const settleUnlock = onCall(R, async (req) => {
  await needStaff(req);
  /* 잠그기: 이 사람의 열림을 바로 닫아요 */
  if ((req.data || {}).lock) {
    await db()
      .doc('settleok/' + req.auth.uid)
      .set({ until: 0 }, { merge: true });
    return { ok: true };
  }
  const pin = String((req.data || {}).pin || '');
  const p = (await secret('settle_pin').get()).data();
  if (!p) return { err: '관리자가 아직 정산 PIN 을 정하지 않았어요' };
  const ref = db().doc(dataPath('settleok/' + req.auth.uid));
  const now = Date.now();
  const cur = (await ref.get()).data() || {};
  const fails = (cur.fails || []).filter((t) => t > now - TRY_WIN);
  if (fails.length >= TRY_MAX) return { err: '여러 번 틀렸어요. 10분 뒤에 다시 해 주세요' };
  if (!pinOk(pin) || pinHash(p.salt, pin) !== p.h) {
    fails.push(now);
    await ref.set({ until: 0, fails });
    return {
      err: 'PIN 이 맞지 않아요' + (TRY_MAX - fails.length > 0 ? ' (' + (TRY_MAX - fails.length) + '번 남음)' : ''),
    };
  }
  await ref.set({ until: now + OPEN_MS, fails: [], at: now });
  return { ok: true, until: now + OPEN_MS };
});

/* 시트 읽기 (예전 앱의 Google Sheets get_values 대신) → {payload:{values}} */
export const settleSheet = onCall({ ...R, timeoutSeconds: 60, memory: '512MiB' }, async (req) => {
  await needOpen(req);
  const id = String((req.data || {}).spreadsheetId || ''),
    range = String((req.data || {}).range || '');
  if (!sheetOk(id, range)) throw new HttpsError('invalid-argument', '읽을 수 없는 시트예요');
  try {
    const v = await sheetValues(id, range);
    /* 실시간 매출: 출처가 API 면 SETTLE_CUT 부터는 토스플레이스 API 주문으로 (원제님 2026-12-05) */
    if (id === RT_ID && (await settleSrcOf()) === 'api')
      return { payload: { values: mixRT(range, v, await apiOrders(SETTLE_CUT), SETTLE_CUT) }, src: 'api' };
    return { payload: { values: v } };
  } catch (e) {
    logger.warn('정산 시트 읽기 실패', { id, range, e: String(e) });
    throw new HttpsError('unavailable', '시트를 읽지 못했어요');
  }
});

/* ── 정산 매출 출처 (pos/cfg.settle: 'sheet' | 'api') ── */
const cfgRef = () => db().doc(dataPath('pos/cfg'));
async function settleSrcOf() {
  return ((await cfgRef().get()).data() || {}).settle === 'api' ? 'api' : 'sheet';
}
/* 소담상회 API 주문 (from 영업일부터) → [{row, lines}] (시트와 같은 칸 모양 · 서버가 저장할 때 만듦) */
async function apiOrders(from, to) {
  let q = db().collection(dataPath('pos/sang/orders')).where('d', '>=', from);
  if (to) q = q.where('d', '<=', to);
  const s = await q.get();
  const out = [];
  s.forEach(function (doc) {
    try {
      const x = JSON.parse(doc.data().j);
      if (x && Array.isArray(x.row)) out.push({ row: x.row, lines: x.lines || [] });
    } catch {
      /* 깨진 줄은 건너뜀 */
    }
  });
  return out;
}
const kstDay = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
/* 관리자: 출처 보기·바꾸기 + 시트 vs API 비교(SETTLE_CUT ~ 어제, 정산 계산 그대로) */
export const settleSrc = onCall({ ...R, timeoutSeconds: 120, memory: '512MiB' }, async (req) => {
  await needAdmin(req);
  const d = req.data || {};
  if (d.act === 'set') {
    const src = d.src === 'api' ? 'api' : 'sheet';
    await cfgRef().set({ settle: src, settleAt: Date.now(), settleBy: req.auth.uid }, { merge: true });
    return { ok: true, src };
  }
  const to = kstDay(Date.now() - 864e5);
  const out = { src: await settleSrcOf(), cut: SETTLE_CUT, to };
  if (to < SETTLE_CUT) return out;
  try {
    const [L, O, api] = await Promise.all([
      sheetValues(RT_ID, RT_LINES),
      sheetValues(RT_ID, RT_ORD),
      apiOrders(SETTLE_CUT, to),
    ]);
    const aL = [],
      aO = [];
    api.forEach(function (x) {
      aO.push(x.row.slice(0, 9));
      x.lines.forEach((l) => aL.push(l.slice(0, 10)));
    });
    out.cmp = settleCmp(L, O, aL, aO, SETTLE_CUT, to);
  } catch (e) {
    logger.warn('정산 비교 실패', { e: String(e) });
    out.err = '비교하지 못했어요 · ' + String((e && e.message) || e).slice(0, 120);
  }
  return out;
});

async function transport() {
  const s = (await secret('settle_mail').get()).data();
  if (!s || !s.pass) return null;
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: s.user || MAIL_USER, pass: s.pass },
  });
}
async function sendOne(tr, a) {
  const s = (await secret('settle_mail').get()).data() || {};
  const addr = s.from || FROM_DEF,
    nm = String(s.name != null ? s.name : NAME_DEF).replace(/["<>\r\n]/g, '');
  return tr.sendMail({
    from: nm ? '"' + nm + '" <' + addr + '>' : addr,
    replyTo: addr,
    to: a.to.join(', '),
    subject: String(a.subject),
    text: String(a.body || ''),
    attachments: (a.attachments || []).map((x) => ({
      filename: String(x.filename),
      content: Buffer.from(x.content, 'base64'),
      contentType: x.mimeType || undefined,
    })),
  });
}

/* 관리자: 정산 메일 앱 비밀번호 저장 (+ 바로 테스트 메일) · 원문은 secrets 에만, 화면엔 끝 4자리 */
export const settleMailKey = onCall({ ...R, timeoutSeconds: 60 }, async (req) => {
  await needAdmin(req);
  const d = req.data || {};
  if (d.del) {
    await secret('settle_mail').delete();
    await db().doc(dataPath('st_meta/mail')).delete();
    return { ok: true };
  }
  const old = (await secret('settle_mail').get()).data() || {};
  /* 비밀번호를 비우면 이미 넣은 것을 그대로 (보내는 주소·이름만 바꿀 때) */
  const pass = String(d.pass || '').replace(/\s+/g, '') || old.pass || '';
  const test = String(d.test || '').trim();
  const from = String(d.from || old.from || FROM_DEF)
    .trim()
    .toLowerCase();
  const name = String(d.name != null ? d.name : old.name != null ? old.name : NAME_DEF)
    .trim()
    .slice(0, 40);
  if (!/^[a-zA-Z]{16}$/.test(pass)) return { err: '앱 비밀번호 16자리(영문)를 넣어 주세요' };
  if (!mailOk(test)) return { err: '테스트 메일을 받을 주소를 넣어 주세요' };
  if (!mailOk(from)) return { err: '보내는 사람 주소를 확인해 주세요' };
  await secret('settle_mail').set({ user: MAIL_USER, pass, from, name, at: Date.now(), by: req.auth.uid });
  const meta = db().doc(dataPath('st_meta/mail'));
  try {
    const tr = await transport();
    await sendOne(tr, {
      to: [test],
      subject: '[소담] 정산 메일 연결 시험',
      body:
        '소담 앱에서 정산 메일을 보낼 수 있게 연결됐어요.\n로그인 계정: ' +
        MAIL_USER +
        '\n받는 분께 보일 보내는 사람: ' +
        (name ? name + ' <' + from + '>' : from) +
        '\n\n이 메일의 보내는 사람이 ' +
        from +
        ' 가 아니면, ' +
        MAIL_USER +
        " Gmail 설정 → 계정 및 가져오기 → '다른 주소에서 메일 보내기'에 " +
        from +
        ' 를 등록해 주세요.',
    });
    await meta.set({
      user: MAIL_USER,
      from,
      name,
      last4: pass.slice(-4),
      at: Date.now(),
      test: { ok: true, at: Date.now() },
    });
    return { ok: true };
  } catch (e) {
    const msg = /Invalid login|BadCredentials|535/i.test(String(e))
      ? '로그인하지 못했어요. 앱 비밀번호를 확인해 주세요'
      : '보내지 못했어요: ' + String((e && e.message) || e).slice(0, 120);
    await meta.set({
      user: MAIL_USER,
      from,
      name,
      last4: pass.slice(-4),
      at: Date.now(),
      test: { ok: false, msg, at: Date.now() },
    });
    return { err: msg };
  }
});

/* 정산 메일 한 통 (예전 앱의 Gmail send_message 대신) */
export const settleMail = onCall({ ...R, timeoutSeconds: 60, memory: '512MiB' }, async (req) => {
  await needOpen(req);
  const a = req.data || {};
  const why = mailCheck(a);
  if (why) throw new HttpsError('invalid-argument', why);
  const tr = await transport();
  if (!tr) {
    if (EMU) {
      logger.info('에뮬레이터: 정산 메일을 보내지 않고 기록만', { to: a.to, subject: a.subject });
      return { ok: true, emu: true };
    }
    throw new HttpsError('failed-precondition', '관리자 탭에서 정산 메일(앱 비밀번호)을 먼저 연결해 주세요');
  }
  try {
    await sendOne(tr, a);
    return { ok: true };
  } catch (e) {
    logger.warn('정산 메일 실패', { to: a.to, e: String(e) });
    throw new HttpsError('unavailable', '메일을 보내지 못했어요');
  }
});
