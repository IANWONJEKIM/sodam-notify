/* 관리 → 데이터 연동 → 🟦 토스플레이스 API (매출) · 관리자만 (원제님 2026-12-05)
   매장별(상회·이츠) 상태 · 처음 가져오기(이어서 자동) · 최근 14일 시트 vs API 비교 · 상회 BOARD 를 API 로 바꾸기
   키는 서버 Secret Manager 에만 있어요 (화면에서 넣지 않아요) */
import { fns } from './firebase.js';
import { esc, toast, hm, dayLabel } from './util.js';
import { S } from './state.js';
import { render } from './ui/render.js';

var STORES = [
  ['sang', '소담상회'],
  ['eats', '소담이츠'],
];
var loading = false;
function rerender() {
  if (S.tab === 'admin' || (S.view && S.view.k === 'admin')) render();
}
function load() {
  if (loading) return;
  loading = true;
  fns
    .httpsCallable('tossInfoGet')()
    .then(
      function (r) {
        loading = false;
        S.toss = r.data || {};
        rerender();
      },
      function (e) {
        loading = false;
        S.toss = { err: e.message || '불러오지 못했어요' };
        rerender();
      },
    );
}
function won(n) {
  return Number(n || 0).toLocaleString('ko-KR');
}
function when(t) {
  return t ? dayLabel(t) + ' ' + hm(t) : '';
}
function storeRow(k, name, st) {
  var x = (st || {})[k] || {},
    bf = x.bf,
    busy = S.tossBusy === k,
    from = (S.tossFrom || {})[k] || (bf && bf.from) || '2026-10-01';
  var line;
  if (busy) line = '<span class="muted">가져오는 중… ' + won((bf && bf.n) || 0) + '건</span>';
  else if (x.err) line = '<span class="bad">⚠ ' + esc(x.err) + '</span>';
  else if (!bf) line = '<span class="muted">처음 가져오기 전이에요</span>';
  else if (!bf.done) line = '<span class="muted">가져오다 멈췄어요 · ' + won(bf.n) + '건 · 이어서 눌러 주세요</span>';
  else
    line =
      '<span class="ok">✓ ' +
      esc(bf.from) +
      '부터 ' +
      won(bf.n) +
      '건</span>' +
      (x.syncAt ? ' · <span class="muted">맞춰 본 시각 ' + esc(when(x.syncAt)) + '</span>' : '') +
      (x.hookAt ? ' · <span class="muted">웹훅 ' + esc(when(x.hookAt)) + '</span>' : '');
  return (
    '<div class="connrow"><div class="connhd"><b>' +
    esc(name) +
    '</b></div><div class="connst small">' +
    line +
    '</div><div class="connin"><input class="inp tossfrom" type="date" id="tf-' +
    k +
    '" value="' +
    esc(from) +
    '"' +
    (busy ? ' disabled' : '') +
    '><button class="btn sm" data-act="tossbf" data-v="' +
    k +
    '"' +
    (busy ? ' disabled' : '') +
    '>' +
    (bf && !bf.done ? '이어서 가져오기' : bf ? '다시 가져오기' : '처음 가져오기') +
    '</button></div></div>'
  );
}
function cmpHTML(days) {
  var h = '<div class="tosscmp"><div class="tc th"><span>날짜</span><span>소담상회</span><span>소담이츠</span></div>';
  days
    .slice()
    .reverse()
    .forEach(function (r) {
      var p = r.d.split('-'),
        a = r.sang,
        e = r.eats;
      h +=
        '<div class="tc"><span>' +
        +p[1] +
        '/' +
        +p[2] +
        '</span><span>' +
        (a ? won(a.s) + '<i> · ' + a.o + '건</i>' : '<i>—</i>') +
        '</span><span>' +
        (e ? won(e.s) + '<i> · ' + e.o + '건</i>' : '<i>—</i>') +
        '</span></div>';
    });
  return h + '</div>';
}
export function tossHTML() {
  if (!S.toss && !loading) load();
  var t = S.toss || {},
    st = t.stores || {};
  var h =
    '<div class="card conncard" id="tossadm"><h3>토스플레이스 API <span class="small muted">매출 · 웹훅 + 5분마다 맞춰 보기</span>' +
    '<button class="btn sm ghost" data-act="tossre" style="margin-left:auto">새로 보기</button></h3>';
  if (t.err) h += '<p class="small bad">⚠ ' + esc(t.err) + '</p>';
  if (!S.toss) return h + '<p class="small muted">불러오는 중…</p></div>';
  STORES.forEach(function (s) {
    h += storeRow(s[0], s[1], st);
  });
  h +=
    '<div class="connrow"><div class="connhd"><b>최근 14일 매출</b><span class="small muted">매출 · 구매 건수 (취소·내부출고·0원 뺌)</span></div>' +
    cmpHTML(t.days || []) +
    '</div>';
  return h + '</div>';
}
/* 처음 가져오기: 한 번에 7분까지 · 남으면 자동으로 이어서 */
function runBf(k, from) {
  S.tossBusy = k;
  rerender();
  fns
    .httpsCallable('tossAct', { timeout: 560000 })({ act: 'backfill', store: k, from: from })
    .then(
      function (r) {
        var bf = r.data || {};
        S.toss = S.toss || {};
        S.toss.stores = S.toss.stores || {};
        S.toss.stores[k] = Object.assign({}, S.toss.stores[k], { bf: bf, err: '' });
        if (!bf.done) return runBf(k, from);
        S.tossBusy = null;
        toast('가져왔어요 · ' + won(bf.n) + '건');
        load();
      },
      function (e) {
        S.tossBusy = null;
        toast(e.message || '가져오지 못했어요');
        load();
      },
    );
}
export function tossActs(a, b, id, v) {
  if (a === 'tossre') {
    load();
    return true;
  }
  if (a === 'tossbf') {
    if (S.tossBusy) return true;
    var inp = document.getElementById('tf-' + v),
      from = inp ? inp.value : '';
    if (!/^\d{4}-\d\d-\d\d$/.test(from)) {
      toast('날짜를 골라 주세요');
      return true;
    }
    S.tossFrom = S.tossFrom || {};
    S.tossFrom[v] = from;
    runBf(v, from);
    return true;
  }
  return false;
}
