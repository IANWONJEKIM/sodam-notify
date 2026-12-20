/* 사진·파일 보여 주기 · 크게 보기 · 대화의 사진·파일 모아보기 */
import { onActs } from '../acts.js';
import { ic } from './icons.js';
import { esc, safeUrl, num, toast, errMsg, dayLabel, hm, ms } from '../util.js';
import { nameOf, convRef, convKey, narrow, S } from '../state.js';
import { closeThread } from '../conv.js';
import { render } from '../redraw.js';
import { sizeLabel, fileTag, localUrl } from '../files.js';
import { msgRef } from '../messages.js';

/* 메시지마다 붙은 파일 목록 (크게 보기에서 앞뒤로 넘길 때 써요) */
var REG = {};

function filesHTML(files, key) {
  if (!files || !files.length) return '';
  REG[key] = files;
  var imgs = [],
    docs = [];
  files.forEach(function (f, i) {
    (f.k === 'img' ? imgs : docs).push([f, i]);
  });
  var h = '<div class="att">';
  if (imgs.length) {
    h += '<div class="atti n' + Math.min(imgs.length, 3) + '">';
    imgs.forEach(function (x) {
      var f = x[0],
        one = imgs.length === 1,
        r = one && f.w && f.h ? ' style="aspect-ratio:' + num(f.w) + ' / ' + num(f.h) + '"' : '';
      h +=
        '<button type="button" class="ai" data-act="lb" data-id="' +
        esc(key) +
        '" data-v="' +
        x[1] +
        '" aria-label="사진 크게 보기"' +
        r +
        '><img src="' +
        safeUrl(localUrl(f.u)) +
        '" alt="' +
        esc(f.n) +
        '" loading="lazy" decoding="async"></button>';
    });
    h += '</div>';
  }
  docs.forEach(function (x) {
    var f = x[0];
    h +=
      '<a class="af" href="' +
      safeUrl(f.u) +
      '" target="_blank" rel="noopener" data-dl="' +
      esc(f.n) +
      '"><span class="aft">' +
      esc(fileTag(f.n)) +
      '</span><span class="afn"><b>' +
      esc(f.n) +
      '</b><span class="small muted">' +
      sizeLabel(f.s || 0) +
      '</span></span>' +
      ic('download') +
      '</a>';
  });
  return h + '</div>';
}

/* 지워진(90일 지난) 사진은 자리표로 */
document.addEventListener(
  'error',
  function (ev) {
    var t = ev.target;
    if (t && t.tagName === 'IMG' && t.closest && t.closest('.ai, .fvg')) {
      var b = t.closest('.ai, .fvg button');
      if (b) {
        b.classList.add('gone');
        b.disabled = true;
        b.innerHTML = '<span class="small muted">기간이 지나 지워진 사진이에요</span>';
      }
    }
  },
  true,
);

/* 링크 미리보기 카드 (서버가 붙인 lp) · ids가 있으면 내 메시지라 숨기기 버튼 */
function lpHTML(L, ids) {
  return L.map(function (p) {
    return (
      '<div class="lp"><a class="lpt" href="' +
      safeUrl(p.u) +
      '" target="_blank" rel="noopener"><span class="lps">' +
      esc(p.s || '') +
      '</span><b>' +
      esc(p.t || p.u) +
      '</b>' +
      (p.d ? '<span class="lpd">' + esc(p.d) + '</span>' : '') +
      '</a>' +
      (p.i
        ? '<a class="lpi" href="' +
          safeUrl(p.u) +
          '" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true"><img src="' +
          safeUrl(p.i) +
          '" alt="" loading="lazy" referrerpolicy="no-referrer"></a>'
        : '') +
      (ids
        ? '<button class="lpx" data-act="lpoff"' +
          ids +
          ' aria-label="미리보기 숨기기" title="미리보기 숨기기">' +
          ic('x') +
          '</button>'
        : '') +
      '</div>'
    );
  }).join('');
}

/* 바로 저장 (원제님 2026-12-10: 저장 버튼이 웹으로 열리고 거기서 다시 저장하던 것)
   사진·파일을 앱이 직접 받아 와서 → 휴대폰 = 공유 창('이미지 저장'·'파일에 저장') · PC = 다운로드 폴더.
   저장소 CORS(cors.json)가 앱 주소를 허락해야 받아 와져요 — 못 받으면 예전처럼 새 탭으로 열어요.
   아이폰은 받아 오는 사이 '누른 직후' 가 지나 공유 창이 막힐 수 있어 → 받아 둔 채 '한 번 더 누르면 저장' */
