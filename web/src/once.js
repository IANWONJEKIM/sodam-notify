/* 🔒 저장 한 번만 (검수 2026-12-24): 인터넷이 느리면 저장이 끝나기 전에 화면이 다시 그려져 버튼이 또 눌리고, 같은 기록이 두 개 생겼어요
   새로 만드는 저장(문서 .add·.doc())은 앞에 if (held('이름')) return … · 저장은 hold('이름', 약속) 으로 감싸요
   (버튼 disabled 만으로는 다시 그릴 때 풀려요) */
import { toast } from './util.js';
var BUSY = {};
function held(k) {
  if (!BUSY[k]) return false;
  toast(
    Date.now() - BUSY[k] > 5000
      ? '아직 저장 중이에요 · 인터넷 연결을 확인해 주세요'
      : '저장 중이에요 · 잠시만 기다려 주세요',
  );
  return true;
}
function hold(k, p) {
  BUSY[k] = Date.now();
  var off = function () {
    delete BUSY[k];
  };
  p.then(off, off);
  return p;
}
export { held, hold };
