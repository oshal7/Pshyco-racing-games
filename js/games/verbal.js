/* Verbal Memory — words appear one at a time; mark each SEEN (shown before) or
   NEW. Three lives. Seeded word stream keeps a multiplayer race identical.
   metric = words survived (score). */

import { el } from '../util/dom.js';
import { RunRecorder } from './game-base.js';
import { Rng, randomSeed } from '../util/rng.js';
import { WORDS } from './content.js';
import * as A from '../audio/engine.js';

export function createVerbalGame(container, opts = {}) {
  const cfg = Object.assign({ lives: 3, maxWords: null }, opts.config);
  const seed = opts.seed != null ? opts.seed : randomSeed();
  const rng = new Rng(seed);
  const rec = new RunRecorder();
  const pool = rng.shuffle([...WORDS]);

  const stage = el('div.stage.stage--verbal');
  const hud = el('div.hud', {}, [
    hudCell('Score', '0', 'score'),
    hudCell('Seen', '0', 'seen'),
    hudCell('Lives', '♥'.repeat(cfg.lives), 'lives'),
  ]);
  const panel = el('div.verbal-panel', {}, [
    el('div.verbal-word.mono', { id: 'vw' }, ''),
    el('div.verbal-actions', {}, [
      el('button.btn.btn--lg.verbal-seen', { onclick: () => answer('seen') }, 'SEEN'),
      el('button.btn.btn--lg.btn--primary.verbal-new', { onclick: () => answer('new') }, 'NEW'),
    ]),
    el('div.verbal-hint.muted', {}, 'Have you seen this word before in this run?'),
  ]);
  stage.append(hud, panel);
  container.appendChild(stage);

  const wordEl = panel.querySelector('#vw');
  let score = 0, lives = cfg.lives, poolIdx = 0, turn = 0;
  const seen = [];
  const seenSet = new Set();
  let currentWord = '', currentAnswer = 'new', shownAt = 0, ended = false, locked = false;

  function setHud(k, v) { const n = hud.querySelector(`[data-k="${k}"] .hud-v`); if (n) n.innerHTML = v; }
  function livesStr() { return '♥'.repeat(Math.max(0, lives)) + '<span class="dead">' + '♡'.repeat(cfg.lives - Math.max(0, lives)) + '</span>'; }

  function nextWord() {
    if (ended) return;
    // Decide repeat vs new — repeats get likelier as the seen pool grows.
    const pRepeat = seen.length ? Math.min(0.5, seen.length / (seen.length + 8)) : 0;
    const wantRepeat = rng.float(0, 1) < pRepeat && seen.length > 0;
    if (wantRepeat || poolIdx >= pool.length) {
      currentWord = seen[rng.int(0, seen.length - 1)];
      currentAnswer = 'seen';
    } else {
      currentWord = pool[poolIdx++];
      currentAnswer = 'new';
    }
    wordEl.textContent = currentWord;
    wordEl.classList.remove('pop'); void wordEl.offsetWidth; wordEl.classList.add('pop');
    shownAt = rec.now(); locked = false; turn++;
  }

  function answer(choice) {
    if (locked || ended) return;
    locked = true;
    rec.frame({ t: Math.round(rec.now() - shownAt) });
    // Register the word as seen (after it has been presented once as "new")
    if (currentAnswer === 'new' && !seenSet.has(currentWord)) { seenSet.add(currentWord); seen.push(currentWord); }

    if (choice === currentAnswer) {
      score++; A.step(Math.min(score, 6));
      wordEl.classList.add('good'); setTimeout(() => wordEl.classList.remove('good'), 200);
      setHud('score', String(score)); setHud('seen', String(seen.length));
      opts.onProgress?.({ score, lives });
      if (cfg.maxWords && turn >= cfg.maxWords) return end();
      setTimeout(nextWord, 160);
    } else {
      lives--; A.wrong();
      wordEl.classList.add('bad'); setTimeout(() => wordEl.classList.remove('bad'), 400);
      setHud('lives', livesStr());
      opts.onProgress?.({ score, lives });
      if (lives <= 0) return end();
      setTimeout(nextWord, 500);
    }
  }

  function keydown(e) {
    if (e.key === 'ArrowLeft') answer('seen');
    else if (e.key === 'ArrowRight') answer('new');
  }

  function end() {
    if (ended) return; ended = true; locked = true;
    window.removeEventListener('keydown', keydown);
    opts.onEnd?.({
      metric: score, better: 'higher', score,
      detail: { score, wordsSeen: seen.length, livesUsed: cfg.lives - Math.max(0, lives) },
      timings: rec.frames.map((f) => f.t), replay: [], seed,
    });
  }

  return {
    stage,
    start() { rec.reset(); window.addEventListener('keydown', keydown); nextWord(); },
    forceEnd: end,
    destroy() { ended = true; window.removeEventListener('keydown', keydown); stage.remove(); },
    getState: () => ({ score, lives }),
  };
}

function hudCell(label, value, key) {
  return el('div.hud-cell', { dataset: { k: key } }, [el('div.hud-k', {}, label), el('div.hud-v', { html: value })]);
}
