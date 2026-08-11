/* Game 2 — Dynamic Chimp & Spatial Memory.
   Numbers 1..N appear on a grid; the first click blanks the rest and you must
   recall the ascending order. Seeded layouts keep multiplayer grids identical.
   3D tile flips, emerald glow on correct, horizontal shake on wrong, ascending
   pentatonic tone per correct step. */

import { el } from '../util/dom.js';
import { RunRecorder } from './game-base.js';
import { Rng, randomSeed } from '../util/rng.js';
import * as A from '../audio/engine.js';

export function createChimpGame(container, opts = {}) {
  const cfg = Object.assign({ startLevel: 4, lives: 3, maxCols: 9, rounds: null }, opts.config);
  const seedBase = opts.seed != null ? opts.seed : randomSeed();
  const rec = new RunRecorder();
  let clears = 0;

  const stage = el('div.stage.stage--chimp');
  const hud = el('div.hud', {}, [
    hudCell('Level', String(cfg.startLevel), 'level'),
    hudCell('Numbers', String(cfg.startLevel), 'count'),
    hudCell('Lives', '♥'.repeat(cfg.lives), 'lives'),
  ]);
  const board = el('div.chimp-board');
  const banner = el('div.chimp-banner');
  stage.append(hud, banner, board);
  container.appendChild(stage);

  let level = cfg.startLevel;
  let lives = cfg.lives;
  let maxLevel = cfg.startLevel - 1;
  let expected = 1;
  let revealed = true;
  let locked = false;
  let ended = false;
  let lastCorrectAt = 0;
  const timings = [];

  function gridDims(n) {
    const cells = Math.max(n + 2, Math.ceil(n * 2.1));
    const cols = Math.min(cfg.maxCols, Math.max(5, Math.round(Math.sqrt(cells * 1.6))));
    const rows = Math.ceil(cells / cols);
    return { cols, rows, cells: cols * rows };
  }

  function buildLevel() {
    revealed = true; locked = false; expected = 1;
    const { cols, rows, cells } = gridDims(level);
    const rng = new Rng(seedBase + level * 100003); // deterministic per level for MP
    const positions = rng.shuffle([...Array(cells).keys()]).slice(0, level);

    board.style.setProperty('--cols', cols);
    board.innerHTML = '';
    const map = new Map(); // cellIndex -> number
    positions.forEach((cell, i) => map.set(cell, i + 1));

    for (let c = 0; c < cells; c++) {
      const num = map.get(c);
      const tile = el('button.chimp-tile', {
        type: 'button',
        'aria-hidden': num ? 'false' : 'true',
      });
      if (num != null) {
        tile.classList.add('is-num');
        tile.dataset.num = String(num);
        tile.innerHTML = `<span class="tile-inner"><span class="tile-face tile-front">${num}</span><span class="tile-face tile-back"></span></span>`;
        tile.addEventListener('pointerdown', () => onTile(tile, num));
      } else {
        tile.classList.add('is-empty');
        tile.tabIndex = -1;
      }
      board.appendChild(tile);
    }
    setHud('level', String(level));
    setHud('count', String(level));
    setHud('lives', '♥'.repeat(lives) + '<span class="dead">' + '♡'.repeat(cfg.lives - lives) + '</span>');
    lastCorrectAt = rec.now();
    opts.onProgress?.({ level, lives, expected });
  }

  function blankAll() {
    revealed = false;
    board.querySelectorAll('.chimp-tile.is-num').forEach((t) => t.classList.add('blanked'));
  }

  function onTile(tile, num) {
    if (locked || ended) return;
    if (num === expected) {
      // correct
      const t = rec.now();
      if (expected > 1) timings.push(Math.round(t - lastCorrectAt));
      lastCorrectAt = t;
      A.step(expected - 1);
      tile.classList.add('correct');
      tile.classList.remove('blanked'); // flip reveals its number briefly
      if (expected === 1 && revealed) blankAll();
      expected++;
      opts.onProgress?.({ level, lives, expected });
      if (expected > level) {
        // level cleared
        locked = true;
        maxLevel = Math.max(maxLevel, level);
        clears++;
        banner.textContent = 'Level ' + level + ' cleared';
        banner.className = 'chimp-banner show good';
        if (cfg.rounds && clears >= cfg.rounds) { setTimeout(end, 650); return; }
        setTimeout(() => { banner.className = 'chimp-banner'; level++; buildLevel(); }, 650);
      }
    } else {
      // wrong
      A.wrong();
      tile.classList.add('wrong');
      lives--;
      setHud('lives', '♥'.repeat(Math.max(0, lives)) + '<span class="dead">' + '♡'.repeat(cfg.lives - Math.max(0, lives)) + '</span>');
      rec.event('miss', { level, expected });
      if (lives <= 0) return end();
      locked = true;
      banner.textContent = 'Miss — ' + lives + ' left';
      banner.className = 'chimp-banner show bad';
      // reveal correct positions briefly, then retry same level
      board.querySelectorAll('.chimp-tile.is-num').forEach((t) => t.classList.remove('blanked'));
      setTimeout(() => { banner.className = 'chimp-banner'; buildLevel(); }, 900);
    }
  }

  function setHud(key, val) {
    const n = hud.querySelector(`[data-k="${key}"] .hud-v`);
    if (n) n.innerHTML = val;
  }

  function end() {
    if (ended) return;
    ended = true; locked = true;
    const result = {
      metric: maxLevel, better: 'higher', score: maxLevel,
      detail: { maxLevel, livesUsed: cfg.lives - Math.max(0, lives) },
      timings, replay: rec.export(400), seed: seedBase,
    };
    opts.onEnd?.(result);
  }

  return {
    stage,
    start() { rec.reset(); buildLevel(); },
    forceEnd: end,
    destroy() { ended = true; stage.remove(); },
    getState: () => ({ level, lives, expected }),
  };
}

function hudCell(label, value, key) {
  return el('div.hud-cell', { dataset: { k: key } }, [
    el('div.hud-k', {}, label),
    el('div.hud-v', { html: value }),
  ]);
}
