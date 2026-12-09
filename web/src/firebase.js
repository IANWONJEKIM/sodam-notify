/* Firebase 연결 · 설정값은 저장소 맨 위 config.js(SODAM_CFG)를 같이 써요 */
import firebase from 'firebase/compat/app';
import 'firebase/compat/auth';
import 'firebase/compat/firestore';
import 'firebase/compat/storage';
import 'firebase/compat/functions';

const EMU = import.meta.env.VITE_EMU === '1';
// 에뮬레이터에서는 진짜 데이터와 섞이지 않게 'demo-' 프로젝트를 써요
var CFG = EMU ? { ...SODAM_CFG.firebase, projectId: 'demo-sodam' } : SODAM_CFG.firebase;
/* 계정 바꾸기(accounts.js): 계정마다 앱 이름(칸)을 따로 써서 로그인이 따로 저장돼요 · 지금 쓰는 칸 = localStorage sodam_app */
export var APP_NAME = '[DEFAULT]';
try {
  /* 새 창(?pop=…&app=칸)은 연 창의 계정 칸 그대로 (원제님 2026-12-09: 탭마다 다른 계정일 때 마지막에 바꾼 계정으로 열려서 직원 대화가 안 열렸음) */
  var sp = new URLSearchParams(location.search);
  APP_NAME = (sp.get('pop') && sp.get('app')) || localStorage.getItem('sodam_app') || '[DEFAULT]';
} catch {}
export var app = APP_NAME === '[DEFAULT]' ? firebase.initializeApp(CFG) : firebase.initializeApp(CFG, APP_NAME);
export var auth = app.auth(),
  db = app.firestore(),
  FV = firebase.firestore.FieldValue,
  stor = app.storage(),
  fns = app.functions('asia-northeast3');
if (EMU) {
  /* 휴대폰으로 같은 와이파이에서 열면(예: 172.30.1.78:5173) 에뮬레이터도 그 컴퓨터 주소로 찾아요 */
  var EH = location.hostname === 'localhost' ? '127.0.0.1' : location.hostname;
  auth.useEmulator('http://' + EH + ':9099', { disableWarnings: true });
  db.useEmulator(EH, 8080);
  stor.useEmulator(EH, 9199);
  fns.useEmulator(EH, 5001);
  console.info('[소담] 에뮬레이터에 연결했어요 (진짜 데이터 아님)');
  /* 에뮬레이터 전용: 시험 계정으로 바로 바꿔 들어가기 · __as('mina@sodam.test') */
  window.__db = db; /* 에뮬레이터 시험용 */
  window.__auth = auth;
  window.__as = function (email, name) {
    var c = firebase.auth.GoogleAuthProvider.credential(
      JSON.stringify({ sub: 'g-' + email, email: email, email_verified: true, name: name || email.split('@')[0] }),
    );
    return auth.signOut().then(function () {
      return auth.signInWithCredential(c);
    });
  };
} else {
  try {
    db.enablePersistence({ synchronizeTabs: true }).catch(function () {});
  } catch {}
}
export { firebase };
