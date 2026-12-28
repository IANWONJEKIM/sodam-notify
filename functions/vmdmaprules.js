/* 🗺 VMD 플라노그램 계산 (원제님 2026-12-21 · 계획 docs/plan-vmd-planogram.md 2단계)
   화면(web/src/vmdmap.js)과 테스트(tests/vmdmap.test.js)가 같이 써요. 다른 파일을 가져오지 않아요.
   - vmd/map {v:1, fl{'1F':{w,h,fx[]}}, log[{t,byN,at}], by, at}
     fx {id, no 구역 기호('A'·'B'·'1'…, 두 층 통틀어 하나 · 카테고리 이름은 안 씀, 자동 번호 없이 편집자가 직접 입력 · 원제님 2026-12-23), ob true = 진열대가 아닌 구조물(벽·계산대·계단…, 원제님 2026-12-23: no = 이름 12자·비워도 됨·겹쳐도 됨, 블록 없음 · 지도에 보이기만 하고 DP 기록·자리 분석엔 안 나옴), x,y,w,h, faces[{id 'f', w,h, eye[줄], bl[{id, no 블록 번호(직접 입력, 구역 안에서 하나), x,y,w,h, t 'n'|'led'|'st'}]}]}
     면은 고르지 않아요(원제님 2026-12-23): 구역마다 정면 판 하나(faces 는 늘 한 개, id 'f') · 아일랜드 네 면은 옆으로 이어서 그려요.
     칸 좌표는 0부터, 정면의 줄 0 = 맨 위.
   - vmd/place {m{브랜드: [블록 id]}, by, at} — 지금 배치(배치만 수정 · 처음 배치 · 나중엔 DP 옮기기) */

var FLOORS = ['1F', '2F'];
var BT = { n: '일반', led: 'LED', st: '적재' };
var LIM = { fw: [4, 100], fh: [4, 100], cw: [1, 30], ch: [1, 12] }; /* 바닥 가로·세로 · 정면 칸·줄 */

function emptyMap() {
  return { v: 1, fl: { '1F': { w: 16, h: 10, fx: [] }, '2F': { w: 16, h: 10, fx: [] } }, log: [] };
}
/* 저장된 문서를 늘 같은 모양으로 (빈 칸 채움) */
function normMap(m) {
  var o = emptyMap();
  if (!m || !m.fl) return o;
  /* 바닥 크기 수정은 기록 안 함 (원제님 2026-12-23) · 예전에 쌓인 줄도 뺌 */
  o.log = (m.log || []).filter((x) => !/바닥 크기 수정$/.test(x.t)).slice(-50);
  FLOORS.forEach(function (f) {
    var x = m.fl[f] || {};
    o.fl[f] = {
      w: +x.w || 16,
      h: +x.h || 10,
      fx: (x.fx || []).map(function (q) {
        return {
          id: q.id,
          no: String(q.no || (q.ob ? '' : '?')),
          ob: !!q.ob,
          x: +q.x || 0,
          y: +q.y || 0,
          w: +q.w || 1,
          h: +q.h || 1,
          faces: oneFace(q.faces).map(function (fc) {
            return {
              id: fc.id,
              w: +fc.w || 6,
              h: +fc.h || 5,
              eye: (fc.eye || []).map(Number),
              bl: (fc.bl || []).map(function (b) {
                return {
                  id: b.id,
                  no: String(b.no || '?'),
                  x: +b.x || 0,
                  y: +b.y || 0,
                  w: +b.w || 1,
                  h: +b.h || 1,
                  t: BT[b.t] ? b.t : 'n',
                };
              }),
            };
          }),
        };
      }),
    };
  });
  return o;
}
function clamp(v, a) {
  return Math.max(a[0], Math.min(a[1], Math.round(+v || 0)));
}
/* 두 칸 묶음이 겹치나 */
function overlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
/* 고른 두 칸 → 네모 */
function rectOf(a, b) {
  var x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y);
  return { x: x, y: y, w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
}
/* 판 안에 있고 다른 것과 안 겹치면 '' · 아니면 이유 */
function fitErr(r, W, H, list, except) {
  if (r.x < 0 || r.y < 0 || r.x + r.w > W || r.y + r.h > H) return '판 밖으로 나가요';
  for (var i = 0; i < list.length; i++) if (list[i].id !== except && overlap(r, list[i])) return '다른 것과 겹쳐요';
  return '';
}
function findFx(m, id) {
  for (var i = 0; i < FLOORS.length; i++) {
    var L = m.fl[FLOORS[i]].fx;
    for (var j = 0; j < L.length; j++) if (L[j].id === id) return { fl: FLOORS[i], fx: L[j] };
  }
  return null;
}
function faceOf(fx, id) {
  return (fx.faces || []).filter((f) => f.id === id)[0] || null;
}
function fxName(fx) {
  return fx.ob ? fx.no || '구조물' : fx.no + ' 구역';
}
function cleanNo(v) {
  return String(v == null ? '' : v)
    .trim()
    .toUpperCase();
}
/* 글자 수: 구역 기호·블록 번호 6자, 구조물 이름 12자 (원제님 2026-12-28, 예전 4자·10자) */
var NO_MAX = 6,
  OB_MAX = 12;
