/* 관리 · 새 DM · 채널 설정 */
import { on as featOn } from './feat.js';
import { connHTML } from './conn.js';
import { wfAdminHTML } from './wf.js';
import { hooksAdminHTML } from './hooks.js';
import { bizAdminHTML } from './bizn.js';
import { healthHTML } from './health.js';
import { settleAdminHTML } from './settleadm.js';
import { ic } from './ui/icons.js';
import { db, FV } from './firebase.js';
import { dref } from './store.js';
import { esc, toast, errMsg, today, OWNER } from './util.js';
import { isAdmin, nameOf, userOfEmail, chan, vis, joined, sname, narrow, roleOfEmail, S } from './state.js';
import { stopConv, openConv, GMAX } from './conv.js';
import { av, pav } from './ui/common.js';
import { render } from './redraw.js';
import { closeThread } from './convcore.js';

/* 팀: 관리자가 글로 적어요 (쉼표로 여러 개) · 저장은 teams 목록 그대로 (발주 담당 = 팀에 MD) */
function teamOf(s) {
  return ((s && s.teams) || []).join(', ');
}
function teamsFrom(t) {
  return String(t || '')
    .split(/[,·/]/)
    .map(function (x) {
      x = x.trim().slice(0, 20);
      return /^md$/i.test(x) ? 'MD' : x;
    })
    .filter(Boolean)
    .slice(0, 5);
}
function adminHTML() {
  var L = Object.keys(S.staff).sort(function (a, b) {
      return String(S.staff[a].name).localeCompare(String(S.staff[b].name), 'ko');
    }),
    f = S.sf || (S.sf = {}),
    tab = S.admt || 'staff';
  /* 칸 고르기(직원·채널·자동화·데이터 연동)는 관리자 탭 왼쪽 메뉴(휴대폰은 위 칩)로 옮겼어요 */
  var tabs = '';
  if (tab === 'ch') return '<div class="page">' + tabs + chAdminHTML() + '</div>';
  if (tab === 'auto')
    return (
      '<div class="page">' +
      tabs +
      healthHTML() +
      bizAdminHTML() +
      (featOn('wf')
        ? wfAdminHTML() + hooksAdminHTML()
        : '<p class="small muted">워크플로·웹훅은 꺼 두었어요 · 시스템 → 기능 관리에서 켜요.</p>') +
      '</div>'
    );
  if (tab === 'data') return '<div class="page">' + tabs + connHTML() + '</div>';
  if (tab === 'settle') return settleAdminHTML();
  /* 직원 칸: 등록 한 줄 + 거르기 + 직원마다 한 줄 (팀·직급은 관리자가 직접 적어요 · 원제님 2026-12-02) */
  var q = String(S.sq2 || '')
      .trim()
      .toLowerCase(),
    flt = S.sfl || 'on',
    shown = L.filter(function (e) {
      var s = S.staff[e];
      if (flt === 'on' && s.active === false) return false;
      if (flt === 'gone' && s.active !== false) return false;
      if (flt === 'adm' && !(s.admin || e === OWNER)) return false;
      return true;
    }),
    /* 찾는 말은 줄을 숨기기만 (입력칸이 다시 그려지지 않게 · sq2Filter) */
    skey = function (e) {
      var s = S.staff[e];
      return [s.name, e, teamOf(s), s.rank].join(' ').toLowerCase();
    },
    nShow = shown.filter(function (e) {
      return !q || skey(e).indexOf(q) >= 0;
    }).length,
    cnt = function (k) {
      return L.filter(function (e) {
        var s = S.staff[e];
        return k === 'on'
          ? s.active !== false
          : k === 'gone'
            ? s.active === false
            : k === 'adm'
              ? s.admin || e === OWNER
              : 1;
      }).length;
    };
  var h =
    '<div class="page">' +
    tabs +
    '<div class="card"><h3>직원 등록</h3><p class="small muted" style="margin:0">등록한 Gmail로 구글 로그인하면 들어올 수 있어요. 근무표·휴무 신청을 쓰려면 관리자 탭 → 근무 → 근무 명단에서 이 Gmail을 연결해 주세요. 팀이 MD 면 발주 담당이에요.</p>' +
    '<div class="row sfrow"><input class="inp" id="sf-name" placeholder="이름" maxlength="20" value="' +
    esc(f.name || '') +
    '"><input class="inp" id="sf-email" type="email" placeholder="Gmail 주소" value="' +
    esc(f.email || '') +
    '" autocomplete="off"><input class="inp" id="sf-team" placeholder="팀" maxlength="20" value="' +
    esc(f.team || '') +
    '"><input class="inp" id="sf-rank" placeholder="직급" maxlength="20" value="' +
    esc(f.rank || '') +
    '"><button class="btn" data-act="sfadd">등록</button></div></div>';
  h +=
    '<div class="card"><div class="row sfhd"><h3 style="margin:0">직원</h3><input class="inp" id="sq2" type="search" placeholder="이름·Gmail·팀·직급으로 찾기" autocomplete="off" value="' +
    esc(S.sq2 || '') +
    '"></div><div class="chips">' +
    [
      ['on', '재직'],
      ['all', '전체'],
      ['adm', '관리자'],
      ['gone', '퇴사'],
    ]
      .map(function (x) {
        return (
          '<button class="chip" data-act="sfl" data-v="' +
          x[0] +
          '" aria-pressed="' +
          (flt === x[0]) +
          '">' +
          x[1] +
          ' ' +
          cnt(x[0]) +
          '</button>'
        );
      })
      .join('') +
    '</div><div id="slist">' +
    '<p class="small muted" id="sq20"' +
    (nShow ? ' hidden' : '') +
    '>일치하는 직원이 없어요.</p>' +
    shown
      .map(function (e) {
        var s = S.staff[e],
          uid = userOfEmail(e),
          own = e === OWNER,
          adm = own || s.admin,
          gone = s.active === false;
        return (
          '<div class="srow s1' +
          (gone ? ' gone' : '') +
          '" data-q="' +
          esc(skey(e)) +
          '"' +
          (q && skey(e).indexOf(q) < 0 ? ' hidden' : '') +
          '><div class="who"><input class="inp sm sname" data-e="' +
          esc(e) +
          '" maxlength="20" placeholder="이름" aria-label="' +
          esc(e) +
          ' 이름" value="' +
          esc(s.name || '') +
          '"><span class="small muted">' +
          esc(e) +
          (uid ? '' : ' · 아직 로그인 안 함') +
          '</span></div><input class="inp sm steam" data-e="' +
          esc(e) +
          '" maxlength="20" placeholder="팀" aria-label="' +
          esc(s.name || e) +
          ' 팀" value="' +
          esc(teamOf(s)) +
          '"><input class="inp sm srank" data-e="' +
          esc(e) +
          '" maxlength="20" placeholder="직급" aria-label="' +
          esc(s.name || e) +
          ' 직급" value="' +
          esc(s.rank || '') +
          '"><button class="btn sm sadm' +
          (adm ? ' on' : ' ghost') +
          '" data-act="sadmin" data-e="' +
          esc(e) +
          '" aria-pressed="' +
          !!adm +
          '"' +
          (own ? ' disabled title="원제님은 늘 관리자예요"' : '') +
          '>관리자</button><button class="btn sm ghost' +
          (gone ? ' on' : '') +
          '" data-act="sactive" data-e="' +
          esc(e) +
          '"' +
          (own ? ' disabled' : '') +
          '>' +
          (gone ? '복직' : '퇴사') +
          '</button></div>'
        );
      })
      .join('') +
    '</div></div>';
  return h + '</div>';
}
function chAdminHTML() {
  return (
    '<div class="card" id="chadm"><h3>채널</h3><div class="row"><button class="btn" data-act="cset" data-v="pub"># 채널</button><button class="btn" data-act="cset" data-v="priv">🔒 비공개 채널</button></div>' +
    /* 프로젝트는 📁 프로젝트 페이지에서만 (원제님 2026-12-20) */
    S.channels
      .filter((c) => c.kind !== 'proj')
      .map(function (c) {
        return (
          '<div class="srow"><div class="who"><b>' +
          (c.kind === 'proj' ? '▦ ' : c.priv ? '🔒 ' : '# ') +
          esc(c.name) +
          (c.kind === 'proj' && c.done ? ' <span class="pill">완료</span>' : '') +
          '</b><span class="small muted">' +
          '멤버 ' +
          (c.mem || []).length +
          '명' +
          (joined(c) ? '' : ' · 나는 멤버 아님') +
          (c.topic ? ' · ' : '') +
          esc(c.topic || '') +
          '</span></div><button class="btn sm ghost" data-act="cset" data-id="' +
          esc(c.id) +
          '">설정</button>' +
          (S.cdel === c.id
            ? '<button class="btn sm danger" data-act="cdel" data-id="' + esc(c.id) + '">삭제 확인</button>'
            : '<button class="btn sm ghost" data-act="cdel" data-id="' + esc(c.id) + '">삭제</button>') +
          '</div>'
        );
      })
      .join('') +
    '<p class="small muted" style="margin:0">지우면 목록에서 사라져요. 안의 메시지는 남아 있어서 필요하면 되살릴 수 있어요. 프로젝트는 홈 → 📁 프로젝트에서 만들고 관리해요.</p></div>'
  );
}
/* 퇴사·복직 때 같이 정리 (원제님 2026-12-11 검수 C1·C13)
   퇴사: 모든 채널·프로젝트 멤버에서 빼요(읽음 숫자가 남지 않게) + 근무 명단에서 오늘부터 빼요(gone)
   복직: 공개 채널에 다시 넣어요 (비공개·프로젝트·근무 명단은 관리자가 직접) */
