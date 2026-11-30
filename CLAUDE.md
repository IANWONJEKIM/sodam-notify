# 소담상회 올인원 앱 — 작업 안내 (Claude Code용)

이 저장소는 오프라인 편집샵 **소담상회**의 앱을 담고 있어요. 주인은 김원제(wonjea47@gmail.com)예요.
답변은 **한국어로, 짧고 쉽게** 해 주세요. 큰 작업은 **먼저 의견·계획을 말하고 확인받은 뒤** 만들어요. 요청하지 않은 기능은 붙이지 않아요.

## 목표
슬랙 같은 대화 앱을 뼈대로 만들고, 지금 claude.ai 아티팩트로 흩어져 있는 매장 운영 도구(워크툴, 근무표, 대시보드, 정산 등)를 하나씩 이 앱 안으로 옮겨요. **BASE CAMP는 옮기지 않아요**(앱 첫 화면이 그 역할). 앱 밖 링크용 '바로가기' 정도만 둬요.

## 저장소 구조
- `/` (index.html, firebase-messaging-sw.js, config.js, manifest.json, icon-*.png): **지금 직원들이 쓰는 '소담상회' 알림 앱(PWA)**. 이름 + 연락처 뒷번호 로그인 → Apps Script(`config.gasUrl`)가 FCM 토큰을 구글 시트에 저장. 아이콘으로 열면 BASE CAMP로 이동, 알림을 누르면 `?go=탭`으로 워크툴의 해당 탭을 열어요. **새 앱이 완성될 때까지 건드리지 말 것.**
- `web/`: **새 올인원 앱 소스 (개발 중)**. Vite + 바닐라 JS 모듈, Firebase compat SDK 10.12.2(npm). 실행 중에 `../config.js`(SODAM_CFG)와 `../icon-*.png`를 같이 써요.
  - `web/src/`: `main.js`(시작) · `firebase.js`(연결, 에뮬레이터 전환) · `state.js`(상태 S, 구독 해제 LS) · `util.js` · `auth.js` · `data.js`(구독) · `conv.js`(대화·스레드 열기) · `messages.js`(보내기·반응·수정/삭제) · `tasks.js` · `unread.js` · `mention.js` · `admin.js`(관리·새 DM·채널 설정) · `events.js`(클릭·키 입력) · `ui/`(그리기) · `style.css`
  - 빌드 결과는 `dist/app/` → 사이트의 `/app/`. 저장소에는 빌드 결과를 넣지 않아요.