/* 기호·번호로 쓸 수 있나 (글자·숫자와 - _ · 기호만으로는 안 됨): '' 또는 까닭 (자동으로 매기지 않음 — 만든 순서대로 붙으면 꼬여서) */
function noBad(no, what) {
  return !no
    ? what + ' 입력해 주세요'
    : no.length <= NO_MAX && /^[0-9A-Z가-힣_-]+$/.test(no) && /[0-9A-Z가-힣]/.test(no)
      ? ''
      : what + ' 글자·숫자와 - _ 로 ' + NO_MAX + '자까지 입력해 주세요 (예: A, B-1, C_2)';
}
/* 진열대면 기호(6자까지·겹치면 안 됨), 구조물이면 이름(비워도 됨) → {no, e 까닭} */
function noOf(m, p, except) {
  if (p.ob)
    return {
      no: String(p.no == null ? '' : p.no)
        .trim()
        .slice(0, OB_MAX),
      e: '',
    };
  var no = cleanNo(p.no);
  return { no: no, e: noErr(m, no, except) };
}
function noErr(m, no, except) {
  return (
    noBad(no, '구역 기호를') ||
    (allFx(m).some((q) => q.fx.no === no && q.fx.id !== except) ? '이미 사용 중인 구역 기호예요: ' + no : '')
  );
}
function blNoErr(fx, no, except) {
  return (
    noBad(no, '블록 번호를') ||
    (blNos(fx, except).indexOf(no) >= 0 ? '이 구역에서 이미 사용 중인 번호예요: ' + fx.no + '-' + no : '')
  );
}
/* 기호에 - 를 쓰면 'A-1' 구역의 2번과 'A' 구역의 1-2번이 같은 이름이 돼서 막아요 · L = 새로 생길 이름들, fxId = 그 구역 */
function lbErr(m, L, fxId) {
  var hit = '';
  allFx(m).forEach(function (q) {
    if (q.fx.id !== fxId)
      q.fx.faces.forEach((f) =>
        f.bl.forEach(function (b) {
          if (L.indexOf(blLabel(q.fx, b)) >= 0) hit = blLabel(q.fx, b);
        }),
      );
  });
  return hit ? '다른 구역에 같은 이름의 블록이 있어요: ' + hit : '';
}
/* 번호 순서: 1, 2, 10, A … */
function byNo(a, b) {
  return String(a).localeCompare(String(b), 'ko', { numeric: true });
}
/* 그 구역에서 쓰는 블록 번호 */
function blNos(fx, except) {
  var o = [];
  fx.faces.forEach((f) => f.bl.forEach((b) => b.id !== except && o.push(b.no)));
  return o.sort(byNo);
}
function blLabel(fx, bl) {
  return fx.no + '-' + bl.no;
}
/* 높이: 눈높이 줄과 겹치면 eye · 그보다 위 up · 아래 down · 눈높이 줄이 없으면 '' */
function heightOf(face, bl) {
  var E = (face.eye || []).slice().sort((a, b) => a - b);
  if (!E.length) return '';
  for (var y = bl.y; y < bl.y + bl.h; y++) if (E.indexOf(y) >= 0) return 'eye';
  return bl.y + bl.h - 1 < E[0] ? 'up' : 'down';
}
var HT = { eye: '눈높이', up: '위', down: '아래' };

