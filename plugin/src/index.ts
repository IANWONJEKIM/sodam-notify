/* 소담 재고 연동 (sodam-app-store-stock) — 소담상회 토스 POS 안에서 화면 없이(웹 워커) 돌아요
   하는 일: 포스의 상품·재고 목록을 소담 앱 서버로 보내요 (읽기만 · 포스 데이터는 바꾸지 않아요)
   - 켜질 때 한 번, 결제·취소·주문 완료·상품 변경이 생기면 30초 모았다가, 그리고 10분마다
   - 호출 제한(1분 100번·30분 200번)을 넘지 않게 최소 45초 간격 · 재고가 그대로면 10분에 한 번만
   - 연결 열쇠 (코드에 넣지 않아요):
     ① 포스 → 설정 → 기타설정 → 서비스 연동 → 소담상회 서울숲a(스톡) → 설정 탭 '소담 연결 열쇠' (소담 앱 관리자 화면에서 만든 열쇠)
     ② 칸이 비어 있으면 스스로 만든 열쇠(secureStore) → 서버엔 '연결 요청'(202) → 소담 앱에서 승인 */
import { posPluginSdk, PosPluginSdkRateLimitError } from '@tossplace/pos-plugin-sdk';
import { toItems, sig } from './items';

const URL_ = 'https://asia-northeast3-sodam-notify.cloudfunctions.net/stockPush';
const VER = '1.0.5';
const RETRY = 60 * 1000; /* 승인 기다리는 동안 1분마다 다시 */
const GAP = 45 * 1000; /* 보내기 사이 최소 간격 */
const WAIT = 30 * 1000; /* 이벤트 모으는 시간 */
const EVERY = 10 * 60 * 1000; /* 정기 보내기 */

let key = '';
let mid = '';
let lastAt = 0;
let lastSig = '';
let busy = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let backoffUntil = 0;

function log(...a: unknown[]) {
  console.log('[소담 재고]', ...a);
}
/* 포스 화면 알림 (켜짐·승인 대기·처음 보냄·오류) — 같은 글은 30분에 한 번만 */
const shown: Record<string, number> = {};
function pop(kind: 'success' | 'warn' | 'error', id: string, message: string) {
  if (shown[id] && Date.now() - shown[id] < 30 * 60 * 1000) return;
  shown[id] = Date.now();
  try {
    posPluginSdk.toast[kind]({ message: '소담 재고 · ' + message });
  } catch (e) {
    log('알림을 띄우지 못했어요', e);
  }
}
/* 포스 소식(켜짐·오류)을 서버에 짧게 알려요 → 관리자 카드에 보임 (재고는 안 보냄) */
let errAt = 0;
function errText(e: unknown) {
  if (e instanceof Error) return e.name + ': ' + e.message;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}
