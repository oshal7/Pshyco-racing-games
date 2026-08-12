/* Number Memory — a number flashes then vanishes; type it from memory. One more
   digit each level. Seeded digits keep multiplayer identical. metric = digits. */

import { el } from '../util/dom.js';
import { RunRecorder } from './game-base.js';
import { Rng, randomSeed } from '../util/rng.js';
import * as A from '../audio/engine.js';

export function createNumberGame(container, opts = {}) {
  const cfg = Object.assign({ startLevel: 3, lives: 1, rounds: null }, opts.config);
  const seedBase = opts.seed != null ? opts.seed : randomSeed();
  const rec = new RunRecorder();

  const stage = el('div.stage.stage--number');
  const hud = el('div.hud', {}, [
    hudCell('Level', String(cfg.startLevel), 'level'),
    hudCell('Digits', String(cfg.startLevel), 'digits'),
    hudCell('Lives', '♥'.repeat(cfg.lives), 'lives'),
  ]);
  const panel = el('div.num-panel');
  stage.append(hud, panel);
  container.appendChild(stage);

  let level = cfg.startLevel;
  let lives = cfg.lives;
  let maxLevel = cfg.startLevel - 1;
  let clears = 0;
  let ended = false;
  let current = '';
  const timings = [];

  function setHud(k, v) { const n = hud.querySelector(`[data-k="${k}"] .hud-v`); if (n) n.innerHTML = v; }
  function livesStr() { return '♥'.repeat(Math.max(0, lives)) + '<span class="dead">' + '♡'.repeat(cfg.lives - Math.max(0, lives)) + '</span>'; }

  function genNumber(L) {
    const rng = new Rng(seedBase + L * 100003);
    let s = String(rng.int(1, 9));
    for (let i = 1; i < L; i++) s += String(rng.int(0, 9));
    return s;
  }

  function showNumber() {
    current = genNumber(level);
    setHud('level', String(level)); setHud('digits', String(level)); setHud('lives', livesStr());
    opts.onProgress?.({ level, lives });
    const bar = el('div.num-bar', {}, el('div.num-bar-fill'));
    panel.innerHTML = '';
    panel.append(el('div.num-value.mono', {}, current), bar);
    A.step(2);
    const fill = bar.querySelector('.num-bar-fill');
    const dur = 1000 + level * 800;
    requestAnimationFrame(() => { fill.style.transition = `width ${dur}ms linear`; fill.style.width = '0%'; });
    setTimeout(() => { if (!ended) askInput(); }, dur);
  }

  function askInput() {
    const shownAt = rec.now();
    const input = el('input.input.mono.num-input', { inputmode: 'numeric', autocomplete: 'off', placeholder: 'Type the number…' });
    const submit = el('button.btn.btn--primary.mt-4', {}, 'Submit');
    const form = el('form.num-form', {
      onsubmit: (e) => { e.preventDefault(); check(input.value, shownAt); },
    }, [el('div.num-prompt', {}, 'What was the number?'), input, submit]);
    panel.innerHTML = ''; panel.append(form);
    setTimeout(() => input.focus(), 30);
  }

  function check(value, shownAt) {
    if (ended) return;
    timings.push(Math.round(rec.now() - shownAt));
    const ok = value.trim() === current;
    if (ok) {
      A.step(4); maxLevel = Math.max(maxLevel, level); clears++;
      if (cfg.rounds && clears >= cfg.rounds) { showResult(true); return void setTimeout(end, 500); }
      showResult(true);
      level++; setTimeout(showNumber, 750);
    } else {
      A.wrong(); lives--; setHud('lives', livesStr()); rec.event('miss', { level });
      showResult(false, value);
      if (lives <= 0) return void setTimeout(end, 900);
      setTimeout(showNumber, 1100);
    }
  }

  function showResult(ok, entered) {
    panel.innerHTML = '';
    panel.append(el('div', { class: 'num-result ' + (ok ? 'good' : 'bad') }, ok ? '✓ Correct' : '✕ ' + (entered || '') + ' — was ' + current));
  }

  function end() {
    if (ended) return; ended = true;
    opts.onEnd?.({
      metric: maxLevel, better: 'higher', score: maxLevel,
      detail: { maxLevel, livesUsed: cfg.lives - Math.max(0, lives) },
      timings, replay: rec.export(50), seed: seedBase,
    });
  }

  return {
    stage,
    start() { rec.reset(); showNumber(); },
    forceEnd: end,
    destroy() { ended = true; stage.remove(); },
    getState: () => ({ level, lives }),
  };
}

function hudCell(label, value, key) {
  return el('div.hud-cell', { dataset: { k: key } }, [el('div.hud-k', {}, label), el('div.hud-v', { html: value })]);
}