var DL = {},
  dlBusy = false;
function touchy() {
  return window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
}
function dlName(n, type) {
  n =
    String(n || '')
      .replace(/[\\/:*?"<>|]+/g, '_')
      .trim() || '파일';
  /* 이름에 확장자가 없으면 파일 종류로 붙여요 (기록 사진은 상품 이름이 파일 이름) */
  var ex = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'application/pdf': 'pdf',
  }[String(type || '').split(';')[0]];
  if (ex && !/\.[a-z0-9]{2,5}$/i.test(n)) n += '.' + ex;
  return n;
}
function dlGive(file) {
  if (touchy() && navigator.canShare && navigator.share && navigator.canShare({ files: [file] }))
    return navigator.share({ files: [file] }).catch(function (e) {
      if (e && e.name === 'AbortError') return; /* 공유 창을 닫음 */
      if (e && e.name === 'NotAllowedError') {
        toast('준비됐어요 · 한 번 더 누르면 저장돼요');
        return;
      }
      dlA(file);
    });
  dlA(file);
}
function dlA(file) {
  var u = URL.createObjectURL(file),
    a = document.createElement('a');
  a.href = u;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () {
    URL.revokeObjectURL(u);
  }, 60000);
}
function saveFile(u, n) {
  if (!u) return;
  if (DL[u]) return dlGive(DL[u]);
  if (dlBusy) return;
  dlBusy = true;
  toast('저장할 파일을 받는 중…');
  fetch(localUrl(u))
    .then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.blob();
    })
    .then(function (b) {
      var file = new File([b], dlName(n, b.type), { type: b.type || 'application/octet-stream' });
      DL = {}; /* 마지막 하나만 들고 있어요 (메모리) */
      DL[u] = file;
      return dlGive(file);
    })
    .catch(function () {
      window.open(u, '_blank', 'noopener'); /* 받아 오지 못하면 예전처럼 */
    })
    .then(function () {
      dlBusy = false;
    });
}
document.addEventListener(
  'click',
  function (ev) {
    /* OPS·VMD 기록 사진(검수 상품 사진·이슈·로스·DP 전후): 새 탭 대신 앱 크게 보기 — 같은 묶음끼리 넘기기·바로 저장 (원제님 2026-12-11) */
    var g = ev.target.closest && ev.target.closest('a[data-lbg]');
    if (g && !(ev.ctrlKey || ev.metaKey || ev.shiftKey)) {
      ev.preventDefault();
      var grp = g.getAttribute('data-lbg'),
        as = Array.prototype.slice.call(document.querySelectorAll('a[data-lbg="' + grp + '"]')),
        key = 'lbg_' + grp;
      REG[key] = as.map(function (x, i) {
        return { k: 'img', u: x.getAttribute('href'), n: x.getAttribute('data-n') || '사진 ' + (i + 1) };
      });
      lbOpen(key, as.indexOf(g));
      return;
    }
    var a = ev.target.closest && ev.target.closest('a[data-dl]');
    if (!a || ev.ctrlKey || ev.metaKey || ev.shiftKey) return; /* 새 탭으로 열기는 그대로 */
    ev.preventDefault();
    saveFile(a.getAttribute('href'), a.getAttribute('data-dl'));
  },
  true,
);

/* 크게 보기 */
function lbOpen(key, i) {
  var all = REG[key] || [],
    imgs = all.filter(function (f) {
      return f.k === 'img';
    });
  var f = all[i];
  if (!f) return;
  S.lb = { list: imgs, i: Math.max(0, imgs.indexOf(f)) };
  lbDraw();
}
function lbDraw() {
  var el = document.getElementById('lb');
  if (!S.lb) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = 'lb';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '사진 크게 보기');
    document.body.appendChild(el);
  }
  zReset();
  var L = S.lb.list,
    i = S.lb.i,
    f = L[i];
  el.innerHTML =
    '<div class="lbbar"><span class="small">' +
    (L.length > 1 ? i + 1 + ' / ' + L.length + ' · ' : '') +
    esc(f.n) +
    '</span><a class="lbb" href="' +
    safeUrl(f.u) +
    '" target="_blank" rel="noopener" data-dl="' +
    esc(f.n) +
    '" aria-label="저장">' +
    ic('download') +
    '</a><button class="lbb" data-act="lbx" aria-label="닫기">' +
    ic('x') +
    '</button></div><div class="lbimg" data-act="lbx"><img src="' +
    safeUrl(localUrl(f.u)) +
    '" alt="' +
    esc(f.n) +
    '"></div>' +
    (L.length > 1
      ? '<button class="lbb lbp" data-act="lbm" data-v="-1" aria-label="앞 사진">' +
        ic('back') +
        '</button><button class="lbb lbn" data-act="lbm" data-v="1" aria-label="다음 사진">' +
        ic('chev') +
        '</button>'
      : '');
}
function lbMove(d) {
  if (!S.lb) return;
  var n = S.lb.list.length;
  S.lb.i = (S.lb.i + d + n) % n;
  lbDraw();
}
document.addEventListener('keydown', function (ev) {
  if (!S.lb) return;
  if (ev.key === 'Escape') {
    S.lb = null;
    lbDraw();
  } else if (ev.key === 'ArrowLeft') lbMove(-1);
  else if (ev.key === 'ArrowRight') lbMove(1);
});
/* 휴대폰: 옆으로 밀어 넘기기 + 두 손가락 확대 (원제님 2026-12-05: 앱 전체는 확대를 막고, 크게 보기에서만)
   확대 1~5배 · 확대한 채 한 손가락으로 옮기기 · 두 번 톡 = 2.5배 ↔ 원래 · 확대 중엔 넘기기·톡 닫기 안 함 */
