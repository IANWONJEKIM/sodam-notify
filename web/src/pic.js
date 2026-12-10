/* 🖼 프로필 사진 바꾸기 (원제님 2026-12-10)
   - 사진을 고르면 가운데를 정사각형으로 잘라 512px JPEG 로 줄여 Storage prof/{uid}/{시각}.jpg 에 올려요(본인 칸만, 2MB 아래)
   - users/{uid}.pic {u 주소, p 경로} — 로그인할 때마다 구글 사진으로 덮이는 photo 와 따로 둬서, pic 이 있으면 pic 을 먼저 보여요
   - '구글 사진으로' = pic 지우고 파일도 지움 */
import { S } from './state.js';
import { db, FV, stor } from './firebase.js';
import { toast, errMsg } from './util.js';
import { render } from './ui/render.js';

var SIZE = 512;
var busy = false;

function cropSquare(file) {
  return new Promise(function (ok, no) {
    var url = URL.createObjectURL(file),
      im = new Image();
    im.onload = function () {
      var s = Math.min(im.naturalWidth, im.naturalHeight),
        out = Math.min(SIZE, s),
        cv = document.createElement('canvas');
      cv.width = cv.height = out;
      var cx = cv.getContext('2d');
      cx.fillStyle = '#fff';
      cx.fillRect(0, 0, out, out);
      cx.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, out, out);
      URL.revokeObjectURL(url);
      cv.toBlob(
        function (b) {
          b ? ok(b) : no(new Error('사진을 읽지 못했어요'));
        },
        'image/jpeg',
        0.85,
      );
    };
    im.onerror = function () {
      URL.revokeObjectURL(url);
      no(new Error('사진을 읽지 못했어요 (HEIC 사진이면 JPG로 바꿔 주세요)'));
    };
    im.src = url;
  });
}
function oldPath() {
  var u = S.users[S.u.uid] || {};
  return (u.pic && u.pic.p) || '';
}
function dropFile(p) {
  if (p)
    stor
      .ref(p)
      .delete()
      .catch(function () {});
}
function upload(file) {
  if (busy) return;
  if (!/^image\//.test(file.type || '') && !/\.(jpe?g|png|webp|gif|heic)$/i.test(file.name || ''))
    return toast('사진 파일을 골라 주세요');
  busy = true;
  toast('사진을 올리는 중…');
  var uid = S.u.uid,
    path = 'prof/' + uid + '/' + Date.now() + '.jpg',
    old = oldPath(),
    ref = stor.ref(path);
  cropSquare(file)
    .then(function (blob) {
      return ref.put(blob, { contentType: 'image/jpeg' });
    })
    .then(function () {
      return ref.getDownloadURL();
    })
    .then(function (u) {
      return db
        .collection('users')
        .doc(uid)
        .update({ pic: { u: u, p: path } });
    })
    .then(
      function () {
        busy = false;
        if (old && old !== path) dropFile(old);
        toast('프로필 사진을 바꿨어요');
        render();
      },
      function (e) {
        busy = false;
        ref.delete().catch(function () {});
        toast(e && e.message && !e.code ? e.message : '사진을 올리지 못했어요 · ' + errMsg(e));
      },
    );
}
/* 사진 고르기 (휴대폰은 앨범·카메라를 고르는 창이 떠요) */
function pickPic() {
  var inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/*';
  inp.style.display = 'none';
  inp.onchange = function () {
    var f = inp.files && inp.files[0];
    inp.remove();
    if (f) upload(f);
  };
  document.body.appendChild(inp);
  inp.click();
}
function removePic() {
  var old = oldPath();
  db.collection('users')
    .doc(S.u.uid)
    .update({ pic: FV.delete() })
    .then(
      function () {
        dropFile(old);
        toast('구글 계정 사진으로 돌아갔어요');
        render();
      },
      function (e) {
        toast(errMsg(e));
      },
    );
}
export { pickPic, removePic };
