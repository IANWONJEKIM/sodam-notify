# 🔌 데이터 연동 — 토스·포스·시트

구글 시트 · 토스플레이스 API · 포스 플러그인 재고 · 일별 매출 시트 · API 키 · 상품 이름 연결

## 지금 기준 (먼저 보세요 · 아래 기록과 다르면 이쪽이 맞아요)

- **읽는 시트는 셀러관리 보드 · 날씨 · 방문자 셋뿐**, 쓰는 시트는 일별 매출 하나(2026-12-17). 상품 DB·실시간 재고·실시간 매출 시트 설명은 예전 것이에요.
- 매출 = 토스 API(웹훅 + 5분마다 맞춰 보기) · 재고·상품·제조사 = 포스 플러그인(`plugin/`).
- 플러그인 새 버전은 개발자센터에 올린 뒤 포스를 다시 켜야 받아요. 버전 확인 = pstock/meta.v.
- 비밀값은 Secret Manager 또는 `secrets/`(서버만). 원제님이 직접 넣어요.
- 셀러관리 보드·상품 DB 토스 포스 양식 탭에는 절대 쓰지 않아요.

## 자세한 기록

정한 날짜 순서예요. 같은 것을 두 번 정했으면 **나중 날짜**가 맞아요.

**5. 매장 도구 옮기기 — 2단계 다음 (자리는 탭으로 이미 만들어 둠)**

