/* 📘 매뉴얼 공통: 데이터·블록 그리기 (화면 manual.js · 수정 manualed.js · 가져오기 manualimp.js 가 같이 써요)
   데이터 = manual/{페이지} · 사진·파일 = Storage manual/{페이지}/… · 모양과 계산 = functions/manualrules.js
   처음 열 때부터 구독해요(켜 두기만 하면 읽지 않게) */
import { S, UN } from './state.js';
import { esc, safeUrl } from './util.js';
import { dcol } from './store.js';
import { stor } from './firebase.js';
import { listen, unlistenAll, listening } from './listen.js';
import { render } from './redraw.js';
import { ic } from './ui/icons.js';
import { regPics } from './ui/files.js';
import { sizeLabel } from './files.js';
import { on as featOn } from './feat.js';
import { tree, mark, withGuide, SCREENS } from '../../functions/manualrules.js';

/* P 보이는 페이지들 = D 저장된 페이지 + G 앱과 함께 배포된 사용설명서(null 아직 · [] 못 읽음) · ok 다 읽음 · err 못 읽음 · open 펼친 칸 {'페이지:블록': true} · ed 수정 중 · imp 가져오는 중 · back 링크로 앱 화면에 가기 전에 보던 페이지 */
var M = { P: [], D: null, G: null, ok: false, err: false, open: {}, ed: null, imp: null, q: '', back: '' };
function join() {
  M.P = withGuide(M.D || [], M.G);
  M.ok = !!(M.D && M.G);
  if (S.view && S.view.k === 'man') render();
}
/* 사용설명서 = web/public/manual/app.json + 사진. 배포할 때 같이 나가서 앱과 늘 맞아요. 못 읽으면 저장된 페이지만 */
var GBASE = new URL('manual/', document.baseURI).href,
  gload = null;
