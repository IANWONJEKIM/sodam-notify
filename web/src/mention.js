/* @멘션 고르기 */
import { esc } from './util.js';
import { nameOf, chan, dm, roleOf, goneUid, S } from './state.js';
import { av } from './ui/common.js';
import { slashList, find } from './slash.js';
import { grow } from './ui/grow.js';

var MP = { id: null, q: '', sel: 0, list: [] };
/* 화살표로 고른 줄이 늘 보이게 목록을 따라 움직여요 (원제님 2026-12-29 · 빠른 이동 창도 같이 씀) */
function selShow(box, sel) {
  var e = box && box.querySelector(sel);
  if (!e) return;
  var a = box.getBoundingClientRect(),
    b = e.getBoundingClientRect(),
    gap = 4;
  if (b.top < a.top + gap) box.scrollTop -= a.top + gap - b.top;
  else if (b.bottom > a.bottom - gap) box.scrollTop += b.bottom - a.bottom + gap;
}
/* 새로 열었거나 글자가 바뀌면 맨 위부터 */
function selFrom(t, kind, q) {
  if (MP.id !== t.id || MP.kind !== kind || MP.q !== q) MP.sel = 0;
  MP.id = t.id;
  MP.kind = kind;
  MP.q = q;
}
/* 언급 목록 = 지금 채널·프로젝트·DM에 있는 사람만 (원제님 2026-12-29 · 알림도 그 사람들에게만 가요) */
function here(u) {
  var v = S.view || {},
    c = v.k === 'c' ? chan(v.id) : v.k === 'd' ? dm(v.id) : null;
  if (!c) return false;
  return v.k === 'd' ? (c.m || []).indexOf(u) >= 0 : (c.mem || []).indexOf(S.users[u].email) >= 0;
}
function mpUpdate(t) {
  var pre = t.value.slice(0, t.selectionStart),
    m = pre.match(/@([^\s@]{0,20})$/),
    pop = document.getElementById(t.id + '-pop');
  if (!pop) return;
  /* / 명령어 목록 (입력칸 맨 앞에서만 · slash.js) */
  var cl = slashList(pre);
  if (cl && cl.length) {
    selFrom(t, 'cmd', pre);
    MP.list = cl.map((c) => c[0]);
    MP.sel = Math.min(MP.sel, MP.list.length - 1);
    pop.innerHTML = cl
      .map(function (c, i) {
        return (
          '<button type="button" data-act="mpick" data-v="' +
          esc(c[0]) +
          '" class="slc' +
          (i === MP.sel ? ' sel' : '') +
          '"><b>/' +
          esc(c[0]) +
          (c[2] ? ' <span class="muted">' + esc(c[2]) + '</span>' : '') +
          '</b><span class="small muted">' +
          esc(c[1]) +
          '</span></button>'
        );
      })
      .join('');
    pop.hidden = false;
    selShow(pop, '.sel');
    return;
  }
  if (!m) {
    MP.kind = '';
    pop.hidden = true;
    MP.id = null;
    return;
  }
  var q = m[1];
  selFrom(t, '', q);
  MP.list = Object.keys(S.users)
    .filter(function (u) {
      return u !== S.u.uid && !goneUid(u) && nameOf(u).indexOf(q) >= 0 && here(u);
    })
    .sort(function (a, b) {
      return nameOf(a).localeCompare(nameOf(b), 'ko');
    })
    .slice(0, 8);
  if ('전체'.indexOf(q) === 0 && S.view.k === 'c') MP.list.push('*');
  if (!MP.list.length) {
    pop.hidden = true;
    MP.id = null;
    return;
  }
  MP.sel = Math.min(MP.sel, MP.list.length - 1);
  pop.innerHTML = MP.list
    .map(function (u, i) {
      return (
        '<button type="button" data-act="mpick" data-v="' +
        esc(u) +
        '" class="' +
        (i === MP.sel ? 'sel' : '') +
        '">' +
        (u === '*'
          ? '<span class="av sm" style="background:var(--accent)">@</span><b>전체</b><span class="small muted">채널 모두에게</span>'
          : av(u, 1) +
            '<b>' +
            esc(nameOf(u)) +
            '</b>' +
            (roleOf(u) ? '<span class="small muted">' + esc(roleOf(u)) + '</span>' : '')) +
        '</button>'
      );
    })
    .join('');
  pop.hidden = false;
  selShow(pop, '.sel');
}
function mpPick(u) {
  var t = document.getElementById(MP.id);
  if (!t) return;
  if (MP.kind === 'cmd') {
    var c = find(u),
      pp = document.getElementById(MP.id + '-pop');
    if (pp) pp.hidden = true;
    MP.id = null;
    MP.kind = '';
    if (!c) return;
    /* 인자가 있는 명령은 채워 두고 Enter 로 · 없는 명령은 바로 */
    if (c[2]) {
      t.value = '/' + c[0] + ' ';
      t.setSelectionRange(t.value.length, t.value.length);
      t.focus();
      return grow(t);
    }
    t.value = '';
    grow(t);
    return c[3]('');
  }
  var pos = t.selectionStart,
    pre = t.value.slice(0, pos).replace(/@([^\s@]{0,20})$/, '@' + (u === '*' ? '전체' : nameOf(u)) + ' ');
  t.value = pre + t.value.slice(pos);
  t.setSelectionRange(pre.length, pre.length);
  t.focus();
  var pop = document.getElementById(MP.id + '-pop');
  if (pop) pop.hidden = true;
  MP.id = null;
  grow(t);
}

/* 마우스를 움직이면 그 줄이 선택돼요 (선택 표시는 늘 하나) · 목록이 저절로 움직일 땐 그대로 */
document.addEventListener('mousemove', function (ev) {
  if (!MP.id || (!ev.movementX && !ev.movementY)) return;
  var b = ev.target.closest && ev.target.closest('.mpop button');
  if (!b || b.classList.contains('sel')) return;
  var L = [].slice.call(b.parentNode.children);
  MP.sel = L.indexOf(b);
  L.forEach((x) => x.classList.toggle('sel', x === b));
});

export { mpUpdate, mpPick, MP, selShow };
