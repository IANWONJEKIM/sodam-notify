/* 🗺 VMD 매장 지도·플라노그램 (원제님 2026-12-21 · 계획 docs/plan-vmd-planogram.md 2단계)
   - 보기(직원 모두, PC·휴대폰): 층 → 탑뷰(구역) → 정면(면마다 블록) → 블록 상세(PC 오른쪽 칸 · 휴대폰 한 화면) → 배치 수정
   - 편집(직원 모두, PC만 · VMD 설정 → 플라노그램 편집): 칸을 끌어 골라 합치기 = 구역 · 정면 칸 합치기 = 블록(일반·LED·적재) · 줄 번호 = 눈높이
   - 계산은 functions/vmdmaprules.js(테스트 tests/vmdmap.test.js)
   - 데이터 vmd/map(지도, 수정 기록 log) · vmd/place(지금 배치, 배치만 수정 = DP 로 안 셈) — 둘 다 트랜잭션으로 */
import { listen, listening } from './listen.js';
import { onActs } from './acts.js';
import { S, UN, narrow, nameOf } from './state.js';
import { toast, errMsg } from './util.js';
import { dref } from './store.js';
import { db } from './firebase.js';
import { render } from './redraw.js';
import { play } from './motion.js';
import * as P from '../../functions/vmdmaprules.js';
import { M, CTX, fitOn, setCtx } from './vmdmapcore.js';
import { viewHTML, asideHTML } from './vmdmapview.js';
import { editHTML, editAside } from './vmdmapedit.js';
var VER = 0; /* 지도·배치가 바뀐 횟수 (VMD 계산을 다시 할 때) */

/* VMD 말고 OPS 동선 기록·BOARD 고객 분석도 지도를 써요 → 어디서 먼저 부르든 한 번만 */
function startMap() {
  if (listening('vmd:map')) return;
  UN.push(resetMap);
  listen(
    'vmd:map',
    dref('vmd/map'),
    function (d) {
      M.map = P.normMap(d.data());
      VER++;
      if (M.fx && !P.findFx(M.map, M.fx)) M.fx = '';
      if (M.bl && !P.findBl(M.map, M.bl)) M.bl = '';
      soon();
    },
    function () {},
  );
  listen(
    'vmd:place',
    dref('vmd/place'),
    function (d) {
      M.place = d.data() || { m: {} };
      VER++;
      soon();
    },
    function () {},
  );
}
function soon() {
  if (S.tab === 'vmd' || S.tab === 'stock' || S.tab === 'board') render();
}
function resetMap() {
  M.map = M.place = null;
  M.fx = M.bl = '';
  M.sel = M.pick = M.form = null;
}
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
function fail(e) {
  toast('저장하지 못했어요 · ' + errMsg(e));
}
/* 지도·배치를 새로 읽어 고친 뒤 저장 (두 사람이 같이 고쳐도 덮어쓰지 않게) */
function tx(fn, logText) {
  var mr = dref('vmd/map'),
    pr = dref('vmd/place');
  return db
    .runTransaction(function (t) {
      return Promise.all([t.get(mr), t.get(pr)]).then(function (ds) {
        var m = P.normMap(ds[0].data()),
          pl = ds[1].data() || { m: {} },
          r = fn(m, pl) || {};
        if (r.err) {
          var er = new Error(r.err);
          er.vg = 1;
          throw er;
        }
        var at = Date.now(),
          by = S.u.uid;
        if (r.map !== false) {
          if (logText) P.addLog(m, typeof logText === 'function' ? logText(m) : logText, nameOf(by), at);
          t.set(mr, Object.assign(m, { by: by, at: at }));
        }
        if (r.place) t.set(pr, { m: r.place, by: by, at: at });
      });
    })
    .catch(function (e) {
      if (e && e.vg) toast(e.message);
      else fail(e);
      throw e;
    });
}
function mapPage(ctx, edit) {
  setCtx(ctx || CTX);
  M.edit = !!edit;
  var body = edit ? editHTML() : viewHTML(),
    side = narrow() ? '' : '<aside class="stside">' + (edit ? editAside() : asideHTML()) + '</aside>';
  return '<div class="stwrap"><div class="stmain ord vgmain">' + body + '</div>' + side + '</div>';
}
/* 화면이 한 단계 들어가거나 나올 때만 움직임 */
function moveTo(cls) {
  render();
  /* 휴대폰의 들어가기·뒤로는 화면째 움직여요 (motion.js screenMotion) */
  if (narrow() && cls !== 'mv-fade') return;
  var el = document.querySelector('.vgview');
  if (el) play(el, cls);
}

