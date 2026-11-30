/* 매장 도구(캘린더·STOCK·VMD·BOARD·연동) 데이터 위치는 여기 한 곳에서만 정해요.
   지금은 맨 위(예: 'sales/2026-11-30'). 나중에 회사 단위로 바꾸면 'ws/{회사}/' + p 로 이 함수만 고치면 돼요.
   서버는 functions/sheets.js 의 dataPath()가 같은 일을 해요. */
import { db } from './firebase.js';

function dataPath(p) {
  return p;
}
function dref(p) {
  return db.doc(dataPath(p));
}
function dcol(p) {
  return db.collection(dataPath(p));
}
export { dataPath, dref, dcol };
