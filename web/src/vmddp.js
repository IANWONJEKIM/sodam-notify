/* 🪧 DP 기록 양식 — 위치 기준 (원제님 2026-12-28 '브랜드 기준이 아닌 위치 기준으로')
   위치(블록)를 고르면 지금 놓인 브랜드가 나오고 → 뺄 브랜드 · 새로 넣을 브랜드를 고름. 같은 브랜드의 다른 위치는 그대로(브랜드는 여러 군데에 나뉘어 있을 수 있어요).
   데이터 dplog v4 (모양·계산 = functions/vmdrules.js dpEvents) + 배치 vmd/place 를 한 번에(vmdmaprules.dpPlace)
   사진·이유·저장 버튼과 예전 기록(v1~v3)은 vmd.js — 그쪽 도우미는 dpForm(f, ctx) 로 받아요
   양식 f {loc: true, id, date, fl, fx, bl[블록 id], out{브랜드: {t: null(여기서만 뺌)|{fl, fx, bl}, gone 일부만 골랐지만 나머지도 여기 없음}}, ins[{b, fr[블록 id]}], it{브랜드: [상품]}(없으면 전체), ch·at0(저장한 기록을 열었을 때)} */
import { held, hold } from './once.js';
import { onActs } from './acts.js';
import { dpTxt, dpSum } from '../../functions/vmdrules.js';
import * as P from '../../functions/vmdmaprules.js';
import { S } from './state.js';
import { esc, toast, errMsg, today, dk } from './util.js';
import { dref, dcol } from './store.js';
import { db } from './firebase.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { mapData } from './vmdmap.js';

var F = null,
  CTX = null;
var OPEN = {} /* 상품 고르기를 펼친 브랜드 */,
  JUST = '';
function just(k) {
  JUST = k;
  setTimeout(function () {
    if (JUST === k) JUST = '';
  }, 400);
}
function anim(k) {
  return JUST === k ? ' in' : '';
}

/* ── 양식 만들기 ── */
function newLoc(o) {
  return Object.assign(
    { loc: true, date: today(), fl: '1F', fx: '', bl: [], out: {}, ins: [], it: {}, rs: [], bf: [], af: [], bq: '' },
    o || {},
  );
}
/* 저장한 기록 → 양식 (위치·브랜드는 못 바꾸고 날짜·상품·이유·사진·메모만) */
function editLoc(l) {
  var it = {};
  (l.ch || []).forEach((c) => (it[c.b] = c.items || []));
  return Object.assign(JSON.parse(JSON.stringify(l)), { loc: true, at0: l.loc, it: it });
}
/* 그 구역·블록부터 고른 채로 */
function atBlock(id, o) {
  var x = P.findBl(mapData().map, id);
  return x ? newLoc(Object.assign({ fl: x.fl, fx: x.fx.id, bl: [id] }, o)) : newLoc(o);
}
/* 진열 제안에서: b 를 to 구역으로 (to 가 없으면 지금 있는 곳 from 에서 옮길 곳을 고르게) */
function moveLoc(b, to, from) {
  var D = mapData(),
    ids = P.brandIds(D.map, D.place, b).show,
    inFx = (fx) => ids.filter((id) => P.findBl(D.map, id).fx.id === fx),
    q = to && P.findFx(D.map, to),
    src = from && inFx(from).length ? inFx(from) : [],
    fxs = {};
  ids.forEach((id) => (fxs[P.findBl(D.map, id).fx.id] = 1));
  if (!src.length && Object.keys(fxs).length === 1) src = ids;
  if (q) return newLoc({ fl: q.fl, fx: q.fx.id, ins: [{ b: b, fr: src }] });
  if (!src.length) return newLoc();
  var o = {};
  o[b] = { t: { fl: P.findBl(D.map, src[0]).fl, fx: '', bl: [] } };
  var x = P.findBl(D.map, src[0]);
  return newLoc({ fl: x.fl, fx: x.fx.id, bl: src, out: o });
}
/* 새로 넣은 브랜드 더하기 */
function addIn(f, b, items) {
  if (f.ins.some((x) => x.b === b)) return;
  f.ins.push({ b: b, fr: [] });
  if (items && items.length) f.it[b] = items;
  f.bq = '';
}