/* ── 칸 끌어 고르기 (편집, PC) ── */
var DR = null;
function cellAt(e) {
  var c = e.target && e.target.closest && e.target.closest('.vgg.edit .pgc');
  return c ? { x: +c.getAttribute('data-x'), y: +c.getAttribute('data-y'), g: c.parentNode } : null;
}
function paint() {
  if (!DR) return;
  var r = P.rectOf(DR.a, DR.b);
  DR.g.querySelectorAll('.pgc').forEach(function (c) {
    c.classList.toggle('on', P.overlap(r, { x: +c.getAttribute('data-x'), y: +c.getAttribute('data-y'), w: 1, h: 1 }));
  });
}
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', function (e) {
    var c = cellAt(e);
    if (!c || e.button) return;
    e.preventDefault();
    DR = { a: c, b: c, g: c.g };
    paint();
  });
  document.addEventListener('pointerover', function (e) {
    if (!DR) return;
    var c = cellAt(e);
    if (c && c.g === DR.g) {
      DR.b = c;
      paint();
    }
  });
  document.addEventListener('pointerup', function () {
    if (!DR) return;
    var r = P.rectOf(DR.a, DR.b);
    DR = null;
    M.sel = r;
    M.delx = '';
    M.bt = 'n';
    if (M.front) M.bl = '';
    else {
      M.fx = '';
      M.form = { no: '', ob: true };
    }
    render();
    /* 구역 기호는 꼭 적어야 해서 바로 입력칸으로 · 블록은 Enter 로 바로 만들게 버튼으로 */
    var ip = M.front ? document.querySelector('[data-act=vgbmk]') : document.getElementById('vgnm');
    if (ip) ip.focus();
  });
  /* Enter = 만들기·저장 */
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (e.key !== 'Enter' || e.isComposing || !t || t.id !== 'vgnm') return;
    var go = document.querySelector('[data-act=vgmk],[data-act=vgsave]');
    if (go) go.click();
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'vgnm' && M.form) M.form.no = t.value;
    if (t.id === 'vgdp' && M.form) {
      M.form.ob = !t.checked;
      render();
      var nm = document.getElementById('vgnm');
      if (nm) nm.focus();
      return;
    }
    if (t.id === 'vgq') {
      M.q = t.value;
      var q = t.value.replace(/\s+/g, '').toLowerCase();
      document.querySelectorAll('.vgpi').forEach(function (b) {
        b.hidden = !!q && b.getAttribute('aria-pressed') !== 'true' && b.getAttribute('data-n').indexOf(q) < 0;
      });
    }
  });
}

