# 🧱 코드 구조·공통 장치

파일 나눔 · 다시 그리기 · 구독 · 적던 값 지키기 · 저장 한 번만 · 새 버전 안내 · 움직임 · 화면 말

## 지금 기준 (먼저 보세요 · 아래 기록과 다르면 이쪽이 맞아요)

- 맨 앞의 저장소 구조 설명은 처음 나눴을 때 것이고, 지금 파일 지도는 CLAUDE.md 에 있어요.
- 새 서버 함수 = `fn_*.js` 에 만들고 `index.js` 목록에 한 줄.
- **앱 파일끼리 서로 물리지 않아요**(고리 0개, `tests/imports.test.js` 가 지켜요). 층 = 도우미(util·state·store·listen·redraw·acts) → 공통(`convcore`·`taskcore`·`calcore`·`ppcore`·`invdb`·`boardcore`) → 기능 화면 → `ui/layout.js`·`ui/tabs.js` → `ui/tools.js` → `ui/render.js`. 위층은 아래층만 가져와요.
- 아래층이 위층 일을 불러야 하면 위층이 **맡겨요**: 다시 그리기 `redraw.js` setRenderer·setPart · 재고와 같이 듣기 `invdb.js` withStock · KPI `boardcore.js` onKpi · 올린 뒤 보내기 `files.js` onSend.
- 큰 기능의 파일 모양 = `○○core.js`(상태·데이터·같이 쓰는 조각) + 화면별 파일 + `○○.js`(메뉴·버튼 동작). 새 화면은 `○○.js` 에 붙이지 말고 화면 파일에. 한 파일이 900줄쯤 되면 나눠요.
- 다른 안내 문서에 적힌 `vmd.js`·`rcv.js`·`board.js`·`order.js`·`cal.js`·`att.js` 의 함수는 나눈 파일에 있을 수 있어요 → 함수 이름으로 찾아요.
- 아래 기록의 예전 자리: pickHTML·fixProds·startStock 은 `invdb.js` · BOARD 기간·집계·도구는 `boardcore.js` · who·isOrderer 는 `opswho.js`.

## 자세한 기록

정한 날짜 순서예요. 같은 것을 두 번 정했으면 **나중 날짜**가 맞아요.

**목표**

슬랙 같은 대화 앱을 뼈대로 만들고, 지금 claude.ai 아티팩트로 흩어져 있는 매장 운영 도구(워크툴, 근무표, 대시보드, 정산 등)를 하나씩 이 앱 안으로 옮겨요. **BASE CAMP는 옮기지 않아요**(앱 첫 화면이 그 역할). 앱 밖 링크용 '바로가기' 정도만 둬요.

**저장소 구조**

- `/`: 예전 '소담상회' 알림 앱은 정리했어요(원제님 2026-12-02). 남은 것 = `index.html`(새 앱 /app/ 으로 넘김) · `firebase-messaging-sw.js`(예전 앱을 깐 휴대폰에서 스스로 꺼지는 파일) · `config.js`(새 앱이 같이 쓰는 Firebase 설정). 예전 Apps Script 의 팀별 알림 트리거는 원제님이 직접 꺼야 해요.
- `web/`: **새 올인원 앱 소스 (개발 중)**. Vite + 바닐라 JS 모듈, Firebase compat SDK 10.12.2(npm). 실행 중에 `../config.js`(SODAM_CFG)를 같이 써요.
  - `web/src/`: `main.js`(시작) · `firebase.js`(연결, 에뮬레이터 전환) · `state.js`(상태 S, 구독 해제 LS) · `util.js` · `auth.js` · `data.js`(구독) · `conv.js`(대화·스레드 열기) · `messages.js`(보내기·반응·수정/삭제) · `tasks.js` · `unread.js` · `mention.js` · `admin.js`(관리·새 DM·채널 설정) · `events.js`(클릭·키 입력) · `ui/`(그리기) · `style.css` + `css/`(디자인)
  - 빌드 결과는 `dist/app/` → 사이트의 `/app/`. 저장소에는 빌드 결과를 넣지 않아요.
