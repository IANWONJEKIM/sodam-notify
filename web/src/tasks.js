/* 프로젝트 업무 (데이터) · Flow 참고: 업무(큰 틀) → 세부업무
   channels/{cid}/tasks/{tid} {title, memo(내용 4000자, 원제님 2026-12-19 다시 씀), who[Gmail], start, due(YYYY-MM-DD), st, pri, subN, subD, doneAt, by, at, cc}
     st: req 요청 · prog 진행 · fb 피드백 · done 완료 · hold 보류 (예전 todo→요청, doing→진행으로 보여요)
     pri: low 낮음 · mid 보통 · high 높음 · urg 긴급
   └ subs/{sid} {title, who(Gmail|''), due, done, doneBy, doneAt, ord, by, at}
     subN·subD(세부업무 수·끝난 수)는 세부업무를 바꿀 때 같은 묶음(트랜잭션)으로 같이 고쳐요 */
import { listen, unlisten, listening, listenKeys } from './listen.js';
import { db, FV } from './firebase.js';
import { toast, errMsg, ms } from './util.js';
import { convRef, soon, narrow, S } from './state.js';
import { closeThread } from './conv.js';
import { renderCmts } from './ui/board.js';
import { render } from './redraw.js';

function stOf(t) {
  var s = (t && t.st) || 'req';
  return s === 'todo' ? 'req' : s === 'doing' ? 'prog' : s;
}
/* 진척률: 세부업무가 있으면 끝난 비율, 없으면 완료면 100 */
function progOf(t) {
  if (t.subN > 0) return Math.round(((t.subD || 0) / t.subN) * 100);
  return stOf(t) === 'done' ? 100 : 0;
}

/* 업무 번호 (원제님 2026-12-17, 플로우처럼 #12): 새 업무 = 만들 때 no (프로젝트 channels.tn 다음 번호, 트랜잭션) ·
   번호가 없던 예전 업무는 만든 순서로 1, 2, 3… → 새 번호는 그 뒤부터 */
function numMap(list) {
  var m = {},
    i = 0;
  (list || [])
    .slice()
    .sort(function (a, b) {
      return ms(a.at) - ms(b.at);
    })
    .forEach(function (t) {
      m[t.id] = t.no > 0 ? t.no : ++i;
    });
  return m;
}
function nextBase(list) {
  var old = 0,
    mx = 0;
  (list || []).forEach(function (t) {
    if (t.no > 0) mx = Math.max(mx, t.no);
    else old++;
  });
  return Math.max(old, mx);
}
function tk(id) {
  for (var i = 0; i < S.tasks.length; i++) if (S.tasks[i].id === id) return S.tasks[i];
  return null;
}
function tkRef(id) {
  return convRef().collection('tasks').doc(id);
}
function listenTasks() {
  var v = S.view;
  S.tasks = [];
  listen(
    'conv:tasks',
    convRef(v).collection('tasks').orderBy('at'),
    function (s) {
      if (S.view !== v) return;
      S.tasks = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      /* 방금 만든 업무는 서버에 들어가기 전이라 잠깐 목록에 없어요 */
      if (S.task && !tk(S.task) && S.task !== S.tkPend) closeThread(true);
      if (S.tkPend && tk(S.tkPend)) S.tkPend = null;
      soon();
    },
    function (e) {
      toast('업무를 불러오지 못했어요 · ' + errMsg(e));
    },
  );
}
/* 세부업무 듣기: 펼친 업무·열어 둔 업무만 */
function listenSubs(tid) {
  if (listening('conv:sub:' + tid)) return;
  var v = S.view;
  S.subs = S.subs || {};
  listen(
    'conv:sub:' + tid,
    tkRef(tid).collection('subs').orderBy('ord'),
    function (s) {
      if (S.view !== v) return;
      S.subs[tid] = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      soon();
    },
    function (e) {
      toast(errMsg(e));
    },
  );
}
/* 듣고 있는 세부업무의 업무 id 들 */
function subIds() {
  return listenKeys()
    .filter((k) => k.indexOf('conv:sub:') === 0)
    .map((k) => k.slice(9));
}
function stopSubs(tid) {
  subIds().forEach(function (k) {
    if (tid && k !== tid) return;
    unlisten('conv:sub:' + k);
    if (S.subs) delete S.subs[k];
  });
}
/* 지금 보이는 곳(펼친 업무 + 열어 둔 업무)만 남기고 듣기를 멈춰요 */
function keepSubs() {
  subIds().forEach(function (k) {
    if (k !== S.task && k !== S.tkx) stopSubs(k);
  });
  if (S.task) listenSubs(S.task);
  if (S.tkx) listenSubs(S.tkx);
}
function openTask(id, here) {
  unlisten('conv:thread');
  unlisten('conv:tcm');
  S.thread = null;
  S.prof = null;
  S.task = id;
  S.tked = null;
  S.tkdel = null;
  S.tcm = [];
  if (narrow()) S.pane = 'thread';
  else {
    /* PC: 목록 안에서 펼쳐요 (원제님 2026-12-19) · 다른 곳(간트·캘린더·전체 업무·알림)에서 열면 목록으로 와서 그 업무를 보이게 */
    S.tkAnim = id;
    S.tkScroll = id;
    if (!here) {
      S.pjv = 'list';
      S.tkf = 'all';
      S.tks = '';
    }
  }
  keepSubs();
  var v = S.view;
  listen(
    'conv:tcm',
    tkRef(id).collection('cmts').orderBy('at'),
    function (s) {
      if (S.task !== id) return;
      S.tcm = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      renderCmts();
    },
    function (e) {
      toast(errMsg(e));
    },
  );
  if (S.view !== v) return;
  render();
}
function tkUp(id, d) {
  tkRef(id)
    .update(d)
    .catch(function (e) {
      toast('저장하지 못했어요 · ' + errMsg(e));
    });
}
function tkAdd() {
  var t = document.getElementById('tk-title'),
    m = document.getElementById('tk-memo'),
    title = ((t && t.value) || '').trim(),
    memo = ((m && m.value) || '').trim(),
    N = S.tkn || {};
  if (!title) {
    if (t) t.focus();
    return toast('업무 제목을 입력해 주세요.');
  }
  if (N.start && N.due && N.start > N.due) return toast('마감일이 시작일보다 빨라요. 기간을 확인해 주세요.');
  var ref = convRef().collection('tasks').doc(),
    cref = convRef(),
    base0 = nextBase(S.tasks),
    d0 = {
      title: title.slice(0, 200),
      memo: memo.slice(0, 4000),
      who: (N.who || []).slice(),
      start: N.start || '',
      due: N.due || '',
      st: 'req' /* 새 업무는 늘 '요청' */,
      pri: N.pri || 'mid',
      subN: 0,
      subD: 0,
      by: S.u.uid,
      at: FV.serverTimestamp(),
      cc: 0,
    };
  db.runTransaction(function (x) {
    return x.get(cref).then(function (c) {
      var no = Math.max((c.exists && c.data().tn) || 0, base0) + 1;
      x.update(cref, { tn: no });
      x.set(ref, Object.assign({ no: no }, d0));
    });
  })
    /* 번호 규칙을 아직 게시하기 전이면 번호 없이 (예전처럼 만든 순서로 보여요) */
    .catch(function (e) {
      if (e && e.code === 'permission-denied') return ref.set(d0);
      throw e;
    })
    .catch(function (e) {
      toast('추가하지 못했어요 · ' + errMsg(e));
    });
  t.value = '';
  if (m) m.value = '';
  S.tknew = false;
  S.tkn = null;
  /* PC: 만든 업무를 바로 펼쳐서 댓글로 이어가요 */
  if (!narrow()) {
    S.tkPend = ref.id;
    openTask(ref.id, true);
  } else render();
  return ref.id;
}
function tkSt(id, st) {
  tkUp(id, { st: st, doneAt: st === 'done' ? FV.serverTimestamp() : null });
}

