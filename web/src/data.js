/* 데이터 구독 */
import { listenSched } from './sched.js';
import { startPoll } from './poll.js';
import { startBadges } from './badges.js';
import { refreshPush } from './push.js';
import { auth, db, FV } from './firebase.js';
import { ms, toast, errMsg } from './util.js';
import { isAdmin, chan, vis, joined, soon, narrow, S, UN } from './state.js';
import { stopConv, openConv } from './conv.js';
import { autoJoin } from './chmem.js';
import { readHash, jump } from './msgact.js';
import { POP } from './pop.js';
import { listenThreads, threadsFromActs } from './threads.js';
import { startPresence, stopPresence } from './people.js';
import { render } from './ui/render.js';

function start() {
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
  UN.push(
    db.collection('staff').onSnapshot(function (s) {
      S.staff = {};
      s.forEach(function (d) {
        S.staff[d.id] = d.data();
      });
      S.me = S.staff[S.email] || S.me;
      if (S.me && S.me.active === false) return auth.signOut();
      soon();
    }),
  );
  UN.push(
    db.collection('users').onSnapshot(function (s) {
      S.users = {};
      s.forEach(function (d) {
        S.users[d.id] = d.data();
      });
      autoJoin();
      soon();
    }),
  );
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
        ['전체', '매장 전체 공지와 이야기', 0],
        ['업무', '업무 이야기', 1],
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
      var f0 = S.channels.filter(function (c) {
        return joined(c) && c.kind !== 'proj';
      })[0];
      if (f0) openConv({ k: 'c', id: f0.id });
    }
    soon();
  }
  if (isAdmin())
    UN.push(
      db.collection('channels').onSnapshot(
        MD,
        function (s) {
          chMerge('a', s);
        },
        function (e) {
          toast(errMsg(e));
        },
      ),
    );
  else {
    UN.push(
      db
        .collection('channels')
        .where('priv', '==', false)
        .onSnapshot(
          MD,
          function (s) {
            chMerge('p', s);
          },
          function (e) {
            toast(errMsg(e));
          },
        ),
    );
    UN.push(
      db
        .collection('channels')
        .where('mem', 'array-contains', S.email)
        .onSnapshot(
          MD,
          function (s) {
            chMerge('m', s);
          },
          function (e) {
            toast(errMsg(e));
          },
        ),
    );
  }
  UN.push(
    db
      .collection('dms')
      .where('m', 'array-contains', S.u.uid)
      .onSnapshot(
        MD,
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
      ),
  );
  listenThreads(UN);
  /* 접속 중 표시: 앱을 열어 둔 동안 5분마다 기록 */
  startPresence();
  startPoll();
  UN.push(stopPresence);
  /* 나중에 보기 · 내 활동 (본인 것만) */
  var me = db.collection('users').doc(S.u.uid);
  UN.push(
    me
      .collection('saved')
      .orderBy('at', 'desc')
      .limit(200)
      .onSnapshot(
        function (s) {
          S.saved = s.docs.map(function (d) {
            var o = d.data();
            o.id = d.id;
            return o;
          });
          soon();
        },
        function () {},
      ),
  );
  UN.push(
    me
      .collection('act')
      .orderBy('at', 'desc')
      .limit(60)
      .onSnapshot(
        function (s) {
          S.acts = s.docs.map(function (d) {
            var o = d.data();
            o.id = d.id;
            return o;
          });
          threadsFromActs();
          soon();
        },
        function () {},
      ),
  );
  UN.push(
    db
      .collection('users')
      .doc(S.u.uid)
      .collection('reads')
      .onSnapshot(function (s) {
        S.reads = {};
        s.forEach(function (d) {
          S.reads[d.id] = d.data({
            serverTimestamps: 'estimate',
          }); /* 저장 중에도 시각이 비지 않게 (활동 숫자 깜빡임) */
        });
        soon();
      }),
  );
  render();
}

export { start };
