/* ✏️ 매뉴얼 수정 (관리자만 · 원제님 2026-12-30) — 블록마다 한 칸: 종류 · 안쪽 단계 · 위/아래 · 추가 · 삭제
   이어진 목록은 한 칸에 모아 적고(한 줄 = 한 항목), 표는 한 줄이 한 행이고 칸은 | 로 나눠요
   적는 대로 M.ed 에 담겨서 다시 그려도 그대로 · 저장은 페이지 하나씩, 그사이 다른 사람이 수정했으면 먼저 알려요 */
import { onActs } from './acts.js';
import { S, isAdmin, nameOf } from './state.js';
import { db, FV } from './firebase.js';
import { esc, toast, errMsg, safeUrl } from './util.js';
import { dcol, dref } from './store.js';
import { render } from './redraw.js';
import { held, hold } from './once.js';
import { ic } from './ui/icons.js';
import { shrink, sizeLabel } from './files.js';
import { M, page, join, keepPics, putFile, newName, dropFiles } from './manualcore.js';
import { toGuide } from './manualauto.js';
import { GROUPS, KINDS, kids, ordAfter, toEdit, fromEdit, paths } from '../../functions/manualrules.js';

var SEQ = 0;
/* 글 길이만큼 칸을 늘려요 */
function fit(e) {
  e.style.height = 'auto';
  e.style.height = e.scrollHeight + 2 + 'px';
}
/* 수정 중이면 새 버전 안내가 '작성 중인 내용'으로 알아요 (newver.js) */
function dirty(E) {
  E.dirty = true;
  if (S.drafts) S.drafts.manual = '수정 중';
}
function blk(b) {
  return Object.assign({ x: '' }, b, { _k: ++SEQ });
}
function start(o) {
  M.ed = Object.assign({ fresh: [], busy: 0, dirty: false, sure: '' }, o);
  S.view = { k: 'man', t: o.id, sub: !!o.up };
  S.pane = 'conv';
  render();
}
function editNew(cur) {
  var g = cur ? cur.g : 'shop';
  start({
    id: dcol('manual').doc().id,
    isNew: true,
    g: g,
    up: '',
    after: last(g, '', ''),
    ic: '',
    t: '',
    b: [blk({ t: 'p' })],
  });
}
function editOpen(p) {
  if (!p) return;
  var L = kids(M.P, p.g, p.up),
    i = L.findIndex((x) => x.id === p.id);
  start({
    id: p.id,
    g: p.g,
    up: p.up || '',
    after: i > 0 ? L[i - 1].id : '',
    at0: { g: p.g, up: p.up || '', after: i > 0 ? L[i - 1].id : '' },
    ic: p.ic || '',
    t: p.t || '',
    b: toEdit(p.b).map(blk),
    base: p.rev || '',
    imp: p.imp || '',
    auto: !!p.auto,
    own: !!p.ed,
  });
}
function sibs(g, up, id) {
  return kids(M.P, g, up).filter((p) => p.id !== id);
}
function last(g, up, id) {
  var L = sibs(g, up, id);
  return L.length ? L[L.length - 1].id : '';
}
function sel(f, L, v, label, k) {
  return (
    '<select class="inp" id="mne-' +
    f +
    (k || '') +
    '" data-mnf="' +
    f +
    '"' +
    (k ? ' data-k="' + k + '"' : '') +
    ' aria-label="' +
    label +
    '">' +
    L.map(
      (x) => '<option value="' + esc(x[0]) + '"' + (x[0] === v ? ' selected' : '') + '>' + esc(x[1]) + '</option>',
    ).join('') +
    '</select>'
  );
}
var HINT = {
  ul: '한 줄에 한 항목씩',
  ol: '한 줄에 한 항목씩',
  tb: '한 줄이 한 행 · 칸은 | 로 구분 · 첫 줄은 제목 행',
  tg: '접는 칸 제목 (안의 내용은 아래 블록을 안쪽으로)',
  im: '사진 설명 (선택)',
  fl: '파일 설명 (선택)',
};
function blockHTML(b, i, n) {
  var B = (a, icn, lb, off) =>
      '<button class="mnib" data-act="' +
      a +
      '" data-v="' +
      b._k +
      '" aria-label="' +
      lb +
      '" title="' +
      lb +
      '"' +
      (off ? ' disabled' : '') +
      '>' +
      icn +
      '</button>',
    h =
      '<div class="mnb" data-d="' +
      (b.d || 0) +
      '"><div class="mnbh">' +
      sel('k', KINDS, b.t, '종류', b._k) +
      sel(
        'd',
        [
          ['0', '기본'],
          ['1', '안쪽 1'],
          ['2', '안쪽 2'],
          ['3', '안쪽 3'],
          ['4', '안쪽 4'],
        ],
        String(b.d || 0),
        '안쪽 단계',
        b._k,
      ) +
      B('mnbup', '↑', '위로', !i) +
      B('mnbdn', '↓', '아래로', i === n - 1) +
      B('mnbadd', ic('plus'), '아래에 추가') +
      B('mnbdel', ic('trash'), '삭제') +
      '</div>';
  if (b.t === 'im' || b.t === 'fl')
    h +=
      '<div class="mnfp">' +
      (!b.u
        ? ''
        : b.t === 'im'
          ? '<img src="' + safeUrl(b.u) + '" alt="">'
          : '<span class="small">' + esc(b.n || '파일') + ' · ' + sizeLabel(+b.z || 0) + '</span>') +
      '<button class="btn sm ghost" data-act="mnpick" data-v="' +
      b._k +
      '">' +
      (b.up ? '올리는 중…' : (b.t === 'im' ? '사진 ' : 'PDF ') + (b.u ? '변경' : '선택')) +
      '</button></div>';
  if (b.t !== 'hr')
    h +=
      '<textarea class="inp" rows="1" id="mne-x' +
      b._k +
      '" data-mnf="x" data-k="' +
      b._k +
      '" placeholder="' +
      (HINT[b.t] || '내용') +
      '" aria-label="내용">' +
      esc(b.x) +
      '</textarea>';
  return h + '</div>';
}
function editHTML() {
  var E = M.ed,
    kid = kids(M.P, E.g, E.id).length || (E.at0 && kids(M.P, E.at0.g, E.id).length),
    ups = kid ? [] : sibs(E.g, '', E.id);
  setTimeout(() => document.querySelectorAll('.mned textarea').forEach(fit));
  return (
    '<div class="top"><button class="back" data-act="mncancel" aria-label="돌아가기">' +
    ic('back') +
    '</button><h2>' +
    (E.isNew ? '페이지 추가' : '페이지 수정') +
    '</h2><span class="sp"></span><button class="btn sm ghost mnpc" data-act="mncancel">취소</button><button class="btn sm" data-act="mnsave">저장</button></div>' +
    '<div class="page mned" data-sk="man:ed"><div class="mnmeta"><input class="inp" id="mne-ic" data-mnf="ic" value="' +
    esc(E.ic) +
    '" placeholder="🙂" aria-label="이모지" maxlength="8" autocomplete="off"><input class="inp" id="mne-t" data-mnf="t" value="' +
    esc(E.t) +
    '" placeholder="페이지 제목" aria-label="페이지 제목" maxlength="80" autocomplete="off"></div><div class="mnpos">' +
    '<label>묶음' +
    sel('g', GROUPS, E.g, '묶음') +
    '</label><label>상위 페이지' +
    sel('up', [['', '없음']].concat(ups.map((p) => [p.id, p.t])), E.up, '상위 페이지') +
    '</label><label>순서' +
    sel('after', [['', '맨 앞']].concat(sibs(E.g, E.up, E.id).map((p) => [p.id, p.t + ' 다음'])), E.after, '순서') +
    '</label></div><p class="small muted mnhelp">**글자**는 굵게, [글자](주소)는 링크로 보여요.</p>' +
    (E.auto && !E.own
      ? '<p class="mnauto">앱이 업데이트될 때 자동으로 수정되는 페이지예요. 직접 저장하면 이 페이지는 자동으로 수정되지 않아요.</p>'
      : '') +
    E.b.map((b, i) => blockHTML(b, i, E.b.length)).join('') +
    '<button class="btn ghost" data-act="mnbadd" data-v="">' +
    ic('plus') +
    ' 블록 추가</button>' +
    (E.isNew || (E.auto && !E.own)
      ? ''
      : '<button class="btn ghost mndel" data-act="mndel">' +
        (E.auto
          ? E.sure === 'del'
            ? '한 번 더 누르면 직접 수정한 내용이 삭제돼요'
            : '설명서 원래 내용으로 변경'
          : E.sure === 'del'
            ? '한 번 더 누르면 삭제돼요'
            : '페이지 삭제') +
        '</button>') +
    '</div>'
  );
}
/* 방금 만든 페이지는 아직 목록에 없을 수 있어요 → 이름만 두면 도착하는 대로 보여요 */
function close(id, up) {
  M.ed = null;
  if (S.drafts) delete S.drafts.manual;
  S.view = { k: 'man', t: id, sub: !!up };
  render();
}
/* 저장하고 나서 안 쓰게 된 파일은 지워요 */
function save() {
  var E = M.ed;
  if (E.busy) return toast('사진·파일을 올리는 중이에요 · 잠시만 기다려 주세요');
  var t = E.t.trim(),
    b = fromEdit(E.b);
  if (!t) return toast('페이지 제목을 입력해 주세요');
  if (held('mansave')) return;
  var ref = dref('manual/' + E.id),
    a0 = E.at0,
    same = a0 && a0.g === E.g && a0.up === E.up && a0.after === E.after,
    old = [];
  hold(
    'mansave',
    keepPics(E.id, b).then(() =>
      db.runTransaction(function (tx) {
        return tx.get(ref).then(function (s) {
          var c = s.exists ? s.data() : null;
          if (!E.isNew && !c && !E.auto) throw new Error('다른 사람이 이 페이지를 삭제했어요');
          if (c && (c.rev || '') !== E.base && E.sure !== 'over') {
            E.sure = 'over';
            throw new Error((nameOf(c.by) || '다른 사람') + '님이 먼저 수정했어요 · 한 번 더 누르면 덮어써요');
          }
          old = paths(c && c.b);
          var o = {
            g: E.g,
            up: E.up,
            ord: same ? (page(E.id) || c || {}).ord || 0 : ordAfter(sibs(E.g, E.up, E.id), E.after),
            ic: E.ic.trim(),
            t: t,
            b: b,
            by: S.u.uid,
            at: FV.serverTimestamp(),
            ed: true,
            rev: newName('r') /* 그사이 다른 사람이 수정했는지 보는 표시 */,
          };
          if (E.imp) o.imp = E.imp;
          tx.set(ref, o);
        });
      }),
    ),
  ).then(
    function () {
      var now = paths(b);
      dropFiles(old.concat(E.fresh).filter((p) => now.indexOf(p) < 0));
      toast('저장했어요');
      if (M.ed === E) close(E.id, E.up);
    },
    function (e) {
      toast(errMsg(e));
    },
  );
}
function del() {
  var E = M.ed;
  if (!E.auto && M.P.some((p) => p.up === E.id)) return toast('하위 페이지를 먼저 삭제하거나 옮겨 주세요');
  if (E.sure !== 'del') {
    E.sure = 'del';
    return render();
  }
  if (E.auto)
    return toGuide(E.id).then(function (ok) {
      if (!ok) return;
      dropFiles(E.fresh);
      if (M.ed === E) close(E.id, E.up);
    });
  if (held('mansave')) return;
  var c = page(E.id);
  hold('mansave', dref('manual/' + E.id).delete()).then(
    function () {
      dropFiles(paths(c && c.b).concat(E.fresh));
      M.D = M.D.filter((p) => p.id !== E.id);
      join();
      toast('페이지를 삭제했어요');
      if (M.ed === E) close('');
    },
    (e) => toast(errMsg(e)),
  );
}
function pick(b) {
  var E = M.ed,
    img = b.t === 'im',
    inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = img ? 'image/*' : 'application/pdf,.pdf';
  inp.style.display = 'none';
  inp.onchange = function () {
    var f = inp.files && inp.files[0];
    inp.remove();
    if (!f) return;
    if (!img && f.type !== 'application/pdf') return toast('PDF 파일만 올릴 수 있어요');
    if (f.size > 20 * 1048576) return toast('20MB 이하 파일만 올릴 수 있어요');
    b.up = true;
    E.busy++;
    dirty(E);
    render();
    (img ? shrink(f, 1400, 0.8) : Promise.resolve(null))
      .then(function (r) {
        if (img && !r) throw new Error('사진을 읽지 못했어요 (JPG나 PNG로 올려 주세요)');
        return putFile(E.id, r ? r.blob : f, img ? 'image/jpeg' : 'application/pdf', newName(img ? 'jpg' : 'pdf')).then(
          function (o) {
            E.fresh.push(o.p);
            if (M.ed !== E) return dropFiles([o.p]); /* 그사이 닫았어요 */
            Object.assign(b, o, r ? { w: r.w, h: r.h } : { n: f.name, z: f.size });
          },
        );
      })
      .catch((e) => toast(e && e.code ? '올리지 못했어요 · ' + errMsg(e) : errMsg(e)))
      .then(function () {
        b.up = false;
        E.busy--;
        render();
      });
  };
  document.body.appendChild(inp);
  inp.click();
}
function edActs(a, b, id, v) {
  var E = M.ed;
  if (!E || !isAdmin()) return false;
  var i = v ? E.b.findIndex((x) => String(x._k) === v) : -1;
  if (a !== 'mncancel' && a !== 'mndel' && a !== 'mnsave') E.sure = '';
  if (a === 'mnsave') save();
  else if (a === 'mndel') del();
  else if (a === 'mncancel') {
    if (E.dirty && E.sure !== 'out') {
      E.sure = 'out';
      toast('저장하지 않은 내용이 있어요 · 한 번 더 누르면 닫아요');
      return true;
    }
    dropFiles(E.fresh);
    E.isNew ? close('') : close(E.id, (E.at0 || {}).up);
  } else if (a === 'mnpick') pick(E.b[i]);
  else if (a === 'mnbadd') {
    var c = E.b[i],
      nb = blk({ t: 'p', d: c ? (c.t === 'tg' ? Math.min(4, (c.d || 0) + 1) : c.d) : 0 });
    E.b.splice(c ? i + 1 : E.b.length, 0, nb);
    dirty(E);
    render();
    var e = document.getElementById('mne-x' + nb._k);
    if (e) e.focus();
  } else if (a === 'mnbdel' || a === 'mnbup' || a === 'mnbdn') {
    var x = E.b.splice(i, 1)[0];
    if (a !== 'mnbdel') E.b.splice(a === 'mnbup' ? i - 1 : i + 1, 0, x);
    dirty(E);
    render();
  } else return false;
  return true;
}
/* 적는 대로 담아요 */
document.addEventListener('input', function (ev) {
  var t = ev.target,
    f = t && t.getAttribute && t.getAttribute('data-mnf'),
    E = M.ed;
  if (!f || !E) return;
  dirty(E);
  E.sure = '';
  var k = t.getAttribute('data-k');
  if (!k) {
    E[f] = t.value;
    if (f === 'g') E.up = '';
    if (f === 'g' || f === 'up') E.after = last(E.g, E.up, E.id);
    if (f === 'g' || f === 'up') render();
    return;
  }
  var b = E.b.filter((x) => String(x._k) === k)[0];
  if (!b) return;
  if (f === 'x') {
    b.x = t.value;
    fit(t);
  } else {
    if (f === 'k') b.t = t.value;
    else b.d = +t.value;
    render();
  }
});
onActs('manualed', 77, edActs);
export { editHTML, editNew, editOpen };
