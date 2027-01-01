/* 사진·파일 올리기 (2단계 · 2026-11-29)
   - 고르면 바로 올리기 시작 → 보내기를 누르면 메시지에 붙어요 (올리는 중이면 기다려요)
   - 사진은 긴 변 1600px · 300KB 안팎 JPEG로 줄여요 (GIF는 그대로)
   - 경로: {chat|keep}/{c|d}/{대화id}/{내 uid}/{파일id}  · keep = 업무 댓글(업무 기록, 남겨 둠)
   - 메시지: files: [{k:'img'|'file', n 이름, t 종류, s 크기, w, h, p 경로, b 버킷, u 주소}], hasF: true */
import { stor } from './firebase.js';
import { uploadBytes } from 'firebase/storage';
import { toast, errMsg } from './util.js';
import { S } from './state.js';

var MAXF = 10, // 한 번에 10개
  MAXB = 50 * 1024 * 1024; // 파일 하나 50MB (원제님 2026-12-10, 예전 10MB · storage.rules 와 같게)
var seq = 0;

function pend(w) {
  var P = S.pend || (S.pend = {});
  return P[w] || (P[w] = []);
}
function hasPend(w) {
  return pend(w).length > 0;
}
function busy(w) {
  return pend(w).some(function (x) {
    return !x.u && !x.err;
  });
}
function ext(name, type) {
  var m = /\.([A-Za-z0-9]{1,8})$/.exec(name || '');
  if (m) return '.' + m[1].toLowerCase();
  return type === 'image/jpeg' ? '.jpg' : type === 'image/png' ? '.png' : '';
}
function sizeLabel(n) {
  return n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB';
}

/* 사진인지: 휴대폰 갤러리에 따라 종류(type)가 비어 올 때가 있어서 이름도 봐요 */
function isImg(f) {
  return /^image\//.test(f.type || '') || (!f.type && /\.(jpe?g|png|heic|heif|webp|gif)$/i.test(f.name || ''));
}
/* 사진 읽기: createImageBitmap이 안 되면(일부 휴대폰) <img>로 읽어요 */
function decode(file) {
  function viaImg() {
    return new Promise(function (ok, no) {
      var im = new Image(),
        u = URL.createObjectURL(file);
      im.onload = function () {
        ok({
          src: im,
          width: im.naturalWidth,
          height: im.naturalHeight,
          done: function () {
            URL.revokeObjectURL(u);
          },
        });
      };
      im.onerror = function () {
        URL.revokeObjectURL(u);
        no(new Error('decode'));
      };
      im.src = u;
    });
  }
  if (!window.createImageBitmap) return viaImg();
  return createImageBitmap(file, { imageOrientation: 'from-image' })
    .then(function (bm) {
      return {
        src: bm,
        width: bm.width,
        height: bm.height,
        done: function () {
          if (bm.close) bm.close();
        },
      };
    })
    .catch(viaImg);
}
/* 사진 줄이기: 실패하면 원본 그대로 · max·q 를 주면 그 크기로 한 번만 (매장 기록 사진) */
function shrink(file, max, q) {
  if (!isImg(file) || file.type === 'image/gif' || file.type === 'image/svg+xml') return Promise.resolve(null);
  return decode(file)
    .then(function (bm) {
      var long = Math.max(bm.width, bm.height),
        /* 휴대폰에서 여러 번 다시 만들면 느려서 많아야 두 번 */
        tries = max
          ? [[max, q || 0.72]]
          : [
              [1600, 0.8],
              [1280, 0.68],
            ];
      function go(i) {
        var t = tries[i],
          sc = Math.min(1, t[0] / long),
          w = Math.round(bm.width * sc),
          h = Math.round(bm.height * sc),
          cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        var cx = cv.getContext('2d');
        cx.fillStyle = '#fff';
        cx.fillRect(0, 0, w, h);
        cx.drawImage(bm.src, 0, 0, w, h);
        return new Promise(function (ok) {
          cv.toBlob(ok, 'image/jpeg', t[1]);
        }).then(function (b) {
          if (b && b.size > 480 * 1024 && i < tries.length - 1) return go(i + 1);
          bm.done();
          return b ? { blob: b, w: w, h: h } : null;
        });
      }
      return go(0);
    })
    .catch(function () {
      return null;
    });
}
/* 사진 크기(GIF 등 줄이지 않은 사진) */
function dims(file) {
  return new Promise(function (ok) {
    var im = new Image(),
      u = URL.createObjectURL(file);
    im.onload = function () {
      ok({ w: im.naturalWidth, h: im.naturalHeight });
      URL.revokeObjectURL(u);
    };
    im.onerror = function () {
      ok({});
      URL.revokeObjectURL(u);
    };
    im.src = u;
  });
}

