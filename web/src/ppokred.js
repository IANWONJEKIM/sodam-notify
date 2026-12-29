/* ✏ OKR 만들기·수정·체크인 양식과 저장 (ppokr.js 에서 나눔) */
import { S, sname, isAdmin } from './state.js';
import { dcol, dref } from './store.js';
import {
  FV,
  noop,
  fmtV,
  curCyc,
  P,
  okrsOf,
  LV,
  teams,
  staffList,
  KK,
  AUTO,
  okr,
  fail,
  CONF,
  krVal,
  wkOf,
} from './ppcore.js';
import { esc, toast, today } from './util.js';
import { ic } from './ui/icons.js';
import { held, hold } from './once.js';
import { render } from './redraw.js';
import { db } from './firebase.js';

function okrLog(id, t, text) {
  dcol('okr/' + id + '/log')
    .add({ uid: S.u.uid, t: t, text: String(text).slice(0, 300), at: FV.serverTimestamp() })
    .catch(noop);
}
/* 고친 것 한 줄로: 제목 · 상위 목표 · 참여자 · KR 더함·뺌·목표·시작·이름 */
function okrDiff(a, b) {
  var out = [];
  if (a.title !== b.title) out.push('목표 이름 → ' + b.title);
  if ((a.parent || '') !== (b.parent || '')) out.push('상위 목표 ' + (b.parent ? '연결' : '해제'));
  if (a.owner !== b.owner) out.push('담당 → ' + sname(b.owner));
  var pa = a.pp || [],
    pb = b.pp || [],
    pin = pb.filter((e) => pa.indexOf(e) < 0),
    pout = pa.filter((e) => pb.indexOf(e) < 0);
  if (pin.length) out.push('참여자 +' + pin.map(sname).join(', '));
  if (pout.length) out.push('참여자 −' + pout.map(sname).join(', '));
  var ka = {};
  (a.krs || []).forEach((k) => (ka[k.id] = k));
  (b.krs || []).forEach(function (k) {
    var x = ka[k.id];
    delete ka[k.id];
    if (!x) return out.push('KR 추가: ' + k.t);
    if (x.t !== k.t) out.push('KR 이름 ' + x.t + ' → ' + k.t);
    if (k.k !== 'done' && +x.g !== +k.g) out.push(k.t + ' 목표 ' + fmtV(k, x.g) + ' → ' + fmtV(k, k.g));
    if (k.k !== 'done' && +x.s !== +k.s) out.push(k.t + ' 시작 ' + fmtV(k, x.s) + ' → ' + fmtV(k, k.s));
    if ((x.pj || '') !== (k.pj || '')) out.push(k.t + ' 프로젝트 ' + (k.pj ? '연결' : '해제'));
  });
  Object.keys(ka).forEach((id) => out.push('KR 삭제: ' + ka[id].t));
  return out.join(' · ');
}
function okrFormHTML() {
  var f = P.f,
    adm = isAdmin(),
    c = curCyc(),
    parents = okrsOf(f.cyc || c.id).filter((o) => o.id !== f.id && (o.lv === 'co' || o.lv === 'team'));
  var h = '<div class="ppform">';
  if (adm)
    h +=
      '<label>단계 <select class="inp" id="pf-lv">' +
      ['co', 'team', 'me']
        .map(
          (k) =>
            '<option value="' +
            k +
            '"' +
            (f.lv === k ? ' selected' : '') +
            '>' +
            (k === 'me' ? '나의' : LV[k]) +
            ' OKR</option>',
        )
        .join('') +
      '</select></label>';
  if (f.lv === 'team')
    h +=
      '<label>팀 <input class="inp" id="pf-team" list="pf-teams" maxlength="20" value="' +
      esc(f.team || '') +
      '"><datalist id="pf-teams">' +
      teams()
        .map((t) => '<option value="' + esc(t) + '">')
        .join('') +
      '</datalist></label>';
  if (adm)
    h +=
      '<label>담당 <select class="inp" id="pf-owner">' +
      staffList()
        .map(
          (e) =>
            '<option value="' + esc(e) + '"' + (f.owner === e ? ' selected' : '') + '>' + esc(sname(e)) + '</option>',
        )
        .join('') +
      '</select></label>';
  h +=
    '<label>목표 (O) <input class="inp" id="pf-title" maxlength="120" value="' +
    esc(f.title || '') +
    '" placeholder="예) 단골이 늘어나는 매장"></label>';
  if (f.lv !== 'co')
    h +=
      '<label>상위 목표 연결 <select class="inp" id="pf-parent"><option value="">연결 안 함</option>' +
      parents
        .map(
          (o) =>
            '<option value="' +
            esc(o.id) +
            '"' +
            (f.parent === o.id ? ' selected' : '') +
            '>' +
            LV[o.lv] +
            ' · ' +
            esc(o.title) +
            '</option>',
        )
        .join('') +
      '</select></label>';
  /* 참여자: 같이 보는 사람 (개인 OKR 도 보여요 · 고치기·체크인은 담당만) */
  var pp = f.pp || [],
    own = adm ? f.owner || S.email : S.email;
  h +=
    '<p class="lbl">참여자 <span class="muted">· 함께 확인하고 댓글을 남겨요 (수정·체크인은 담당만)</span></p><div class="chips okpp">' +
    staffList()
      .filter((e) => e !== own)
      .map(
        (e) =>
          '<button class="chip" data-act="pppp" data-v="' +
          esc(e) +
          '" aria-pressed="' +
          (pp.indexOf(e) >= 0) +
          '">' +
          esc(sname(e)) +
          '</button>',
      )
      .join('') +
    '</div>';
  h += '<p class="lbl">핵심 결과 (KR)</p>';
  (f.krs || []).forEach(function (kr, i) {
    h +=
      '<div class="ppkrf" data-i="' +
      i +
      '"><input class="inp kt" maxlength="100" placeholder="예) 재방문 고객 비율" value="' +
      esc(kr.t) +
      '"><div class="row"><select class="inp kk" aria-label="종류">' +
      Object.keys(KK)
        .map((k) => '<option value="' + k + '"' + (kr.k === k ? ' selected' : '') + '>' + KK[k] + '</option>')
        .join('') +
      '</select>' +
      (kr.k === 'done'
        ? ''
        : '<input class="inp ks" type="number" aria-label="시작값" placeholder="시작" value="' +
          esc(kr.s) +
          '"><span>→</span><input class="inp kg" type="number" aria-label="목표값" placeholder="목표" value="' +
          esc(kr.g) +
          '">') +
      '<button class="btn sm ghost" data-act="ppkrdel" data-v="' +
      i +
      '" aria-label="KR 삭제">' +
      ic('x') +
      '</button></div>' +
      (kr.k === 'done'
        ? ''
        : '<label class="small">값 가져오기 <select class="inp ka">' +
          Object.keys(AUTO)
            .map(
              (k) =>
                '<option value="' + k + '"' + ((kr.auto || '') === k ? ' selected' : '') + '>' + AUTO[k] + '</option>',
            )
            .join('') +
          '</select></label>') +
      '<label class="small">프로젝트 연결 <select class="inp kp"><option value="">없음</option>' +
      S.channels
        .filter((x) => x.kind === 'proj' && !x.done && (x.mem || []).indexOf(S.email) >= 0)
        .map(
          (x) =>
            '<option value="' +
            esc(x.id) +
            '"' +
            (kr.pj === x.id ? ' selected' : '') +
            '>▦ ' +
            esc(x.name) +
            '</option>',
        )
        .join('') +
      '</select></label></div>';
  });
  if ((f.krs || []).length < 6)
    h += '<button class="btn sm ghost" data-act="ppkradd">' + ic('plus') + ' KR 추가</button>';
  h +=
    '<div class="row"><button class="btn ghost" data-act="ppfcancel">취소</button><span class="sp"></span><button class="btn" data-act="ppokrsave">저장</button></div></div>';
  return h;
}
/* 입력칸 값을 P.f 로 (다시 그리기 전에) */
function readForm() {
  var f = P.f;
  if (!f) return;
  var g = (id) => document.getElementById(id);
  if (g('pf-lv')) f.lv = g('pf-lv').value;
  if (g('pf-team')) f.team = g('pf-team').value.trim();
  if (g('pf-owner')) f.owner = g('pf-owner').value;
  if (g('pf-title')) f.title = g('pf-title').value;
  if (g('pf-parent')) f.parent = g('pf-parent').value;
  document.querySelectorAll('.ppkrf').forEach(function (el) {
    var kr = f.krs[+el.getAttribute('data-i')];
    if (!kr) return;
    var q = (c) => el.querySelector('.' + c);
    kr.t = q('kt').value;
    kr.k = q('kk').value;
    if (q('ks')) kr.s = q('ks').value === '' ? 0 : +q('ks').value;
    if (q('kg')) kr.g = q('kg').value === '' ? 0 : +q('kg').value;
    kr.auto = q('ka') ? q('ka').value : '';
    kr.pj = q('kp') ? q('kp').value : '';
  });
}
function okrSave() {
  readForm();
  var f = P.f,
    adm = isAdmin();
  var title = String(f.title || '').trim();
  if (!title) return toast('목표를 입력해 주세요.');
  var krs = (f.krs || [])
    .filter((k) => String(k.t || '').trim())
    .map(function (k) {
      var o = {
        id: k.id,
        t: String(k.t).trim().slice(0, 100),
        k: KK[k.k] ? k.k : 'num',
        s: +k.s || 0,
        g: +k.g || 0,
        c: k.c == null || k.c === '' ? +k.s || 0 : k.c,
        conf: k.conf || '',
        auto: k.k === 'done' ? '' : k.auto || '',
        pj: k.pj || '',
      };
      if (o.k === 'done') o.c = !!k.c && k.c !== 0;
      return o;
    });
  if (!krs.length) return toast('핵심 결과(KR)를 하나 이상 입력해 주세요.');
  if (!adm) f.lv = 'me';
  if (f.lv === 'team' && !f.team) return toast('팀 이름을 입력해 주세요.');
  var d = {
    lv: f.lv,
    team: f.lv === 'team' ? f.team : '',
    owner: adm ? f.owner || S.email : S.email,
    vis: f.lv === 'me' ? 'me' : 'all',
    cyc: f.cyc,
    title: title.slice(0, 120),
    parent: f.lv === 'co' ? '' : f.parent || '',
    krs: krs,
  };
  d.pp = (f.pp || []).filter((e) => e !== d.owner).slice(0, 20);
  if (held('okr')) return;
  var old = f.id && okr(f.id),
    nref = f.id ? dref('okr/' + f.id) : dcol('okr').doc();
  var p = f.id ? nref.update(d) : nref.set(Object.assign(d, { st: 'on', by: S.u.uid, at: FV.serverTimestamp() }));
  hold('okr', p).then(function () {
    var why = old ? okrDiff(old, d) : 'OKR 을 만들었어요';
    if (why) okrLog(nref.id, old ? 'edit' : 'new', why);
    toast('저장했어요');
    P.f = null;
    render();
  }, fail);
}

