/* 🔘 버튼 동작 등록 (검수 2단계 2026-12-20)
   기능 파일이 자기 버튼 동작을 여기에 등록해요 → events.js 가 기능 파일을 하나하나 가져오지 않아도 돼요.
   onActs(이름, 순서, fn): fn(a 동작, b 누른 버튼, id, v, ev) 이 처리했으면 true. 순서가 작은 것부터 물어봐요.
   같은 동작 이름을 두 파일이 처리하지 않는지는 tests/acts.test.js 가 확인해요.
   이 파일은 아무것도 가져오지 않아요. */
var H = [];
function onActs(name, order, fn) {
  if (H.some((h) => h.name === name)) console.warn('[acts] 같은 이름으로 두 번 등록:', name);
  H.push({ name: name, order: order, fn: fn });
  H.sort((x, y) => x.order - y.order);
}
function runActs(a, b, id, v, ev) {
  for (var i = 0; i < H.length; i++) if (H[i].fn(a, b, id, v, ev)) return true;
  return false;
}
export { onActs, runActs };
