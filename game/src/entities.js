// entities.js — factories and plain data for everything that moves:
// the player ship, enemy kinds, bullets, particles, power-ups and stars.
// No drawing here; render.js owns all canvas work.

export const ENEMY_DEFS = {
  chaser:   { radius: 15, hp: 1, speed: 135, score: 100, color: '#ff2bd6', name: 'CHASER' },
  weaver:   { radius: 14, hp: 1, speed: 170, score: 150, color: '#00f0ff', name: 'WEAVER' },
  tank:     { radius: 32, hp: 6, speed: 55,  score: 300, color: '#ff7a18', name: 'TANK' },
  splitter: { radius: 20, hp: 2, speed: 95,  score: 200, color: '#39ff6a', name: 'SPLITTER' },
  shard:    { radius: 9,  hp: 1, speed: 260, score: 50,  color: '#b6ff39', name: 'SHARD' },
};

export const POWERUP_DEFS = {
  spread: { label: 'S', color: '#ffe600', name: 'SPREAD SHOT' },
  rapid:  { label: 'R', color: '#00f0ff', name: 'RAPID FIRE' },
  shield: { label: 'H', color: '#39ff6a', name: 'SHIELD' },
  life:   { label: '+', color: '#ff2bd6', name: 'EXTRA LIFE' },
};

export function makePlayer(x, y) {
  return {
    x, y, vx: 0, vy: 0, angle: -Math.PI / 2, radius: 14,
    fireCooldown: 0, invuln: 0, thrust: 0,
    spreadTimer: 0, rapidTimer: 0, shield: false,
    alive: true,
  };
}

export function makeEnemy(kind, x, y, rng) {
  const def = ENEMY_DEFS[kind];
  const r = rng || Math;
  const rand = r.next ? () => r.next() : Math.random;
  return {
    kind, x, y, vx: 0, vy: 0,
    radius: def.radius, hp: def.hp, maxHp: def.hp,
    speed: def.speed * (0.9 + rand() * 0.2),
    score: def.score, color: def.color,
    angle: rand() * Math.PI * 2,
    age: rand() * 10,
    phase: rand() * Math.PI * 2,
    fireCooldown: 1.5 + rand() * 1.5,
    flash: 0,
  };
}

export function makeBullet(x, y, angle, speed, friendly) {
  return {
    x, y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    radius: friendly ? 4 : 6,
    friendly,
    life: 1.6,
    color: friendly ? '#ffe600' : '#ff4d6d',
  };
}

export function makeParticle(x, y, color, count, speed, life) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.3 + Math.random() * 0.7);
    out.push({
      x, y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      radius: 1 + Math.random() * 3,
      color,
      life: life * (0.5 + Math.random() * 0.5),
      maxLife: life,
    });
  }
  return out;
}

export function makePowerUp(x, y, type) {
  return {
    x, y, type,
    radius: 16,
    age: 0,
    vy: 55,
    color: POWERUP_DEFS[type].color,
    label: POWERUP_DEFS[type].label,
  };
}

export function makeStars(count, width, height, rng) {
  const stars = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: rng.range(0, width),
      y: rng.range(0, height),
      z: rng.pick([0.25, 0.5, 1]),
      size: rng.range(0.6, 2.2),
      twinkle: rng.range(0, Math.PI * 2),
    });
  }
  return stars;
}