- `firestore.rules`: Firestore 보안 규칙(저장소 맨 위). 콘솔에 게시된 것과 같아야 해요. 테스트: `tests/firestore.rules.test.js`
- `storage.rules`: 사진·파일 규칙(대화를 볼 수 있는 사람만, 본인 칸에만 올리기, 10MB). 테스트: `tests/storage.rules.test.js`. `npm run test:rules`는 firestore+storage 에뮬레이터로 돌아요.
- 배포: GitHub Pages (https://ianwonjekim.github.io/sodam-notify/), **GitHub Actions**(`.github/workflows/deploy.yml`)가 main 푸시 때 규칙 테스트 → 빌드 → 루트 파일 + `/app/` 를 함께 배포. 테스트가 실패하면 배포 안 됨.
- 코드 정리(원제님 2026-12-10 '군더더기 전부'): 날짜·이름·금액 도우미 = `util.js` 한 곳(dk·pk·addD·today·md '12/4 (목)'·mdS '12/4'·nn·won·n0·WD) · 매출 불러오기 = `salesdb.js` 한 곳(needSales·salesDays) · 옛 이름 합치기 = stock.js fixProds 하나 · BOARD 엑셀 = `boardxls.js` · KPI(목표·수준 계산·KPI 화면·달성 기록·KPI 설정) = `boardkpi.js`(2026-12-11, 화면은 그대로 BOARD 안 · 계산은 board.js 것을 가져다 씀) · CSS 같은 선택자 두 번 정의 없앰 · 서버 코드도 lint.
- 🧱 구조 규칙(검수 2026-12-20, docs/audit-2026-12-20.md): 화면 다시 그리기는 `redraw.js` 의 render·renderOverlay 만 가져와요(ui/render.js 를 직접 가져오지 않기) · 새 기능의 버튼 동작은 그 파일 맨 아래 `onActs(이름, 순서, fn)`(acts.js)로 등록하고 events.js 는 건드리지 않아요 · 같은 data-act 를 두 파일이 처리하면 tests/acts.test.js 가 실패 · 입력창 = ui/compose.js, ui/common.js 는 아바타·본문만 · 상품 찾기 결과 = stock.js pickHTML · PIN 4자리 칸 = pinbox.js. · 큰 파일 나눔(검수 3단계 2026-12-20): PEOPLE = peopletab.js(메뉴·버튼·설정) + ppcore.js(상태 P·데이터·주기·OKR 계산) + ppokr.js(OKR 대시보드·트리·상세·주간 보고·기록·만들기·체크인) + ppeval.js(평가) + ppoo.js(1:1 면담·칭찬) + pphr.js(연차·직원 카드·내 정보) · 캘린더 = cal.js(달력·휴무 신청·일정 더하기·날짜 상세·버튼) + calcore.js(상태 C·구독·근무/휴무/연차 계산·저장) + calgrid.js(달 이동·날짜 칸·휴게조 이름·근무 종류 표시·매장 일정 양식, 캘린더와 근무 관리가 같이 씀) + work.js(관리자 근무 배치·휴게조·매장 일정·휴무 승인·근무 명단·근무 종류 = calAdmPage) + pjhome.js(📁 프로젝트 페이지·전체 업무·To Do) + calgcal.js(구글 캘린더 연결·보기 창) · 서버 = functions/index.js(서버 함수 목록만) + fn_base.js(시작 설정·db·사람 찾기·sendTo·권한) + fn_chat(메시지 알림·채널·워크플로·웹훅·투표) · fn_jobs(tick·예약·runJobs) · fn_proj · fn_data(데이터 연동) · fn_off · fn_order(OPS 알림) · fn_cal(구독 주소·명단) · fn_toss · fn_plug · fn_att — 새 서버 함수는 기능 파일에 export const 로 만들고 index.js 목록에 한 줄. · 🔌 실시간 구독 = web/src/listen.js 하나(검수 5단계 2026-12-20): onSnapshot 을 직접 부르지 않고 listen('기능:무엇', 쿼리, 받기, 오류, 옵션) · 같은 열쇠 = 바꿔 끼움 · 기능 끄기 unlistenAll('기능:') · 로그아웃이면 state.js off 가 전부 끔(예전 LS·CU 목록 없앰, tests/listen.test.js 가 직접 호출을 막음, 정산 iframe 다리만 예외) · 화면 계산도 규칙 파일로(검수 4단계 2026-12-20): VMD 자리 비교·브랜드 평소 판매·DP 전후·진열 제안 = functions/vmdrules.js · BOARD 기간·집계·브랜드/카테고리·날씨 보정·KPI 목표·수준·하루 목표·달성 = functions/boardrules.js · OPS 상품 상태·찾기·거르기·정렬 = functions/opsrules.js(매일 11시 품절·재고 부족 알림 bizrules 도 같은 stockSt) — 화면 파일엔 같은 이름의 얇은 연결만, 계산을 고치면 tests/vmd·board·ops.test.js 도. 아래 설명의 cal.js·peopletab.js 함수 이름은 이 파일들에 있어요. 나눈 파일끼리는 공통 파일(ppcore·calcore)만 가져와요.
- PC 스크롤 = 화면 오른쪽 끝(.page·.stmain.ord 는 max-width 대신 양옆 여백). 휴대폰 매장 도구 탭은 메뉴 칩과 같은 제목을 빼고 버튼만(util.js topCls · CSS .top.mt).
- ⌨️ 적던 값 지키기(원제님 2026-12-23, `web/src/formkeep.js` · 테스트 tests/formkeep.test.js): 적는 중 입력란이 모두 초기화되던 것 — 예전엔 버튼을 하나라도 누르면 기억을 비워서 그 뒤 데이터가 오면 지워졌음. 이제 다시 그리기 직전 화면의 값을 읽어 옮겨요(snapFields: render·메시지·스레드·떠 있는 창). 데이터가 와서 그릴 땐 늘 그대로 + 커서도, 버튼을 눌러 그릴 땐 새 화면대로(홈에서 다른 칸을 눌렀을 땐 그대로). **저장한 뒤에도 남는 추가 칸은 저장할 때 스스로 비워야 해요(e.value = '')** · 화면에만 표시되는 고르기 버튼(점수·신호등)은 LIVE 에 등록 · 화면이 값을 따로 챙기는 칸은 data-own · innerHTML 로 입력칸을 다시 만드는 곳을 새로 만들면 snapFields 로 감싸요. 날짜·고르기 창이 떠 있으면 8초까지 다시 그리기를 미룸. 쓰던 메시지는 스레드를 열어도 그대로.
- 🔒 저장 한 번만(검수 2026-12-24, `web/src/once.js` · 테스트 tests/once.test.js): 버튼 disabled 만으로는 다시 그릴 때 풀려서 느린 인터넷에 두 건이 생겼어요 → 새 문서를 만드는 저장은 앞에 `if (held('이름')) return` + `hold('이름', 약속)`. 새 저장을 만들면 테스트 목록에도 한 줄.
- 🆕 새 버전 안내(원제님 2026-12-23, `web/src/newver.js` · 테스트 tests/newver.test.js): 켜 둔 앱은 예전 코드로 계속 돌아서 → 배포된 첫 페이지의 파일 이름이 지금 것과 다르면 위에 '새 버전이 있어요 · 새로 열기 · ✕'. 켠 지 30초 뒤·앱으로 돌아올 때·10분마다 확인, 저절로 새로 열지 않음, 적던 것(다른 대화에 쓰다 만 글·보내기 전 사진 포함)이 있으면 한 번 더 물음, ✕ = 1시간 뒤 다시. 화면 코드가 안 바뀐 배포(안내 글만 등)엔 안 뜸. **고쳤는데 그대로라고 하시면 예전 버전이 켜져 있는지부터 확인.**
- 🔤 용어 정리(원제님 2026-12-24 '조금 더 전문적인 앱으로', 위 설명의 예전 이름보다 이것이 먼저): 기능 켜고 끄기 → **기능 관리** · 처리할 것 → 대기 업무 · 관리자 메뉴 묶음 사람·소통 → 인사·커뮤니케이션 · 나중에 알려줘 → 리마인더 · 들어오는 웹훅 → 수신 웹훅 · VMD: 생각거리 → 인사이트, 자리 → 위치(위치 분석·배치 기록·배치 유지 중), 잘/덜 팔리는 → 판매 우수/저조 · BOARD: 하루 평균 → 일평균, 하루 목표 → 일일 목표 · 나: 처리할 업무·내 현황·완료한 업무. 새 화면 말 = 제목·메뉴·버튼은 명사(~할 땐·~하기·'정말 ~' 대신 '삭제 확인'), 고르기 → 선택 · 바꾸기 → 변경 · 넣어/적어 주세요 → 입력해 주세요 · 예전 → 이전 · 빠짐 → 누락 · 풀기 → 해제, 문장은 짧은 ~해요. 저장되는 값(DP 사유·로스 유형 등)과 /명령어 이름은 그대로.
- ⚡ 효율(원제님 2026-12-29, docs/audit-efficiency-2026-12-29.md): listen() 으로 받은 데이터의 render() 는 0.05초 모아 한 번만 그려요 → 받기 함수 안에서 render() 바로 뒤에 화면을 읽지 않기(버튼은 예전처럼 바로 그림) · 큰 기록은 그 화면을 처음 열 때부터 구독(재고 이동·소담이츠 매출이 본보기) · 접속 기록만 바뀐 것은 안 그림(people.js usersSig) · 서버 1분 작업은 그날 끝났으면 기억해 두고 다시 읽지 않기.
- 🔤 화면 말(원제님 2026-12-21): 버튼·안내는 실제로 쓰는 말로 — 수정(고치기 X) · 삭제(지우기 X) · 추가(더하기·넣기 X) · 연결 해제(끊기 X) · 설정(정하기 X) · 작성 · 다운로드 · 긴급 알림(DM) · 초기화 · 대조 · 테스트 · 참여하기. 검색창 ✕ 만 '검색어 지우기'. 코드 설명·데이터 값은 그대로.
- **🎞 자연스러운 움직임**(원제님 2026-12-19 '새 페이지를 만들 때 반드시 기억'): 새 화면·기능엔 처음부터 짧은 움직임(0.15~0.3초)을 넣어요. 공용 = `web/src/motion.js` + `web/src/css/motion.css`. 앱은 바뀔 때마다 통째로 다시 그려서 그냥 두면 '툭' 바뀌어요 → 화면이 바뀐 때만 움직이고 데이터가 와서 다시 그릴 땐 그대로. 지금 있는 것: render() 끝 screenMotion = 휴대폰 들어가기(오른쪽에서 .mv-in)·뒤로(.mv-back)·같은 칸 이동(.mv-fade), 한 단계 깊은 화면(프로젝트·채널 정보·설정)은 viewDepth · PC 오른쪽 칸 열림(.mv-side)·가운데 화면 바뀜(.mv-fade) · 칸 안의 내용만 움직임(아래 탭 막대·경계 손잡이는 그대로) · 떠오르는 것(overlay.js ovOpen) = 아래 메뉴 올라옴·가운데 창 살짝 커짐·PC ⋯ 메뉴 누른 자리에서, 닫을 땐 .out 으로 사라진 뒤 비움, 여는 중 다시 그려도 --od 로 이어서 · (2026-12-24, docs/audit-2026-12-24.md) 휴대폰 들어가기·뒤로는 두 겹(motion.js slide, 옛 화면 .gz) + 밀어서 뒤로 = 화면이 손가락을 따라옴(backDrag · gesture.js) → 새 화면에 '목록'·'돌아가기' 버튼을 만들면 motion.js INNER 에 버튼 이름을 더해요(양식이면 FORMS 도) · 넘어가는 중에 온 데이터는 다 넘어간 뒤 그림(sliding) · 아래 메뉴·사진 크게 보기도 끌어서 닫기 · 알림 문구(.toast.on) 올라왔다 내려감 · 새로 온 메시지·답글·댓글만 떠오름(newIn, 처음 열기·이전 메시지 더 보기는 안 움직임) · 체크 '톡'(mark·popStyle, 세부업무·To Do) · 업무 카드 펼치기·접기(.tkin) · 버튼·칩 누르면 살짝 눌림. 펼치는 것은 레이아웃이 갑자기 밀려 누른 자리가 비켜나지 않게. '동작 줄이기' 설정이면 모두 끔.
- 🧵 얽힌 파일 풀기(코드 정리 3단계, 원제님 2026-12-29): 서로 가져오던 묶음(42개 + 2개)을 0으로 풀었어요. 화면·동작은 그대로 — 같이 쓰는 도우미를 새 공통 파일로 옮기고(내용 그대로), 아래층이 위층을 부르던 네 곳만 등록 방식으로 바꿨어요. BOARD 비교하기의 값은 `boardcore.js` 의 setBB·setCMPS 로만 바꿔요.
- ✂ 큰 파일 나누기(코드 정리 4단계, 원제님 2026-12-29): 1,000줄 넘던 앱 파일 9개를 화면별로 나눴어요(가장 큰 것 2,121 → 906줄). 함수는 내용 그대로 옮기고 순서도 그대로 — 바꾼 것은 지도 연결값을 넣는 setCtx 하나뿐. 버튼 동작 함수(rcvActs·calActs, 500줄쯤)는 동작이 바뀔 수 있어서 자르지 않았어요.
- 🎨 디자인 파일 나누기(코드 정리 5단계, 원제님 2026-12-29): 12,640줄 `style.css` 하나를 `web/src/css/` 기능별 파일 15개로 나눴어요(가장 큰 것 1,543줄). `style.css` 엔 부르는 순서만. 흩어져 있던 같은 기능 규칙을 모으느라 순서가 바뀐 것은, 겹칠 수 있는 규칙끼리는 앞뒤가 그대로인지 따로 확인했고, 화면 1,023개를 전·후로 그려 모든 요소의 모양 값이 같은지(PC·휴대폰·중간 폭, 라이트·다크) 비교했어요. 예외로 `.pjoth`(프로젝트)는 움직임을 이겨야 해서 `motion.css` 에 있어요. 새 파일을 만들면 `style.css` 에 한 줄(빠지면 tests/imports.test.js 가 막아요).
- 🧹 정리된 상태 유지 = 개발 규칙(원제님 2026-12-29): CLAUDE.md 의 같은 이름 항목 + `tests/imports.test.js`(파일 고리 · 코드 1,000줄 · 디자인 1,600줄 · 파일 지도 · css 부르기). 배포 검사에 들어 있어서 어기면 배포가 멈춰요.
