/* 진단용 아주 작은 플러그인 — 포스가 우리 파일을 실행하는지만 봐요 (재고는 안 읽음)
   켜지면 바로·1분마다 5번 포스 화면에 알림 + 서버에 'ping' 한 번 */
import { posPluginSdk } from '@tossplace/pos-plugin-sdk';

const URL_ = 'https://asia-northeast3-sodam-notify.cloudfunctions.net/stockPush';
let n = 0;
function say() {
  n++;
  try {
    posPluginSdk.toast.success({ message: '소담 진단 플러그인 실행 중 (' + n + '/5)' });
  } catch (e) {
    console.log('[소담 진단] 알림 실패', e);
  }
  if (n >= 5) clearInterval(t);
}
const t = setInterval(say, 60 * 1000);
say();
(async () => {
  let mid = '0';
  try {
    mid = String((await posPluginSdk.merchant.getMerchant()).id || '0');
  } catch (e) {
    console.log('[소담 진단] 매장 정보 실패', e);
  }
  try {
    const r = await posPluginSdk.http.post(URL_, { mid, v: 'ping', at: Date.now(), diag: { ev: 'ping', err: '' } }, [
      ['content-type', 'application/json'],
    ]);
    posPluginSdk.toast.success({ message: '소담 진단: 서버 응답 ' + r.code + ' (매장 ' + mid + ')' });
  } catch (e) {
    posPluginSdk.toast.error({ message: '소담 진단: 서버 연결 실패 ' + String(e).slice(0, 80) });
  }
})();
