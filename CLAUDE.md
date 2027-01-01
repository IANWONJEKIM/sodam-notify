# 소담상회 올인원 앱 — 작업 안내 (Claude Code용)

오프라인 편집샵 **소담상회**의 앱이에요. 주인은 김원제(wonjea47@gmail.com, 아래에서 '원제님').
답변은 **한국어로, 짧고 쉽게**. 큰 작업은 **먼저 의견·계획을 말하고 확인받은 뒤** 만들어요. 요청하지 않은 기능은 붙이지 않아요.

슬랙 같은 대화 앱에 매장 운영 도구(캘린더·발주·입고·VMD·매출·정산·OKR)를 합친 앱이고, 직원이 매일 써요.
허들·통화는 만들지 않고, BASE CAMP 는 옮기지 않아요. 나중에 다른 기업도 쓰는 앱(상품화)을 염두에 두지만 회사 단위 구조는 그때 해요.

## 📚 이 문서와 자세한 문서
이 파일 = **지금 맞는 것만** 짧게. 왜 그렇게 정했는지·데이터 칸·화면 동작은 `docs/guide/` 에 있어요. **그 기능을 고치기 전에 해당 문서를 먼저 읽어요.**

| 고칠 것 | 먼저 읽을 문서 |
|---|---|
| 대화·DM·알림·검색·투표·파일·계정·휴대폰 키보드 | `docs/guide/chat.md` |
| 프로젝트·업무 | `docs/guide/project.md` |
| 캘린더·휴무·연차·근무 배치·휴게조·출퇴근 | `docs/guide/calendar.md` |
| 마이페이지·평가·면담·칭찬·직원 카드·OKR | `docs/guide/people.md` |
| 매뉴얼(매장 매뉴얼·앱 사용설명서) | `docs/guide/manual.md` |
| OPS 상품·발주·입고·로스/이동 | `docs/guide/ops.md` |
| VMD·플라노그램·갤러리·고객 동선 | `docs/guide/vmd.md` + `docs/vmd-formulas.md` |
| BOARD 매출·고객 분석·KPI | `docs/guide/board.md` |
| 정산 | `docs/guide/settle.md` |
| 토스 API·포스 플러그인·시트 연동 | `docs/guide/data.md` |
| 관리자 탭·기능 관리·자동화·업무 알림 | `docs/guide/admin.md` |
| 공통 장치·움직임·화면 말 | `docs/guide/code.md` |
| 처음 결정·만든 순서 | `docs/guide/history.md` |

- 검수 기록: `docs/review-log.md`, `docs/audit-*.md` · 백업 되돌리기: `docs/backup.md`
- **문서 고치는 법**: 새로 정한 것은 해당 guide 문서 맨 아래에 날짜와 함께 한 줄 + 바뀐 결정이면 그 문서의 '지금 기준'도 고쳐요. 이 파일은 모든 작업에 필요한 규칙이 바뀔 때만 고치고, 기능 설명은 넣지 않아요(다시 길어지지 않게).

## 저장소 구조
- `web/`: 앱 소스. Vite + 바닐라 JS 모듈, Firebase compat SDK 10.12.2. 빌드 결과 `dist/app/` → 사이트의 `/app/`(저장소엔 안 넣음). 설정은 맨 위 `config.js`(SODAM_CFG).
- `functions/`: 서버(Cloud Functions v2, 서울 asia-northeast3, Node 22). `*rules.js` = 앱·서버·테스트가 같이 쓰는 **계산 파일**.
- `firestore.rules` · `storage.rules`: 보안 규칙. 게시된 것과 같아야 해요. `firestore.indexes.json` = 색인.
- `plugin/`: 토스 포스 플러그인(재고 보내기, 따로 올림) · `tests/`: 테스트, `tests/ui/`: 화면 자동 검사.
- 맨 위 `index.html`·`firebase-messaging-sw.js`: 예전 알림 앱에서 새 앱으로 넘기는 파일. 지우지 않아요.
- 사이트: https://ianwonjekim.github.io/sodam-notify/app/ (GitHub Pages). **저장소는 공개** 상태예요.

