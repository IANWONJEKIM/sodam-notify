/* 🔗 들어오는 웹훅 (3단계) — 관리 화면에서 주소를 만들면, 다른 서비스(Apps Script 등)가 그 주소로 채널에 글을 올려요
   hooks/{열쇠} {name, kind 'ch'(채널에 글)|'wf'(워크플로 시작), cid, wf, on, by, at, cnt, lastAt} · 관리자만 (열쇠가 곧 비밀)
   서버: functions/index.js 의 hook · 규칙 functions/hookrules.js */
import { held, hold } from './once.js';
import { listen, unlisten } from './listen.js';
import { onActs } from './acts.js';
import { S, UN, isAdmin, chan } from './state.js';
import { dcol } from './store.js';
import { esc, toast, errMsg } from './util.js';
import { ic } from './ui/icons.js';
import { render } from './redraw.js';

var ON = false;
var EMU = import.meta.env.VITE_EMU === '1';
function hookUrl(k) {
  return EMU
    ? 'http://127.0.0.1:5001/demo-sodam/asia-northeast3/hook/' + k
    : 'https://asia-northeast3-sodam-notify.cloudfunctions.net/hook/' + k;
}
function startHooks() {
  if (ON || !S.u || !isAdmin()) return;
  ON = true;
  listen(
    'adm:hooks',
    dcol('hooks'),
    function (s) {
      S.hooks = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      var sig = S.hooks
        .map(function (h) {
          return [h.id, h.name, h.on, h.kind, h.cid, h.wf].join('|');
        })
        .join('/');
      if (sig === S.hookSig) return;
      S.hookSig = sig;
      if (S.view && S.view.k === 'admin') render();
    },
    function () {},
  );
  UN.push(function () {
    unlisten('adm:hooks');
    ON = false;
    S.hooks = [];
  });
}
function hooks() {
  return S.hooks || [];
}
/* 추측할 수 없는 열쇠 32자 */
function newKey() {
  var a = new Uint8Array(24);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode.apply(null, a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function hookOfWf(wfId) {
  return hooks().filter(function (h) {
    return h.kind === 'wf' && h.wf === wfId;
  })[0];
}
/* 워크플로를 웹훅으로 시작하게 저장하면 주소를 하나 만들어 둬요 */
function ensureWfHook(wfId, name) {
  if (hookOfWf(wfId)) return Promise.resolve();
  return dcol('hooks')
    .where('wf', '==', wfId)
    .limit(1)
    .get()
    .then(function (s) {
      if (!s.empty) return null;
      return dcol('hooks')
        .doc(newKey())
        .set({
          name: String(name || '워크플로').slice(0, 40),
          kind: 'wf',
          wf: wfId,
          cid: '',
          on: true,
          by: S.u.uid,
          at: Date.now(),
          cnt: 0,
        });
    });
}
function when(ms) {
  if (!ms) return '아직 안 받음';
  var d = new Date(ms);
  return (
    d.getMonth() +
    1 +
    '/' +
    d.getDate() +
    ' ' +
    String(d.getHours()).padStart(2, '0') +
    ':' +
    String(d.getMinutes()).padStart(2, '0') +
    ' 마지막'
  );
}
function hooksAdminHTML() {
  startHooks();
  var f = S.hf || (S.hf = { name: '', cid: '' }),
    L = hooks()
      .slice()
      .sort(function (a, b) {
        return (b.at || 0) - (a.at || 0);
      }),
    chs = (S.channels || []).filter(function (c) {
      return !c.gone;
    });
  return (
    '<div class="card" id="hookadm"><h3>🔗 수신 웹훅 <span class="small muted">외부 서비스 → 채널 메시지</span></h3>' +
    '<div class="row"><input class="inp" id="hf-name" maxlength="40" placeholder="이름 (예: 재고 알림)" style="flex:1 1 160px" value="' +
    esc(f.name) +
    '"><select class="inp" id="hf-cid" style="flex:1 1 140px"><option value="">글을 올릴 채널</option>' +
    chs
      .map(function (c) {
        return (
          '<option value="' +
          esc(c.id) +
          '"' +
          (f.cid === c.id ? ' selected' : '') +
          '>' +
          (c.kind === 'proj' ? '▦ ' : c.priv ? '🔒 ' : '# ') +
          esc(c.name) +
          '</option>'
        );
      })
      .join('') +
    '</select><button class="btn" data-act="hkadd">' +
    ic('plus') +
    ' 주소 만들기</button></div>' +
    L.map(function (h) {
      var c = h.kind === 'ch' ? chan(h.cid) : null,
        wf =
          h.kind === 'wf'
            ? (S.wfs || []).filter(function (w) {
                return w.id === h.wf;
              })[0]
            : null,
        where = h.kind === 'wf' ? '⚡ ' + (wf ? wf.name : '삭제된 워크플로') : c ? '# ' + c.name : '(없는 채널)',
        open = S.hko === h.id;
      return (
        '<div class="hkrow' +
        (open ? ' open' : '') +
        '"><div class="srow"><div class="who"><b>' +
        esc(h.name) +
        (h.on === false ? ' <span class="pill">꺼짐</span>' : '') +
        '</b><span class="small muted">' +
        esc(where) +
        ' · ' +
        (h.cnt || 0) +
        '번 받음 · ' +
        when(h.lastAt) +
        '</span></div><button class="btn sm ghost" data-act="hkopen" data-id="' +
        esc(h.id) +
        '">' +
        (open ? '접기' : '주소') +
        '</button></div>' +
        (open
          ? howHTML(h) +
            '<div class="obtns hkbtns"><button class="btn sm ghost" data-act="hkon" data-id="' +
            esc(h.id) +
            '">' +
            (h.on === false ? '켜기' : '끄기') +
            '</button><button class="btn sm ' +
            (S.hkdel === h.id ? 'danger' : 'ghost') +
            '" data-act="hkdel" data-id="' +
            esc(h.id) +
            '">' +
            (S.hkdel === h.id ? '삭제 확인' : '주소 삭제') +
            '</button></div>'
          : '') +
        '</div>'
      );
    }).join('') +
    '<p class="small muted" style="margin:0">주소를 아는 사람은 누구나 글을 올릴 수 있어요. 외부에 공유하지 말고, 유출되면 삭제 후 재발급해요. 한 주소에 1분 30번까지.</p></div>'
  );
}
/* 주소 + 보내는 법 (Apps Script 예) */
function howHTML(h) {
  var u = hookUrl(h.id),
    body = h.kind === 'wf' ? "{ '품목': '종이백', '수량': 3 }" : "{ text: '🧴 핸드크림 재고 3개 남았어요' }";
  return (
    '<div class="hkhow"><div class="connem"><code class="hkurl">' +
    esc(u) +
    '</code><button class="btn sm" data-act="hkcopy" data-v="' +
    esc(u) +
    '">' +
    ic('copy') +
    ' 복사</button></div><p class="small muted" style="margin:0">' +
    (h.kind === 'wf'
      ? '보낸 칸 이름이 워크플로 글 속 {칸 이름}·{답변}으로 들어가요.'
      : 'JSON {"text": "..."} 또는 그냥 글로 POST 하면 채널에 올라가요.') +
    ' Apps Script 예:</p><pre class="hkpre">UrlFetchApp.fetch(\'' +
    esc(u) +
    "', {\n  method: 'post',\n  contentType: 'application/json',\n  payload: JSON.stringify(" +
    esc(body) +
    ')\n});</pre></div>'
  );
}
function hookActs(a, b, id, v) {
  if (a === 'hkadd') {
    var n = document.getElementById('hf-name'),
      c = document.getElementById('hf-cid'),
      name = n ? n.value.trim() : '',
      cid = c ? c.value : '';
    if (!name) return (toast('이름을 입력해 주세요'), true);
    if (!cid) return (toast('글을 올릴 채널을 선택해 주세요'), true);
    var k = newKey();
    if (held('hook')) return true;
    b.disabled = true;
    hold(
      'hook',
      dcol('hooks')
        .doc(k)
        .set({ name: name.slice(0, 40), kind: 'ch', cid: cid, wf: '', on: true, by: S.u.uid, at: Date.now(), cnt: 0 }),
    ).then(
      function () {
        S.hf = { name: '', cid: '' };
        var hn = document.getElementById('hf-name');
        if (hn) hn.value = '';
        S.hko = k;
        toast('주소를 만들었어요');
      },
      function (e) {
        b.disabled = false;
        toast('만들지 못했어요 · ' + errMsg(e));
      },
    );
    return true;
  }
  if (a === 'hkopen') return ((S.hko = S.hko === id ? null : id), render(), true);
  if (a === 'hkon') {
    var h = hooks().filter((x) => x.id === id)[0];
    if (h)
      dcol('hooks')
        .doc(id)
        .update({ on: h.on === false })
        .catch(function (e) {
          toast(errMsg(e));
        });
    return true;
  }
  if (a === 'hkdel') {
    if (S.hkdel !== id) return ((S.hkdel = id), render(), true);
    S.hkdel = null;
    dcol('hooks')
      .doc(id)
      .delete()
      .then(
        function () {
          toast('주소를 삭제했어요. 이 주소로는 더 받지 않아요');
        },
        function (e) {
          toast(errMsg(e));
        },
      );
    return true;
  }
  if (a === 'hkcopy') {
    (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(
      function () {
        toast('주소를 복사했어요');
      },
      function () {
        toast('복사하지 못했어요. 길게 눌러 직접 복사해 주세요');
      },
    );
    return true;
  }
  return false;
}
/* 새 웹훅 칸에 적던 것 (다시 그려도 남게) */
document.addEventListener('input', function (ev) {
  var t = ev.target;
  if (t.id === 'hf-name') (S.hf || (S.hf = {})).name = t.value;
});
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (t.id === 'hf-cid') (S.hf || (S.hf = {})).cid = t.value;
});

onActs('hooks', 130, hookActs);
export { hooksAdminHTML, startHooks, ensureWfHook, hookOfWf, howHTML };