/* ── 바꾸기 (m 을 직접 고쳐요 · 트랜잭션 안에서 새로 읽은 지도에 다시 적용) ── */
function addFx(m, fl, r, p, id) {
  var F = m.fl[fl],
    e = fitErr(r, F.w, F.h, F.fx);
  var q = noOf(m, p);
  e = e || q.e;
  if (e) return e;
  var fx = {
    id: id,
    no: q.no,
    ob: !!p.ob,
    x: r.x,
    y: r.y,
    w: r.w,
    h: r.h,
    faces: [newFace('f')],
  };
  F.fx.push(fx);
  return '';
}
/* 면을 골라 만든 예전 구역 → 한 판으로: 뒤·옆 면 블록을 오른쪽에 이어 붙여요 (블록 id·배치 그대로) */
function oneFace(L) {
  L = L && L.length ? L : [newFace('f')];
  if (L.length === 1) return [Object.assign({}, L[0], { id: 'f' })];
  var o = { id: 'f', w: 0, h: 1, eye: L[0].eye || [], bl: [] };
  L.forEach(function (fc) {
    (fc.bl || []).forEach((b) => o.bl.push(Object.assign({}, b, { x: (+b.x || 0) + o.w })));
    o.w += +fc.w || 6;
    o.h = Math.max(o.h, +fc.h || 5);
  });
  return [o];
}
function newFace(id) {
  return { id: id, w: 6, h: 5, eye: [1, 2], bl: [] };
}
function setFx(m, id, p) {
  var f = findFx(m, id);
  if (!f) return '구역이 없어요';
  var fx = f.fx;
  if (p.ob && fxBlocks(fx).length)
    return '블록이 있어서 진열대 체크를 해제할 수 없어요. 정면 편집에서 블록을 먼저 삭제해 주세요';
  var q = noOf(m, p, id);
  var e =
    q.e ||
    lbErr(
      m,
      blNos(fx).map((n) => q.no + '-' + n),
      id,
    );
  if (e) return e;
  fx.no = q.no;
  fx.ob = !!p.ob;
  return '';
}
/* 지우면 사라질 블록 id (배치에서 빼려고) */
function fxBlocks(fx) {
  var o = [];
  (fx.faces || []).forEach((f) => f.bl.forEach((b) => o.push(b.id)));
  return o;
}
function delFx(m, id) {
  var f = findFx(m, id);
  if (!f) return [];
  var ids = fxBlocks(f.fx);
  m.fl[f.fl].fx = m.fl[f.fl].fx.filter((x) => x.id !== id);
  return ids;
}
/* 바닥 크기: 구역이 밖으로 나가면 못 줄임 */
function setFloor(m, fl, w, h) {
  var F = m.fl[fl];
  w = clamp(w, LIM.fw);
  h = clamp(h, LIM.fh);
  if (F.fx.some((x) => x.x + x.w > w || x.y + x.h > h)) return '구역이 밖으로 나가서 줄일 수 없어요';
  F.w = w;
  F.h = h;
  return '';
}
function setFace(m, fxId, faceId, w, h) {
  var f = findFx(m, fxId),
    fc = f && faceOf(f.fx, faceId);
  if (!fc) return '면이 없어요';
  w = clamp(w, LIM.cw);
  h = clamp(h, LIM.ch);
  if (fc.bl.some((b) => b.x + b.w > w || b.y + b.h > h)) return '블록이 밖으로 나가서 줄일 수 없어요';
  fc.w = w;
  fc.h = h;
  fc.eye = fc.eye.filter((y) => y < h);
  return '';
}
function toggleEye(m, fxId, faceId, y) {
  var f = findFx(m, fxId),
    fc = f && faceOf(f.fx, faceId);
  if (!fc) return '면이 없어요';
  var i = fc.eye.indexOf(y);
  if (i >= 0) fc.eye.splice(i, 1);
  else if (y >= 0 && y < fc.h) fc.eye.push(y);
  fc.eye.sort((a, b) => a - b);
  return '';
}
function addBlock(m, fxId, faceId, r, t, id, no) {
  var f = findFx(m, fxId),
    fc = f && faceOf(f.fx, faceId);
  if (!fc) return '면이 없어요';
  if (f.fx.ob) return '진열대가 아니에요';
  no = cleanNo(no);
  var e = fitErr(r, fc.w, fc.h, fc.bl) || blNoErr(f.fx, no) || lbErr(m, [f.fx.no + '-' + no], fxId);
  if (e) return e;
  fc.bl.push({ id: id, no: no, x: r.x, y: r.y, w: r.w, h: r.h, t: BT[t] ? t : 'n' });
  return '';
}
function setBlock(m, blId, t) {
  var b = findBl(m, blId);
  if (!b) return '블록이 없어요';
  b.bl.t = BT[t] ? t : 'n';
  return '';
}
function setBlockNo(m, blId, no) {
  var b = findBl(m, blId);
  if (!b) return '블록이 없어요';
  no = cleanNo(no);
  var e = blNoErr(b.fx, no, blId) || lbErr(m, [b.fx.no + '-' + no], b.fx.id);
  if (!e) b.bl.no = no;
  return e;
}
function delBlock(m, blId) {
  var b = findBl(m, blId);
  if (!b) return '블록이 없어요';
  b.face.bl = b.face.bl.filter((x) => x.id !== blId);
  return '';
}
function findBl(m, blId) {
  for (var i = 0; i < FLOORS.length; i++) {
    var L = m.fl[FLOORS[i]].fx;
    for (var j = 0; j < L.length; j++)
      for (var k = 0; k < L[j].faces.length; k++) {
        var fc = L[j].faces[k],
          b = fc.bl.filter((x) => x.id === blId)[0];
        if (b) return { fl: FLOORS[i], fx: L[j], face: fc, bl: b };
      }
  }
  return null;
}
function addLog(m, t, byN, at) {
  m.log = (m.log || []).concat([{ t: String(t).slice(0, 80), byN: byN || '', at: at }]).slice(-50);
}

