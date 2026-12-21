/* 🗺 VMD 플라노그램 계산 (원제님 2026-12-21 · 계획 docs/plan-vmd-planogram.md 2단계)
   화면(web/src/vmdmap.js)과 테스트(tests/vmdmap.test.js)가 같이 써요. 다른 파일을 가져오지 않아요.
   - vmd/map {v:1, fl{'1F':{w,h,fx[]}}, n(다음 진열대 번호), log[{t,byN,at}], by, at}
     fx {id, no, name, x,y,w,h, kind 'cat'|'pub', cats[], faces[{id 'f'|'b'|'l'|'r', w,h, eye[줄], bn(다음 블록 번호), bl[{id, no, x,y,w,h, t 'n'|'led'|'st'}]}]}
     칸 좌표는 0부터, 정면의 줄 0 = 맨 위.
   - vmd/place {m{브랜드: [블록 id]}, by, at} — 지금 배치(배치만 수정 · 처음 배치 · 나중엔 DP 옮기기) */

var FLOORS = ['1F', '2F'];
var FACES = [
  ['f', '앞'],
  ['b', '뒤'],
  ['l', '왼쪽'],
  ['r', '오른쪽'],
];
var BT = { n: '일반', led: 'LED', st: '적재' };
var LIM = { fw: [4, 40], fh: [4, 30], cw: [1, 30], ch: [1, 12] }; /* 바닥 가로·세로 · 정면 칸·줄 */

function emptyMap() {
  return { v: 1, n: 1, fl: { '1F': { w: 16, h: 10, fx: [] }, '2F': { w: 16, h: 10, fx: [] } }, log: [] };
}
/* 저장된 문서를 늘 같은 모양으로 (빈 칸 채움) */
function normMap(m) {
  var o = emptyMap();
  if (!m || !m.fl) return o;
  o.n = +m.n || 1;
  o.log = (m.log || []).slice(-50);
  FLOORS.forEach(function (f) {
    var x = m.fl[f] || {};
    o.fl[f] = {
      w: +x.w || 16,
      h: +x.h || 10,
      fx: (x.fx || []).map(function (q) {
        return {
          id: q.id,
          no: +q.no || 0,
          name: q.name || '',
          x: +q.x || 0,
          y: +q.y || 0,
          w: +q.w || 1,
          h: +q.h || 1,
          kind: q.kind === 'pub' ? 'pub' : 'cat',
          cats: (q.cats || []).slice(),
          faces: (q.faces || []).map(function (fc) {
            return {
              id: fc.id,
              w: +fc.w || 6,
              h: +fc.h || 5,
              eye: (fc.eye || []).map(Number),
              bn: +fc.bn || 1,
              bl: (fc.bl || []).map(function (b) {
                return {
                  id: b.id,
                  no: +b.no || 0,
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
  return fx.name ? fx.no + ' ' + fx.name : '진열대 ' + fx.no;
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
  if (e) return e;
  var fx = {
    id: id,
    no: m.n || 1,
    name: String(p.name || '').slice(0, 30),
    x: r.x,
    y: r.y,
    w: r.w,
    h: r.h,
    kind: p.kind === 'pub' ? 'pub' : 'cat',
    cats: p.kind === 'pub' ? [] : (p.cats || []).slice(0, 10),
    faces: [],
  };
  (p.faces && p.faces.length ? p.faces : ['f']).forEach((f) => fx.faces.push(newFace(f)));
  m.n = fx.no + 1;
  F.fx.push(fx);
  return '';
}
function newFace(id) {
  return { id: id, w: 6, h: 5, eye: [1, 2], bn: 1, bl: [] };
}
function setFx(m, id, p) {
  var f = findFx(m, id);
  if (!f) return '진열대가 없어요';
  var fx = f.fx;
  if (p.name != null) fx.name = String(p.name).slice(0, 30);
  if (p.kind) fx.kind = p.kind === 'pub' ? 'pub' : 'cat';
  if (p.cats) fx.cats = p.cats.slice(0, 10);
  if (fx.kind === 'pub') fx.cats = [];
  if (p.faces) {
    var keep = fx.faces.filter((x) => p.faces.indexOf(x.id) >= 0);
    p.faces.forEach(function (k) {
      if (!keep.some((x) => x.id === k)) keep.push(newFace(k));
    });
    fx.faces = FACES.map((x) => x[0])
      .map((k) => keep.filter((x) => x.id === k)[0])
      .filter(Boolean);
  }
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
/* 바닥 크기: 진열대가 밖으로 나가면 못 줄임 */
function setFloor(m, fl, w, h) {
  var F = m.fl[fl];
  w = clamp(w, LIM.fw);
  h = clamp(h, LIM.fh);
  if (F.fx.some((x) => x.x + x.w > w || x.y + x.h > h)) return '진열대가 밖으로 나가서 줄일 수 없어요';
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
function addBlock(m, fxId, faceId, r, t, id) {
  var f = findFx(m, fxId),
    fc = f && faceOf(f.fx, faceId);
  if (!fc) return '면이 없어요';
  var e = fitErr(r, fc.w, fc.h, fc.bl);
  if (e) return e;
  /* 블록 번호 = 진열대 안에서 면을 통틀어 이어서 (3-1, 3-2 …) */
  var no = 1;
  f.fx.faces.forEach((x) => x.bl.forEach((b) => (no = Math.max(no, b.no + 1))));
  fc.bl.push({ id: id, no: no, x: r.x, y: r.y, w: r.w, h: r.h, t: BT[t] ? t : 'n' });
  return '';
}
function setBlock(m, blId, t) {
  var b = findBl(m, blId);
  if (!b) return '블록이 없어요';
  b.bl.t = BT[t] ? t : 'n';
  return '';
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

export {
  FLOORS,
  FACES,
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
