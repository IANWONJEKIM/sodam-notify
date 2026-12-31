/* 🗂 VMD DP 전후 카드 · 블록의 이동 기록 · DP 요청 (vmd.js 에서 나눔) */
import { pct, wonK, per10, dpSum, dpTxt } from '../../functions/vmdrules.js';
import { esc, md, dk } from './util.js';
import { moveTxt, V } from './vmdcore.js';
import { who } from './opswho.js';

/* [큰 글, 작은 글] */
function dpNum(o) {
  if (!o.fin) return ['D+' + Math.min(14, o.dn), '데이터 수집 중'];
  if (o.rel == null) return ['—', o.bn ? '기록 부족' : o.an ? '전 판매 없음' : '판매 없음'];
  return [pct(o.rel), o.few ? '판매 적음' : '건수 변화'];
}
function dpCard(R, l) {
  var o = R.perf[l.id],
    c = dpNum(o),
    b = R.brands[l.brand],
    lp = l.v === 4 && l.loc ? R.lperf[l.lid] : null;
  return (
    '<button class="ocard vperf" data-act="gaopen" data-v="' +
    (l.lid || l.id) +
    '"><span class="vbig"><b>' +
    c[0] +
    '</b><small>' +
    c[1] +
    '</small></span><span class="vpb"><b>' +
    esc(l.brand) +
    '</b><small class="muted">' +
    md(l.date) +
    (moveTxt(l) ? ' · ' + esc(moveTxt(l)) : '') +
    '</small><small>전 ' +
    o.bn +
    '건 → 뒤 ' +
    o.an +
    '건 · 하루 ' +
    wonK(o.ba) +
    ' → ' +
    wonK(o.aa) +
    '</small><small class="muted">' +
    (o.cf != null ? '같은 카테고리 ' + pct(o.cf) + ' · ' : '') +
    '요즘 평소 ' +
    per10(b.nd) +
    '</small>' +
    /* 브랜드 숫자는 매장 전체 판매라, 다른 곳에도 있으면 알려 줌 + 그 구역 전체의 변화(나눈 추정) */
    (l.pl && l.pl.length > 1
      ? '<small class="muted">' + l.pl.length + '곳에 진열 중 · 위 숫자는 브랜드 전체 판매예요</small>'
      : '') +
    (lp && lp.rel != null
      ? '<small class="muted">' +
        esc(l.loc.fl + ' ' + l.loc.name) +
        ' 브랜드 하나당 ' +
        pct(lp.rel) +
        ' (추정 · 기록 ' +
        lp.nb +
        '일/' +
        lp.na +
        '일)</small>'
      : '') +
    '</span></button>'
  );
}
/* 플라노그램 블록 상세: 이 위치의 지난 기록 — 다른 위치를 바꾸면서 여기로 오거나 여기서 나간 브랜드도 */
function blockLogs(L, id) {
  return L.filter((l) => atLoc(l, id) || movedVia(l, id).length);
}
function hasBl(s, id) {
  return !!s && (s.bl || []).indexOf(id) >= 0;
}
function atLoc(l, id) {
  return hasBl(l.v === 4 ? l.loc : l.v === 3 ? l.to : null, id);
}
function movedVia(l, id) {
  return l.v === 4 ? (l.ch || []).filter((c) => hasBl(c.fr, id) || hasBl(c.to, id)) : [];
}
/* 그 블록에서 본 한 줄 */
function blockTxt(l, id) {
  return atLoc(l, id)
    ? dpSum(l)
    : movedVia(l, id)
        .map((c) => c.b + ' ' + dpTxt(Object.assign({}, c, { loc: l.loc })))
        .join(' · ');
}
function reqHTML() {
  var L = (V.req || []).filter((r) => (V.rqDone ? r.st === 'done' : r.st !== 'done'));
  var h =
    '<p class="small muted rhelp">입고/검수에서 DP 요청한 발주가 모여요. 진열을 마치면 <b>진열 완료 · 사진 추가</b>로 갤러리에 사진을 남겨요.</p><div class="stf"><button class="chip" data-act="vrq" data-v="0" aria-pressed="' +
    !V.rqDone +
    '">진열 대기 <b>' +
    (V.req || []).filter((r) => r.st !== 'done').length +
    '</b></button><button class="chip" data-act="vrq" data-v="1" aria-pressed="' +
    !!V.rqDone +
    '">완료</button></div>';
  if (!L.length)
    return h + '<p class="muted stempty">' + (V.rqDone ? '없어요.' : '진열을 기다리는 요청이 없어요.') + '</p>';
  return (
    h +
    L.slice(0, 60)
      .map(function (r) {
        var ls = r.lines || [];
        return (
          '<div class="ocard"><div class="ohd"><b class="pill ' +
          (r.st === 'done' ? 'ok">DP 완료' : 'warn">진열 대기') +
          '</b><span class="otl">' +
          esc(r.title || '') +
          '</span><span class="small muted">' +
          ls.length +
          '품목 · ' +
          ls.reduce((a, l) => a + (+l.q || 0), 0) +
          '개 · 입고 ' +
          md(r.rcvAt ? dk(new Date(r.rcvAt)) : '') +
          ' · ' +
          esc(who(r.by, r.byN)) +
          '</span></div><p class="small muted onames">' +
          ls
            .slice(0, 5)
            .map((l) => esc(l.n) + ' ' + l.q)
            .join(' · ') +
          '</p>' +
          (r.st === 'done'
            ? ''
            : '<div class="oact"><button class="btn sm" data-act="vreqdo" data-v="' +
              r.id +
              '">진열 완료 · 사진 추가</button></div>') +
          '</div>'
        );
      })
      .join('')
  );
}

export { reqHTML, dpCard, blockLogs, blockTxt };