/* ── 배치 ── */
/* 모든 블록 (화면·통계용) */
function allBlocks(m) {
  var o = [];
  FLOORS.forEach(function (fl) {
    m.fl[fl].fx.forEach(function (fx) {
      fx.faces.forEach(function (fc) {
        fc.bl.forEach(function (b) {
          o.push({ id: b.id, fl: fl, fx: fx, face: fc, bl: b, label: blLabel(fx, b), t: b.t, h: heightOf(fc, b) });
        });
      });
    });
  });
  return o;
}
/* 블록 → 놓인 브랜드 (가나다) */
function byBlock(place) {
  var o = {},
    M = (place && place.m) || {};
  Object.keys(M).forEach(function (br) {
    (M[br] || []).forEach(function (id) {
      (o[id] = o[id] || []).push(br);
    });
  });
  Object.keys(o).forEach((k) => o[k].sort((a, b) => a.localeCompare(b, 'ko')));
  return o;
}
/* 처음 배치 진행: 브랜드가 하나라도 들어간 블록 / 전체 블록 */
function placeStats(m, place) {
  var B = allBlocks(m),
    bb = byBlock(place),
    done = B.filter((x) => (bb[x.id] || []).length).length;
  return { total: B.length, done: done };
}
/* 한 블록의 브랜드를 통째로 바꾸기 → 새 m (지도에 없는 블록 id 는 정리) */
function setBlockBrands(place, blId, brands, valid) {
  var M = Object.assign({}, (place && place.m) || {}),
    want = {};
  brands.forEach((b) => (want[b] = 1));
  Object.keys(M).forEach(function (br) {
    var L = (M[br] || []).filter((id) => id !== blId && (!valid || valid[id]));
    if (want[br]) L.push(blId);
    if (L.length) M[br] = L;
    else delete M[br];
  });
  brands.forEach(function (br) {
    if (!M[br]) M[br] = [blId];
  });
  return M;
}
/* 블록을 지우면 거기 놓인 브랜드에서 그 블록을 뺌 → 새 m · 자리가 다 없어진 브랜드 수 */
function dropBlocks(place, ids) {
  var M = Object.assign({}, (place && place.m) || {}),
    gone = 0,
    hit = 0,
    S = {};
  ids.forEach((i) => (S[i] = 1));
  Object.keys(M).forEach(function (br) {
    var L = M[br] || [],
      K = L.filter((id) => !S[id]);
    if (K.length !== L.length) hit++;
    if (K.length) M[br] = K;
    else if (L.length) {
      delete M[br];
      gone++;
    }
  });
  return { m: M, hit: hit, gone: gone };
}
/* 지울 블록들에 놓인 브랜드 수 (지우기 전에 알려 줌) */
function brandsOn(place, ids) {
  var bb = byBlock(place),
    o = {};
  ids.forEach((id) => (bb[id] || []).forEach((b) => (o[b] = 1)));
  return Object.keys(o).length;
}
/* 브랜드 자리: 진열 블록 · 적재 블록 이름표 */
function brandLoc(m, place, br) {
  var ids = ((place && place.m) || {})[br] || [],
    B = {},
    o = { show: [], st: [] };
  allBlocks(m).forEach((x) => (B[x.id] = x));
  ids.forEach(function (id) {
    var x = B[id];
    if (x) (x.t === 'st' ? o.st : o.show).push(x.label);
  });
  return o;
}

