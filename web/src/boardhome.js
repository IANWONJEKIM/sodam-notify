/* 🏠 BOARD 대시보드 (board.js 에서 나눔) — 하루 카드 · 그래프 · 달성·비교 카드 · 검산 */
import { narrow } from './state.js';
import {
  cmpOn,
  B,
  POS,
  num,
  TODAY,
  won,
  wonS,
  dmax,
  card,
  SH,
  WX,
  pct,
  wxTag,
  isWE,
  SET,
  SANG,
  closedSet,
  tile,
  normProds,
  agg,
  liveDay,
  prevOf,
  seg,
  dtype,
  prevSum,
  visTxt,
  delta,
} from './boardcore.js';
import { esc, md, pk, addD } from './util.js';
import { datesIn, dayHours, hoursEst, grossOf } from '../../functions/boardrules.js';
import { todayHTML } from './boardkpi.js';
import { invItems, isStop } from './invdb.js';

/* 하루만 볼 때: 시간대별 매출 막대 (원제님 2026-12-23 · 큰 막대 하나 대신) */
function hourCard(d) {
  var H = dayHours(POS[d]),
    hk = Object.keys(H)
      .filter((x) => x !== '?')
      .map(Number)
      .sort((a, b) => a - b);
  if (!hk.length) return card('시간대별 매출', '', '<p class="muted small">아직 매출 기록이 없어요.</p>');
  var hs = hk[0],
    he = hk[hk.length - 1],
    n = he - hs + 1,
    W = narrow() ? 360 : cmpOn() ? 520 : 720,
    HT = narrow() ? 180 : 200,
    m = { l: 40, r: 8, t: 10, b: 20 },
    iw = W - m.l - m.r,
    ih = HT - m.t - m.b,
    mx = dmax(hk.map((x) => H[x][2])) * 1.08 || 1,
    bw = iw / n,
    pw = Math.min(44, bw * 0.72),
    best = hk.slice().sort((a, b) => H[b][2] - H[a][2])[0],
    sel = /^h\d+$/.test(B.sel || '') && H[B.sel.slice(1)] ? +B.sel.slice(1) : null,
    s = sel == null ? best : sel,
    g = '';
  for (var i = 0; i <= 4; i++) {
    var y = m.t + ih - (ih * i) / 4;
    g +=
      '<line class="gl" x1="' +
      m.l +
      '" x2="' +
      (W - m.r) +
      '" y1="' +
      y +
      '" y2="' +
      y +
      '"/><text class="ax" x="' +
      (m.l - 4) +
      '" y="' +
      (y + 3) +
      '" text-anchor="end">' +
      wonS((mx * i) / 4) +
      '</text>';
  }
  for (var x = hs; x <= he; x++) {
    var c = H[x] || [0, 0, 0],
      x0 = m.l + (x - hs) * bw,
      h1 = (ih * Math.max(0, c[2])) / mx;
    if (sel === x) g += '<rect x="' + x0 + '" y="' + m.t + '" width="' + bw + '" height="' + ih + '" class="sel"/>';
    g +=
      '<rect class="bar" rx="1.5" x="' +
      (x0 + (bw - pw) / 2) +
      '" y="' +
      (m.t + ih - h1) +
      '" width="' +
      pw +
      '" height="' +
      h1 +
      '"/><text class="ax" x="' +
      (x0 + bw / 2) +
      '" y="' +
      (HT - 5) +
      '" text-anchor="middle">' +
      x +
      (n > 14 && narrow() ? '' : '시') +
      '</text>' +
      (c[1]
        ? '<rect data-act="bdaysel" data-v="h' +
          x +
          '" x="' +
          x0 +
          '" y="' +
          m.t +
          '" width="' +
          bw +
          '" height="' +
          (ih + m.b) +
          '" fill="transparent"/>'
        : '');
  }
  return card(
    '시간대별 매출',
    d === TODAY() ? '영업 중 · 지금까지' : '',
    '<div class="bchart"><svg viewBox="0 0 ' +
      W +
      ' ' +
      HT +
      '" role="img" aria-label="시간대별 매출">' +
      g +
      '</svg></div><p class="bsel small">' +
      (sel == null ? '피크 시간대 ' : '') +
      '<b>' +
      s +
      '시</b> · 매출 ' +
      won(H[s][2]) +
      '원 · ' +
      num(H[s][1]) +
      '건' +
      (hoursEst(POS[d]) ? ' <span class="muted">(어림)</span>' : '') +
      (sel == null ? ' <span class="muted">· 막대를 누르면 그 시간이 보여요</span>' : '') +
      '</p>',
  );
}
function niceMax(v) {
  if (!v) return 1;
  var e = Math.pow(10, Math.floor(Math.log10(v))),
    f = v / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
}
/* 일별 막대(매출) + 목표 눈금 + 방문자 선 · 막대를 누르면 아래 줄에 그날 값 */
function dailyChart(days) {
  var W = narrow() ? 360 : cmpOn() ? 520 : 720,
    H = narrow() ? 200 : 230,
    m = { l: 40, r: 34, t: 10, b: 24 },
    iw = W - m.l - m.r,
    ih = H - m.t - m.b;
  var rows = days.map(function (d) {
    var p = POS[d],
      s = SH[d];
    return {
      d: d,
      so: p ? grossOf(p) : null,
      vis: (s && s.vis) || null,
      note: (s && s.note) || '',
      tg: null /* 숫자 화면엔 목표를 안 그려요 (원제님 2026-12-08: 목표는 KPI 메뉴에서만) */,
    };
  });
  var mx = niceMax(Math.max(dmax(rows.map((r) => r.so || 0)), dmax(rows.map((r) => r.tg || 0)))),
    vmx = niceMax(dmax(rows.map((r) => r.vis || 0))),
    bw = iw / Math.max(1, rows.length),
    g = '';
  for (var i = 0; i <= 4; i++) {
    var y = m.t + ih - (ih * i) / 4;
    g +=
      '<line class="gl" x1="' +
      m.l +
      '" x2="' +
      (W - m.r) +
      '" y1="' +
      y +
      '" y2="' +
      y +
      '"/><text class="ax" x="' +
      (m.l - 4) +
      '" y="' +
      (y + 3) +
      '" text-anchor="end">' +
      wonS((mx * i) / 4) +
      '</text>' +
      (vmx > 1
        ? '<text class="ax" x="' + (W - m.r + 4) + '" y="' + (y + 3) + '">' + num((vmx * i) / 4) + '</text>'
        : '');
  }
  var step = Math.ceil(rows.length / (narrow() ? 6 : cmpOn() ? 8 : 12));
  rows.forEach(function (r, i) {
    var x = m.l + i * bw,
      pw = Math.max(1, bw * 0.72),
      px = x + (bw - pw) / 2,
      sel = B.sel === r.d;
    if (isWE(r.d)) g += '<rect x="' + x + '" y="' + m.t + '" width="' + bw + '" height="' + ih + '" class="we"/>';
    if (sel) g += '<rect x="' + x + '" y="' + m.t + '" width="' + bw + '" height="' + ih + '" class="sel"/>';
    if (r.so != null) {
      var h1 = (ih * Math.max(0, r.so)) / mx;
      g +=
        '<rect x="' +
        px +
        '" y="' +
        (m.t + ih - h1) +
        '" width="' +
        pw +
        '" height="' +
        h1 +
        '" rx="1.5" class="bar' +
        (r.tg && r.so < r.tg && r.d < TODAY() ? ' miss' : '') +
        '"/>';
    }
    if (r.tg && r.tg <= mx) {
      var ty = m.t + ih - (ih * r.tg) / mx;
      g += '<line x1="' + (px - 1) + '" x2="' + (px + pw + 1) + '" y1="' + ty + '" y2="' + ty + '" class="tg"/>';
    }
    if (r.note) g += '<circle cx="' + (x + bw / 2) + '" cy="' + (m.t + ih + 5) + '" r="2.5" class="nt"/>';
    if (i % step === 0)
      g +=
        '<text class="ax' +
        (isWE(r.d) ? ' we' : '') +
        '" x="' +
        (x + bw / 2) +
        '" y="' +
        (H - 4) +
        '" text-anchor="middle">' +
        +r.d.slice(5, 7) +
        '/' +
        +r.d.slice(8) +
        '</text>';
    g +=
      '<rect data-act="bdaysel" data-v="' +
      r.d +
      '" x="' +
      x +
      '" y="' +
      m.t +
      '" width="' +
      bw +
      '" height="' +
      (ih + 12) +
      '" fill="transparent"/>';
  });
  if (vmx > 1) {
    var path = '',
      on = false;
    rows.forEach(function (r, i) {
      if (!r.vis) return (on = false);
      path += (on ? 'L' : 'M') + (m.l + i * bw + bw / 2).toFixed(1) + ' ' + (m.t + ih - (ih * r.vis) / vmx).toFixed(1);
      on = true;
    });
    g += '<path d="' + path + '" class="vis"/>';
  }
  var sr = rows.filter((r) => r.d === B.sel)[0],
    info = sr
      ? '<b>' +
        md(sr.d) +
        '</b> · 매출 ' +
        (sr.so != null ? won(sr.so) + '원' : '—') +
        (sr.tg ? ' · 목표 ' + won(sr.tg) + '원' + (sr.so != null ? ' (' + pct(sr.so / sr.tg, 0) + ')' : '') : '') +
        (sr.vis ? ' · 방문 ' + num(sr.vis) + '명' : '') +
        (WX && WX[sr.d] ? ' ' + wxTag(sr.d) : '') +
        (sr.note ? ' · ' + esc(sr.note) : '')
      : '막대를 누르면 그날 값이 보여요';
  return (
    '<div class="bchart"><svg viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" role="img" aria-label="일별 매출">' +
    g +
    '</svg></div>' +
    '<div class="blegend"><span><i class="lb"></i>매출</span><span><i class="lv"></i>방문자(오른쪽)</span><span><i class="lw"></i>주말·공휴일</span><span><i class="ln"></i>비고</span></div>' +
    '<p class="bsel small">' +
    info +
    '</p>'
  );
}