/* ── 지금 배치 ── */
/* 고른 블록에 지금 있는 브랜드 (이름 순) */
function hereOf(f) {
  var bb = P.byBlock(mapData().place),
    o = {};
  f.bl.forEach((id) => (bb[id] || []).forEach((b) => (o[b] = 1)));
  return Object.keys(o).sort((a, b) => a.localeCompare(b, 'ko'));
}
/* 고른 블록 말고 그 브랜드가 있는 진열 블록 */
function elseOf(f, b) {
  var D = mapData();
  return P.brandIds(D.map, D.place, b)
    .show.filter((id) => f.bl.indexOf(id) < 0)
    .map((id) => P.findBl(D.map, id));
}
function lbOf(x) {
  return x.fl + ' ' + P.blLabel(x.fx, x.bl);
}
function itemsOf(f, b) {
  return f.it[b] || CTX.items(b);
}
/* 일부 상품만 뺐으면 나머지는 여기 남아 있어요 → 지도에서도 브랜드를 빼지 않음 ('여기 없음'을 고르면 뺌) */
function restOf(f, b) {
  var cur = itemsOf(f, b);
  return CTX.items(b).filter((x) => !cur.some((y) => y.n === x.n)).length;
}
function remOf(f, b) {
  var o = f.out[b];
  return !!(o && !o.gone && restOf(f, b));
}
/* 처음 모습 사진 = 그 위치 마지막 기록의 변경 후 사진 */
function autoPh(f) {
  if (f.id || ((f.bf || []).length && !f.bfAuto)) return;
  f.bf = [];
  f.bfAuto = '';
  if (!f.bl.length) return;
  var l = CTX.logsAt(f.bl).filter((x) => (x.af || []).length)[0];
  if (!l) return;
  f.bf = l.af.slice(0, CTX.maxph);
  f.bfAuto = l.date;
}

