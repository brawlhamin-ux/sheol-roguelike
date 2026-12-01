'use strict';
/* =========================================================
   던전 생성 · 시야(Fog of War) · 경로 탐색
   ========================================================= */

const TILE = { WALL: 0, FLOOR: 1, STAIRS: 2 };

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, a, b) { return a + Math.floor(rng() * (b - a + 1)); }
function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }

function generateDungeon(floor, rng) {
  const w = CONFIG.MAP_W, h = CONFIG.MAP_H;
  const tiles = new Uint8Array(w * h); // 0 = wall
  const rooms = [];
  const bossFloor = !!FLOORS[floor - 1].boss;

  const maxRooms = 13;
  for (let attempt = 0; attempt < 160 && rooms.length < maxRooms; attempt++) {
    let rw = randInt(rng, 4, 9), rh = randInt(rng, 4, 7);
    if (bossFloor && rooms.length === maxRooms - 1) { rw = 11; rh = 9; }
    const rx = randInt(rng, 2, w - rw - 3);
    const ry = randInt(rng, 2, h - rh - 3);
    let overlaps = false;
    for (const r of rooms) {
      if (rx < r.x + r.w + 1 && rx + rw + 1 > r.x && ry < r.y + r.h + 1 && ry + rh + 1 > r.y) {
        overlaps = true; break;
      }
    }
    if (overlaps) continue;
    rooms.push({ x: rx, y: ry, w: rw, h: rh, cx: rx + (rw >> 1), cy: ry + (rh >> 1) });
  }

  // 방 파기
  for (const r of rooms) {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) tiles[y * w + x] = TILE.FLOOR;
    }
  }

  function carveH(x1, x2, y) {
    const a = Math.min(x1, x2), b = Math.max(x1, x2);
    for (let x = a; x <= b; x++) tiles[y * w + x] = TILE.FLOOR;
  }
  function carveV(y1, y2, x) {
    const a = Math.min(y1, y2), b = Math.max(y1, y2);
    for (let y = a; y <= b; y++) tiles[y * w + x] = TILE.FLOOR;
  }
  function connect(a, b) {
    if (rng() < 0.5) { carveH(a.cx, b.cx, a.cy); carveV(a.cy, b.cy, b.cx); }
    else { carveV(a.cy, b.cy, a.cx); carveH(a.cx, b.cx, b.cy); }
  }

  for (let i = 1; i < rooms.length; i++) connect(rooms[i - 1], rooms[i]);
  // 고리(루프)를 만들어 외길을 줄인다
  const extra = Math.min(4, Math.floor(rooms.length / 3));
  for (let i = 0; i < extra; i++) {
    const a = pick(rng, rooms), b = pick(rng, rooms);
    if (a !== b) connect(a, b);
  }

  const start = { x: rooms[0].cx, y: rooms[0].cy };
  // 시작 방 주변을 조금 넓힌다
  let far = rooms[rooms.length - 1], farD = -1;
  for (const r of rooms) {
    const d = Math.abs(r.cx - start.x) + Math.abs(r.cy - start.y);
    if (d > farD) { farD = d; far = r; }
  }
  const stairs = { x: far.cx, y: far.cy };
  tiles[stairs.y * w + stairs.x] = TILE.STAIRS;

  return { w, h, tiles, rooms, start, stairs, bossRoom: far };
}

function tileAt(map, x, y) {
  if (x < 0 || y < 0 || x >= map.w || y >= map.h) return TILE.WALL;
  return map.tiles[y * map.w + x];
}

function isWalkable(map, x, y) {
  return tileAt(map, x, y) !== TILE.WALL;
}

function chebyshev(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

/* 브레젠험 — 시야 판정용 */
function lineClear(map, x0, y0, x1, y1) {
  let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  let sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  let guard = 0;
  while (guard++ < 200) {
    if (x === x1 && y === y1) return true;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === x1 && y === y1) return true;
    if (tileAt(map, x, y) === TILE.WALL) return false;
  }
  return false;
}

function lineTiles(x0, y0, x1, y1) {
  const out = [];
  let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  let sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  for (let i = 0; i < 200; i++) {
    out.push({ x, y });
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  return out;
}

/* 시야 계산: 벽면도 보이게 한다 */
function computeFOV(map, px, py, radius, out) {
  out.fill(0);
  const r = Math.ceil(radius);
  for (let y = py - r; y <= py + r; y++) {
    for (let x = px - r; x <= px + r; x++) {
      if (x < 0 || y < 0 || x >= map.w || y >= map.h) continue;
      const d = Math.hypot(x - px, y - py);
      if (d > radius + 0.35) continue;
      if (lineClear(map, px, py, x, y)) out[y * map.w + x] = 1;
    }
  }
  out[py * map.w + px] = 1;
  return out;
}

/* BFS 최단 경로 — target에 적이 있어도 도달은 못 하지만 옆까지는 간다 */
function findPath(map, sx, sy, tx, ty, blocked) {
  if (sx === tx && sy === ty) return [];
  const w = map.w, h = map.h;
  const prev = new Int32Array(w * h).fill(-1);
  const seen = new Uint8Array(w * h);
  const q = [sy * w + sx];
  seen[sy * w + sx] = 1;
  let head = 0, found = -1;
  const goal = ty * w + tx;
  while (head < q.length) {
    const cur = q[head++];
    if (cur === goal) { found = cur; break; }
    const cx = cur % w, cy = (cur / w) | 0;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < 4; i++) {
      const nx = cx + dirs[i][0], ny = cy + dirs[i][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (seen[ni]) continue;
      if (!isWalkable(map, nx, ny)) continue;
      if (blocked && blocked(nx, ny) && ni !== goal) continue;
      seen[ni] = 1; prev[ni] = cur; q.push(ni);
    }
    if (q.length > 3000) break;
  }
  if (found < 0) return [];
  const path = [];
  let cur = found;
  while (cur !== sy * w + sx && cur >= 0) {
    path.push({ x: cur % w, y: (cur / w) | 0 });
    cur = prev[cur];
  }
  path.reverse();
  return path;
}
