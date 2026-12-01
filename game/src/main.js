// main.js — VOIDSTORM entry point: canvas setup, keyboard/mouse input,
// the requestAnimationFrame loop, and the deterministic ?shot= modes
// used for the entry's screenshots.

import { Game, WIDTH, HEIGHT } from './game.js';

const canvas = document.getElementById('game');
const game = new Game(canvas);

// Exposed for automated play-testing (reads state, drives nothing).
window.__voidstorm = game;

function toCanvasCoords(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * WIDTH,
    y: ((clientY - rect.top) / rect.height) * HEIGHT,
  };
}

window.addEventListener('keydown', (ev) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ev.code)) {
    ev.preventDefault();
  }
  game.keyDown(ev.code);
});
window.addEventListener('keyup', (ev) => game.keyUp(ev.code));

canvas.addEventListener('mousemove', (ev) => {
  const p = toCanvasCoords(ev.clientX, ev.clientY);
  game.setMouse(p.x, p.y);
});
canvas.addEventListener('mousedown', (ev) => {
  const p = toCanvasCoords(ev.clientX, ev.clientY);
  game.setMouse(p.x, p.y, true);
  game.click();
});
window.addEventListener('mouseup', () => game.setMouse(game.mouse.x, game.mouse.y, false));
canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot === 'title' || shot === 'action' || shot === 'action2' || shot === 'gameover') {
  // Deterministic render: build the tableau, simulate it forward with a
  // seeded RNG, then freeze on that exact frame.
  game.buildShot(shot);
  document.title = `VOIDSTORM — shot:${shot}`;
} else {
  // Live game loop with a clamped fixed-ish timestep.
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    game.update(dt);
    game.render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