/* ── 체크인 ── */
function ckFormHTML() {
  var o = okr(P.ckf);
  if (!o) return '';
  var h = '<div class="ppform"><p><b>' + esc(o.title) + '</b></p>';
  (o.krs || []).forEach(function (kr) {
    h +=
      '<div class="ppckf" data-kr="' +
      esc(kr.id) +
      '"><span class="ppkt">' +
      esc(kr.t) +
      '</span><div class="row">' +
      (kr.auto
        ? '<span class="small muted">자동 ' + fmtV(kr, krVal(o, kr)) + '</span>'
        : kr.k === 'done'
          ? '<label class="row small"><input type="checkbox" class="cv"' + (kr.c ? ' checked' : '') + '> 완료</label>'
          : '<input class="inp cv" type="number" aria-label="지금 값" value="' +
            esc(kr.c) +
            '"><span class="small muted">/ ' +
            fmtV(kr, kr.g) +
            '</span>') +
      '<span class="sp"></span>' +
      ['g', 'y', 'r']
        .map(
          (c) =>
            '<button class="btn sm ghost ppconf" data-act="ppconf" data-v="' +
            c +
            '" aria-pressed="' +
            ((kr.conf || 'g') === c) +
            '" aria-label="자신감 ' +
            { g: '높음', y: '보통', r: '낮음' }[c] +
            '">' +
            CONF[c] +
            '</button>',
        )
        .join('') +
      '</div></div>';
  });
  h +=
    '<label>이번 주 요약 <textarea class="inp" id="ck-note" maxlength="500" placeholder="무엇을 했고, 다음 주엔 무엇을 할지"></textarea></label>' +
    '<label>장애 요인 (선택) <input class="inp" id="ck-block" maxlength="200" placeholder="도움이 필요한 것"></label>' +
    '<div class="row"><button class="btn ghost" data-act="ppfcancel">취소</button><span class="sp"></span><button class="btn" data-act="ppcksave" data-v="' +
    esc(o.id) +
    '">체크인 저장</button></div></div>';
  return h;
}
function ckSave(id) {
  var o = okr(id);
  if (!o || held('okrck')) return;
  var vals = [],
    krs = (o.krs || []).map(function (kr) {
      var el = document.querySelector('.ppckf[data-kr="' + kr.id + '"]');
      if (!el) return kr;
      var cv = el.querySelector('.cv'),
        cf = el.querySelector('.ppconf[aria-pressed="true"]'),
        n = Object.assign({}, kr);
      if (cv) n.c = cv.type === 'checkbox' ? cv.checked : cv.value === '' ? 0 : +cv.value;
      n.conf = cf ? cf.getAttribute('data-v') : 'g';
      vals.push({ kr: kr.id, v: kr.auto ? krVal(o, kr) : n.c, conf: n.conf });
      return n;
    });
  var note = ((document.getElementById('ck-note') || {}).value || '').trim().slice(0, 500),
    block = ((document.getElementById('ck-block') || {}).value || '').trim().slice(0, 200);
  var bt = db.batch();
  bt.update(dref('okr/' + id), { krs: krs });
  bt.set(dcol('okrck').doc(), {
    okr: id,
    owner: o.owner,
    vis: o.vis,
    pp: o.pp || [],
    cyc: o.cyc,
    wk: wkOf(today()),
    vals: vals,
    note: note,
    block: block,
    by: S.u.uid,
    at: FV.serverTimestamp(),
  });
  hold('okrck', bt.commit()).then(function () {
    toast('체크인을 저장했어요');
    P.ckf = null;
    render();
  }, fail);
}

export { okrFormHTML, ckFormHTML, readForm, okrSave, ckSave, okrLog };