var SW = null,
  Z = { s: 1, x: 0, y: 0 },
  PZ = null,
  PAN = null,
  lastTap = 0;
function zImg() {
  return document.querySelector('#lb .lbimg img');
}
function zApply() {
  var im = zImg(),
    box = document.querySelector('#lb .lbimg');
  if (!im) return;
  if (Z.s <= 1.01) Z = { s: 1, x: 0, y: 0 };
  im.style.transform = Z.s === 1 ? '' : 'translate(' + Z.x + 'px,' + Z.y + 'px) scale(' + Z.s + ')';
  if (box) box.setAttribute('data-act', Z.s === 1 ? 'lbx' : 'lbz');
}
function zReset() {
  Z = { s: 1, x: 0, y: 0 };
  PZ = PAN = null;
}
function dist(t) {
  return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
}
function mid(t) {
  return { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 };
}
document.addEventListener(
  'touchstart',
  function (ev) {
    if (!S.lb || !ev.target.closest || !ev.target.closest('#lb')) return;
    var t = ev.touches;
    if (t.length === 2) {
      SW = null;
      PAN = null;
      PZ = { d: dist(t), s: Z.s, m: mid(t), x: Z.x, y: Z.y };
    } else if (t.length === 1) {
      if (Z.s > 1) PAN = { x0: t[0].clientX, y0: t[0].clientY, x: Z.x, y: Z.y };
      else SW = t[0].clientX;
    }
  },
  { passive: true },
);
document.addEventListener(
  'touchmove',
  function (ev) {
    if (!S.lb || (!PZ && !PAN)) return;
    var t = ev.touches;
    if (PZ && t.length === 2) {
      var m = mid(t);
      Z.s = Math.max(1, Math.min(5, (PZ.s * dist(t)) / PZ.d));
      Z.x = PZ.x + (m.x - PZ.m.x);
      Z.y = PZ.y + (m.y - PZ.m.y);
      zApply();
    } else if (PAN && t.length === 1) {
      Z.x = PAN.x + (t[0].clientX - PAN.x0);
      Z.y = PAN.y + (t[0].clientY - PAN.y0);
      zApply();
    }
  },
  { passive: true },
);
document.addEventListener(
  'touchend',
  function (ev) {
    if (!S.lb) return;
    if (ev.touches.length < 2) PZ = null;
    if (ev.touches.length === 0) PAN = null;
    if (SW != null) {
      var dx = ev.changedTouches[0].clientX - SW;
      SW = null;
      if (Math.abs(dx) > 50 && Z.s === 1) return lbMove(dx < 0 ? 1 : -1);
      /* 두 번 톡 → 2.5배 · 확대 중이면 원래대로 */
      if (Math.abs(dx) < 10 && ev.target.closest && ev.target.closest('.lbimg img')) {
        var now = Date.now();
        if (now - lastTap < 300) {
          Z = Z.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 };
          zApply();
          lastTap = 0;
          ev.preventDefault();
        } else lastTap = now;
      }
    }
  },
  { passive: false },
);