function loadGuide() {
  if (gload || (M.G && M.G.length)) return;
  gload = fetch(GBASE + 'app.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then((o) =>
      o.pages.map((p) =>
        Object.assign({ g: 'app', up: '' }, p, {
          mk: mark(p),
          at: new Date(p.at + 'T12:00').getTime(),
          b: p.b.map((b) => (b.f ? Object.assign({}, b, { u: GBASE + b.f }) : b)),
        }),
      ),
    )
    .catch(function (e) {
      console.warn('사용설명서', e);
      return [];
    })
    .then(function (L) {
      gload = null;
      M.G = L;
      join();
    });
}
/* 사용설명서 사진을 쓰는 페이지를 직접 저장할 땐 사진도 따로 담아요 (다음 배포에서 사진이 바뀌어도 남게) */
function keepPics(id, L) {
  return Promise.all(
    L.filter((b) => b.u && !b.p && b.u.indexOf(GBASE) === 0).map((b) =>
      fetch(b.u)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('사진을 읽지 못했어요'))))
        .then((f) => putFile(id, f, 'image/jpeg', b.u.slice(GBASE.length)))
        .then((o) => Object.assign(b, o)),
    ),
  );
}
function startManual() {
  if (listening('manual:pages')) return;
  if (M.err) M.err = false;
  loadGuide();
  listen(
    'manual:pages',
    dcol('manual'),
    function (s) {
      M.D = s.docs.map((d) => Object.assign({}, d.data({ serverTimestamps: 'estimate' }), { id: d.id }));
      join();
    },
    function () {
      M.err = true;
      unlistenAll('manual:');
      if (S.view && S.view.k === 'man') render();
    },
  );
  UN.push(function () {
    unlistenAll('manual:');
    Object.assign(M, { P: [], D: null, ok: false, err: false, open: {}, ed: null, imp: null, q: '', back: '' });
  });
}
function page(id) {
  return M.P.filter((p) => p.id === id)[0] || null;
}
/* 글 안: **굵게** · [글](주소) · [글](m:페이지) · [글](a:앱 화면) · 그냥 적은 주소 */
function inline(s) {
  var keep = [];
  var put = (h) => '\uE000' + (keep.push(h) - 1) + '\uE000';
  var h = esc(String(s == null ? '' : s).replace(/\uE000/g, ''));
  h = h.replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+|[ma]:[\w-]+)\)/g, function (_, t, u) {
    if (/https?:/.test(t)) t = put(t);
    if (u.indexOf('m:') === 0)
      return put('<button class="mnlk" data-act="mnopen" data-id="' + u.slice(2) + '">') + t + put('</button>');
    if (u.indexOf('a:') === 0) {
      /* 없는 화면·꺼 둔 기능이면 글자만 */
      var k = u.slice(2),
        f = Object.prototype.hasOwnProperty.call(SCREENS, k) ? SCREENS[k] : null;
      if (f == null || (f && !featOn(f))) return t;
      return put('<button class="mnlk" data-act="mngo" data-v="' + k + '">') + t + put('</button>');
    }
    return put('<a href="' + u + '" target="_blank" rel="noopener">') + t + put('</a>');
  });
  h = h.replace(/https?:\/\/[^\s<\uE000]+[^\s<\uE000.,;:!?)\]'"]/g, (u) =>
    put('<a href="' + u + '" target="_blank" rel="noopener">' + u + '</a>'),
  );
  h = h.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
  return h.replace(/\uE000(\d+)\uE000/g, (_, n) => keep[+n]);
}
/* 페이지 내용. 붙어 있는 사진들은 나란히(좁으면 아래로) */
function blocksHTML(p) {
  var pics = (p.b || []).filter((b) => b.t === 'im' && b.u),
    key = 'man:' + p.id;
  regPics(
    key,
    pics.map((b) => ({ k: 'img', u: b.u, n: (b.x || p.t || '사진') + '.jpg' })),
  );
  function one(n) {
    var b = n.b,
      a = ' data-b="' + n.i + '"',
      x = inline(b.x),
      kid = n.k.length ? list(n.k) : '';
    if (b.t === 'h2' || b.t === 'h3') return '<' + b.t + a + '>' + x + '</' + b.t + '>';
    if (b.t === 'hr') return '<hr' + a + '>';
    if (b.t === 'qt') return '<blockquote' + a + '>' + x + '</blockquote>';
    if (b.t === 'cl') return '<div class="mncl"' + a + '>' + x + kid + '</div>';
    if (b.t === 'tg')
      return (
        '<details class="mntg"' +
        a +
        ' data-tg="' +
        esc(p.id + ':' + n.i) +
        '"' +
        (M.open[p.id + ':' + n.i] ? ' open' : '') +
        '><summary>' +
        ic('chev') +
        '<span>' +
        x +
        '</span></summary><div class="mntgb">' +
        kid +
        '</div></details>'
      );
    if (b.t === 'tb') {
      var R = b.r || [];
      return (
        '<div class="mntb"' +
        a +
        '><table><thead><tr>' +
        ((R[0] || {}).c || []).map((c) => '<th>' + inline(c) + '</th>').join('') +
        '</tr></thead><tbody>' +
        R.slice(1)
          .map((r) => '<tr>' + (r.c || []).map((c) => '<td>' + inline(c) + '</td>').join('') + '</tr>')
          .join('') +
        '</tbody></table></div>'
      );
    }
    if (b.t === 'im')
      return (
        '<figure' +
        a +
        '><button data-act="lb" data-id="' +
        esc(key) +
        '" data-v="' +
        pics.indexOf(b) +
        '" aria-label="사진 크게 보기"><img loading="lazy" src="' +
        safeUrl(b.u) +
        '" alt="' +
        esc(b.x || '') +
        '"' +
        (b.w && b.h ? ' width="' + +b.w + '" height="' + +b.h + '"' : '') +
        '></button>' +
        (b.x ? '<figcaption>' + x + '</figcaption>' : '') +
        '</figure>'
      );
    if (b.t === 'fl')
      return (
        '<a class="mnfl"' +
        a +
        ' href="' +
        safeUrl(b.u) +
        '" target="_blank" rel="noopener">' +
        ic('file') +
        '<span><b>' +
        esc(b.n || '파일') +
        '</b><small>' +
        [b.z ? sizeLabel(b.z) : '', b.x ? esc(b.x) : ''].filter(Boolean).join(' · ') +
        '</small></span></a>'
      );
    return '<p' + a + '>' + x + '</p>';
  }
  function list(L) {
    var h = '',
      num = 0,
      i = 0;
    while (i < L.length) {
      var t = L[i].b.t,
        g = '';
      if (t === 'ul' || t === 'ol') {
        /* 번호 목록 사이에 사진·글이 끼어도 번호가 이어져요 (제목을 만나면 1부터) */
        var from = t === 'ol' ? num + 1 : 0;
        for (; i < L.length && L[i].b.t === t; i++) {
          g += '<li data-b="' + L[i].i + '">' + inline(L[i].b.x) + (L[i].k.length ? list(L[i].k) : '') + '</li>';
          if (t === 'ol') num++;
        }
        h += t === 'ol' ? '<ol start="' + from + '">' + g + '</ol>' : '<ul>' + g + '</ul>';
        continue;
      }
      if (t === 'im') {
        for (; i < L.length && L[i].b.t === 'im'; i++) g += one(L[i]);
        h += '<div class="mnims">' + g + '</div>';
        continue;
      }
      if (/^(h2|h3|hr)$/.test(t)) num = 0;
      h += one(L[i]);
      i++;
    }
    return h;
  }
  return list(tree(p.b));
}
/* 다시 그려도 펼친 칸이 그대로 있게 */
document.addEventListener(
  'toggle',
  function (ev) {
    var k = ev.target.getAttribute && ev.target.getAttribute('data-tg');
    if (!k) return;
    if (ev.target.open) M.open[k] = true;
    else delete M.open[k];
  },
  true,
);
/* 사진·파일 올리기 → {u, p} · 지우기는 안 돼도 조용히 (주소 없는 파일만 남아요) */
function putFile(id, blob, type, name) {
  var p = 'manual/' + id + '/' + name,
    ref = stor.ref(p);
  return ref
    .put(blob, { contentType: type })
    .then(() => ref.getDownloadURL())
    .then((u) => ({ u: u, p: p }));
}
function newName(ext) {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + '.' + ext;
}
function dropFiles(L) {
  L.forEach((p) =>
    stor
      .ref(p)
      .delete()
      .catch(() => {}),
  );
}
export { M, startManual, join, loadGuide, keepPics, page, inline, blocksHTML, putFile, newName, dropFiles };
