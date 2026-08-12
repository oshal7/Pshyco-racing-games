/* Visual Memory — squares flash on a grid that grows each level; remember them
   and click them back. Seeded grids keep multiplayer identical. metric = level. */

import { el } from '../util/dom.js';
import { RunRecorder } from './game-base.js';
import { Rng, randomSeed } from '../util/rng.js';
import * as A from '../audio/engine.js';

export function createVisualGame(container, opts = {}) {
  const cfg = Object.assign({ startLevel: 3, lives: 3, rounds: null }, opts.config);
  const seedBase = opts.seed != null ? opts.seed : randomSeed();
  const rec = new RunRecorder();

  const stage = el('div.stage.stage--visual');
  const hud = el('div.hud', {}, [
    hudCell('Level', String(cfg.startLevel), 'level'),
    hudCell('Tiles', String(cfg.startLevel), 'count'),
    hudCell('Lives', '♥'.repeat(cfg.lives), 'lives'),
  ]);
  const board = el('div.vis-board');
  const banner = el('div.chimp-banner');
  stage.append(hud, banner, board);
  container.appendChild(stage);

  let level = cfg.startLevel;
  let lives = cfg.lives;
  let maxLevel = cfg.startLevel - 1;
  let clears = 0;
  let ended = false, accepting = false;
  let lit = new Set(), found = 0;
  let lastAt = 0;
  const timings = [];

  function setHud(k, v) { const n = hud.querySelector(`[data-k="${k}"] .hud-v`); if (n) n.innerHTML = v; }
  function side(count) { return Math.max(3, Math.min(7, Math.ceil(Math.sqrt(count * 2)))); }

  async function buildLevel() {
    accepting = false; found = 0;
    const count = level;
    const s = side(count);
    const cells = s * s;
    const rng = new Rng(seedBase + level * 100003);
    lit = new Set(rng.shuffle([...Array(cells).keys()]).slice(0, count));

    board.style.setProperty('--cols', s);
    board.innerHTML = '';
    const tiles = [];
    for (let i = 0; i < cells; i++) {
      const t = el('button.vis-tile', { type: 'button' });
      t.addEventListener('pointerdown', () => onClick(t, i));
      tiles.push(t); board.appendChild(t);
    }
    setHud('level', String(level)); setHud('count', String(count));
    setHud('lives', '♥'.repeat(Math.max(0, lives)) + '<span class="dead">' + '♡'.repeat(cfg.lives - Math.max(0, lives)) + '</span>');
    opts.onProgress?.({ level, lives });

    // Reveal
    banner.className = 'chimp-banner show'; banner.textContent = 'Memorize…';
    await sleep(400);
    lit.forEach((i) => tiles[i].classList.add('reveal'));
    await sleep(700 + count * 120);
    lit.forEach((i) => tiles[i].classList.remove('reveal'));
    banner.className = 'chimp-banner';
    accepting = true; lastAt = rec.now();
  }

  function onClick(tile, i) {
    if (!accepting || ended || tile.classList.contains('done') || tile.classList.contains('miss')) return;
    if (lit.has(i)) {
      const t = rec.now(); timings.push(Math.round(t - lastAt)); lastAt = t;
      tile.classList.add('done'); A.step(Math.min(found, 6)); found++;
      if (found >= lit.size) {
        accepting = false; maxLevel = Math.max(maxLevel, level); clears++;
        if (cfg.rounds && clears >= cfg.rounds) return void setTimeout(end, 400);
        banner.className = 'chimp-banner show good'; banner.textContent = 'Level ' + level + ' ✓';
        level++; setTimeout(buildLevel, 650);
      }
    } else {
      tile.classList.add('miss'); A.wrong(); lives--; rec.event('miss', { level });
      setHud('lives', '♥'.repeat(Math.max(0, lives)) + '<span class="dead">' + '♡'.repeat(cfg.lives - Math.max(0, lives)) + '</span>');
      if (lives <= 0) { accepting = false; return end(); }
    }
  }

  function end() {
    if (ended) return; ended = true; accepting = false;
    opts.onEnd?.({
      metric: maxLevel, better: 'higher', score: maxLevel,
      detail: { maxLevel, livesUsed: cfg.lives - Math.max(0, lives) },
      timings, replay: rec.export(200), seed: seedBase,
    });
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  return {
    stage,
    start() { rec.reset(); buildLevel(); },
    forceEnd: end,
    destroy() { ended = true; stage.remove(); },
    getState: () => ({ level, lives }),
  };
}

function hudCell(label, value, key) {
  return el('div.hud-cell', { dataset: { k: key } }, [el('div.hud-k', {}, label), el('div.hud-v', { html: value })]);
}