/* 대화의 사진·파일 모아보기 (오른쪽 칸 · 휴대폰 한 화면) */
function openFiles() {
  var v = S.view;
  if (!v || (v.k !== 'c' && v.k !== 'd')) return;
  closeThread(true);
  S.mem = null;
  S.sim = null;
  S.fv = true;
  S.fvTab = S.fvTab || 'img';
  S.fvL = null;
  S.pane = narrow() ? 'thread' : S.pane;
  render();
  convRef(v)
    .collection('msgs')
    .where('hasF', '==', true)
    .limit(300)
    .get()
    .then(
      function (s) {
        if (S.view !== v || !S.fv) return;
        S.fvL = s.docs
          .map(function (d) {
            var o = d.data();
            o.id = d.id;
            return o;
          })
          .filter(function (o) {
            return !o.del && o.files;
          })
          .sort(function (a, b) {
            return ms(b.at) - ms(a.at);
          });
        render();
      },
      function (e) {
        toast('불러오지 못했어요 · ' + errMsg(e));
      },
    );
}
function filesPanelHTML() {
  var t = S.fvTab || 'img',
    L = S.fvL,
    h =
      '<div class="top"><button class="back" data-act="tclose" aria-label="뒤로">' +
      ic('back') +
      '</button><h2>사진·파일</h2><button class="btn sm ghost" data-act="tclose" style="' +
      (narrow() ? 'display:none' : '') +
      '">닫기</button></div><div class="tabs" role="tablist"><button role="tab" data-act="fvtab" data-v="img" aria-selected="' +
      (t === 'img') +
      '">사진</button><button role="tab" data-act="fvtab" data-v="file" aria-selected="' +
      (t === 'file') +
      '">파일</button></div><div class="page fvp">';
  if (!L) return h + '<p class="muted small">불러오는 중…</p></div>';
  var items = [];
  L.forEach(function (m) {
    m.files.forEach(function (f, i) {
      if ((f.k === 'img') === (t === 'img')) items.push({ m: m, f: f, i: i });
    });
  });
  if (!items.length)
    return (
      h +
      '<p class="muted small fvempty">' +
      (t === 'img' ? '아직 올린 사진이 없어요.' : '아직 올린 파일이 없어요.') +
      '<br>입력창 왼쪽 클립 버튼으로 올려요.</p></div>'
    );
  var key = 'fv_' + convKey();
  if (t === 'img') {
    REG[key] = items.map(function (x) {
      return x.f;
    });
    h +=
      '<div class="fvg">' +
      items
        .map(function (x, j) {
          return (
            '<button type="button" data-act="lb" data-id="' +
            esc(key) +
            '" data-v="' +
            j +
            '" aria-label="' +
            esc(nameOf(x.m.uid)) +
            '님 사진 크게 보기"><img src="' +
            safeUrl(x.f.u) +
            '" alt="" loading="lazy" decoding="async"></button>'
          );
        })
        .join('') +
      '</div>';
  } else {
    h += items
      .map(function (x) {
        return (
          '<div class="fvf"><a class="af" href="' +
          safeUrl(x.f.u) +
          '" target="_blank" rel="noopener" data-dl="' +
          esc(x.f.n) +
          '"><span class="aft">' +
          esc(fileTag(x.f.n)) +
          '</span><span class="afn"><b>' +
          esc(x.f.n) +
          '</b><span class="small muted">' +
          sizeLabel(x.f.s || 0) +
          ' · ' +
          esc(nameOf(x.m.uid)) +
          ' · ' +
          dayLabel(x.m.at) +
          ' ' +
          hm(x.m.at) +
          '</span></span>' +
          ic('download') +
          '</a><button class="btn sm ghost" data-act="gomsg" data-v="' +
          esc([S.view.k, S.view.id, x.m.id, ''].join('/')) +
          '">메시지로</button></div>'
        );
      })
      .join('');
  }
  return (
    h +
    '<p class="small muted fvnote">채팅 사진·파일은 올린 지 90일이 지나면 자동으로 지워져요. 업무 댓글에 올린 것은 남아요.</p></div>'
  );
}

/* 클릭 처리 (events.js) */
function filesActs(a, b, id, v) {
  if (a === 'lpoff') {
    msgRef(id, b.getAttribute('data-rid') || '')
      .update({ lpOff: true })
      .catch(function (e) {
        toast(errMsg(e));
      });
    return true;
  }
  if (a === 'lb') {
    lbOpen(id, +v);
    return true;
  }
  if (a === 'lbx') {
    S.lb = null;
    lbDraw();
    return true;
  }
  if (a === 'lbm') {
    lbMove(+v);
    return true;
  }
  if (a === 'fview') {
    openFiles();
    return true;
  }
  if (a === 'fvtab') {
    S.fvTab = v;
    render();
    return true;
  }
  return false;
}

onActs('files', 20, filesActs);
export { lpHTML, filesHTML, filesPanelHTML };
