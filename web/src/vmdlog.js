/* 🗂 VMD DP 기록 목록·카드 · DP 요청 (vmd.js 에서 나눔) */
import { pct, wonK, per10, dpSum, dpFind, locLb, rsLb } from '../../functions/vmdrules.js';
import { esc, md, safeUrl, nn, dk } from './util.js';
import { moveTxt, V, byDate } from './vmdcore.js';
import { linkBar } from './vmdlink.js';
import { oldTxt } from '../../functions/vmdlinkrules.js';
import { who } from './opswho.js';
import { invItems } from './invdb.js';
import { linkCtx } from './vmdform.js';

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
    '<button class="ocard vperf" data-act="vopen" data-v="' +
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
function thumbs(l) {
  var b = (l.bf || [])[0],
    a = (l.af || [])[0];
  if (!a && !b) return '';
  return (
    '<span class="vths">' +
    (b ? '<img src="' + safeUrl(b.u) + '" alt="전" loading="lazy">' : '') +
    (b && a ? '<i>→</i>' : '') +
    (a ? '<img src="' + safeUrl(a.u) + '" alt="후" loading="lazy">' : '') +
    '</span>'
  );
}
function logHTML(R) {
  var q = String(V.q || '').trim(),
    cur = {},
    hit = {};
  if (q) (invItems() || []).forEach((it) => it.id && (cur[it.id] = it.n));
  var L = byDate(
    (V.logs || []).filter(
      (l) => (hit[l.id] = dpFind(l, q, nn, cur, l.v === 4 ? '' : moveTxt(l) + (l.lk ? ' ' + oldTxt(l) : ''))),
    ),
  );
  var h =
    (invItems() && !q ? linkBar(linkCtx()) : '') +
    '<input class="inp stq" id="v-q" type="search" placeholder="위치·브랜드·상품·메모 검색" autocomplete="off" value="' +
    esc(V.q || '') +
    '"><p class="small muted stcnt">' +
    L.length +
    '건</p>';
  return (
    h +
    L.slice(0, V.more || 40)
      .map(function (l) {
        var v4 = l.v === 4,
          /* 여러 브랜드가 바뀐 기록은 숫자를 하나로 못 줄여요 → 14일이 지나기 전 D+n 만 */
          one1 = v4 && (l.ch || []).length === 1,
          o = R.ok ? R.perf[v4 ? l.id + '|' + ((l.ch || [])[0] || {}).b : l.id] : null,
          c = o && (!v4 || one1 || !o.fin) ? dpNum(o) : null,
          ps = q ? hit[l.id] : [];
        return (
          '<button class="ocard vlog" data-act="vopen" data-v="' +
          l.id +
          '"><span class="ohd"><b class="small">' +
          md(l.date) +
          '</b>' +
          (c && (o.rel != null || !o.fin) ? '<b class="pill">' + c[1] + ' ' + c[0] + '</b>' : '') +
          (l.rs || []).map((r) => '<b class="pill">' + esc(rsLb(r)) + '</b>').join('') +
          '<span class="otl">' +
          esc(v4 ? locLb(l.loc) : l.brand || '(브랜드 없음)') +
          '</span><span class="small muted">' +
          esc(v4 ? dpSum(l) : moveTxt(l)) +
          ' · ' +
          esc(who(l.by, l.byN)) +
          '</span></span>' +
          thumbs(l) +
          (ps.length
            ? '<span class="small vdhit">상품 · ' +
              esc(ps.slice(0, 3).join(', ')) +
              (ps.length > 3 ? ' 외 ' + (ps.length - 3) + '개' : '') +
              '</span>'
            : '') +
          (l.why ? '<span class="onote">' + esc(l.why) + '</span>' : '') +
          '</button>'
        );
      })
      .join('') +
    (L.length > (V.more || 40) ? '<button class="btn ghost stmore" data-act="vmore">더 보기</button>' : '')
  );
}
function reqHTML() {
  var L = (V.req || []).filter((r) => (V.rqDone ? r.st === 'done' : r.st !== 'done'));
  var h =
    '<p class="small muted rhelp">입고/검수에서 DP 요청한 발주가 모여요. 진열을 마치면 <b>진열 완료 · 기록하기</b>로 DP 기록을 남겨요.</p><div class="stf"><button class="chip" data-act="vrq" data-v="0" aria-pressed="' +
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
              '">진열 완료 · 기록하기</button></div>') +
          '</div>'
        );
      })
      .join('')
  );
}

export { logHTML, reqHTML, dpCard };