/* ── 그리기 ── */
/* 층 → 구역 → 블록. k = '' 이 기록의 위치 | 브랜드(옮겨 간 위치) · skip = 못 고르는 블록 */
function picker(t, k, skip) {
  var m = mapData().map,
    cur = t.fx && P.findFx(m, t.fx),
    chip = (act, v, on, s) =>
      '<button class="chip" data-act="' +
      act +
      '" data-v="' +
      esc(v + '|' + k) +
      '" aria-pressed="' +
      !!on +
      '">' +
      s +
      '</button>',
    h =
      '<div class="ochs">' +
      P.FLOORS.map((fl) => chip('vdfl', fl, t.fl === fl, fl)).join('') +
      '</div><div class="ochs vtfx">' +
      (P.allFx(m)
        .filter((q) => q.fl === t.fl)
        .sort((a, b) => P.byNo(a.fx.no, b.fx.no))
        .map((q) => chip('vdfx', q.fx.id, t.fx === q.fx.id, esc(P.fxName(q.fx))))
        .join('') || '<span class="small muted">이 층에는 구역이 없어요.</span>') +
      '</div>';
  if (!cur) return h;
  var bs = '';
  cur.fx.faces.forEach(function (fc) {
    fc.bl
      .filter((b) => b.t !== 'st' && (skip || []).indexOf(b.id) < 0)
      .sort((a, b) => P.byNo(a.no, b.no))
      .forEach(function (b) {
        var hh = P.heightOf(fc, b),
          sub = [b.t === 'led' ? 'LED' : '', hh ? P.HT[hh] : ''].filter(Boolean).join(' · ');
        bs += chip(
          'vdbl',
          b.id,
          t.bl.indexOf(b.id) >= 0,
          esc(P.blLabel(cur.fx, b)) + (sub ? '<small>' + sub + '</small>' : ''),
        );
      });
  });
  return (
    h +
    (bs
      ? '<p class="lbl" style="margin:8px 0 0">블록 선택 · ' + t.bl.length + '개</p><div class="vtbl">' + bs + '</div>'
      : '<p class="small muted" style="margin:0">선택할 수 있는 진열 블록이 없어요.</p>')
  );
}
/* 상품: 처음엔 전체 (일부만 옮겼을 때 펼쳐서 고름) */
function itemsHTML(f, b) {
  var all = CTX.items(b),
    cur = itemsOf(f, b),
    on = {};
  cur.forEach((x) => (on[x.n] = 1));
  var L = all.concat(cur.filter((x) => !all.some((y) => y.n === x.n)));
  if (!L.length) return '';
  return (
    '<button class="btn sm ghost vdit" data-act="vditop" data-v="' +
    esc(b) +
    '" aria-expanded="' +
    !!OPEN[b] +
    '">상품 ' +
    (cur.length === L.length ? '전체 ' + L.length : cur.length + '/' + L.length) +
    '개<span class="vpch">' +
    ic('chev') +
    '</span></button>' +
    (OPEN[b]
      ? '<div class="vpsub' +
        anim('it|' + b) +
        '"><div class="vits"><button class="chip" data-act="vdita" data-v="' +
        esc(b) +
        '">' +
        (cur.length === L.length ? '모두 해제' : '모두 선택') +
        '</button>' +
        L.map(
          (x, i) =>
            '<button class="chip" data-act="vdit" data-v="' +
            esc(i + '|' + b) +
            '" aria-pressed="' +
            !!on[x.n] +
            '">' +
            esc(x.n) +
            '</button>',
        ).join('') +
        '</div></div>'
      : '')
  );
}
function outRow(f, b) {
  var o = f.out[b],
    el = elseOf(f, b),
    rest = o ? restOf(f, b) : 0,
    rem = remOf(f, b),
    gone = (v, on, s) =>
      '<button class="chip" data-act="vdgone" data-v="' +
      esc(v + '|' + b) +
      '" aria-pressed="' +
      on +
      '">' +
      s +
      '</button>';
  return (
    '<div class="vdr' +
    (o && !rem ? ' off' : '') +
    '"><div class="vdh"><b>' +
    esc(b) +
    '</b><small class="muted">' +
    (el.length ? esc(el.map(lbOf).join(', ')) + '에도 있어요' : '') +
    '</small><button class="chip" data-act="vdout" data-v="' +
    esc(b) +
    '" aria-pressed="' +
    !!o +
    '">' +
    (o ? (rem ? '일부 제외' : '제외됨') : '제외') +
    '</button></div>' +
    (o
      ? '<div class="vpsub' +
        anim('o|' + b) +
        '"><div class="ochs"><button class="chip" data-act="vdmv" data-v="' +
        esc('0|' + b) +
        '" aria-pressed="' +
        !o.t +
        '">이 위치에서만 제외</button><button class="chip" data-act="vdmv" data-v="' +
        esc('1|' + b) +
        '" aria-pressed="' +
        !!o.t +
        '">다른 위치로 이동</button></div>' +
        (o.t
          ? picker(o.t, b, f.bl)
          : '<p class="small muted" style="margin:0">' +
            (rem
              ? '선택한 상품만 제외돼요.'
              : el.length
                ? esc(el.map(lbOf).join(', ')) + '의 진열은 그대로예요.'
                : '다른 위치가 없어서 매장 진열에서 모두 제외돼요.') +
            '</p>') +
        itemsHTML(f, b) +
        (rest
          ? '<p class="lbl" style="margin:0">나머지 상품 ' +
            rest +
            '개</p><div class="ochs">' +
            gone('0', rem, '여기 남아 있음') +
            gone('1', !rem, '여기 없음') +
            '</div>'
          : '') +
        CTX.keep(b) +
        '</div>'
      : '') +
    '</div>'
  );
}
function inRow(f, x, here) {
  var el = elseOf(f, x.b),
    dup = here.indexOf(x.b) >= 0;
  return (
    '<div class="vdr on"><div class="vdh"><b>' +
    esc(x.b) +
    '</b><small class="muted">' +
    (dup ? '이미 있는 브랜드예요 · 진열 정리로 기록해요' : '') +
    '</small><button class="ib" data-act="vdinx" data-v="' +
    esc(x.b) +
    '" aria-label="' +
    esc(x.b) +
    ' 삭제">' +
    ic('x') +
    '</button></div>' +
    (!dup && el.length
      ? '<p class="small muted" style="margin:0">다른 위치에도 있어요. 진열을 모두 종료한 위치가 있으면 선택해 주세요. 그대로 있으면 선택하지 않아도 돼요.</p><div class="vtbl">' +
        el
          .map(
            (y) =>
              '<button class="chip" data-act="vdfr" data-v="' +
              esc(y.bl.id + '|' + x.b) +
              '" aria-pressed="' +
              (x.fr.indexOf(y.bl.id) >= 0) +
              '">' +
              esc(lbOf(y)) +
              '</button>',
          )
          .join('') +
        '</div>'
      : '') +
    itemsHTML(f, x.b) +
    (dup ? '' : CTX.keep(x.b)) +
    '</div>'
  );
}
function step(n, title, body) {
  return '<div class="vstep"><b>' + n + '</b><div><p class="lbl">' + title + '</p>' + body + '</div></div>';
}
function dpForm(f, ctx) {
  F = f;
  CTX = ctx;
  var h =
    '<div class="row"><button class="btn sm ghost" data-act="vfclose">' +
    ic('back') +
    ' 돌아가기</button></div><div class="ocard rform"><label class="fld">변경 날짜<input class="inp" type="date" id="vf-date" max="' +
    today() +
    '" value="' +
    esc(f.date || today()) +
    '"></label>';
  if (f.id) {
    h +=
      step(1, '위치', '<p class="small vfrom">' + esc(ctx.snapTxt(f.at0)) + '</p>') +
      step(
        2,
        '브랜드',
        f.ch
          .map(
            (c) =>
              '<div class="vdr"><div class="vdh"><b>' +
              esc(c.b) +
              '</b><small class="muted">' +
              esc(dpTxt(Object.assign({}, c, { loc: f.at0 }))) +
              '</small></div>' +
              itemsHTML(f, c.b) +
              '</div>',
          )
          .join('') +
          '<p class="small muted" style="margin:0">위치와 브랜드는 저장한 뒤 변경할 수 없어요. 잘못 입력했으면 삭제하고 다시 기록해 주세요. ' +
          (canUndo(f)
            ? '오늘 등록한 기록이므로 삭제하면 지도의 배치도 기록 전으로 돌아가요.'
            : '삭제해도 지도의 배치는 그대로예요.') +
          '</p>',
      );
  } else {
    if (f.fx && !P.findFx(mapData().map, f.fx)) ((f.fx = ''), (f.bl = []));
    autoPh(f);
    var here = hereOf(f),
      add = f.ins.map((x) => inRow(f, x, here)).join('');
    h +=
      step(1, '진열 변경 위치', picker(f, '')) +
      step(
        2,
        '브랜드',
        (f.bl.length
          ? here.length
            ? '<p class="small muted" style="margin:0">현재 진열 중인 브랜드 · 제외한 브랜드를 선택해 주세요</p>' +
              here.map((b) => outRow(f, b)).join('')
            : '<p class="small muted" style="margin:0">지금 이 위치에 등록된 브랜드가 없어요.</p>'
          : '<p class="small muted" style="margin:0">위치를 선택하면 현재 진열 중인 브랜드가 표시돼요.</p>') +
          '<p class="lbl" style="margin:6px 0 0">추가한 브랜드' +
          (f.ins.length ? ' · ' + f.ins.length : '') +
          '</p>' +
          add +
          '<input class="inp" id="vf-bq" type="search" autocomplete="off" placeholder="추가할 브랜드 검색" value="' +
          esc(f.bq || '') +
          '"><div id="vf-bres">' +
          (f.bq ? ctx.brandRes(f.bq) : '') +
          '</div>',
      );
  }
  h += ctx.rs(f, 3) + ctx.ph(f, 4);
  if (f.reqId && !f.id)
    h +=
      '<label class="rchk small"><input type="checkbox" id="vf-rqd"' +
      (f.reqKeep ? '' : ' checked') +
      '> DP 요청 완료 처리 <span class="muted">(다른 위치에 더 진열하면 해제)</span></label>';
  return h + ctx.foot(f) + '</div>';
}

