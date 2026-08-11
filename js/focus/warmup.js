/* 3-Minute Pre-Work Warm-Up Stack.
   A single-click sequence that chains the three games back-to-back:
     30s Aim Precision → 5 Chimp memory rounds → 5 Reaction attempts.
   Produces one composite "focus primed" score to reset flow state. */

import { el, mount } from '../util/dom.js';
import { navigate } from '../router.js';
import { countdown } from '../games/game-base.js';
import { createAimGame } from '../games/aim.js';
import { createChimpGame } from '../games/chimp.js';
import { createReactionGame } from '../games/reaction.js';
import { saveRun } from '../state/persistence.js';
import * as A from '../audio/engine.js';

const STEPS = [
  { key: 'aim', label: 'Aim Precision', emoji: '🎯', factory: createAimGame, config: { duration: 30000 } },
  { key: 'chimp', label: 'Spatial Memory', emoji: '🧠', factory: createChimpGame, config: { startLevel: 4, lives: 5, rounds: 5 } },
  { key: 'reaction', label: 'Reaction', emoji: '⚡', factory: createReactionGame, config: { trials: 5 } },
];

export function renderWarmup({ main }) {
  let controller = null, cd = null, idx = 0;
  const results = [];

  const shell = el('div.view--stage', {}, el('div.game-shell'));
  mount(main, shell);
  const host = shell.querySelector('.game-shell');

  intro();

  function intro() {
    mount(host, el('div.game-intro', {}, el('div.intro-card', {}, [
      el('div.intro-emoji', {}, '⚡'),
      el('h1', {}, '3-Minute Warm-Up'),
      el('p.intro-blurb', {}, 'Prime attention before deep work. Three tests, back-to-back, one composite score.'),
      el('ul.intro-how', {}, STEPS.map((s, i) =>
        el('li', {}, `${i + 1}. ${s.emoji} ${s.label}` + (s.key === 'aim' ? ' — 30 seconds' : s.key === 'chimp' ? ' — 5 rounds' : ' — 5 attempts')))),
      el('div.results-actions', {}, [
        el('button.btn.btn--ghost', { onclick: () => navigate('/') }, '← Home'),
        el('button.btn.btn--primary.btn--lg', { onclick: () => runStep(0) }, 'Begin warm-up'),
      ]),
    ])));
  }

  async function runStep(i) {
    idx = i;
    const step = STEPS[i];
    A.click();

    const stageWrap = el('div.warmup-stage', {}, [
      el('div.warmup-progress', {}, STEPS.map((s, k) =>
        el('div', { class: 'wp-dot' + (k < i ? ' done' : k === i ? ' active' : '') }, s.emoji))),
      el('div.stage-host'),
    ]);
    mount(host, stageWrap);
    const stageHost = stageWrap.querySelector('.stage-host');

    controller = step.factory(stageHost, {
      config: step.config,
      onEnd: (result) => {
        results[i] = result;
        // Persist each sub-run too so warm-ups feed the same stats/PBs.
        saveRun({ ...result, game: step.key, tags: ['Warmup'] });
        if (i + 1 < STEPS.length) setTimeout(() => runStep(i + 1), 500);
        else finish();
      },
    });
    cd = countdown(controller.stage, { from: i === 0 ? 3 : 2 });
    await cd.promise;
    controller.start();
  }

  function finish() {
    const aim = results[0]?.detail || {};
    const chimp = results[1]?.detail || {};
    const react = results[2]?.detail || {};
    // Composite 0–100 "primed" index: accuracy, memory depth, reaction speed.
    const acc = aim.accuracy ?? 0;
    const mem = Math.min(100, ((chimp.maxLevel ?? 4) - 3) * 12);
    const rspeed = react.avg != null ? Math.max(0, Math.min(100, Math.round(140 - (react.avg - 180) / 3))) : 0;
    const primed = Math.round(acc * 0.34 + mem * 0.33 + rspeed * 0.33);
    A.victory();

    mount(host, el('div.game-results', {}, el('div.results-card', {}, [
      el('div.victory-banner', {}, 'Focus primed'),
      el('div.result-hero', { style: { marginTop: '18px' } }, [
        el('div.result-metric', {}, [String(primed), el('small', {}, ' / 100')]),
        el('div.result-label', {}, primed >= 75 ? 'Dialed in — go deep.' : primed >= 50 ? 'Warmed up.' : 'Loosening up — try again if you like.'),
      ]),
      el('div.result-grid', {}, [
        cell('🎯 Accuracy', (aim.accuracy ?? '—') + '%'),
        cell('🧠 Memory level', chimp.maxLevel ?? '—'),
        cell('⚡ Reaction', react.avg != null ? react.avg + ' ms' : '—'),
      ]),
      el('div.results-actions', {}, [
        el('button.btn.btn--ghost', { onclick: () => navigate('/') }, '← Home'),
        el('button.btn', { onclick: () => navigate('/stats') }, '📊 Stats'),
        el('button.btn.btn--primary', { onclick: () => runStep(0) }, '↻ Again'),
      ]),
    ])));
  }

  function cell(k, v) { return el('div.result-cell', {}, [el('div.rk', {}, k), el('div.rv', {}, v)]); }

  return { cleanup() { cd && cd.abort(); controller && controller.destroy(); } };
}
