/* Tank Battle (Canvas) - single file, no deps */
(() => {
  "use strict";

  /** @type {HTMLCanvasElement} */
  const canvas = document.getElementById("game");
  /** @type {CanvasRenderingContext2D} */
  const ctx = canvas.getContext("2d", { alpha: true });

  const elScore = document.getElementById("score");
  const elLives = document.getElementById("lives");
  const elEnemies = document.getElementById("enemies");
  const btnPause = document.getElementById("btnPause");
  const btnFullscreen = document.getElementById("btnFullscreen");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayBody = document.getElementById("overlayBody");
  const btnResume = document.getElementById("btnResume");
  const btnRestart = document.getElementById("btnRestart");

  const W = canvas.width;
  const H = canvas.height;

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const dist2 = (ax, ay, bx, by) => {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  };

  function wrapAngle(rad) {
    let r = rad % TAU;
    if (r < -Math.PI) r += TAU;
    if (r > Math.PI) r -= TAU;
    return r;
  }

  function angleTo(ax, ay, bx, by) {
    return Math.atan2(by - ay, bx - ax);
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function circleRectOverlap(cx, cy, cr, rx, ry, rw, rh) {
    const nx = clamp(cx, rx, rx + rw);
    const ny = clamp(cy, ry, ry + rh);
    return dist2(cx, cy, nx, ny) <= cr * cr;
  }

  function lineIntersectsRect(x1, y1, x2, y2, r) {
    // Liang-Barsky style clipping
    const dx = x2 - x1;
    const dy = y2 - y1;
    let t0 = 0;
    let t1 = 1;

    const p = [-dx, dx, -dy, dy];
    const q = [x1 - r.x, r.x + r.w - x1, y1 - r.y, r.y + r.h - y1];

    for (let i = 0; i < 4; i++) {
      const pi = p[i];
      const qi = q[i];
      if (pi === 0) {
        if (qi < 0) return false;
      } else {
        const t = qi / pi;
        if (pi < 0) {
          if (t > t1) return false;
          if (t > t0) t0 = t;
        } else {
          if (t < t0) return false;
          if (t < t1) t1 = t;
        }
      }
    }
    return true;
  }

  const keys = new Set();
  const keyMap = {
    ArrowUp: "up",
    KeyW: "up",
    ArrowDown: "down",
    KeyS: "down",
    ArrowLeft: "left",
    KeyA: "left",
    ArrowRight: "right",
    KeyD: "right",
    Space: "fire",
    KeyP: "pause",
    KeyR: "restart",
  };

  window.addEventListener("keydown", (e) => {
    const k = keyMap[e.code];
    if (!k) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    keys.add(k);
    if (k === "pause") togglePause();
    if (k === "restart") restart();
  });

  window.addEventListener("keyup", (e) => {
    const k = keyMap[e.code];
    if (!k) return;
    keys.delete(k);
  });

  // 監聽全螢幕狀態改變（Esc 退出時同步 UI）
  document.addEventListener("fullscreenchange", () => {
    refreshFullscreenUi();
  });

  btnPause.addEventListener("click", () => togglePause());
  btnResume.addEventListener("click", () => setPaused(false));
  btnRestart.addEventListener("click", () => restart());
  btnFullscreen.addEventListener("click", () => toggleFullscreen());

  function setOverlay(state, title, body) {
    overlayTitle.textContent = title;
    overlayBody.textContent = body;
    overlay.hidden = !state;
  }

  const COLORS = {
    bg1: "rgba(255,255,255,0.45)",
    grid: "rgba(0,120,210,0.16)",
    wall: "rgba(255,255,255,0.85)",
    wallEdge: "rgba(0,120,210,0.45)",
    player: "#00b894",
    player2: "rgba(0,184,148,0.35)",
    enemy: "#ff5c5c",
    enemy2: "rgba(255,92,92,0.35)",
    bullet: "rgba(255,255,255,0.96)",
    bulletEnemy: "rgba(255, 92, 92, 0.9)",
    bulletPlayer: "rgba(0, 184, 148, 0.9)",
    text: "rgba(10,40,80,0.9)",
    muted: "rgba(10,40,80,0.6)",
  };

  const WORLD = {
    pad: 20,
    bounds: { x: 18, y: 18, w: W - 36, h: H - 36 },
  };

  const CONFIG = {
    player: {
      radius: 16,
      bodyLen: 22,
      speed: 165,
      turnSpeed: 3.4,
      accel: 12,
      fireCooldown: 0.22,
      bulletSpeed: 440,
      bulletLife: 1.3,
      invulnAfterHit: 1.2,
    },
    enemy: {
      radius: 16,
      bodyLen: 22,
      speed: 115,
      turnSpeed: 2.9,
      fireCooldown: 0.9,
      bulletSpeed: 380,
      bulletLife: 1.25,
      aimJitter: 0.18,
      sightRange: 520,
      wanderChange: [0.8, 1.7],
    },
    bullet: {
      radius: 4,
    },
    particles: {
      max: 220,
    },
  };

  function makeWalls() {
    // handcrafted level: rectangles
    const t = 20;
    const walls = [
      // outer-ish blocks
      { x: 90, y: 86, w: 220, h: t },
      { x: 90, y: 86, w: t, h: 150 },
      { x: W - 310, y: 86, w: 220, h: t },
      { x: W - 110, y: 86, w: t, h: 150 },

      { x: 90, y: H - 106, w: 220, h: t },
      { x: 90, y: H - 256, w: t, h: 150 },
      { x: W - 310, y: H - 106, w: 220, h: t },
      { x: W - 110, y: H - 256, w: t, h: 150 },

      // center maze
      { x: W / 2 - 220, y: H / 2 - t / 2, w: 170, h: t },
      { x: W / 2 + 50, y: H / 2 - t / 2, w: 170, h: t },
      { x: W / 2 - t / 2, y: H / 2 - 140, w: t, h: 280 },

      { x: W / 2 - 340, y: H / 2 - 160, w: 140, h: t },
      { x: W / 2 + 200, y: H / 2 + 140, w: 140, h: t },

      // small cover blocks
      { x: 240, y: H / 2 + 120, w: 90, h: t },
      { x: 240, y: H / 2 - 140, w: 90, h: t },
      { x: W - 330, y: H / 2 + 120, w: 90, h: t },
      { x: W - 330, y: H / 2 - 140, w: 90, h: t },
    ];
    return walls.map((w) => ({ ...w, kind: "wall" }));
  }

  function clampToWorld(x, y, r) {
    const b = WORLD.bounds;
    return {
      x: clamp(x, b.x + r, b.x + b.w - r),
      y: clamp(y, b.y + r, b.y + b.h - r),
    };
  }

  function resolveCircleVsRect(cx, cy, cr, r) {
    const nx = clamp(cx, r.x, r.x + r.w);
    const ny = clamp(cy, r.y, r.y + r.h);
    const dx = cx - nx;
    const dy = cy - ny;
    const d2 = dx * dx + dy * dy;
    if (d2 === 0 || d2 > cr * cr) return { hit: false, x: cx, y: cy };
    const d = Math.sqrt(d2);
    const push = cr - d;
    const ux = dx / d;
    const uy = dy / d;
    return { hit: true, x: cx + ux * push, y: cy + uy * push };
  }

  function Tank(opts) {
    return {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Math.random()),
      kind: opts.kind, // 'player' | 'enemy'
      x: opts.x,
      y: opts.y,
      r: opts.r,
      angle: opts.angle ?? 0,
      vel: 0,
      turnVel: 0,
      fireCd: 0,
      hp: opts.hp ?? 1,
      invuln: 0,
      ai: opts.ai ?? null,
    };
  }

  function Bullet(opts) {
    return {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Math.random()),
      kind: "bullet",
      from: opts.from, // 'player'|'enemy'
      x: opts.x,
      y: opts.y,
      vx: opts.vx,
      vy: opts.vy,
      life: opts.life,
      r: CONFIG.bullet.radius,
    };
  }

  function Particle(opts) {
    return {
      kind: "p",
      x: opts.x,
      y: opts.y,
      vx: opts.vx,
      vy: opts.vy,
      life: opts.life,
      maxLife: opts.life,
      size: opts.size,
      color: opts.color,
    };
  }

  const state = {
    paused: false,
    gameOver: false,
    score: 0,
    lives: 3,
    walls: makeWalls(),
    player: null,
    enemies: [],
    bullets: [],
    particles: [],
    time: 0,
    wave: 1,
    spawnTimer: 0,
  };

  function spawnPlayer() {
    state.player = Tank({
      kind: "player",
      x: 78,
      y: H - 78,
      r: CONFIG.player.radius,
      angle: -Math.PI / 2,
      hp: 1,
    });
    state.player.invuln = 1.2;
  }

  function spawnEnemy(x, y) {
    const ai = {
      targetAngle: rand(-Math.PI, Math.PI),
      changeIn: rand(...CONFIG.enemy.wanderChange),
      wantsFire: false,
    };
    state.enemies.push(
      Tank({
        kind: "enemy",
        x,
        y,
        r: CONFIG.enemy.radius,
        angle: rand(-Math.PI, Math.PI),
        hp: 1,
        ai,
      }),
    );
  }

  function seedEnemies(n) {
    const spots = [
      { x: W - 78, y: 78 },
      { x: W - 78, y: H - 78 },
      { x: W / 2, y: 78 },
      { x: W / 2, y: H - 78 },
    ];
    for (let i = 0; i < n; i++) {
      const s = spots[i % spots.length];
      spawnEnemy(s.x + rand(-14, 14), s.y + rand(-14, 14));
    }
  }

  function resetState() {
    state.paused = false;
    state.gameOver = false;
    state.score = 0;
    state.lives = 3;
    state.walls = makeWalls();
    state.enemies = [];
    state.bullets = [];
    state.particles = [];
    state.time = 0;
    state.wave = 1;
    state.spawnTimer = 0;
    spawnPlayer();
    seedEnemies(4);
    updateHud();
    btnResume.hidden = false;
    setOverlay(false, "", "");
    btnPause.textContent = "暫停";
    btnPause.setAttribute("aria-pressed", "false");
  }

  function restart() {
    resetState();
  }

  function setPaused(p) {
    if (state.gameOver && p === false) return;
    state.paused = p;
    if (state.gameOver) {
      btnPause.textContent = "重開";
      btnPause.setAttribute("aria-pressed", "true");
      return;
    }
    btnPause.textContent = p ? "繼續" : "暫停";
    btnPause.setAttribute("aria-pressed", p ? "true" : "false");
    if (p) setOverlay(true, "暫停", "按下 P 或點擊「繼續」返回戰場");
    else setOverlay(false, "", "");
  }

  function togglePause() {
    if (state.gameOver) restart();
    else setPaused(!state.paused);
  }

  function isFullscreen() {
    return !!document.fullscreenElement;
  }

  function refreshFullscreenUi() {
    const root = document.querySelector(".app");
    if (!root) return;
    if (isFullscreen()) {
      root.classList.add("is-fullscreen");
      btnFullscreen.textContent = "退出全螢幕";
    } else {
      root.classList.remove("is-fullscreen");
      btnFullscreen.textContent = "全螢幕";
    }
  }

  async function toggleFullscreen() {
    try {
      if (!isFullscreen()) {
        const root = document.querySelector(".app");
        if (root && root.requestFullscreen) {
          await root.requestFullscreen();
        }
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore
    } finally {
      refreshFullscreenUi();
    }
  }

  function updateHud() {
    elScore.textContent = String(state.score);
    elLives.textContent = String(state.lives);
    elEnemies.textContent = String(state.enemies.length);
  }

  function addExplosion(x, y, color) {
    const count = 28 + Math.floor(Math.random() * 14);
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const s = rand(40, 240);
      state.particles.push(
        Particle({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          life: rand(0.35, 0.75),
          size: rand(1.5, 3.5),
          color,
        }),
      );
    }
    if (state.particles.length > CONFIG.particles.max) {
      state.particles.splice(0, state.particles.length - CONFIG.particles.max);
    }
  }

  function fireFromTank(tank) {
    const isPlayer = tank.kind === "player";
    const cfg = isPlayer ? CONFIG.player : CONFIG.enemy;
    if (tank.fireCd > 0) return;
    tank.fireCd = cfg.fireCooldown;

    const muzzle = cfg.bodyLen + 8;
    const bx = tank.x + Math.cos(tank.angle) * muzzle;
    const by = tank.y + Math.sin(tank.angle) * muzzle;
    const bs = cfg.bulletSpeed;
    const vx = Math.cos(tank.angle) * bs;
    const vy = Math.sin(tank.angle) * bs;

    state.bullets.push(
      Bullet({
        from: tank.kind,
        x: bx,
        y: by,
        vx,
        vy,
        life: cfg.bulletLife,
      }),
    );
  }

  function canSeePlayer(enemy) {
    if (!state.player) return false;
    const p = state.player;
    const d2p = dist2(enemy.x, enemy.y, p.x, p.y);
    const max = CONFIG.enemy.sightRange;
    if (d2p > max * max) return false;
    for (const w of state.walls) {
      if (lineIntersectsRect(enemy.x, enemy.y, p.x, p.y, w)) return false;
    }
    return true;
  }

  function stepTankMovement(tank, dt) {
    const cfg = tank.kind === "player" ? CONFIG.player : CONFIG.enemy;

    // turning
    tank.angle = wrapAngle(tank.angle + tank.turnVel * cfg.turnSpeed * dt);

    // forward/backward
    const targetVel = tank.vel * cfg.speed;
    const vx = Math.cos(tank.angle) * targetVel;
    const vy = Math.sin(tank.angle) * targetVel;

    let nx = tank.x + vx * dt;
    let ny = tank.y + vy * dt;

    // world bounds
    const cl = clampToWorld(nx, ny, tank.r);
    nx = cl.x;
    ny = cl.y;

    // walls push-out
    for (const w of state.walls) {
      const res = resolveCircleVsRect(nx, ny, tank.r, w);
      if (res.hit) {
        nx = res.x;
        ny = res.y;
      }
    }

    tank.x = nx;
    tank.y = ny;
  }

  function stepPlayer(dt) {
    const p = state.player;
    if (!p) return;

    const left = keys.has("left");
    const right = keys.has("right");
    const up = keys.has("up");
    const down = keys.has("down");

    // 方向鍵直接決定朝向與移動方向（不再是旋轉）
    let moving = false;
    if (up && !down) {
      p.angle = -Math.PI / 2;
      moving = true;
    } else if (down && !up) {
      p.angle = Math.PI / 2;
      moving = true;
    } else if (left && !right) {
      p.angle = Math.PI;
      moving = true;
    } else if (right && !left) {
      p.angle = 0;
      moving = true;
    }

    p.turnVel = 0;
    p.vel = moving ? 1 : 0;

    if (keys.has("fire")) fireFromTank(p);

    stepTankMovement(p, dt);

    if (p.invuln > 0) p.invuln -= dt;
    if (p.fireCd > 0) p.fireCd -= dt;
  }

  function stepEnemyAI(enemy, dt) {
    const ai = enemy.ai;
    if (!ai) return;

    const see = canSeePlayer(enemy);
    if (see && state.player) {
      const p = state.player;
      const want = angleTo(enemy.x, enemy.y, p.x, p.y) + rand(-CONFIG.enemy.aimJitter, CONFIG.enemy.aimJitter);
      ai.targetAngle = want;
      ai.wantsFire = true;
      enemy.vel = 0.65;
    } else {
      ai.wantsFire = false;
      ai.changeIn -= dt;
      if (ai.changeIn <= 0) {
        ai.changeIn = rand(...CONFIG.enemy.wanderChange);
        ai.targetAngle = rand(-Math.PI, Math.PI);
        enemy.vel = rand(0.35, 0.95);
      }
    }

    const diff = wrapAngle(ai.targetAngle - enemy.angle);
    const turn = clamp(diff / 0.45, -1, 1);
    enemy.turnVel = turn;
  }

  function stepEnemies(dt) {
    for (const e of state.enemies) {
      stepEnemyAI(e, dt);
      stepTankMovement(e, dt);
      if (e.fireCd > 0) e.fireCd -= dt;
      if (e.invuln > 0) e.invuln -= dt;
      if (e.ai?.wantsFire) fireFromTank(e);
    }
  }

  function damagePlayer() {
    const p = state.player;
    if (!p) return;
    if (p.invuln > 0) return;
    state.lives -= 1;
    updateHud();
    addExplosion(p.x, p.y, COLORS.player2);
    if (state.lives <= 0) {
      state.gameOver = true;
      btnResume.hidden = true;
      setPaused(true);
      setOverlay(true, "遊戲結束", "按 R 重新開始，或點擊「重開」");
      return;
    }
    // respawn
    spawnPlayer();
  }

  function killEnemy(enemyIdx) {
    const e = state.enemies[enemyIdx];
    if (!e) return;
    addExplosion(e.x, e.y, COLORS.enemy2);
    state.enemies.splice(enemyIdx, 1);
    state.score += 100;
    updateHud();
  }

  function stepBullets(dt) {
    const bnds = WORLD.bounds;
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      let dead = b.life <= 0;

      // bounds
      if (b.x < bnds.x || b.x > bnds.x + bnds.w || b.y < bnds.y || b.y > bnds.y + bnds.h) dead = true;

      // walls
      if (!dead) {
        for (const w of state.walls) {
          if (circleRectOverlap(b.x, b.y, b.r, w.x, w.y, w.w, w.h)) {
            dead = true;
            addExplosion(b.x, b.y, "rgba(255,255,255,0.18)");
            break;
          }
        }
      }

      // tanks
      if (!dead) {
        if (b.from === "enemy" && state.player) {
          const p = state.player;
          if (p.invuln <= 0 && dist2(b.x, b.y, p.x, p.y) <= (b.r + p.r) * (b.r + p.r)) {
            dead = true;
            damagePlayer();
          }
        } else if (b.from === "player") {
          for (let ei = state.enemies.length - 1; ei >= 0; ei--) {
            const e = state.enemies[ei];
            if (dist2(b.x, b.y, e.x, e.y) <= (b.r + e.r) * (b.r + e.r)) {
              dead = true;
              killEnemy(ei);
              break;
            }
          }
        }
      }

      if (dead) state.bullets.splice(i, 1);
    }
  }

  function stepParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.04, dt); // strong drag but frame rate independent
      p.vy *= Math.pow(0.04, dt);
      if (p.life <= 0) state.particles.splice(i, 1);
    }
  }

  function maybeSpawnWave(dt) {
    if (state.enemies.length > 0) return;
    state.spawnTimer += dt;
    if (state.spawnTimer < 1.0) return;
    state.spawnTimer = 0;
    state.wave += 1;
    const count = clamp(3 + state.wave, 4, 10);
    seedEnemies(count);
    updateHud();
    addExplosion(W / 2, H / 2, "rgba(124,92,255,0.18)");
  }

  function drawBackground() {
    ctx.clearRect(0, 0, W, H);

    // subtle grid
    ctx.save();
    ctx.fillStyle = COLORS.bg1;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    const step = 30;
    ctx.beginPath();
    for (let x = WORLD.bounds.x; x <= WORLD.bounds.x + WORLD.bounds.w; x += step) {
      ctx.moveTo(x, WORLD.bounds.y);
      ctx.lineTo(x, WORLD.bounds.y + WORLD.bounds.h);
    }
    for (let y = WORLD.bounds.y; y <= WORLD.bounds.y + WORLD.bounds.h; y += step) {
      ctx.moveTo(WORLD.bounds.x, y);
      ctx.lineTo(WORLD.bounds.x + WORLD.bounds.w, y);
    }
    ctx.stroke();

    // world border
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    ctx.strokeRect(WORLD.bounds.x, WORLD.bounds.y, WORLD.bounds.w, WORLD.bounds.h);
    ctx.restore();
  }

  function drawWalls() {
    ctx.save();
    for (const w of state.walls) {
      ctx.fillStyle = COLORS.wall;
      ctx.strokeStyle = COLORS.wallEdge;
      ctx.lineWidth = 1;
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeRect(w.x + 0.5, w.y + 0.5, w.w - 1, w.h - 1);
    }
    ctx.restore();
  }

  function drawTank(t) {
    const isPlayer = t.kind === "player";
    const base = isPlayer ? COLORS.player : COLORS.enemy;
    const glow = isPlayer ? COLORS.player2 : COLORS.enemy2;
    const cfg = isPlayer ? CONFIG.player : CONFIG.enemy;

    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.rotate(t.angle);

    // shadow/glow
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, t.r + 6, 0, TAU);
    ctx.fill();

    // body
    ctx.fillStyle = base;
    const bodyW = t.r * 1.65;
    const bodyH = t.r * 1.15;
    roundRect(ctx, -bodyW / 2, -bodyH / 2, bodyW, bodyH, 8);
    ctx.fill();

    // turret
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    roundRect(ctx, -9, -9, 18, 18, 6);
    ctx.fill();

    // barrel
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    const barrelLen = cfg.bodyLen + 10;
    roundRect(ctx, 0, -3, barrelLen, 6, 3);
    ctx.fill();

    // invuln shimmer
    if (isPlayer && t.invuln > 0) {
      ctx.globalAlpha = 0.55 + 0.25 * Math.sin(state.time * 18);
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, t.r + 7, 0, TAU);
      ctx.stroke();
    }

    ctx.restore();
  }

  function roundRect(ctx2, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx2.beginPath();
    ctx2.moveTo(x + rr, y);
    ctx2.arcTo(x + w, y, x + w, y + h, rr);
    ctx2.arcTo(x + w, y + h, x, y + h, rr);
    ctx2.arcTo(x, y + h, x, y, rr);
    ctx2.arcTo(x, y, x + w, y, rr);
    ctx2.closePath();
  }

  function drawBullets() {
    ctx.save();
    for (const b of state.bullets) {
      ctx.fillStyle = b.from === "player" ? COLORS.bulletPlayer : COLORS.bulletEnemy;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    for (const p of state.particles) {
      const t = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = t;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawMinimap() {
    const x = W - 160;
    const y = 28;
    const w = 120;
    const h = 80;
    const b = WORLD.bounds;
    const sx = w / b.w;
    const sy = h / b.h;

    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 10);
    ctx.stroke();

    // walls
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    for (const wa of state.walls) {
      ctx.fillRect(x + (wa.x - b.x) * sx, y + (wa.y - b.y) * sy, wa.w * sx, wa.h * sy);
    }

    // player/enemies
    if (state.player) {
      ctx.fillStyle = COLORS.player;
      ctx.fillRect(x + (state.player.x - b.x) * sx - 2, y + (state.player.y - b.y) * sy - 2, 4, 4);
    }
    ctx.fillStyle = COLORS.enemy;
    for (const e of state.enemies) {
      ctx.fillRect(x + (e.x - b.x) * sx - 2, y + (e.y - b.y) * sy - 2, 4, 4);
    }

    ctx.restore();
  }

  function drawWaveBanner() {
    ctx.save();
    ctx.fillStyle = COLORS.muted;
    ctx.font = "12px ui-sans-serif, system-ui, -apple-system, Segoe UI";
    ctx.textAlign = "left";
    ctx.fillText(`Wave ${state.wave}`, WORLD.bounds.x + 10, WORLD.bounds.y + 20);
    ctx.restore();
  }

  function step(dt) {
    state.time += dt;

    if (!state.paused && !state.gameOver) {
      stepPlayer(dt);
      stepEnemies(dt);
      stepBullets(dt);
      stepParticles(dt);
      maybeSpawnWave(dt);
    } else {
      // keep particles very subtle even when paused
      stepParticles(dt * 0.2);
    }

    // render
    drawBackground();
    drawWalls();
    if (state.player) drawTank(state.player);
    for (const e of state.enemies) drawTank(e);
    drawBullets();
    drawParticles();
    drawMinimap();
    drawWaveBanner();
  }

  let last = performance.now();
  function loop(now) {
    const dt = clamp((now - last) / 1000, 0, 0.033);
    last = now;
    step(dt);
    requestAnimationFrame(loop);
  }

  resetState();
  refreshFullscreenUi();
  requestAnimationFrame(loop);
})();

