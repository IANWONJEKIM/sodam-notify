/* ⚡ 워크플로 (3단계) — 관리 화면에서 만들고(관리자), 채널 머리 ⚡ 에서 바로가기로 시작(직원)
   데이터·실행 규칙은 functions/wf.js 맨 위 설명 그대로. 앱은 wf/{id} 를 쓰고(관리자) 바로가기는 서버 wfRun 을 불러요. */
import { held, hold } from './once.js';
import { on as featOn } from './feat.js';
import { listen, unlisten } from './listen.js';
import { onActs } from './acts.js';
import { S, UN, narrow, chan, userOfEmail, nameOf } from './state.js';
import { fns } from './firebase.js';
import { dcol } from './store.js';
import { esc, toast, errMsg, EMO } from './util.js';
import { ic } from './ui/icons.js';
import { render, renderOverlay } from './redraw.js';
import { startHooks, ensureWfHook, hookOfWf, howHTML } from './hooks.js';

var ON = false;
var WD = ['일', '월', '화', '수', '목', '금', '토'];
var TRIG = [
  ['sched', '⏰ 정해진 시각', '매주 선택한 요일·시각에'],
  ['react', '😀 이모지 반응', '메시지에 그 이모지가 달리면'],
  ['join', '👋 새 멤버', '채널에 누가 들어오면'],
  ['manual', '⚡ 바로가기', '직원이 채널 ⚡ 에서 시작 (양식)'],
  ['hook', '🔗 웹훅', '다른 서비스가 주소로 보내면'],
];
var ACT = [
  ['msg', '💬 메시지 보내기'],
  ['form', '📝 양식 받기'],
  ['todo', '✅ 할 일 만들기'],
  ['note', '🔔 알림 보내기'],
];
var FT = [
  ['text', '짧은 글'],
  ['long', '긴 글'],
  ['pick', '선택'],
  ['date', '날짜'],
];
var DUE = [
  ['', '기한 없음'],
  ['0', '오늘'],
  ['1', '내일'],
  ['3', '3일 뒤'],
  ['7', '7일 뒤'],
];

function startWf() {
  if (ON || !S.u) return;
  ON = true;
  listen(
    'app:wf',
    dcol('wf'),
    function (s) {
      S.wfs = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      if (S.view && (S.view.k === 'admin' || S.view.k === 'c')) render();
    },
    function () {},
  );
  UN.push(function () {
    unlisten('app:wf');
    ON = false;
    S.wfs = [];
  });
}
function wfs() {
  return S.wfs || [];
}
function trigTxt(t) {
  t = t || {};
  var c = t.cid ? chan(t.cid) : null,
    cn = c ? '#' + c.name : '모든 채널';
  if (t.k === 'sched')
    return (
      '⏰ ' +
      (t.days || [])
        .slice()
        .sort(function (a, b) {
          return ((a + 6) % 7) - ((b + 6) % 7);
        })
        .map(function (d) {
          return WD[d];
        })
        .join('·') +
      ' ' +
      (t.time || '')
    );
  if (t.k === 'react') return (EMO.filter((e) => e[0] === t.emo)[0] || ['', '😀'])[1] + ' 반응 · ' + cn;
  if (t.k === 'join') return '👋 새 멤버 · ' + cn;
  if (t.k === 'hook') return '🔗 웹훅' + (c ? ' · 기본 ' + cn : '');
  return '⚡ 바로가기 · ' + cn;
}

/* ── 관리 화면 카드 ── */
function wfAdminHTML() {
  startWf();
  var L = wfs()
    .slice()
    .sort(function (a, b) {
      return String(a.name).localeCompare(String(b.name), 'ko');
    });
  return (
    '<div class="card" id="wfadm"><h3>⚡ 워크플로 <span class="small muted">시작 조건 → 동작</span></h3>' +
    '<div class="row"><button class="btn" data-act="wfnew">' +
    ic('plus') +
    ' 새 워크플로</button></div>' +
    (L.length
      ? L.map(function (w) {
          return (
            '<div class="srow wfrow"><div class="who"><b>' +
            esc(w.name) +
            (w.on ? '' : ' <span class="pill">꺼짐</span>') +
            '</b><span class="small muted">' +
            esc(trigTxt(w.trig)) +
            ' → ' +
            (w.acts || [])
              .map(function (a) {
                return (ACT.filter((x) => x[0] === a.k)[0] || ['', ''])[1].split(' ')[0];
              })
              .join(' ') +
            ' · ' +
            (w.runs || 0) +
            '번 실행' +
            (w.lastErr ? ' · ⚠ ' + esc(w.lastErr) : '') +
            '</span></div><button class="btn sm ghost" data-act="wfon" data-id="' +
            esc(w.id) +
            '">' +
            (w.on ? '끄기' : '켜기') +
            '</button><button class="btn sm ghost" data-act="wfedit" data-id="' +
            esc(w.id) +
            '">수정</button></div>'
          );
        }).join('')
      : '<p class="small muted" style="margin:0">예: 매주 월 10시에 #전체에 "주간 회의 안건을 올려 주세요" · ✅ 반응을 달면 그 사람 할 일로 · 새 멤버에게 환영 인사 · ⚡ 비품 요청 양식</p>') +
    '</div>'
  );
}

