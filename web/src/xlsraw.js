/* BOARD 엑셀 — 원본 시트 (원제님 2026-12-29 '모든 데이터를 빠짐없이 · 복사하든 후가공하든')
   한 줄 = 기록 하나, 첫 줄 = 머리글. 병합·꾸밈 없이 숫자와 진짜 날짜로만 넣어요
   매장은 withStore 로 감싸서 부르는 쪽이 정해요(POS = 그 매장의 하루 매출) */
import { nn, pad } from './util.js';
import { POS, SH, WX, DTN, dtype, brandMap, dayProds, UNK } from './boardcore.js';
import { grossOf, dayHours, datesIn } from '../../functions/boardrules.js';
import { OUT, steps } from '../../functions/walkrules.js';
import { XN, DF, xd, wk } from './xlskit.js';

/* 하루 한 줄: sang 이면 방문자·날씨·비고도 */
function rawDays(K, P, name, sang) {
  var ds = datesIn(P.f, P.t).filter((d) => POS[d] || (sang && SH[d])),
    dk = {};
  ds.forEach((d) => Object.keys((POS[d] || {}).discT || {}).forEach((k) => (dk[k] = 1)));
  dk = Object.keys(dk).sort();
  var H = [
    ['날짜', 12, DF],
    ['요일', 6],
    ['구분', 12],
  ]
    .concat(
      [
        '할인 포함 매출',
        '할인액',
        '실 결제',
        '구매 건수',
        '객단가',
        '판매 수량',
        '취소 건수',
        '취소 금액',
        '최고 결제 금액',
      ].map((t) => [t, 13, XN.won]),
    )
    .concat(
      sang
        ? [
            ['방문자', 9, XN.cnt],
            ['구매율', 9, '0.00%'],
            ['날씨', 10],
            ['최고기온', 9, '0.0'],
            ['최저기온', 9, '0.0'],
            ['체감최고', 9, '0.0'],
            ['영업 중 강수량(mm)', 16, '0.0'],
            ['영업 중 비 온 시간', 16, '0.0'],
            ['비고', 34],
          ]
        : [],
    )
    .concat(['1개', '2개', '3개', '4개', '5개 이상'].map((t) => [t + ' 구매(건)', 13, XN.cnt]))
    .concat(['1만 미만', '1~3만', '3~5만', '5~10만', '10~20만', '20만 이상'].map((t) => [t + '(건)', 13, XN.cnt]))
    .concat([
      ['매출 아닌 출고 건수', 16, XN.cnt],
      ['출고 수량', 10, XN.cnt],
      ['출고 정가', 12, XN.won],
    ])
    .concat(dk.map((k) => ['할인: ' + k, 16, XN.won]));
  var arr = (a, n) => Array.from({ length: n }, (_, i) => (a ? a[i] || 0 : null));
  K.raw(
    name,
    H,
    ds.map(function (d) {
      var p = POS[d],
        s = SH[d] || {},
        w = (WX && WX[d]) || {},
        it = (p && p.internal) || {};
      return [xd(d), wk(d), DTN[dtype(d)]]
        .concat(
          p
            ? [
                grossOf(p),
                p.disc || 0,
                p.sales,
                p.orders,
                p.orders ? Math.round(grossOf(p) / p.orders) : 0,
                Object.values(p.prods || {}).reduce((a, x) => a + (+x[1] || 0), 0),
                p.cancelN || 0,
                p.cancelAmt || 0,
                p.maxOrder || 0,
              ]
            : arr(null, 9),
        )
        .concat(
          sang
            ? [
                s.vis || null,
                p && s.vis ? p.orders / s.vis : null,
                w.lab || null,
                w.tmax,
                w.tmin,
                w.fmax,
                w.bmm,
                w.bh,
                s.note || null,
              ]
            : [],
        )
        .concat(arr(p && p.size, 5), arr(p && p.aovb, 6))
        .concat(p ? [it.n || 0, it.q || 0, it.v || 0] : arr(null, 3))
        .concat(dk.map((k) => (p ? Math.round((p.discT || {})[k] || 0) : null)));
    }),
    { fix: 1 },
  );
}
function rawHours(K, P, name) {
  var rows = [];
  datesIn(P.f, P.t).forEach(function (d) {
    var H = dayHours(POS[d]);
    Object.keys(H)
      .sort((a, b) => (a === '?') - (b === '?') || a - b)
      .forEach((h) =>
        rows.push([xd(d), wk(d), DTN[dtype(d)], h === '?' ? '모름' : +h, H[h][2], H[h][2] - H[h][0], H[h][0], H[h][1]]),
      );
  });
  K.raw(
    name,
    [
      ['날짜', 12, DF],
      ['요일', 6],
      ['구분', 12],
      ['시간(시)', 9, '0'],
      ['할인 포함 매출', 13, XN.won],
      ['할인액', 11, XN.won],
      ['실 결제', 13, XN.won],
      ['구매 건수', 10, XN.cnt],
    ],
    rows,
    { fix: 1 },
  );
}
/* 날짜 × 상품: 피벗으로 브랜드·카테고리·상품·요일 무엇으로든 다시 묶을 수 있게 */
function rawProds(K, P, name) {
  var rows = [],
    BM = brandMap();
  datesIn(P.f, P.t).forEach(function (d) {
    if (!POS[d]) return;
    var L = dayProds(POS[d].prods || {});
    Object.keys(L)
      .sort((a, b) => a.localeCompare(b, 'ko'))
      .forEach(function (n) {
        var a = L[n];
        if (!a[0] && !a[1] && !a[3]) return;
        rows.push([
          xd(d),
          wk(d),
          DTN[dtype(d)],
          a[2] || '미분류',
          BM[nn(n)] || UNK,
          n,
          a[1],
          Math.round(a[3]),
          Math.round(a[3]) - Math.round(a[0]),
          Math.round(a[0]),
        ]);
      });
  });
  K.raw(
    name,
    [
      ['날짜', 12, DF],
      ['요일', 6],
      ['구분', 12],
      ['카테고리', 15],
      ['브랜드', 20],
      ['상품', 42],
      ['판매 수량', 10, XN.cnt],
      ['할인 포함 매출', 14, XN.won],
      ['할인액', 11, XN.won],
      ['실 결제', 12, XN.won],
    ],
    rows,
    { fix: 1 },
  );
}
/* 동선: 팀마다 한 줄 + 멈춘 곳마다 한 줄 (번호로 이어져요) · 기록한 사람은 넣지 않아요 */
function rawWalk(K, L) {
  var hm = (ms) => {
      var x = new Date(ms);
      return pad(x.getHours()) + ':' + pad(x.getMinutes());
    },
    yn = (v) => (v ? 'O' : ''),
    A = [],
    Z = [];
  L.forEach(function (w, i) {
    var S = steps(w, w.end),
      z = S.filter((s) => s.t === 'z');
    A.push([
      i + 1,
      xd(w.date),
      wk(w.date),
      hm(w.start),
      hm(w.end),
      Math.round((w.end - w.start) / 1000),
      w.party >= 4 ? '4명 이상' : w.party + '명',
      yn(w.fr),
      yn(w.st),
      yn(w.pet),
      yn(S.some((s) => s.t === 'up')),
      OUT[w.out] || '',
      z.length,
      ['입장'].concat(S.map((s) => (s.t === 'z' ? s.n : s.t === 'up' ? '(2층으로)' : '(1층으로)'))).join(' → '),
      w.old ? '이전 기록' : '새 기록',
    ]);
    z.forEach((s, j) =>
      Z.push([i + 1, xd(w.date), j + 1, s.fl, s.n, hm(s.s), Math.round((s.ms || 0) / 1000), OUT[w.out] || '']),
    );
  });
  K.raw(
    '원본_동선',
    [
      ['번호', 7, '0'],
      ['날짜', 12, DF],
      ['요일', 6],
      ['입장', 8],
      ['퇴장', 8],
      ['체류(초)', 10, XN.cnt],
      ['인원', 10],
      ['외국인', 8],
      ['유모차', 8],
      ['반려동물', 9],
      ['2층 방문', 9],
      ['결과', 11],
      ['멈춘 횟수', 10, XN.cnt],
      ['이동 경로', 70],
      ['기록 구분', 11],
    ],
    A,
    { fix: 2 },
  );
  K.raw(
    '원본_동선 구역',
    [
      ['번호', 7, '0'],
      ['날짜', 12, DF],
      ['순서', 7, '0'],
      ['층', 6],
      ['구역', 28],
      ['시작', 8],
      ['체류(초)', 10, XN.cnt],
      ['결과', 11],
    ],
    Z,
    { fix: 2 },
  );
  K.note('원본_동선', '관찰한 팀마다 한 줄 (추적 중단·이전 기록 포함)');
  K.note('원본_동선 구역', '멈춘 구역마다 한 줄 · 번호로 원본_동선과 이어져요');
}

export { rawDays, rawHours, rawProds, rawWalk };
