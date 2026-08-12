/* Sequence Memory — a growing pattern of tiles flashes on a 3×3 grid; repeat it
   in order. Seeded so every peer sees the identical pattern. metric = level. */

import { el } from '../util/dom.js';
import { RunRecorder } from './game-base.js';
import { Rng, randomSeed } from '../util/rng.js';
import * as A from '../audio/engine.js';

export function createSequenceGame(container, opts = {}) {
  const cfg = Object.assign({ startLevel: 3, lives: 3, grid: 3, rounds: null }, opts.config);
  const seed = opts.seed != null ? opts.seed : randomSeed();
  const rng = new Rng(seed);
  const rec = new RunRecorder();

  const cells = cfg.grid * cfg.grid;
  // Deterministic growing pattern (a prefix grows each level).
  const pattern = Array.from({ length: 40 }, () => rng.int(0, cells - 1));

  const stage = el('div.stage.stage--sequence');
  const hud = el('div.hud', {}, [
    hudCell('Level', String(cfg.startLevel), 'level'),
    hudCell('Lives', '♥'.repeat(cfg.lives), 'lives'),
  ]);
  const board = el('div.seq-board', { style: { '--cols': cfg.grid } });
  const banner = el('div.chimp-banner');
  stage.append(hud, banner, board);
  container.appendChild(stage);

  const tiles = [];
  for (let i = 0; i < cells; i++) {
    const t = el('button.seq-tile', { type: 'button' });
    t.addEventListener('pointerdown', () => onClick(i));
    tiles.push(t);
    board.appendChild(t);
  }

  let level = cfg.startLevel;
  let lives = cfg.lives;
  let maxLevel = cfg.startLevel - 1;
  let clears = 0;
  let inputIdx = 0;
  let accepting = false;
  let ended = false;
  let lastAt = 0;
  const timings = [];

  function setHud(k, v) { const n = hud.querySelector(`[data-k="${k}"] .hud-v`); if (n) n.innerHTML = v; }

  async function showSequence() {
    accepting = false;
    setHud('level', String(level));
    setHud('lives', '♥'.repeat(Math.max(0, lives)) + '<span class="dead">' + '♡'.repeat(cfg.lives - Math.max(0, lives)) + '</span>');
    banner.className = 'chimp-banner show'; banner.textContent = 'Watch…';
    await sleep(500);
    for (let i = 0; i < level; i++) {
      if (ended) return;
      const idx = pattern[i];
      flash(tiles[idx]);
      A.step(Math.min(i, 6));
      await sleep(560);
    }
    banner.className = 'chimp-banner';
    inputIdx = 0; accepting = true; lastAt = rec.now();
    opts.onProgress?.({ level, lives });
  }

  function flash(tile) {
    tile.classList.remove('flash'); void tile.offsetWidth; tile.classList.add('flash');
    setTimeout(() => tile.classList.remove('flash'), 380);
  }

  function onClick(i) {
    if (!accepting || ended) return;
    const expected = pattern[inputIdx];
    if (i === expected) {
      const t = rec.now(); if (inputIdx > 0) timings.push(Math.round(t - lastAt)); lastAt = t;
      A.step(Math.min(inputIdx, 6));
      tiles[i].classList.add('good'); setTimeout(() => tiles[i].classList.remove('good'), 220);
      inputIdx++;
      if (inputIdx >= level) {
        accepting = false;
        maxLevel = Math.max(maxLevel, level); clears++;
        if (cfg.rounds && clears >= cfg.rounds) return void setTimeout(end, 400);
        banner.className = 'chimp-banner show good'; banner.textContent = 'Level ' + level + ' ✓';
        level++;
        setTimeout(showSequence, 700);
      }
    } else {
      A.wrong();
      tiles[i].classList.add('bad'); setTimeout(() => tiles[i].classList.remove('bad'), 400);
      lives--; rec.event('miss', { level });
      setHud('lives', '♥'.repeat(Math.max(0, lives)) + '<span class="dead">' + '♡'.repeat(cfg.lives - Math.max(0, lives)) + '</span>');
      if (lives <= 0) return end();
      accepting = false;
      banner.className = 'chimp-banner show bad'; banner.textContent = 'Miss — replaying';
      setTimeout(showSequence, 900);
    }
  }

  function end() {
    if (ended) return; ended = true; accepting = false;
    opts.onEnd?.({
      metric: maxLevel, better: 'higher', score: maxLevel,
      detail: { maxLevel, livesUsed: cfg.lives - Math.max(0, lives) },
      timings, replay: rec.export(200), seed,
    });
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  return {
    stage,
    start() { rec.reset(); showSequence(); },
    forceEnd: end,
    destroy() { ended = true; stage.remove(); },
    getState: () => ({ level, lives }),
  };
}

function hudCell(label, value, key) {
  return el('div.hud-cell', { dataset: { k: key } }, [el('div.hud-k', {}, label), el('div.hud-v', { html: value })]);
}