/* ── 편집 화면 ── */
function blank() {
  return {
    name: '',
    on: true,
    trig: { k: 'sched', cid: '', days: [1], time: '10:00', emo: 'ok' },
    acts: [{ k: 'msg', cid: '', text: '' }],
  };
}
function openEdit(id) {
  var w = id
    ? wfs().filter(function (x) {
        return x.id === id;
      })[0]
    : null;
  S.wfe = JSON.parse(JSON.stringify(w || blank()));
  S.wfe.trig = Object.assign({ cid: '', days: [1], time: '10:00', emo: 'ok' }, S.wfe.trig || {});
  S.wfe.id = id || '';
  S.wfdel = false;
  S.view = { k: 'wfed' };
  S.pane = 'conv';
  render();
}
function chOpts(cur, first) {
  var L = (S.channels || []).filter(function (c) {
    return !c.gone;
  });
  var miss = cur && !L.some((c) => c.id === cur);
  return (
    '<option value="">' +
    (first || '선택') +
    '</option>' +
    (miss ? '<option value="' + esc(cur) + '" selected>(삭제된 채널)</option>' : '') +
    L.map(function (c) {
      return (
        '<option value="' +
        esc(c.id) +
        '"' +
        (cur === c.id ? ' selected' : '') +
        '>' +
        (c.kind === 'proj' ? '▦ ' : c.priv ? '🔒 ' : '# ') +
        esc(c.name) +
        '</option>'
      );
    }).join('')
  );
}
function whoOpts(cur, withP) {
  var L = Object.keys(S.staff || {})
    .filter(function (e) {
      return S.staff[e].active !== false && userOfEmail(e);
    })
    .sort(function (a, b) {
      return String(S.staff[a].name).localeCompare(String(S.staff[b].name), 'ko');
    });
  var miss = cur && cur !== 'p' && !L.some((e) => userOfEmail(e) === cur);
  return (
    '<option value="">선택</option>' +
    (withP ? '<option value="p"' + (cur === 'p' ? ' selected' : '') + '>시작한 사람</option>' : '') +
    (miss ? '<option value="' + esc(cur) + '" selected>(없는 사람)</option>' : '') +
    L.map(function (e) {
      var u = userOfEmail(e);
      return '<option value="' + esc(u) + '"' + (cur === u ? ' selected' : '') + '>' + esc(nameOf(u)) + '</option>';
    }).join('')
  );
}
function sel(path, opts) {
  return '<select class="inp" data-wfp="' + path + '">' + opts + '</select>';
}
function opt(L, cur) {
  return L.map(function (x) {
    return '<option value="' + x[0] + '"' + (String(cur) === x[0] ? ' selected' : '') + '>' + x[1] + '</option>';
  }).join('');
}
function hasPerson(k) {
  return k === 'react' || k === 'join' || k === 'manual';
}
function actHTML(a, i, n, tk) {
  var p = 'acts.' + i + '.',
    head =
      '<div class="wfact-hd"><b>' +
      (i + 1) +
      '. ' +
      (ACT.filter((x) => x[0] === a.k)[0] || ['', ''])[1] +
      '</b><span class="sp"></span>' +
      (i > 0 ? '<button class="btn sm ghost" data-act="wfmv" data-v="' + i + ':-1" aria-label="위로">↑</button>' : '') +
      (i < n - 1
        ? '<button class="btn sm ghost" data-act="wfmv" data-v="' + i + ':1" aria-label="아래로">↓</button>'
        : '') +
      '<button class="btn sm ghost" data-act="wfrm" data-v="' +
      i +
      '" aria-label="이 동작 삭제">' +
      ic('x') +
      '</button></div>',
    b = '';
  if (a.k === 'msg')
    b =
      '<label class="wff"><span>보낼 채널</span>' +
      sel(p + 'cid', chOpts(a.cid, hasPerson(tk) ? '시작된 채널' : tk === 'hook' ? '기본 채널' : '')) +
      '</label><label class="wff"><span>메시지 내용</span><textarea class="inp" rows="3" data-wfp="' +
      p +
      'text" placeholder="예: {사람}님 환영해요! 👋">' +
      esc(a.text || '') +
      '</textarea></label>';
  else if (a.k === 'form')
    b =
      '<label class="wff"><span>양식 제목</span><input class="inp" data-wfp="' +
      p +
      'title" value="' +
      esc(a.title || '') +
      '" placeholder="예: 비품 요청"></label>' +
      (a.fields || [])
        .map(function (f, j) {
          var q = p + 'fields.' + j + '.';
          return (
            '<div class="wffld"><input class="inp" data-wfp="' +
            q +
            'l" value="' +
            esc(f.l || '') +
            '" placeholder="질문 ' +
            (j + 1) +
            ' (예: 품목)" aria-label="질문 이름">' +
            sel(q + 't', opt(FT, f.t || 'text')) +
            '<label class="small wfreq"><input type="checkbox" data-wfp="' +
            q +
            'req"' +
            (f.req ? ' checked' : '') +
            '> 필수</label><button class="btn sm ghost" data-act="wffrm" data-v="' +
            i +
            ':' +
            j +
            '" aria-label="질문 삭제">' +
            ic('x') +
            '</button>' +
            (f.t === 'pick'
              ? '<input class="inp wfopt" data-wfp="' +
                q +
                'os" value="' +
                esc(f.os != null ? f.os : (f.o || []).join(', ')) +
                '" placeholder="선택할 것 (쉼표로: 종이백, 테이프, 영수증 용지)">'
              : '') +
            '</div>'
          );
        })
        .join('') +
      '<button class="btn sm ghost" data-act="wffadd" data-v="' +
      i +
      '">' +
      ic('plus') +
      ' 질문 추가</button>';
  else if (a.k === 'todo')
    b =
      '<label class="wff"><span>누구에게</span>' +
      sel(p + 'who', whoOpts(a.who || (hasPerson(tk) ? 'p' : ''), hasPerson(tk))) +
      '</label><label class="wff"><span>할 일</span><input class="inp" data-wfp="' +
      p +
      'title" value="' +
      esc(a.title || '') +
      '" placeholder="예: {품목} 채워 넣기"></label><label class="wff"><span>기한</span>' +
      sel(p + 'due', opt(DUE, a.due == null ? '' : a.due)) +
      '</label>';
  else if (a.k === 'note')
    b =
      '<label class="wff"><span>누구에게</span>' +
      sel(p + 'who', whoOpts(a.who || (hasPerson(tk) ? 'p' : ''), hasPerson(tk))) +
      '</label><label class="wff"><span>알림 글</span><input class="inp" data-wfp="' +
      p +
      'text" value="' +
      esc(a.text || '') +
      '" placeholder="예: 마감 체크리스트를 확인해 주세요"></label>';
  return '<div class="wfact">' + head + b + '</div>';
}
function wfEditHTML() {
  startWf();
  startHooks();
  var w = S.wfe;
  if (!w) return '<div class="empty">워크플로를 불러오는 중…</div>';
  var t = w.trig,
    tb;
  if (t.k === 'sched')
    tb =
      '<div class="wff"><span>요일</span><div class="chips">' +
      [1, 2, 3, 4, 5, 6, 0]
        .map(function (d) {
          return (
            '<button class="chip" data-act="wfday" data-v="' +
            d +
            '" aria-pressed="' +
            ((t.days || []).indexOf(d) >= 0) +
            '">' +
            WD[d] +
            '</button>'
          );
        })
        .join('') +
      '</div></div><label class="wff"><span>시각</span><input class="inp" type="time" data-wfp="trig.time" value="' +
      esc(t.time || '10:00') +
      '"></label>';
  else if (t.k === 'react')
    tb =
      '<label class="wff"><span>어느 채널</span>' +
      sel('trig.cid', chOpts(t.cid, '모든 채널')) +
      '</label><div class="wff"><span>이모지</span><div class="chips">' +
      EMO.map(function (e) {
        return (
          '<button class="chip" data-act="wfemo" data-v="' +
          e[0] +
          '" aria-pressed="' +
          (t.emo === e[0]) +
          '">' +
          e[1] +
          '</button>'
        );
      }).join('') +
      '</div></div>';
  else if (t.k === 'join')
    tb = '<label class="wff"><span>어느 채널</span>' + sel('trig.cid', chOpts(t.cid, '')) + '</label>';
  else if (t.k === 'hook') {
    var hk = w.id ? hookOfWf(w.id) : null;
    tb =
      '<label class="wff"><span>기본 채널 (메시지를 ‘기본 채널’로 보낼 때)</span>' +
      sel('trig.cid', chOpts(t.cid, '없음')) +
      '</label>' +
      (hk
        ? howHTML(hk)
        : '<p class="small muted" style="margin:0">저장하면 이 워크플로 전용 주소가 생겨요. 주소는 여기와 관리 화면 ‘🔗 수신 웹훅’에서 볼 수 있어요.</p>');
  } else
    tb =
      '<label class="wff"><span>⚡ 를 보여 줄 채널</span>' + sel('trig.cid', chOpts(t.cid, '모든 채널')) + '</label>';
  var acts = w.acts || [],
    canForm = t.k === 'manual' && !acts.some((a) => a.k === 'form');
  return (
    '<div class="page wfed"><div class="card"><label class="wff"><span>이름</span><input class="inp" data-wfp="name" maxlength="40" value="' +
    esc(w.name) +
    '" placeholder="예: 주간 회의 알림"></label>' +
    '<label class="small"><input type="checkbox" data-wfp="on"' +
    (w.on ? ' checked' : '') +
    '> 켜기</label></div>' +
    '<div class="card"><h3>1. 시작 조건</h3><div class="wftrig">' +
    TRIG.map(function (x) {
      return (
        '<button class="wftk" data-act="wftrig" data-v="' +
        x[0] +
        '" aria-pressed="' +
        (t.k === x[0]) +
        '"><b>' +
        x[1] +
        '</b><span class="small muted">' +
        x[2] +
        '</span></button>'
      );
    }).join('') +
    '</div>' +
    tb +
    '</div><div class="card"><h3>2. 동작 <span class="small muted">위에서부터 차례로</span></h3>' +
    acts
      .map(function (a, i) {
        return actHTML(a, i, acts.length, t.k);
      })
      .join('') +
    '<div class="chips">' +
    ACT.filter(function (x) {
      return x[0] !== 'form' || canForm;
    })
      .map(function (x) {
        return '<button class="chip" data-act="wfadd" data-v="' + x[0] + '">+ ' + x[1] + '</button>';
      })
      .join('') +
    '</div><p class="small muted" style="margin:0">글 속에 쓸 수 있는 것: <code>{사람}</code> 시작한 사람(@멘션) · <code>{채널}</code> · <code>{날짜}</code>' +
    (t.k === 'manual' ? ' · <code>{답변}</code> 양식 답 전체 · <code>{질문 이름}</code> 그 질문의 답' : '') +
    (t.k === 'hook' ? ' · <code>{답변}</code> 받은 칸 전체 · <code>{칸 이름}</code> 그 칸의 값' : '') +
    '</p></div><div class="obtns"><button class="btn" data-act="wfsave">저장</button>' +
    (w.id
      ? '<button class="btn ' +
        (S.wfdel ? 'danger' : 'ghost') +
        '" data-act="wfdel">' +
        (S.wfdel ? '삭제 확인' : '삭제') +
        '</button>'
      : '') +
    '</div></div>'
  );
}
/* 입력칸 → S.wfe (다시 그리지 않아서 쓰던 글이 끊기지 않아요) */
function setPath(o, path, v) {
  var p = path.split('.');
  for (var i = 0; i < p.length - 1; i++) o = o[p[i]];
  o[p[p.length - 1]] = v;
}
document.addEventListener('input', onInput);
document.addEventListener('change', onInput);
function onInput(ev) {
  var t = ev.target,
    p = t.getAttribute && t.getAttribute('data-wfp');
  if (!p || !S.wfe) return;
  setPath(S.wfe, p, t.type === 'checkbox' ? t.checked : t.value);
  /* 고르기 칸으로 바꾸면 고를 것 칸이 보여야 해서 다시 그려요 */
  if (ev.type === 'change' && /\.t$/.test(p) && t.tagName === 'SELECT') render();
}
function check(w) {
  var t = w.trig,
    acts = w.acts || [];
  if (!String(w.name).trim()) return '이름을 입력해 주세요';
  if (t.k === 'sched' && (!(t.days || []).length || !/^\d\d:\d\d$/.test(t.time || '')))
    return '요일과 시각을 선택해 주세요';
  if (t.k === 'react' && !t.emo) return '이모지를 선택해 주세요';
  if (t.k === 'join' && !t.cid) return '채널을 선택해 주세요';
  if (!acts.some((a) => a.k !== 'form')) return '동작을 하나 이상 추가해 주세요';
  for (var i = 0; i < acts.length; i++) {
    var a = acts[i],
      n = i + 1 + '번 동작: ';
    if (a.k === 'msg' && !String(a.text || '').trim()) return n + '메시지 내용을 입력해 주세요';
    if (a.k === 'msg' && !a.cid && !hasPerson(t.k) && !(t.k === 'hook' && t.cid))
      return n + '보낼 채널을 선택해 주세요';
    if ((a.k === 'todo' || a.k === 'note') && !a.who) return n + '받는 사람을 선택해 주세요';
    if ((a.k === 'todo' || a.k === 'note') && a.who === 'p' && !hasPerson(t.k))
      return n + '정해진 시각에는 시작한 사람이 없어요. 사람을 선택해 주세요';
    if (a.k === 'todo' && !String(a.title || '').trim()) return n + '할 일을 입력해 주세요';
    if (a.k === 'note' && !String(a.text || '').trim()) return n + '알림 글을 입력해 주세요';
    if (a.k === 'form') {
      if (t.k !== 'manual') return '양식은 ⚡ 바로가기에서만 쓸 수 있어요';
      if (!(a.fields || []).length) return n + '질문을 하나 이상 추가해 주세요';
      var seen = {};
      for (var j = 0; j < a.fields.length; j++) {
        var f = a.fields[j],
          fl = String(f.l || '').trim();
        if (!fl) return n + (j + 1) + '번 질문 이름을 입력해 주세요';
        if (seen[fl]) return n + '질문 이름 "' + fl + '"이 겹쳐요';
        seen[fl] = 1;
        if (f.t === 'pick' && !(f.o || []).length) return n + f.l + ': 선택 항목을 입력해 주세요';
      }
    }
  }
  return '';
}
function clean(w) {
  var t = w.trig,
    o = { name: String(w.name).trim().slice(0, 40), on: !!w.on, trig: { k: t.k } };
  if (t.k === 'sched') {
    o.trig.days = (t.days || []).slice().sort();
    o.trig.time = t.time;
  } else o.trig.cid = t.cid || '';
  if (t.k === 'react') o.trig.emo = t.emo;
  o.acts = (w.acts || []).map(function (a) {
    if (a.k === 'msg') return { k: 'msg', cid: a.cid || '', text: String(a.text || '').slice(0, 2000) };
    if (a.k === 'todo')
      return {
        k: 'todo',
        who: a.who,
        title: String(a.title || '').slice(0, 120),
        due: a.due == null ? '' : String(a.due),
      };
    if (a.k === 'note') return { k: 'note', who: a.who, text: String(a.text || '').slice(0, 300) };
    return {
      k: 'form',
      title: String(a.title || '').slice(0, 60),
      fields: (a.fields || []).map(function (f) {
        return { l: String(f.l).trim().slice(0, 40), t: f.t || 'text', o: f.o || [], req: !!f.req };
      }),
    };
  });
  return o;
}
function saveWf(btn) {
  var w = S.wfe;
  /* 고를 것(쉼표 글) → 목록 */
  (w.acts || []).forEach(function (a) {
    (a.fields || []).forEach(function (f) {
      if (f.os != null)
        f.o = String(f.os)
          .split(/[,，]/)
          .map((x) => x.trim())
          .filter(Boolean)
          .slice(0, 20);
    });
  });
  var err = check(w);
  if (err) return toast(err);
  var o = clean(w);
  o.at = Date.now();
  if (held('wf')) return;
  btn.disabled = true;
  var p = w.id
    ? dcol('wf').doc(w.id).update(o)
    : dcol('wf').add(Object.assign(o, { by: S.u.uid, runs: 0, lastRun: 0, lastErr: '', lastKey: '' }));
  hold('wf', p)
    .then(function (ref) {
      /* 웹훅으로 시작하면 전용 주소를 만들어 둬요 */
      return o.trig.k === 'hook' ? ensureWfHook(w.id || ref.id, o.name) : null;
    })
    .then(
      function () {
        toast('워크플로를 저장했어요' + (o.trig.k === 'hook' ? ' · 주소는 🔗 수신 웹훅에서' : ''));
        S.wfe = null;
        S.view = { k: 'admin' };
        render();
        setTimeout(function () {
          var e = document.getElementById('wfadm');
          if (e) e.scrollIntoView({ block: 'start' });
        }, 50);
      },
      function (e) {
        btn.disabled = false;
        toast('저장하지 못했어요 · ' + errMsg(e));
      },
    );
}