/* ── 삭제 ── 오늘 남긴 기록은 잘못 적은 것으로 보고 배치도 되돌림 (지난 기록은 실제로 있었던 일이라 배치는 그대로) */
function canUndo(f) {
  return !!f.at && dk(new Date(f.at)) === today() && !!P.dpUndo(mapData().place, f.ch);
}
function delLoc(f) {
  var ref = dcol('dplog').doc(f.id),
    pr = dref('vmd/place'),
    rq = f.reqId && dcol('dpreq').doc(f.reqId),
    now = canUndo(f);
  return db.runTransaction(function (tr) {
    return Promise.all([tr.get(pr), rq ? tr.get(rq) : null]).then(function (ds) {
      var M = now ? P.dpUndo(ds[0].data(), f.ch) : null,
        r = ds[1] && ds[1].data();
      if (now && !M) stop('다른 직원이 방금 배치를 변경했어요. 다시 확인해 주세요');
      tr.delete(ref);
      if (M) tr.set(pr, { m: M, by: S.u.uid, at: Date.now() });
      /* 이 기록으로 끝낸 DP 요청은 다시 진열 대기로 */
      if (M && r && r.st === 'done' && r.dpId === f.id) tr.update(rq, { st: 'open', dpId: '', doneBy: '', doneAt: 0 });
      return M ? '삭제했어요 · 지도 배치도 되돌렸어요' : '삭제했어요';
    });
  });
}

