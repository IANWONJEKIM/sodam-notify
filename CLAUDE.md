# 소담상회 올인원 앱 — 작업 안내 (Claude Code용)

이 저장소는 오프라인 편집샵 **소담상회**의 앱을 담고 있어요. 주인은 김원제(wonjea47@gmail.com)예요.
답변은 **한국어로, 짧고 쉽게** 해 주세요. 큰 작업은 **먼저 의견·계획을 말하고 확인받은 뒤** 만들어요. 요청하지 않은 기능은 붙이지 않아요.

## 목표
슬랙 같은 대화 앱을 뼈대로 만들고, 지금 claude.ai 아티팩트로 흩어져 있는 매장 운영 도구(워크툴, 근무표, 대시보드, 정산 등)를 하나씩 이 앱 안으로 옮겨요. **BASE CAMP는 옮기지 않아요**(앱 첫 화면이 그 역할). 앱 밖 링크용 '바로가기' 정도만 둬요.

## 저장소 구조
- `/`: 예전 '소담상회' 알림 앱은 정리했어요(원제님 2026-12-02). 남은 것 = `index.html`(새 앱 /app/ 으로 넘김) · `firebase-messaging-sw.js`(예전 앱을 깐 휴대폰에서 스스로 꺼지는 파일) · `config.js`(새 앱이 같이 쓰는 Firebase 설정). 예전 Apps Script 의 팀별 알림 트리거는 원제님이 직접 꺼야 해요.
- `web/`: **새 올인원 앱 소스 (개발 중)**. Vite + 바닐라 JS 모듈, Firebase compat SDK 10.12.2(npm). 실행 중에 `../config.js`(SODAM_CFG)를 같이 써요.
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
- 채널 들어가기·나가기(2026-11-28): 공개 채널도 `mem` = 들어간 사람. 직원은 규칙상 **자기 자신만** 넣고 뺌(비공개는 나가기만). 사이드바엔 들어간 채널만. 처음 접속할 때 공개 채널 전부에 자동으로 들어가고, 새로 생긴 공개 채널은 서버(`onChannelCreated`)가 만들 때 재직 직원 모두를 넣음(`users/{uid}.chInit`). '채널 찾아보기' 줄은 뺌(원제님 2026-12-02). 공개 채널은 직원 누구나 만듦(비공개·프로젝트는 관리자만).
- 메시지 다루기(2026-11-28): 고정 = msg {pinAt, pinBy}(멤버 누구나, pinBy는 나로만) · 나중에 보기 = `users/{uid}/saved/{c_id_mid[_rid]}`(본인만) · 전달 = 새 msg에 `fwd{uid,text,k,cid,mid,rid,at}` · 링크 = `/app/#m/{c|d}/{id}/{mid}[/{rid}]`
- 내 활동: 보낸 사람이 받는 사람의 `users/{uid}/act/{men_|rp_|re_…}` {t, from, k, cid, mid, rid, emo, text(120자), at} 에 남김. 받는 사람만 읽음, 규칙이 '받는 사람도 그 대화를 볼 수 있는지' 확인. @전체는 활동에 안 남김. 활동 본 시각 = `users/{uid}/reads/act`.
- 화면(원제님 결정 2026-11-28): 탭 = 홈 · 활동 · STOCK · VMD · BOARD · 🛡관리자(관리자에게만, 2026-12-03 · 들어갈 때 관리자 PIN 4자리, 브라우저 탭마다 한 번 · `web/src/admintab.js`, PIN 은 해시로만 둠 · 칸 = 직원·채널·자동화·데이터 연동). 탭마다 ⓘ 설명(`web/src/tabinfo.js`). PC는 맨 왼쪽 세로, 휴대폰은 아래. DM은 홈 목록에서, 나중에 보기는 활동 안(🔖 칸), 캘린더는 홈 맨 위 항목(오늘 근무·휴무 같은 띠는 넣지 않음). STOCK·VMD = 워크툴에서, BOARD = 성과 대시보드에서 옮겨 올 자리(지금은 준비 중 화면). 메시지 메뉴: PC 마우스 올리기(😀 💬 🔖 ⋯), 휴대폰 길게 누르기 → 아래 메뉴.
- 팀: 관리자가 직원 줄에 글로 적음(쉼표로 여러 개, staff.teams 목록). 팀 버튼은 없앰(원제님 2026-12-02, 팀별 채널·DM 을 따로 만들어서). 팀에 MD 가 있으면 발주 담당.
- 프로필: 직원이 직접 = 표시 이름·연락처·상태(사진은 2단계). 소속·직급 = 관리자만(규칙으로 보장).
- 탭 숫자 배지(2026-12-01 원제님): 홈 = DM 안 읽은 수(채널은 점) · 활동 = 새 활동 · STOCK = 발주 안 된 요청(확인 전·확인함, 발주 담당만) + 입고·검수(검수 전·완료 대기·이슈) + 작업(DP 정리 전) · VMD = DP 요청 진열 대기. `web/src/badges.js`가 상태로 거른 문서만 구독(앱을 켤 때 STOCK 전체를 불러오지 않게). 색인 po(st, at desc).
- 계정 바꾸기(2026-12-01 원제님, `web/src/accounts.js`): 나 메뉴에서 이 기기에 로그인해 둔 다른 계정을 누르면 다시 로그인 없이 바뀜 · '다른 계정 추가'. 계정마다 Firebase 앱 이름(칸)을 따로 씀(localStorage sodam_app · 목록 sodam_accts). 로그아웃하면 목록에서 빠지고 남은 계정으로.
  - 🔒 계정 PIN(4자리, `web/src/pin.js`): 계정 바꾸기·새 탭·다시 열기(이 기기에 계정이 여럿일 때)마다 PIN. 해시는 users/{uid}/priv/pin(본인만). 다른 계정 추가 전에 지금 계정 PIN 먼저, 새 계정은 구글 로그인 뒤 바로 PIN. 5번 틀리면 그 칸 로그아웃. 나 메뉴 '계정 PIN 바꾸기'.