/* ── 채널 ⚡ 바로가기 ── */
function shortcuts(cid) {
  return wfs().filter(function (w) {
    return w.on && w.trig && w.trig.k === 'manual' && (!w.trig.cid || w.trig.cid === cid);
  });
}
function wfBtnHTML(c) {
  startWf();
  if (!c || !featOn('wf') || !shortcuts(c.id).length) return '';
  return (
    '<button class="btn sm ghost" data-act="wfpick" data-id="' +
    esc(c.id) +
    '" aria-label="워크플로 바로가기" title="워크플로 바로가기">⚡' +
    (narrow() ? '' : ' 워크플로') +
    '</button>'
  );
}
function formOf(w) {
  return (w.acts || []).filter(function (a) {
    return a.k === 'form';
  })[0];
}
function wfSheetHTML() {
  if (S.wfp) {
    var L = shortcuts(S.wfp.cid);
    return (
      '<div class="ovbg" data-act="wfclose"></div><div class="dlg wfdlg" role="dialog" aria-label="워크플로 바로가기"><div class="dlg-hd"><h3>⚡ 워크플로</h3><button class="btn sm ghost" data-act="wfclose">닫기</button></div><div class="plist">' +
      L.map(function (w) {
        var f = formOf(w);
        return (
          '<button data-act="wfgo" data-id="' +
          esc(w.id) +
          '"><span class="nm"><b>' +
          esc(w.name) +
          '</b>' +
          (f ? '<span class="small muted"> · 📝 ' + esc(f.title || '양식') + '</span>' : '') +
          '</span></button>'
        );
      }).join('') +
      '</div></div>'
    );
  }
  if (!S.wff) return '';
  var w = wfs().filter((x) => x.id === S.wff.id)[0],
    f = w && formOf(w);
  if (!w) return '';
  return (
    '<div class="ovbg" data-act="wfclose"></div><div class="dlg wfdlg" role="dialog" aria-label="' +
    esc(w.name) +
    '"><div class="dlg-hd"><h3>' +
    esc((f && f.title) || w.name) +
    '</h3><button class="btn sm ghost" data-act="wfclose">닫기</button></div><div class="wfform">' +
    (f ? f.fields : [])
      .map(function (q, i) {
        var id = 'wff-' + i,
          lab = '<span>' + esc(q.l) + (q.req ? ' <b class="req">*</b>' : '') + '</span>';
        if (q.t === 'long')
          return '<label class="wff">' + lab + '<textarea class="inp" rows="3" id="' + id + '"></textarea></label>';
        if (q.t === 'pick')
          return (
            '<label class="wff">' +
            lab +
            '<select class="inp" id="' +
            id +
            '"><option value="">선택</option>' +
            (q.o || [])
              .map(function (o) {
                return '<option>' + esc(o) + '</option>';
              })
              .join('') +
            '</select></label>'
          );
        return (
          '<label class="wff">' +
          lab +
          '<input class="inp" id="' +
          id +
          '" type="' +
          (q.t === 'date' ? 'date' : 'text') +
          '" maxlength="1000"></label>'
        );
      })
      .join('') +
    '<p class="small err" id="wff-err"></p></div><div class="row"><span class="sp"></span><button class="btn ghost" data-act="wfclose">취소</button><button class="btn" data-act="wfsend">' +
    (f ? '보내기' : '시작하기') +
    '</button></div></div>'
  );
}
function sendForm(btn) {
  var w = wfs().filter((x) => x.id === S.wff.id)[0],
    f = w && formOf(w),
    ans = {},
    miss = '';
  if (!w) return;
  (f ? f.fields : []).forEach(function (q, i) {
    var e = document.getElementById('wff-' + i),
      v = e ? String(e.value || '').trim() : '';
    if (q.req && !v && !miss) miss = q.l;
    ans[q.l] = v;
  });
  var er = document.getElementById('wff-err');
  if (miss) {
    if (er) er.textContent = miss + ' 칸을 채워 주세요';
    return;
  }
  btn.disabled = true;
  btn.textContent = '보내는 중…';
  fns
    .httpsCallable('wfRun')({ id: w.id, cid: S.wff.cid, ans: ans })
    .then(
      function () {
        S.wff = null;
        renderOverlay();
        toast('⚡ ' + w.name + ' · 보냈어요');
      },
      function (e) {
        btn.disabled = false;
        btn.textContent = f ? '보내기' : '시작하기';
        if (er) er.textContent = (e && e.message) || errMsg(e);
      },
    );
}