async function diag(ev: string, e?: unknown) {
  if (e) {
    if (Date.now() - errAt < 5 * 60 * 1000) return; /* 오류 알림은 5분에 한 번 */
    errAt = Date.now();
  }
  if (e) pop('error', 'e_' + ev, ev + ' 오류: ' + errText(e).slice(0, 80));
  try {
    const r = await posPluginSdk.http.post(
      URL_,
      { mid, v: VER, at: Date.now(), diag: { ev, err: e ? errText(e).slice(0, 500) : '' } },
      [
        ['content-type', 'application/json'],
        ['x-sodam-key', key],
      ],
      { timeoutMs: 15000 },
    );
    if (r.code < 200 || r.code >= 300) pop('error', 'srv', '서버 응답 ' + r.code);
    else if (ev === 'start') pop('success', 'start', '서버 연결 OK (매장 ' + (mid || '?') + ')');
  } catch (x) {
    log('소식을 보내지 못했어요', x);
    pop('error', 'net', '서버에 닿지 못했어요: ' + errText(x).slice(0, 80));
  }
}
function newKey() {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  const ab = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let b = '';
  a.forEach((x) => (b += ab[x & 63]));
  return b; /* 32자, 192비트 */
}
async function loadKey() {
  try {
    const v = await posPluginSdk.setting.getValues<{ key?: string }>();
    const k = String((v && v.key) || '').trim();
    if (k) {
      key = k;
      return;
    }
  } catch (e) {
    log('설정을 읽지 못했어요', e);
  }
  try {
    key = String((await posPluginSdk.secureStore.get('sodamKey')) || '').trim();
    if (!key) {
      key = newKey();
      await posPluginSdk.secureStore.set('sodamKey', key);
      log('연결 열쇠를 새로 만들었어요 → 소담 앱 관리자 화면에서 승인해 주세요');
    }
  } catch (e) {
    log('열쇠를 읽지 못했어요', e);
    diag('key', e);
  }
}
/* 다음 보내기 예약 (이미 예약돼 있으면 그대로) */
function schedule(ms: number) {
  if (timer) return;
  const wait = Math.max(ms, lastAt + GAP - Date.now(), backoffUntil - Date.now(), 0);
  timer = setTimeout(() => {
    timer = null;
    push(false);
  }, wait);
}
async function push(force: boolean) {
  if (busy) return schedule(WAIT);
  if (!key) await loadKey();
  if (!key) return;
  busy = true;
  try {
    let list;
    try {
      list = await posPluginSdk.catalog.getCatalogs();
    } catch (e) {
      log('상품 목록을 읽지 못했어요', e);
      diag('catalog', e);
      return;
    }
    const items = toItems(list);
    const s = sig(items);
    /* 재고가 그대로면 10분에 한 번만 (서버에 '살아 있어요' 알리기) */
    if (!force && s === lastSig && Date.now() - lastAt < EVERY - 5000) return;
    lastAt = Date.now();
    const r = await posPluginSdk.http.post(
      URL_,
      { mid, v: VER, at: Date.now(), items },
      [
        ['content-type', 'application/json'],
        ['x-sodam-key', key],
      ],
      { timeoutMs: 20000 },
    );
    if (r.code >= 200 && r.code < 300) {
      lastSig = s;
      log('보냄', items.length);
      pop('success', 'sent', '소담 앱에 재고를 보냈어요 (' + items.length + '개)');
    } else if (r.code === 202) {
      log('소담 앱 관리자 승인을 기다려요');
      pop('warn', 'pair', '소담 앱 관리자 화면에서 연결을 승인해 주세요');
      lastSig = '';
      setTimeout(() => push(true), RETRY);
    }
    else {
      log('서버 응답', r.code, String(r.body || '').slice(0, 200));
      pop('error', 'code' + r.code, '서버 응답 ' + r.code + ' ' + String(r.body || '').slice(0, 60));
    }
  } catch (e) {
    if (PosPluginSdkRateLimitError.isPosPluginSdkRateLimitError(e)) {
      backoffUntil = Date.now() + 2 * 60 * 1000;
      log('호출 제한 → 2분 쉬어요');
    } else {
      log('보내지 못했어요', e);
      diag('push', e);
    }
  } finally {
    busy = false;
  }
}

async function main() {
  /* 1.0.0 에서 포스가 실제로 실행한 것(설정 칸)을 맨 먼저 */
  try {
    await posPluginSdk.setting.setInputs([
      {
        id: 'key',
        label: '소담 연결 열쇠',
        type: 'password',
        required: false,
        default: '',
        placeholder: '소담 앱 관리자 → 데이터 연동 → 포스 플러그인 재고 → 열쇠 만들기',
      },
    ]);
    posPluginSdk.setting.on('change', async () => {
      await loadKey();
      pop('success', 'keyset', '열쇠를 받았어요 · 바로 보내 볼게요');
      push(true);
    });
  } catch (e) {
    log('설정 칸을 만들지 못했어요', e);
  }
  pop('success', 'boot', '플러그인 ' + VER + ' 켜졌어요');
  try {
    mid = String((await posPluginSdk.merchant.getMerchant()).id || '');
  } catch (e) {
    log('매장 정보를 읽지 못했어요', e);
    diag('merchant', e);
  }
  await loadKey();
  const soon = () => schedule(WAIT);
  posPluginSdk.payment.on('paid', soon);
  posPluginSdk.payment.on('cancel', soon);
  posPluginSdk.order.on('complete', soon);
  posPluginSdk.catalog.on('update', soon);
  posPluginSdk.catalog.on('add', soon);
  posPluginSdk.catalog.on('delete', soon);
  setInterval(() => push(false), EVERY);
  await diag('start');
  push(true);
}

main().catch((e) => diag('main', e));