/* ── 3단계 연결 (DP 기록 v3 · 자리 효과) ── */
var HRANK = { eye: 3, up: 2, down: 1, '': 0 };
/* 블록들 → 그때 모습 사본 (DP 기록에 남김, 나중에 지도를 고쳐도 안 바뀜)
   {fx, fl, name, bl[id], lb[이름표], t 'led'|'n', h 가장 좋은 높이} · 적재 블록은 뺌 · 여러 구역이면 블록이 가장 많은 구역 */
function snapOf(m, ids) {
  var B = {},
    L = [],
    cnt = {};
  allBlocks(m).forEach((x) => (B[x.id] = x));
  (ids || []).forEach(function (id) {
    var x = B[id];
    if (x && x.t !== 'st') {
      L.push(x);
      cnt[x.fx.id] = (cnt[x.fx.id] || 0) + 1;
    }
  });
  if (!L.length) return null;
  var top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0],
    fx = L.filter((x) => x.fx.id === top)[0];
  return {
    fx: top,
    fl: fx.fl,
    name: fxName(fx.fx),
    bl: L.map((x) => x.id),
    lb: L.map((x) => x.label),
    t: L.some((x) => x.t === 'led') ? 'led' : 'n',
    h: L.map((x) => x.h).sort((a, b) => HRANK[b] - HRANK[a])[0] || '',
  };
}
/* 브랜드의 진열 블록 id · 적재 블록 id (지도에 있는 것만) */
function brandIds(m, place, br) {
  var B = {},
    o = { show: [], st: [] };
  allBlocks(m).forEach((x) => (B[x.id] = x));
  (((place && place.m) || {})[br] || []).forEach(function (id) {
    if (B[id]) (B[id].t === 'st' ? o.st : o.show).push(id);
  });
  return o;
}
/* 위치 기준 DP → 새 배치 m (원제님 2026-12-28): 고른 블록 ids 에서만 바꾸고, 같은 브랜드의 다른 위치·적재는 그대로
   ch [{b 브랜드, k 'in'|'out'|'stay', fr 빠진 블록 id(옮겨 옴), to 옮겨 간 블록 id, rem 일부 상품만 빼서 브랜드는 여기 남음}] */
function dpPlace(place, ids, ch) {
  var M = Object.assign({}, (place && place.m) || {});
  (ch || []).forEach(function (c) {
    if (c.k !== 'in' && c.k !== 'out') return;
    var add = (c.k === 'in' ? ids : c.to) || [],
      del = (c.k === 'in' ? c.fr : c.rem ? [] : ids) || [],
      L = (M[c.b] || []).filter((id) => del.indexOf(id) < 0);
    add.forEach((id) => L.indexOf(id) < 0 && L.push(id));
    if (L.length) M[c.b] = L;
    else delete M[c.b];
  });
  return M;
}
/* 잘못 남긴 기록을 지울 때: 기록하기 전 배치로. 그사이 하나라도 바뀌었으면 null (남의 수정을 덮지 않게)
   ch 의 p0 = 기록 전 블록 id · p1 = 기록 뒤 블록 id */
