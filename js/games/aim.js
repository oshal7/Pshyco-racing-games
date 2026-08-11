/* Game 1 — Precision Aim & Target Drift.
   Canvas-rendered. One drifting, shrinking target at a time; pop it, the next
   spawns. In multiplayer, positions/sizes are deterministically seeded so every
   peer faces the identical sequence. 60fps particle bursts + floating popups. */

import { el } from '../util/dom.js';
import { Loop, RunRecorder } from './game-base.js';
import { Rng, randomSeed } from '../util/rng.js';
import * as A from '../audio/engine.js';

export function createAimGame(container, opts = {}) {
  const cfg = Object.assign({ duration: 30000, minRadius: 16, maxRadius: 46, drift: 0.5 }, opts.config);
  const seed = opts.seed != null ? opts.seed : randomSeed();
  const rng = new Rng(seed);
  const rec = new RunRecorder();
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  const stage = el('div.stage.stage--aim', { tabindex: '0' });
  const canvas = el('canvas.aim-canvas');
  const hud = el('div.hud', {}, [
    hudCell('Time', '30.0', 'time'),
    hudCell('Score', '0', 'score'),
    hudCell('Combo', '×1', 'combo'),
    hudCell('Acc', '100%', 'acc'),
  ]);
  stage.append(hud, canvas);
  container.appendChild(stage);

  const ctx = canvas.getContext('2d');
  let W = 0, H = 0;
  function resize() {
    const r = canvas.getBoundingClientRect();
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Game state
  let target = null, particles = [], floats = [], ghostCursor = null;
  let score = 0, hits = 0, misses = 0, combo = 0, bestCombo = 0;
  const timings = [];
  let mouse = { x: 0, y: 0, down: false };
  let started = false, ended = false, timeLeft = cfg.duration;
  let spawnIndex = 0;

  const loop = new Loop(step);

  function spawnTarget() {
    const t = spawnIndex++;
    // Shrink as the run progresses / combo builds (harder over time)
    const difficulty = Math.min(1, (cfg.duration - timeLeft) / cfg.duration + combo * 0.03);
    const radius = cfg.maxRadius - (cfg.maxRadius - cfg.minRadius) * difficulty;
    const m = radius + 12;
    const x = m + rng.float(0, 1) * (W - 2 * m);
    const y = m + hud.offsetHeight + rng.float(0, 1) * (H - 2 * m - hud.offsetHeight);
    const ang = rng.float(0, Math.PI * 2);
    const speed = cfg.drift * (0.4 + difficulty) * (30 + rng.float(0, 40)); // px/s
    target = { x, y, r: radius, born: rec.now(), vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, spawnR: radius };
  }

  function step(dt) {
    if (ended) return;
    if (started) {
      timeLeft -= dt;
      if (timeLeft <= 0) { timeLeft = 0; return end(); }
    }

    // Drift target, bounce off walls
    if (target) {
      target.x += (target.vx * dt) / 1000;
      target.y += (target.vy * dt) / 1000;
      const top = hud.offsetHeight + target.r;
      if (target.x < target.r) { target.x = target.r; target.vx *= -1; }
      if (target.x > W - target.r) { target.x = W - target.r; target.vx *= -1; }
      if (target.y < top) { target.y = top; target.vy *= -1; }
      if (target.y > H - target.r) { target.y = H - target.r; target.vy *= -1; }
    }

    // Record cursor for ghost
    if (started) rec.frame({ x: Math.round(mouse.x), y: Math.round(mouse.y) });

    updateParticles(dt);
    render();
    updateHud();
    opts.onProgress?.({ score, hits, timeLeft, combo });
  }

  function render() {
    ctx.clearRect(0, 0, W, H);

    // Ghost cursor (semi-transparent PB replay)
    if (ghostCursor) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath(); ctx.arc(ghostCursor.x, ghostCursor.y, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(148,163,184,.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ghostCursor.x, ghostCursor.y, 13, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    // Target
    if (target) {
      const t = target;
      const grd = ctx.createRadialGradient(t.x, t.y - t.r * 0.3, t.r * 0.2, t.x, t.y, t.r);
      grd.addColorStop(0, '#34d399'); grd.addColorStop(1, '#059669');
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fillStyle = grd; ctx.fill();
      // rings
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r * 0.55, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(t.x, t.y, Math.max(3, t.r * 0.16), 0, Math.PI * 2); ctx.fill();
    }

    // Particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating texts
    for (const f of floats) {
      ctx.globalAlpha = Math.max(0, f.life / f.max);
      ctx.fillStyle = f.color;
      ctx.font = '700 18px ' + getComputedStyle(document.body).fontFamily;
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y - (1 - f.life / f.max) * 34);
    }
    ctx.globalAlpha = 1;
  }

  function updateParticles(dt) {
    const s = dt / 1000;
    particles = particles.filter((p) => (p.life -= dt) > 0);
    for (const p of particles) { p.x += p.vx * s; p.y += p.vy * s; p.vy += 240 * s; }
    floats = floats.filter((f) => (f.life -= dt) > 0);

    // advance ghost
    if (opts.ghost && opts.ghost.frames && started) {
      const gt = rec.now();
      const gf = opts.ghost.frames;
      // binary-ish scan for current frame
      let i = ghostCursor ? ghostCursor._i || 0 : 0;
      while (i < gf.length - 1 && gf[i + 1].t <= gt) i++;
      ghostCursor = { x: gf[i].x, y: gf[i].y, _i: i };
    }
  }

  function burst(x, y, color = '#10b981') {
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * 2 * i) / 12 + rng.float(-0.2, 0.2);
      const sp = 120 + rng.float(0, 160);
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: 2 + rng.float(0, 3), life: 200, max: 200, color });
    }
  }

  function onPress(e) {
    if (ended || !started || !target) return;
    const r = canvas.getBoundingClientRect();
    const px = (e.clientX ?? (e.touches && e.touches[0].clientX)) - r.left;
    const py = (e.clientY ?? (e.touches && e.touches[0].clientY)) - r.top;
    mouse.x = px; mouse.y = py;
    const d = Math.hypot(px - target.x, py - target.y);
    if (d <= target.r + 4) {
      // HIT
      const reaction = rec.now() - target.born;
      timings.push(Math.round(reaction));
      hits++; combo++; bestCombo = Math.max(bestCombo, combo);
      const smallBonus = Math.round((cfg.maxRadius - target.r) * 3);
      const speedBonus = Math.max(0, Math.round(400 - reaction / 2));
      const pts = 100 + smallBonus + speedBonus + combo * 5;
      score += pts;
      A.hit();
      burst(target.x, target.y);
      floats.push({ x: target.x, y: target.y, text: '+' + pts, color: '#059669', life: 700, max: 700 });
      rec.event('hit', { x: Math.round(target.x), y: Math.round(target.y), pts });
      spawnTarget();
    } else {
      // MISS
      misses++; combo = 0;
      score = Math.max(0, score - 25);
      A.miss();
      floats.push({ x: px, y: py, text: 'miss', color: '#ef4444', life: 600, max: 600 });
      rec.event('miss', { x: Math.round(px), y: Math.round(py) });
    }
  }

  function onMove(e) {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX ?? (e.touches && e.touches[0].clientX)) - r.left;
    mouse.y = (e.clientY ?? (e.touches && e.touches[0].clientY)) - r.top;
  }

  function updateHud() {
    setHud('time', (timeLeft / 1000).toFixed(1));
    setHud('score', score.toLocaleString());
    setHud('combo', '×' + Math.max(1, combo));
    const total = hits + misses;
    setHud('acc', total ? Math.round((hits / total) * 100) + '%' : '100%');
  }

  function setHud(key, val) {
    const n = hud.querySelector(`[data-k="${key}"] .hud-v`);
    if (n) n.textContent = val;
  }

  function end() {
    if (ended) return;
    ended = true;
    loop.stop();
    detach();
    const total = hits + misses;
    const result = {
      metric: score, better: 'higher', score,
      detail: {
        hits, misses, bestCombo,
        accuracy: total ? Math.round((hits / total) * 100) : 100,
        avgReaction: timings.length ? Math.round(timings.reduce((a, b) => a + b, 0) / timings.length) : null,
      },
      timings, replay: rec.export(), seed,
    };
    opts.onEnd?.(result);
  }

  function attach() {
    canvas.addEventListener('pointerdown', onPress);
    canvas.addEventListener('pointermove', onMove);
    window.addEventListener('resize', resize);
  }
  function detach() {
    canvas.removeEventListener('pointerdown', onPress);
    canvas.removeEventListener('pointermove', onMove);
    window.removeEventListener('resize', resize);
  }

  return {
    stage,
    start() {
      resize(); attach(); started = true; rec.reset();
      spawnTarget(); loop.start();
    },
    forceEnd: end,
    destroy() { ended = true; loop.stop(); detach(); stage.remove(); },
    getState: () => ({ score, hits, timeLeft, combo }),
  };
}

function hudCell(label, value, key) {
  return el('div.hud-cell', { dataset: { k: key } }, [
    el('div.hud-k', {}, label),
    el('div.hud-v', {}, value),
  ]);
}