function addFiles(w, list) {
  var v = S.view;
  if (!v || (v.k !== 'c' && v.k !== 'd') || !list || !list.length) return;
  var L = pend(w),
    arr = Array.prototype.slice.call(list);
  if (L.length + arr.length > MAXF) {
    toast('한 번에 ' + MAXF + '개까지 올릴 수 있어요');
    arr = arr.slice(0, Math.max(0, MAXF - L.length));
  }
  arr.forEach(function (f) {
    var img = isImg(f);
    if (!img && f.size > MAXB) return toast(f.name + ' · 50MB가 넘어서 올릴 수 없어요');
    var x = {
      id: Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6),
      n: (f.name || (img ? '사진' : '파일')).slice(0, 120),
      t: f.type || 'application/octet-stream',
      k: img ? 'img' : 'file',
      s: f.size,
      prog: 0,
      th: img ? URL.createObjectURL(f) : '',
    };
    L.push(x);
    start(w, x, f, v);
  });
  renderPend(w);
}
function start(w, x, f, v) {
  (x.k === 'img' ? shrink(f) : Promise.resolve(null))
    .then(function (sm) {
      if (x.gone) return;
      var blob = f,
        type = x.t;
      if (sm && sm.blob) {
        blob = sm.blob;
        type = 'image/jpeg';
        x.w = sm.w;
        x.h = sm.h;
        x.t = type;
        x.s = blob.size;
        x.lu = URL.createObjectURL(blob); /* 보낸 뒤 내 화면에는 이걸로 바로 보여요 */
        if (!/\.jpe?g$/i.test(x.n)) x.n = x.n.replace(/\.[^.]+$/, '') + '.jpg';
        return { blob: blob, type: type };
      }
      if (x.k === 'img')
        return dims(f).then(function (d) {
          x.w = d.w;
          x.h = d.h;
          if (f.size > MAXB) throw new Error('50MB가 넘는 사진이에요');
          return { blob: blob, type: type };
        });
      return { blob: blob, type: type };
    })
    .then(function (r) {
      if (!r || x.gone) return;
      x.p = (w === 'tkc' ? 'keep' : 'chat') + '/' + v.k + '/' + v.id + '/' + S.u.uid + '/' + x.id + ext(x.n, r.type);
      var ref = stor.ref(x.p),
        meta = { contentType: r.type, cacheControl: 'private, max-age=31536000' };
      x.b = ref.bucket;
      /* 1MB 아래는 한 번의 요청으로 올려요(빠름), 큰 파일은 나눠 올리며 진행 막대 */
      if (r.blob.size < 1024 * 1024)
        return uploadBytes(ref._delegate, r.blob, meta).then(function () {
          return ref.getDownloadURL();
        });
      var task = ref.put(r.blob, meta);
      x.task = task;
      return new Promise(function (ok, no) {
        task.on(
          'state_changed',
          function (s) {
            x.prog = s.totalBytes ? s.bytesTransferred / s.totalBytes : 0;
            progOne(w, x);
          },
          no,
          ok,
        );
      }).then(function () {
        return ref.getDownloadURL();
      });
    })
    .then(function (u) {
      if (!u) return;
      x.u = u;
      x.task = null;
      if (x.gone) return drop(x);
      if (x.lu) LOCAL[u] = x.lu;
      renderPend(w);
      flushQ();
    })
    .catch(function (e) {
      if (x.gone) return;
      x.err = true;
      toast('올리지 못했어요 · ' + (e && e.message && !e.code ? e.message : errMsg(e)));
      renderPend(w);
      flushQ();
    });
}
/* 올린 파일 지우기 (보내기 전에 뺐을 때) */
function drop(x) {
  if (x.task)
    try {
      x.task.cancel();
    } catch {}
  if (x.p && x.u)
    stor
      .ref(x.p)
      .delete()
      .catch(function () {});
  if (x.th) URL.revokeObjectURL(x.th);
  if (x.lu) URL.revokeObjectURL(x.lu);
}
/* 내가 방금 보낸 사진: 서버에서 다시 받지 않고 휴대폰에 있는 걸로 바로 보여요 */
var LOCAL = {};
function localUrl(u) {
  return LOCAL[u] || u;
}
/* 올리는 중에 보내기를 누르면: 글은 바로 비우고, 다 올라가면 그때 자동으로 보내요 */
var Q = [];
function queueSend(w, text) {
  Q.push({ w: w, text: text, items: pend(w).slice(), ctx: { v: S.view, th: S.thread, tk: S.task } });
  S.pend[w] = [];
  renderPend(w);
}
/* 보내는 일은 messages.js 가 맡겨요 (서로 가져오지 않게) */
var SEND = function () {};
function onSend(f) {
  SEND = f;
}
function flushQ() {
  Q = Q.filter(function (q) {
    var wait = q.items.some(function (x) {
      return !x.u && !x.err && !x.gone;
    });
    if (wait) return true;
    var fs = q.items
      .filter(function (x) {
        return x.u && !x.gone;
      })
      .map(fileOf);
    if (fs.length || q.text.trim()) SEND(q.text, q.w, fs, q.ctx);
    setTimeout(function () {
      renderPend(q.w);
    }, 0);
    return false;
  });
}
function queued(w) {
  var v = S.view;
  return Q.filter(function (q) {
    return q.w === w && q.ctx.v === v;
  });
}
function fileOf(x) {
  var o = { k: x.k, n: x.n, t: x.t, s: x.s, p: x.p, b: x.b || '', u: x.u };
  if (x.w) o.w = x.w;
  if (x.h) o.h = x.h;
  return o;
}
/* 파일 고르기 칸: 화면을 다시 그려도 사라지지 않게 #app 밖에 하나만 둬요
   (휴대폰은 사진첩을 여는 동안 앱이 가려졌다 돌아오면서 화면을 다시 그려서, 안에 두면 고른 사진을 놓쳐요) */
