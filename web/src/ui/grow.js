/* 입력칸 높이를 글에 맞춰 늘리고 보내기 버튼을 켜고 꺼요 (compose.js 에서 옮김) */
import { hasPend } from '../files.js';

function grow(e) {
  e.style.height = 'auto';
  e.style.height = Math.min(180, e.scrollHeight) + 'px';
  var b = e.parentNode.querySelector('.send');
  if (b) b.disabled = !e.value.trim() && !hasPend(e.id);
}

export { grow };