/* ── 저장 ── */
function stop(msg) {
  var e = new Error(msg);
  e.vg = 1;
  throw e;
}
function saveLoc(btn) {
  var f = F,
    t = Date.now(),
    o = {
      v: 4,
      date: f.date || today(),
      rs: f.rs || [],
      why: String(f.why || '').slice(0, 500),
      result: String(f.result || '').slice(0, 600),
      bf: f.bf || [],
      af: f.af || [],
      updatedAt: t,
    };
  if (o.date > today()) return toast('변경 날짜는 오늘까지만 선택할 수 있어요');
  if (f.id) {
    o.ch = f.ch.map((c) => Object.assign({}, c, { items: itemsOf(f, c.b) }));
    if (held('dplog')) return;
    btn.disabled = true;
    return done(hold('dplog', dcol('dplog').doc(f.id).update(o)), btn, 'DP 기록을 저장했어요');
  }
  if (!f.bl.length) return toast('진열을 변경한 블록을 선택해 주세요');
  var here = hereOf(f),
    ch = here
      .filter((b) => f.out[b])
      .map((b) => ({
        b: b,
        k: 'out',
        to: f.out[b].t ? f.out[b].t.bl.filter((id) => f.bl.indexOf(id) < 0) : null,
        rem: remOf(f, b),
      }));
  var no = ch.filter((c) => c.to && !c.to.length)[0];
  if (no) return toast(no.b + '의 이동한 위치를 선택해 주세요');
  f.ins.forEach(function (x) {
    if (ch.some((c) => c.b === x.b)) return;
    ch.push(
      here.indexOf(x.b) >= 0
        ? { b: x.b, k: 'stay' }
        : { b: x.b, k: 'in', fr: x.fr.filter((id) => f.bl.indexOf(id) < 0) },
    );
  });
  var both = f.ins.filter((x) => f.out[x.b] && here.indexOf(x.b) >= 0)[0];
  if (both) return toast(both.b + '이(가) 제외한 브랜드와 추가한 브랜드에 모두 있어요');
  var none = ch.filter((c) => !itemsOf(f, c.b).length && CTX.items(c.b).length)[0];
  if (none) return toast(none.b + '의 상품을 하나 이상 선택해 주세요');
  if (!ch.length) {
    /* 브랜드는 그대로 두고 진열만 손본 기록 */
    if (!here.length) return toast('추가한 브랜드를 선택해 주세요');
    if (!o.rs.length && !o.why && !o.af.length) return toast('변경된 브랜드가 없으면 변경 이유나 사진을 남겨 주세요');
    ch = here.map((b) => ({ b: b, k: 'stay' }));
  }
  var chg = ch.some((c) => c.k === 'in' || (c.k === 'out' && !(c.rem && !c.to)));
  var ref = dcol('dplog').doc(),
    pr = dref('vmd/place'),
    rq = f.reqId && !f.reqKeep;
  Object.assign(o, { reqId: f.reqId || '', by: S.u.uid, at: t });
  if (held('dplog')) return;
  btn.disabled = true;
  done(
    hold(
      'dplog',
      db.runTransaction(function (tr) {
        return Promise.all([tr.get(dref('vmd/map')), tr.get(pr)]).then(function (ds) {
          var m = P.normMap(ds[0].data()),
            pl = ds[1].data() || { m: {} },
            bb = P.byBlock(pl),
            all = (ids) => ids.every((id) => P.findBl(m, id)),
            on = (b) => f.bl.some((id) => (bb[id] || []).indexOf(b) >= 0);
          if (!all(f.bl) || !ch.every((c) => all(c.to || []) && all(c.fr || [])))
            stop('선택한 블록이 지도에서 없어졌어요. 다시 선택해 주세요');
          /* 그사이 다른 사람이 배치를 바꿨으면 멈춤 */
          var moved = ch.filter((c) => on(c.b) !== (c.k !== 'in'))[0];
          if (moved) stop('다른 직원이 방금 ' + moved.b + ' 배치를 변경했어요. 위치를 다시 확인해 주세요');
          var M = P.dpPlace(pl, f.bl, ch),
            show = P.placeIndex(m, { m: M }).show,
            snap = (ids) => (ids && ids.length ? P.snapOf(m, ids) : null);
          o.loc = P.snapOf(m, f.bl);
          o.ch = ch.map((c) => ({
            b: c.b,
            k: c.k,
            rem: !!c.rem,
            p0: (pl.m || {})[c.b] || [],
            p1: M[c.b] || [],
            items: itemsOf(f, c.b),
            fr: snap(c.fr),
            to: snap(c.to),
            pl: Object.keys(show[c.b] || {}).map((id) => ({
              fx: id,
              fl: show[c.b][id].fl,
              name: show[c.b][id].name,
            })),
          }));
          tr.set(ref, o);
          if (chg) tr.set(pr, { m: M, by: S.u.uid, at: t });
          if (rq) tr.update(dcol('dpreq').doc(f.reqId), { st: 'done', doneBy: S.u.uid, doneAt: t, dpId: ref.id });
        });
      }),
    ),
    btn,
    chg ? 'DP 기록을 저장했어요 · 매장 지도 배치도 변경했어요' : 'DP 기록을 저장했어요',
  );
}
function done(p, btn, msg) {
  p.then(
    function () {
      OPEN = {};
      CTX.done();
      toast(msg);
      render();
    },
    function (e) {
      btn.disabled = false;
      toast(e && e.vg ? e.message : '저장하지 못했어요 · ' + errMsg(e));
    },
  );
}