var PK = { el: null, w: null };
/* kind = 고를 종류 ('image/*' = 사진만, 없으면 모두) */
function openPicker(w, kind) {
  if (!PK.el) {
    var i = document.createElement('input');
    i.type = 'file';
    i.multiple = true;
    i.tabIndex = -1;
    i.setAttribute('aria-hidden', 'true');
    i.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
    i.addEventListener('change', function () {
      if (PK.w && i.files && i.files.length) addFiles(PK.w, i.files);
      i.value = '';
    });
    document.body.appendChild(i);
    PK.el = i;
  }
  PK.w = w;
  PK.el.accept = kind || '';
  PK.el.click();
}
function removePend(w, id) {
  var L = pend(w);
  for (var i = 0; i < L.length; i++)
    if (L[i].id === id) {
      L[i].gone = true;
      drop(L[i]);
      L.splice(i, 1);
      break;
    }
  renderPend(w);
}
/* 보내기 직전: 다 올라갔으면 메시지에 넣을 목록, 아니면 null */
/* 보내기 눌렀을 때: 아직 올리는 중이면 기다리라고 알려요 */
function takeFiles(w) {
  var L = pend(w);
  if (!L.length) return [];
  if (busy(w)) {
    toast('사진·파일을 올리는 중이에요. 잠시만요');
    return null;
  }
  var out = L.filter(function (x) {
    return x.u;
  }).map(fileOf);
  L.forEach(function (x) {
    if (x.th) URL.revokeObjectURL(x.th);
  });
  S.pend[w] = [];
  renderPend(w);
  return out;
}
/* 대화를 바꾸면 보내지 않은 파일은 지워요 */
function clearPend() {
  Object.keys(S.pend || {}).forEach(function (w) {
    pend(w).forEach(function (x) {
      x.gone = true;
      drop(x);
    });
    S.pend[w] = [];
  });
}

