/* BOARD 엑셀로 내보내기 — 고르는 칸 · 받기 · 시트 모으기 (원제님 2026-12-29: 개요~고객 분석 전부 + 원본)
   시트 = xlssales.js(개요·매출·카테고리) · xlsbrand.js(브랜드/상품·고객 분석) · xlsraw.js(원본) · 그리는 도구 = xlskit.js
   화면과 같은 계산을 써서 숫자가 같아요 · 분석 시트는 소담상회, 소담이츠는 원본만 */
import { esc, toast, pad, md, dk } from './util.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { invItems } from './invdb.js';
import { on } from './feat.js';
import { B, TODAY, LD, POS, agg, period, prevOf, card, withStore, needEats, onSales } from './boardcore.js';
import { datesIn } from '../../functions/boardrules.js';
import { discNote } from './boarddisc.js';
import { needSales, salesReady } from './salesdb.js';
import { walkSum, walkRows } from './walk.js';
import { loadExcel, xlsKit } from './xlskit.js';
import { homeSheet, salesSheet, termSheet, catSheet } from './xlssales.js';
import { brandSheet, prodSheet, visitSheet, walkSheet } from './xlsbrand.js';
import { discSheet } from './xlsdisc.js';
import { rawDays, rawHours, rawProds, rawWalk } from './xlsraw.js';

