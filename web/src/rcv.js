/* 🚚 STOCK 3단계 · 입고 (2026-12-01) — 예전 워크툴의 입고·검수 / 작업 / 이슈·로스를 한 탭에
   흐름: 발주서(po) 검수 → (이슈·부족 없으면) 작업 → DP 요청·적재 완료 → 입고 완료
                    → (이슈·부족 있으면) 이슈 탭 '업체 확인' → 추가 입고(n차 발주서) 또는 입고 완료(완료 대기 → 확인)
   - po {st open|checking|issue|wait|done, lines[{id,n,b,o,m,e,p,q,got,st ''|ok|issue,iid,note,img,smpRes,x}],
         chkBy/At, doneBy/At, decision more|final, decMemo, decBy, decAt, moreId, parent, root, round,
         tasks{reg|pos|bc|pop|dp: {by, at, mode req|stock|eats, reqId}} · 소담이츠는 tasks{pay|dlv|dp}}
   - iss/{id} {poId, poTitle, li, n, b, o, m, date, ordQ, gotQ, types[], note, ph[{u,p}], st open|done, res, by, at, doneBy, doneAt}
   - loss/{id} {type, lines[{id,n,b,br,q}], n, q(합계), date, why, ph[{u,p}], by, at} · 한 건에 상품 여러 개(원제님 2026-12-24, 최대 50) — 상품은 늘 opsrules.js lossLines 로 읽어요(예전 한 개 기록 pid·n·b·q 도 같은 모양으로)
       + 처리 단계(원제님 2026-12-17, 목록 카드 버튼 · 직원 누구나):
       vc{by,at} 업체 소통 완료 · how '폐기'|'반송' + howBy·howAt · ded·dedBy·dedAt POS 출고 처리 완료 · fin{by,at} 처리 완료 · cm[{id,u,t,at}] 댓글(원제님 2026-12-21, 한 건마다 쌓임 · 300자 · 100개까지 · 지우기는 쓴 사람) · memo(예전 메모, 댓글 맨 위에 보여요)
       예전 기록: how '업체 반송' = 반송 · type 이 '업체 반송'·'폐기' 면 처리 방법으로 · ok(승인자)·done(처리 완료)는 화면에서 안 씀(done 이면 끝난 것으로)
   - dpreq/{id} {poId, title, vendor, ch, rcvAt, lines[{n,o,b,m,q}], memo, st open|done, by, at} (VMD 단계에서 이어 받아요)
   - 사진: Storage stock/{iss|loss}/{uid}/{파일}.jpg (직원 읽기) */
import { held, hold } from './once.js';
import { listen, unlistenAll } from './listen.js';
import { S } from './state.js';
import { toast, today, n0 } from './util.js';
import { dcol } from './store.js';
import { db, FV, stor } from './firebase.js';
import { render } from './redraw.js';
import { poAll, poDel } from './order.js';
import { lossLines } from '../../functions/opsrules.js';
import { invItems } from './invdb.js';
import {
  ETASKS,
  isEats,
  howOf,
  R,
  tdone,
  pos,
  openIss,
  chkPO,
  waitPO,
  issPO,
  workPO,
  find,
  canDel,
  cur,
  fail,
  decLines,
  pickRes,
} from './rcvcore.js';
import { chkHTML, workHTML, doneHTML, detailHTML, saveT, dirty, save } from './rcvdet.js';
import { formHTML, lsAdd, keepF, pickPhotos, saveForm } from './rcvform.js';
import { issHTML, CM_ALL, cmAdd, cmDel, lossHTML } from './rcviss.js';
var ON = false;
function noop() {}
/* 받은 수량을 적는 중이면 다시 그리기를 미뤄요 (휴대폰 키보드가 닫히지 않게) · 칸을 벗어나면 그때 */
var later = false;
function soon() {
  if (S.tab !== 'stock') return;
  var a = document.activeElement;
  if (a && a.hasAttribute && (a.hasAttribute('data-rgot') || a.hasAttribute('data-rmq'))) {
    later = true;
    return;
  }
  render();
}
document.addEventListener('focusout', function (ev) {
  var t = ev.target;
  if (!later || !t || !t.hasAttribute || !(t.hasAttribute('data-rgot') || t.hasAttribute('data-rmq'))) return;
  later = false;
  setTimeout(soon, 0);
});