function dpUndo(place, ch) {
  var M = Object.assign({}, (place && place.m) || {}),
    key = (L) => (L || []).slice().sort().join(),
    C = (ch || []).filter((c) => c.k !== 'stay');
  if (!C.length || !C.every((c) => c.p0 && c.p1 && key(M[c.b]) === key(c.p1))) return null;
  C.forEach(function (c) {
    if (c.p0.length) M[c.b] = c.p0.slice();
    else delete M[c.b];
  });
  return M;
}
/* 지금 배치 → 브랜드마다 진열 자리 {구역 id: {fl, name, good(LED·눈높이 블록이 있나), lb[]}} · 적재 {브랜드: [이름표]} */
function placeIndex(m, place) {
  var B = {},
    show = {},
    st = {};
  allBlocks(m).forEach((x) => (B[x.id] = x));
  var PM = (place && place.m) || {};
  Object.keys(PM).forEach(function (br) {
    (PM[br] || []).forEach(function (id) {
      var x = B[id];
      if (!x) return;
      if (x.t === 'st') return void (st[br] = st[br] || []).push(x.label);
      var s = (show[br] = show[br] || {}),
        o =
          s[x.fx.id] ||
          (s[x.fx.id] = {
            fx: x.fx.id,
            fl: x.fl,
            name: fxName(x.fx),
            good: false,
            lb: [],
          });
      o.lb.push(x.label);
      if (x.t === 'led' || x.h === 'eye') o.good = true;
    });
  });
  return { show: show, st: st };
}
/* 하루 배치 한 장 (vmdday, 서버가 밤마다) = {b{브랜드: [구역 id]}, fx{구역 id: {fl, name, led, eye}}} · 적재는 뺌 · 구역이 없으면 null */
function daySnap(m, place) {
  var o = { b: {}, fx: {} },
    show = placeIndex(m, place).show;
  Object.keys(show).forEach((br) => (o.b[br] = Object.keys(show[br]).sort()));
  if (!Object.keys(o.b).length) return null;
  allFx(m).forEach(function (q) {
    o.fx[q.fx.id] = { fl: q.fl, name: fxName(q.fx), led: false, eye: false };
  });
  allBlocks(m).forEach(function (x) {
    if (x.t === 'led') o.fx[x.fx.id].led = true;
    if (x.t !== 'st' && x.h === 'eye') o.fx[x.fx.id].eye = true;
  });
  return o;
}
/* 지금 남길 날: 밤 11시 50분부터 = 오늘 · 자정 뒤 30분까지 = 어제(못 남겼으면) · 그 밖 '' (min = 서울 시각 분) */
function snapDay(date, min, prev) {
  return min >= 1430 ? date : min < 30 ? prev : '';
}
/* 저장 문서들 vmdday/{YYYY-MM} {d{날짜: JSON}} → {날짜: 배치} (글이 깨진 날은 없는 날로) */
function snapsOf(docs) {
  var o = {};
  docs.forEach(function (x) {
    var d = (x && x.d) || {};
    Object.keys(d).forEach(function (k) {
      try {
        o[k] = JSON.parse(d[k]);
      } catch {
        /* 그 날은 건너뜀 */
      }
    });
  });
  return o;
}
/* 구역 목록 (지도 순서) */
/* 진열대(구역) 전부 — 구조물은 뺌: DP 기록·자리 분석·기호 겹침이 모두 이걸 써요 */
function allFx(m) {
  var o = [];
  FLOORS.forEach((fl) => m.fl[fl].fx.forEach((fx) => fx.ob || o.push({ fl: fl, fx: fx })));
  return o;
}

export {
  NO_MAX,
  OB_MAX,
  daySnap,
  snapDay,
  snapsOf,
  snapOf,
  brandIds,
  dpPlace,
  dpUndo,
  placeIndex,
  allFx,
  FLOORS,
  BT,
  HT,
  LIM,
  emptyMap,
  normMap,
  overlap,
  rectOf,
  fitErr,
  findFx,
  findBl,
  faceOf,
  fxName,
  byNo,
  blNos,
  setBlockNo,
  blLabel,
  heightOf,
  addFx,
  setFx,
  delFx,
  fxBlocks,
  setFloor,
  setFace,
  toggleEye,
  addBlock,
  setBlock,
  delBlock,
  addLog,
  allBlocks,
  byBlock,
  placeStats,
  setBlockBrands,
  dropBlocks,
  brandsOn,
  brandLoc,
};
