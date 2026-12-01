'use strict';
/* =========================================================
   SHEOL // 심연 기록 — 게임 본체
   턴제 그리드 로그라이크 · 외부 의존성 없음
   ========================================================= */

const Game = (() => {
  let G = null;
  let lastT = 0;
  const held = { dir: null, next: 0 };
  let hudTimer = 0;

  /* ---------------- 상태 생성 ---------------- */
  function createState() {
    const P = {
      x: 0, y: 0, facing: { x: 0, y: 1 },
      hp: 62, maxHp: 62, sp: 6, maxSp: 6,
      atk: 8, def: 1, lvl: 1, exp: 0, expNext: 14, gold: 24,
      crit: 0.06, critDmg: 1.75, healMult: 1, goldMult: 1, shopMult: 1,
      dmgReduce: 0, cdr: 0, dashCdr: 0, fovBonus: 0,
      skills: { dash: { cd: 0 }, cleave: { cd: 0 }, guard: { cd: 0 }, heal: { cd: 0 } },
      items: [], relics: [], tags: {},
      status: { guard: false, stealth: 0, ward: 0, burn: 0, echo: false },
      hurtT: 0, reviveUsed: false,
    };
    return {
      phase: 'title',
      seed: 1,
      floor: 1,
      floorTint: FLOORS[0].tint,
      map: null, visible: null, explored: null,
      player: P,
      enemies: [], projectiles: [], telegraphs: [],
      particles: [], floats: [], rings: [], slashes: [],
      objects: { gold: [], items: [], chests: [], altars: [], shops: [], traps: [] },
      stats: { kills: 0, gold: 0 },
      turn: 0, shake: 0,
      isBossFloor: false, bossAlive: false,
      path: [], nextStepAt: 0,
      seenTypes: {}, shopOpen: null, altarOpen: null,
      pendingRelics: 0, relicChoices: [], relicReason: '',
      deathShown: false, deathCause: '',
      victoryShown: false,
      logQueue: [],
    };
  }

  /* ---------------- 유틸 ---------------- */
  const P = () => G.player;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const irnd = (a, b) => Math.floor(rnd(a, b + 1));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function hasTag(t) { return !!P().tags[t]; }
  function enemyAt(x, y) { return G.enemies.find((e) => e.hp > 0 && e.x === x && e.y === y); }
  function enemiesIn(radius, x, y) {
    return G.enemies.filter((e) => e.hp > 0 && Math.max(Math.abs(e.x - x), Math.abs(e.y - y)) <= radius);
  }
  function visibleAt(x, y) { return G.visible && G.visible[y * G.map.w + x] === 1; }

  function addFloat(x, y, text, color, size) {
    G.floats.push({ x, y, text: String(text), color: color || '#f4f1ff', size: size || 15, life: 950, max: 950, rise: 0 });
  }

  function burst(x, y, color, n, power) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.4 + Math.random() * 2.2) * (power || 1);
      G.particles.push({
        x, y, ox: 0, oy: 0,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 380 + Math.random() * 320, max: 700,
        color, size: 1.4 + Math.random() * 2.4,
        kind: Math.random() < 0.5 ? 'spark' : 'dot',
      });
    }
  }

  function ring(x, y, color, grow) {
    G.rings.push({ x, y, r: 0.18, grow: grow || 1.6, life: 420, max: 420, color: color || 'rgba(255,90,110,ALPHA)' });
  }

  function slash(x, y, angle, color) {
    G.slashes.push({ x, y, angle, color: color || 'rgba(255,255,255,0.9)', life: 230, max: 230 });
  }

  function log(msg, kind) { UI.log(msg, kind); }

  /* ---------------- 던전 생성 ---------------- */
  function buildFloor(floor) {
    const rng = mulberry32((G.seed + floor * 7919) >>> 0);
    const d = generateDungeon(floor, rng);
    // 보스층: 계단을 보스방 구석으로 옮겨 보스가 계단을 밟고 서지 않게 한다
    if (FLOORS[floor - 1].boss) {
      const br = d.bossRoom;
      d.tiles[d.stairs.y * d.w + d.stairs.x] = TILE.FLOOR;
      const sx = br.x + 1, sy = br.y + 1;
      d.stairs = { x: sx, y: sy };
      d.tiles[sy * d.w + sx] = TILE.STAIRS;
    }
    G.map = d;
    G.floor = floor;
    G.floorTint = FLOORS[floor - 1].tint;
    G.isBossFloor = !!FLOORS[floor - 1].boss;
    G.visible = new Uint8Array(d.w * d.h);
    G.explored = new Uint8Array(d.w * d.h);
    G.enemies = []; G.projectiles = []; G.telegraphs = [];
    G.particles = []; G.floats = []; G.rings = []; G.slashes = [];
    G.objects = { gold: [], items: [], chests: [], altars: [], shops: [], traps: [] };
    G.lamps = [];
    G.path = [];
    G.shopOpen = null;
    G.bossAlive = false;
    const p = G.player;
    p.x = d.start.x; p.y = d.start.y;
    p.facing = { x: 0, y: 1 };
    p.status.guard = false;
    p.status.stealth = 0;
    p.status.ward = 0;
    populate(floor, rng, d);
    updateFOV();
    Render.snap(G);
  }

  function anyObjectAt(x, y) {
    const o = G.objects;
    return o.gold.some((g) => g.x === x && g.y === y) ||
      o.items.some((i) => i.x === x && i.y === y) ||
      o.chests.some((c) => c.x === x && c.y === y) ||
      o.altars.some((a) => a.x === x && a.y === y) ||
      o.shops.some((s) => s.x === x && s.y === y) ||
      o.traps.some((t) => t.x === x && t.y === y);
  }

  function freeTileIn(room, rng, minDist) {
    const p = G.player;
    for (let i = 0; i < 90; i++) {
      const x = room.x + irnd(0, room.w - 1);
      const y = room.y + irnd(0, room.h - 1);
      if (!isWalkable(G.map, x, y)) continue;
      if (tileAt(G.map, x, y) === TILE.STAIRS) continue;
      if (chebyshev(x, y, p.x, p.y) < (minDist || 4)) continue;
      if (enemyAt(x, y) || anyObjectAt(x, y)) continue;
      return { x, y };
    }
    return null;
  }

  function populate(floor, rng, d) {
    const p = G.player;
    const bossRoom = G.isBossFloor ? d.bossRoom : null;
    const rooms = d.rooms;

    // 적 배치
    for (let ri = 1; ri < rooms.length; ri++) {
      const room = rooms[ri];
      if (bossRoom && room === bossRoom) continue;
      const count = irnd(1, 2 + Math.floor(floor / 2));
      for (let i = 0; i < count; i++) {
        const t = freeTileIn(room, rng, 5);
        if (!t) continue;
        const table = SPAWN_POOL[floor - 1];
        const type = weightedPick(rng, table);
        spawnEnemy(type, t.x, t.y);
      }
    }

    // 보스
    if (G.isBossFloor) {
      const br = d.bossRoom;
      const bx = br.cx, by = br.cy;
      if (FLOORS[floor - 1].boss === 'veteran_boss') {
        spawnEnemy('veteran_boss', bx, by);
        for (let i = 0; i < 2; i++) {
          const t = freeTileIn(br, rng, 2);
          if (t) spawnEnemy('apostle', t.x, t.y);
        }
      } else if (FLOORS[floor - 1].boss === 'embrace') {
        spawnEnemy('embrace', bx, by);
        spawnEnemy('heart_core', clamp(bx - 2, 1, d.w - 2), by);
        spawnEnemy('claw_core', clamp(bx + 2, 1, d.w - 2), by);
      }
      G.bossAlive = true;
    }

    // 골드 / 아이템
    for (let ri = 1; ri < rooms.length; ri++) {
      const room = rooms[ri];
      if (rng() < 0.62) {
        const t = freeTileIn(room, rng, 3);
        if (t) G.objects.gold.push({ x: t.x, y: t.y, amount: irnd(6, 13) + floor * 3 });
      }
      if (rng() < 0.38) {
        const t = freeTileIn(room, rng, 3);
        if (t) G.objects.items.push({ x: t.x, y: t.y, item: pick(rng, PICKUP_ITEMS) });
      }
    }

    // 벽 횟불 (분위기 조명)
    for (const r of rooms) {
      const spots = [[r.x + 1, r.y - 1], [r.x + r.w - 2, r.y - 1], [r.x - 1, r.y + 1], [r.x + r.w, r.y + 1]];
      for (const s of spots) {
        const lx = s[0], ly = s[1];
        if (lx < 1 || ly < 1 || lx >= d.w - 1 || ly >= d.h - 1) continue;
        if (tileAt(d, lx, ly) !== TILE.WALL) continue;
        if (isWalkable(d, lx, ly + 1) && rng() < 0.7) G.lamps.push({ x: lx, y: ly });
      }
    }

    // 상점
    if (floor >= 2 && rng() < 0.62) {
      const room = rooms[irnd(1, rooms.length - 1)];
      const t = freeTileIn(room, rng, 5);
      if (t) {
        const shop = { x: t.x, y: t.y, used: false, offers: makeShopOffers(rng, floor) };
        G.objects.shops.push(shop);
      }
    }

    // 제단
    if (rng() < 0.42) {
      const room = rooms[irnd(1, rooms.length - 1)];
      const t = freeTileIn(room, rng, 5);
      if (t) G.objects.altars.push({ x: t.x, y: t.y, used: false });
    }

    // 상자
    if (rng() < 0.7) {
      const room = rooms[irnd(1, rooms.length - 1)];
      const t = freeTileIn(room, rng, 4);
      if (t) G.objects.chests.push({ x: t.x, y: t.y, open: false });
    }

    // 함정
    const traps = 2 + Math.floor(floor * 0.9);
    for (let i = 0; i < traps; i++) {
      for (let tries = 0; tries < 60; tries++) {
        const x = irnd(1, d.w - 2), y = irnd(1, d.h - 2);
        if (!isWalkable(G.map, x, y)) continue;
        if (tileAt(G.map, x, y) === TILE.STAIRS) continue;
        if (chebyshev(x, y, p.x, p.y) < 4) continue;
        if (anyObjectAt(x, y)) continue;
        G.objects.traps.push({ x, y, armed: true, revealed: rng() < 0.22 });
        break;
      }
    }
  }

  function weightedPick(rng, table) {
    let total = 0;
    for (const t of table) total += t[1];
    let r = rng() * total;
    for (const t of table) { r -= t[1]; if (r <= 0) return t[0]; }
    return table[0][0];
  }

  function spawnEnemy(type, x, y) {
    const def = ENEMIES[type];
    if (!def) return null;
    const scale = def.boss || def.core ? 1 : 1 + (G.floor - 1) * 0.16;
    const e = {
      type, name: def.name, code: def.code,
      x, y, hp: Math.round(def.hp * scale), maxHp: Math.round(def.hp * scale),
      atk: Math.round(def.atk * (def.boss ? 1 : 1 + (G.floor - 1) * 0.12)),
      def: def.def, r: def.r, ai: def.ai, color: def.color,
      exp: def.exp, gold: def.gold,
      boss: !!def.boss, elite: !!def.elite, core: !!def.core,
      burn: 0, hurtT: 0, t: 0, cooldown: 0, chargeWind: 0, chargeDir: null,
      armed: false, form: null, aggro: false, seen: false,
    };
    if (type === 'mirror') e.atk = Math.max(5, Math.round(G.player.atk * 0.85));
    G.enemies.push(e);
    return e;
  }

  function makeShopOffers(rng, floor) {
    const pool = SHOP_STOCK.slice();
    // 섞기
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const offers = [];
    for (let i = 0; i < 4 && pool.length; i++) {
      const base = pool.pop();
      const o = {
        kind: base.kind, id: base.id, price: Math.round(base.price * (1 + (floor - 1) * 0.12) * (1 + G.player.shopMult)),
        sold: false,
      };
      if (base.kind === 'relic') {
        const owned = new Set(G.player.relics);
        const avail = RELICS.filter((r) => !owned.has(r.id));
        o.relic = avail.length ? avail[Math.floor(rng() * avail.length)] : RELICS[0];
      }
      offers.push(o);
    }
    return offers;
  }

  /* ---------------- 시야 ---------------- */
  function updateFOV() {
    const p = G.player;
    const r = CONFIG.FOV_BASE + p.fovBonus;
    computeFOV(G.map, p.x, p.y, r, G.visible);
    let changed = false;
    for (let i = 0; i < G.visible.length; i++) {
      if (G.visible[i] && !G.explored[i]) { G.explored[i] = 1; changed = true; }
    }
    if (changed) G.exploredVersion = (G.exploredVersion || 0) + 1;
  }

  /* ---------------- 전투 수치 ---------------- */
  function rollDamage(e, mult) {
    const p = G.player;
    let base = p.atk * mult + rnd(-1, 1);
    let crit = Math.random() < p.crit;
    if (crit) base *= p.critDmg;
    if (p.status.echo) base *= 1.6;
    if (hasTag('berserk') && p.hp <= p.maxHp * 0.35) base *= 1.6;
    if (hasTag('ranged_bonus') && chebyshev(p.x, p.y, e.x, e.y) >= 3) base *= 1.3;
    if (hasTag('dice') && Math.random() < 0.15) base *= 2;
    base -= e.def;
    if (e.type === 'embrace' && G.enemies.some((c) => c.core && c.hp > 0)) base *= 0.25;
    let dmg = Math.max(1, Math.round(base));
    if (hasTag('flat_dmg')) dmg += 3;
    return { dmg, crit };
  }

  function damageEnemy(e, dmg, opts) {
    if (!e || e.hp <= 0) return;
    opts = opts || {};
    e.hp -= dmg;
    e.hurtT = 220;
    e.aggro = true;
    addFloat(e.x, e.y, dmg, opts.crit ? '#ffd76a' : '#f2efff', opts.crit ? 21 : 15);
    burst(e.x, e.y, opts.crit ? '#ffd76a' : '#c72b3f', opts.crit ? 14 : 7);
    G.shake = Math.max(G.shake, opts.crit ? 7 : 3.5);
    if (!opts.silent) Sfx.hit(!!opts.crit);
    if (e.hp <= 0) killEnemy(e, opts);
  }

  function killEnemy(e, opts) {
    if (e.dead) return;
    e.dead = true;
    e.hp = 0;
    const p = G.player;
    burst(e.x, e.y, '#b31f31', 18, 1.3);
    ring(e.x, e.y, 'rgba(220,60,80,ALPHA)', 1.1);
    if (!e.core) {
      G.stats.kills++;
      const g = Math.round(irnd(e.gold[0], e.gold[1]) * p.goldMult);
      if (g > 0) gainGold(g, false);
      gainExp(e.exp);
    }
    if (hasTag('lifesteal')) heal(3);
    if (hasTag('chain') && Math.random() < 0.4) {
      for (const o of enemiesIn(1, e.x, e.y)) {
        if (o !== e) damageEnemy(o, 7, { silent: true });
      }
      ring(e.x, e.y, 'rgba(255,150,80,ALPHA)', 1.4);
    }
    if (e.core) {
      log(`${e.name} 파괴 — 봉인이 약해진다.`, 'boss');
      G.shake = 10;
      if (!G.enemies.some((c) => c.core && c.hp > 0)) {
        log('흑백의 포옹이 살을 드러냈다. 방어가 무너졌다!', 'boss');
        const boss = G.enemies.find((b) => b.type === 'embrace');
        if (boss) { boss.atk += 4; boss.cooldown = 0; }
        Sfx.bossRoar();
      }
    }
    if (e.boss) onBossKilled(e);
  }

  function gainGold(n, show) {
    const p = G.player;
    const g = Math.max(1, Math.round(n * p.goldMult));
    p.gold += g;
    G.stats.gold += g;
    if (show !== false) addFloat(p.x, p.y, '+' + g + '◆', '#ffd76a', 14);
    if (show !== false) Sfx.pickup();
  }

  function heal(amount) {
    const p = G.player;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + Math.max(1, Math.round(amount * p.healMult)));
    const gained = p.hp - before;
    if (gained > 0) addFloat(p.x, p.y, '+' + gained, '#7ee8a2', 15);
    return gained;
  }

  function gainExp(n) {
    const p = G.player;
    p.exp += n;
    let leveled = false;
    while (p.exp >= p.expNext) {
      p.exp -= p.expNext;
      p.lvl++;
      p.expNext = 12 + p.lvl * 6;
      p.maxHp += 7;
      p.atk += 1;
      if (p.lvl % 2 === 0) { p.maxSp += 1; p.sp = Math.min(p.maxSp, p.sp + 1); }
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.25));
      leveled = true;
      G.pendingRelics++;
    }
    if (leveled) {
      Sfx.levelup();
      addFloat(p.x, p.y, 'LEVEL UP', '#ffe9a8', 18);
      log(`LV.${p.lvl} — 관측 기록이 갱신되었다.`, 'good');
      queueRelic('LV.' + p.lvl + ' — 유물을 선택하라');
    }
  }

  function queueRelic(reason) {
    G.relicReason = reason;
  }

  /* ---------------- 플레이어 피해 ---------------- */
  function hurtPlayer(amount, source, fromEnemy) {
    const p = G.player;
    if (G.phase !== 'playing' || p.hp <= 0) return;
    if (p.status.stealth > 0) {
      p.status.stealth = 0;
      addFloat(p.x, p.y, '회피', '#9fe0ff', 15);
      return;
    }
    let dmg = amount - p.def * 0.5;
    if (p.status.guard) dmg *= 0.3;
    if (p.status.ward > 0) dmg *= 0.55;
    dmg *= (1 - p.dmgReduce);
    dmg = Math.max(1, Math.round(dmg));
    p.hp -= dmg;
    p.hurtT = 380;
    G.shake = Math.max(G.shake, 6);
    addFloat(p.x, p.y, '-' + dmg, '#ff7a8a', 18);
    burst(p.x, p.y, '#c72b3f', 8);
    Sfx.hurt();
    if (fromEnemy) {
      if (hasTag('thorns') && Math.random() < 0.25) damageEnemy(fromEnemy, Math.round(dmg * 0.6), { silent: true });
      if (p.status.guard && hasTag('counter')) damageEnemy(fromEnemy, Math.round(p.atk * 0.6), { silent: true });
    }
    if (p.hp <= 0) onPlayerDeath(source);
  }

  function onPlayerDeath(cause) {
    const p = G.player;
    if (hasTag('revive') && !p.reviveUsed) {
      p.reviveUsed = true;
      p.hp = Math.round(p.maxHp * 0.5);
      p.status.burn = 0;
      p.status.ward = 2;
      p.status.guard = false;
      addFloat(p.x, p.y, '되감기', '#ffe9a8', 20);
      burst(p.x, p.y, '#ffe9a8', 26, 1.6);
      Sfx.heal();
      log('【되감기의 대가】 — 5초 전으로 되감겼다. 대가는 아직 오지 않았다.', 'good');
      return;
    }
    p.hp = 0;
    G.phase = 'dead';
    G.deathCause = cause || '심연';
    G.shake = 16;
    burst(p.x, p.y, '#8f1d2c', 40, 2);
    Sfx.death();
    saveBest();
  }

  /* ---------- 저장 ---------- */
  function bestKey() { return 'sheol_best_v1'; }
  function getBest() {
    try {
      const raw = localStorage.getItem(bestKey());
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function saveBest() {
    const best = getBest();
    const cur = { floor: G.floor, kills: G.stats.kills, lvl: G.player.lvl };
    if (!best || cur.floor > best.floor || (cur.floor === best.floor && cur.kills > best.kills)) {
      try { localStorage.setItem(bestKey(), JSON.stringify(cur)); } catch (e) { /* ignore */ }
    }
  }

  /* ---------------- 이동 / 상호작용 ---------------- */
  function moveDir(dir) {
    if (!G || G.phase !== 'playing' || UI.isOpen()) return false;
    const map = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const d = map[dir];
    if (!d) return false;
    const p = G.player;
    p.facing = { x: d[0], y: d[1] };
    const nx = p.x + d[0], ny = p.y + d[1];
    const e = enemyAt(nx, ny);
    if (e) {
      attackTarget(e);
      endTurn();
      return true;
    }
    if (!isWalkable(G.map, nx, ny)) return false;
    p.x = nx; p.y = ny;
    p.steps = (p.steps || 0) + 1;
    p.status.echo = false;
    Sfx.step();
    const opened = onEnterTile(nx, ny);
    if (!opened) endTurn();
    else UI.updateHUD(G);
    return true;
  }

  function tryMove(dx, dy) {
    const p = G.player;
    p.facing = { x: dx, y: dy };
    const nx = p.x + dx, ny = p.y + dy;
    const e = enemyAt(nx, ny);
    if (e) { attackTarget(e); endTurn(); return; }
    if (!isWalkable(G.map, nx, ny)) return;
    p.x = nx; p.y = ny;
    Sfx.step();
    if (!onEnterTile(nx, ny)) endTurn();
    else UI.updateHUD(G);
  }

  function onEnterTile(x, y) {
    const p = G.player;
    // 골드
    const gi = G.objects.gold.findIndex((g) => g.x === x && g.y === y);
    if (gi >= 0) {
      const g = G.objects.gold.splice(gi, 1)[0];
      gainGold(g.amount);
      log(`골드 ${g.amount} 획득`, 'info');
    }
    // 아이템
    const ii = G.objects.items.findIndex((i) => i.x === x && i.y === y);
    if (ii >= 0) {
      const it = G.objects.items[ii];
      if (addItem(it.item, 1)) {
        G.objects.items.splice(ii, 1);
        Sfx.pickup();
        log(`${ITEMS[it.item].name} 획득`, 'good');
      } else {
        log('가방이 가득 찼다.', 'bad');
      }
    }
    // 상자
    const chest = G.objects.chests.find((c) => c.x === x && c.y === y && !c.open);
    if (chest) {
      chest.open = true;
      const g = irnd(18, 40) + G.floor * 6;
      gainGold(g);
      burst(x, y, '#ffd76a', 16);
      ring(x, y, 'rgba(255,210,110,ALPHA)', 1.2);
      log(`상자를 열었다 — 골드 ${g}`, 'good');
      if (Math.random() < 0.4) {
        const it = pick(Math.random, PICKUP_ITEMS);
        if (addItem(it, 1)) log(`${ITEMS[it].name} 획득`, 'good');
      }
    }
    // 함정
    const trap = G.objects.traps.find((t) => t.x === x && t.y === y && t.armed);
    if (trap) {
      trap.armed = false;
      trap.revealed = true;
      const dmg = 7 + G.floor * 2;
      Sfx.alarm();
      log('함정이 발동했다!', 'bad');
      hurtPlayer(dmg, '함정');
      if (Math.random() < 0.3) p.status.burn = 3;
      if (G.phase !== 'playing') return true;
    }
    // 제단
    const altar = G.objects.altars.find((a) => a.x === x && a.y === y && !a.used);
    if (altar) {
      G.altarOpen = altar;
      G.phase = 'modal';
      UI.showAltar();
      return true;
    }
    // 상점
    const shop = G.objects.shops.find((s) => s.x === x && s.y === y);
    if (shop) {
      G.shopOpen = shop;
      G.phase = 'modal';
      UI.showShop(shop.offers, G);
      return true;
    }
    // 계단
    if (tileAt(G.map, x, y) === TILE.STAIRS) {
      tryDescend();
      return true;
    }
    return false;
  }

  function tryDescend() {
    if (G.isBossFloor && G.bossAlive) {
      log('봉인이 계단을 막고 있다. 보스를 처치하라.', 'bad');
      Sfx.deny();
      return;
    }
    if (G.floor >= CONFIG.MAX_FLOOR) {
      victory();
      return;
    }
    Sfx.stairs();
    const p = G.player;
    buildFloor(G.floor + 1);
    heal(Math.round(p.maxHp * 0.12));
    p.sp = Math.min(p.maxSp, p.sp + 2);
    log(`${FLOORS[G.floor - 1].name} — ${FLOORS[G.floor - 1].sub}`, 'record');
    UI.showFloorToast(FLOORS[G.floor - 1].name, FLOORS[G.floor - 1].sub);
    UI.updateHUD(G);
    G.phase = 'playing';
  }

  function attackTarget(e) {
    const p = G.player;
    p.facing = { x: Math.sign(e.x - p.x), y: Math.sign(e.y - p.y) };
    const res = rollDamage(e, 1);
    if (hasTag('splash')) {
      const others = enemiesIn(1, e.x, e.y).filter((o) => o !== e);
      if (others.length) {
        const o = others[0];
        damageEnemy(o, Math.max(1, Math.round(res.dmg * 0.5)), { silent: true });
      }
    }
    if (hasTag('burn') && Math.random() < 0.3) { e.burn = 3; }
    damageEnemy(e, res.dmg, { crit: res.crit });
    slash(e.x, e.y, Math.atan2(e.y - p.y, e.x - p.x), res.crit ? 'rgba(255,220,150,0.95)' : 'rgba(255,255,255,0.8)');
    if (res.crit) Sfx.crit();
  }

  function attackAction() {
    if (!G || G.phase !== 'playing' || UI.isOpen()) return;
    const p = G.player;
    const adj = enemiesIn(1, p.x, p.y);
    if (adj.length) {
      // 가장 가까운(체비셰프) 적
      adj.sort((a, b) => chebyshev(p.x, p.y, a.x, a.y) - chebyshev(p.x, p.y, b.x, b.y));
      attackTarget(adj[0]);
      endTurn();
    } else {
      waitAction();
    }
  }

  function waitAction() {
    if (!G || G.phase !== 'playing' || UI.isOpen()) return;
    if (hasTag('echo')) {
      G.player.status.echo = true;
      log('호흡을 고른다 — 다음 공격이 강화된다.', 'info');
    }
    endTurn(true);
  }

  /* ---------------- 아이템 ---------------- */
  function addItem(id, count) {
    const p = G.player;
    const slot = p.items.find((i) => i.id === id);
    if (slot) { slot.count += count; return true; }
    if (p.items.length >= 4) return false;
    p.items.push({ id, count });
    return true;
  }

  function useItem(slot) {
    if (!G || G.phase !== 'playing' || UI.isOpen()) return;
    const p = G.player;
    const it = p.items[slot];
    if (!it) return;
    const def = ITEMS[it.id];
    let used = true;
    switch (def.use) {
      case 'heal30': heal(p.maxHp * 0.3); Sfx.heal(); break;
      case 'heal55': heal(p.maxHp * 0.55); Sfx.heal(); break;
      case 'sp': p.sp = Math.min(p.maxSp, p.sp + 4); Sfx.heal(); break;
      case 'bomb': {
        const targets = enemiesIn(1, p.x, p.y);
        if (!targets.length) { log('폭약을 쓸 대상이 없다.', 'bad'); used = false; }
        else {
          for (const e of targets) damageEnemy(e, 14 + G.floor * 2, { silent: false });
          burst(p.x, p.y, '#ff9a4d', 30, 1.8);
          ring(p.x, p.y, 'rgba(255,140,70,ALPHA)', 2.2);
          G.shake = 12;
          Sfx.explode();
        }
        break;
      }
      case 'ward':
        p.status.ward = 3; Sfx.pickup(); log('결계가 3턴간 몸을 감쌌다.', 'good'); break;
      case 'rewinder':
        heal(p.maxHp * 0.45); p.status.burn = 0; p.status.ward = Math.max(p.status.ward, 2);
        Sfx.heal(); log('시간이 잠깐 되감겼다.', 'good'); break;
      default: break;
    }
    if (!used) return;
    it.count--;
    if (it.count <= 0) p.items.splice(slot, 1);
    UI.updateHUD(G);
  }

  /* ---------------- 스킬 ---------------- */
  function useSkill(id) {
    if (!G || G.phase !== 'playing' || UI.isOpen()) return;
    const p = G.player;
    const s = SKILLS[id];
    const st = p.skills[id];
    if (!s || !st) return;
    if (st.cd > 0) { log(`${s.name} — 재사용 대기 ${st.cd}턴`, 'bad'); Sfx.deny(); return; }
    if (p.sp < s.sp) { log('이성이 부족하다.', 'bad'); Sfx.deny(); return; }
    p.sp -= s.sp;
    st.cd = Math.max(1, s.cd - p.cdr - (id === 'dash' ? p.dashCdr : 0));
    p.status.echo = false;

    if (id === 'dash') {
      const dx = p.facing.x || 0, dy = p.facing.y || 1;
      let ex = p.x, ey = p.y;
      for (let i = 1; i <= 3; i++) {
        const nx = p.x + dx * i, ny = p.y + dy * i;
        if (!isWalkable(G.map, nx, ny)) break;
        const e = enemyAt(nx, ny);
        if (e) {
          const res = rollDamage(e, 0.8);
          damageEnemy(e, res.dmg, { crit: res.crit, silent: true });
          slash(nx, ny, Math.atan2(dy, dx), 'rgba(200,220,255,0.9)');
        }
        ex = nx; ey = ny;
      }
      if (ex === p.x && ey === p.y) {
        st.cd = 0; p.sp += s.sp;
        log('도약할 공간이 없다.', 'bad'); Sfx.deny(); return;
      }
      burst(p.x, p.y, '#bcd6ff', 12, 1.2);
      p.x = ex; p.y = ey;
      burst(p.x, p.y, '#bcd6ff', 12, 1.2);
      if (hasTag('dash_stealth')) p.status.stealth = 1;
      Sfx.dash();
      const opened = onEnterTile(p.x, p.y);
      if (opened) return;
    } else if (id === 'cleave') {
      const targets = enemiesIn(1, p.x, p.y);
      for (const e of targets) {
        const res = rollDamage(e, 1.4);
        damageEnemy(e, res.dmg, { crit: res.crit });
      }
      ring(p.x, p.y, 'rgba(255,90,110,ALPHA)', 1.9);
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        slash(p.x + Math.cos(ang) * 0.5, p.y + Math.sin(ang) * 0.5, ang, 'rgba(255,140,150,0.85)');
      }
      G.shake = 8;
      Sfx.cleave();
      if (!targets.length) log('허공을 벨렀다.', 'info');
    } else if (id === 'guard') {
      p.status.guard = true;
      heal(p.maxHp * 0.04);
      ring(p.x, p.y, 'rgba(140,190,255,ALPHA)', 1.2);
      Sfx.ui();
      log('방어 태세 — 다음 적 턴 피해 70% 감소.', 'good');
    } else if (id === 'heal') {
      const g = heal(p.maxHp * 0.3);
      burst(p.x, p.y, '#7ee8a2', 16);
      ring(p.x, p.y, 'rgba(120,230,160,ALPHA)', 1.4);
      Sfx.heal();
      log(`관측자 회복 — 생명력 ${g} 회복.`, 'good');
    }
    endTurn();
  }

  /* ---------------- 턴 종료 ---------------- */
  function endTurn(waited) {
    if (!G || G.phase !== 'playing') return;
    const p = G.player;
    G.turn++;

    // 쿨다운
    for (const id of SKILL_ORDER) {
      const st = p.skills[id];
      if (st.cd > 0) st.cd--;
    }
    // 재생
    if (hasTag('regen') && G.turn % 5 === 0) heal(3);
    if (G.turn % 3 === 0) p.sp = Math.min(p.maxSp, p.sp + 1);
    if (p.status.ward > 0) p.status.ward--;
    if (p.status.burn > 0) { p.status.burn--; hurtPlayer(3, '화상'); }
    if (G.phase !== 'playing') { finishTurn(); return; }

    // 투사체
    updateProjectiles();
    if (G.phase !== 'playing') { finishTurn(); return; }

    // 예고 장판
    tickTelegraphs();
    if (G.phase !== 'playing') { finishTurn(); return; }

    // 적
    for (const e of G.enemies) {
      if (G.phase !== 'playing') break;
      if (e.hp > 0) enemyTurn(e);
    }

    // 화상 피해
    if (G.phase === 'playing') {
      for (const e of G.enemies) {
        if (e.hp > 0 && e.burn > 0) {
          e.burn--;
          damageEnemy(e, 3, { silent: true });
        }
      }
    }

    if (p.status.guard) p.status.guard = false;
    if (p.status.stealth > 0) p.status.stealth--;
    if (p.status.echo && waited) { /* 유지 */ }
    finishTurn();
  }

  function finishTurn() {
    updateFOV();
    recordSightings();
    const boss = G.enemies.find((e) => e.boss && e.hp > 0);
    G.bossAlive = !!boss;
    if (G.phase === 'playing' && G.pendingRelics > 0) {
      G.phase = 'modal';
      openRelicChoice();
    } else if (G.phase === 'dead' && !G.deathShown) {
      showDeathScreen();
    } else if (G.phase === 'victory' && !G.victoryShown) {
      showVictoryScreen();
    }
    UI.updateHUD(G);
  }

  function recordSightings() {
    for (const e of G.enemies) {
      if (!e.boss && !e.core && !G.seenTypes[e.type] && visibleAt(e.x, e.y)) {
        G.seenTypes[e.type] = 1;
        const def = ENEMIES[e.type];
        log(`관측 기록 · ${e.name} ${def.quote}`, 'record');
      }
    }
  }

  function updateProjectiles() {
    const p = G.player;
    for (let i = G.projectiles.length - 1; i >= 0; i--) {
      const pr = G.projectiles[i];
      let dead = false;
      for (let s = 0; s < pr.speed; s++) {
        pr.x += pr.dx * 0.5;
        pr.y += pr.dy * 0.5;
        const tx = Math.floor(pr.x), ty = Math.floor(pr.y);
        if (!isWalkable(G.map, tx, ty)) { dead = true; break; }
        if (Math.hypot(pr.x - p.x, pr.y - p.y) < 0.55) {
          hurtPlayer(pr.dmg, '투사체', pr.owner || null);
          dead = true;
          break;
        }
      }
      pr.life = (pr.life || 0) + 1;
      if (dead || pr.life > 16) {
        burst(pr.x, pr.y, pr.color || '#ff5b6e', 5);
        G.projectiles.splice(i, 1);
      }
    }
  }

  function addTelegraph(tiles, opts) {
    G.telegraphs.push({
      tiles: tiles.filter((c) => c.x >= 0 && c.y >= 0 && c.x < G.map.w && c.y < G.map.h),
      turns: opts.turns || 1,
      dmg: opts.dmg || 0,
      kind: opts.kind || 'red',
      owner: opts.owner || null,
      label: opts.label || '공격',
    });
  }

  function tickTelegraphs() {
    const p = G.player;
    for (let i = G.telegraphs.length - 1; i >= 0; i--) {
      const tg = G.telegraphs[i];
      tg.turns--;
      if (tg.turns > 0) continue;
      const hit = tg.tiles.some((c) => c.x === p.x && c.y === p.y);
      if (hit && tg.dmg > 0) hurtPlayer(tg.dmg, tg.label, tg.owner);
      for (const c of tg.tiles) {
        burst(c.x, c.y, tg.kind === 'white' ? '#dfe0ff' : '#ff5b6e', 4);
      }
      if (tg.kind === 'white') ring(p.x, p.y, 'rgba(225,225,255,ALPHA)', 1.6);
      if (tg.owner && tg.owner.type === 'advent' && tg.owner.hp > 0) {
        burst(tg.owner.x, tg.owner.y, '#ff9a4d', 26, 2);
        ring(tg.owner.x, tg.owner.y, 'rgba(255,140,70,ALPHA)', 2);
        G.shake = 14;
        Sfx.explode();
        killEnemy(tg.owner);
      }
      G.telegraphs.splice(i, 1);
    }
  }

  /* ---------------- 적 AI ---------------- */
  function seesPlayer(e) {
    const p = G.player;
    return chebyshev(e.x, e.y, p.x, p.y) <= 8 && lineClear(G.map, e.x, e.y, p.x, p.y);
  }

  function distToPlayer(e) { return chebyshev(e.x, e.y, G.player.x, G.player.y); }

  function canStep(e, x, y) {
    if (!isWalkable(G.map, x, y)) return false;
    if (x === G.player.x && y === G.player.y) return false;
    return !enemyAt(x, y);
  }

  function stepToward(e) {
    const p = G.player;
    const blocked = (x, y) => !!enemyAt(x, y);
    const path = findPath(G.map, e.x, e.y, p.x, p.y, blocked);
    if (path.length) {
      const s = path[0];
      if (s.x === p.x && s.y === p.y) return false;
      if (canStep(e, s.x, s.y)) { e.x = s.x; e.y = s.y; return true; }
    }
    // 대각 포함 그리디
    let best = null, bestD = 999;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = e.x + dx, ny = e.y + dy;
        if (!canStep(e, nx, ny)) continue;
        const d = Math.abs(nx - p.x) + Math.abs(ny - p.y);
        if (d < bestD) { bestD = d; best = { x: nx, y: ny }; }
      }
    }
    if (best) { e.x = best.x; e.y = best.y; return true; }
    return false;
  }

  function stepAway(e) {
    let best = null, bestD = distToPlayer(e);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = e.x + dx, ny = e.y + dy;
        if (!canStep(e, nx, ny)) continue;
        const d = chebyshev(nx, ny, G.player.x, G.player.y);
        if (d > bestD) { bestD = d; best = { x: nx, y: ny }; }
      }
    }
    if (best) { e.x = best.x; e.y = best.y; return true; }
    return false;
  }

  function enemyAttack(e, mult) {
    if (G.phase !== 'playing') return;
    const p = G.player;
    const raw = Math.round(e.atk * (mult || 1) + rnd(-1, 1));
    hurtPlayer(raw, e.name, e);
    slash(p.x, p.y, Math.atan2(p.y - e.y, p.x - e.x), 'rgba(255,90,110,0.85)');
    Sfx.hit(false);
  }


  function enemyTurn(e) {
    if (G.phase !== 'playing') return;
    const p = G.player;
    e.t++;
    if (e.hurtT > 0) e.hurtT -= 100;
    if (e.cooldown > 0) e.cooldown--;
    if (!e.aggro) {
      if (seesPlayer(e) && distToPlayer(e) <= 7) e.aggro = true;
      else return;
    }
    const d = distToPlayer(e);

    switch (e.ai) {
      case 'melee':
        if (d <= 1) enemyAttack(e, 1);
        else stepToward(e);
        break;

      case 'fast':
        for (let i = 0; i < 2; i++) {
          if (G.phase !== 'playing') break;
          if (distToPlayer(e) <= 1) enemyAttack(e, 0.8);
          else stepToward(e);
        }
        break;

      case 'tank':
        if (d <= 1) enemyAttack(e, 1.25);
        if (e.t % 3 === 0 && d <= 3) {
          const tiles = [];
          for (let yy = e.y - 1; yy <= e.y + 1; yy++)
            for (let xx = e.x - 1; xx <= e.x + 1; xx++) tiles.push({ x: xx, y: yy });
          addTelegraph(tiles, { turns: 1, dmg: Math.round(e.atk * 1.1), kind: 'red', owner: e, label: '대지 분쇄' });
          log('검은 새가 발톱으로 바닥을 긁는다.', 'bad');
        } else if (e.t % 2 === 0) stepToward(e);
        break;

      case 'sniper':
        if (seesPlayer(e)) {
          if (d >= 2 && e.cooldown <= 0) {
            const line = lineTiles(e.x, e.y, G.player.x, G.player.y).slice(1, 7);
            addTelegraph(line, { turns: 1, dmg: Math.round(e.atk * 1.15), kind: 'white', owner: e, label: '관측 사격' });
            e.cooldown = 3;
            log('관측의 순간 — 조리개가 너를 물고 있다.', 'bad');
          } else if (d < 2) {
            stepAway(e);
          }
        } else if (e.t % 2 === 0) stepToward(e);
        break;

      case 'gunner':
        if (d <= 1) enemyAttack(e, 1);
        else if (seesPlayer(e) && e.cooldown <= 0) {
          fireBurst(e, 3, 0.16, 2);
          e.cooldown = 3;
          log('퇴역군인이 옛날 이야기를 시작한다 — 총구가 빛난다.', 'bad');
        } else stepToward(e);
        break;

      case 'charger':
        if (e.chargeWind > 0) {
          e.chargeWind = 0;
          doCharge(e);
        } else if (d <= 1) enemyAttack(e, 1);
        else if ((e.x === G.player.x || e.y === G.player.y) && d <= 6 && seesPlayer(e) && e.cooldown <= 0) {
          const line = lineTiles(e.x, e.y, G.player.x, G.player.y).slice(1, 5);
          addTelegraph(line, { turns: 1, dmg: Math.round(e.atk * 1.2), kind: 'red', owner: e, label: '그림자 돌진' });
          e.chargeWind = 1;
          e.chargeDir = { x: Math.sign(G.player.x - e.x), y: Math.sign(G.player.y - e.y) };
          e.cooldown = 3;
        } else stepToward(e);
        break;

      case 'lure':
        // 움직이지 않는다 — 문틈의 환각으로 플레이어를 끌어당긴다
        if (seesPlayer(e) && e.cooldown <= 0) {
          const dx = Math.sign(e.x - p.x), dy = Math.sign(e.y - p.y);
          const nx = p.x + dx, ny = p.y + dy;
          if (isWalkable(G.map, nx, ny) && !enemyAt(nx, ny)) { p.x = nx; p.y = ny; }
          hurtPlayer(Math.round(e.atk * 0.7), e.name, e);
          e.cooldown = 3;
          ring(e.x, e.y, 'rgba(120,255,160,ALPHA)', 1.3);
          log('거짓된 비상구 — 문틈에서 따뜻한 빛이 새어 나온다.', 'bad');
          Sfx.alarm();
        }
        break;

      case 'bomber':
        if (e.armed) {
          // 예고 장판이 터질 때까지 대기
        } else if (d <= 2) {
          e.armed = true;
          const tiles = [];
          for (let yy = e.y - 1; yy <= e.y + 1; yy++)
            for (let xx = e.x - 1; xx <= e.x + 1; xx++) tiles.push({ x: xx, y: yy });
          addTelegraph(tiles, { turns: 1, dmg: 16 + G.floor * 2, kind: 'red', owner: e, label: '나님 강림' });
          Sfx.alarm();
          log('나님 강림 — 꼬마의 육신이 부풀어 오른다!', 'bad');
        } else stepToward(e);
        break;

      case 'shifter':
        if (e.t % 5 === 0) {
          const forms = [
            ['fast', '개'], ['sniper', '관측'], ['bomber', '강림'], ['charger', '거울'],
          ];
          const f = forms[Math.floor(Math.random() * forms.length)];
          e.form = f[1];
          e.ai = f[0];
          log(`무형이 형태를 바꾼다 — ${f[1]}`, 'boss');
          ring(e.x, e.y, 'rgba(185,194,207,ALPHA)', 1.2);
        }
        break;

      case 'summoner':
        if (d <= 1) enemyAttack(e, 1.2);
        if (e.cooldown <= 0 && G.enemies.filter((x) => x.hp > 0).length < 18) {
          let n = 0;
          for (let i = 0; i < 8 && n < 2; i++) {
            const nx = e.x + irnd(-1, 1), ny = e.y + irnd(-1, 1);
            if (canStep(e, nx, ny)) { spawnEnemy('apostle', nx, ny); n++; }
          }
          if (n) {
            e.cooldown = 4;
            log('신도의 로브 속에서 손이 쏟아져 나온다.', 'bad');
            Sfx.alarm();
          }
        } else if (d > 1) stepToward(e);
        break;

      case 'core':
        break;

      case 'boss_veteran':
        bossVeteranAct(e);
        break;

      case 'boss_embrace':
        bossEmbraceAct(e);
        break;

      default:
        stepToward(e);
    }
  }

  function doCharge(e) {
    const d = e.chargeDir || { x: 0, y: 1 };
    for (let i = 0; i < 3; i++) {
      const nx = e.x + d.x, ny = e.y + d.y;
      if (!isWalkable(G.map, nx, ny)) break;
      e.x = nx; e.y = ny;
      if (e.x === G.player.x && e.y === G.player.y) {
        enemyAttack(e, 1.2);
        break;
      }
    }
    Sfx.dash();
    burst(e.x, e.y, '#8b7bb0', 12);
  }

  function fireBurst(e, count, spread, speed) {
    const p = G.player;
    const base = Math.atan2(p.y - e.y, p.x - e.x);
    for (let i = 0; i < count; i++) {
      const a = base + (i - (count - 1) / 2) * spread;
      G.projectiles.push({
        x: e.x, y: e.y, dx: Math.cos(a), dy: Math.sin(a),
        speed: speed || 2, dmg: Math.round(e.atk * 0.85), color: '#ffb347',
        owner: e, life: 0,
      });
    }
    Sfx.shoot();
  }

  /* ---------------- 보스 AI ---------------- */
  function bossVeteranAct(e) {
    const p = G.player;
    const d = distToPlayer(e);
    const phase2 = e.hp < e.maxHp * 0.5;
    if (d <= 1) { enemyAttack(e, 1.5); return; }
    if (e.t % (phase2 ? 3 : 4) === 0) {
      fireBurst(e, phase2 ? 5 : 3, 0.18, 2);
      log('퇴역군인 — “허허허. 옛날 이야기 해줄까?”', 'boss');
    } else if (e.t % 4 === 2) {
      if (d <= 3) enemyAttack(e, 1.2);
      else stepToward(e);
      if (Math.random() < 0.5 && G.enemies.filter((x) => x.hp > 0).length < 22) {
        let n = 0;
        for (let i = 0; i < 10 && n < 2; i++) {
          const nx = e.x + irnd(-1, 1), ny = e.y + irnd(-1, 1);
          if (canStep(e, nx, ny)) { spawnEnemy('apostle', nx, ny); n++; }
        }
        if (n) log('“소문”이 복도로 퍼진다 — 사도가 모여든다.', 'boss');
      }
    } else {
      stepToward(e);
    }
  }

  function bossEmbraceAct(e) {
    const p = G.player;
    const coresAlive = G.enemies.filter((c) => c.core && c.hp > 0).length;
    if (distToPlayer(e) <= 1 && e.t % 2 === 0) enemyAttack(e, 1.2);
    if (e.t % 2 === 0) {
      if (e.t % 4 === 0) {
        const tiles = [];
        for (let yy = e.y - 3; yy <= e.y + 3; yy++)
          for (let xx = e.x - 3; xx <= e.x + 3; xx++)
            if (Math.hypot(xx - e.x, yy - e.y) <= 3.4) tiles.push({ x: xx, y: yy });
        addTelegraph(tiles, { turns: 2, dmg: Math.round(e.atk * 0.9), kind: 'white', owner: e, label: '비통의 합창' });
        log('흑백의 포옹 — 비통의 합창이 시작된다.', 'boss');
        Sfx.bossRoar();
      } else {
        const dir = { x: Math.sign(p.x - e.x || 1), y: 0 };
        const tiles = [];
        for (let i = -3; i <= 3; i++) {
          tiles.push({ x: p.x + i, y: Math.round(e.y) });
          tiles.push({ x: p.x + i, y: Math.round(e.y) + 1 });
        }
        addTelegraph(tiles, { turns: 2, dmg: Math.round(e.atk * 1.1), kind: 'red', owner: e, label: '대지 분쇄' });
        log('흑백의 포옹 — 발톱이 대지를 내리찍는다.', 'boss');
        G.shake = 10;
      }
    }
    if (e.t % 3 === 0) {
      const base = Math.atan2(p.y - e.y, p.x - e.x);
      for (let i = 0; i < 8; i++) {
        const a = base + (i / 8) * Math.PI * 2;
        G.projectiles.push({
          x: e.x, y: e.y, dx: Math.cos(a), dy: Math.sin(a),
          speed: 2, dmg: Math.round(e.atk * 0.6), color: '#e8e2f0', owner: e, life: 0,
        });
      }
      Sfx.shoot();
    }
    if (coresAlive === 0 && e.t % 3 === 1) stepToward(e);
  }

  /* ---------------- 보스 격파 / 결과 ---------------- */
  function onBossKilled(e) {
    G.bossAlive = false;
    G.shake = 18;
    Sfx.explode();
    log(`${e.name} — 제압 완료.`, 'boss');
    if (e.type === 'embrace') {
      victory();
      return;
    }
    // 보상
    const gold = irnd(35, 55);
    gainGold(gold);
    G.pendingRelics++;
    queueRelic('보스 격파 보상 — 유물을 선택하라');
    log('봉인이 풀렸다. 계단이 열린다.', 'good');
  }

  function summary() {
    const p = G.player;
    return {
      floor: G.floor,
      floorName: FLOORS[G.floor - 1].name,
      kills: G.stats.kills,
      turns: G.turn,
      gold: G.stats.gold,
      lvl: p.lvl,
      relics: p.relics.map((id) => {
        const r = RELICS.find((x) => x.id === id);
        return r ? r.name : id;
      }),
      cause: G.deathCause,
    };
  }

  function showDeathScreen() {
    G.deathShown = true;
    UI.showDeath(summary(), getBest());
    G.phase = 'dead';
  }

  function showVictoryScreen() {
    G.victoryShown = true;
    saveBest();
    UI.showVictory(summary());
    G.phase = 'victory';
  }

  function victory() {
    if (G.phase === 'victory') return;
    G.phase = 'victory';
    G.shake = 12;
    Sfx.levelup();
    burst(G.player.x, G.player.y, '#f2eee6', 40, 2);
    log('B6F · 관측팀 중심 — 기록이 완결되었다.', 'record');
  }

  /* ---------------- 유물 선택 ---------------- */
  function openRelicChoice() {
    const owned = new Set(G.player.relics);
    let pool = RELICS.filter((r) => !owned.has(r.id));
    if (!pool.length) pool = RELICS.slice();
    const choices = [];
    while (choices.length < 3 && pool.length) {
      const idx = weightedRelicIndex(pool);
      choices.push(pool.splice(idx, 1)[0]);
    }
    G.relicChoices = choices;
    UI.showRelicChoice(choices, G.player.lvl, G.relicReason);
  }

  function weightedRelicIndex(pool) {
    const weights = pool.map((r) => (r.grade === '특수' ? 1.1 : r.grade === '정예' ? 3 : 6));
    let total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) return i;
    }
    return pool.length - 1;
  }

  function chooseRelic(index) {
    if (!G.relicChoices[index]) return;
    const r = G.relicChoices[index];
    applyRelic(r);
    G.pendingRelics = Math.max(0, G.pendingRelics - 1);
    G.phase = 'playing';
    if (G.pendingRelics > 0) {
      G.phase = 'modal';
      openRelicChoice();
    } else {
      UI.close();
    }
    UI.updateHUD(G);
  }

  function applyRelic(r) {
    const p = G.player;
    p.relics.push(r.id);
    const m = r.mods || {};
    if (m.maxHp) { p.maxHp += m.maxHp; p.hp += m.maxHp; }
    if (m.maxSp) { p.maxSp += m.maxSp; p.sp += m.maxSp; }
    if (m.atk) p.atk += m.atk;
    if (m.def) p.def += m.def;
    if (m.crit) p.crit += m.crit;
    if (m.critDmg) p.critDmg += m.critDmg;
    if (m.healMult) p.healMult += m.healMult;
    if (m.goldMult) p.goldMult += m.goldMult;
    if (m.shopMult) p.shopMult += m.shopMult;
    if (m.fov) p.fovBonus += m.fov;
    if (m.cdr) p.cdr += m.cdr;
    if (m.dashCdr) p.dashCdr += m.dashCdr;
    if (m.dmgReduce) p.dmgReduce += m.dmgReduce;
    (r.tags || []).forEach((t) => { p.tags[t] = true; });
    Sfx.levelup();
    log(`유물 획득 · ${r.name} — ${r.desc}`, 'good');
  }

  /* ---------------- 상점 / 제단 ---------------- */
  function buy(index) {
    const shop = G.shopOpen;
    if (!shop) return;
    const o = shop.offers[index];
    if (!o || o.sold) return;
    const p = G.player;
    if (p.gold < o.price) { log('골드가 부족하다.', 'bad'); Sfx.deny(); return; }
    if (o.kind === 'item') {
      if (!addItem(o.id, 1)) { log('가방이 가득 찼다.', 'bad'); Sfx.deny(); return; }
    } else if (o.kind === 'maxhp') {
      p.maxHp += 12; p.hp = Math.min(p.maxHp, p.hp + 12);
    } else if (o.kind === 'relic') {
      applyRelic(o.relic);
    }
    p.gold -= o.price;
    o.sold = true;
    Sfx.buy();
    log('물자를 확보했다.', 'good');
    UI.showShop(shop.offers, G);
    UI.updateHUD(G);
  }

  function leaveShop() {
    G.shopOpen = null;
    G.phase = 'playing';
    UI.close();
    UI.updateHUD(G);
  }

  function altarChoice(index) {
    const altar = G.altarOpen;
    if (!altar) return;
    const p = G.player;
    if (index === 2) { G.altarOpen = null; G.phase = 'playing'; UI.close(); return; }
    if (index === 0) {
      const cost = Math.round(p.maxHp * 0.3);
      if (p.hp <= cost) { log('생명력이 부족하다 — 제단이 거절한다.', 'bad'); Sfx.deny(); return; }
      p.hp -= cost;
      burst(p.x, p.y, '#c72b3f', 22, 1.4);
      const relic = rollOneRelic();
      applyRelic(relic);
      log(`피의 계약 — 생명력 ${cost}을 바쳤다.`, 'bad');
    } else if (index === 1) {
      if (p.sp <= 0) { log('바칠 이성이 없다.', 'bad'); Sfx.deny(); return; }
      const sp = p.sp;
      p.sp = 0;
      gainGold(30 + sp * 5);
      log(`이성 ${sp}을 바쳤다.`, 'bad');
    }
    altar.used = true;
    G.altarOpen = null;
    G.phase = 'playing';
    UI.close();
    UI.updateHUD(G);
  }

  function rollOneRelic() {
    const owned = new Set(G.player.relics);
    const pool = RELICS.filter((r) => !owned.has(r.id));
    if (!pool.length) return RELICS[Math.floor(Math.random() * RELICS.length)];
    return pool[weightedRelicIndex(pool)];
  }

  /* ---------------- 시작 ---------------- */
  function startRun() {
    G = createState();
    G.seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    G.player.items = [{ id: 'red_tonic', count: 1 }];
    G.phase = 'playing';
    G.deathShown = false;
    G.victoryShown = false;
    G.pendingRelics = 0;
    G.seenTypes = {};
    buildFloor(1);
    UI.close();
    UI.clearLog();
    const cv = document.getElementById('game');
    if (cv) cv.focus({ preventScroll: true });
    UI.updateHUD(G);
    UI.showFloorToast(FLOORS[0].name, FLOORS[0].sub);
    UI.log('B1F · 봉쇄 수용실 — 기록 개시', 'record');
    UI.log('관측팀의 마지막 에이스, 월광. 살아서 기록을 남겨라.', 'info');
    Sfx.init();
    Sfx.ambientStart();
  }

  function toggleMute() {
    const m = Sfx.toggleMute();
    const btn = document.querySelector('#btn-mute');
    if (btn) {
      btn.textContent = '♪';
      btn.classList.toggle('off', m);
    }
    UI.log(m ? '음소거 되었다.' : '소리가 켜졌다.', 'info');
  }

  function toggleHelp() {
    if (UI.isOpen() && G.phase === 'modal') { UI.close(); G.phase = 'playing'; return; }
    if (G.phase === 'playing') { G.phase = 'modal'; UI.showHelp(); }
  }

  /* ---------------- 루프 / 입력 ---------------- */
  function update(dt, t) {
    if (!G) return;
    G.shake *= 0.86;
    if (G.shake < 0.2) G.shake = 0;
    if (G.player.hurtT > 0) G.player.hurtT = Math.max(0, G.player.hurtT - dt);

    for (let i = G.particles.length - 1; i >= 0; i--) {
      const p = G.particles[i];
      p.life -= dt;
      p.ox += p.vx * (dt / 16);
      p.oy += p.vy * (dt / 16);
      p.vx *= 0.965; p.vy *= 0.965;
      if (p.life <= 0) G.particles.splice(i, 1);
    }
    for (let i = G.floats.length - 1; i >= 0; i--) {
      const f = G.floats[i];
      f.life -= dt;
      f.rise += dt * 0.032;
      if (f.life <= 0) G.floats.splice(i, 1);
    }
    for (let i = G.rings.length - 1; i >= 0; i--) {
      const r = G.rings[i];
      r.life -= dt;
      if (r.life <= 0) G.rings.splice(i, 1);
    }
    for (let i = G.slashes.length - 1; i >= 0; i--) {
      const s = G.slashes[i];
      s.life -= dt;
      if (s.life <= 0) G.slashes.splice(i, 1);
    }

    // 모달이 외부에서 닫힌 경우 복구
    if (G.phase === 'modal' && !UI.isOpen()) G.phase = 'playing';
    // 어느 경로에서든 사망/승리 화면이 누락되지 않게
    if (G.phase === 'dead' && !G.deathShown) showDeathScreen();
    if (G.phase === 'victory' && !G.victoryShown) showVictoryScreen();

    // 경로 이동
    if (G.phase === 'playing' && G.path.length && t > G.nextStepAt && !UI.isOpen()) {
      const step = G.path.shift();
      const e = enemyAt(step.x, step.y);
      if (e) {
        G.path = [];
        attackTarget(e);
        endTurn();
      } else if (isWalkable(G.map, step.x, step.y) && Math.max(Math.abs(step.x - G.player.x), Math.abs(step.y - G.player.y)) <= 1) {
        const before = G.player.hp;
        if (!onEnterTileStep(step)) {
          G.player.x = step.x; G.player.y = step.y;
          endTurn();
        }
        if (G.path.length && (G.player.hp < before || anyEnemyNearby(4))) G.path = [];
      } else {
        G.path = [];
      }
      G.nextStepAt = t + 115;
    }

    // 키/패드 반복
    if (G.phase === 'playing' && held.dir && t > held.next && !UI.isOpen()) {
      moveDir(held.dir);
      held.next = t + 160;
    }

    hudTimer += dt;
    if (hudTimer > 250) { hudTimer = 0; UI.updateHUD(G); }
  }

  function onEnterTileStep(step) {
    // 경로 이동에서 아이템/계단 처리 (모달이 열리면 true)
    const p = G.player;
    p.x = step.x; p.y = step.y;
    Sfx.step();
    return onEnterTile(step.x, step.y);
  }

  function anyEnemyNearby(r) {
    return G.enemies.some((e) => e.hp > 0 && chebyshev(e.x, e.y, G.player.x, G.player.y) <= r && visibleAt(e.x, e.y));
  }

  function loop(t) {
    const dt = Math.min(64, lastT ? t - lastT : 16);
    lastT = t;
    update(dt, t);
    Render.draw(G, t, dt);
    requestAnimationFrame(loop);
  }

  const KEYMAP = {
    arrowup: 'up', w: 'up', k: 'up',
    arrowdown: 'down', s: 'down', j: 'down',
    arrowleft: 'left', a: 'left', h: 'left',
    arrowright: 'right', d: 'right', l: 'right',
  };

  function onKeyDown(e) {
    if (e.repeat) return;
    const k = e.key;
    const low = k.toLowerCase();
    if (k === ' ' || k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight' || k === 'Tab') {
      // 페이지 스크롤 방지 (Tab은 접근성 위해 남김)
      if (k !== 'Tab') e.preventDefault();
    }
    if (G.phase === 'title') {
      if (k === 'Enter' || k === ' ') { e.preventDefault(); startRun(); }
      return;
    }
    if (UI.isOpen()) {
      if (k === 'Escape' && UI.isClosable()) UI.close();
      return;
    }
    if (G.phase !== 'playing') return;

    const dir = KEYMAP[low];
    if (dir) {
      e.preventDefault();
      held.dir = dir;
      held.next = performance.now() + 240;
      moveDir(dir);
      return;
    }
    if (k === ' ') { e.preventDefault(); attackAction(); return; }
    if (low === 'q') { useSkill('dash'); return; }
    if (low === 'e') { useSkill('cleave'); return; }
    if (low === 'r') { useSkill('guard'); return; }
    if (low === 'f') { useSkill('heal'); return; }
    if (low === 'm') { toggleMute(); return; }
    if (k === '?' || k === '/') { toggleHelp(); return; }
    if (k >= '1' && k <= '4') { useItem(parseInt(k, 10) - 1); return; }
    if (k === '.') { waitAction(); }
  }

  function onKeyUp(e) {
    const low = e.key.toLowerCase();
    if (KEYMAP[low] === held.dir) held.dir = null;
  }

  function setupInput() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => { held.dir = null; });

    const canvas = document.getElementById('game');
    canvas.addEventListener('click', (ev) => {
      if (!G || G.phase !== 'playing' || UI.isOpen()) return;
      canvas.focus({ preventScroll: true });
      const rect = canvas.getBoundingClientRect();
      const tile = Render.screenToTile(ev.clientX - rect.left, ev.clientY - rect.top);
      if (!isWalkable(G.map, tile.x, tile.y)) return;
      const e = enemyAt(tile.x, tile.y);
      if (e) {
        if (chebyshev(tile.x, tile.y, G.player.x, G.player.y) <= 1) {
          attackTarget(e); endTurn();
        } else {
          walkTo(tile.x, tile.y);
        }
        return;
      }
      walkTo(tile.x, tile.y);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function walkTo(x, y) {
    if (!G.map || !isWalkable(G.map, x, y)) return;
    const blocked = (bx, by) => !!enemyAt(bx, by);
    let path = findPath(G.map, G.player.x, G.player.y, x, y, blocked);
    if (!path.length && enemyAt(x, y)) {
      const e = enemyAt(x, y);
      const adj = findAdjacentFree(e.x, e.y);
      if (adj) path = findPath(G.map, G.player.x, G.player.y, adj.x, adj.y, blocked);
    }
    G.path = path;
    G.nextStepAt = performance.now() + 60;
  }

  function findAdjacentFree(x, y) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (isWalkable(G.map, nx, ny) && !enemyAt(nx, ny)) return { x: nx, y: ny };
      }
    }
    return null;
  }

  /* ---------------- 부팅 ---------------- */
  function boot() {
    const canvas = document.getElementById('game');
    Render.init(canvas);
    UI.init({
      start: startRun,
      restart: startRun,
      chooseRelic,
      buy,
      leaveShop,
      altar: altarChoice,
      skill: useSkill,
      item: useItem,
      attack: attackAction,
      wait: waitAction,
      moveStart: (dir) => {
        held.dir = dir;
        held.next = performance.now() + 220;
        moveDir(dir);
      },
      moveStop: () => { held.dir = null; },
      mute: toggleMute,
      help: toggleHelp,
    });
    setupInput();

    // 타이틀 배경
    G = createState();
    G.seed = 777;
    buildFloor(1);
    G.enemies = [];
    G.phase = 'title';
    updateFOV();
    UI.showTitle(getBest());
    UI.updateHUD(G);

    window.addEventListener('resize', () => Render.resize());
    requestAnimationFrame(loop);
  }

  /* ---------------- 디버그 (검증용) ---------------- */
  const debug = {
    get state() { return G; },
    startRun,
    move: moveDir,
    attack: attackAction,
    wait: waitAction,
    skill: useSkill,
    item: useItem,
    hurt: (n) => hurtPlayer(n, '디버그'),
    exp: (n) => gainExp(n),
    gold: (n) => gainGold(n),
    spawn: (type) => {
      const p = G.player;
      for (let i = 0; i < 60; i++) {
        const x = p.x + irnd(-3, 3), y = p.y + irnd(-3, 3);
        if (isWalkable(G.map, x, y) && !enemyAt(x, y)) return spawnEnemy(type, x, y);
      }
      return null;
    },
    spawnAt: (type, x, y) => spawnEnemy(type, x, y),
    tpStairs: () => {
      G.player.x = G.map.stairs.x; G.player.y = G.map.stairs.y; updateFOV();
    },
    tpShop: () => {
      const s = G.objects.shops[0];
      if (!s) return false;
      G.player.x = s.x; G.player.y = s.y; updateFOV();
      return onEnterTile(s.x, s.y);
    },
    tpAltar: () => {
      const a = G.objects.altars[0];
      if (!a) return false;
      G.player.x = a.x; G.player.y = a.y; updateFOV();
      return onEnterTile(a.x, a.y);
    },
    chests: () => G.objects.chests.length,
    setFloor: (f) => {
      G.floor = f;
      if (G.player.hp <= 0) G.player.hp = Math.round(G.player.maxHp * 0.5);
      buildFloor(f);
      G.phase = 'playing';
      G.deathShown = false;
      UI.close();
      UI.updateHUD(G);
    },
    killAll: () => { for (const e of G.enemies) if (e.hp > 0 && !e.boss) killEnemy(e); },
    smite: (n) => { for (const e of [...G.enemies]) if (e.hp > 0) damageEnemy(e, n, { silent: true }); },
    damage: (type, n) => { const e = G.enemies.find((x) => x.type === type && x.hp > 0); if (e) damageEnemy(e, n, { silent: true }); },
    heal: (n) => heal(n),
    sp: () => G.player.sp,
    chooseRelic,
    relics: () => G.player.relics,
    summary,
    errors: () => window.__errors || [],
  };

  window.SHEOL_DEBUG = debug;

  return { boot, debug, get state() { return G; } };
})();

window.addEventListener('error', (e) => {
  (window.__errors = window.__errors || []).push(String(e.message || e));
});
window.addEventListener('DOMContentLoaded', () => Game.boot());