function staffMove(e, on) {
  var b = db.batch(),
    ch = 0;
  (S.channels || []).forEach(function (c) {
    var inIt = (c.mem || []).indexOf(e) >= 0;
    if (!on && inIt) {
      b.update(db.collection('channels').doc(c.id), { mem: FV.arrayRemove(e) });
      ch++;
    } else if (on && !inIt && !c.priv) {
      b.update(db.collection('channels').doc(c.id), { mem: FV.arrayUnion(e) });
      ch++;
    }
  });
  var crew = false;
  return (on ? Promise.resolve(null) : dref('cal/crew').get())
    .then(function (s) {
      var L = (s && s.exists && s.data().list) || [];
      if (L.some((c) => c.email === e && !c.gone)) {
        crew = true;
        b.set(
          dref('cal/crew'),
          { list: L.map((c) => (c.email === e && !c.gone ? Object.assign({}, c, { gone: today() }) : c)) },
          { merge: true },
        );
      }
      return ch || crew ? b.commit() : null;
    })
    .then(function () {
      return { ch: ch, crew: crew };
    });
}
/* 새 DM 찾기: 고른 사람은 늘 보이고, 나머지는 찾는 말이 들어 있어야 보여요 */
function ndqHide(key, on, q) {
  return !!q && !on && key.indexOf(q) < 0;
}
function newdmHTML() {
  var L = Object.keys(S.staff)
    .filter(function (e) {
      return S.staff[e].active !== false;
    })
    .sort(function (a, b) {
      return String(S.staff[a].name).localeCompare(String(S.staff[b].name), 'ko');
    });
  var sel = S.nd || (S.nd = []),
    q = String(S.ndq || '')
      .trim()
      .toLowerCase(),
    others = sel.filter(function (u) {
      return u !== S.u.uid;
    }),
    full = others.length >= GMAX - 1;
  var go =
    '<p class="small muted" style="margin:0">' +
    (sel.length
      ? sel.map(nameOf).map(esc).join(', ') + (others.length >= 2 ? ' · 그룹 DM ' + (others.length + 1) + '명' : '')
      : '여러 명을 선택하면 그룹 DM이 돼요 (나 포함 ' + GMAX + '명까지)') +
    '</p>';
  return (
    '<div class="page"><div class="card"><h3>대화 상대 선택</h3>' +
    go +
    '<input class="inp" id="ndq" type="search" placeholder="이름·팀·직급으로 찾기" aria-label="직원 찾기" autocomplete="off" value="' +
    esc(S.ndq || '') +
    '">' +
    '<div class="plist">' +
    L.map(function (e) {
      var uid = userOfEmail(e),
        on = uid && sel.indexOf(uid) >= 0,
        key = [S.staff[e].name, uid ? nameOf(uid) : '', roleOfEmail(e), e].join(' ').toLowerCase();
      return (
        '<button data-act="dmpick" data-q="' +
        esc(key) +
        '"' +
        (ndqHide(key, on, q) ? ' hidden' : '') +
        ' data-v="' +
        esc(uid) +
        '" aria-pressed="' +
        !!on +
        '"' +
        (uid && (on || !full || uid === S.u.uid) ? '' : ' disabled') +
        '><span class="ck" aria-hidden="true">' +
        (on ? '✓' : '') +
        '</span>' +
        (uid
          ? av(uid)
          : '<span class="av" style="background:#999">' + esc(String(S.staff[e].name || '?').slice(0, 1)) + '</span>') +
        '<span><b>' +
        esc(S.staff[e].name || e) +
        (uid === S.u.uid ? ' (나 · 메모용)' : '') +
        '</b><br><span class="small muted">' +
        (uid ? esc(roleOfEmail(e)) : '아직 앱에 로그인하지 않았어요') +
        '</span></span></button>'
      );
    }).join('') +
    '<p class="small muted" id="ndq0"' +
    (L.some((e) => {
      var u = userOfEmail(e),
        k = [S.staff[e].name, u ? nameOf(u) : '', roleOfEmail(e), e].join(' ').toLowerCase();
      return !ndqHide(k, u && sel.indexOf(u) >= 0, q);
    })
      ? ' hidden'
      : '') +
    '>일치하는 직원이 없어요.</p>' +
    '</div></div></div>'
  );
}
function adminAct(a, b) {
  var e = b.getAttribute('data-e'),
    id = b.getAttribute('data-id'),
    v = b.getAttribute('data-v');
  if (!isAdmin()) return;
  if (a === 'admt') {
    keepSf();
    S.admt = v;
    S.view = null;
    S.tpane = 'conv';
    render();
    return true;
  }
  if (a === 'sfl') {
    S.sfl = v;
    render();
    return true;
  }
  if (a === 'sfadd') {
    keepSf();
    var f = S.sf,
      em = String(f.email || '')
        .trim()
        .toLowerCase();
    if (!f.name || !f.name.trim()) return toast('이름을 입력해 주세요.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return toast('Gmail 주소를 확인해 주세요.');
    if (S.staff[em]) return toast('이미 등록된 Gmail이에요.');
    db.collection('staff')
      .doc(em)
      .set({
        name: f.name.trim(),
        rank: String(f.rank || '')
          .trim()
          .slice(0, 20),
        teams: teamsFrom(f.team),
        admin: false,
        active: true,
        at: FV.serverTimestamp(),
      })
      .then(
        function () {
          S.sf = {};
          toast(f.name.trim() + '님을 등록했어요');
          render();
        },
        function (x) {
          toast(errMsg(x));
        },
      );
    return;
  }
  if (a === 'sadmin') {
    if (e === OWNER) return;
    db.collection('staff')
      .doc(e)
      .update({ admin: !S.staff[e].admin })
      .catch(function (x) {
        toast(errMsg(x));
      });
    return;
  }
  if (a === 'sactive') {
    var on = S.staff[e].active === false;
    db.collection('staff')
      .doc(e)
      .update({ active: on })
      .then(function () {
        return staffMove(e, on);
      })
      .then(
        function (r) {
          toast(
            on
              ? '복직 처리했어요 · 다시 접속할 수 있어요' +
                  (r.ch ? ' · 공개 채널 ' + r.ch + '개에 다시 추가했어요' : '')
              : '퇴사 처리했어요 · 이제 이 계정은 접속할 수 없어요' +
                  (r.ch ? ' · 채널 ' + r.ch + '개에서 제외했어요' : '') +
                  (r.crew ? ' · 근무 명단에서 오늘부터 제외했어요' : ''),
          );
        },
        function (x) {
          toast(errMsg(x));
        },
      );
    return;
  }
  if (a === 'cfpriv') {
    keepCf();
    S.cf.priv = !S.cf.priv;
    render();
    return;
  }
  if (a === 'cfmem') {
    keepCf();
    var M = S.cf.mem,
      k = M.indexOf(v);
    k >= 0 ? M.splice(k, 1) : M.push(v);
    render();
    return;
  }
  if (a === 'cfdone') {
    keepCf();
    S.cf.done = v === '1';
    render();
    return;
  }
  if (a === 'cdel') {
    if (S.cdel !== id) {
      S.cdel = id;
      render();
      return;
    }
    S.cdel = null;
    var wasProj = (chan(id) || {}).kind === 'proj';
    db.collection('channels')
      .doc(id)
      .delete()
      .then(
        function () {
          if (S.view && (S.view.id === id || S.view.k === 'cset')) {
            stopConv();
            S.view = wasProj && S.tab !== 'admin' ? { k: 'pjs', t: 'list' } : { k: 'admin' };
          }
          toast('삭제했어요');
          render();
        },
        function (x) {
          toast(errMsg(x));
        },
      );
  }
}
/* 채널 · 비공개 채널 · 프로젝트 만들기와 설정 */
function openCset(id, kind, panel) {
  if (!panel) stopConv();
  var c = id ? chan(id) : null;
  S.cdel = null;
  S.cf = c
    ? {
        id: id,
        name: c.name || '',
        topic: c.topic || '',
        priv: !!c.priv,
        kind: c.kind || '',
        mem: (c.mem || []).slice(),
        start: c.start || '',
        end: c.end || '',
        done: !!c.done,
      }
    : {
        id: '',
        name: '',
        topic: '',
        priv: kind !== 'pub',
        kind: kind === 'proj' ? 'proj' : '',
        mem: [S.email],
        start: kind === 'proj' ? today() : '',
        end: '',
        done: false,
      };
  S.cf._t = Math.random();
  if (panel) {
    /* PC: 보던 채널 옆 오른쪽 칸 */
    closeThread(true);
    S.sp = 'cset';
    return render();
  }
  S.view = { k: 'cset' };
  S.pane = 'conv';
  render();
}
function keepCf() {
  var f = S.cf;
  if (!f) return;
  ['name', 'topic', 'start', 'end'].forEach(function (k) {
    var x = document.getElementById('cf-' + k);
    if (x) f[k] = x.value;
  });
}
function csetHTML() {
  var f = S.cf,
    ed = isAdmin() || !f.id,
    proj = f.kind === 'proj',
    dis = ed ? '' : ' disabled';
  var title = f.id
    ? proj
      ? '프로젝트 설정'
      : '채널 설정'
    : proj
      ? '새 프로젝트'
      : f.priv
        ? '새 비공개 채널'
        : '새 채널';
  var h =
    '<div class="top"><button class="back" data-act="csback" aria-label="뒤로">' +
    ic('back') +
    '</button><h2>' +
    title +
    '</h2></div><div class="page"><div class="card">';
  h +=
    '<div><p class="lbl">' +
    (proj ? '프로젝트 이름' : '채널 이름') +
    '</p><input class="inp" id="cf-name" maxlength="30" placeholder="' +
    (proj ? '예: 12월 크리스마스 팝업' : '예: 발주') +
    '" value="' +
    esc(f.name) +
    '"' +
    dis +
    '></div>';
  h +=
    '<div><p class="lbl">설명 (선택)</p><input class="inp" id="cf-topic" maxlength="120" placeholder="' +
    (proj ? '목표나 한 줄 설명' : '채널의 용도') +
    '" value="' +
    esc(f.topic) +
    '"' +
    dis +
    '></div>';
  if (proj)
    h +=
      '<div><p class="lbl">기간</p><div class="row"><input class="inp" id="cf-start" type="date" value="' +
      esc(f.start) +
      '" style="flex:1 1 140px"' +
      dis +
      '><span class="muted">~</span><input class="inp" id="cf-end" type="date" value="' +
      esc(f.end) +
      '" style="flex:1 1 140px"' +
      dis +
      '></div></div>' +
      (f.id
        ? '<div><p class="lbl">상태</p><div class="chips"><button class="chip" data-act="cfdone" data-v="0" aria-pressed="' +
          !f.done +
          '"' +
          dis +
          '>진행 중</button><button class="chip" data-act="cfdone" data-v="1" aria-pressed="' +
          f.done +
          '"' +
          dis +
          '>완료</button></div></div>'
        : '');
  if (!proj && !f.id && !isAdmin())
    h +=
      '<p class="small muted" style="margin:0"># 공개 채널 · 모든 직원이 찾아서 들어올 수 있어요. 비공개 채널은 관리자에게 부탁해 주세요.</p>';
  else if (!proj && !f.id && ed)
    h +=
      '<label class="row small"><input type="checkbox" data-act="cfpriv"' +
      (f.priv ? ' checked' : '') +
      '> 비공개 · 초대한 사람만 보고 쓸 수 있어요</label>';
  else if (!proj && f.id)
    h +=
      '<p class="small muted" style="margin:0">' +
      (f.priv ? '🔒 비공개 채널 · 멤버만 보고 쓸 수 있어요' : '# 공개 채널 · 모든 직원이 볼 수 있어요') +
      '</p>';
  h += '</div>';
  if (f.priv || proj) {
    var act = Object.keys(S.staff)
      .filter(function (e) {
        return S.staff[e].active !== false || f.mem.indexOf(e) >= 0;
      })
      .sort(function (a, b) {
        return String(sname(a)).localeCompare(String(sname(b)), 'ko');
      });
    h += '<div class="card"><h3>' + (proj ? '참여 인원' : '멤버') + ' ' + f.mem.length + '명</h3>';
    if (ed)
      h +=
        '<div class="chips">' +
        act
          .map(function (e) {
            return (
              '<button class="chip" data-act="cfmem" data-v="' +
              esc(e) +
              '" aria-pressed="' +
              (f.mem.indexOf(e) >= 0) +
              '">' +
              esc(sname(e)) +
              '</button>'
            );
          })
          .join('') +
        '</div><p class="small muted" style="margin:0">아직 앱에 로그인하지 않은 직원도 넣을 수 있어요. 로그인하면 바로 보여요.</p>';
    else
      h +=
        '<div class="plist">' +
        f.mem
          .map(function (e) {
            return '<button disabled style="opacity:1">' + pav(e) + '<span>' + esc(sname(e)) + '</span></button>';
          })
          .join('') +
        '</div>';
    h += '</div>';
  }
  if (ed)
    h +=
      '<div class="row"><span class="sp"></span>' +
      (f.id
        ? S.cdel === f.id
          ? '<button class="btn danger" data-act="cdel" data-id="' + esc(f.id) + '">삭제 확인</button>'
          : '<button class="btn ghost" data-act="cdel" data-id="' + esc(f.id) + '">삭제</button>'
        : '') +
      '<button class="btn ghost" data-act="csback">취소</button><button class="btn" data-act="cfsave">' +
      (f.id ? '저장' : '만들기') +
      '</button></div>';
  return h + '</div>';
}
function csetSave() {
  keepCf();
  var f = S.cf;
  if (!f) return;
  /* 일반 직원은 새 공개 채널만 만들어요 */
  if (!isAdmin()) {
    if (f.id) return;
    f.priv = false;
    f.kind = '';
  }
  var n = String(f.name || '')
    .trim()
    .replace(/^#/, '');
  if (!n) return toast('이름을 입력해 주세요.');
  if (
    S.channels.some(function (c) {
      return c.name === n && c.id !== f.id;
    })
  )
    return toast('같은 이름이 이미 있어요.');
  if (f.kind === 'proj' && f.start && f.end && f.end < f.start) return toast('종료일이 시작일보다 빨라요.');
  var d = {
    name: n.slice(0, 30),
    topic: String(f.topic || '')
      .trim()
      .slice(0, 120),
  };
  if (f.priv || f.kind) {
    d.mem = f.mem.slice();
    if (!d.mem.length) return toast('멤버를 한 명 이상 추가해 주세요.');
  }
  if (f.kind === 'proj') {
    d.start = f.start || '';
    d.end = f.end || '';
    d.done = !!f.done;
  }
  if (!f.id) {
    d.priv = !!(f.priv || f.kind);
    if (f.kind) d.kind = f.kind;
    if (!d.priv) d.mem = [S.email];
    if (d.priv && d.mem.indexOf(S.email) < 0) d.mem.push(S.email);
    d.ord = S.channels.length;
    d.by = S.u.uid;
    d.at = FV.serverTimestamp();
    var ref = db.collection('channels').doc();
    ref.set(d).then(
      function () {
        toast((f.kind ? '프로젝트를' : '채널을') + ' 만들었어요');
        S.cf = null;
        openConv({ k: 'c', id: ref.id, tab: f.kind ? 'task' : undefined, made: true });
      },
      function (x) {
        toast('만들지 못했어요 · ' + errMsg(x));
      },
    );
    return;
  }
  if (d.mem) d.ub = S.u.uid; /* 멤버를 바꾼 사람 (프로젝트 초대 알림에 이름) */
  db.collection('channels')
    .doc(f.id)
    .update(d)
    .then(
      function () {
        toast('저장했어요');
        S.cf = null;
        if (S.sp === 'cset' && !(d.mem && d.mem.indexOf(S.email) < 0)) return closeThread();
        if (d.mem && d.mem.indexOf(S.email) < 0) {
          S.view = { k: 'admin' };
          render();
        } else openConv({ k: 'c', id: f.id });
      },
      function (x) {
        toast('저장하지 못했어요 · ' + errMsg(x));
      },
    );
}
function csBack() {
  if (S.sp === 'cset') {
    S.cf = null;
    S.cdel = null;
    return closeThread();
  }
  /* 관리자 탭에서 연 채널 설정이면 관리자 탭으로 돌아가요 */
  if (S.tab === 'admin') {
    S.cf = null;
    S.cdel = null;
    S.view = null;
    return render();
  }
  var f = S.cf;
  S.cf = null;
  S.cdel = null;
  var c = f && f.id && chan(f.id);
  if (c && vis(c)) return openConv({ k: 'c', id: c.id });
  /* 참여하지 않은 프로젝트(프로젝트 페이지에서 연 설정) → 프로젝트 페이지로 */
  if (f && f.kind === 'proj') {
    S.view = { k: 'pjs', t: 'list' };
    return render();
  }
  if (isAdmin() && f && f.id) {
    S.view = { k: 'admin' };
    return render();
  }
  var f0 = S.channels.filter(joined)[0];
  if (f0 && !narrow()) return openConv({ k: 'c', id: f0.id });
  S.view = null;
  S.pane = 'list';
  render();
}
function keepSf() {
  var f = S.sf || (S.sf = {});
  ['name', 'email', 'team', 'rank'].forEach(function (k) {
    var x = document.getElementById('sf-' + k);
    if (x) f[k] = x.value;
  });
  var q = document.getElementById('sq2');
  if (q) S.sq2 = q.value;
}

/* 직급: 칸에서 나오면(또는 Enter) 저장 */
/* 직원 찾기: 적는 대로 목록만 거르기 (입력칸은 그대로 · 한글 입력이 끊기지 않게) */
/* 휴대폰 한글 조합 중에도 글자마다 (원제님 2026-12-16) → 다시 그리지 않고 줄만 숨기고 보여요 */
document.addEventListener('input', function (ev) {
  if (ev.target.id !== 'sq2') return;
  S.sq2 = ev.target.value;
  var q = S.sq2.trim().toLowerCase(),
    any = false;
  document.querySelectorAll('#slist .srow[data-q]').forEach(function (r) {
    r.hidden = !!q && (r.getAttribute('data-q') || '').indexOf(q) < 0;
    if (!r.hidden) any = true;
  });
  var none = document.getElementById('sq20');
  if (none) none.hidden = any;
});
/* 새 DM 직원 찾기 (원제님 2026-12-15) · 직원 찾기와 같은 방식 */
/* 휴대폰 한글은 글자를 다 맞출 때까지 '조합 중'이라 다시 그리기를 기다리면 Enter 전엔 안 걸렀어요 (원제님 2026-12-16)
   → 다시 그리지 않고 목록 줄만 숨기고 보여요 · 조합 중에도 글자마다 */
document.addEventListener('input', function (ev) {
  if (ev.target.id !== 'ndq') return;
  S.ndq = ev.target.value;
  var q = S.ndq.trim().toLowerCase(),
    any = false;
  document.querySelectorAll('.plist [data-act="dmpick"]').forEach(function (b) {
    var hide = ndqHide(b.getAttribute('data-q') || '', b.getAttribute('aria-pressed') === 'true', q);
    b.hidden = hide;
    if (!hide) any = true;
  });
  var none = document.getElementById('ndq0');
  if (none) none.hidden = any;
});
/* 이름: 칸에서 나오면(또는 Enter) 저장 (원제님 2026-12-15 · 관리자만, 비우면 안 바꿈) */
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t.classList || !t.classList.contains('sname') || !isAdmin()) return;
  var e = t.getAttribute('data-e'),
    v = t.value.trim().slice(0, 20);
  if (!S.staff[e]) return;
  if (!v) {
    t.value = S.staff[e].name || '';
    return toast('이름을 비울 수는 없어요');
  }
  if ((S.staff[e].name || '') === v) return;
  db.collection('staff')
    .doc(e)
    .update({ name: v })
    .then(
      function () {
        toast(v + '님으로 이름을 변경했어요');
      },
      function (x) {
        toast(errMsg(x));
      },
    );
});
/* 팀: 칸에서 나오면(또는 Enter) 저장 */
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t.classList || !t.classList.contains('steam') || !isAdmin()) return;
  var e = t.getAttribute('data-e'),
    nt = teamsFrom(t.value);
  if (!S.staff[e] || teamOf(S.staff[e]) === nt.join(', ')) return;
  db.collection('staff')
    .doc(e)
    .update({ teams: nt })
    .then(
      function () {
        toast((S.staff[e].name || e) + '님 팀을 저장했어요');
      },
      function (x) {
        toast(errMsg(x));
      },
    );
});
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t.classList || !t.classList.contains('srank') || !isAdmin()) return;
  var e = t.getAttribute('data-e'),
    v = t.value.trim().slice(0, 20);
  if (!S.staff[e] || (S.staff[e].rank || '') === v) return;
  db.collection('staff')
    .doc(e)
    .update({ rank: v })
    .then(
      function () {
        toast((S.staff[e].name || e) + '님 직급을 저장했어요');
      },
      function (x) {
        toast(errMsg(x));
      },
    );
});

export { adminHTML, newdmHTML, adminAct, openCset, keepCf, csetHTML, csetSave, csBack, keepSf };