원제님 방향(2026-11-30): 기존 아티팩트를 그대로 옮기지 않고 다시 설계한다. 상품화(다른 기업도 쓰는 앱)까지 염두에 둔다.
- 기존 아티팩트: 워크툴 R8UVAgDG69jYDSNshtKEDw(오늘·STOCK·발주·입고·이슈·VMD·관리자) · 대시보드 J5v57R5ZDsLMVSRqUr3pmR · 근무표 4GuojiaKgBg1iZv7UyuajP · 휴무 신청 Cqe1jk9L866EzQUbr9WfqZ (claude.ai/artifact/…)
- 데이터 출처(구글 시트): 상품 DB 1_Gq8Vm8xY_farkQm6HNFOLUAJFLVgxynuzEXRzlSE3Y · 셀러관리 보드 1xTOONXaAHew5cVgk6V5j_ABLiTWB3dbVhu60cwvEbkU(둘 다 읽기만) · 실시간 재고 1d2Pgcqbzd1VPB_pBpbkBTIWItr2C4dzDnbQ7NdD7hsA · 실시간 매출(토스 포스 플러그인) 1cbS8c9f7zPaRhSnNfiHI2YgbCGnWGT-ZK9W0FnsKULY · 날씨 1_uB-b1sq9GH4ZwRynQjVpE669R4WDTSqtidI1f8jSG8 · 방문자 DB 1fcspHHwyzJNYxdhMu-ZlwG-hebZ9FfipBRR8IlOpjoY. 지금 아티팩트는 원제님 화면이 열려 있을 때만 시트를 읽음 → 새 앱은 서버가 늘 가져오게.
- 결정: 캘린더에서 캡틴 기능은 뺀다. STOCK의 '재고 찾기-위치 격자'는 뺀다 (2026-11-30). 직급은 다시 넣음(2026-12-03, 아래 근무자 이름표).
- 회사(워크스페이스) 단위 구조 전환은 상품화 때 하기로(원제님 2026-11-30, 지금은 안 함). 대신 매장 도구 데이터 위치는 `web/src/store.js`의 dataPath()·`functions/sheets.js`의 dataPath() 한 곳에서만 정해요(나중에 여기만 바꿈).
- ✅ 데이터 연동(2026-11-30, 시트 공유 방식 · 원제님 결정): 관리 화면 '데이터 연동' 칸. 카드마다 제목 줄을 누르면 접고 펼침(처음엔 모두 접힘, 펼친 것은 기기에 기억 sodam_cfold · 2026-12-05). 시트를 서버 계정 이메일에 보기 권한으로 공유 → 링크 붙여 넣기 → 연결. 서버 `syncSheets`(5분마다: 매출 매번, 나머지 30분 · 상회 매출이 API 면 시트 매출은 비교용이라 30분, 2026-12-10) · 호출 `connInfo`·`connSave`·`connSync`(관리자만).
  - 🔌 시트 끊기(원제님 2026-12-17): 앱이 읽는 시트 = **셀러관리 보드(업체명→브랜드명 · 정산 선정 탭) · 날씨 · 방문자**만 + 쓰는 시트 = 일별 매출(자동 매출 기입). 상품 DB(상품 업로드용으로만 씀)·실시간 재고·실시간 매출 시트는 끊음 → 재고·상품·브랜드 = 포스 플러그인(브랜드 = 포스 제조사 provenance, 1.0.9) · 매출 = 토스 API. 서버 SOURCES = seller·weather·visit, syncSheets 30분마다. buildInv 는 늘 플러그인(시트로 돌아가기 없음). inv/brands = 셀러관리 < 지난 기억 < 지금 포스 제조사, 한 번 본 이름은 계속(지운 상품 브랜드). 정산: settleSheet 가 상품 DB 범위를 달라면 포스 상품 목록 + 포스에 없는 예전 상품(st_catalog/products) = settlerules.posCatalog, 실시간 매출 범위는 토스 API 주문 전부(10/1부터). 없앤 것: BOARD 매출·STOCK 재고·정산 매출 출처 [시트|API] 고르기, 시트 vs API·시트 vs 플러그인 비교, settleSrc. 상품 DB·셀러관리 시트 id 는 dayout 쓰기 금지 목록(settlerules.SHEETS)에 그대로. 아래 줄들의 시트 관련 설명은 그 전 기록.
  - `conn/{key}`(관리자만 읽기, 쓰기는 서버) {sheetId, title, tab, at, n, err} · key = sales·stock·pdb·seller·weather·visit
  - `tables/{key}` {cols, n, chunks, hash, at} + `tables/{key}/rows/{i}` {j: JSON 1,000줄} (직원 읽기) · `sales/{YYYY-MM-DD}` 하루 매출 요약(주문 탭 기준, 예전 대시보드와 같은 계산) + `tables/sales` {last, days, h}
  - 구글 클라우드에서 Google Sheets API를 켜야 해요.
  - 🟦 토스플레이스 Open API 매출(2026-12-05, `functions/toss.js`·`functions/tossrules.js`·화면 `web/src/toss.js`): 개발자센터에 매장마다 앱이 따로(store → 상회 668938, eats → 이츠 645347). 키는 매장마다 3개씩 6개(TOSS_SANG_·TOSS_EATS_ + ACCESS_KEY·SECRET_KEY·WEBHOOK_SECRET, 웹훅은 merchantId 로 그 매장 비밀값을 골라 확인)이고 **Secret Manager 에만**(원제님이 `firebase functions:secrets:set`, 저장소·채팅엔 없음). 웹훅 `tossHook`(주문 완료·취소 → 서명·5분 시각 확인, x-toss-webhook-id 로 한 번만(tosswh, 3일 뒤 지움), 두 매장만 → 주문 다시 조회해 저장) + tick 5분마다 by-cursor 로 맞춰 보기(10분 겹침, 처음 가져오기를 한 매장만). 주문 → 시트 '주문'·'주문상품' 줄과 같은 모양 → parseSales 그대로(판매·취소·내부출고·0원, 영업일 = 주문 시작 한국 날짜). 저장 `pos/{sang|eats}/orders/{id}`(서버만) · `pos/{store}/days/{날짜}`(직원 읽기) · `pos/{store}` 상태(관리자) · `pos/cfg` {src sheet|api}: api 면 상회 BOARD(sales/{날짜})를 API 로 채우고 시트 값은 `pos/sheet/days` 에 비교용. 관리자 탭 → 데이터 연동 맨 아래 카드: 매장별 처음 가져오기(이어서 자동) · 최근 14일 시트 vs API · 상회 BOARD [구글 시트 | API](두 번 눌러). 재고는 Open API 에 수량이 없어서 시트 그대로. 테스트 tests/toss.test.js.
  - 🟦 포스 플러그인 재고(2026-12-05, 소담상회만 · 원제님 B안): 저장소 `plugin/`(토스 POS 웹 워커 플러그인, 플러그인 ID `sodam-app-store-stock`, 공식 템플릿과 같은 webpack, `npm run zip` → `sodam-app-store-stock-버전.zip` 을 개발자센터에 올림). 포스 안에서 켜질 때·결제·취소·주문 완료·상품 변경(30초 모아서, 최소 45초 간격)·10분마다 getCatalogs → `stockPush`(머리 x-sodam-key) 로 상품 전체(ID·이름·바코드·카테고리·재고·판매가·재고 관리·마지막 변경 시각). 연결(1.0.6, 원제님 2026-12-05 '열쇠 전부 없애고 처음부터'): 손으로 넣는 열쇠 없음. 기기(테스트 단말기)마다 처음 켜질 때 열쇠를 스스로 만들어 포스 secureStore 에 둠 → 처음 보는 열쇠는 202 '연결 요청'(secrets/stockpair {d:{지문6자:{h,at,first,n,v}}}, 하루 지나면 빠짐, 5대까지, 재고는 버림) → 관리자 카드 '포스 연결'에서 (모두) 승인·거절 → secrets/stockpush {hs:[지문]}(5대까지) · '처음부터 다시'(두 번) = 승인·요청·포스 소식 지우고 STOCK 재고는 시트로. ACL 은 도메인까지만(https://asia-northeast3-sodam-notify.cloudfunctions.net — 주소 끝까지 넣었을 땐 포스 요청이 서버에 안 왔음). 포스 화면 알림(켜짐·승인 대기·처음 보냄·오류) · 포스 소식(켜짐·오류) pstock/diag. 서버엔 지문만(secrets/stockpush). 저장 `pstock/meta`+rows(서버만) → `functions/stockrules.js` 가 재고 시트와 같은 표로 → normStock 그대로. `pos/cfg.stock` = 'plugin' 이면 buildInv 가 플러그인 값(30분 넘게 소식 없으면 시트). 관리자 카드 '포스 플러그인 재고': 받은 상태·포스 연결(승인)·시트와 비교·STOCK 재고 [구글 시트 | 포스 플러그인]. 제조사(1.0.9, 원제님 2026-12-17 · 상품 DB 시트를 앱에서 빼기 전 확인): 플러그인이 상품마다 provenance.displayProvenance 를 r 로 보냄 → 관리자 카드 '포스 제조사' = 상품 ID 로 상품 DB 제조사와 같음·다름·한쪽만(stockrules.makerCmp). 새 버전은 개발자센터 개발 배포에 올린 뒤 포스를 다시 켜면 받는데, 바로 안 바뀔 때가 있음(2026-12-17 1.0.8: 두 번 껐다 켠 뒤 몇 분 지나 바뀜) → 버전은 pstock/meta.v 로 확인. ACL = stockPush 주소. 테스트 tests/stockplug.test.js.
  - 📤 일별 매출 → 구글 시트(원제님 2026-12-05, `functions/dayout.js`·규칙 `functions/dayoutrules.js`·화면 `web/src/dayout.js`): 데이터 연동 맨 아래 카드. 새 시트를 서버 이메일에 **편집자**로 공유 → 링크 연결 → 머리글에 날짜·(상회 건수·매출)·(이츠 건수·매출) 칸이 있는 탭(원제님 시트의 '매출 기입')이 있으면 그 양식대로 날짜 줄을 찾아 네 칸만 채움(오늘까지 · 날짜 없는 줄·오늘 뒤 줄·다른 칸은 안 건드림, 양식은 하루 한 번·연결·지금 쓰기 때 다시 찾음 = conn/dayout.form), 없으면 「일별 매출」 탭(만듦) A~E 에 표로. 값: 상회 결제 건수·할인 포함(할인 전) 매출 = sales/{날짜}, 이츠 결제 건수·매출 = pos/eats/days. tick 이 10분마다 오늘·어제를 고쳐 쓰고 그날 처음엔 처음부터 다시. 쓰기 권한(spreadsheets 범위)은 dayout.js 만 쓰고, 읽기 전용 두 시트·데이터 연동 원본 시트엔 못 씀(writeOk). conn/dayout(관리자) · 호출 dayout(관리자). 테스트 tests/dayout.test.js.
  - API 키(2026-12-03): 카드마다 [구글 시트 | API]. 키 원문은 `secrets/{key}`(규칙상 앱에서 아무도 못 읽음, 서버만) · 화면엔 `conn/{key}.api` {last4, extra, test} 끝 4자리만. 서버 `apiKeySave`(저장하며 바로 시험 호출)·`apiKeyDel`(관리자만). 지금 시험 호출은 기상청(ASOS 일자료)만, 토스플레이스·방문자는 키만 저장(안내 문서 받으면 가져오기 붙임, 그전엔 시트).
- 📤 영업 안 한 날의 매출 옮겨 적기(원제님 2026-12-29): 12/28(월, 휴무)에 찍힌 매출·건수는 보고용 시트에서 12/29 줄에 더해요. `dayoutrules.js` MOVE {찍힌 날: 더할 날} · 시트에만, BOARD·매출 기록은 찍힌 날 그대로라 두 화면의 12/29 숫자가 달라요.