/* 🧮 검산 (원제님 2026-12-10 · 관리자): 소담상회 하루 기록마다 '판매가 합계 = 할인 포함 매출' 인지 스스로 맞춰 봐요
   할인 포함 매출엔 0원(전액 할인) 주문 정가도 들어가요(하루 요약 pv 4) · xl = 그래도 남는 정상 차이(보통 0, 서버 parseSales)
   + 기록이 아예 없는 영업일(정기 휴무·임시 휴무 빼고) */
function chkHTML() {
  var td = TODAY(),
    ds = Object.keys(SANG)
      .filter((d) => d <= td)
      .sort(),
    bad = [],
    tot = { g: 0, s: 0, x: 0, ok: 0 };
  ds.forEach(function (d) {
    var p = SANG[d] || {},
      pr = p.prods || {},
      np = normProds(pr),
      s = 0,
      est = 0;
    Object.keys(np).forEach(function (n) {
      s += np[n][3];
      if (!(pr[n] && pr[n].length > 3 && pr[n][3] != null)) est++;
    });
    var g = p.gross != null ? +p.gross || 0 : (+p.sales || 0) + (+p.disc || 0),
      x = +p.xl || 0,
      df = Math.round(s - g - x);
    tot.g += g;
    tot.s += s;
    tot.x += x;
    if (Math.abs(df) <= 2) return void tot.ok++;
    var ls = p.lpSrc || {},
      why = p.old
        ? '이전 기록' +
          (ls.est || est ? ' · 지금 가격으로 추정 ' + (ls.est || est) + '개' : '') +
          (ls.none ? ' · 가격 모름 ' + ls.none + '개' : '')
        : est
          ? '판매가 없는 상품 ' + est + '개 (다시 계산 기다리는 중일 수 있어요)'
          : (+p.pv || 0) < 4
            ? '아직 새 방식으로 다시 계산 전 (서버가 몇 분 안에 해요)'
            : '확인이 필요해요';
    bad.push({ d: d, g: g, s: s, x: x, df: df, why: why });
  });
  /* 기록 없는 영업일: 첫 기록 ~ 어제 */
  var cl = closedSet(),
    miss = ds.length
      ? datesIn(ds[0], addD(td, -1)).filter((d) => !SANG[d] && !cl[pk(d).getDay()] && (SET.hol || []).indexOf(d) < 0)
      : [];
  var row = (a, b, c, d, cls) =>
    '<div class="bchk' +
    (cls ? ' ' + cls : '') +
    '"><span class="nm">' +
    a +
    '</span><span>' +
    b +
    '</span><span>' +
    c +
    '</span><span class="why">' +
    d +
    '</span></div>';
  var left = Math.round(tot.s - tot.g - tot.x);
  return (
    '<div class="btiles">' +
    tile('일치', num(tot.ok), '일', '', 'main') +
    tile('불일치', num(bad.length), '일', '', bad.length ? 'warn' : '') +
    tile('기록 없는 영업일', num(miss.length), '일', '', miss.length ? 'warn' : '') +
    '</div>' +
    card(
      '전체 기간 합계',
      '소담상회 · ' + (ds.length ? md(ds[0]) + ' ~ ' + md(ds[ds.length - 1]) : ''),
      '<div class="brows">' +
        [
          ['할인 포함 매출 (전액 할인 주문 포함)', tot.g],
          ...(Math.round(tot.x)
            ? [
                ['+ 판매·0원 아닌 주문의 정가', tot.x],
                ['= 기준 판매가 합계', tot.g + tot.x],
              ]
            : []),
          ['상품 판매가 합계 (엑셀 상품 시트)', tot.s],
          ['잔여 차이', left],
        ]
          .map(
            (r) =>
              '<div class="brow"><span class="nm">' +
              r[0] +
              '</span><b' +
              (r[0] === '잔여 차이' && Math.abs(r[1]) > 2 ? ' class="down"' : '') +
              '>' +
              won(r[1]) +
              '원</b></div>',
          )
          .join('') +
        '</div><p class="small muted">0원(전액 할인) 주문도 정가는 할인 포함 매출에, 같은 금액은 할인에 들어가요(포스 리포트처럼). 잔여 차이가 0원이면 두 숫자가 맞아요.</p>',
    ) +
    card(
      '불일치',
      bad.length ? bad.length + '일 · 판매가 − 기준 값' : '',
      bad.length
        ? row('', '차이', '할인 포함', '이유', 'hd') +
            bad.map((x) => row(md(x.d), (x.df > 0 ? '+' : '') + won(x.df), wonS(x.g), esc(x.why))).join('')
        : '<p class="small muted">모든 날짜가 일치해요.</p>',
    ) +
    card(
      '기록 없는 영업일',
      '정기 휴무·임시 휴무 빼고',
      miss.length
        ? '<div class="chips">' +
            miss.map((d) => '<span class="chip">' + md(d) + '</span>').join('') +
            '</div><p class="small muted">그날 매출이 정말 없었는지, 가져오기가 빠졌는지 확인해 주세요. 휴무였다면 KPI 설정 → 임시 공휴일에 넣으면 여기서 빠져요.</p>'
        : '<p class="small muted">누락된 날이 없어요.</p>',
    )
  );
}
function homeHTML(P, pbar) {
  var T = agg(P.f, P.t),
    Q = prevOf(P),
    U = prevSum(P, Q),
    one = P.f === P.t;
  var h =
    todayHTML(false) +
    pbar +
    '<div class="btiles">' +
    tile('매출', wonS(T.gross), '원', delta(T.gross, U.gross, 1), 'main') +
    tile('구매 건수', num(T.orders), '건', delta(T.orders, U.orders, 1)) +
    tile('방문자', visTxt(T), T.visDays ? '명' : '', delta(T.visD, U.visD, 1)) +
    tile('구매율', pct(T.conv, 2), '', delta(T.conv, U.conv, 1, true)) +
    '</div><p class="small muted">' +
    Q.lbl +
    '(' +
    md(Q.f) +
    (Q.f === Q.t ? '' : ' ~ ' + md(Q.t)) +
    (liveDay(P)
      ? ') 같은 시각까지와 비교 (어림) · 방문자는 마감 뒤 비교</p>'
      : ')과 비교' + (one ? '' : ' · 방문자는 일평균으로 비교') + '</p>');
  /* 하루만 볼 때는 시간대별로 · 여러 날을 견주는 카드(평일/주말·최고/최저)는 빼요 */
  if (one) return h + hourCard(P.f) + compHTML();
  var cd = datesIn(P.f, P.t).filter((d) => (POS[d] || (SH[d] && SH[d].vis)) && (!B.dtf || dtype(d) === B.dtf));
  h += card(
    '일별 매출과 방문자',
    '',
    cd.length ? dailyChart(cd) : '<p class="muted small">이 기간에 데이터가 없어요.</p>',
    seg('bdtf', B.dtf, [
      ['', '전체'],
      ['wd', '평일'],
      ['we', '주말'],
    ]),
  );
  h += splitHTML(P);
  var best = null,
    worst = null;
  T.days.forEach(function (d) {
    var p = POS[d];
    if (!p || !(p.sales > 0) || d >= TODAY()) return;
    if (!best || grossOf(p) > grossOf(POS[best])) best = d;
    if (!worst || grossOf(p) < grossOf(POS[worst])) worst = d;
  });
  if (best)
    h += card(
      '매출 최고·최저일',
      '',
      '<div class="brows">' +
        [
          ['최고', best],
          ['최저', worst],
        ]
          .map(
            (x) =>
              '<div class="brow"><span class="pill">' +
              x[0] +
              '</span><span class="nm">' +
              md(x[1]) +
              (SH[x[1]] && SH[x[1]].note ? ' <span class="muted small">' + esc(SH[x[1]].note) + '</span>' : '') +
              '</span><b>' +
              won(grossOf(POS[x[1]])) +
              '원</b></div>',
          )
          .join('') +
        '</div>',
    );
  h += compHTML();
  return h;
}
/* 상품 구성 (원제님 2026-12-10): 지금 재고 목록 기준 카테고리별 브랜드 수·상품 수 · 판매 중단 제외
   한 브랜드가 여러 카테고리에 있으면 카테고리마다 한 번씩 세요 (그래서 카테고리 합 ≥ 전체) */