- `firestore.rules`: Firestore 보안 규칙(저장소 맨 위). 콘솔에 게시된 것과 같아야 해요. 테스트: `tests/firestore.rules.test.js`
- `storage.rules`: 사진·파일 규칙(대화를 볼 수 있는 사람만, 본인 칸에만 올리기, 10MB). 테스트: `tests/storage.rules.test.js`. `npm run test:rules`는 firestore+storage 에뮬레이터로 돌아요.
- 배포: GitHub Pages (https://ianwonjekim.github.io/sodam-notify/), **GitHub Actions**(`.github/workflows/deploy.yml`)가 main 푸시 때 규칙 테스트 → 빌드 → 루트 파일 + `/app/` 를 함께 배포. 테스트가 실패하면 배포 안 됨.

## 명령어 (Java 21 이상 필요: 에뮬레이터)
- `npm run emu` — 에뮬레이터 켜기(Auth·Firestore·Storage, 화면 http://127.0.0.1:4000). 프로젝트 id `demo-sodam`이라 진짜 데이터와 안 섞여요. 데이터는 `.emu/`에 저장.
- `npm run dev` — 에뮬레이터에 붙는 앱(http://localhost:5173/app/). 가짜 구글 계정으로 wonjea47@gmail.com 을 넣으면 관리자로 시작.
- `npm run dev:live` — 진짜 Firebase에 붙는 앱(조심).
- `npm run test:rules` · `npm run lint` · `npm run build` · `npm run format`
- `npm run seed` — (에뮬레이터 켠 상태) 에뮬레이터 데이터를 비우고 시험 직원(김민아·이수아·박준)을 넣어요. 앱 개발자 도구에서 `__as('mina@sodam.test')`로 계정을 바로 바꿔요(에뮬레이터 전용).
  - 주의: 에뮬레이터가 켜진 채로 `npx vitest`를 돌리면 테스트가 에뮬레이터 데이터를 지워요 → 뒤에 `npm run seed`.
- Functions 에뮬레이터는 2단계에서 `functions/` 폴더를 만들 때 켜져요(포트 5001 예약).

## Firebase (프로젝트 sodam-notify)
- Authentication: Google 로그인 켜짐, 승인 도메인에 ianwonjekim.github.io 추가됨.
- Firestore: Standard, (default), asia-northeast3. 규칙은 `firestore.rules`.
- FCM: 웹 푸시 VAPID 키는 config.js에. 서비스 계정 키는 Apps Script 속성(SA_JSON)에만 있어요(저장소에 넣지 말 것).
- Blaze 요금제 켜짐(2026-11-29 원제님). 아직 안 함: Storage(사진) · Cloud Functions(즉시 알림). 예산 알림(월 1,000원 정도) 걸려 있음(2026-11-29 원제님 확인). Storage 무료 범위는 미국 지역 버킷만.

## 새 앱 1단계 (완료 · 2026-11-27, 비공개 채널·프로젝트 보드 추가)
- 구글 로그인, `staff/{gmail소문자}` 에 등록된 사람만 입장. 원제님 Gmail은 자동 관리자.
- 데이터: `staff/{email}` {name, teams[](소속), rank(직급, 관리자가 관리 화면에서 적음 · 2026-11-29), admin, active} · `users/{uid}` {email, name, photo, seen} · `users/{uid}/reads/{c_채널id|d_dmid}` {at}
- `channels/{cid}` {name, topic, ord, priv(bool), mem[Gmail], kind('proj'|없음), start, end, done, last, lastAt} — priv면 mem만 메시지·할 일 접근(관리자는 설정만). 프로젝트 = kind 'proj' + 비공개, 관리자만 만듦
  - 프로젝트 업무 보드(2026-11-29, Flow 참고): `channels/{cid}/tasks/{tid}` {title, memo(설명), who[Gmail], start, due(YYYY-MM-DD), st(req 요청|prog 진행|fb 피드백|done 완료|hold 보류 — 예전 todo→요청, doing→진행으로 보임), pri(low|mid|high|urg), subN·subD(세부업무 수·끝난 수, 세부업무 바꿀 때 트랜잭션으로 같이), doneAt, by, at, cc} → `cmts/{id}` {uid, text, at, men[]}
    - 세부업무 `tasks/{tid}/subs/{sid}` {title, who(Gmail|''), due, done, doneBy, doneAt, ord, by, at}: 멤버 누구나 만들고·체크하고·지움. 진척률 = subD/subN.
    - 화면: 업무 목록(펼치면 세부업무) + 업무 상세(상태·우선순위·담당·기간·진척·세부업무·설명·댓글). 가운데 칸 너비 640px 아래면 카드 모양(컨테이너 쿼리).
  - `channels/{cid}/msgs/{mid}` {uid, text, at, men[], re{like|heart|lol|ok|eyes|pray:[uid]}, rc, ru[], lastReplyAt, ed, del} → `replies/{rid}`
  - 사이드바 안 읽은 개수: 읽은 시각 이후 남이 보낸 메시지를 100개까지 세서 표시(99+)
  - 읽음 숫자(카카오톡처럼, 2026-11-28 원제님 요청): `channels/{cid}/rd/{uid}`·`dms/{did}/rd/{uid}` {at} = 각자 마지막으로 읽은 시각. 그 대화를 볼 수 있는 사람만 읽고 본인 칸만 씀(규칙+테스트). 메시지 글 바로 뒤에 (멤버 − 보낸 사람 − 읽은 사람) 숫자, 모두 읽으면 안 보임. 채널 멤버 = 들어간 사람(mem), 앱에 로그인한 적 있는 사람만 셈. 스레드 답글엔 없음.
- `dms/{작은uid_큰uid}` {m:[uid,uid], last, lastAt} → `msgs` → `replies`. **DM은 두 사람만 읽기/쓰기**(관리자도 못 봄, 규칙으로 보장).
  - 그룹 DM(2026-11-28): `dms/g_{임의}` {m:[uid 3~8명], g:true}. 멤버만 읽기/쓰기. 같은 멤버 방이 있으면 그 방을 엶.
  - DM 닫기·나가기(2026-11-28, 원제님 결정): 대화방 통째 삭제는 없음(상대 기록 보호). 1:1·그룹 모두 '대화 닫기' = 내 목록에서만 숨김(`users/{uid}.side.hid[키]=닫은 시각`, 새 메시지 오면 다시 보임). 그룹 DM만 '나가기' = 규칙상 m에서 나만 빼기 + `msgs`에 {sys:'left'} 알림 줄("○○님이 나갔어요").
- 채널 들어가기·나가기(2026-11-28): 공개 채널도 `mem` = 들어간 사람. 직원은 규칙상 **자기 자신만** 넣고 뺌(비공개는 나가기만). 사이드바엔 들어간 채널만, '채널 찾아보기'에서 미리 보기·들어가기. 처음 접속할 때 공개 채널 전부에 자동으로 들어감(`users/{uid}.chInit`). 공개 채널은 직원 누구나 만듦(비공개·프로젝트는 관리자만).
- 메시지 다루기(2026-11-28): 고정 = msg {pinAt, pinBy}(멤버 누구나, pinBy는 나로만) · 나중에 보기 = `users/{uid}/saved/{c_id_mid[_rid]}`(본인만) · 전달 = 새 msg에 `fwd{uid,text,k,cid,mid,rid,at}` · 링크 = `/app/#m/{c|d}/{id}/{mid}[/{rid}]`
- 내 활동: 보낸 사람이 받는 사람의 `users/{uid}/act/{men_|rp_|re_…}` {t, from, k, cid, mid, rid, emo, text(120자), at} 에 남김. 받는 사람만 읽음, 규칙이 '받는 사람도 그 대화를 볼 수 있는지' 확인. @전체는 활동에 안 남김. 활동 본 시각 = `users/{uid}/reads/act`.
- 화면(원제님 결정 2026-11-28): 탭 = 홈 · 활동 · STOCK · VMD · BOARD. PC는 맨 왼쪽 세로, 휴대폰은 아래. DM은 홈 목록에서, 나중에 보기는 활동 안(🔖 칸), 캘린더는 홈 맨 위 항목(오늘 근무·휴무 같은 띠는 넣지 않음). STOCK·VMD = 워크툴에서, BOARD = 성과 대시보드에서 옮겨 올 자리(지금은 준비 중 화면). 메시지 메뉴: PC 마우스 올리기(😀 💬 🔖 ⋯), 휴대폰 길게 누르기 → 아래 메뉴.
- 팀: MANAGER · MD · OPERATION · VMD · PT
- 프로필: 직원이 직접 = 표시 이름·연락처·상태(사진은 2단계). 소속·직급 = 관리자만(규칙으로 보장).
- 디자인(2026-11-29 원제님 확정): 블랙 뼈대(맨 위 검색 줄·탭 막대 `--rail`, 사이드바 `--side`) + 다크 블루 포인트(`--accent` #1E3A8A, 다크 모드 #3B5FD0, 글자용 `--accent-text`). 글꼴 Pretendard(npm `pretendard`, 필요한 글자만 내려받음). 탭·버튼 아이콘은 `web/src/ui/icons.js`의 선 아이콘 `ic('이름')`, 내용 속 이모지(반응·상태)는 그대로. 시안: docs/design-draft.html
- 카카오톡 등 앱 안 브라우저는 구글 로그인이 막혀요 → 카카오톡은 `kakaotalk://web/openExternal`로 기본 브라우저로 넘기고, 나머지는 '사파리·크롬에서 열기' 안내.
- 화면: PC 3단(목록·대화·스레드), 휴대폰 한 화면씩. Enter 보내기, @이름 멘션 자동완성, 이모지 반응, 수정·삭제, 안 읽음 점.

## 다음 할 일 — 목표: 슬랙과 거의 같은 앱 (허들·통화만 제외)
**진행 순서(원제님 2026-11-30 변경): 0 → 1 → 2 → 5(매장 도구 옮기기) → 3 → 4.** 2단계를 마치면 바로 5단계로 가요. 번호는 처음 정한 그대로 두었어요.
원제님 결정(2026-11-28): 슬랙 기능을 **전부** 넣고 거기서 다듬는다. 허들(음성·영상)은 뺀다(일반 전화가 낫다).
슬랙의 UX/UI를 참고해서 만든다. 각 단계 시작 전에 화면·동작 계획을 짧게 보여 주고 확인받는다.

### 0. 구조 정리 — 완료(2026-11-29)
결정: Vite + 바닐라 JS(동작 그대로 파일만 나눔), GitHub Actions 배포. 규칙 테스트·에뮬레이터 확인 끝. Blaze·예산 알림 끝(2026-11-29). 0단계 완료.
- 단일 index.html → 여러 파일로 나누기(예: Vite + 바닐라 JS 모듈 또는 가벼운 프레임워크 — 원제님께 의견 드리고 결정). GitHub Pages 배포는 빌드 결과물로.
- Firebase CLI + 에뮬레이터(Auth·Firestore·Functions·Storage)로 시험 환경 만들기. 보안 규칙 테스트 코드 작성.
- 지금 기능(채널·DM·스레드·반응·멘션·수정/삭제·안 읽은 개수·비공개 채널·프로젝트 할 일 보드·카카오톡 안내)이 그대로 동작해야 함.
- ✅ Blaze 요금제 켜기 + 예산 알림(월 1,000원 정도). Storage 무료 범위는 미국 지역 버킷만.

### 1. 서버 없이 되는 것 (A) — 전부 끝(캔버스 2026-11-29)
- ✅ 그룹 DM(3명 이상), 채널 들어가기·나가기, 채널 찾아보기
- ✅ 메시지 고정(핀), 나중에 보기(저장), 메시지 전달, 링크 복사
- ✅ 내 활동: 나를 부른 멘션, 내 글에 달린 반응·답글, 내가 참여한 스레드 모아보기
- ✅ 글 꾸미기: 굵게·기울임·취소선·목록·인용·코드, 서식 도구 막대
- ✅ 전체 이모지 고르기(검색 포함), 반응도 아무 이모지나
- ✅ 탭 정리(원제님 2026-11-28): 홈·활동·STOCK·VMD·BOARD, 홈 안에 📅 캘린더 자리 (내용은 5단계)
- ✅ 상태 표시(이모지 + 문구 + 끝나는 시각, 예: 🏖 휴무 · 내일까지), 접속 중 표시
- ✅ 프로필(표시 이름·사진·팀·직책·연락처), 사람 눌러서 프로필 패널
- ✅ 내 사이드바: 즐겨찾기, 내 섹션 만들기, 순서 바꾸기, 채널 음소거 — `users/{uid}.side` {fav, secs[{id,name,keys}], ord{묶음: 키[]}, mute, shut}. PC는 ⋯·오른쪽 클릭·끌어 놓기, 휴대폰은 길게 누르기·↑↓.
- ✅ 환경 설정: 라이트/다크/시스템, 글자 크기, Enter로 보내기 vs 줄 바꿈, 알림 설정 화면(동작은 2에서)
  - 데이터: `users/{uid}` {dname 표시 이름, title 직책, phone, st{e,t,until(ms)}, on(접속 기록 5분마다, 10분 안이면 접속 중), prefs{theme, fs, enter, nt{mode, dnd}}}. 규칙이 칸·글자 수 제한. '나' 메뉴 = 왼쪽 아래(PC 세로 막대 아래) 내 사진.
- ✅ 캔버스(2026-11-29): 채널·DM마다 같이 쓰는 문서 1개. 채널 머리 📝 → PC 오른쪽 칸, 휴대폰 한 화면.
  - 데이터: `channels/{cid}/canvas/{bid}`·`dms/{did}/canvas/{bid}` {t(h1|h2|p|li|ck|hr), text(2000자), ord(순서 숫자), done, doneBy, doneAt, by(마지막 고친 사람=나), at}. **한 줄 = 문서 하나**라 동시에 고쳐도 다른 줄을 덮어쓰지 않음(같은 줄은 나중 저장이 남음). 순서 바꾸기 = 앞뒤 ord의 가운데로 그 줄만 고침.
  - 규칙: 그 대화를 볼 수 있는 사람만 읽기·쓰기·지우기(비공개·DM은 관리자도 못 봄). 줄을 누르면 고치기, Enter 다음 줄, 빈 줄로 저장하면 지워짐, ⋯ = 위로·아래로·종류 바꾸기·지우기(두 번 누름).
- ✅ 검색(처음엔 간단 검색: 메시지·사람·채널, 필터: 보낸 사람·채널·날짜). 메시지가 많아지면 색인 방식 다시 결정.
  - 지금 방식: 들어간 대화마다 최근 500개를 한 번 불러와 기기 안에서 찾음(5분 캐시). 스레드 답글은 아직 안 찾음. PC 맨 위 가운데 검색창, 휴대폰은 홈 위 🔍.
- ✅ 단축키: Ctrl/⌘+K 빠른 이동, ↑ 마지막 글 고치기, Esc 읽음 처리, '새 메시지' 구분선과 '안 읽은 곳으로' 버튼

### 2. Firebase 서버(Cloud Functions·Storage) 필요 (B)
- ✅ 사진·파일 올리기(2026-11-29, 코드 완료): Storage 지역 = 미국(무료 범위, 원제님 결정). 나중에 바꾸려면 다른 지역 버킷을 추가하고 새 파일만 그쪽으로(메시지마다 버킷·경로를 저장해 둠).
  - 경로 `{chat|keep}/{c|d}/{대화id}/{uid}/{파일id}` — chat = 채팅(버킷 보관 규칙으로 90일 뒤 자동 삭제), keep = 업무 댓글(남김).
  - 메시지 `files: [{k:'img'|'file', n, t, s, w, h, p 경로, b 버킷, u 주소}]`, `hasF: true`(모아보기 조회용). 글 없이 사진만 보내면 목록에 '사진 n장'.
  - 사진은 긴 변 1600px·약 300KB JPEG로 줄임(GIF 그대로). 한 번에 10개, 파일 10MB. 클립 버튼·붙여 넣기·끌어 놓기. 크게 보기(←→·밀어 넘기기), ⋯ 메뉴 '사진·파일 모아보기'(최근 300개 메시지). 내 메시지를 지우면 파일도 지움. 전달할 때 파일은 아직 안 따라감.
- ✅ 즉시 푸시 알림(2026-11-30, 코드 완료): `functions/`(Cloud Functions v2, 서울 asia-northeast3, Node 22). 채널 메시지·DM·스레드 답글이 생기면 받을 사람을 골라 FCM으로 보냄(에뮬레이터에선 보내지 않고 로그만).
  - 받을 사람 규칙 = `functions/decide.js`(앱 설정 화면·💤 표시도 같은 파일을 씀, 테스트 `tests/notify.test.js`). 키워드 알림(설정 `prefs.nt.kw` 단어 20개까지, 음소거 채널 제외)·업무 댓글 알림(`onTaskComment`: 담당자·만든 사람·부른 사람, 누르면 `#t/{프로젝트}/{업무}`로 그 업무 상세) 2026-11-30 추가.
  - 토큰 `users/{uid}/tokens/{id}` {t, at, dev} 본인만(규칙). 앱 설정 '알림 켜기'로 저장, 다음에 열 때 자동 갱신. 안 쓰는 토큰은 서버가 지움.
  - 서비스 워커 `web/public/sw.js`(범위 /app/), `web/public/manifest.webmanifest`. 알림 누르면 `#m/...`로 그 메시지. **아이폰은 /app/을 '홈 화면에 추가'한 앱에서만 알림**(4단계에서 기존 아이콘을 /app/으로 돌리면 해결).
  - 설정값 `users/{uid}.prefs.nt` {mode all|men|off, from, to('HH:MM'), off[요일 0~6], offOK, urgOK, pause(ms)}. DM 메시지 `urg: true` = 그래도 알리기.
  - `npm run emu`에 functions 포함(포트 5001). 에뮬레이터 전용 `window.__db`, `window.__auth`.
- ✅ 개인 알림 설정이 실제로 동작: 전체/멘션·DM·내 스레드만/끄기, 채널별 음소거(나를 직접 부를 때만), 알림 일정.
- 알림 일정(원제님 결정 2026-11-29, 슬랙 방식 그대로):
  - 기본 **매일 11:00~20:00**. 각자 늘리거나 줄일 수 있지만 **최소 9시간**.
  - **'휴무일에도 알림 받기'** ON/OFF (OFF면 휴무일엔 안 받음). 휴무일 = 설정의 '내 휴무 요일'(기본값 없음 — 월요일 근무자도 있음) + 슬랙식 '알림 잠깐 끄기(30분·1시간·내일까지·직접)'. 5단계 캘린더가 생기면 휴무 신청이 자동으로 휴무일이 되게 연결.
  - 일정 밖·휴무일에 온 알림은 보내지 않고 안 읽음으로만 쌓임(묶음 알림·이메일 요약 없음). 꺼 둔 사람은 이름 옆 💤.
  - DM은 보내는 사람에게 '그래도 알리기' 버튼(받는 사람이 허용 안 함으로 끌 수 있음).
  - 캘린더(5단계-1)를 알림보다 먼저 할 필요는 없음(원제님 2026-11-29).
- ✅ 예약 보내기·'나중에 알려줘'(2026-11-30): 서버 `tick`(Cloud Scheduler, 1분마다, 원제님 허락 — 앱 서버의 반복 확인은 아래 '예약 작업 금지'와 별개)이 정한 시각에 보냄.
  - `users/{uid}/sched/{id}` {k, cid, th, text, men, files, at(ms), st wait|sending|sent|fail} → 내 이름으로 그 대화에 올림(보낼 때 볼 수 있는지 다시 확인, 멘션 활동도 남김).
  - `users/{uid}/rem/{id}` {k, cid, mid, rid, text, from, at, st} → 정한 시각에 나에게만 알림(알림 시간 밖이어도) + 활동에 `t:'rem'`.
  - 화면: PC 보내기 옆 ▾, 휴대폰 보내기 길게 누르기 → 시각 고르기(오늘 2시·6시, 내일 11시, 다음 주 월 11시, 직접). 메시지 메뉴 '나중에 알려줘'. 입력창 위 '⏰ 예약 메시지 n개', 활동 탭 ⏰ 칸(지금 보내기·시간 바꾸기·취소).
  - 색인 `firestore.indexes.json`(sched·rem 컬렉션 그룹: st+at). 에뮬레이터는 1분을 기다리지 않게 `runDueNow` 주소로 바로 처리.
- /명령어
- ✅ 링크 미리보기(2026-11-30): 새 메시지·답글 글에 링크가 있으면 서버(`functions/preview.js`)가 페이지의 og 제목·설명·사진을 읽어 메시지에 `lp: [{u, t, d, i, s}]`로 붙임(최대 2개). 내부망·로컬·메타데이터 주소는 막음(주소를 IP로 바꿔 확인, 넘겨주기도 매번 확인), 4초·최대 2MB(<head>까지). 내 메시지는 × 로 숨기기(`lpOff: true`). 고친 글에는 다시 안 붙음. 테스트 `tests/preview.test.js`.

### 3. 워크플로 빌더 · 외부 앱 연동 — 5단계 다음
- 워크플로: 시작 조건(정해진 시각 반복·이모지 반응·새 멤버·양식 제출·웹훅) → 동작(메시지 보내기·양식 받기·할 일 만들기). 관리자가 화면에서 직접 만듦.
- 외부 앱: 들어오는 웹훅(Apps Script 등에서 채널로 글 올리기), 구글 캘린더·시트 연동(앱 캘린더 ↔ 구글 캘린더 포함), 워크툴 알림을 이 앱 채널로 받기.

### 4. 마무리 — 맨 마지막
- 직원 등록 일괄 가져오기(워크툴 '직원' 카드와 같은 명단)
- 루트 아이콘(소담상회 앱)이 `/app/`을 열도록 전환 — 직원들 재설치 불필요하게.

### 5. 매장 도구 옮기기 — 2단계 다음 (자리는 탭으로 이미 만들어 둠)
원제님 방향(2026-11-30): 기존 아티팩트를 그대로 옮기지 않고 다시 설계한다. 상품화(다른 기업도 쓰는 앱)까지 염두에 둔다.
- 기존 아티팩트: 워크툴 R8UVAgDG69jYDSNshtKEDw(오늘·STOCK·발주·입고·이슈·VMD·관리자) · 대시보드 J5v57R5ZDsLMVSRqUr3pmR · 근무표 4GuojiaKgBg1iZv7UyuajP · 휴무 신청 Cqe1jk9L866EzQUbr9WfqZ (claude.ai/artifact/…)
- 데이터 출처(구글 시트): 상품 DB 1_Gq8Vm8xY_farkQm6HNFOLUAJFLVgxynuzEXRzlSE3Y · 셀러관리 보드 1xTOONXaAHew5cVgk6V5j_ABLiTWB3dbVhu60cwvEbkU(둘 다 읽기만) · 실시간 재고 1d2Pgcqbzd1VPB_pBpbkBTIWItr2C4dzDnbQ7NdD7hsA · 실시간 매출(토스 포스 플러그인) 1cbS8c9f7zPaRhSnNfiHI2YgbCGnWGT-ZK9W0FnsKULY · 날씨 1_uB-b1sq9GH4ZwRynQjVpE669R4WDTSqtidI1f8jSG8 · 방문자 DB 1fcspHHwyzJNYxdhMu-ZlwG-hebZ9FfipBRR8IlOpjoY. 지금 아티팩트는 원제님 화면이 열려 있을 때만 시트를 읽음 → 새 앱은 서버가 늘 가져오게.
- 결정: 캘린더에서 직급(매니저·리더·스태프)과 캡틴 기능은 뺀다. STOCK의 '재고 찾기-위치 격자'는 뺀다 (2026-11-30).
- 회사(워크스페이스) 단위 구조 전환은 상품화 때 하기로(원제님 2026-11-30, 지금은 안 함). 대신 매장 도구 데이터 위치는 `web/src/store.js`의 dataPath()·`functions/sheets.js`의 dataPath() 한 곳에서만 정해요(나중에 여기만 바꿈).
- ✅ 데이터 연동(2026-11-30, 시트 공유 방식 · 원제님 결정): 관리 화면 '데이터 연동' 칸. 시트를 서버 계정 이메일에 보기 권한으로 공유 → 링크 붙여 넣기 → 연결. 서버 `syncSheets`(5분마다: 매출 매번, 나머지 30분) · 호출 `connInfo`·`connSave`·`connSync`(관리자만).
  - `conn/{key}`(관리자만 읽기, 쓰기는 서버) {sheetId, title, tab, at, n, err} · key = sales·stock·pdb·seller·weather·visit
  - `tables/{key}` {cols, n, chunks, hash, at} + `tables/{key}/rows/{i}` {j: JSON 1,000줄} (직원 읽기) · `sales/{YYYY-MM-DD}` 하루 매출 요약(주문 탭 기준, 예전 대시보드와 같은 계산) + `tables/sales` {last, days, h}
  - 구글 클라우드에서 Google Sheets API를 켜야 해요. 나중에 포스 API 키 연동을 이 화면에 더할 수 있게.
- ✅ 캘린더+할 일(2026-11-30, `web/src/cal.js`): 홈 📅 캘린더(월·근무표(주)·목록·근무 명단) + 사이드바 ✅ 할 일. 휴무 = **승인제**(원제님), 휴게조 남김.
  - `cal/crew` {list:[{id,name,email,ce,gone,fix}]} · `cal/cfg` {types:[{id,from,to}], maxOff} · `cal/events` {list} · `shifts/{YYYY-MM}` {d:{날짜:{a:{crewId:종류}, b:{crewId:조}}}} — 직원 읽기, 관리자 쓰기.
  - `offreq/{id}` {email, crew, name, date, memo, st wait|ok|no, by, at, dec, decAt}: 본인이 대기로 신청·취소, 관리자만 승인/반려. 승인되면 그날 근무에서 빠짐. 서버 `onOffReq`(관리자에게 알림)·`onOffDecided`(신청자에게 결과).
  - 예전 근무표·휴무 신청 아티팩트 데이터 옮김(2026-11-30): 명단 15명(퇴사 4, Gmail 연결 6), 근무 525칸(10~12월), 휴게조 60일, 이벤트 17개, 휴무 36건(예전엔 승인 절차가 없어 모두 '승인', id `old_…`). 기먼제 = 김원제.
  - 내 일정 `users/{uid}/cal`, 내 할 일 `users/{uid}/todo`(본인만). 알림은 리마인더 `users/{uid}/rem/ev_·td_`. 메시지 메뉴 '할 일로 만들기'. 프로젝트 업무 중 내 담당·마감 있는 것도 캘린더·할 일에 보임.
- 순서: 데이터 연동 ✅ → 1) 캘린더+할 일 ✅ → 2) STOCK(한 목록+필터) → 3) VMD(구역 등급·ABC·'무엇을 어디로' 지시) → 4) BOARD
아티팩트를 참고해서 조금 더 발전된 버전으로 만든다(원제님). 기존 아티팩트 데이터는 옮길 때 함께 이전.
1. 📅 캘린더(홈 안) = 근무표 + 휴무 신청 + 매장 이벤트. 월 달력, 날짜 누르면 이벤트·근무자·휴무 신청자, 각자 휴무 신청/취소, 관리자가 근무표·이벤트 작성. "오늘 근무·휴무" 띠는 넣지 않음(원제님). 근무표의 휴게 조·캡틴은 필요하면 나중에.
2. 업무 지시(프로젝트 할 일 보드와 합치기)
3. STOCK 탭 = 워크툴의 STOCK·발주·입고·이슈. 상품 DB(구글 시트) 읽는 방법(Apps Script 경유 / Cloud Functions) 먼저 정하기.
4. VMD 탭 = 워크툴의 VMD(진열 기록·요청·효과)
5. BOARD 탭 = 성과 대시보드
6. 정산