/* 세부업무 */
function subRef(tid, sid) {
  return tkRef(tid).collection('subs').doc(sid);
}
function subAdd(tid, title, who, due) {
  title = String(title || '').trim();
  if (!title) return toast('세부업무를 입력해 주세요.');
  var L = (S.subs && S.subs[tid]) || [],
    ord = L.length ? L[L.length - 1].ord + 1 : 1,
    b = db.batch();
  b.set(tkRef(tid).collection('subs').doc(), {
    title: title.slice(0, 200),
    who: who || '',
    due: due || '',
    done: false,
    ord: ord,
    by: S.u.uid,
    at: FV.serverTimestamp(),
  });
  b.update(tkRef(tid), { subN: FV.increment(1) });
  return b.commit().catch(function (e) {
    toast('추가하지 못했어요 · ' + errMsg(e));
  });
}
function subToggle(tid, sid) {
  var r = subRef(tid, sid),
    tr = tkRef(tid);
  return db
    .runTransaction(function (x) {
      return x.get(r).then(function (d) {
        if (!d.exists) return;
        var on = !d.data().done;
        x.update(r, {
          done: on,
          doneBy: on ? S.u.uid : null,
          doneAt: on ? FV.serverTimestamp() : null,
        });
        x.update(tr, { subD: FV.increment(on ? 1 : -1) });
      });
    })
    .catch(function (e) {
      toast('저장하지 못했어요 · ' + errMsg(e));
    });
}
function subUp(tid, sid, d) {
  subRef(tid, sid)
    .update(d)
    .catch(function (e) {
      toast('저장하지 못했어요 · ' + errMsg(e));
    });
}
function subDel(tid, sid) {
  var r = subRef(tid, sid),
    tr = tkRef(tid);
  return db
    .runTransaction(function (x) {
      return x.get(r).then(function (d) {
        if (!d.exists) return;
        x.delete(r);
        var up = { subN: FV.increment(-1) };
        if (d.data().done) up.subD = FV.increment(-1);
        x.update(tr, up);
      });
    })
    .catch(function (e) {
      toast('삭제하지 못했어요 · ' + errMsg(e));
    });
}

export {
  stOf,
  progOf,
  numMap,
  tk,
  tkRef,
  listenTasks,
  stopSubs,
  keepSubs,
  openTask,
  tkUp,
  tkAdd,
  tkSt,
  subAdd,
  subToggle,
  subUp,
  subDel,
};