### 파일 지도 (`web/src/`)
- 뼈대: `main.js` 시작 · `firebase.js` · `state.js` 상태 S · `data.js` 기본 구독 · `events.js` 클릭·키(+ `evcore.js` `evmsg.js` 메시지 · `evside.js` 사람·왼쪽 목록 · `evdrag.js` 끌기·길게 누르기) · `util.js` 날짜·이름·금액 도우미 · `ui/render.js` 그리기 · `ui/layout.js` · `ui/tabs.js` 탭 줄·활동 · `ui/tools.js` 매장 도구 탭 · `ui/overlay.js` 메뉴·창 · `ui/sidemenu.js` 대화 메뉴 · `ui/common.js` 공통 조각 · `ui/emoji.js` 이모지 · `ui/notify.js` 알림 설정 · `style.css`(부르는 순서만) + `css/` 기능별 디자인 · `tabinfo.js` ⓘ 설명
- 대화: `convcore.js`(공통) `conv.js` `messages.js` `msgact.js` `saved.js` `actlog.js` `threads.js` `mention.js` `unread.js` `side.js` `chmem.js` `search.js` `sched.js` `canvas.js` `poll.js` `slash.js` `files.js` `push.js` + `ui/messages.js` `ui/compose.js` `ui/grow.js` `ui/convtitle.js` `ui/rich.js` `ui/files.js`
- 계정·사람: `auth.js` `accounts.js` `pin.js` `people.js` `pic.js` `ui/profile.js` · 아이콘 배지 `appbadge.js`(+ `web/public/badge.js`, 서버 `badge.js`)
- 프로젝트: `taskcore.js`(공통) `tasks.js` `pjhome.js` `ui/board.js` `ui/pjviews.js`
- 매뉴얼: `manualcore.js`(공통) `manual.js` 목차·페이지 · `manualed.js` 수정 · `manualimp.js` 가져오기 · `manualauto.js` 사용설명서 자동 수정 · `manualgo.js` 앱 화면으로 이동
- 캘린더·근무: `cal.js` `calcore.js` `calgrid.js` `calday.js` 날짜 상세 · `caloff.js` 신청 양식 · `offadd.js` 관리자 휴무 등록 · `calgcal.js` `work.js`(관리자) · 출퇴근 `att.js` `attcore.js` `attadm.js`(관리자)
- 마이페이지·PEOPLE: `me.js` `peopletab.js` `ppcore.js` `ppokr.js` `ppokrdt.js` 상세 · `ppokred.js` 양식·체크인 · `ppeval.js` `ppoo.js` `pphr.js`
- OPS: `invdb.js`(상품·재고 데이터) `opswho.js`(공통) `stock.js` · 발주 `order.js` `ordercore.js` `orderview.js` `orderxls.js`(엑셀) `orderlink.js`(발주서 상품 연결) · 입고 `rcv.js` `rcvcore.js` `rcvdet.js` `rcvform.js` `rcviss.js`(이슈·로스) · `move.js` `walk.js` `walkold.js` `settle.js`(화면은 `web/public/settle.html`)
- VMD: `vmd.js` `vmdcore.js` `vmdperf.js` 위치·성과 분석 · `vmdblk.js` 블록별 판매추이 · `vmdgal.js` 갤러리(진열 사진) · `vmdlog.js` DP 전후 카드·이동 기록·DP 요청 · `vmdset.js` · 지도 `vmdmap.js` `vmdmapcore.js` `vmdmapview.js` `vmdmapedit.js` · `vmdreg.js` 블록에 상품 등록 · BOARD: `boardcore.js`(공통) `board.js` `boardhome.js` `boardsales.js` `boardbrand.js`(고객 분석도) `boardkpi.js` `boardday.js` 브랜드 일별 성과표 `boardprod.js` 상품 성과표 `boarddisc.js` 할인 `boardwalk.js` `salesdb.js` · 엑셀 `boardxls.js`(고르기·받기) `xlskit.js`(도구) `xlssales.js` `xlsbrand.js` `xlsdisc.js` `xlsraw.js`(원본)
- 공통 장치: `redraw.js` `listen.js` `acts.js` `once.js` `formkeep.js` `store.js` `motion.js` `feat.js` `featgate.js` `badges.js` `newver.js` `splash.js` · 휴대폰 `gesture.js` `vv.js` · PC `resize.js` `pop.js`
- 관리자: `admintab.js` `admin.js` `featpage.js` `wf.js` `hooks.js` `bizn.js` `health.js` `conn.js` `toss.js` `stockplug.js` `dayout.js` `pname.js` `settleadm.js`

서버: `index.js` = 함수 목록만 · `fn_base.js` 공통 · `fn_*.js` 기능별 · `fn_jobs.js` = 1분마다 도는 `tick`.