/* 고르기·분석 시트 순서 = BOARD 메뉴 순서 (원제님 2026-12-29) · 원본은 그 뒤 */
var PICK = [
  ['home', '개요'],
  ['sales', '매출'],
  ['prod', '카테고리'],
  ['brand', '브랜드/상품'],
  ['traffic', '고객 분석'],
  ['disc', '할인'],
];
function xlsBook(EX, P, o) {
  var Q = prevOf(P),
    X = { P: P, Q: Q, T: agg(P.f, P.t), U: agg(Q.f, Q.t) },
    now = new Date(),
    head =
      '기간 ' +
      md(P.f) +
      ' ~ ' +
      md(P.t) +
      ' (' +
      P.lbl +
      ')   ·   비교: ' +
      Q.lbl +
      ' (' +
      md(Q.f) +
      ' ~ ' +
      md(Q.t) +
      ')   ·   만든 시각 ' +
      dk(now) +
      ' ' +
      pad(now.getHours()) +
      ':' +
      pad(now.getMinutes()),
    K = xlsKit(EX, head),
    /* 안내 시트가 맨 앞에 오게 먼저 만들고 내용은 마지막에 */
    ws = K.mk('안내', [24, 90]),
    W = o.traffic && on('walk') ? walkSum(P.f, P.t) : null,
    hasEats = withStore('eats', () => datesIn(P.f, P.t).some((d) => POS[d]));
  if (o.home) homeSheet(K, X);
  if (o.sales) {
    salesSheet(K, X);
    termSheet(K, X);
  }
  if (o.prod) catSheet(K, X);
  if (o.brand) {
    brandSheet(K, X);
    prodSheet(K, X);
  }
  if (o.traffic) visitSheet(K, X);
  if (W) walkSheet(K, W);
  if (o.disc) discSheet(K, X);
  if (o.home || o.sales || o.disc || o.traffic) {
    rawDays(K, P, '원본_일별', true);
    K.note('원본_일별', '하루 한 줄 · 할인 포함 매출·할인액·실 결제·취소·방문자·날씨·비고·구매 개수별·금액대별');
  }
  if (o.sales) {
    rawHours(K, P, '원본_시간대');
    K.note('원본_시간대', '날짜 × 시간대마다 한 줄');
  }
  if (o.prod || o.brand || o.disc) {
    rawProds(K, P, '원본_상품');
    K.note('원본_상품', '날짜 × 상품마다 한 줄 · 피벗으로 브랜드·카테고리·상품별로 다시 묶을 수 있어요');
  }
  if (W) rawWalk(K, walkRows(P.f, P.t));
  if (hasEats)
    withStore('eats', function () {
      if (o.sales) {
        rawDays(K, P, '이츠_일별');
        rawHours(K, P, '이츠_시간대');
        K.note('이츠_일별', '소담이츠 하루 한 줄');
        K.note('이츠_시간대', '소담이츠 날짜 × 시간대마다 한 줄');
      }
      if (o.prod) {
        rawProds(K, P, '이츠_상품');
        K.note('이츠_상품', '소담이츠 날짜 × 상품마다 한 줄');
      }
    });
  K.band(ws, '안내');
  K.sec(ws, '시트');
  K.table(ws, [['시트'], ['내용']], K.list, { boldCol: 0 });
  K.sec(ws, '숫자 기준');
  K.table(
    ws,
    [['이름'], ['기준']],
    [
      [
        '매출',
        '할인 포함 금액이에요(정가 × 수량). 전액 할인으로 나간 상품도 들어가요. 상품마다 반올림해서 합계가 1~2원 다를 수 있어요.',
      ],
      [
        '할인액 · 실 결제',
        '할인 포함 매출 − 할인액 = 실 결제예요. 할인 시트와 원본 시트에 셋 다 있어요. ' + discNote(P),
      ],
      ['시간대 금액', '예전 기록은 시간대별 할인 금액이 없어서 그날 할인율로 나눈 어림값이에요.'],
      ['구매 금액대 · 최고 결제 금액', '실 결제 금액 기준이에요.'],
      ['판매 수량', '전액 할인으로 나간 상품도 세요.'],
      ['방문자', '매장 전체(소담상회·소담이츠 공용) 입장 수예요.'],
      ['매장', '이츠_ 로 시작하는 시트만 소담이츠, 나머지는 소담상회예요.'],
      ['브랜드', '상품 DB의 제조사예요. 상품 DB에서 못 찾은 상품은 "상품 DB에 없음"으로 묶여요.'],
    ],
    { boldCol: 0 },
  );
  return K.wb;
}
/* 직접 정한 기간이면 '바로 앞 같은 날 수'와 비교 (화면에서 고른 기간의 비교 방식이 섞이지 않게) */
function withPre(f) {
  var pre = B.pre;
  if (B.xcus) B.pre = 'cus';
  try {
    return f();
  } finally {
    B.pre = pre;
  }
}
/* 엑셀에 넣을 데이터가 다 왔나 → 아직인 것의 이름들 */
function waiting(P, o) {
  var f = withPre(() => [P.f, prevOf(P).f].sort()[0]),
    L = [];
  needSales(f, onSales);
  if (!salesReady(f)) L.push('매출');
  if (!LD.sh) L.push('방문자·날씨');
  if (!(invItems() || []).length) L.push('상품');
  if (o.sales || o.prod) {
    needEats();
    if (!LD.eats) L.push('소담이츠');
  }
  if (o.traffic && on('walk') && !walkSum(P.f, P.t)) L.push('동선');
  return L;
}
/* 8초까지 기다려요 · 매출이 안 오면 만들지 않고, 나머지가 안 오면 빼고 만들며 알려요 */
function untilReady(P, o) {
  var end = Date.now() + 8000;
  return new Promise(function (res, rej) {
    (function go() {
      var L = waiting(P, o);
      if (!L.length || (Date.now() > end && L[0] !== '매출')) return res(L);
      if (Date.now() > end) return rej(new Error('sales'));
      setTimeout(go, 200);
    })();
  });
}
function xlsName(P) {
  var f = (k) => k.slice(2).replace(/-/g, '');
  return '소담상회_성과리포트_' + f(P.f) + '-' + f(P.t) + '.xlsx';
}
/* 엑셀 기간: 위에서 고른 기간 또는 직접 정한 날짜 (원제님 2026-12-03) */
function xlsPeriod() {
  var P = period();
  if (!B.xcus) return P;
  var f = B.xf || P.f,
    t = B.xt || P.t;
  return { f: f, t: t, lbl: md(f) + ' ~ ' + md(t) };
}
function xlsExport(btn) {
  var o = B.xopt;
  if (!PICK.some((x) => o[x[0]])) return toast('넣을 내용을 하나 이상 선택해 주세요');
  var P = xlsPeriod();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(P.f) || !/^\d{4}-\d{2}-\d{2}$/.test(P.t))
    return toast('시작일과 종료일을 선택해 주세요');
  if (P.f > P.t) return toast('시작일이 종료일보다 늦어요');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '만드는 중…';
  }
  var miss = [];
  Promise.all([loadExcel(), untilReady(P, o)])
    .then(function (r) {
      miss = r[1];
      return withPre(() => xlsBook(r[0], P, o)).xlsx.writeBuffer();
    })
    .then(
      function (buf) {
        var url = URL.createObjectURL(
            new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
          ),
          a = document.createElement('a');
        a.href = url;
        a.download = xlsName(P);
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        toast(
          miss.length ? '내려받았지만 ' + miss.join('·') + ' 데이터는 불러오지 못해 빠졌어요' : '엑셀을 내려받았어요',
        );
        B.xo = false;
        render();
      },
      function (e) {
        console.error(e);
        if (btn) {
          btn.disabled = false;
          btn.textContent = '다운로드';
        }
        toast('엑셀을 만들지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요');
      },
    );
}
function xlsPanel(P) {
  if (!B.xo) return '';
  var o = B.xopt,
    X = xlsPeriod(),
    td = TODAY();
  return card(
    '<span id="bxls-t">엑셀로 내보내기</span>',
    md(X.f) + ' ~ ' + md(X.t),
    /* 기간: 위에서 고른 기간 그대로 · 직접 정하기(시작일~끝나는 날) */
    '<div class="stf"><button class="chip" data-act="bxcus" data-v="" aria-pressed="' +
      !B.xcus +
      '">위 기간 (' +
      esc(P.lbl) +
      ')</button><button class="chip" data-act="bxcus" data-v="1" aria-pressed="' +
      !!B.xcus +
      '">직접 설정</button></div>' +
      (B.xcus
        ? '<div class="row xrange"><input class="inp" type="date" id="bx-f" max="' +
          td +
          '" value="' +
          esc(X.f) +
          '" aria-label="시작일"><span>~</span><input class="inp" type="date" id="bx-t" max="' +
          td +
          '" value="' +
          esc(X.t) +
          '" aria-label="종료일"></div>'
        : '') +
      '<div class="stf bxp">' +
      PICK.map(
        (x) =>
          '<button class="chip" data-act="bxpick" data-v="' +
          x[0] +
          '" aria-pressed="' +
          !!o[x[0]] +
          '">' +
          (o[x[0]] ? '✓ ' : '') +
          x[1] +
          '</button>',
      ).join('') +
      '</div><p class="small muted">보기 좋은 분석 시트와 함께, 복사·피벗하기 좋은 원본 시트(하루·시간대·상품마다 한 줄)도 들어가요. 첫 시트에 시트마다 내용이 있어요.</p>' +
      '<div class="obtns"><button class="btn" data-act="bxgo">' +
      ic('download') +
      ' 다운로드</button><button class="btn ghost" data-act="bxls">닫기</button></div>',
  );
}

/* ── 동작 ── */

export { xlsExport, xlsPanel };