- 구글 캘린더 연결(2026-12-01, 선택): 캘린더 보기 칸의 '구글 캘린더에 연결' → 내 구독 주소(.ics) 복사 → 구글 캘린더 'URL로 추가'. 내 근무·승인된 휴무·내 일정·매장 이벤트, 한쪽 방향. 서버 calFeed·ical, 규칙 functions/calrules.js, calfeed/{열쇠} 서버만.
- 앱 이름·아이콘(2026-12-01 원제님): 새 앱 이름 **소담**(아이콘 글자는 SODAM), 아이콘 = 남색(#1E3A8A) 칸에 흰 'SODAM'(Pretendard Black) `web/public/sodam-180·192·512.png`(/app/ 안). 매장·발주 구분 이름 '소담상회'는 그대로.
- 디자인(2026-11-29 원제님 확정): 블랙 뼈대(맨 위 검색 줄·탭 막대 `--rail`, 사이드바 `--side`) + 다크 블루 포인트(`--accent` #1E3A8A, 다크 모드 #3B5FD0, 글자용 `--accent-text`). 글꼴 Pretendard(npm `pretendard`, 필요한 글자만 내려받음). 탭·버튼 아이콘은 `web/src/ui/icons.js`의 선 아이콘 `ic('이름')`, 내용 속 이모지(반응·상태)는 그대로. 시안: docs/design-draft.html
- 🗗 새 창으로 열기(2026-12-03, PC만, `web/src/pop.js`): 채널·DM ⋯ 메뉴(사이드바·대화 머리) → `/app/?pop=c_{id}|d_{id}` 작은 창(대화만, 목록·탭 막대 없음, 같은 대화는 같은 창). 로그인·PIN 은 연 창 그대로. 새 창은 좁아도 PC 동작(`phoneUI()` = 좁고 새 창 아님: 마우스 도구 막대·Enter 보내기), 화면 넘기기만 narrow().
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
- ✅ / 명령어(2026-12-01, `web/src/slash.js`): 입력창 맨 앞 / → 목록(멘션 고르기와 같은 자리). /할일 [내용] · /휴무 · /일정 · /캘린더 · /발주 · /DP · /상태 · /워크플로 · /캔버스 · /검색 [말]. 이미 있는 버튼 동작을 그대로 눌러 실행. 없는 명령이면 그냥 글로 보냄, 명령 이름과 같은 글은 // 로.
- ✅ 링크 미리보기(2026-11-30): 새 메시지·답글 글에 링크가 있으면 서버(`functions/preview.js`)가 페이지의 og 제목·설명·사진을 읽어 메시지에 `lp: [{u, t, d, i, s}]`로 붙임(최대 2개). 내부망·로컬·메타데이터 주소는 막음(주소를 IP로 바꿔 확인, 넘겨주기도 매번 확인), 4초·최대 2MB(<head>까지). 내 메시지는 × 로 숨기기(`lpOff: true`). 고친 글에는 다시 안 붙음. 테스트 `tests/preview.test.js`.

### 3. 워크플로 빌더 · 외부 앱 연동 — 5단계 다음
- ✅ 워크플로(2026-12-01, `functions/wf.js` · `web/src/wf.js`): 관리 화면 '⚡ 워크플로' 칸에서 관리자가 '시작 조건 → 동작'으로 만듦. 휴대폰도 같은 화면(한 줄씩).
  - 시작 조건: ⏰ 정해진 시각(요일·시각, 서버 tick 1분마다, 지난 지 10분 안·하루 한 번 lastKey) · 😀 이모지 반응(채널 또는 모든 채널, 기본 6개 이모지, onMsgReact) · 👋 새 멤버(채널 mem 늘면, onChannelJoin) · ⚡ 바로가기(채널 머리 ⚡ → 양식 → 서버 wfRun, 채널을 볼 수 있어야 함).
  - 동작: 💬 메시지(채널에 '⚡ 워크플로 이름'으로, uid 'wf_{id}' + bot{n}) · 📝 양식(바로가기에서만, 짧은 글·긴 글·고르기·날짜, 필수) · ✅ 할 일(시작한 사람 또는 지정한 사람의 To Do, 기한 오늘·내일·3·7일 뒤) · 🔔 알림(활동 t:'wf' + 휴대폰 알림). 글 속 {사람}(@부르기) {채널} {날짜} {답변} {질문 이름}.
  - `wf/{id}` {name, on, trig{k sched|react|join|manual, cid, days, time, emo}, acts[], by, at, runs, lastRun, lastErr, lastKey} — 직원 읽기, 관리자 쓰기(규칙+테스트). 실행은 서버만. 규칙만 `functions/wfrules.js`(다른 모듈 안 씀 — CI는 functions 패키지를 안 깔아요). 테스트 `tests/wf.test.js`.
  - 🔗 웹훅으로 시작(trig.k 'hook', trig.cid = 기본 채널): 저장하면 hooks 에 kind 'wf' 주소가 생김. 받은 칸이 {칸 이름}·{답변}.
  - 같은 반응·입장은 한 번만(wf/{id}/once/{열쇠}). 반응 '모든 채널' = 공개 채널만. 검수 기록 docs/review-log.md.
- ✅ 들어오는 웹훅(2026-12-01, 'web/src/hooks.js'·서버 hook·규칙 functions/hookrules.js): 관리 화면 '🔗 들어오는 웹훅'에서 이름·채널 고르고 주소 만들기 → POST https://asia-northeast3-sodam-notify.cloudfunctions.net/hook/{열쇠} {"text"} 또는 그냥 글 → 채널에 '🔗 이름 · 웹훅'.
  - hooks/{열쇠} {name, kind ch|wf, cid, wf, on, by, at, cnt, lastAt, win, n} 관리자만(열쇠 = 비밀). 1분 30번, 꺼 두면 404. 형식 표시 없이 보내도 원래 바이트로 다시 읽음.
- ✅ 🔔 업무 알림(2026-12-03, 'functions/biz.js'·규칙 functions/bizrules.js·화면 web/src/bizn.js): 관리자 탭 → 자동화 맨 위. 16종류마다 글을 올릴 채널을 고름(안 고르면 안 보냄). 서버가 '🔔 업무 알림'(uid 'biz', bot{k:'biz'}) 이름으로 짧은 글 → 채널 알림이 각자 설정대로 휴대폰에.
  - 바로: 발주 요청·요청 취소(발주 전에 지움)·수량 변경·발주 불가(oreq) · 발주서 등록(po 만듦) · 이슈 등록(iss) · 입고 완료 대기(po st wait) · 로스 등록(loss) · 작업(po st done, 검수 끝) · 입고 완료(po tasks.dp 생김) · DP 요청(dpreq).
  - 매일 오전 11시 한 번(tick, bizn/day {last}): 유통기한 D-30·14·7·3·당일 · 품절(재고 관리 + 0 이하) · 재고 부족(최소 재고 미만) · VMD 오늘 할 일(정기 휴무·공휴일엔 안 보냄) · VMD 성과(14일 전 DP 기록 브랜드). 보낼 게 없으면 안 올림.
  - bizn/cfg {ch:{종류:채널id}, by, at} 관리자만(규칙+테스트). 테스트 tests/biz.test.js.
- ✅ 구글 캘린더 양쪽(2026-12-03, 원제님 A안): 앱 → 구글 = 예전 구독 주소(calFeed·ical) · 구글 → 앱 = 각자 구글 캘린더 'iCal 형식의 비공개 주소'를 캘린더 '구글 캘린더 연결' 창에 붙여 넣기 → 서버 `gcalPull`(저장하며 바로 가져오기·지금 다시·끊기, 처음부터 실패하면 주소 안 남김) + tick 이 30분마다(`functions/gcalin.js`). 주소 `gcal/{uid}`(앱에서 아무도 못 읽음, 규칙+테스트), 일정 `users/{uid}/priv/gcalev` {list[{s,e,t1,t2,title}], n, at, err}(본인만, 30일 전~180일 뒤, 800개). 반복 일정 풀기·시간대 = `functions/icsparse.js`(테스트 tests/ics.test.js, calendar.google.com 주소만). 캘린더 보기 체크 '구글 캘린더'(파랑), 날짜 칸·날짜 상세 '구글 캘린더(나만)'. 서로 고치기는 안 됨(각자 자기 쪽에서).
- 외부 앱(남은 것): 없음. 워크툴 알림 받기는 STOCK·VMD 가 앱 안으로 와서 뺌(2026-12-01).
- 검수: 기능마다 중간에 따로 코드 검토하고 docs/review-log.md 에 찾은 것·고친 것·한계를 남겨요(원제님 2026-12-01).

### 4. 마무리 — 맨 마지막
- 직원 등록 일괄 가져오기 — 원제님이 직접 넣기로(2026-12-01)
- ✅ 예전 루트 알림 앱 정리(2026-12-02, 원제님) · 2026-12-03부터 새 앱만 씀
- ~~루트 아이콘 전환~~ → 하지 않기로(원제님 2026-12-01): 직원 모두 새 앱(https://ianwonjekim.github.io/sodam-notify/app/)을 새로 설치. 원제님이 링크·설치법·사용법을 따로 공지. 루트의 예전 알림 앱은 그대로 둠(나중에 정리).

### 5. 매장 도구 옮기기 — 2단계 다음 (자리는 탭으로 이미 만들어 둠)
원제님 방향(2026-11-30): 기존 아티팩트를 그대로 옮기지 않고 다시 설계한다. 상품화(다른 기업도 쓰는 앱)까지 염두에 둔다.
- 기존 아티팩트: 워크툴 R8UVAgDG69jYDSNshtKEDw(오늘·STOCK·발주·입고·이슈·VMD·관리자) · 대시보드 J5v57R5ZDsLMVSRqUr3pmR · 근무표 4GuojiaKgBg1iZv7UyuajP · 휴무 신청 Cqe1jk9L866EzQUbr9WfqZ (claude.ai/artifact/…)
- 데이터 출처(구글 시트): 상품 DB 1_Gq8Vm8xY_farkQm6HNFOLUAJFLVgxynuzEXRzlSE3Y · 셀러관리 보드 1xTOONXaAHew5cVgk6V5j_ABLiTWB3dbVhu60cwvEbkU(둘 다 읽기만) · 실시간 재고 1d2Pgcqbzd1VPB_pBpbkBTIWItr2C4dzDnbQ7NdD7hsA · 실시간 매출(토스 포스 플러그인) 1cbS8c9f7zPaRhSnNfiHI2YgbCGnWGT-ZK9W0FnsKULY · 날씨 1_uB-b1sq9GH4ZwRynQjVpE669R4WDTSqtidI1f8jSG8 · 방문자 DB 1fcspHHwyzJNYxdhMu-ZlwG-hebZ9FfipBRR8IlOpjoY. 지금 아티팩트는 원제님 화면이 열려 있을 때만 시트를 읽음 → 새 앱은 서버가 늘 가져오게.
- 결정: 캘린더에서 캡틴 기능은 뺀다. STOCK의 '재고 찾기-위치 격자'는 뺀다 (2026-11-30). 직급은 다시 넣음(2026-12-03, 아래 근무자 이름표).
- 회사(워크스페이스) 단위 구조 전환은 상품화 때 하기로(원제님 2026-11-30, 지금은 안 함). 대신 매장 도구 데이터 위치는 `web/src/store.js`의 dataPath()·`functions/sheets.js`의 dataPath() 한 곳에서만 정해요(나중에 여기만 바꿈).
- ✅ 데이터 연동(2026-11-30, 시트 공유 방식 · 원제님 결정): 관리 화면 '데이터 연동' 칸. 시트를 서버 계정 이메일에 보기 권한으로 공유 → 링크 붙여 넣기 → 연결. 서버 `syncSheets`(5분마다: 매출 매번, 나머지 30분) · 호출 `connInfo`·`connSave`·`connSync`(관리자만).
  - `conn/{key}`(관리자만 읽기, 쓰기는 서버) {sheetId, title, tab, at, n, err} · key = sales·stock·pdb·seller·weather·visit
  - `tables/{key}` {cols, n, chunks, hash, at} + `tables/{key}/rows/{i}` {j: JSON 1,000줄} (직원 읽기) · `sales/{YYYY-MM-DD}` 하루 매출 요약(주문 탭 기준, 예전 대시보드와 같은 계산) + `tables/sales` {last, days, h}
  - 구글 클라우드에서 Google Sheets API를 켜야 해요.
  - 🟦 토스플레이스 Open API 매출(2026-12-05, `functions/toss.js`·`functions/tossrules.js`·화면 `web/src/toss.js`): 개발자센터에 매장마다 앱이 따로(store → 상회 668938, eats → 이츠 645347). 키는 매장마다 3개씩 6개(TOSS_SANG_·TOSS_EATS_ + ACCESS_KEY·SECRET_KEY·WEBHOOK_SECRET, 웹훅은 merchantId 로 그 매장 비밀값을 골라 확인)이고 **Secret Manager 에만**(원제님이 `firebase functions:secrets:set`, 저장소·채팅엔 없음). 웹훅 `tossHook`(주문 완료·취소 → 서명·5분 시각 확인, x-toss-webhook-id 로 한 번만(tosswh, 3일 뒤 지움), 두 매장만 → 주문 다시 조회해 저장) + tick 5분마다 by-cursor 로 맞춰 보기(10분 겹침, 처음 가져오기를 한 매장만). 주문 → 시트 '주문'·'주문상품' 줄과 같은 모양 → parseSales 그대로(판매·취소·내부출고·0원, 영업일 = 주문 시작 한국 날짜). 저장 `pos/{sang|eats}/orders/{id}`(서버만) · `pos/{store}/days/{날짜}`(직원 읽기) · `pos/{store}` 상태(관리자) · `pos/cfg` {src sheet|api}: api 면 상회 BOARD(sales/{날짜})를 API 로 채우고 시트 값은 `pos/sheet/days` 에 비교용. 관리자 탭 → 데이터 연동 맨 아래 카드: 매장별 처음 가져오기(이어서 자동) · 최근 14일 시트 vs API · 상회 BOARD [구글 시트 | API](두 번 눌러). 재고는 Open API 에 수량이 없어서 시트 그대로. 테스트 tests/toss.test.js.
  - 🟦 포스 플러그인 재고(2026-12-05, 소담상회만 · 원제님 B안): 저장소 `plugin/`(토스 POS 웹 워커 플러그인, 플러그인 ID `sodam-app-store-stock`, 공식 템플릿과 같은 webpack, `npm run zip` → `sodam-app-store-stock-버전.zip` 을 개발자센터에 올림). 포스 안에서 켜질 때·결제·취소·주문 완료·상품 변경(30초 모아서, 최소 45초 간격)·10분마다 getCatalogs → `stockPush`(머리 x-sodam-key) 로 상품 전체(ID·이름·바코드·카테고리·재고·판매가·재고 관리·마지막 변경 시각). 연결(1.0.6, 원제님 2026-12-05 '열쇠 전부 없애고 처음부터'): 손으로 넣는 열쇠 없음. 기기(테스트 단말기)마다 처음 켜질 때 열쇠를 스스로 만들어 포스 secureStore 에 둠 → 처음 보는 열쇠는 202 '연결 요청'(secrets/stockpair {d:{지문6자:{h,at,first,n,v}}}, 하루 지나면 빠짐, 5대까지, 재고는 버림) → 관리자 카드 '포스 연결'에서 (모두) 승인·거절 → secrets/stockpush {hs:[지문]}(5대까지) · '처음부터 다시'(두 번) = 승인·요청·포스 소식 지우고 STOCK 재고는 시트로. ACL 은 도메인까지만(https://asia-northeast3-sodam-notify.cloudfunctions.net — 주소 끝까지 넣었을 땐 포스 요청이 서버에 안 왔음). 포스 화면 알림(켜짐·승인 대기·처음 보냄·오류) · 포스 소식(켜짐·오류) pstock/diag. 서버엔 지문만(secrets/stockpush). 저장 `pstock/meta`+rows(서버만) → `functions/stockrules.js` 가 재고 시트와 같은 표로 → normStock 그대로. `pos/cfg.stock` = 'plugin' 이면 buildInv 가 플러그인 값(30분 넘게 소식 없으면 시트). 관리자 카드 '포스 플러그인 재고': 받은 상태·포스 연결(승인)·시트와 비교·STOCK 재고 [구글 시트 | 포스 플러그인]. ACL = stockPush 주소. 테스트 tests/stockplug.test.js.
  - 📤 일별 매출 → 구글 시트(원제님 2026-12-05, `functions/dayout.js`·규칙 `functions/dayoutrules.js`·화면 `web/src/dayout.js`): 데이터 연동 맨 아래 카드. 새 시트를 서버 이메일에 **편집자**로 공유 → 링크 연결 → 「일별 매출」 탭(없으면 만듦) A~E 칸에 날짜 | 상회 결제 건수 | 상회 할인 포함 매출 | 이츠 결제 건수 | 이츠 매출(상회 = sales/{날짜}, 이츠 = pos/eats/days). tick 이 10분마다 오늘·어제를 고쳐 쓰고 그날 처음엔 처음부터 다시. 쓰기 권한(spreadsheets 범위)은 dayout.js 만 쓰고, 읽기 전용 두 시트·데이터 연동 원본 시트엔 못 씀(writeOk). conn/dayout(관리자) · 호출 dayout(관리자). 테스트 tests/dayout.test.js.
  - API 키(2026-12-03): 카드마다 [구글 시트 | API]. 키 원문은 `secrets/{key}`(규칙상 앱에서 아무도 못 읽음, 서버만) · 화면엔 `conn/{key}.api` {last4, extra, test} 끝 4자리만. 서버 `apiKeySave`(저장하며 바로 시험 호출)·`apiKeyDel`(관리자만). 지금 시험 호출은 기상청(ASOS 일자료)만, 토스플레이스·방문자는 키만 저장(안내 문서 받으면 가져오기 붙임, 그전엔 시트).
- ✅ 캘린더+할 일(2026-11-30, `web/src/cal.js`): 홈 📅 캘린더 + 사이드바 ✅ 할 일. 휴무 = **승인제**(원제님), 휴게조 남김.
  - 화면(원제님 2026-11-30 다듬기): 월 달력 하나(근무 종류·근무표·목록 없음). 칸엔 이벤트·근무자 이름 전부(휴대폰도, 칸이 아래로 늘어남)·내 휴무·내 일정. 다른 사람 휴무는 안 보임(수도 X). 보기 체크(근무·휴무·이벤트·내 일정) = PC 달력 왼쪽 아래, 휴대폰 ☰ 왼쪽 서랍(구글 캘린더처럼). 날짜 칸 = 보기만.
  - 휴무 신청 = 별도 달력에서 여러 날 고르고 메모(선택) → 한 번에 신청. + 일정 = 날짜·시간·내용·알림 화면.
  - 근무자 이름표(원제님 2026-12-03): 근무 명단에서 직급 crew.rk = m 매니저 | l 리더 | 없음 스탭(관리자 탭 직원 직급과 별개) → 날마다 매니저→리더→스탭, 같은 직급은 가나다. 이름표 색 = 매니저 남색 · 리더 파랑 · 스탭 연한 하늘(색 설명 없음), 성 빼고 이름만(한글 세 글자, 같은 이름 있으면 성까지), 나 = 연두색 이름표(테두리 없음, 2026-12-04). '사람 골라 보기'(PC 달 이동 아래 칩 줄, 휴대폰 ☰ 서랍) = 고른 사람만 진하게(C.pick, 기기에서만). 사이드바 "To Do List"(기한 칸 왼쪽 끝 + D-n, 급한 순). 다시 그려도 같은 화면이면 .page 스크롤 자리 지킴(render.js keepScroll).
  - 📋 보고용 근무자 명단(원제님 2026-12-04, 예전 근무표 아티팩트 대신): 로그인 없이 비밀 주소 `https://asia-northeast3-sodam-notify.cloudfunctions.net/roster/{열쇠}` → 서버 `roster`가 열 때마다 최신으로 HTML 한 장(`functions/rosterpage.js`, 지난 2달~다음 3달). 날짜별 근무자 **이름만**, 이름표(색 없이 한 가지, 성까지 다 · 원제님 2026-12-04)(앱과 같은 순서: 매니저→리더→스탭, 같은 직급은 가나다 · calrules.byRank), 휴무일(board/cfg closed·hol)은 흐리게 '휴무'(그날 근무가 잡혀 있으면 이름도). 위에 고른 날(처음엔 오늘) 근무자 크게, PC 월 달력 · 640px 아래 날짜별 목록. 열쇠 `roster/{열쇠}` {by, at} 앱에서 아무도 못 읽음(규칙+테스트), 하나만 살아 있음. 관리 = 캘린더 관리 → 근무 명단 맨 위 카드(만들기·복사·열어 보기·새로 만들기(두 번 눌러, 예전 링크 끊김)·끊기, 서버 `rosterLink` 관리자만).
  - 근무자 계산은 **한 곳** `functions/calrules.js`(fixedOn·onDayOf·dayIds) — 앱 캘린더 cal.js · 보고용 명단(rosterDays) · 구독 주소(workDays)가 같이 씀. 테스트 tests/roster.test.js(예전 cal.js 계산과 무작위 근무표로 날마다 비교).
  - 고정 근무 요일: crew.dh=[{f 시작일, d[요일]}] (바꾸면 오늘부터 새 규칙), 계약 종료일까지 자동 근무. shifts a[id] = '근무'(넣음)·'x'(고정 요일인데 뺌)·없음(규칙대로).
  - 관리(관리자만, 캘린더 오른쪽 위): 근무 배치(사람 고르고 날짜 눌러 넣고 빼기 · 고른 사람의 그달 근무 일수 표시(승인 휴무 뺌, 2026-12-04) + 휴무 신청이 달력·옆 목록에 같이 보여 바로 승인/반려, 휴무 승인 탭 없음) · 휴게조(**매일 자동**: 고정 휴게조 먼저, 나머지는 고르게 · 고친 날만 `b` 저장 · 자동으로 되돌리기 = `b` 지움, A/B/C 가로 칸) · 매장 이벤트 · 휴무 승인(모두 승인) · 근무 명단(고정 휴게조 A/B/C).
  - `cal/crew` {list:[{id,name,email,ce,gone,fix}]} · `cal/cfg` {types:[{id,from,to}], maxOff} · `cal/events` {list} · `shifts/{YYYY-MM}` {d:{날짜:{a:{crewId:종류}, b:{crewId:조}}}} — 직원 읽기, 관리자 쓰기.
  - `offreq/{id}` {email, crew, name, date, memo, st wait|ok|no, by, at, dec, decAt}: 본인이 대기로 신청·취소, 관리자만 승인/반려. 승인되면 그날 근무에서 빠짐. 서버 `onOffReq`(관리자에게 알림)·`onOffDecided`(신청자에게 결과).
  - 예전 근무표·휴무 신청 아티팩트 데이터 옮김(2026-11-30): 명단 15명(퇴사 4, Gmail 연결 6), 근무 525칸(10~12월), 휴게조 60일, 이벤트 17개, 휴무 36건(예전엔 승인 절차가 없어 모두 '승인', id `old_…`). 기먼제 = 김원제.
  - 내 일정 `users/{uid}/cal` {title, s, e(끝나는 날, 여러 날 일정 2026-12-03 · 구독 주소엔 종일로), t1, rem}, 내 할 일 `users/{uid}/todo`(본인만). 알림은 리마인더 `users/{uid}/rem/ev_·td_`. 메시지 메뉴 '할 일로 만들기'. 프로젝트 업무 중 내 담당·마감 있는 것도 캘린더·할 일에 보임.
- ✅ STOCK 1단계 상품 목록(2026-11-30, `web/src/stock.js`): 한 목록(한 줄: 상품·브랜드 | 재고 | 7일 판매 | 상태) + 필터(전체·품절·곧 품절 7일·최소 재고 아래·안 팔림 30일·유통기한 임박 30일) + 카테고리·브랜드·정렬(재고 적은·많은 순, 판매량 적은·많은 순 — 원제님 2026-12-01) + 검색(바코드 끝자리·이름·브랜드). 상품 누르면 상세(PC 오른쪽 칸, 휴대폰 한 화면): 재고·7/30일 판매·남은 날·30일 그래프·최소 재고·유통기한·메모.
  - 재고는 **열 때마다** 서버 `stockNow`(직원 누구나, 1분 안 중복은 한 번)가 시트를 다시 읽음 + 30분마다 자동. 시트 자체 갱신 시각(`upd`)을 "재고 기준"으로 보여 줌.
  - `inv/meta` {cols(INV_COLS), n, chunks, hash, upd, src, at, pull} + `inv/meta/rows/{i}` {j}: 서버 `buildInv`가 재고 시트 + 상품 DB(제조사=브랜드, 상품 ID로) + 셀러관리(업체명, 상품명으로)를 **정해진 모양**으로 (sheetparse.normStock). 화면은 이것만 읽음 → 나중에 포스 API로 바꿔도 서버만 고치면 됨.
  - 판매 = `sales/{날짜}.prods` 상품명으로 맞춤. 최소 재고는 '미만'일 때 '최소 재고 미만'(원제님 2026-12-03). 재고 관리하는 상품 중 최소 재고가 없던 850개를 3으로 채움(2026-12-03). `stockx/{상품ID}` {min, exp[{d,q,memo}], memo, stop(판매 중단 true), stopAt, by, at} 직원 누구나(규칙+테스트). 판매 중단(원제님 2026-12-04): 상세 맨 아래 '판매 중단'/'판매 재개', 필터 '판매 중단'('안 팔림' 필터는 뺌), 판매 중단 상품은 품절·재고 부족 필터·업무 알림에서 빠짐(유통기한은 그대로).
  - 예전 워크툴 옮김: 최소 재고 34개(0은 뺌)·끝나지 않은 유통기한 120개 → 상품 140개 (바코드로, 못 맞춘 것 0). stockhold(잠깐 빼기) 4개는 안 옮김.
- ✅ STOCK 2단계 발주(2026-12-01, `web/src/order.js`): STOCK 위 [상품 | 발주] · 발주 안 [발주 요청 | 발주서 | 히스토리]. 상품 상세 "발주 요청에 담기"(담기 = 이 기기 localStorage) → 요청 쓰기(구분 소담상회·소담이츠·로컬팝업·기타 행사, 상품 찾아 담기, 목록에 없는 상품 직접, 메모).
  - **발주 담당 = 관리자 + MD 팀**(규칙 isOrderer): 내용 확인 · 발주 변경(수량+사유, q0 남김) · 발주 불가(사유)·취소 · 엑셀 발주서 올리기(SheetJS CDN, 머리글·열 자동 맞춤, 업체명·입고 예정일 읽기, 관련 요청 자동 선택 → 발주 완료) · 발주서 지우기. 요청한 사람: 발주 전까지 수정(확인 풀림)·취소.
  - `oreq/{id}` {ch, lines[{id,n,b,br,q,q0,x}], memo, st open|checked|ordered|rejected, by, at, chkBy/At, changes[], edits[], rejWhy/By/At, prevSt, poId, poTitle, ordMemo, ordBy, ordAt} · `po/{id}` {ch,title,vendor,file,date,eta,memo,phone,email,lines[{id,n,b,o,m,e,p,q,got,st}],st open|checking|issue|wait|done,by,at}. 알림: onOreq(새 요청→담당) · onOreqUpd(변경·불가·완료→요청자), 링크 `#stock/order`.
  - 예전 워크툴 옮김: 발주 요청 47 · 발주서 118(줄 283, 상품 ID 238 맞춤) · 같은 문서 id. 앱 계정이 없는 사람(OM·영·JI UNG·inbornguy·Jin)은 `byN` 등 이름으로 보여 줌. 엑셀 속 상품 사진은 아직 안 옮김.
- ✅ STOCK 3단계 입고(2026-12-01, `web/src/rcv.js`): STOCK [상품 | 발주 | 입고] · 입고 안 [검수 · 작업 · 이슈 · 로스 · 입고 완료]. 직원 누구나.
  - 검수: 받은 수량 + 품목마다 완료/이슈(유형·내용·사진 3장) → 검수 완료 시 이슈·부족 있으면 po.st issue(이슈 탭 "업체 확인": 추가 입고 → n차 발주서 / 입고 완료 → 완료 대기 → 확인 완료) 없으면 done. 작업 = 상품 등록·POS 재고·바코드·POP + DP 요청(dpreq 만듦) 또는 적재 완료 → 입고 완료.
  - `iss/{id}` · `loss/{id}` · `dpreq/{id}`(VMD 단계에서 이어 받음) · po.tasks{reg,pos,bc,pop,dp{mode req|stock,reqId}}. 사진 Storage `stock/{iss|loss}/{uid}/{파일}`(직원 읽기·본인 칸), 옮긴 사진 `stock/old/mig/`.
  - 규칙: po 수정은 직원 누구나, 새 발주서는 담당(추가 입고분은 parent 있으면 직원도), iss·loss 기록 직원·지우기 기록자/담당.
  - 예전 워크툴 옮김: 이슈 39(사진 27) · 로스 4(사진 4) · DP 요청 52 · 발주서 118의 작업 기록(tasks)과 진행 중 발주서 상품 사진 30. 끝난 발주서의 상품 사진 158장은 안 옮김(필요하면 같은 방법으로).
- ✅ VMD(2026-12-01, `web/src/vmd.js`): 왼쪽 메뉴 [오늘 할 일 · DP 요청 · DP 기록 · 성과 · 구역 · 설정(관리자)]. **구역 등급은 사람이 정하지 않고 데이터로만**(원제님 결정).
  - 계산(화면에서 매일): 브랜드 = 상품 DB 제조사. 매출 ABC = 최근 30일 매출 상위 20%/30%/나머지. 추세 = 최근 7일 vs 이전 4주(매장 전체 흐름으로 보정). 성과 = DP 전 14일 vs 후 14일 하루 매출(매장 흐름 보정, ±15%), 14일 지나야 판정, 전 14일 5개 미만이면 판단 보류. 구역 효과 = 그 구역으로 옮긴 DP 성과 평균(적으면 평균 쪽으로 당김), 3건 이상이면 A/B/C(삼등분).
  - 오늘 할 일 순서: 재고 보충 → (DP 바꾼 지 14일 안이면 건너뜀) 신상 노출 → 자리 맞바꾸기 → 급락(손보기→옮기기) → 급증 → 재고 과다 · 하루 최대 n건 + 시험 진열 1건(측정 모자란 구역). 넘기기 = 이 기기에만.
  - `dplog/{id}` {v:2, date, brand, items[{n,b,id}], from{fl,z,s}|null, fromNew, to|null, out, rs[], why, bf[], af[](사진 Storage `stock/dp/`), by, byN, at, reqId} 직원 쓰기(본인), 지우기 관리자·본인 · `vmd/cfg` {zones{1F[],2F[]}, ex{c[],m[],n[]}, rule{cool,newd,down,up,over,daily}} 관리자만 쓰기. DP 요청(`dpreq`)은 입고에서 와서 진열 완료 = DP 기록.
  - 예전 워크툴 옮김: DP 기록 281(예전 v1 기록은 구역 이름으로 자리 추정) · VMD 제외 목록. 예전 일별 상품 매출 10/1~11/3을 `sales/{날짜}`(old:true)로 채움. DP 사진은 아직 안 옮김.
- ✅ BOARD(2026-12-01, `web/src/board.js`): 예전 성과 대시보드를 옮김. **직원 모두 봐요**(원제님). 왼쪽 메뉴 [개요 · 매출 · 상품·카테고리 · 브랜드 · 방문·전환 · KPI · 달성 기록]. 엑셀 올리기·데이터 탭은 없앰(서버가 시트를 가져옴), 결제수단·카드사 표는 실시간 시트에 없어서 뺌.
  - 데이터: 매출 `sales/{날짜}`(서버 parseSales: hours·cats·prods·size·aovb·maxOrder 등, 9/30~11/3은 예전 대시보드 기록 old:true) · 방문자·비고 `tables/visit` · 날씨 `tables/weather` · 브랜드 = STOCK 재고 목록의 br(상품 이름으로). 판매 없는 브랜드·상품도 0으로 보여 줌. 정렬은 브랜드·카테고리·상품 모두 매출 높은·낮은 순, 판매량 높은·낮은 순(원제님 2026-12-01).
  - `kpi/{YYYY-MM}` {t{지표:값}, auto keep|grow|chal|adv, lvSrc rule|manual, why, at, fin{at, dt{날짜:[매출,건수,구매율]}, lvl}} · `board/cfg` {closed[요일](기본 월), hol[임시 공휴일]} — 직원 읽기, 관리자 쓰기.
  - KPI 규칙(예전 그대로): 자동 목표 = 직전 3개월(+작년 같은 달) 평균 × 수준(유지 1·성장 1.1·도전 1.2·모험 1.5) · 자동 수준 = 지난달 하루 목표 달성일 70%↑ 올림/50~70% 그대로/50%↓ 내림 · 하루 목표 = 월 목표 × 요일 비중 × 날씨 보정(12월부터). 관리자가 BOARD를 열 때 이번 달 수준 저장·지난달 하루 목표 고정.
  - 소담이츠(원제님 2026-12-05): 매출·상품·카테고리 메뉴만 제목 오른쪽 [소담상회 | 소담이츠 | 통합]. 화면은 똑같고 데이터만 바뀜 — 이츠 = 토스 API `pos/eats/days`(직원 읽기), 통합 = 날마다 상회+이츠 더함(board.js withStore·mergeDay, 그리는 동안만 POS 를 바꿔 끼움). 다른 메뉴·KPI·엑셀은 상회만(이츠·통합일 땐 엑셀 버튼 숨김). 이츠만 볼 땐 안 팔린 상품 0 채우기(상회 재고 목록) 안 함.
  - 기간(원제님 2026-12-04): 오늘·어제·이번 달·지난 달·최근 7일·최근 4주·전체·기간 선택(B.cf~B.ct, 날짜 두 칸). 할인 포함 매출(= 할인 전 금액 gross, 없던 예전 기록은 매출+할인액) = 매출 화면 '기간별 매출'의 월·주·일 줄마다 '실 매출 | 할인 포함' 두 칸(휴대폰은 건수·객단가 빼고), 엑셀 매출 분석 요약·일별 표에도(보고용). 매출 타일 옆에 할인 포함 매출 타일(반씩, 금액 전부 · 원제님 2026-12-05).
  - 엑셀로 내보내기(오른쪽 위 '엑셀'): 고른 기간의 매출 분석·상품·카테고리·브랜드 시트, 예전과 같은 내용(ExcelJS CDN). KPI 화면에 그 달 날씨 보정값 표시.
  - 예전 대시보드 옮김: 일별 상세 매출 29일(9/30~11/3) · KPI 3개월(11월 '성장' 직접).
- 순서: 데이터 연동 ✅ → 1) 캘린더+할 일 ✅ → 2) STOCK 1·2·3단계 ✅ → 3) VMD ✅ → 4) BOARD ✅ → 다음: 3단계(워크플로·외부 연동) → 4단계
아티팩트를 참고해서 조금 더 발전된 버전으로 만든다(원제님). 기존 아티팩트 데이터는 옮길 때 함께 이전.
1. 📅 캘린더(홈 안) = 근무표 + 휴무 신청 + 매장 이벤트. 월 달력, 날짜 누르면 이벤트·근무자·휴무 신청자, 각자 휴무 신청/취소, 관리자가 근무표·이벤트 작성. "오늘 근무·휴무" 띠는 넣지 않음(원제님). 근무표의 휴게 조·캡틴은 필요하면 나중에.
2. 업무 지시(프로젝트 할 일 보드와 합치기)
3. STOCK 탭 = 워크툴의 STOCK·발주·입고·이슈. 상품 DB(구글 시트) 읽는 방법(Apps Script 경유 / Cloud Functions) 먼저 정하기.
4. VMD 탭 = 워크툴의 VMD(진열 기록·요청·효과)
5. BOARD 탭 = 성과 대시보드
6. ✅ 정산 옮김(2026-12-04): BOARD 왼쪽 메뉴 '정산'(PIN). **예전 정산 아티팩트 코드를 그대로** web/public/settle.html 로 옮겨 그 칸 위에 띄움(iframe, settle.js 가 window.claude 대신 다리: db → Firestore st_{이름}(목록 안의 목록은 {__a}로 바꿔 저장·update 는 깊게 합치기) · Google Sheets get_values → 서버 settleSheet(settlerules.SHEETS 의 시트·범위만, 읽기만) · Gmail send_message → 서버 settleMail(공용 Gmail SMTP) · assets(사업자등록증) → st_assets 나눠 저장 · downloads → 브라우저 내려받기). 화면·기능은 예전 그대로(정산 만들기·지급 관리·업체 정보·정산 기록·설정), 색만 앱 남색.
   - PIN: 관리자 탭 → 정산에서 정함(서버 settlePinSet, secrets/settle_pin 해시+소금) → BOARD → 정산에서 넣으면 서버 settleUnlock 이 settleok/{uid}.until(12시간, 10분 5번까지) → 규칙이 st_* 를 이 사람만. '잠그기' = 바로 닫음. 메일 앱 비밀번호도 관리자 탭 → 정산(settleMailKey, 저장하며 시험 메일, st_meta/mail 에 끝 4자리).
   - 매출 출처(원제님 2026-12-05): 관리자 탭 → 정산 맨 위 '정산 매출 출처' [구글 시트 | API(12/1부터)](API 는 두 번 눌러) = pos/cfg.settle. API 면 서버 settleSheet 가 실시간 매출 시트를 넘길 때 SETTLE_CUT(2026-12-01) 전 날은 시트 줄, 그날부터는 pos/sang/orders(토스 API, 시트와 같은 칸)로 바꿔 넘겨요 — 정산 화면은 그대로, 바꾼 뒤 '실시간 매출 불러오기' 다시. 검수 = 같은 카드의 시트 vs API 비교(settleSrc, 12/1~어제, 정산 화면 계산 그대로 상품 줄마다 수량·정가·실판매금액·카테고리 · 날짜별 합계 · 다른 줄 예시). 규칙 functions/settlerules.js(mixRT·settleOut·settleCmp), 테스트 tests/settleapi.test.js(settle.html 계산을 그대로 꺼내 서버 계산과 같은지 확인).
   - 예전 데이터 옮김(읽기만, 예전 앱은 그대로): 정산 기록 2(9~10월 마감·11월 확정) · 업체 195 · 세금계산서·지급 3 · 받은·메일 기록 2 · 설정·상품 이름 연결. 옮기지 않은 것: 상품 DB 복사본(시트에서 다시 불러옴) · 함께 쓰던 매출(실시간 매출 불러오기·리포트 엑셀로 다시) · 사업자등록증 파일 2개(설정에서 다시 올리기). 예전 사람 이름 = st_names/map(김원제·OM·윤주서).
   - 처음 결정 기록: : 탭을 따로 두지 않고 BOARD 왼쪽 메뉴 '달성 기록' 아래 '정산'. 예전 정산 아티팩트(XwiC2wPfrygiFczUt3KAge)의 **기능을 모두** 그대로(자동 메일링 포함) — 구조·화면은 바꿔도 됨(단계 막대: 데이터→확인할 것→검수·확정→보내기→세금계산서→마감, 업체 한 줄 + 오른쪽 정산서). 쓰는 사람 = BOARD PIN(4자리)을 아는 모두 → BOARD 탭 들어갈 때 PIN. 정산 데이터(계좌 등)는 서버가 PIN을 확인한 사람만 읽게(규칙). 정산 메일 = 회사 공용 Gmail ominbpt@gmail.com 로그인(SMTP + 앱 비밀번호), 받는 분께 보이는 보내는 사람 = semd@omin.co.kr(원제님 2026-12-04, 관리자 탭에서 주소·이름 바꿈, ominbpt Gmail '다른 주소에서 메일 보내기'에 등록돼 있어야 함, 답장도 그 주소로). 앱 비밀번호는 원제님이 관리자 탭에 직접(서버만 읽는 secrets, 끝 4자리만 표시, 저장하면 테스트 메일).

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
