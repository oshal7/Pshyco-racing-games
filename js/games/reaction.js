/* Game 3 — Micro-Reaction & Delta Precision.
   The full surface holds on slate-blue, then flips to emerald-green after a
   random 2–6s. Click the instant it flips; delta is measured in ms and compared
   against your personal best. Clicking early is a False Start (red pulse).
   In multiplayer Sudden Death, an early click disqualifies the round. */

import { el } from '../util/dom.js';
import { RunRecorder } from './game-base.js';
import { Rng, randomSeed } from '../util/rng.js';
import { getPB } from '../state/persistence.js';
import * as A from '../audio/engine.js';

export function createReactionGame(container, opts = {}) {
  const cfg = Object.assign({ trials: 5, minWait: 2000, maxWait: 6000, suddenDeath: false, autoStart: true }, opts.config);
  const seed = opts.seed != null ? opts.seed : randomSeed();
  const rng = new Rng(seed);
  const rec = new RunRecorder();
  const pb = getPB('reaction');

  const stage = el('div.stage.stage--reaction');
  const surface = el('div.react-surface', { tabindex: '0' }, [
    el('div.react-icon', { html: '⚡' }),
    el('div.react-title', {}, 'Reaction Test'),
    el('div.react-msg', {}, 'Click to begin. When slate turns green, click as fast as you can.'),
    el('div.react-metric.mono', {}, ''),
  ]);
  const trailRow = el('div.react-trials');
  stage.append(surface, trailRow);
  container.appendChild(stage);

  const titleEl = surface.querySelector('.react-title');
  const msgEl = surface.querySelector('.react-msg');
  const metricEl = surface.querySelector('.react-metric');

  let state = 'idle'; // idle | armed | live | between | done
  let trial = 0;
  const results = [];
  let flipAt = 0, timer = 0, ended = false;

  renderTrials();

  function setPhase(cls) {
    surface.classList.remove('is-wait', 'is-go', 'is-false', 'is-idle', 'is-done');
    surface.classList.add(cls);
  }

  function arm() {
    state = 'armed';
    setPhase('is-wait');
    titleEl.textContent = 'Wait for green…';
    msgEl.textContent = cfg.suddenDeath ? 'Sudden Death — an early click disqualifies you.' : 'Trial ' + (trial + 1) + ' of ' + cfg.trials;
    metricEl.textContent = '';
    const wait = cfg.minWait + rng.float(0, 1) * (cfg.maxWait - cfg.minWait);
    timer = setTimeout(flip, wait);
  }

  function flip() {
    state = 'live';
    flipAt = performance.now();
    setPhase('is-go');
    titleEl.textContent = 'CLICK!';
    msgEl.textContent = '';
  }

  function onClick() {
    if (ended) return;
    if (state === 'idle' || state === 'between') { next(); return; }

    if (state === 'armed') {
      // Too early — false start
      clearTimeout(timer);
      A.falseStart();
      setPhase('is-false');
      titleEl.textContent = 'False Start';
      surface.classList.remove('pulse'); void surface.offsetWidth; surface.classList.add('pulse');
      rec.event('falseStart', { trial });
      if (cfg.suddenDeath) {
        msgEl.textContent = 'Disqualified.';
        return finish(true);
      }
      msgEl.textContent = 'Clicked too soon — click to retry this trial.';
      state = 'between';
      return;
    }

    if (state === 'live') {
      const delta = Math.round(performance.now() - flipAt);
      results.push(delta);
      A.reactConfirm();
      renderTrials();
      const isBestTrial = pb && pb.detail && pb.detail.best != null && delta < pb.detail.best;
      metricEl.textContent = delta + ' ms';
      titleEl.textContent = isBestTrial ? 'New quickest!' : rateLabel(delta);
      setPhase('is-done');
      msgEl.textContent = pb ? 'Your best avg: ' + Math.round(pb.metric) + ' ms' : 'Keep going…';
      trial++;
      if (trial >= cfg.trials) { setTimeout(() => finish(false), 650); return; }
      state = 'between';
      setTimeout(() => { titleEl.textContent = 'Click to continue'; }, 300);
    }
  }

  function next() {
    if (trial >= cfg.trials) return;
    arm();
  }

  function renderTrials() {
    trailRow.innerHTML = '';
    for (let i = 0; i < cfg.trials; i++) {
      const v = results[i];
      const cell = el('div.trial-pip', { class: 'trial-pip' + (v != null ? ' filled' : '') },
        v != null ? el('span.mono', {}, v) : el('span.mono', {}, '·'));
      trailRow.appendChild(cell);
    }
  }

  function rateLabel(ms) {
    if (ms < 180) return 'Lightning ⚡';
    if (ms < 230) return 'Very fast';
    if (ms < 300) return 'Solid';
    if (ms < 400) return 'Okay';
    return 'Warming up';
  }

  function finish(dq) {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    const valid = results.filter((r) => r != null);
    const avg = valid.length ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length) : null;
    const best = valid.length ? Math.min(...valid) : null;
    const result = {
      metric: dq || avg == null ? 9999 : avg, better: 'lower',
      score: avg == null ? 0 : avg,
      detail: { trials: valid, best, avg, disqualified: !!dq },
      timings: valid, replay: rec.export(50), seed,
    };
    opts.onEnd?.(result);
  }

  function keydown(e) { if (e.code === 'Space') { e.preventDefault(); onClick(); } }

  return {
    stage,
    start() {
      rec.reset();
      surface.addEventListener('pointerdown', onClick);
      window.addEventListener('keydown', keydown);
      if (cfg.autoStart) { arm(); }
      else { setPhase('is-idle'); }
    },
    forceEnd: () => finish(false),
    destroy() {
      ended = true; clearTimeout(timer);
      surface.removeEventListener('pointerdown', onClick);
      window.removeEventListener('keydown', keydown);
      stage.remove();
    },
    getState: () => ({ trial, results: [...results] }),
  };
}