## 슬랙 UX/UI 참고 메모
- 맨 왼쪽 세로 탭: 홈 · DM · 내 활동 · 나중에 · 더 보기. 맨 위 가운데 검색창.
- 사이드바: 즐겨찾기 / 채널 / 프로젝트 / DM / (내 섹션). 안 읽음은 굵게, 멘션·DM은 숫자.
- 채널 머리: 이름 · 멤버 수 · 탭(메시지 / 캔버스 / 파일 / 고정 / 할 일). 오른쪽 패널에 스레드·프로필·채널 정보.
- 메시지: 마우스 올리면 도구 막대(반응·답글·전달·저장·더 보기 ⋯). 휴대폰은 길게 누르면 아래에서 메뉴.
- 입력창: 서식 막대, + (파일·캔버스·워크플로), 😀, @, / 명령어.
- 휴대폰: 아래 탭(홈·DM·활동·나), 한 화면씩.

## 지켜야 할 것
- **휴대폰 화면이 PC만큼 중요해요**(직원 절반이 휴대폰 사용, 원제님 2026-11-28). 덩어리마다 계획에 휴대폰 화면을 같이 넣고, 커밋 전에 에뮬레이터에서 휴대폰 크기(375×812)로 직접 확인해요. 마우스 올리기(hover)로만 되는 기능은 만들지 않고 휴대폰 동작(누르기·길게 누르기·아래 메뉴)을 같이 만들어요. 누르는 곳은 44px 이상.
- 셀러관리 보드 시트(1xTOONXaAHew5cVgk6V5j_ABLiTWB3dbVhu60cwvEbkU)와 상품 DB의 '상품 리스트(토스 포스 양식)' 탭에는 절대 쓰지 않아요(읽기만).
- 예약 작업(스케줄)은 만들지 않아요. (Claude가 원제님 대신 정해진 시각에 뭔가 실행하는 작업 이야기. 앱 서버의 1분 반복 확인 `tick`은 원제님이 2026-11-30 허락)
- 테스트 후 배포. 보안 규칙을 바꾸면 Firebase 에뮬레이터로 먼저 확인하고, 원제님 콘솔/CLI로 게시.
