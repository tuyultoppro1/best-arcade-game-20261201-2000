// game.js — VOIDSTORM core: state machine, waves, movement, firing,
// collisions, combo scoring, power-ups and the deterministic ?shot=
// demo states used for screenshots.

import { makeRng } from './rng.js';
import { AudioEngine } from './audio.js';
import {
  ENEMY_DEFS, POWERUP_DEFS,
  makePlayer, makeEnemy, makeBullet, makeParticle, makePowerUp, makeStars,
} from './entities.js';
import * as render from './render.js';

export const WIDTH = 1280;
export const HEIGHT = 800;
const TAU = Math.PI * 2;
const COMBO_WINDOW = 2.5;

function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
function dist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.audio = new AudioEngine();
    this.rng = Math; // gameplay RNG; shot modes swap in a seeded one
    this.state = 'title'; // title | playing | paused | gameover
    this.time = 0;
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.comboWindow = COMBO_WINDOW;
    this.lives = 3;
    this.wave = 1;
    this.highScore = 0;
    try {
      this.highScore = Number(localStorage.getItem('voidstorm-highscore') || 0) || 0;
    } catch { this.highScore = 0; }
    this.player = makePlayer(WIDTH / 2, HEIGHT - 140);
    this.bullets = [];
    this.enemyBullets = [];
    this.enemies = [];
    this.particles = [];
    this.powerups = [];
    this.stars = makeStars(140, WIDTH, HEIGHT, makeRng(1337));
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.waveBreakTimer = 0;
    this.bannerTimer = 0;
    this.toastTimer = 0;
    this.toastText = '';
    this.shake = 0;
    this.keys = new Set();
    this.mouse = { x: WIDTH / 2, y: HEIGHT / 2 - 200, down: false };
    this.frozen = false; // shot modes: render a fixed frame, never update
    this.demo = null;
  }

  // ---------- lifecycle ----------

  startGame() {
    this.audio.ensure();
    this.audio.startMusic();
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.lives = 3;
    this.wave = 0;
    this.bullets = [];
    this.enemyBullets = [];
    this.enemies = [];
    this.particles = [];
    this.powerups = [];
    this.player = makePlayer(WIDTH / 2, HEIGHT - 140);
    this.state = 'playing';
    this.nextWave();
  }

  nextWave() {
    this.wave += 1;
    this.spawnQueue = this.buildWave(this.wave);
    this.spawnTimer = 0.6;
    this.bannerTimer = 1.8;
    this.audio.waveStart();
  }

  buildWave(n) {
    const q = [];
    const count = 6 + n * 3;
    const kinds = ['chaser', 'weaver'];
    if (n >= 2) kinds.push('splitter');
    if (n >= 3) kinds.push('tank');
    for (let i = 0; i < count; i++) {
      let kind;
      if (i % 7 === 6 && n >= 3) kind = 'tank';
      else if (i % 5 === 4 && n >= 2) kind = 'splitter';
      else kind = kinds[Math.floor(Math.random() * 2)];
      q.push(kind);
    }
    return q;
  }

  gameOver() {
    this.state = 'gameover';
    this.audio.stopMusic();
    this.audio.gameOver();
    this.explode(this.player.x, this.player.y, '#00f0ff', 90, 320);
    this.shake = 18;
    if (this.score > this.highScore) {
      this.highScore = Math.floor(this.score);
      try { localStorage.setItem('voidstorm-highscore', String(this.highScore)); } catch { /* ignore */ }
    }
  }

  // ---------- input ----------

  keyDown(code) {
    if (code === 'KeyM') { this.audio.ensure(); this.audio.toggleMute(); return; }
    if (this.state === 'title' && (code === 'Enter' || code === 'Space')) { this.startGame(); return; }
    if (this.state === 'gameover' && (code === 'KeyR' || code === 'Enter' || code === 'Space')) { this.startGame(); return; }
    if (this.state === 'playing' && code === 'KeyP') { this.state = 'paused'; return; }
    if (this.state === 'paused' && code === 'KeyP') { this.state = 'playing'; return; }
    this.keys.add(code);
  }

  keyUp(code) { this.keys.delete(code); }

  setMouse(x, y, down) {
    this.mouse.x = x;
    this.mouse.y = y;
    if (down !== undefined) this.mouse.down = down;
  }

  click() {
    this.audio.ensure();
    if (this.state === 'title') { this.startGame(); return; }
    if (this.state === 'gameover') { this.startGame(); return; }
    if (this.state === 'paused') { this.state = 'playing'; }
  }

  // ---------- update ----------

  update(dt) {
    this.time += dt;
    // Starfield drift (always alive, even on title).
    for (const s of this.stars) {
      s.y += s.z * 14 * dt;
      if (s.y > HEIGHT) { s.y = -2; s.x = Math.random() * WIDTH; }
    }
    this.updateParticles(dt);
    if (this.state !== 'playing') return;

    if (this.bannerTimer > 0) this.bannerTimer -= dt;
    if (this.toastTimer > 0) this.toastTimer -= dt;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 30);

    this.updatePlayer(dt);
    this.updateSpawning(dt);
    this.updateEnemies(dt);
    this.updateBullets(dt);
    this.updatePowerUps(dt);
    this.collide();

    if (this.spawnQueue.length === 0 && this.enemies.length === 0 && this.player.alive) {
      this.waveBreakTimer -= dt;
      if (this.waveBreakTimer <= 0) {
        const bonus = 100 * this.wave;
        this.score += bonus;
        this.toastText = `WAVE ${this.wave} CLEAR  +${bonus}`;
        this.toastTimer = 1.6;
        this.waveBreakTimer = 2.2;
        this.nextWave();
      }
    } else {
      this.waveBreakTimer = 2.2;
    }
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.98;
      p.vy *= 0.98;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  updatePlayer(dt) {
    const p = this.player;
    if (!p.alive) return;
    let ax = 0;
    let ay = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ax -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ax += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ay -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ay += 1;
    const len = Math.hypot(ax, ay) || 1;
    const ACCEL = 2600;
    const MAXV = 430;
    p.vx += (ax / len) * ACCEL * dt;
    p.vy += (ay / len) * ACCEL * dt;
    p.vx *= Math.pow(0.12, dt);
    p.vy *= Math.pow(0.12, dt);
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > MAXV) { p.vx = (p.vx / sp) * MAXV; p.vy = (p.vy / sp) * MAXV; }
    p.x = clamp(p.x + p.vx * dt, 24, WIDTH - 24);
    p.y = clamp(p.y + p.vy * dt, 24, HEIGHT - 24);
    p.thrust = Math.hypot(ax, ay) > 0 ? 1 : 0;
    p.angle = Math.atan2(this.mouse.y - p.y, this.mouse.x - p.x);
    if (p.invuln > 0) p.invuln -= dt;
    if (p.spreadTimer > 0) p.spreadTimer -= dt;
    if (p.rapidTimer > 0) p.rapidTimer -= dt;

    // Fire.
    p.fireCooldown -= dt;
    const firing = this.mouse.down || this.keys.has('Space');
    if (firing && p.fireCooldown <= 0) {
      const rate = p.rapidTimer > 0 ? 0.085 : 0.16;
      p.fireCooldown = rate;
      const base = p.angle;
      const spread = p.spreadTimer > 0;
      const angles = spread ? [base - 0.16, base, base + 0.16] : [base];
      for (const a of angles) {
        this.bullets.push(makeBullet(
          p.x + Math.cos(a) * 20, p.y + Math.sin(a) * 20, a, 720, true,
        ));
      }
      this.audio.shoot();
      this.particles.push(...makeParticle(
        p.x + Math.cos(base) * 22, p.y + Math.sin(base) * 22, '#ffe600', 2, 120, 0.15,
      ));
    }
  }

  updateSpawning(dt) {
    if (this.spawnQueue.length === 0) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = Math.max(0.25, 0.9 - this.wave * 0.05);
    const kind = this.spawnQueue.shift();
    const edge = Math.floor(Math.random() * 4);
    let x;
    let y;
    if (edge === 0) { x = Math.random() * WIDTH; y = -30; }
    else if (edge === 1) { x = Math.random() * WIDTH; y = HEIGHT + 30; }
    else if (edge === 2) { x = -30; y = Math.random() * HEIGHT; }
    else { x = WIDTH + 30; y = Math.random() * HEIGHT; }
    this.enemies.push(makeEnemy(kind, x, y));
  }

  updateEnemies(dt) {
    const p = this.player;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.age += dt;
      if (e.flash > 0) e.flash -= dt;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      if (e.kind === 'chaser') {
        e.vx += (dx / d) * 420 * dt;
        e.vy += (dy / d) * 420 * dt;
        const s = Math.hypot(e.vx, e.vy);
        const max = e.speed;
        if (s > max) { e.vx = (e.vx / s) * max; e.vy = (e.vy / s) * max; }
      } else if (e.kind === 'weaver') {
        const nx = -dy / d;
        const ny = dx / d;
        const wob = Math.sin(e.age * 4 + e.phase) * 260;
        e.vx = (dx / d) * e.speed * 0.55 + nx * wob;
        e.vy = (dy / d) * e.speed * 0.55 + ny * wob;
      } else if (e.kind === 'tank') {
        e.vx = (dx / d) * e.speed;
        e.vy = (dy / d) * e.speed;
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0 && d < 560 && p.alive) {
          e.fireCooldown = 2.4;
          const a = Math.atan2(dy, dx);
          this.enemyBullets.push(makeBullet(e.x, e.y, a, 240, false));
          this.audio.enemyShoot();
        }
      } else if (e.kind === 'splitter' || e.kind === 'shard') {
        e.vx += (dx / d) * 300 * dt;
        e.vy += (dy / d) * 300 * dt;
        const s = Math.hypot(e.vx, e.vy);
        const max = e.speed;
        if (s > max) { e.vx = (e.vx / s) * max; e.vy = (e.vy / s) * max; }
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      // Keep enemies inside the arena once they have entered it.
      if (e.x < -60 || e.x > WIDTH + 60 || e.y < -60 || e.y > HEIGHT + 60) {
        e.x = clamp(e.x, 30, WIDTH - 30);
        e.y = clamp(e.y, 30, HEIGHT - 30);
      }
    }
  }

  updateBullets(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -20 || b.x > WIDTH + 20 || b.y < -20 || b.y > HEIGHT + 20) {
        this.bullets.splice(i, 1);
      }
    }
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const b = this.enemyBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -20 || b.x > WIDTH + 20 || b.y < -20 || b.y > HEIGHT + 20) {
        this.enemyBullets.splice(i, 1);
      }
    }
  }

  updatePowerUps(dt) {
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const pu = this.powerups[i];
      pu.age += dt;
      pu.y += pu.vy * dt;
      if (pu.y > HEIGHT + 30) this.powerups.splice(i, 1);
    }
  }

  collide() {
    const p = this.player;
    // Player bullets vs enemies.
    for (let bi = this.bullets.length - 1; bi >= 0; bi--) {
      const b = this.bullets[bi];
      let hit = false;
      for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
        const e = this.enemies[ei];
        const rr = b.radius + e.radius;
        if (dist2(b, e) < rr * rr) {
          hit = true;
          e.hp -= 1;
          e.flash = 0.08;
          this.particles.push(...makeParticle(b.x, b.y, e.color, 5, 160, 0.3));
          if (e.hp <= 0) this.killEnemy(ei);
          break;
        }
      }
      if (hit) this.bullets.splice(bi, 1);
    }
    if (!p.alive) return;
    // Enemies vs player.
    for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
      const e = this.enemies[ei];
      const rr = p.radius + e.radius - 4;
      if (dist2(p, e) < rr * rr) {
        this.killEnemy(ei);
        this.damagePlayer();
        break;
      }
    }
    if (!p.alive) return;
    // Enemy bullets vs player.
    for (let bi = this.enemyBullets.length - 1; bi >= 0; bi--) {
      const b = this.enemyBullets[bi];
      const rr = p.radius + b.radius - 2;
      if (dist2(p, b) < rr * rr) {
        this.enemyBullets.splice(bi, 1);
        this.damagePlayer();
        break;
      }
    }
    // Power-ups vs player.
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const pu = this.powerups[i];
      const rr = p.radius + pu.radius;
      if (dist2(p, pu) < rr * rr) {
        this.powerups.splice(i, 1);
        this.applyPowerUp(pu.type);
      }
    }
  }

  killEnemy(index) {
    const e = this.enemies[index];
    this.enemies.splice(index, 1);
    this.kills += 1;
    this.combo += 1;
    this.comboTimer = this.comboWindow;
    const mult = Math.min(this.combo, 8);
    const gained = e.score * mult;
    this.score += gained;
    if (this.combo > 1 && this.combo % 5 === 0) this.audio.comboUp(this.combo);
    this.explode(e.x, e.y, e.color, e.kind === 'tank' ? 46 : 22, e.kind === 'tank' ? 300 : 220);
    this.audio.explosion(e.kind === 'tank');
    if (e.kind === 'tank') this.shake = Math.max(this.shake, 8);
    // Splitters burst into shards.
    if (e.kind === 'splitter') {
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU + Math.random();
        const shard = makeEnemy('shard', e.x + Math.cos(a) * 18, e.y + Math.sin(a) * 18);
        shard.vx = Math.cos(a) * 240;
        shard.vy = Math.sin(a) * 240;
        this.enemies.push(shard);
      }
    }
    // Power-up drop.
    if (Math.random() < 0.12) {
      const roll = Math.random();
      const type = roll < 0.04 ? 'life'
        : roll < 0.36 ? 'spread'
        : roll < 0.68 ? 'rapid'
        : 'shield';
      this.powerups.push(makePowerUp(e.x, e.y, type));
    }
  }

  applyPowerUp(type) {
    const p = this.player;
    if (type === 'spread') p.spreadTimer = 12;
    else if (type === 'rapid') p.rapidTimer = 12;
    else if (type === 'shield') p.shield = true;
    else if (type === 'life') this.lives = Math.min(5, this.lives + 1);
    this.toastText = `POWER-UP: ${POWERUP_DEFS[type].name}`;
    this.toastTimer = 1.4;
    this.audio.powerup();
    this.particles.push(...makeParticle(p.x, p.y, POWERUP_DEFS[type].color, 24, 200, 0.5));
  }

  damagePlayer() {
    const p = this.player;
    if (p.invuln > 0 || !p.alive) return;
    if (p.shield) {
      p.shield = false;
      p.invuln = 1.2;
      this.audio.playerHit();
      this.explode(p.x, p.y, '#39ff6a', 30, 260);
      this.toastText = 'SHIELD DOWN!';
      this.toastTimer = 1.2;
      return;
    }
    this.lives -= 1;
    this.combo = 0;
    this.comboTimer = 0;
    p.invuln = 2;
    this.shake = 14;
    this.audio.playerHit();
    this.explode(p.x, p.y, '#00f0ff', 50, 300);
    if (this.lives <= 0) {
      p.alive = false;
      this.gameOver();
    }
  }

  explode(x, y, color, count, speed) {
    this.particles.push(...makeParticle(x, y, color, count, speed, 0.7));
    this.particles.push(...makeParticle(x, y, '#ffffff', Math.floor(count / 3), speed * 0.6, 0.4));
  }

  // ---------- render ----------

  render() {
    const ctx = this.ctx;
    ctx.save();
    if (this.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }
    render.drawBackground(ctx, this.stars, this.time, WIDTH, HEIGHT);
    render.drawPowerUps(ctx, this.powerups, this.time);
    for (const e of this.enemies) render.drawEnemy(ctx, e, this.time);
    render.drawBullets(ctx, this.bullets);
    render.drawBullets(ctx, this.enemyBullets);
    render.drawPlayer(ctx, this.player, this.time);
    render.drawParticles(ctx, this.particles);
    ctx.restore();
    if (this.state === 'title') {
      render.drawHud(ctx, this, WIDTH);
      render.drawTitle(ctx, this, WIDTH, HEIGHT);
    } else if (this.state === 'paused') {
      render.drawHud(ctx, this, WIDTH);
      render.drawPaused(ctx, WIDTH, HEIGHT);
    } else if (this.state === 'gameover') {
      render.drawHud(ctx, this, WIDTH);
      render.drawGameOver(ctx, this, WIDTH, HEIGHT);
    } else {
      render.drawHud(ctx, this, WIDTH);
    }
  }

  // ---------- deterministic ?shot= demo states ----------

  buildShot(kind) {
    this.demo = kind;
    this.frozen = true;
    const rng = makeRng(kind === 'title' ? 11 : kind === 'action' ? 22 : kind === 'action2' ? 33 : 44);
    this.stars = makeStars(140, WIDTH, HEIGHT, rng);
    this.time = 2.4;
    if (kind === 'title') {
      this.state = 'title';
      this.score = 0;
      this.lives = 3;
      this.wave = 1;
      this.highScore = 8430;
      this.player = makePlayer(WIDTH / 2, HEIGHT - 200);
      this.player.angle = -Math.PI / 2;
      for (let i = 0; i < 6; i++) {
        const kinds = ['chaser', 'weaver', 'splitter', 'tank'];
        const e = makeEnemy(kinds[i % kinds.length], 180 + i * 180, 130 + (i % 2) * 60, rng);
        e.age = rng.range(0, 6);
        this.enemies.push(e);
      }
      this.render();
      return;
    }
    if (kind === 'gameover') {
      this.state = 'gameover';
      this.score = 8430;
      this.lives = 0;
      this.wave = 7;
      this.kills = 132;
      this.highScore = 8430;
      this.player.alive = false;
      this.player.x = WIDTH / 2;
      this.player.y = HEIGHT / 2 + 60;
      this.explode(this.player.x, this.player.y, '#00f0ff', 70, 320);
      for (let i = 0; i < 5; i++) {
        this.enemies.push(makeEnemy(rng.pick(['chaser', 'weaver', 'splitter']), rng.range(120, WIDTH - 120), rng.range(120, 420), rng));
      }
      this.render();
      return;
    }
    // action / action2: live combat tableaus, simulated forward with the
    // seeded RNG so the render is identical on every load.
    this.state = 'playing';
    this.wave = kind === 'action' ? 2 : 5;
    this.score = kind === 'action' ? 1250 : 4820;
    this.kills = kind === 'action' ? 18 : 64;
    this.combo = kind === 'action' ? 3 : 6;
    this.comboTimer = 1.8;
    this.lives = kind === 'action' ? 3 : 2;
    this.highScore = 8430;
    this.player = makePlayer(WIDTH / 2 - 140, HEIGHT / 2 + 80);
    this.mouse = { x: WIDTH / 2 + 260, y: HEIGHT / 2 - 140, down: true };
    this.player.angle = Math.atan2(this.mouse.y - this.player.y, this.mouse.x - this.player.x);
    const nEnemies = kind === 'action' ? 9 : 16;
    const kinds = ['chaser', 'weaver', 'splitter', 'tank', 'shard'];
    for (let i = 0; i < nEnemies; i++) {
      const k = kinds[Math.floor(rng.next() * (kind === 'action' ? 3 : kinds.length))];
      let ex;
      let ey;
      if (kind === 'action') {
        // Cluster toward the firing line (player -> mouse) so the burst
        // of fire actually hits things and explosions show on screen.
        if (i < 3) {
          ex = 640 + i * 120;
          ey = 415 - i * 62;
        } else {
          ex = rng.range(120, WIDTH - 120);
          ey = rng.range(110, HEIGHT - 260);
        }
      } else {
        ex = rng.range(120, WIDTH - 120);
        ey = rng.range(110, HEIGHT - 260);
      }
      const e = makeEnemy(k, ex, ey, rng);
      e.age = rng.range(0, 4);
      this.enemies.push(e);
    }
    if (kind === 'action2') {
      this.powerups.push(makePowerUp(WIDTH / 2 + 90, HEIGHT / 2 + 170, 'spread'));
      this.player.spreadTimer = 8;
    }
    // Simulate a short burst of combat so bullets and explosions exist.
    const savedRandom = Math.random;
    Math.random = () => rng.next();
    try {
      for (let step = 0; step < 75; step++) this.update(1 / 60);
    } finally {
      Math.random = savedRandom;
    }
    // Re-assert the tableau numbers (simulation may have scored, and the
    // player may have taken a hit — the demo frame always shows the ship).
    this.score = kind === 'action' ? 1250 : 4820;
    this.lives = kind === 'action' ? 3 : 2;
    this.player.invuln = 0;
    this.combo = kind === 'action' ? 3 : 6;
    this.comboTimer = 1.8;
    this.bannerTimer = 0;
    this.toastTimer = 0;
    this.time = 2.4;
    this.render();
  }
}
