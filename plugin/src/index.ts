/* 소담 재고 연동 (sodam-app-store-stock) — 소담상회 토스 POS 안에서 화면 없이(웹 워커) 돌아요
   하는 일: 포스의 상품·재고 목록을 소담 앱 서버로 보내요 (읽기만 · 포스 데이터는 바꾸지 않아요)
   - 켜질 때 한 번, 결제·취소·주문 완료·상품 변경이 생기면 30초 모았다가, 그리고 10분마다
   - 호출 제한(1분 100번·30분 200번)을 넘지 않게 최소 45초 간격 · 재고가 그대로면 10분에 한 번만
   - 연결 열쇠는 포스 → 설정 → 외부 서비스 설정에서 매장이 넣어요 (코드에 넣지 않아요) */
import { posPluginSdk, PosPluginSdkRateLimitError } from '@tossplace/pos-plugin-sdk';
import { toItems, sig } from './items';

const URL_ = 'https://asia-northeast3-sodam-notify.cloudfunctions.net/stockPush';
const VER = '1.0.0';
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
async function loadKey() {
  try {
    const v = await posPluginSdk.setting.getValues<{ key?: string }>();
    key = String((v && v.key) || '').trim();
  } catch (e) {
    log('설정을 읽지 못했어요', e);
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
  if (!key) return log('연결 열쇠가 아직 없어요 (설정 → 외부 서비스 설정)');
  busy = true;
  try {
    const items = toItems(await posPluginSdk.catalog.getCatalogs());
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
    } else if (r.code === 401) log('연결 열쇠가 맞지 않아요. 관리자 화면에서 새 열쇠를 넣어 주세요');
    else log('서버 응답', r.code, String(r.body || '').slice(0, 200));
  } catch (e) {
    if (PosPluginSdkRateLimitError.isPosPluginSdkRateLimitError(e)) {
      backoffUntil = Date.now() + 2 * 60 * 1000;
      log('호출 제한 → 2분 쉬어요');
    } else log('보내지 못했어요', e);
  } finally {
    busy = false;
  }
}

async function main() {
  await posPluginSdk.setting.setInputs([
    {
      id: 'key',
      label: '소담 연결 열쇠',
      type: 'password',
      required: true,
      default: '',
      placeholder: '소담 앱 관리자 → 데이터 연동 → 포스 플러그인 재고에서 만든 열쇠',
    },
  ]);
  posPluginSdk.setting.on('change', async () => {
    await loadKey();
    push(true);
  });
  try {
    mid = String((await posPluginSdk.merchant.getMerchant()).id || '');
  } catch (e) {
    log('매장 정보를 읽지 못했어요', e);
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
  push(true);
}

main();