/* 매장 지도 블록 상세: 이 위치의 지난 기록 — 다른 위치를 바꾸면서 여기로 오거나 여기서 나간 브랜드도 */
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

/* ── 클릭 ── */
function toggle(L, v) {
  var i = L.indexOf(v);
  if (i >= 0) L.splice(i, 1);
  else L.push(v);
}
function dpActs(a, b, id, v) {
  if (!/^vd(fl|fx|bl|out|mv|gone|inx|fr|it|ita|itop)$/.test(a) || !F || !CTX) return false;
  CTX.keepF();
  var i = String(v).indexOf('|'),
    x = v.slice(0, i),
    k = v.slice(i + 1); /* 'n|브랜드' (브랜드 이름에 | 가 있어도) */
  if (a === 'vdfl' || a === 'vdfx' || a === 'vdbl') {
    var t = k ? (F.out[k] || {}).t : F;
    if (!t) return true;
    if (a === 'vdfl') {
      if (t.fl !== x) ((t.fx = ''), (t.bl = []));
      t.fl = x;
    } else if (a === 'vdfx') {
      t.bl = [];
      t.fx = t.fx === x ? '' : x;
    } else toggle(t.bl, x);
    /* 위치가 바뀌면 거기 없는 브랜드의 '빼기'는 지움 */
    if (!k) {
      var here = hereOf(F);
      Object.keys(F.out).forEach((q) => here.indexOf(q) < 0 && delete F.out[q]);
    }
  } else if (a === 'vdout') {
    if (F.out[v]) delete F.out[v];
    else ((F.out[v] = { t: null }), just('o|' + v));
  } else if (a === 'vdmv') F.out[k] = { t: x === '1' ? { fl: F.fl, fx: '', bl: [] } : null };
  else if (a === 'vdgone') {
    if (F.out[k]) F.out[k].gone = x === '1';
  } else if (a === 'vdinx') {
    F.ins = F.ins.filter((q) => q.b !== v);
    delete F.it[v];
  } else if (a === 'vdfr') {
    var r = F.ins.filter((q) => q.b === k)[0];
    if (r) toggle(r.fr, x);
  } else if (a === 'vditop') {
    OPEN[v] = !OPEN[v];
    just('it|' + v);
  } else {
    var nm = a === 'vdita' ? v : k,
      all = CTX.items(nm),
      cur = itemsOf(F, nm).slice(),
      L = all.concat(cur.filter((q) => !all.some((y) => y.n === q.n)));
    if (a === 'vdita') F.it[nm] = cur.length === L.length ? [] : L;
    else {
      var it = L[+x],
        at = it ? cur.findIndex((q) => q.n === it.n) : -1;
      if (at >= 0) cur.splice(at, 1);
      else if (it) cur.push(it);
      F.it[nm] = cur;
    }
  }
  render();
  return true;
}
onActs('vmddp', 81, dpActs);
export { newLoc, editLoc, atBlock, moveLoc, addIn, dpForm, saveLoc, delLoc, atLoc, blockLogs, blockTxt };