/* ── 동작 ── */
function wfActs(a, b, id, v) {
  if (a === 'wfnew') return (openEdit(''), true);
  if (a === 'wfedit') return (openEdit(id), true);
  if (a === 'wfon') {
    var w0 = wfs().filter((x) => x.id === id)[0];
    if (w0)
      dcol('wf')
        .doc(id)
        .update({ on: !w0.on })
        .catch(function (e) {
          toast(errMsg(e));
        });
    return true;
  }
  if (a === 'wfpick') {
    var L = shortcuts(id);
    if (L.length === 1) S.wff = { id: L[0].id, cid: id };
    else S.wfp = { cid: id };
    renderOverlay();
    return true;
  }
  if (a === 'wfgo') {
    if (!S.wfp) return true;
    S.wff = { id: id, cid: S.wfp.cid };
    S.wfp = null;
    renderOverlay();
    return true;
  }
  if (a === 'wfclose') {
    S.wfp = S.wff = null;
    renderOverlay();
    return true;
  }
  if (a === 'wfsend') return (sendForm(b), true);
  var w = S.wfe;
  if (!w) return false;
  if (a === 'wftrig') {
    w.trig.k = v;
    if (v !== 'manual')
      w.acts = w.acts.filter(function (x) {
        return x.k !== 'form';
      });
    w.acts.forEach(function (x) {
      if ((x.k === 'todo' || x.k === 'note') && x.who === 'p' && !hasPerson(v)) x.who = '';
    });
  } else if (a === 'wfday') {
    var d = +v,
      i = w.trig.days.indexOf(d);
    if (i >= 0) w.trig.days.splice(i, 1);
    else w.trig.days.push(d);
  } else if (a === 'wfemo') w.trig.emo = v;
  else if (a === 'wfadd') {
    var nA = { k: v };
    if (v === 'form') {
      nA.title = '';
      nA.fields = [{ l: '', t: 'text', o: [], req: true }];
      w.acts.unshift(nA);
    } else {
      if (v === 'todo' || v === 'note') nA.who = hasPerson(w.trig.k) ? 'p' : '';
      if (v === 'todo') nA.due = '';
      if (v === 'msg') nA.cid = '';
      w.acts.push(nA);
    }
  } else if (a === 'wfrm') w.acts.splice(+v, 1);
  else if (a === 'wfmv') {
    var p = v.split(':'),
      x = +p[0],
      y = x + +p[1],
      t = w.acts[x];
    if (y < 0 || y >= w.acts.length) return true;
    w.acts[x] = w.acts[y];
    w.acts[y] = t;
  } else if (a === 'wffadd')
    (w.acts[+v].fields = w.acts[+v].fields || []).push({ l: '', t: 'text', o: [], req: false });
  else if (a === 'wffrm') {
    var q = v.split(':');
    w.acts[+q[0]].fields.splice(+q[1], 1);
  } else if (a === 'wfsave') return (saveWf(b), true);
  else if (a === 'wfdel') {
    if (!S.wfdel) S.wfdel = true;
    else {
      dcol('wf')
        .doc(w.id)
        .delete()
        .then(function () {
          toast('워크플로를 삭제했어요');
        })
        .catch(function (e) {
          toast(errMsg(e));
        });
      S.wfe = null;
      S.view = { k: 'admin' };
    }
  } else return false;
  render();
  return true;
}

onActs('wf', 110, wfActs);
export { wfAdminHTML, wfEditHTML, wfBtnHTML, wfSheetHTML };
