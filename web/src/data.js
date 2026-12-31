/* 데이터 구독 */
import { startFeat } from './feat.js';
import { listen } from './listen.js';
import { listenSched } from './sched.js';
import { startPoll } from './poll.js';
import { startBadges } from './badges.js';
import { refreshPush } from './push.js';
import { auth, db, FV } from './firebase.js';
import { ms, toast, errMsg } from './util.js';
import { isAdmin, chan, vis, soon, narrow, S, UN } from './state.js';
import { stopConv } from './conv.js';
import { autoJoin } from './chmem.js';
import { readHash, jump } from './msgact.js';
import { POP } from './pop.js';
import { listenThreads, threadsFromActs } from './threads.js';
import { startPresence, stopPresence, isOnline, usersSig } from './people.js';
import { render } from './redraw.js';

var USIG = '';
function start() {
  USIG = '';
  /* 계정을 바꿔 들어와도 앞 사람 목록이 남지 않게 */
  S.channels = [];
  S.dms = [];
  S.users = {};
  S.loaded = {};
  S.saved = [];
  S.acts = [];
  S.tab = 'home';
  S.thAdded = {};
  /* 메시지 링크로 들어왔으면 목록이 오면 그 메시지로 가요 */
  S.pendJump = POP ? { k: POP.k, id: POP.id, mid: '', rid: '' } : readHash();
  /* 이 기기에서 알림을 켜 둔 적 있으면 토큰을 새로 고쳐요 */
  setTimeout(refreshPush, 3000);
  listenSched();
  startBadges();
  listen('app:staff', db.collection('staff'), function (s) {
    S.staff = {};
    s.forEach(function (d) {
      S.staff[d.id] = d.data();
    });
    S.me = S.staff[S.email] || S.me;
    if (S.me && S.me.active === false) return auth.signOut();
    soon();
  });
  listen('app:users', db.collection('users'), function (s) {
    S.users = {};
    s.forEach(function (d) {
      S.users[d.id] = d.data();
    });
    autoJoin();
    /* 접속 기록(on)만 바뀐 것은 다시 그리지 않아요: 직원이 켜 둔 앱마다 몇 분에 한 번씩 와서 모두의 화면을 통째로 그렸음 (검수 2026-12-29)
       · 초록 점이 켜지거나 꺼질 때는 그려요 */
    var sig = usersSig(S.users, isOnline);
    if (sig === USIG) return;
    USIG = sig;
    soon();
  });
  /* 기기 저장본 → 서버 확인 순서로 두 번 와요 (서버 것이 같아도 알 수 있게) */
  var MD = { includeMetadataChanges: true };
  var CH = {},
    SRV = {}; /* 서버에서 확인된 목록이 왔는지 (기기 저장본만 먼저 온 건 '다 왔음'이 아니에요) */
  function chMerge(part, s) {
    if (!s.metadata.fromCache) SRV[part] = true;
    CH[part] = {};
    s.forEach(function (d) {
      var o = d.data();
      o.id = d.id;
      CH[part][d.id] = o;
    });
    var m = {};
    for (var p in CH) for (var id in CH[p]) m[id] = CH[p][id];
    S.channels = Object.keys(m)
      .map(function (id) {
        return m[id];
      })
      .sort(function (a, b) {
        return (a.ord || 0) - (b.ord || 0) || String(a.name).localeCompare(String(b.name), 'ko');
      });
    /* 직원은 공개(p)·들어간(m) 두 목록이 따로 와요 → 둘 다 서버에서 와야 '다 왔음' (원제님 2026-12-09: 공개 목록이나
       기기 저장본이 먼저 오면 새 창·알림 링크의 비공개 채널을 '볼 수 없어요'로 잘못 판단했어요) */
    S.loaded.ch = isAdmin() ? !!SRV.a : !!(SRV.p && SRV.m);
    if (isAdmin()) {
      var fix = S.channels.filter(function (c) {
        return c.priv === undefined;
      });
      fix.forEach(function (c) {
        db.collection('channels')
          .doc(c.id)
          .update({ priv: false })
          .catch(function () {});
      });
    }
    if (!S.channels.length && isAdmin() && !S.seeded) {
      S.seeded = true;
      var b = db.batch();
      [
        ['전체', '매장 전체 공지와 대화', 0],
        ['업무', '업무 관련 대화', 1],
      ].forEach(function (c) {
        b.set(db.collection('channels').doc(), {
          name: c[0],
          topic: c[1],
          ord: c[2],
          priv: false,
          by: S.u.uid,
          at: FV.serverTimestamp(),
        });
      });
      b.commit().catch(function () {});
    }
    if (S.view && S.view.k === 'c') {
      var cv = chan(S.view.id);
      if ((S.loaded.ch && cv === null && S.view.made !== true) || (cv && !vis(cv))) {
        stopConv();
        S.view = null;
        S.pane = 'list';
        toast('이 대화방을 더 볼 수 없어요');
      }
    }
    autoJoin();
    if (S.pendJump) jump(S.pendJump);
    if (!S.view && !narrow() && !S.pendJump) {
      /* PC 첫 화면 = '나' 페이지 (원제님 2026-12-24) · 새 창은 pendJump 로 그 대화를 열어요 */
      S.view = { k: 'mine' };
      S.pane = 'conv';
    }
    soon();
  }
  if (isAdmin())
    listen(
      'app:ch:all',
      db.collection('channels'),
      function (s) {
        chMerge('a', s);
      },
      function (e) {
        toast(errMsg(e));
      },
      MD,
    );
  else {
    listen(
      'app:ch:pub',
      db.collection('channels').where('priv', '==', false),
      function (s) {
        chMerge('p', s);
      },
      function (e) {
        toast(errMsg(e));
      },
      MD,
    );
    listen(
      'app:ch:mem',
      db.collection('channels').where('mem', 'array-contains', S.email),
      function (s) {
        chMerge('m', s);
      },
      function (e) {
        toast(errMsg(e));
      },
      MD,
    );
  }
  listen(
    'app:dms',
    db.collection('dms').where('m', 'array-contains', S.u.uid),
    function (s) {
      S.dms = s.docs
        .map(function (d) {
          var o = d.data();
          o.id = d.id;
          return o;
        })
        .sort(function (a, b) {
          return ms(b.lastAt) - ms(a.lastAt);
        });
      if (!s.metadata.fromCache) S.loaded.dm = true;
      if (S.pendJump) jump(S.pendJump);
      soon();
    },
    function () {},
    MD,
  );
  startFeat();
  listenThreads(UN);
  /* 접속 중 표시: 앱을 열어 둔 동안 5분마다 기록 */
  startPresence();
  startPoll();
  UN.push(stopPresence);
  /* 나중에 보기 · 내 활동 (본인 것만) */
  var me = db.collection('users').doc(S.u.uid);
  listen(
    'app:saved',
    me.collection('saved').orderBy('at', 'desc').limit(200),
    function (s) {
      S.saved = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      soon();
    },
    function () {},
  );
  listen(
    'app:act',
    me.collection('act').orderBy('at', 'desc').limit(60),
    function (s) {
      S.acts = s.docs.map(function (d) {
        var o = d.data();
        o.id = d.id;
        return o;
      });
      S.loaded.act = true;
      threadsFromActs();
      soon();
    },
    function () {},
  );
  listen('app:reads', db.collection('users').doc(S.u.uid).collection('reads'), function (s) {
    S.loaded.reads = true;
    S.reads = {};
    s.forEach(function (d) {
      S.reads[d.id] = d.data({
        serverTimestamps: 'estimate',
      }); /* 저장 중에도 시각이 비지 않게 (활동 숫자 깜빡임) */
    });
    soon();
  });
  render();
}

export { start };