/* ── 데이터 ── */
function startRcv(UN) {
  if (ON) return;
  ON = true;
  UN.push(function () {
    unlistenAll('rcv:');
    ON = false;
    R.iss = R.loss = R.dpr = null;
  });
  var watch = function (c, key, n) {
    listen(
      'rcv:' + c,
      dcol(c).orderBy('at', 'desc').limit(n),
      function (s) {
        R[key] = s.docs.map(function (d) {
          var o = d.data();
          o.id = d.id;
          return o;
        });
        soon();
      },
      noop,
    );
  };
  watch('iss', 'iss', 400);
  watch('loss', 'loss', 300);
  watch('dpreq', 'dpr', 300);
}
function short(p) {
  return (p.lines || []).filter((l) => !l.x && l.got !== '' && l.got != null && n0(l.got) < n0(l.q));
}
/* 진행 중인 발주서(검수·업체 확인)에 딸린 이슈는 그 발주서로 이미 세니까 빼요 (원제님 2026-12-23: 같은 건을 두 번 셌음) */
function looseIss() {
  var P = {};
  pos().forEach(function (p) {
    if (p.st !== 'done') P[p.id] = 1;
  });
  return openIss().filter((x) => !P[x.poId]);
}
/* STOCK [입고] 탭 숫자: 검수 대기 + 완료 대기 + 업체 확인 + 작업 */
function rcvBadge() {
  return chkPO().length + waitPO().length + issPO().length + looseIss().length + workPO().length;
}

/* ── 그리기 ── */
function rcvHTML() {
  if (R.f) return formHTML();
  if (R.sel && find(pos(), R.sel)) return detailHTML();
  var cnt = { chk: chkPO().length + waitPO().length, work: workPO().length, iss: issPO().length + looseIss().length };
  var h =
    '<div class="osub">' +
    [
      ['chk', '검수'],
      ['work', '작업'],
      ['iss', '이슈'],
      ['done', '입고 완료'],
    ]
      .map(
        (x) =>
          '<button class="chip" data-act="rv" data-v="' +
          x[0] +
          '" aria-pressed="' +
          (R.v === x[0]) +
          '">' +
          x[1] +
          (cnt[x[0]] ? ' <b class="cnt' + (x[0] === 'chk' ? ' calm' : '') + '">' + cnt[x[0]] + '</b>' : '') +
          '</button>',
      )
      .join('') +
    '</div>';
  if (!poAll()) return h + '<p class="muted stempty">불러오는 중…</p>';
  if (R.v === 'work') return h + workHTML();
  if (R.v === 'iss') return h + issHTML();
  if (R.v === 'done') return h + doneHTML();
  return h + chkHTML();
}