function compData(all) {
  var A0 = invItems() || [],
    L = all ? A0 : A0.filter((it) => !isStop(it)),
    C = {},
    allB = {};
  L.forEach(function (it) {
    var c = it.c || '카테고리 없음',
      o = C[c] || (C[c] = { n: 0, b: {} });
    o.n++;
    if (it.br) {
      o.b[it.br] = 1;
      allB[it.br] = 1;
    }
  });
  return {
    n: L.length,
    b: Object.keys(allB).length,
    stop: A0.filter(isStop).length,
    rows: Object.keys(C)
      .map((c) => ({ c: c, n: C[c].n, b: Object.keys(C[c].b).length }))
      .sort((a, b) => b.n - a.n || a.c.localeCompare(b.c, 'ko')),
  };
}
function compHTML() {
  if (!(invItems() || []).length) return '';
  var X = compData(B.cmpAll),
    nStop = X.stop,
    rows = X.rows;
  var row = (nm, br, n, cls) =>
    '<div class="bcmp' +
    (cls ? ' ' + cls : '') +
    '"><span class="nm">' +
    nm +
    '</span><span>' +
    br +
    '</span><span>' +
    n +
    '</span></div>';
  return card(
    '상품 구성',
    '지금 재고 목록' + (B.cmpAll ? ' · 판매 중단 ' + num(nStop) + '개 포함' : ' · 판매 중단 ' + num(nStop) + '개 제외'),
    row('', '브랜드', '상품', 'hd') +
      row('<b>전체</b>', '<b>' + num(X.b) + '</b>곳', '<b>' + num(X.n) + '</b>개', 'tot') +
      rows.map((r) => row(esc(r.c), num(r.b) + '곳', num(r.n) + '개')).join('') +
      '<p class="small muted">한 브랜드가 여러 카테고리에 있으면 카테고리마다 세요.</p>',
    seg('bcmpall', B.cmpAll ? '1' : '', [
      ['', '판매 중'],
      ['1', '중단 포함'],
    ]),
  );
}
function splitHTML(P) {
  var A = agg(P.f, P.t, 'wd'),
    Bw = agg(P.f, P.t, 'we'),
    Qp = prevOf(P),
    A2 = agg(Qp.f, Qp.t, 'wd'),
    B2 = agg(Qp.f, Qp.t, 'we');
  var R = [
    ['일매출', (T) => T.daily, '원'],
    ['일 구매', (T) => T.ordersD, '건'],
    ['일 방문자', (T) => T.visD, '명'],
    ['구매율', (T) => T.conv, '%'],
  ];
  var f = (v, u) =>
    v == null || !isFinite(v) ? '—' : u === '%' ? pct(v, 2) : u === '원' ? wonS(v) : num(v, u === '건' ? 1 : 0);
  return card(
    '평일 vs 주말·공휴일',
    '일평균',
    '<div class="bgrid4"><span></span><span class="hd">평일 <small>' +
      A.cDays +
      '일</small></span><span class="hd">주말·공휴일 <small>' +
      Bw.cDays +
      '일</small></span><span class="hd">주말÷평일</span>' +
      R.map(function (r) {
        var a = r[1](A),
          b = r[1](Bw);
        return (
          '<span class="nm">' +
          r[0] +
          '</span><span><b>' +
          f(a, r[2]) +
          '</b> ' +
          delta(a, r[1](A2), 1, r[2] === '%') +
          '</span><span><b>' +
          f(b, r[2]) +
          '</b> ' +
          delta(b, r[1](B2), 1, r[2] === '%') +
          '</span><span>' +
          (a && b != null ? (b / a).toFixed(2) + '배' : '—') +
          '</span>'
        );
      }).join('') +
      '</div>',
  );
}

export { chkHTML, homeHTML, hourCard, compData };