/* 입력창 위 올리는 중인 목록 */
function pendHTML(w) {
  var sending = [];
  queued(w).forEach(function (q) {
    sending = sending.concat(q.items);
  });
  return (
    sendingHTML(sending) +
    pend(w)
      .map(function (x) {
        var pct = Math.round((x.prog || 0) * 100);
        return (
          '<div class="pf' +
          (x.err ? ' err' : '') +
          (x.u ? ' ok' : '') +
          '" data-pid="' +
          x.id +
          '">' +
          (x.k === 'img' && x.th
            ? '<img src="' + x.th + '" alt="">'
            : '<span class="pfi">' + escTxt(fileTag(x.n)) + '</span><span class="pfn">' + escTxt(x.n) + '</span>') +
          (x.u || x.err ? '' : '<span class="pfp"><i style="width:' + pct + '%"></i></span>') +
          (x.err ? '<span class="pfe">실패</span>' : '') +
          '<button type="button" class="pfx" data-act="pfx" data-v="' +
          w +
          '" data-id="' +
          x.id +
          '" aria-label="' +
          escTxt(x.n) +
          ' 삭제">×</button></div>'
        );
      })
      .join('')
  );
}
function sendingHTML(L) {
  return L.map(function (x) {
    return (
      '<div class="pf sending">' +
      (x.k === 'img' && x.th
        ? '<img src="' + x.th + '" alt="">'
        : '<span class="pfi">' + escTxt(fileTag(x.n)) + '</span>') +
      '<span class="pfs">보내는 중</span></div>'
    );
  }).join('');
}
function escTxt(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function fileTag(n) {
  var m = /\.([A-Za-z0-9]{1,5})$/.exec(n || '');
  return m ? m[1].toUpperCase() : 'FILE';
}
function renderPend(w) {
  var el = document.getElementById(w + '-pend');
  if (el) {
    el.innerHTML = pendHTML(w);
    el.hidden = !hasPend(w) && !queued(w).length;
  }
  var t = document.getElementById(w),
    b = t && t.parentNode.querySelector('.send');
  if (b) b.disabled = !(t.value.trim() || hasPend(w));
}
function renderAllPend() {
  ['ta', 'tta', 'tkc'].forEach(renderPend);
}
function progOne(w, x) {
  var el = document.querySelector('#' + w + '-pend [data-pid="' + x.id + '"] .pfp i');
  if (el) el.style.width = Math.round((x.prog || 0) * 100) + '%';
}

/* 매장 기록 사진(DP·검수·이슈·로스) 올리기 — 느리다는 말씀(원제님 2026-12-05)에:
   긴 변 1280px·0.72 로 더 작게 · 휴대폰 메모리 아끼려 하나씩 줄이고, 줄인 것부터 바로 올려요(줄이기와 올리기가 겹침)
   dir = 'stock/dp' 같은 앞부분 · 끝나면 [{u 주소, p 경로}] (고른 순서대로) · onProg(끝난 수, 전체) */
function upStockPhotos(files, dir, onProg) {
  var out = new Array(files.length),
    ups = [],
    done = 0,
    chain = Promise.resolve();
  files.forEach(function (file, i) {
    chain = chain
      .then(function () {
        return shrink(file, 1280, 0.72);
      })
      .then(function (r) {
        var p = dir + '/' + S.u.uid + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.jpg',
          ref = stor.ref(p);
        ups.push(
          ref
            .put(r ? r.blob : file, { contentType: 'image/jpeg' })
            .then(function () {
              return ref.getDownloadURL();
            })
            .then(function (u) {
              out[i] = { u: u, p: p };
              done++;
              if (onProg) onProg(done, files.length);
            }),
        );
      });
  });
  return chain
    .then(function () {
      return Promise.all(ups);
    })
    .then(function () {
      return out;
    });
}
/* 올리는 중 글자만 바꿔요 (다시 그리지 않고) */
function upProg(d, n) {
  document.querySelectorAll('.rphi.up').forEach(function (el) {
    el.textContent = '올리는 중 ' + d + '/' + n;
  });
}
export {
  upStockPhotos,
  upProg,
  busy,
  queueSend,
  localUrl,
  openPicker,
  addFiles,
  removePend,
  takeFiles,
  clearPend,
  hasPend,
  renderAllPend,
  sizeLabel,
  shrink,
  fileTag,
  onSend,
};