/* ── 클릭 ── */
function rcvActs(a, b, id, v) {
  if (a === 'rv') {
    R.v = v;
    R.more = 0;
    render();
    return true;
  }
  if (a === 'rmore') {
    R.more = (R.more || 40) + 40;
    render();
    return true;
  }
  if (a === 'ropen') {
    save();
    R.sel = v;
    R.delAsk = false;
    R.pol = null;
    R.dirty = false;
    R.extra = false;
    render();
    var pg = document.querySelector('.stmain');
    if (pg) pg.scrollTop = 0;
    return true;
  }
  if (a === 'rpodel') {
    var dp = find(pos(), R.sel);
    if (!dp || !canDel(dp)) return (toast('검수를 시작한 발주서는 지울 수 없어요'), true);
    if (!R.delAsk) {
      R.delAsk = true;
      render();
      return true;
    }
    R.delAsk = false;
    R.dirty = false;
    poDel(dp.id).then(function () {
      R.sel = null;
      R.pol = null;
      toast('발주서를 삭제했어요 · 묶여 있던 발주 요청은 다시 발주 요청에 보여요');
      render();
    }, fail);
    return true;
  }
  if (a === 'rback') {
    R.delAsk = false;
    save();
    R.sel = null;
    R.pol = null;
    render();
    return true;
  }
  if (a === 'rok') {
    var l = R.pol[+v];
    l.st = l.st === 'ok' ? '' : 'ok';
    if (l.st && (l.got === '' || l.got == null)) l.got = l.q;
    dirty();
    render();
    return true;
  }
  if (a === 'rallok') {
    R.pol.forEach(function (l) {
      if (!l.st) {
        l.st = 'ok';
        if (l.got === '' || l.got == null) l.got = l.q;
      }
    });
    dirty();
    render();
    return true;
  }
  if (a === 'ris') {
    var p0 = cur(),
      li = +v,
      l2 = R.pol[li];
    if (l2.iid && find(R.iss, l2.iid)) return rcvActs('risopen', b, id, l2.iid);
    if (l2.st === 'issue') {
      l2.st = '';
      dirty();
      render();
      return true;
    }
    var gq = l2.got === '' || l2.got == null ? null : n0(l2.got),
      ty = [];
    if (l2.x) ty.push('발주에 없는 상품');
    else if (gq != null && gq !== n0(l2.q)) ty.push('수량');
    R.f = {
      k: 'is',
      poId: p0.id,
      poTitle: p0.title || p0.vendor || '',
      li: li,
      id0: l2.id || '',
      n: l2.n,
      b: l2.b || '',
      o: l2.o || '',
      m: l2.m || p0.vendor || '',
      ordQ: l2.q,
      gotQ: l2.got == null ? '' : l2.got,
      types: ty,
      note: '',
      ph: [],
      date: today(),
    };
    render();
    return true;
  }
  if (a === 'rextra') {
    R.extra = !R.extra;
    render();
    return true;
  }
  if (a === 'rxpick') {
    var it = (invItems() || []).filter((x) => x.key === v)[0];
    if (it) {
      R.pol.push({
        id: it.id || '',
        n: it.n,
        b: String(it.b || '').split(/[,\s]+/)[0] || '',
        o: it.o || '',
        m: it.br || '',
        q: 0,
        got: 1,
        st: '',
        x: true,
      });
      R.extra = false;
      dirty();
      render();
    }
    return true;
  }
  if (a === 'rdone') {
    var p1 = cur();
    /* 완료로 표시했는데 받은 수량이 빈 품목이 있으면 막아요 (빈 칸을 '다 받음'으로 보면 부족을 놓쳐요) */
    var emp = (R.pol || []).filter((l) => l.st === 'ok' && (l.got === '' || l.got == null)).length;
    if (emp) return (toast('받은 수량이 빈 품목이 ' + emp + '개 있어요 · 수량을 입력해 주세요'), true);
    clearTimeout(saveT);
    R.dirty = true;
    b.disabled = true;
    save()
      .then(function () {
        var ni = R.pol.filter((x) => x.st === 'issue').length,
          ns = short({ lines: R.pol }).length,
          go = ni || ns;
        return dcol('po')
          .doc(p1.id)
          .update(
            go
              ? { st: 'issue', chkBy: S.u.uid, chkAt: Date.now() }
              : { st: 'done', doneBy: S.u.uid, doneAt: Date.now() },
          )
          .then(function () {
            toast(
              go
                ? (ni ? '이슈 ' + ni + '건' : '부족 품목 ' + ns + '개') + '이 있어 이슈 탭의 업체 확인으로 옮겼어요'
                : '검수를 마쳤어요 · 작업으로 옮겼어요',
            );
            R.sel = null;
            R.v = go ? 'iss' : 'work';
            render();
          });
      })
      .catch(function (e) {
        b.disabled = false;
        fail(e);
      });
    return true;
  }
  if (a === 'rreopen') {
    dcol('po')
      .doc(R.sel)
      .update({ st: 'checking', doneBy: '', doneAt: 0, chkBy: '', chkAt: 0 })
      .then(function () {
        toast('검수를 다시 열었어요');
      }, fail);
    return true;
  }
  if (a === 'rwaitok') {
    dcol('po')
      .doc(v)
      .update({ st: 'done', doneBy: S.u.uid, doneAt: Date.now() })
      .then(function () {
        toast('작업으로 옮겼어요');
        R.sel = null;
        R.v = 'work';
        render();
      }, fail);
    return true;
  }
  if (a === 'rtask') {
    var tp = v.split('|'),
      pp = find(pos(), tp[0]),
      on = tdone(pp, tp[1]),
      up = {};
    up['tasks.' + tp[1]] = on ? FV.delete() : { by: S.u.uid, at: Date.now() };
    if (isEats(pp)) {
      /* 이츠: 둘 다 끝나면 입고 완료(dp eats), 하나라도 풀면 다시 작업으로 */
      var rest = ETASKS.filter((t) => t[0] !== tp[1] && !tdone(pp, t[0])).length;
      if (!on && !rest) up['tasks.dp'] = { by: S.u.uid, at: Date.now(), mode: 'eats' };
      if (on && tdone(pp, 'dp')) up['tasks.dp'] = FV.delete();
    }
    dcol('po').doc(tp[0]).update(up).catch(fail);
    return true;
  }
  if (a === 'rdp') {
    if (held('rdp')) return true;
    var dp2 = v.split('|'),
      p2 = find(pos(), dp2[0]),
      t = Date.now(),
      bt = db.batch(),
      o = { by: S.u.uid, at: t, mode: dp2[1] };
    if (dp2[1] === 'req') {
      var rref = dcol('dpreq').doc();
      o.reqId = rref.id;
      bt.set(rref, {
        poId: p2.id,
        title: p2.title || p2.vendor || '발주서',
        vendor: p2.vendor || '',
        ch: p2.ch || '',
        rcvAt: p2.doneAt || t,
        lines: (p2.lines || [])
          .filter((l) => n0(l.got === '' || l.got == null ? l.q : l.got) > 0)
          .map((l) => ({
            n: l.n,
            o: l.o || '',
            b: l.b || '',
            m: l.m || '',
            q: n0(l.got === '' || l.got == null ? l.q : l.got),
          })),
        memo: '',
        st: 'open',
        by: S.u.uid,
        at: t,
      });
    }
    bt.update(dcol('po').doc(p2.id), { 'tasks.dp': o });
    hold('rdp', bt.commit()).then(function () {
      toast(dp2[1] === 'req' ? 'VMD에 DP 요청했어요 · 입고 완료로 옮겼어요' : '적재 완료 · 입고 완료로 옮겼어요');
    }, fail);
    return true;
  }
  if (a === 'rdpx') {
    var p3 = find(pos(), v),
      d3 = p3.tasks && p3.tasks.dp,
      rq = d3 && d3.reqId ? find(R.dpr, d3.reqId) : null;
    if (rq && rq.st === 'done') return (toast('VMD에서 이미 진열을 마쳐서 취소할 수 없어요'), true);
    var bt2 = db.batch();
    bt2.update(dcol('po').doc(v), { 'tasks.dp': FV.delete() });
    if (rq) bt2.delete(dcol('dpreq').doc(rq.id));
    bt2.commit().catch(fail);
    return true;
  }
  if (a === 'rdec') {
    var dv = v.split('|'),
      rp = find(pos(), dv[0]),
      mk = dv[1] === 'more',
      add = [];
    if (mk) {
      decLines(rp).forEach(function (x) {
        var e = document.querySelector('[data-rmq="' + rp.id + ':' + x.i + '"]'),
          q = e ? Math.round(n0(e.value)) : 0;
        if (q > 0) add.push({ l: x.l, q: q });
      });
      if (!add.length) return (toast('추가로 받을 수량을 1개 이상 입력해 주세요'), true);
    }
    var dmE = document.querySelector('[data-rdm="' + rp.id + '"]'),
      dm = dmE ? dmE.value.trim().slice(0, 300) : '',
      tn = Date.now(),
      tq = add.reduce((s2, x) => s2 + x.q, 0),
      /* 두 사람이 같이 눌러도 한 번만 되게: 모아 두었다가 트랜잭션에서 '아직 업체 확인 중'일 때만 써요 */
      bt3 = {
        ops: [],
        update: function (r, d) {
          this.ops.push((t) => t.update(r, d));
        },
        set: function (r, d) {
          this.ops.push((t) => t.set(r, d));
        },
      },
      cref = mk ? dcol('po').doc() : null,
      res =
        (mk ? '업체 확인 · 추가 입고 ' + tq + '개 예정' : '업체 확인 · 받은 수량으로 입고 확정') +
        (dm ? ' · ' + dm : '');
    bt3.update(
      dcol('po').doc(rp.id),
      Object.assign(mk ? { st: 'done', doneBy: S.u.uid, doneAt: tn, moreId: cref.id } : { st: 'wait' }, {
        decision: mk ? 'more' : 'final',
        decMemo: dm,
        decBy: S.u.uid,
        decAt: tn,
      }),
    );
    (R.iss || [])
      .filter((x) => x.poId === rp.id && x.st !== 'done')
      .forEach(function (x) {
        bt3.update(dcol('iss').doc(x.id), {
          st: 'done',
          res: x.res ? x.res + ' · ' + res : res,
          doneBy: S.u.uid,
          doneAt: tn,
        });
      });
    if (mk) {
      var rd = (rp.round || 1) + 1,
        base = String(rp.title || rp.vendor || '발주서').replace(/\s*·?\s*추가 입고 \(\d+차\)$/, '');
      bt3.set(cref, {
        title: base + ' · 추가 입고 (' + rd + '차)',
        vendor: rp.vendor || '',
        phone: rp.phone || '',
        ch: rp.ch || '',
        memo: dm ? '업체 확인 메모 · ' + dm : '',
        file: rp.file || '',
        date: rp.date || today(),
        eta: '',
        parent: rp.id,
        root: rp.root || rp.id,
        round: rd,
        lines: add.map(function (x) {
          var l = x.l,
            o2 = {};
          ['id', 'n', 'b', 'o', 'm', 'p', 'img', 'e'].forEach(
            (k) => l[k] !== undefined && l[k] !== '' && (o2[k] = l[k]),
          );
          o2.q = x.q;
          o2.got = '';
          o2.st = '';
          return o2;
        }),
        st: 'open',
        by: S.u.uid,
        at: tn,
      });
    }
    b.disabled = true;
    var pref = dcol('po').doc(rp.id);
    db.runTransaction(function (tx) {
      return tx.get(pref).then(function (d) {
        if (!d.exists || d.data().st !== 'issue' || d.data().moreId) throw new Error('이미 처리된 항목이에요');
        bt3.ops.forEach((f) => f(tx));
      });
    }).then(
      function () {
        toast(mk ? '추가 입고 ' + tq + '개를 검수에 올렸어요' : '받은 수량으로 확정 · 검수의 완료 대기로 옮겼어요');
      },
      function (e) {
        b.disabled = false;
        fail(e);
      },
    );
    return true;
  }
  if (a === 'risf') {
    R.isf = v;
    render();
    return true;
  }
  if (a === 'risnew') {
    R.f = { k: 'is', types: [], ph: [], date: today() };
    render();
    return true;
  }
  if (a === 'risopen') {
    var x0 = find(R.iss, v);
    if (x0) {
      R.f = JSON.parse(JSON.stringify(x0));
      R.f.k = 'is';
      render();
    }
    return true;
  }
  if (a === 'rlsnew') {
    R.f = { k: 'ls', type: '', lines: [], ph: [], date: today() };
    render();
    return true;
  }
  if (a === 'rlsopen') {
    var y0 = find(R.loss, v);
    if (y0) {
      R.f = JSON.parse(JSON.stringify(y0));
      R.f.k = 'ls';
      R.f.lines = lossLines(R.f).map((l) => Object.assign({}, l));
      if (R.f.type === '업체 반송' || R.f.type === '폐기') R.f.type = '';
      render();
    }
    return true;
  }
  /* 로스 처리 단계 (원제님 2026-12-17) · 다시 누르면 풀림 */
  if (a === 'rlsstep' || a === 'rlshow') {
    var sp = v.split('|'),
      lr = find(R.loss, sp[0]);
    if (!lr) return true;
    var lu = {},
      now = Date.now();
    if (a === 'rlshow') {
      if (howOf(lr) === sp[1]) Object.assign(lu, { how: '', howBy: '', howAt: 0 });
      else Object.assign(lu, { how: sp[1], howBy: S.u.uid, howAt: now });
    } else if (sp[1] === 'vc') lu.vc = lr.vc ? FV.delete() : { by: S.u.uid, at: now };
    else if (sp[1] === 'fin') {
      /* 예전 관리자 처리 완료(done)는 관리자만 풀 수 있어요 (규칙) */
      if (!lr.fin && lr.done) return (toast('예전에 관리자가 처리 완료한 기록이에요'), true);
      lu.fin = lr.fin ? FV.delete() : { by: S.u.uid, at: now };
    } else if (sp[1] === 'ded')
      Object.assign(lu, lr.ded ? { ded: false, dedBy: '', dedAt: 0 } : { ded: true, dedBy: S.u.uid, dedAt: now });
    dcol('loss').doc(lr.id).update(lu).catch(fail);
    return true;
  }
  if (a === 'rlscm') return (cmAdd(v), true);
  if (a === 'rlscmdel') {
    var cp = v.split('|');
    cmDel(cp[0], cp[1]);
    return true;
  }
  if (a === 'rlscmall') {
    CM_ALL[v] = !CM_ALL[v];
    render();
    return true;
  }
  if (a === 'rfclose') {
    R.f = null;
    render();
    return true;
  }
  if (a === 'rftype') {
    keepF();
    var T = R.f.types || (R.f.types = []),
      k = T.indexOf(v);
    if (k >= 0) T.splice(k, 1);
    else T.push(v);
    render();
    return true;
  }
  if (a === 'rftype1') {
    keepF();
    R.f.type = v;
    render();
    return true;
  }
  if (a === 'rfst') {
    keepF();
    R.f.st = v;
    render();
    return true;
  }
  if (a === 'rpclr') {
    keepF();
    R.f.n = R.f.b = R.f.id0 = '';
    render();
    return true;
  }
  if (a === 'rppick') {
    keepF();
    var it2 = (invItems() || []).filter((x) => x.key === v)[0];
    if (it2 && R.f.k === 'ls') return (lsAdd(it2), true);
    if (it2) {
      R.f.n = it2.n;
      R.f.b = String(it2.b || '').split(/[,\s]+/)[0] || '';
      R.f.id0 = it2.id || '';
      R.f.m = R.f.m || it2.br || '';
    }
    render();
    return true;
  }
  if (a === 'rlsrm') {
    keepF();
    R.f.lines.splice(+v, 1);
    render();
    return true;
  }
  if (a === 'rphadd') return (pickPhotos(), true);
  if (a === 'rphrm') {
    keepF();
    var gone = R.f.ph.splice(+v, 1)[0],
      saved = R.f.id ? find(R.f.k === 'is' ? R.iss : R.loss, R.f.id) : null;
    /* 저장된 기록에 없는(방금 올린) 사진이면 파일도 지워요 (버킷에 주인 없이 남지 않게) */
    if (gone && gone.p && !((saved && saved.ph) || []).some((x) => x.p === gone.p))
      stor
        .ref(gone.p)
        .delete()
        .catch(function () {});
    render();
    return true;
  }
  if (a === 'rfdel') {
    var f0 = R.f;
    if (!f0.del) {
      f0.del = true;
      render();
      return true;
    }
    dcol(f0.k === 'is' ? 'iss' : 'loss')
      .doc(f0.id)
      .delete()
      .then(function () {
        /* 기록의 사진 파일도 같이 지워요 (실패해도 기록은 지워요) */
        (f0.ph || []).forEach(function (x) {
          if (x.p)
            stor
              .ref(x.p)
              .delete()
              .catch(function () {});
        });
        R.f = null;
        toast('삭제했어요');
        render();
      }, fail);
    return true;
  }
  if (a === 'rfsave') return (saveForm(b), true);
  return false;
}
/* 로스 댓글: Enter 로 등록 (한글 조합 중 Enter 는 빼고) */
document.addEventListener('keydown', function (ev) {
  var t = ev.target,
    id = t && t.getAttribute && t.getAttribute('data-lscm');
  if (!id || ev.key !== 'Enter' || ev.isComposing || ev.keyCode === 229) return;
  ev.preventDefault();
  cmAdd(id);
});
document.addEventListener('input', function (ev) {
  var t = ev.target;
  if (!t) return;
  if (t.hasAttribute && t.hasAttribute('data-rgot') && R.pol) {
    var i = +t.getAttribute('data-rgot'),
      l = R.pol[i];
    if (!l) return;
    l.got = t.value === '' ? '' : Math.max(0, Math.round(n0(t.value)));
    var d = l.got !== '' && l.got !== n0(l.q),
      e = document.getElementById('rd-' + i);
    if (e) {
      e.textContent = d ? (l.got - n0(l.q) > 0 ? '+' : '') + (l.got - n0(l.q)) : '';
      e.className = 'small ' + (d ? 'warnt' : 'muted');
    }
    dirty();
  }
  if (t.id === 'r-pq') {
    var r = document.getElementById('r-pres');
    if (R.f && R.f.k === 'ls') R.f.pq = t.value;
    if (r) r.innerHTML = pickRes(t.value);
  }
  if (t.id === 'r-xq') {
    var r2 = document.getElementById('r-xres');
    if (r2) r2.innerHTML = pickRes(t.value).replace(/data-act="rppick"/g, 'data-act="rxpick"');
  }
  if (t.id === 'r-q') {
    R.q = t.value;
    var keep = t.selectionStart;
    render();
    var e2 = document.getElementById('r-q');
    if (e2) {
      e2.focus();
      try {
        e2.setSelectionRange(keep, keep);
      } catch {}
    }
  }
});
function rcvGo(v, sel) {
  R.v = v || 'chk';
  R.sel = sel || null;
  R.f = null;
}
/* 로스/이동 메뉴의 로스 칸 (move.js · 원제님 2026-12-09: 입고/검수에서 옮김) */
function lossView() {
  return R.f && R.f.k === 'ls' ? formHTML() : lossHTML();
}
export { rcvHTML, rcvActs, startRcv, rcvBadge, rcvGo, lossView };