/* ── 버튼 ── */
function toggle(list, v) {
  var i = list.indexOf(v);
  if (i >= 0) list.splice(i, 1);
  else list.push(v);
}
function mapActs(a, b, id, v) {
  if (a === 'vgdp') {
    if (CTX.dpTo) CTX.dpTo(v);
    return true;
  }
  if (a.slice(0, 2) !== 'vg') return false;
  var edit = M.edit;
  if (a !== 'vgdel') M.delx = '';
  switch (a) {
    case 'vgfl':
      M.fl = v;
      M.fx = M.bl = '';
      M.sel = M.form = M.pick = null;
      moveTo('mv-fade');
      return true;
    case 'vgfx':
      if (edit) {
        var f0 = P.findFx(M.map, v);
        M.fx = v;
        M.sel = null;
        M.form = f0 ? { no: f0.fx.no, ob: f0.fx.ob } : null;
        render();
        return true;
      }
      M.fx = v;
      M.bl = '';
      M.pick = null;
      moveTo('mv-in');
      return true;
    case 'vgfit':
      localStorage.setItem('sodam_vgfit', fitOn() ? '' : '1');
      moveTo('mv-fade');
      return true;
    case 'vgup':
      M.fx = M.bl = '';
      M.pick = null;
      moveTo('mv-back');
      return true;
    case 'vgbl':
      if (edit) {
        M.bl = v;
        M.sel = null;
        render();
        return true;
      }
      var back = !v;
      M.bl = v;
      M.pick = null;
      M.q = '';
      if (narrow()) moveTo(back ? 'mv-back' : 'mv-in');
      else render();
      return true;
    case 'vgpick':
      M.pick = (P.byBlock(M.place)[M.bl] || []).slice();
      M.q = '';
      render();
      return true;
    case 'vgpk':
      if (M.pick) toggle(M.pick, v);
      b.setAttribute('aria-pressed', M.pick.indexOf(v) >= 0);
      var ttl = document.querySelector('.vgside .lbl');
      if (ttl && /브랜드 선택/.test(ttl.textContent)) ttl.textContent = '브랜드 선택 · ' + M.pick.length + '개';
      return true;
    case 'vgpcancel':
      M.pick = null;
      render();
      return true;
    case 'vgpsave':
      var bid = M.bl,
        pick = M.pick.slice();
      tx(function (m, pl) {
        if (!P.findBl(m, bid)) return { err: '블록이 지도에서 없어졌어요' };
        var valid = {};
        P.allBlocks(m).forEach((x) => (valid[x.id] = 1));
        return { map: false, place: P.setBlockBrands(pl, bid, pick, valid) };
      }).then(
        function () {
          M.pick = null;
          toast('배치를 저장했어요');
          render();
        },
        function () {},
      );
      return true;
    /* 편집 */
    case 'vgtop':
      M.front = false;
      M.bl = '';
      M.sel = null;
      moveTo('mv-back');
      return true;
    case 'vgfront':
      M.front = true;
      M.bl = '';
      M.sel = null;
      moveTo('mv-in');
      return true;
    case 'vgcancel':
      M.sel = null;
      if (!M.fx) M.form = null;
      render();
      return true;
    case 'vgmk':
      var r = M.sel,
        fl = M.fl,
        F = Object.assign({}, M.form),
        nid = 'x' + uid();
      tx(
        function (m) {
          return { err: P.addFx(m, fl, r, F, nid) };
        },
        function (m) {
          var x = P.findFx(m, nid);
          return fl + ' ' + (x ? P.fxName(x.fx) : '구역') + ' 만듦';
        },
      ).then(
        function () {
          M.sel = null;
          M.fx = nid;
          render();
        },
        function () {},
      );
      return true;
    case 'vgsave':
      var fid = M.fx,
        F2 = Object.assign({}, M.form);
      tx(
        function (m) {
          return { err: P.setFx(m, fid, F2) };
        },
        function (m) {
          var x = P.findFx(m, fid);
          return (x ? P.fxName(x.fx) : '구역') + ' 수정';
        },
      ).then(
        function () {
          toast('저장했어요');
          render();
        },
        function () {},
      );
      return true;
    case 'vgdel':
      if (M.delx !== v) {
        M.delx = v;
        render();
        return true;
      }
      M.delx = '';
      if (v === 'fx') {
        var did = M.fx;
        tx(
          function (m, pl) {
            var f = P.findFx(m, did),
              nm = f ? P.fxName(f.fx) : '';
            var ids = P.delFx(m, did);
            M._lg = nm + ' 삭제';
            return ids.length ? { place: P.dropBlocks(pl, ids).m } : {};
          },
          () => M._lg,
        ).then(
          function () {
            M.fx = '';
            M.form = null;
            render();
          },
          function () {},
        );
      } else {
        var bid2 = M.bl;
        tx(
          function (m, pl) {
            var x = P.findBl(m, bid2);
            M._lg = '블록 ' + (x ? P.blLabel(x.fx, x.bl) : '') + ' 삭제';
            var e = P.delBlock(m, bid2);
            if (e) return { err: e };
            return { place: P.dropBlocks(pl, [bid2]).m };
          },
          () => M._lg,
        ).then(
          function () {
            M.bl = '';
            render();
          },
          function () {},
        );
      }
      return true;
    case 'vgsize':
      var p = v.split('|'),
        d = +p[2],
        flr = M.fl,
        fxid = M.fx,
        fcid = 'f';
      tx(
        function (m) {
          if (p[0] === 'floor') {
            var Fl = m.fl[flr];
            return { err: P.setFloor(m, flr, Fl.w + (p[1] === '가로' ? d : 0), Fl.h + (p[1] === '세로' ? d : 0)) };
          }
          var f = P.findFx(m, fxid),
            fc = f && P.faceOf(f.fx, fcid);
          if (!fc) return { err: '면이 없어요' };
          return { err: P.setFace(m, fxid, fcid, fc.w + (p[1] === '칸' ? d : 0), fc.h + (p[1] === '줄' ? d : 0)) };
        },
        p[0] === 'floor' ? '' /* 바닥 크기는 기록 안 남김 (원제님 2026-12-23) */ : '정면 크기 수정',
      ).catch(function () {});
      return true;
    case 'vgeye':
      var y = +v,
        fx3 = M.fx,
        fc3 = 'f';
      tx(function (m) {
        return { err: P.toggleEye(m, fx3, fc3, y) };
      }, '눈높이 줄 수정').catch(function () {});
      return true;
    case 'vgbt':
      M.bt = v;
      render();
      return true;
    case 'vgbmk':
      var r2 = M.sel,
        fx4 = M.fx,
        fc4 = 'f',
        t4 = M.bt,
        bid4 = 'b' + uid();
      tx(
        function (m) {
          return { err: P.addBlock(m, fx4, fc4, r2, t4, bid4) };
        },
        function (m) {
          var x = P.findBl(m, bid4);
          return '블록 ' + (x ? P.blLabel(x.fx, x.bl) : '') + ' 만듦(' + P.BT[t4] + ')';
        },
      ).then(
        function () {
          M.sel = null;
          M.bl = bid4;
          render();
        },
        function () {},
      );
      return true;
    case 'vgbtset':
      var bid5 = M.bl;
      tx(
        function (m) {
          var x = P.findBl(m, bid5);
          M._lg = '블록 ' + (x ? P.blLabel(x.fx, x.bl) : '') + ' → ' + P.BT[v];
          return { err: P.setBlock(m, bid5, v) };
        },
        () => M._lg,
      ).catch(function () {});
      return true;
  }
  return false;
}
/* 편집 화면을 나갈 때 고르던 것 정리 */
function mapLeave() {
  M.sel = M.form = M.pick = null;
  M.front = false;
  M.fx = M.bl = '';
  M.delx = '';
}
/* VMD 계산·DP 기록이 쓰는 지도·배치 */
function mapData() {
  return { map: M.map, place: M.place, ver: VER, fl: M.fl };
}
onActs('vmdmap', 79, mapActs);
export { startMap, resetMap, mapPage, mapLeave, mapData };
