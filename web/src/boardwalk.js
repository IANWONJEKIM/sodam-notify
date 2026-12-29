/* 👣 BOARD → 고객 분석 → 동선 (원제님 2026-12-29) — OPS 동선 기록(walk.js)을 기간으로 모아 봐요 · 계산 functions/walkrules.js walkAgg
   비율은 모두 '팀' 기준, 시간은 중앙값 · 놓친 손님은 빼요 */
import { walkSum, walkLast } from './walk.js';
import { on } from './feat.js';
import { esc, md } from './util.js';
import { WMIN, dur } from '../../functions/walkrules.js';
import { card, hbars, tile, pct, seg } from './boardcore.js';

/* 이 화면(비교하기의 A·B)이 동선을 보고 있나 */
export function walkPane(B) {
  return B.cv === 'walk' && on('walk');
}
/* 이 화면이 보는 기록: '' 전체 | 'new' | 'old' */
export function walkHow(B) {
  return B.cw || '';
}
function sm(t) {
  return '<span class="bd flat">' + t + '</span>';
}
export function walkBoard(P, B) {
  var how = walkHow(B),
    W = walkSum(P.f, P.t, how);
  if (!W) return '<p class="muted stempty">동선 기록을 불러오는 중…</p>';
  return head(W, how) + body(W);
}
/* 이전 기록이 있는 기간에만: 고르기 + 안내 */
function head(W, how) {
  if (!W.has && !how) return '';
  return (
    seg('bcw', how, [
      ['', '전체'],
      ['new', '새 기록'],
      ['old', '이전 기록'],
    ]) +
    '<p class="small muted">' +
    (how === 'old'
      ? '플라노그램을 만들기 전에 관찰한 기록이에요. 그때 구역 이름 그대로 보여요.'
      : how === 'new'
        ? '앱의 동선 기록으로 남긴 것만 보여요.'
        : W.left
          ? '이전 기록 ' +
            W.has +
            '팀은 아직 제외돼 있어요. OPS → 동선 기록 → 이전 구역 연결에서 ' +
            W.left +
            '곳을 연결하면 함께 표시돼요.'
          : '이전 기록 ' + W.old + '팀이 들어 있어요. 이전 구역이 지금 여러 곳이면 균등하게 나눠 계산해요.') +
    '</p>'
  );
}
function body(W) {
  if (!W.n) {
    var l = walkLast();
    return (
      '<p class="muted stempty">이 기간에는 동선 기록이 없어요.' +
      (l ? '<br>마지막 기록은 ' + md(l) + '이에요.' : '<br>OPS → 동선 기록에서 남겨요.') +
      '</p>'
    );
  }
  return (
    '<div class="btiles">' +
    tile(
      '관찰',
      W.n,
      '팀',
      sm('고객 ' + W.ppl + '명 이상' + (W.lost ? ' · 추적 중단 ' + W.lost + '팀 제외' : '')),
      'main',
    ) +
    tile('체류 시간', dur(W.ms), '', sm('입장부터 퇴장까지 중앙값')) +
    tile('2층 방문', pct(W.up, 0), '', sm(W.n + '팀 중 ' + W.fl['2F'] + '팀')) +
    tile(
      '미구매 퇴장',
      pct(W.empty, 0),
      '',
      sm(W.buy + W.none ? W.buy + W.none + '팀 중 ' + W.none + '팀' : '아직 기록이 없어요'),
    ) +
    '</div>' +
    (W.n < WMIN
      ? '<p class="small muted">아직 ' +
        W.n +
        '팀이므로 참고용으로 활용해 주세요. ' +
        WMIN +
        '팀이 넘으면 비교에 활용할 수 있어요.</p>'
      : '') +
    zones(W, '1F', '1층 구역') +
    zones(W, '2F', '2층 구역') +
    card(
      '주요 이동 경로',
      '두 팀 이상',
      '<div class="wkpaths">' +
        hbars(
          W.paths.slice(0, 10).map((e) => ({
            n: (e.a ? spot(e.a, e.b) : '입장') + ' → ' + spot(e.b, e.a),
            v: e.n,
            lab: e.n + '팀',
            sub: pct(e.n / W.n, 0),
          })),
          { empty: '아직 두 팀 이상 겹치는 경로이 없어요.' },
        ) +
        '</div>',
    )
  );
}
/* 층이 바뀌는 길이면 층도 */
function spot(x, o) {
  return (o && o.fl !== x.fl ? x.fl + ' ' : '') + x.n;
}
function zones(W, f, t) {
  if (!W.fl[f]) return card(t, '', '<p class="muted small">이 기간에 2층에 간 팀이 없어요.</p>');
  var L = W.zs.filter((z) => z.fl === f),
    zero = L.filter((z) => !z.t && !z.ob && z.N);
  return card(
    t,
    (f === '2F' ? '2층에 간 ' : '') + W.fl[f] + '팀 중 체류율 · 체류 시간 중앙값',
    hbars(
      L.filter((z) => z.t).map((z) => ({
        n: z.n + (z.gone ? ' (지금 없음)' : ''),
        v: z.r,
        lab: pct(z.r, 0),
        sub:
          (z.N !== W.fl[f] && !z.gone ? z.N + '팀 중 ' : '') +
          Math.round(z.t) +
          '팀 · ' +
          dur(z.ms) +
          (z.sp > 1 ? ' · 나눠 계산' : ''),
      })),
      { empty: '체류한 구역이 없어요.' },
    ) +
      (zero.length
        ? '<p class="small muted">체류한 팀이 없는 구역: ' + esc(zero.map((z) => z.n).join(', ')) + '</p>'
        : ''),
  );
}
