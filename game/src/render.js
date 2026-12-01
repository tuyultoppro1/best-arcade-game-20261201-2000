// render.js — every canvas draw call lives here. The game state is
// passed in; nothing here mutates it except the shake offset math.

import { POWERUP_DEFS } from './entities.js';

const TAU = Math.PI * 2;

function neon(ctx, color, blur) {
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
}

function drawShipShape(ctx, x, y, angle, size, color, glow) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  neon(ctx, color, glow);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.8, size * 0.7);
  ctx.lineTo(-size * 0.4, 0);
  ctx.lineTo(-size * 0.8, -size * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(size * 0.25, 0, size * 0.18, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawBackground(ctx, stars, time, width, height) {
  const grad = ctx.createRadialGradient(
    width / 2, height / 2, 100, width / 2, height / 2, Math.max(width, height) * 0.7,
  );
  grad.addColorStop(0, '#0b0b26');
  grad.addColorStop(0.6, '#070716');
  grad.addColorStop(1, '#030309');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Nebula blobs.
  ctx.save();
  ctx.globalAlpha = 0.10;
  const blobs = [
    [width * 0.22, height * 0.28, 260, '#ff2bd6'],
    [width * 0.78, height * 0.62, 300, '#00f0ff'],
    [width * 0.55, height * 0.12, 200, '#7a2bff'],
  ];
  for (const [bx, by, br, bc] of blobs) {
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    g.addColorStop(0, bc);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Parallax starfield.
  for (const s of stars) {
    const tw = 0.55 + 0.45 * Math.sin(time * 2 + s.twinkle);
    ctx.globalAlpha = tw * (0.35 + s.z * 0.65);
    ctx.fillStyle = s.z > 0.7 ? '#ffffff' : '#9fd8ff';
    ctx.fillRect(s.x, s.y, s.size, s.size);
  }
  ctx.globalAlpha = 1;

  // Arena border.
  ctx.save();
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
  ctx.lineWidth = 2;
  neon(ctx, '#00f0ff', 12);
  ctx.strokeRect(6, 6, width - 12, height - 12);
  ctx.restore();
}

export function drawPlayer(ctx, p, time) {
  if (!p.alive) return;
  if (p.invuln > 0 && Math.floor(time * 16) % 2 === 0) return; // blink while invulnerable
  // Engine flame.
  if (p.thrust > 0.05) {
    const back = p.angle + Math.PI;
    const fx = p.x + Math.cos(back) * 13;
    const fy = p.y + Math.sin(back) * 13;
    const fl = 10 + Math.random() * 10;
    ctx.save();
    neon(ctx, '#ff9a3d', 14);
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.moveTo(fx + Math.cos(back) * fl, fy + Math.sin(back) * fl);
    ctx.lineTo(fx + Math.cos(back + 2.4) * 7, fy + Math.sin(back + 2.4) * 7);
    ctx.lineTo(fx + Math.cos(back - 2.4) * 7, fy + Math.sin(back - 2.4) * 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  drawShipShape(ctx, p.x, p.y, p.angle, 16, '#00f0ff', 18);
  if (p.shield) {
    ctx.save();
    neon(ctx, '#39ff6a', 16);
    ctx.strokeStyle = 'rgba(57, 255, 106, 0.8)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 26 + Math.sin(time * 6) * 2, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawEnemy(ctx, e, time) {
  ctx.save();
  ctx.translate(e.x, e.y);
  if (e.flash > 0) {
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#ffffff';
  } else {
    neon(ctx, e.color, 14);
    ctx.fillStyle = e.color;
  }
  ctx.strokeStyle = e.color;
  ctx.lineWidth = 2;
  const r = e.radius;
  const spin = e.age * (e.kind === 'weaver' ? 2.2 : 0.8);
  ctx.rotate(spin);
  ctx.beginPath();
  if (e.kind === 'chaser') {
    // Dart / arrowhead.
    ctx.moveTo(r, 0);
    ctx.lineTo(-r * 0.7, r * 0.75);
    ctx.lineTo(-r * 0.3, 0);
    ctx.lineTo(-r * 0.7, -r * 0.75);
    ctx.closePath();
    ctx.fill();
  } else if (e.kind === 'weaver') {
    // Four-point star.
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.moveTo(0, 0);
      ctx.lineTo(r * 0.35, r * 0.35);
      ctx.lineTo(r, 0);
      ctx.lineTo(r * 0.35, -r * 0.35);
    }
    ctx.fill();
  } else if (e.kind === 'tank') {
    // Hexagon with armored ring.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.55, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.22, 0, TAU);
    ctx.fill();
  } else if (e.kind === 'splitter') {
    // Double diamond.
    ctx.moveTo(r, 0);
    ctx.lineTo(0, r * 0.8);
    ctx.lineTo(-r, 0);
    ctx.lineTo(0, -r * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, 0);
    ctx.lineTo(r * 0.5, 0);
    ctx.stroke();
  } else {
    // Shard: small triangle.
    ctx.moveTo(r, 0);
    ctx.lineTo(-r, r * 0.8);
    ctx.lineTo(-r, -r * 0.8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Tank HP bar.
  if (e.kind === 'tank' && e.hp < e.maxHp) {
    const w = 56;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(e.x - w / 2, e.y - e.radius - 14, w, 6);
    ctx.fillStyle = '#ff7a18';
    ctx.fillRect(e.x - w / 2, e.y - e.radius - 14, w * (e.hp / e.maxHp), 6);
    ctx.restore();
  }
}

export function drawBullets(ctx, bullets) {
  for (const b of bullets) {
    ctx.save();
    neon(ctx, b.color, 10);
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius * 0.45, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

export function drawParticles(ctx, particles) {
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = a;
    neon(ctx, p.color, 8);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius * (0.5 + a * 0.5), 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

export function drawPowerUps(ctx, powerups, time) {
  for (const pu of powerups) {
    const bob = Math.sin(time * 4 + pu.age) * 3;
    const y = pu.y + bob;
    ctx.save();
    neon(ctx, pu.color, 16);
    ctx.fillStyle = 'rgba(3, 3, 12, 0.85)';
    ctx.strokeStyle = pu.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pu.x, y, pu.radius, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = pu.color;
    ctx.font = 'bold 20px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pu.label, pu.x, y + 1);
    ctx.restore();
  }
}

export function drawHud(ctx, g, width) {
  const pad = 26;
  ctx.save();
  ctx.textBaseline = 'alphabetic';

  // SCORE — big, top center.
  ctx.textAlign = 'center';
  neon(ctx, '#00f0ff', 16);
  ctx.fillStyle = '#e8fbff';
  ctx.font = 'bold 34px "Courier New", monospace';
  ctx.fillText(`SCORE ${String(Math.floor(g.score)).padStart(6, '0')}`, width / 2, 52);
  ctx.shadowBlur = 0;
  if (g.combo > 1) {
    ctx.fillStyle = g.combo >= 5 ? '#ffe600' : '#ff9a3d';
    ctx.font = 'bold 22px "Courier New", monospace';
    ctx.fillText(`COMBO x${g.combo}`, width / 2, 84);
    // Combo timer bar.
    const bw = 140;
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(width / 2 - bw / 2, 92, bw, 5);
    ctx.fillStyle = '#ffe600';
    ctx.fillRect(width / 2 - bw / 2, 92, bw * Math.max(0, g.comboTimer / g.comboWindow), 5);
  }

  // Lives — ship icons, top left corner.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fd8ff';
  ctx.font = 'bold 16px "Courier New", monospace';
  ctx.fillText('LIVES', pad, 40);
  for (let i = 0; i < g.lives; i++) {
    drawShipShape(ctx, pad + 14 + i * 34, 62, -Math.PI / 2, 11, '#00f0ff', 10);
  }

  // Wave — top right corner.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ff2bd6';
  neon(ctx, '#ff2bd6', 12);
  ctx.font = 'bold 28px "Courier New", monospace';
  ctx.fillText(`WAVE ${g.wave}`, width - pad, 48);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#9fd8ff';
  ctx.font = 'bold 16px "Courier New", monospace';
  ctx.fillText(`HI ${String(Math.floor(g.highScore)).padStart(6, '0')}`, width - pad, 74);

  // Active power-up timers, bottom left.
  ctx.textAlign = 'left';
  let py = 800 - 30;
  if (g.player.spreadTimer > 0) {
    ctx.fillStyle = '#ffe600';
    ctx.font = 'bold 15px "Courier New", monospace';
    ctx.fillText(`SPREAD ${Math.ceil(g.player.spreadTimer)}s`, pad, py);
    py -= 22;
  }
  if (g.player.rapidTimer > 0) {
    ctx.fillStyle = '#00f0ff';
    ctx.font = 'bold 15px "Courier New", monospace';
    ctx.fillText(`RAPID ${Math.ceil(g.player.rapidTimer)}s`, pad, py);
    py -= 22;
  }
  if (g.player.shield) {
    ctx.fillStyle = '#39ff6a';
    ctx.font = 'bold 15px "Courier New", monospace';
    ctx.fillText('SHIELD ACTIVE', pad, py);
  }

  // Wave banner.
  if (g.bannerTimer > 0) {
    const a = Math.min(1, g.bannerTimer / 0.4, (1.6 - g.bannerTimer) / 0.4 + 0.6);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, a));
    ctx.textAlign = 'center';
    neon(ctx, '#ffe600', 22);
    ctx.fillStyle = '#fff6bf';
    ctx.font = 'bold 54px "Courier New", monospace';
    ctx.fillText(`WAVE ${g.wave}`, width / 2, 330);
    ctx.font = 'bold 22px "Courier New", monospace';
    ctx.fillStyle = '#9fd8ff';
    ctx.shadowBlur = 0;
    ctx.fillText(g.wave === 1 ? 'SURVIVE THE STORM' : 'HOSTILES INBOUND', width / 2, 372);
    ctx.restore();
  }

  // Wave-clear bonus toast.
  if (g.toastTimer > 0 && g.toastText) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, g.toastTimer);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#39ff6a';
    ctx.font = 'bold 26px "Courier New", monospace';
    ctx.fillText(g.toastText, width / 2, 430);
    ctx.restore();
  }
  ctx.restore();
}

export function drawTitle(ctx, g, width, height) {
  ctx.save();
  ctx.textAlign = 'center';
  const pulse = 1 + Math.sin(g.time * 3) * 0.02;
  ctx.translate(width / 2, 0);
  ctx.scale(pulse, pulse);
  ctx.translate(-width / 2, 0);
  neon(ctx, '#00f0ff', 30);
  ctx.fillStyle = '#e8fbff';
  ctx.font = 'bold 96px "Courier New", monospace';
  ctx.fillText('VOIDSTORM', width / 2, 250);
  ctx.shadowBlur = 0;
  neon(ctx, '#ff2bd6', 18);
  ctx.fillStyle = '#ff2bd6';
  ctx.font = 'bold 30px "Courier New", monospace';
  ctx.fillText('NEON ARENA SURVIVAL', width / 2, 300);
  ctx.restore();

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#cfe9ff';
  ctx.font = '20px "Courier New", monospace';
  ctx.fillText('WASD / ARROWS — fly      MOUSE — aim      HOLD CLICK / SPACE — fire', width / 2, 400);
  ctx.fillText('P — pause      M — mute      Chain kills to raise your COMBO multiplier', width / 2, 434);
  ctx.fillStyle = '#ffe600';
  ctx.font = 'bold 20px "Courier New", monospace';
  ctx.fillText('Grab power-ups:  S spread   R rapid   H shield   + extra life', width / 2, 478);
  if (g.highScore > 0) {
    ctx.fillStyle = '#9fd8ff';
    ctx.font = 'bold 22px "Courier New", monospace';
    ctx.fillText(`HIGH SCORE ${String(Math.floor(g.highScore)).padStart(6, '0')}`, width / 2, 528);
  }
  const blink = Math.floor(g.time * 2) % 2 === 0;
  if (blink) {
    neon(ctx, '#ffffff', 14);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px "Courier New", monospace';
    ctx.fillText('CLICK OR PRESS ENTER TO START', width / 2, 600);
  }
  ctx.restore();
}

export function drawPaused(ctx, width, height) {
  ctx.save();
  ctx.fillStyle = 'rgba(3, 3, 12, 0.6)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  neon(ctx, '#00f0ff', 20);
  ctx.fillStyle = '#e8fbff';
  ctx.font = 'bold 64px "Courier New", monospace';
  ctx.fillText('PAUSED', width / 2, height / 2 - 10);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '20px "Courier New", monospace';
  ctx.fillText('Press P to resume', width / 2, height / 2 + 34);
  ctx.restore();
}

export function drawGameOver(ctx, g, width, height) {
  ctx.save();
  ctx.fillStyle = 'rgba(3, 3, 12, 0.55)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  neon(ctx, '#ff2bd6', 28);
  ctx.fillStyle = '#ff5ce1';
  ctx.font = 'bold 84px "Courier New", monospace';
  ctx.fillText('GAME OVER', width / 2, 300);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#9fd8ff';
  ctx.font = 'bold 24px "Courier New", monospace';
  ctx.fillText('FINAL SCORE', width / 2, 380);
  neon(ctx, '#ffe600', 22);
  ctx.fillStyle = '#ffe600';
  ctx.font = 'bold 72px "Courier New", monospace';
  ctx.fillText(String(Math.floor(g.score)).padStart(6, '0'), width / 2, 460);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#cfe9ff';
  ctx.font = 'bold 24px "Courier New", monospace';
  ctx.fillText(`WAVE REACHED  ${g.wave}      KILLS  ${g.kills}`, width / 2, 516);
  if (g.score >= g.highScore && g.score > 0) {
    ctx.fillStyle = '#39ff6a';
    ctx.font = 'bold 26px "Courier New", monospace';
    ctx.fillText('NEW HIGH SCORE!', width / 2, 560);
  } else {
    ctx.fillStyle = '#9fd8ff';
    ctx.font = 'bold 22px "Courier New", monospace';
    ctx.fillText(`HIGH SCORE  ${String(Math.floor(g.highScore)).padStart(6, '0')}`, width / 2, 560);
  }
  const blink = Math.floor(g.time * 2) % 2 === 0;
  if (blink) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px "Courier New", monospace';
    ctx.fillText('PRESS R OR CLICK TO FLY AGAIN', width / 2, 630);
  }
  ctx.restore();
}

export { POWERUP_DEFS };
