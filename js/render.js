'use strict';
/* =========================================================
   렌더러 — Canvas 2D, 외부 에셋 없이 절차적으로 그린다
   ========================================================= */

const Render = (() => {
  let cv = null, ctx = null;
  let W = 0, H = 0, dpr = 1, ts = 34, vw = 20, vh = 14;
  const cam = { x: 0, y: 0 };

  function init(canvas) {
    cv = canvas;
    ctx = cv.getContext('2d');
    resize();
  }

  function resize() {
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    W = Math.max(220, r.width);
    H = Math.max(220, r.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const divisor = W < 560 ? 12.4 : 15.6;
    ts = Math.max(18, Math.min(68, Math.floor(Math.min(W / divisor, H / 10.6))));
    vw = W / ts; vh = H / ts;
  }

  const get = () => ({ W, H, ts, vw, vh, cam });

  function hash2(x, y) {
    let n = (x * 374761393 + y * 668265263) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  function follow(G, dt) {
    const targetX = G.player.x + 0.5 - vw / 2;
    const targetY = G.player.y + 0.5 - vh / 2;
    const k = Math.min(1, (dt || 16) / 90);
    cam.x += (targetX - cam.x) * k;
    cam.y += (targetY - cam.y) * k;
    cam.x = Math.max(0, Math.min(G.map.w - vw, cam.x));
    cam.y = Math.max(0, Math.min(G.map.h - vh, cam.y));
    if (G.map.w <= vw) cam.x = (G.map.w - vw) / 2;
    if (G.map.h <= vh) cam.y = (G.map.h - vh) / 2;
  }

  function snap(G) {
    cam.x = Math.max(0, Math.min(G.map.w - vw, G.player.x + 0.5 - vw / 2));
    cam.y = Math.max(0, Math.min(G.map.h - vh, G.player.y + 0.5 - vh / 2));
  }

  const px = (x) => (x - cam.x) * ts;
  const py = (y) => (y - cam.y) * ts;

  function screenToTile(sx, sy) {
    return { x: Math.floor(sx / ts + cam.x), y: Math.floor(sy / ts + cam.y) };
  }

  /* ---------------- 기본 타일 ---------------- */
  function drawTile(map, x, y, tx, ty, G, t) {
    const cxp = px(x), cyp = py(y);
    const hash = hash2(x, y);
    const kind = map.tiles[y * map.w + x];
    const tint = G.floorTint;
    const p = G.player;
    const fovR = CONFIG.FOV_BASE + p.fovBonus;
    const light = Math.max(0.52, Math.min(1.14, 1.12 - Math.hypot(x - p.x, y - p.y) / (fovR + 2.6)));

    if (kind === TILE.WALL) {
      const a = Math.round((50 + (hash * 12 | 0)) * light);
      ctx.fillStyle = `rgb(${a + 3},${a - 3},${a + 9})`;
      ctx.fillRect(cxp, cyp, ts + 1, ts + 1);
      // 벽돌 결
      ctx.strokeStyle = 'rgba(0,0,0,0.30)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cxp, cyp + ts * 0.5 + (hash > 0.5 ? 0 : 0.5));
      ctx.lineTo(cxp + ts, cyp + ts * 0.5 + (hash > 0.5 ? 0 : 0.5));
      ctx.moveTo(cxp + ts * (0.3 + hash * 0.4), cyp);
      ctx.lineTo(cxp + ts * (0.3 + hash * 0.4), cyp + ts * 0.5);
      ctx.stroke();
      // 아래가 바닥이면 벽면 하이라이트
      if (tileAt(map, x, y + 1) !== TILE.WALL) {
        const g = ctx.createLinearGradient(cxp, cyp + ts * 0.55, cxp, cyp + ts);
        g.addColorStop(0, 'rgba(150,132,170,0.20)');
        g.addColorStop(1, 'rgba(150,132,170,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cxp, cyp + ts * 0.55, ts, ts * 0.45);
        ctx.fillStyle = 'rgba(190,170,210,0.14)';
        ctx.fillRect(cxp, cyp, ts, 1.5);
      }
      if (hash > 0.93) {
        ctx.fillStyle = 'rgba(200,60,80,0.16)';
        ctx.fillRect(cxp + ts * 0.2, cyp + ts * 0.3, ts * 0.12, ts * 0.4);
      }
      return;
    }

    // 바닥
    const v = Math.round((50 + (hash * 12 | 0)) * light);
    ctx.fillStyle = `rgb(${v},${v - 3},${v + 7})`;
    ctx.fillRect(cxp, cyp, ts + 1, ts + 1);
    ctx.strokeStyle = 'rgba(255,255,255,0.042)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cxp + 0.5, cyp + 0.5, ts - 1, ts - 1);

    // 균열 / 이끼 / 피
    if (hash > 0.82) {
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.moveTo(cxp + ts * 0.2, cyp + ts * 0.35);
      ctx.lineTo(cxp + ts * 0.45, cyp + ts * 0.6);
      ctx.lineTo(cxp + ts * 0.4, cyp + ts * 0.85);
      ctx.stroke();
    } else if (hash > 0.72) {
      ctx.fillStyle = tint;
      ctx.globalAlpha = 0.07;
      ctx.beginPath();
      ctx.arc(cxp + ts * 0.6, cyp + ts * 0.4, ts * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (kind === TILE.STAIRS) drawStairs(cxp, cyp, G, t);
  }

  function drawStairs(cxp, cyp, G, t) {
    const pulse = 0.5 + Math.sin(t / 420) * 0.3;
    ctx.save();
    const g = ctx.createRadialGradient(cxp + ts / 2, cyp + ts / 2, 2, cxp + ts / 2, cyp + ts / 2, ts * 0.75);
    g.addColorStop(0, `rgba(220,70,90,${0.30 * pulse + 0.16})`);
    g.addColorStop(1, 'rgba(220,70,90,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cxp - ts * 0.5, cyp - ts * 0.5, ts * 2, ts * 2);
    const locked = G.bossAlive && G.isBossFloor;
    ctx.strokeStyle = locked ? 'rgba(150,150,170,0.85)' : `rgba(255,214,220,${0.75 + pulse * 0.2})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cxp + ts / 2, cyp + ts / 2, ts * 0.30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cxp + ts / 2, cyp + ts / 2, ts * 0.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cxp + ts / 2, cyp + ts * 0.28);
    ctx.lineTo(cxp + ts / 2, cyp + ts * 0.72);
    ctx.moveTo(cxp + ts * 0.30, cyp + ts * 0.56);
    ctx.lineTo(cxp + ts / 2, cyp + ts * 0.72);
    ctx.lineTo(cxp + ts * 0.70, cyp + ts * 0.56);
    ctx.stroke();
    if (locked) {
      ctx.fillStyle = 'rgba(230,80,100,0.9)';
      ctx.beginPath();
      ctx.arc(cxp + ts / 2, cyp + ts / 2, ts * 0.06, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ---------------- 바닥 오브젝트 ---------------- */
  function drawObjects(G, t) {
    for (const g of G.objects.gold) {
      if (!G.visible[g.y * G.map.w + g.x]) continue;
      const x = px(g.x) + ts / 2, y = py(g.y) + ts / 2 + Math.sin(t / 300 + g.x) * 1.2;
      ctx.save();
      ctx.fillStyle = 'rgba(240,200,90,0.9)';
      ctx.shadowColor = 'rgba(255,200,80,0.8)';
      ctx.shadowBlur = 6;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(x + (i - 1) * ts * 0.12, y + (i % 2) * ts * 0.06, ts * 0.06, ts * 0.035, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    for (const p of G.objects.items) {
      if (!G.visible[p.y * G.map.w + p.x]) continue;
      const x = px(p.x) + ts / 2, y = py(p.y) + ts / 2;
      const bob = Math.sin(t / 380 + p.x * 2) * 2;
      ctx.save();
      ctx.translate(x, y + bob);
      const col = p.item === 'red_tonic' ? '#e04b5c' : p.item === 'silver_tonic' ? '#cfe3ff' :
        p.item === 'bomb' ? '#c89b4a' : p.item === 'ward' ? '#8f7ad8' : p.item === 'sp_ampoule' ? '#6fd6d0' : '#d8c7a0';
      ctx.shadowColor = col; ctx.shadowBlur = 10;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -ts * 0.18);
      ctx.lineTo(ts * 0.1, -ts * 0.05);
      ctx.lineTo(ts * 0.1, ts * 0.16);
      ctx.lineTo(-ts * 0.1, ts * 0.16);
      ctx.lineTo(-ts * 0.1, -ts * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillRect(-ts * 0.05, -ts * 0.02, ts * 0.035, ts * 0.12);
      ctx.restore();
    }
    for (const c of G.objects.chests) {
      if (!G.visible[c.y * G.map.w + c.x]) continue;
      const x = px(c.x), y = py(c.y);
      ctx.save();
      ctx.fillStyle = c.open ? '#3a3228' : '#5a4630';
      roundRect(x + ts * 0.16, y + ts * 0.3, ts * 0.68, ts * 0.5, 3);
      ctx.fill();
      ctx.fillStyle = '#7a5f3c';
      roundRect(x + ts * 0.16, y + ts * 0.24, ts * 0.68, ts * 0.2, 3);
      ctx.fill();
      if (!c.open) {
        ctx.fillStyle = 'rgba(240,200,90,0.9)';
        ctx.fillRect(x + ts * 0.46, y + ts * 0.44, ts * 0.08, ts * 0.13);
      }
      ctx.restore();
    }
    for (const a of G.objects.altars) {
      if (!G.visible[a.y * G.map.w + a.x]) continue;
      const x = px(a.x) + ts / 2, y = py(a.y) + ts / 2;
      ctx.save();
      ctx.fillStyle = a.used ? '#2c2833' : '#4a3f4f';
      ctx.beginPath();
      ctx.moveTo(x - ts * 0.26, y + ts * 0.3);
      ctx.lineTo(x + ts * 0.26, y + ts * 0.3);
      ctx.lineTo(x + ts * 0.18, y - ts * 0.1);
      ctx.lineTo(x - ts * 0.18, y - ts * 0.1);
      ctx.closePath();
      ctx.fill();
      if (!a.used) {
        const f = 0.6 + Math.sin(t / 170 + a.x) * 0.4;
        ctx.fillStyle = `rgba(230,60,80,${0.5 + f * 0.4})`;
        ctx.shadowColor = '#ff3b56'; ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.ellipse(x, y - ts * 0.14, ts * 0.05, ts * 0.09 + f * 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    for (const s of G.objects.shops) {
      if (!G.visible[s.y * G.map.w + s.x]) continue;
      const x = px(s.x) + ts / 2, y = py(s.y) + ts / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath();
      ctx.ellipse(x, y + ts * 0.3, ts * 0.3, ts * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = s.used ? '#3c3a44' : '#6f5a4a';
      roundRect(x - ts * 0.26, y - ts * 0.12, ts * 0.52, ts * 0.34, 3);
      ctx.fill();
      ctx.fillStyle = s.used ? '#4a4752' : '#8a6f58';
      ctx.beginPath();
      ctx.arc(x, y - ts * 0.14, ts * 0.12, Math.PI, 0);
      ctx.fill();
      if (!s.used) {
        const f = 0.7 + Math.sin(t / 260) * 0.3;
        ctx.fillStyle = `rgba(255,190,90,${0.8 * f})`;
        ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(x + ts * 0.32, y - ts * 0.22, ts * 0.05, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    for (const tr of G.objects.traps) {
      const vis = G.visible[tr.y * G.map.w + tr.x];
      if (!vis || (!tr.revealed && !tr.armed)) continue;
      const x = px(tr.x), y = py(tr.y);
      ctx.save();
      ctx.strokeStyle = tr.revealed ? 'rgba(200,70,90,0.55)' : 'rgba(160,160,180,0.35)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(x + ts * (0.25 + i * 0.22), y + ts * 0.72);
        ctx.lineTo(x + ts * (0.3 + i * 0.22), y + ts * 0.46);
        ctx.lineTo(x + ts * (0.35 + i * 0.22), y + ts * 0.72);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------------- 예고 장판 ---------------- */
  function drawTelegraphs(G, t) {
    for (const tg of G.telegraphs) {
      const pulse = 0.35 + Math.sin(t / 90) * 0.25;
      for (const cell of tg.tiles) {
        if (!G.visible[cell.y * G.map.w + cell.x] && !G.explored[cell.y * G.map.w + cell.x]) continue;
        const x = px(cell.x), y = py(cell.y);
        ctx.fillStyle = tg.kind === 'white'
          ? `rgba(225,225,255,${0.10 + pulse * 0.16})`
          : `rgba(220,50,70,${0.12 + pulse * 0.18})`;
        ctx.fillRect(x, y, ts, ts);
        ctx.strokeStyle = tg.kind === 'white'
          ? `rgba(235,235,255,${0.35 + pulse * 0.3})`
          : `rgba(255,80,100,${0.35 + pulse * 0.3})`;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 1, y + 1, ts - 2, ts - 2);
      }
    }
  }

  /* ---------------- 벽 횟불 ---------------- */
  function drawLamps(G, t) {
    if (!G.lamps) return;
    for (const L of G.lamps) {
      if (!G.explored[L.y * G.map.w + L.x]) continue;
      const x = px(L.x) + ts / 2, y = py(L.y) + ts * 0.70;
      if (x < -ts * 2 || y < -ts * 2 || x > W + ts * 2 || y > H + ts * 2) continue;
      const fl = 0.78 + Math.sin(t / 190 + L.x * 3.1 + L.y) * 0.14 + Math.sin(t / 57 + L.y) * 0.08;
      const g = ctx.createRadialGradient(x, y, 1, x, y, ts * 1.9 * fl);
      g.addColorStop(0, 'rgba(255,190,110,0.26)');
      g.addColorStop(0.35, 'rgba(255,150,80,0.10)');
      g.addColorStop(1, 'rgba(255,140,70,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - ts * 2, y - ts * 2, ts * 4, ts * 4);
      ctx.fillStyle = `rgba(255,${170 + Math.round(fl * 40)},110,0.95)`;
      ctx.beginPath();
      ctx.ellipse(x, y, ts * 0.05, ts * 0.09 * fl, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,245,210,0.9)';
      ctx.beginPath();
      ctx.ellipse(x, y + ts * 0.012, ts * 0.018, ts * 0.04 * fl, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ---------------- 플레이어 ---------------- */
  function drawPlayer(G, t) {
    const p = G.player;
    const x = px(p.x) + ts / 2, y = py(p.y) + ts / 2;
    const bob = Math.sin(t / 260) * 1.4;
    ctx.save();
    // 그림자
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(x, y + ts * 0.30, ts * 0.25, ts * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();

    const stealth = p.status.stealth > 0;
    ctx.globalAlpha = stealth ? 0.55 : 1;
    // 오라
    const g = ctx.createRadialGradient(x, y, 1, x, y, ts * 0.9);
    g.addColorStop(0, 'rgba(235,235,255,0.20)');
    g.addColorStop(0.5, 'rgba(200,60,80,0.10)');
    g.addColorStop(1, 'rgba(200,60,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - ts, y - ts, ts * 2, ts * 2);

    // 망토
    ctx.fillStyle = p.hurtT > 0 ? '#ffb3b3' : '#d9d5e6';
    ctx.beginPath();
    ctx.moveTo(x, y - ts * 0.34 + bob);
    ctx.lineTo(x + ts * 0.24, y + ts * 0.24);
    ctx.lineTo(x, y + ts * 0.36);
    ctx.lineTo(x - ts * 0.24, y + ts * 0.24);
    ctx.closePath();
    ctx.fill();
    // 붉은 안감
    ctx.fillStyle = '#a5283a';
    ctx.beginPath();
    ctx.moveTo(x, y - ts * 0.1 + bob);
    ctx.lineTo(x + ts * 0.11, y + ts * 0.26);
    ctx.lineTo(x, y + ts * 0.33);
    ctx.lineTo(x - ts * 0.11, y + ts * 0.26);
    ctx.closePath();
    ctx.fill();
    // 머리
    ctx.fillStyle = '#f0eef8';
    ctx.beginPath();
    ctx.arc(x + p.facing.x * ts * 0.03, y - ts * 0.24 + bob, ts * 0.14, 0, Math.PI * 2);
    ctx.fill();
    // 눈
    ctx.fillStyle = '#c72b3f';
    ctx.shadowColor = '#ff3355'; ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(x + p.facing.x * ts * 0.09, y - ts * 0.25 + p.facing.y * ts * 0.05 + bob, ts * 0.035, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // 무기
    const ang = Math.atan2(p.facing.y, p.facing.x);
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.rotate(ang);
    const glow = p.status.echo ? '#ffd9a0' : '#e8e6f5';
    ctx.strokeStyle = glow;
    ctx.lineWidth = Math.max(2, ts * 0.055);
    ctx.shadowColor = glow; ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.moveTo(ts * 0.12, ts * 0.02);
    ctx.lineTo(ts * 0.46, -ts * 0.02);
    ctx.stroke();
    ctx.restore();

    if (p.status.guard) {
      const pulse = 0.5 + Math.sin(t / 140) * 0.25;
      ctx.strokeStyle = `rgba(150,200,255,${0.5 + pulse * 0.35})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, ts * 0.42, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.status.ward > 0) {
      ctx.strokeStyle = 'rgba(190,160,255,0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, ts * 0.46, t / 500, t / 500 + Math.PI * 1.4);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------------- 적 ---------------- */
  function drawEnemy(e, G, t) {
    const vis = G.visible[e.y * G.map.w + e.x];
    if (!vis) return;
    const x = px(e.x) + ts / 2, y = py(e.y) + ts / 2;
    const s = ts * (e.boss ? 1 : 1);
    const bob = Math.sin(t / 300 + e.x * 1.7) * 1.2;
    ctx.save();

    // 그림자
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y + ts * 0.3, ts * 0.28 * (e.r / 0.35), ts * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();

    if (e.elite || e.boss) {
      const pulse = 0.35 + Math.sin(t / 260 + e.x) * 0.2;
      ctx.strokeStyle = e.boss ? `rgba(255,70,90,${0.35 + pulse * 0.3})` : `rgba(200,150,255,${0.3 + pulse * 0.25})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, ts * (e.boss ? 0.62 : 0.5), 0, Math.PI * 2);
      ctx.stroke();
    }

    const col = e.hurtT > 0 ? '#ffffff' : e.color;
    ctx.translate(x, y + bob);
    const k = e.type;
    if (k === 'apostle') {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1a1620';
      ctx.beginPath(); ctx.arc(-s * 0.06, -s * 0.03, s * 0.025, 0, Math.PI * 2);
      ctx.arc(s * 0.06, -s * 0.03, s * 0.025, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(230,220,200,0.5)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.28, 0.2, Math.PI - 0.2); ctx.stroke();
    } else if (k === 'dog') {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(0, 0, s * 0.26, s * 0.16, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 0.2, -s * 0.1, s * 0.1, 0, Math.PI * 2); ctx.fill();
      // 귀
      ctx.beginPath(); ctx.moveTo(s * 0.16, -s * 0.18); ctx.lineTo(s * 0.2, -s * 0.30); ctx.lineTo(s * 0.24, -s * 0.16); ctx.closePath(); ctx.fill();
      // 날개
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(-s * 0.12, -s * 0.1);
        ctx.quadraticCurveTo(-s * 0.34 - i * 3, -s * 0.24 - i * 2, -s * 0.4 - i * 2, -s * 0.02 + i * 3);
        ctx.stroke();
      }
      ctx.fillStyle = '#e04b5c';
      ctx.beginPath(); ctx.arc(s * 0.23, -s * 0.12, s * 0.02, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'bird') {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.28);
      ctx.lineTo(s * 0.28, s * 0.1);
      ctx.lineTo(s * 0.1, s * 0.28);
      ctx.lineTo(-s * 0.1, s * 0.28);
      ctx.lineTo(-s * 0.28, s * 0.1);
      ctx.closePath(); ctx.fill();
      // 부리
      ctx.fillStyle = '#c9a04a';
      ctx.beginPath(); ctx.moveTo(0, -s * 0.3); ctx.lineTo(s * 0.06, -s * 0.44); ctx.lineTo(-s * 0.06, -s * 0.44); ctx.closePath(); ctx.fill();
      // 발톱
      ctx.strokeStyle = 'rgba(160,150,175,0.8)'; ctx.lineWidth = 2;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath(); ctx.moveTo(i * s * 0.1, s * 0.22); ctx.lineTo(i * s * 0.14, s * 0.36); ctx.stroke();
      }
      ctx.fillStyle = '#ff3b56';
      ctx.beginPath(); ctx.arc(-s * 0.07, -s * 0.2, s * 0.025, 0, Math.PI * 2); ctx.arc(s * 0.07, -s * 0.2, s * 0.025, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'exit') {
      const glow = 0.5 + Math.sin(t / 320) * 0.3;
      ctx.fillStyle = 'rgba(70,180,100,0.18)';
      ctx.fillRect(-s * 0.4, -s * 0.42, s * 0.8, s * 0.8);
      ctx.fillStyle = '#2f5c3a';
      ctx.fillRect(-s * 0.24, -s * 0.36, s * 0.48, s * 0.68);
      ctx.strokeStyle = `rgba(120,255,160,${0.5 + glow * 0.4})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(-s * 0.24, -s * 0.36, s * 0.48, s * 0.68);
      ctx.fillStyle = `rgba(140,255,170,${glow})`;
      ctx.beginPath(); ctx.arc(s * 0.12, 0, s * 0.03, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0d1a10';
      // 문틈의 눈
      ctx.beginPath(); ctx.ellipse(0, -s * 0.05, s * 0.03, s * 0.12, 0, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'camera') {
      ctx.strokeStyle = '#8a7a52'; ctx.lineWidth = 1.6;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.sin(t / 700 + i) * 0.08;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * s * 0.12, Math.sin(a) * s * 0.12);
        ctx.lineTo(Math.cos(a) * s * 0.34, Math.sin(a) * s * 0.34);
        ctx.stroke();
      }
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.16, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#12101a';
      ctx.beginPath(); ctx.arc(0, 0, s * 0.09, 0, Math.PI * 2); ctx.fill();
      const aim = e.charge > 0 ? 0.9 : 0.45 + Math.sin(t / 300) * 0.15;
      ctx.fillStyle = `rgba(255,70,90,${aim})`;
      ctx.shadowColor = '#ff3b56'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.04, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'veteran') {
      ctx.fillStyle = col;
      roundRect(-s * 0.2, -s * 0.18, s * 0.4, s * 0.42, 4); ctx.fill();
      ctx.fillStyle = '#5f614f';
      ctx.beginPath(); ctx.arc(0, -s * 0.26, s * 0.13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3e3f34';
      ctx.beginPath(); ctx.ellipse(0, -s * 0.34, s * 0.2, s * 0.06, 0, 0, Math.PI * 2); ctx.fill();
      // 소총
      ctx.strokeStyle = '#b9b4a2'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-s * 0.05, -s * 0.02); ctx.lineTo(s * 0.4, -s * 0.1); ctx.stroke();
      if (e.charge > 0) {
        ctx.fillStyle = 'rgba(255,200,90,0.9)';
        ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(s * 0.42, -s * 0.1, s * 0.05, 0, Math.PI * 2); ctx.fill();
      }
    } else if (k === 'mirror') {
      ctx.fillStyle = '#0d0b12';
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.38);
      ctx.lineTo(s * 0.26, -s * 0.05);
      ctx.lineTo(s * 0.16, s * 0.3);
      ctx.lineTo(-s * 0.16, s * 0.3);
      ctx.lineTo(-s * 0.26, -s * 0.05);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(190,200,230,0.5)'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-s * 0.2, -s * 0.2); ctx.lineTo(s * 0.08, 0.02); ctx.lineTo(-s * 0.05, s * 0.24);
      ctx.moveTo(s * 0.16, -s * 0.18); ctx.lineTo(s * 0.02, -s * 0.02);
      ctx.stroke();
      ctx.fillStyle = '#ff3b56';
      ctx.beginPath(); ctx.arc(0, -s * 0.1, s * 0.03, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'formless') {
      const wob = Math.sin(t / 220) * 0.06;
      ctx.fillStyle = 'rgba(185,194,207,0.55)';
      ctx.beginPath();
      ctx.ellipse(0, 0, s * (0.22 + wob), s * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * (0.18 + wob), s * 0.26, t / 900, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(20,18,28,0.85)';
      ctx.beginPath(); ctx.arc(0, -s * 0.02, s * 0.06, 0, Math.PI * 2); ctx.fill();
      if (e.form) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = `${Math.round(ts * 0.24)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(e.formGlyph || '?', 0, -s * 0.44);
      }
    } else if (k === 'advent') {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8c96a';
      ctx.beginPath();
      ctx.moveTo(-s * 0.12, -s * 0.24); ctx.lineTo(-s * 0.06, -s * 0.36);
      ctx.lineTo(0, -s * 0.26); ctx.lineTo(s * 0.06, -s * 0.36);
      ctx.lineTo(s * 0.12, -s * 0.24); ctx.closePath(); ctx.fill();
      if (e.armed) {
        const p2 = 0.5 + Math.sin(t / 70) * 0.5;
        ctx.strokeStyle = `rgba(255,120,60,${0.5 + p2 * 0.5})`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, s * 0.34 + p2 * 3, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (k === 'believer') {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.34);
      ctx.lineTo(s * 0.28, s * 0.3);
      ctx.lineTo(-s * 0.28, s * 0.3);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1a1620';
      ctx.beginPath(); ctx.arc(0, -s * 0.22, s * 0.1, 0, Math.PI * 2); ctx.fill();
      // 로브 속의 손들
      ctx.fillStyle = 'rgba(220,210,200,0.7)';
      for (let i = 0; i < 7; i++) {
        const a = -0.6 + i * 0.2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * s * 0.22, s * 0.1 + Math.sin(a + 1.2) * s * 0.1, s * 0.018, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (k === 'heart_core' || k === 'claw_core') {
      const pulse = 0.6 + Math.sin(t / 160) * 0.3;
      ctx.fillStyle = k === 'heart_core' ? '#f4efe4' : '#2b2635';
      ctx.beginPath(); ctx.arc(0, 0, s * 0.22, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = k === 'heart_core' ? `rgba(255,120,140,${pulse})` : `rgba(180,140,255,${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.3, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#c72b3f';
      ctx.beginPath(); ctx.arc(0, 0, s * 0.07 * pulse + s * 0.04, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'embrace') {
      // 거대한 흑백 키메라
      const pulse = 0.5 + Math.sin(t / 240) * 0.2;
      // 검은 날개
      ctx.fillStyle = '#131019';
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.2);
      ctx.quadraticCurveTo(s * 0.55, -s * 0.6, s * 0.62, -s * 0.05);
      ctx.quadraticCurveTo(s * 0.4, -s * 0.1, 0, s * 0.05);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.2);
      ctx.quadraticCurveTo(-s * 0.55, -s * 0.6, -s * 0.62, -s * 0.05);
      ctx.quadraticCurveTo(-s * 0.4, -s * 0.1, 0, s * 0.05);
      ctx.fill();
      // 몸통
      ctx.fillStyle = '#3a3446';
      ctx.beginPath(); ctx.ellipse(0, s * 0.06, s * 0.34, s * 0.3, 0, 0, Math.PI * 2); ctx.fill();
      // 하얀 개 머리
      ctx.fillStyle = '#efeade';
      ctx.beginPath(); ctx.arc(s * 0.04, -s * 0.2, s * 0.17, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-s * 0.04, -s * 0.32); ctx.lineTo(-s * 0.08, -s * 0.46); ctx.lineTo(0, -s * 0.34); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(s * 0.14, -s * 0.32); ctx.lineTo(s * 0.18, -s * 0.46); ctx.lineTo(s * 0.22, -s * 0.32); ctx.closePath(); ctx.fill();
      // 피눈물
      ctx.fillStyle = `rgba(150,20,40,${0.6 + pulse * 0.4})`;
      ctx.fillRect(0, -s * 0.2, s * 0.02, s * 0.18);
      ctx.fillRect(s * 0.1, -s * 0.2, s * 0.02, s * 0.14);
      // 눈
      ctx.fillStyle = '#ff3b56';
      ctx.beginPath(); ctx.arc(-s * 0.02, -s * 0.22, s * 0.025, 0, Math.PI * 2);
      ctx.arc(s * 0.1, -s * 0.22, s * 0.025, 0, Math.PI * 2); ctx.fill();
    } else if (k === 'veteran_boss') {
      ctx.fillStyle = col;
      roundRect(-s * 0.3, -s * 0.24, s * 0.6, s * 0.56, 6); ctx.fill();
      ctx.fillStyle = '#6f7260';
      ctx.beginPath(); ctx.arc(0, -s * 0.34, s * 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#33352c';
      ctx.beginPath(); ctx.ellipse(0, -s * 0.44, s * 0.26, s * 0.07, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c8c2ac'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -s * 0.05); ctx.lineTo(s * 0.5, -s * 0.16); ctx.stroke();
      ctx.fillStyle = `rgba(255,80,100,${0.5 + Math.sin(t / 200) * 0.3})`;
      ctx.beginPath();
      ctx.arc(-s * 0.06, -s * 0.34, s * 0.03, 0, Math.PI * 2);
      ctx.arc(s * 0.06, -s * 0.34, s * 0.03, 0, Math.PI * 2);
      ctx.fill();
    }

    // 상태이상 표식
    if (e.burn > 0) {
      ctx.fillStyle = 'rgba(255,120,60,0.9)';
      ctx.beginPath();
      ctx.arc(s * 0.3, -s * 0.34 + Math.sin(t / 120) * 2, s * 0.04, 0, Math.PI * 2);
      ctx.fill();
    }

    // HP 바
    if (e.hp < e.maxHp && !e.core) {
      const bw = ts * 0.7, bh = Math.max(3, ts * 0.06);
      const bx = -bw / 2, by = -s * (e.boss ? 0.62 : 0.5);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = e.boss ? '#e5484d' : '#d84a5f';
      ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), bh);
    }
    ctx.restore();
  }

  /* ---------------- 투사체/이펙트 ---------------- */
  function drawProjectiles(G) {
    for (const p of G.projectiles) {
      if (!G.visible[p.y * G.map.w + p.x]) continue;
      const x = px(p.x) + ts / 2, y = py(p.y) + ts / 2;
      ctx.save();
      ctx.fillStyle = p.color || '#ff5b6e';
      ctx.shadowColor = p.color || '#ff5b6e';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2.5, ts * 0.1), 0, Math.PI * 2);
      ctx.fill();
      const tx = x - p.dx * ts * 0.5, ty = y - p.dy * ts * 0.5;
      const grad = ctx.createLinearGradient(tx, ty, x, y);
      grad.addColorStop(0, 'rgba(255,90,110,0)');
      grad.addColorStop(1, p.color || 'rgba(255,120,140,0.75)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(1.5, ts * 0.06);
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(x, y); ctx.stroke();
      ctx.restore();
    }
  }

  function drawEffects(G) {
    for (const p of G.particles) {
      const a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.kind === 'spark') {
        ctx.fillRect(px(p.x) + ts / 2 + p.ox, py(p.y) + ts / 2 + p.oy, p.size, p.size);
      } else {
        ctx.beginPath();
        ctx.arc(px(p.x) + ts / 2 + p.ox, py(p.y) + ts / 2 + p.oy, p.size * a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    for (const r of G.rings) {
      const a = Math.max(0, r.life / r.max);
      ctx.strokeStyle = r.color.replace('ALPHA', (a * 0.85).toFixed(2));
      ctx.lineWidth = 2 + a * 3;
      ctx.beginPath();
      ctx.arc(px(r.x) + ts / 2, py(r.y) + ts / 2, ts * (r.r + (1 - a) * r.grow), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    for (const f of G.floats) {
      const a = Math.max(0, f.life / f.max);
      ctx.globalAlpha = a;
      ctx.font = `bold ${Math.round(f.size)}px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif`;
      ctx.fillStyle = f.color;
      ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 4;
      ctx.fillText(f.text, px(f.x) + ts / 2, py(f.y) + ts / 2 - f.rise);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    // 슬래시
    for (const sl of G.slashes) {
      const a = Math.max(0, sl.life / sl.max);
      ctx.save();
      ctx.translate(px(sl.x) + ts / 2, py(sl.y) + ts / 2);
      ctx.rotate(sl.angle);
      ctx.globalAlpha = a;
      ctx.strokeStyle = sl.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.45, -0.9, 0.9);
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------------- 미니맵 ---------------- */
  let mmCache = null, mmVer = -1;

  function buildMinimap(G) {
    const s = 3;
    const c = document.createElement('canvas');
    c.width = G.map.w * s;
    c.height = G.map.h * s;
    const g = c.getContext('2d');
    for (let y = 0; y < G.map.h; y++) {
      for (let x = 0; x < G.map.w; x++) {
        const i = y * G.map.w + x;
        if (!G.explored[i]) continue;
        const t = G.map.tiles[i];
        g.fillStyle = t === TILE.WALL ? 'rgba(120,110,140,0.30)' : 'rgba(205,196,225,0.16)';
        g.fillRect(x * s, y * s, s, s);
        if (t === TILE.STAIRS) { g.fillStyle = 'rgba(255,215,106,0.9)'; g.fillRect(x * s, y * s, s, s); }
      }
    }
    mmCache = c;
    mmVer = G.exploredVersion || 0;
  }

  function drawMinimap(G) {
    if (W < 860) return;
    const scale = Math.min(150 / (G.map.w * 3), 108 / (G.map.h * 3));
    const w = G.map.w * 3 * scale, h = G.map.h * 3 * scale;
    const ox = W - w - 14, oy = 54;
    if (!mmCache || mmVer !== (G.exploredVersion || 0)) buildMinimap(G);
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = 'rgba(6,5,9,0.72)';
    roundRect(ox - 5, oy - 5, w + 10, h + 10, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(216,64,79,0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mmCache, ox, oy, w, h);
    const tx = (x) => ox + (x / G.map.w) * w;
    const ty = (y) => oy + (y / G.map.h) * h;
    const dw = Math.max(2, w / G.map.w), dh = Math.max(2, h / G.map.h);
    for (const e of G.enemies) {
      if (e.hp <= 0) continue;
      if (!G.visible[e.y * G.map.w + e.x]) continue;
      ctx.fillStyle = e.boss ? '#ff5b6e' : 'rgba(230,80,100,0.9)';
      ctx.fillRect(tx(e.x), ty(e.y), dw, dh);
    }
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#fff';
    ctx.shadowBlur = 5;
    ctx.fillRect(tx(G.player.x), ty(G.player.y), dw, dh);
    ctx.restore();
  }

  /* ---------------- 프레임 ---------------- */
  function draw(G, t, dt) {
    follow(G, dt);
    ctx.fillStyle = '#060509';
    ctx.fillRect(0, 0, W, H);
    if (!G.map) return;

    ctx.save();
    if (G.shake > 0) {
      const s = G.shake;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }

    const x0 = Math.max(0, Math.floor(cam.x) - 1);
    const y0 = Math.max(0, Math.floor(cam.y) - 1);
    const x1 = Math.min(G.map.w - 1, Math.ceil(cam.x + vw) + 1);
    const y1 = Math.min(G.map.h - 1, Math.ceil(cam.y + vh) + 1);

    // 타일
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * G.map.w + x;
        if (!G.explored[i]) {
          ctx.fillStyle = '#050408';
          ctx.fillRect(px(x), py(y), ts + 1, ts + 1);
          continue;
        }
        drawTile(G.map, x, y, px(x), py(y), G, t);
      }
    }

    // 바닥 오브젝트 (시야 밖은 그리지 않음)
    drawObjects(G, t);
    drawLamps(G, t);

    // 랜턴 빛 (안개보다 먼저 그려 어둠에 딱히 가리게)
    if (G.player) {
      const lx = px(G.player.x) + ts / 2, ly = py(G.player.y) + ts / 2;
      const rad = ts * (CONFIG.FOV_BASE + G.player.fovBonus) * 0.95;
      const lg = ctx.createRadialGradient(lx, ly, ts * 0.3, lx, ly, rad);
      lg.addColorStop(0, 'rgba(255,226,205,0.11)');
      lg.addColorStop(0.45, 'rgba(255,190,170,0.05)');
      lg.addColorStop(1, 'rgba(255,190,170,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(lx - rad, ly - rad, rad * 2, rad * 2);
    }

    // 안개: 탐험했지만 지금은 안 보이는 곳
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * G.map.w + x;
        if (G.explored[i] && !G.visible[i]) {
          ctx.fillStyle = 'rgba(5,4,9,0.62)';
          ctx.fillRect(px(x), py(y), ts + 1, ts + 1);
        }
      }
    }

    // 예고 장판
    drawTelegraphs(G, t);

    // 적
    for (const e of G.enemies) {
      if (e.hp > 0) drawEnemy(e, G, t);
    }

    // 투사체
    drawProjectiles(G);

    // 플레이어
    drawPlayer(G, t);

    // 이펙트
    drawEffects(G);

    // 화면 밖으로 나가는 피해 숫자는 그리지 않음
    ctx.restore();

    drawMinimap(G);

    // 피격 비네트
    if (G.player.hurtT > 0) {
      const a = Math.min(0.3, G.player.hurtT / 400);
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(190,20,40,0)');
      g.addColorStop(1, `rgba(190,20,40,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // 저체력 경고
    if (G.player.hp / G.player.maxHp < 0.25 && G.phase === 'playing') {
      const p = 0.10 + Math.sin(t / 260) * 0.05;
      ctx.fillStyle = `rgba(200,30,50,${p})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  return { init, resize, draw, get, screenToTile, snap, follow };
})();