## 명령어 (에뮬레이터는 Java 21 이상)
- `npm run emu` — 에뮬레이터(Auth·Firestore·Storage·Functions, 화면 http://127.0.0.1:4000). 프로젝트 `demo-sodam` 이라 진짜 데이터와 안 섞여요.
- `npm run dev` — 에뮬레이터에 붙는 앱(http://localhost:5173/app/) · `npm run dev:live` — 진짜 Firebase 에 붙는 앱(조심).
- `npm run seed` — 에뮬레이터를 비우고 시험 직원 넣기. 앱 개발자 도구에서 `__as('mina@sodam.test')` 로 계정 바꾸기.
- `npm run lint` · `npm run build` · `npm run format` · `npm run test:rules`(규칙 테스트까지 전부). 규칙 테스트는 에뮬레이터 데이터를 지워요 → 뒤에 `npm run seed`.
- `npm run test:ui` — 🖥 화면 자동 검사(PC·휴대폰, 관리자·직원, 약 3분). 일부만 = `UI_ONLY='board PC' npm run test:ui` · 실패 사진 = `dist/ui-shots`.
  - **새 화면·양식을 만들면** 여는 버튼 이름을 `tests/ui/screens.mjs` OPEN 에 한 줄, 새 데이터는 `seed-*.mjs` 에(지어낸 이름만), 중요한 저장이면 `flows.mjs`(대화는 `flows-chat.mjs`) 에 한 가지. 검사를 통과시키려고 줄이거나 끄지 않기.
  - 못 보는 것: 서버 함수(출근·투표·알림 발송)·토스·메일·포스·정산 화면.

## 배포 (원제님이 배포하라고 할 때만)
- **앱**: main 에 푸시 → GitHub Actions `deploy.yml` 이 lint·테스트·빌드·화면 검사 통과 뒤 자동 배포(약 5분). 하나라도 실패하면 배포 안 됨.
- **서버·규칙**: main 에 올린 뒤 아래 명령. **연습 먼저** → 규칙 차이·함수 삭제가 없는지 확인 → 진짜 배포.
  `gh api -X POST repos/ianwonjekim/sodam-notify/actions/workflows/server.yml/dispatches -f ref=main -f 'inputs[what]=서버|규칙|둘 다' -f 'inputs[mode]=연습|진짜 배포'`
  - 열쇠 파일 없이 구글이 main 의 server.yml 에만 배포 계정을 빌려줘요(설정 `tools/setup-deploy.sh`). 이 파일 이름을 바꾸면 연결이 끊겨요.
- 노트북에서: `npm run deploy:fn` · `npm run deploy:rules`. Firebase CLI 는 프로젝트 안에만 있어서 원제님께 드리는 명령은 늘 `npm run …` 또는 `npx firebase …`.
- 새 규칙·서버가 필요한 앱 변경은 main 에 올린 바로 뒤 규칙·서버도 배포해요(앱이 먼저 나가 있으면 '권한이 없어요'가 나요).
- 끝나면 실제 사이트에 새 코드가 올라갔는지 읽기만으로 확인해요. "고쳤는데 그대로"라고 하시면 예전 버전이 켜져 있는지부터 봐요.

## 🧹 정리된 상태 유지 (원제님 2026-12-29, 개발 규칙)
수정과 배포가 쉬운 상태를 **기능을 만들 때마다** 지켜요. 나중에 몰아서 정리하지 않아요. ✔ = 테스트가 막아요(배포도 멈춤).
- **한 파일 = 한 기능**: 코드 1,000줄 · 디자인 1,600줄까지 ✔. 넘을 것 같으면 숫자를 올리지 말고 먼저 나눠요. 새 기능은 되도록 새 파일로.
- **파일끼리 물리지 않게** ✔ · 새 파일은 위 '파일 지도'에 ✔ · 디자인은 `css/` 기능 파일에 ✔.
- **같은 일은 한 곳에서**: 새로 만들기 전에 이미 있는 것을 찾아 쓰고, 옮기거나 바꾼 뒤 안 쓰게 된 코드는 바로 지워요.
- **계산은 규칙 파일 + 테스트, 중요한 저장은 화면 검사(`flows.mjs`)** 를 같은 작업에서 같이 만들어요.
- **기능이 바뀌면 같이**: guide 문서 한 줄 · ⓘ 설명(`tabinfo.js`) · 앱 사용설명서(`web/public/manual/app.json` 과 사진 · 배포하면 자동으로 바뀜 · 공개되니 지어낸 예시만) · 화면 말 확인.
- **배포 전**: lint · 테스트 · 화면 검사 통과 + PC·휴대폰 화면 직접 확인. 검사를 끄거나 줄여서 통과시키지 않아요.

## 코드 규칙 (새 코드는 꼭 이렇게)
- **다시 그리기**: `redraw.js` 의 render·renderOverlay 만 가져와요(`ui/render.js` 직접 X). 앱은 바뀔 때마다 통째로 다시 그려요.
- **버튼**: 기능 파일 맨 아래 `onActs(이름, 순서, fn)` 로 등록, `events.js` 는 건드리지 않아요. 같은 `data-act` 를 두 파일이 처리하면 테스트 실패.
- **실시간 구독**: `listen('기능:무엇', 쿼리, 받기, 오류, 옵션)` 만(onSnapshot 직접 X). 받기 함수의 render 는 0.05초 모아 그려서, 바로 뒤에 화면을 읽지 않아요. 큰 기록은 그 화면을 처음 열 때부터 구독.
- **데이터 위치**: 앱은 `store.js` 의 dref·dcol, 서버는 `sheets.js` 의 dataPath 로만.
- **계산**: 화면 파일이 아니라 `functions/*rules.js` 에 두고 테스트를 같이. 화면엔 얇은 연결만.
- **새 문서를 만드는 저장**: `once.js` 의 held·hold 로 두 번 저장을 막고 `tests/once.test.js` 목록에 한 줄.
- **적던 값**: `formkeep.js` 가 다시 그려도 지켜요 → 저장 뒤에도 남는 추가 칸은 스스로 비우고(`e.value = ''`), 고르기 버튼은 LIVE 에 등록, 입력칸을 innerHTML 로 다시 만들면 snapFields 로 감싸요. 옆으로 미는 칸은 `ui/render.js` 의 HX 에.
- **디자인**: `web/src/css/` 의 그 기능 파일에(두 곳 이상 쓰면 `base.css`). 같은 힘의 규칙은 `style.css` 에서 **나중에 부른 파일이 이겨요** → 부르는 순서는 바꾸지 않아요.
- **기능 관리**: 새 기능은 `functions/featrules.js` 에 한 줄 + 메뉴·버튼은 `on('기능')`, 서버 알림은 `featOn('기능')`. people/cfg.off 를 직접 읽지 않아요. **끈 상태도 화면으로 확인**.
- **서버 함수**: `fn_*.js` 에 만들고 `index.js` 목록에 한 줄. 이름을 바꾸면 새 함수가 돼요. 1분 작업은 `runJobs` 에 따로 넣고, 그날 끝난 것은 다시 읽지 않아요.
- **파일끼리 서로 물리지 않게**(`tests/imports.test.js` 가 막아요): 나눈 파일끼리는 공통 파일(`*core.js`·`invdb`)만 가져오고, 아래층이 위층 일을 불러야 하면 등록 방식(`redraw.js setPart` 처럼). 상품 찾기 = `invdb.js pickHTML`, PIN 칸 = `pinbox.js`, 공휴일 = `holidays.js` 처럼 이미 있는 한 곳을 써요.
- Firestore 는 배열 안의 배열을 못 담아요. merge 저장은 지운 칸을 남겨요.
- 코드에 적힌 예전 이름(STOCK = OPS, traffic = 고객 분석, 자리 = 위치)과 저장되는 값은 그대로 두고 화면 말만 바꿔요.

## 데이터와 권한의 큰 원칙
- 입장 = `staff/{gmail소문자}` 에 등록된 사람. 원제님은 자동 관리자. 발주 담당 = 관리자 + MD 팀.
- **DM 은 멤버만**(관리자도 못 봄) · 비공개 채널·프로젝트는 멤버만 · 익명 투표에서 누가 뭘 골랐는지는 아무도 못 봄 · 개인 OKR·평가·근태·카드는 본인 + 관리자 · 정산은 PIN 을 푼 사람만.
- 출근·퇴근·투표는 서버만 써요(앱이 직접 X).
- 데이터 출처: 매출 = 토스 API · 재고·상품·브랜드 = 포스 플러그인 · 구글 시트는 셀러관리 보드·날씨·방문자만 읽고, 일별 매출만 써요.
- 토스 주문엔 상품 ID 가 없어서 매출은 **이름**으로만 남아요 → 옛 이름은 `invdb.js fixProds` 로 합쳐요.
- **브랜드는 매장 여러 군데에 있을 수 있어요**: VMD·동선 계산에서 '브랜드 = 위치 하나'로 가정하지 않고, 나눠 셌으면 화면에 'n곳 · 나눠 계산'.

## 화면 규칙
- **휴대폰 화면이 PC만큼 중요해요**(직원 절반이 휴대폰). 계획에 휴대폰 화면을 같이 넣고, 커밋 전에 375×812 로 직접 확인해요. 마우스 올리기로만 되는 기능은 만들지 않고, 누르는 곳은 44px 이상.
- **PC와 휴대폰은 따로 설계**: PC = 누른 자리에서 펼침·오른쪽 칸, 휴대폰 = 아래에서 올라오는 메뉴·한 화면씩.
- **줄·카드는 얇게**: 날짜·상태 같은 보조 정보는 같은 줄 옆에. 두 줄이 꼭 필요하면 먼저 물어보기.
- **🎞 자연스러운 움직임**(원제님 '새 페이지를 만들 때 반드시 기억'): 새 화면·기능엔 처음부터 짧은 움직임(0.15~0.3초). 공용 = `motion.js` + `css/motion.css`. 화면이 바뀐 때만 움직이고 데이터가 와서 다시 그릴 땐 그대로. 새 화면의 '목록'·'돌아가기' 버튼은 motion.js INNER 에(양식이면 FORMS 도). 누른 자리가 밀려나지 않게, '동작 줄이기'면 끔.
- **화면 말**: 제목·메뉴·버튼은 명사, 안내는 짧은 ~해요. 수정 · 삭제 · 추가 · 선택 · 변경 · 입력 · 설정 · 해제 · 이전 · 다운로드(고치기·지우기·더하기·고르기·바꾸기·풀기·예전 X). 업무 용어로: 고객·미구매·체류·제외·추가·이동·진열 중·직접 입력·분리 배정(손님·빈손·발길·빼기·넣기·옮기기·놓인·적기 X). 삭제는 두 번 눌러 확인.
- 디자인: 블랙 뼈대 + 다크 블루(`--accent`), 글꼴 Pretendard, 버튼은 `ui/icons.js` 선 아이콘. 라이트·다크 둘 다.

## 일하는 방식 (어느 노트북·클라우드 세션이든 똑같이)
- **한국어만**: 답변뿐 아니라 요약 상자·버튼·질문 창까지 전부.
- **숫자는 맞춰 보기**: 같아야 하는 합계끼리 실제 데이터로 검산하고, 정상인 차이는 이유를 화면에. 데이터 출처는 최소로(API 먼저, 없는 것만 시트).
- **상태는 앱 전체에 상식대로**: 판매 중단·퇴사·완료 같은 상태를 만들거나 바꾸면 모든 탭에서 어떻게 보일지 하나씩 확인. OPS·VMD = 지금 현황(중단은 뺌), BOARD = 기록 전부(그대로).
- **배포도 Claude 가**: 원제님 허락 + 테스트 통과 뒤 푸시, 필요하면 서버·규칙까지. 함수 삭제를 묻거나 비밀값이 필요하면 멈추고 원제님께(비밀값은 늘 원제님이 직접).
- **여러 곳에서 작업**: 시작할 때 최신으로 받고, 끝나면 올려요. 예전 코드로 서버를 배포하면 되돌아가니 배포 전에 origin/main 과 같은지 꼭 확인.
- 기능마다 따로 코드 검토를 하고, 큰 검수는 docs 에 찾은 것·고친 것·한계를 남겨요.
- 코드 정리 5단계(2026-12-29)는 모두 끝났어요. 지금부터는 위 '🧹 정리된 상태 유지'를 따라요. `settle.html` 은 정리에서 뺐어요.

## 지켜야 할 것
- 셀러관리 보드 시트(1xTOONXaAHew5cVgk6V5j_ABLiTWB3dbVhu60cwvEbkU)와 상품 DB의 '상품 리스트(토스 포스 양식)' 탭에는 **절대 쓰지 않아요**(읽기만).
- 비밀값·서비스 계정 키·계좌·연락처·직원 개인정보·매장 실제 배치·관찰 기록은 저장소에 넣지 않아요(공개 저장소). 시험 데이터는 지어낸 이름만.
- 예약 작업(스케줄)은 만들지 않아요(Claude 가 정해진 시각에 뭔가 실행하는 작업 이야기). 앱 서버의 1분 `tick` 은 허락받은 예외.
- 테스트 후 배포. 보안 규칙을 바꾸면 에뮬레이터 테스트를 먼저 하고 게시해요.
- 진짜 데이터를 되돌릴 땐 새 데이터베이스로 풀어 필요한 문서만 옮겨요(통째로 덮지 않음).
