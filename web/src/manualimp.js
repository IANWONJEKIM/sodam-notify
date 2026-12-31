/* 📥 매뉴얼 가져오기 (관리자만 · 원제님 2026-12-30) — 준비된 매뉴얼 파일(.json: 글 + 사진)을 골라 올려요
   새 페이지·바뀐 페이지만 선택돼 있고, 앱에서 직접 수정한 페이지는 선택 해제돼 있어요(덮어쓰지 않게)
   파일 = {kind:'sodam-manual', pages:[{id,g,up,ord,ic,t,b,h 내용 표시}], files:{열쇠:{type,ext,d base64}}} · 블록의 f = 파일 열쇠 */
import { onActs } from './acts.js';
import { S, isAdmin } from './state.js';
import { FV } from './firebase.js';
import { esc, toast, errMsg } from './util.js';
import { dref } from './store.js';
import { render } from './redraw.js';
import { held, hold } from './once.js';
import { ic } from './ui/icons.js';
import { M, page, putFile, dropFiles } from './manualcore.js';
import { GROUPS, clean, paths, impState, impBad } from '../../functions/manualrules.js';

var ST = { new: '새 페이지', chg: '변경됨', same: '변경 없음', ed: '앱에서 수정함', auto: '자동 수정' };
/* 사용설명서는 앱과 함께 배포돼서 가져오지 않아요 (manualauto.js) */
function stateOf(p) {
  var c = page(p.id);
  return c && c.auto ? 'auto' : impState(c, p);
}
function pick() {
  if (!M.ok) return toast('매뉴얼을 불러오는 중이에요 · 잠시 후 다시 눌러 주세요');
  var inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.json,application/json';
  inp.style.display = 'none';
  inp.onchange = function () {
    var f = inp.files && inp.files[0];
    inp.remove();
    if (!f) return;
    f.text()
      .then(function (s) {
        var o = null;
        try {
          o = JSON.parse(s);
        } catch {}
        var bad = impBad(o);
        if (bad) return toast(bad);
        var on = {};
        o.pages.forEach((p) => (on[p.id] = /^(new|chg)$/.test(stateOf(p))));
        M.imp = { o: o, on: on, run: '', fail: [] };
        render();
      })
      .catch((e) => toast('파일을 읽지 못했어요 · ' + errMsg(e)));
  };
  document.body.appendChild(inp);
  inp.click();
}
function impHTML() {
  var I = M.imp,
    n = I.o.pages.filter((p) => I.on[p.id]).length;
  return (
    '<div class="top"><button class="back" data-act="mnimpx" aria-label="돌아가기">' +
    ic('back') +
    '</button><h2>가져오기</h2><span class="sp"></span><button class="btn sm ghost mnpc" data-act="mnimpx">취소</button><button class="btn sm" id="mn-run" data-act="mnimpgo"' +
    (n && !I.run ? '' : ' disabled') +
    '>' +
    (I.run || n + '개 가져오기') +
    '</button></div><div class="page mned"><p class="small muted" style="margin:0">선택한 페이지만 올려요. 앱에서 수정한 페이지를 선택하면 파일 내용으로 바뀌어요.</p>' +
    GROUPS.map(function (g) {
      var L = I.o.pages.filter((p) => p.g === g[0]);
      return !L.length
        ? ''
        : '<h4 class="mnh4">' +
            g[1] +
            '</h4><div class="mngr">' +
            L.map(function (p) {
              var st = stateOf(p),
                off = st === 'same' || st === 'auto' || !!I.run;
              return (
                '<label class="mnrow mnimp' +
                (p.up ? ' sub' : '') +
                '"><input type="checkbox" data-own data-mnimp="' +
                esc(p.id) +
                '"' +
                (I.on[p.id] && st !== 'same' ? ' checked' : '') +
                (off ? ' disabled' : '') +
                '><span>' +
                esc(((p.ic || '') + ' ' + p.t).trim()) +
                '</span><small class="' +
                (st === 'ed' ? 'warn' : 'muted') +
                '">' +
                (I.fail.indexOf(p.id) >= 0 ? '실패' : ST[st]) +
                '</small></label>'
              );
            }).join('') +
            '</div>';
    }).join('') +
    '</div>'
  );
}
function blob(f) {
  var s = atob(f.d),
    u = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new Blob([u], { type: f.type });
}
/* 페이지 하나: 파일 먼저 → 글 저장 → 안 쓰게 된 예전 파일 지우기 (같은 파일은 다시 올리지 않아요) */
async function one(p, F) {
  var cur = page(p.id),
    have = {},
    B = [];
  ((cur && cur.b) || []).forEach((b) => b.p && (have[b.p] = b.u));
  for (const b of p.b) {
    if (!b.f) {
      B.push(b);
      continue;
    }
    var f = F[b.f],
      nm = b.f + '.' + f.ext,
      path = 'manual/' + p.id + '/' + nm,
      o = have[path] ? { u: have[path], p: path } : await putFile(p.id, blob(f), f.type, nm);
    have[path] = o.u;
    B.push(Object.assign({}, b, o));
  }
  B = clean(B);
  await dref('manual/' + p.id).set({
    g: p.g,
    up: p.up || '',
    ord: +p.ord || 0,
    ic: p.ic || '',
    t: p.t,
    b: B,
    by: S.u.uid,
    at: FV.serverTimestamp(),
    ed: false,
    imp: p.h,
    rev: p.h + Date.now().toString(36),
  });
  var now = paths(B);
  dropFiles(paths(cur && cur.b).filter((x) => now.indexOf(x) < 0));
}
async function run(I) {
  var L = I.o.pages.filter((p) => I.on[p.id]);
  I.fail = [];
  var err = null;
  for (var i = 0; i < L.length; i++) {
    I.run = i + 1 + ' / ' + L.length + ' 올리는 중';
    if (!i) render();
    var e = document.getElementById('mn-run');
    if (e) e.textContent = I.run;
    try {
      await one(L[i], I.o.files || {});
      I.on[L[i].id] = false;
    } catch (x) {
      console.warn('매뉴얼 가져오기', L[i].id, x);
      err = x;
      I.fail.push(L[i].id);
      if (x && (x.code === 'permission-denied' || x.code === 'storage/unauthorized')) break;
    }
  }
  I.run = '';
  if (err) toast((I.fail.length > 1 ? I.fail.length + '개를 ' : '') + '올리지 못했어요 · ' + errMsg(err));
  else {
    toast(L.length + '개 페이지를 가져왔어요');
    if (M.imp === I) M.imp = null;
  }
  render();
}
function impActs(a) {
  if (!/^mnimp/.test(a) || !isAdmin()) return false;
  var I = M.imp;
  if (a === 'mnimp') pick();
  else if (a === 'mnimpx') {
    if (I && I.run) toast('올리는 중이에요 · 끝날 때까지 기다려 주세요');
    else {
      M.imp = null;
      render();
    }
  } else if (a === 'mnimpgo' && I) {
    if (held('manimp')) return true;
    hold('manimp', run(I));
  } else return false;
  return true;
}
document.addEventListener('change', function (ev) {
  var id = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-mnimp');
  if (!id || !M.imp) return;
  M.imp.on[id] = ev.target.checked;
  render();
});
onActs('manualimp', 76, impActs);
export { impHTML };
