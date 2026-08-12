/* Solo game wrapper: intro (with session pre-tags + ghost toggle) → countdown →
   play → results (PB comparison, 7-day average, consistency, per-game detail).
   Reused by the three game factories; multiplayer uses the factories directly. */

import { el, mount } from '../util/dom.js';
import { navigate } from '../router.js';
import { countdown } from './game-base.js';
import { createAimGame } from './aim.js';
import { createChimpGame } from './chimp.js';
import { createReactionGame } from './reaction.js';
import { createSequenceGame } from './sequence.js';
import { createVisualGame } from './visual.js';
import { createNumberGame } from './number.js';
import { createVerbalGame } from './verbal.js';
import { createTypingGame } from './typing.js';
import { GAME_META, summarize, formatPB } from '../state/stats.js';
import { saveRun, getPB, getReplay, getTags, addTag } from '../state/persistence.js';
import { signed, ms as fmtMs } from '../util/format.js';
import * as A from '../audio/engine.js';
import { toast } from '../ui/overlay.js';

const FACTORY = {
  aim: createAimGame, chimp: createChimpGame, reaction: createReactionGame,
  sequence: createSequenceGame, visual: createVisualGame, number: createNumberGame,
  verbal: createVerbalGame, typing: createTypingGame,
};
const HOWTO = {
  aim: ['Click the emerald target as fast as you can.', 'Targets drift and shrink — precision counts.', 'Build a combo; misses reset it and cost points.'],
  chimp: ['Numbers 1…N flash on the grid.', 'Click 1 first — the rest turn blank.', 'Recall the ascending order from memory. Clear a level to grow it.'],
  reaction: ['Wait while the screen holds on slate blue.', 'The instant it flips to green, click.', 'Click early and it counts as a false start.'],
  sequence: ['Watch the tiles light up in order.', 'Repeat the pattern by clicking the tiles.', 'Each level adds one more step. 3 lives.'],
  visual: ['Squares flash on the grid — memorize them.', 'Once they hide, click every square from memory.', 'The grid grows each level. 3 lives.'],
  number: ['A number flashes on screen, then disappears.', 'Type it back exactly from memory.', 'Each level adds one more digit.'],
  verbal: ['Words appear one at a time.', 'Press NEW if it is the first time you see it, SEEN if not.', 'Three lives — how long can you track them?'],
  typing: ['Type the passage exactly as shown.', 'The timer starts on your first keystroke.', 'Scored on words-per-minute and accuracy.'],
};

export function renderGame({ main, params }) {
  const game = params.game;
  const meta = GAME_META[game];
  if (!meta || !FACTORY[game]) { navigate('/'); return; }

  let controller = null;
  let cd = null;
  const selectedTags = new Set();
  let useGhost = false;

  const shell = el('div.view--stage', {}, el('div.game-shell'));
  mount(main, shell);
  const host = shell.querySelector('.game-shell');

  renderIntro();

  function renderIntro() {
    const pb = getPB(game);
    const hasGhost = !!getReplay(game) && game !== 'chimp';
    const tags = getTags();

    const chips = tags.map((t) =>
      el('button.chip', {
        type: 'button', 'aria-pressed': 'false',
        onclick: (e) => {
          const on = e.currentTarget.getAttribute('aria-pressed') === 'true';
          e.currentTarget.setAttribute('aria-pressed', String(!on));
          if (on) selectedTags.delete(t); else selectedTags.add(t);
        },
      }, '#' + t)
    );

    const addChip = el('button.chip', {
      type: 'button', title: 'Add a tag',
      onclick: () => {
        const v = prompt('New session tag (e.g. Morning):');
        if (v) { addTag(v); renderIntro(); }
      },
    }, '＋');

    const ghostRow = hasGhost
      ? el('label.ghost-toggle', {}, [
          el('input', { type: 'checkbox', onchange: (e) => (useGhost = e.target.checked) }),
          el('span', {}, '👻 Race your personal-best ghost'),
        ])
      : null;

    mount(host,
      el('div.game-intro', {}, el('div.intro-card', {}, [
        el('div.intro-emoji', {}, meta.emoji),
        el('h1', {}, meta.name),
        el('p.intro-blurb', {}, meta.blurb),
        el('ul.intro-how', {}, HOWTO[game].map((s) => el('li', {}, s))),
        pb ? el('div.badge.badge--brand', {}, 'Personal best: ' + pbLabel(game, pb)) : el('div.muted', {}, 'No runs yet — set your first record.'),
        el('div.tag-picker', {}, [
          el('div.tp-label', {}, 'Session tags (optional) — correlate focus with your routine'),
          el('div.tag-chips', {}, [...chips, addChip]),
        ]),
        ghostRow,
        el('div.results-actions', {}, [
          el('button.btn.btn--ghost', { onclick: () => navigate('/') }, '← Games'),
          el('button.btn.btn--primary.btn--lg', { onclick: startRun }, 'Start ' + meta.short),
        ]),
      ]))
    );
  }

  async function startRun() {
    A.click();
    mount(host, el('div.stage-host'));
    const stageHost = host.querySelector('.stage-host');

    const ghost = useGhost ? getReplay(game) : null;
    controller = FACTORY[game](stageHost, {
      config: {},
      ghost,
      onEnd: (result) => {
        result.game = game;
        result.tags = [...selectedTags];
        showResults(result);
      },
    });
    // The game builds its stage; run countdown over it, then start.
    cd = countdown(controller.stage, { from: 3 });
    await cd.promise;
    controller.start();
  }

  async function showResults(result) {
    const prevPB = getPB(game);
    const { isBest } = await saveRun(result);
    if (isBest) { A.newBest(); } else if (game === 'reaction' && !result.detail.disqualified) { A.victory(); }
    const summary = await summarize(game);

    mount(host, el('div.game-results', {}, buildResults(result, prevPB, summary, isBest)));
  }

  function buildResults(result, prevPB, summary, isBest) {
    const meta2 = GAME_META[game];
    const heroVal = result.detail.disqualified ? 'DQ' : result.score;
    const vsPB = prevPB ? (meta2.better === 'lower' ? prevPB.metric - result.metric : result.metric - prevPB.metric) : null;

    return el('div.results-card', {}, [
      isBest ? el('div.new-best-banner', {}, ['✦ New personal best']) : null,
      el('div.result-hero', {}, [
        el('div.result-metric', {}, [
          typeof heroVal === 'number' ? heroVal.toLocaleString() : heroVal,
          meta2.unit ? el('small', {}, ' ' + meta2.unit) : null,
        ]),
        el('div.result-label', {}, resultLabel(game, result)),
      ]),
      el('div.result-badges', {}, [
        prevPB && vsPB != null && !isBest
          ? el('span', { class: 'badge ' + (vsPB > 0 ? 'badge--brand' : 'badge--danger') },
              (vsPB > 0 ? 'Beat PB pace by ' : 'Off PB by ') + Math.abs(Math.round(vsPB)) + ' ' + (meta2.better === 'lower' ? 'ms' : meta2.unit))
          : null,
        summary.avg7 != null ? el('span.badge', {}, '7-day avg: ' + Math.round(summary.avg7) + ' ' + meta2.unit) : null,
        summary.consistency != null ? el('span.badge.badge--accent', {}, 'Consistency ' + summary.consistency + '%') : null,
        result.tags && result.tags.length ? el('span.badge.badge--warn', {}, result.tags.map((t) => '#' + t).join(' ')) : null,
      ]),
      el('div.result-grid', {}, detailCells(game, result)),
      el('div.results-actions', {}, [
        el('button.btn.btn--ghost', { onclick: () => navigate('/') }, '← Games'),
        el('button.btn', { onclick: () => navigate('/stats') }, '📊 Stats'),
        el('button.btn.btn--primary', { onclick: () => renderIntro() }, '↻ Play again'),
      ]),
    ]);
  }

  return {
    cleanup() {
      cd && cd.abort();
      controller && controller.destroy();
    },
  };
}

function pbLabel(game, pb) {
  if (game === 'reaction') return Math.round(pb.metric) + ' ms avg';
  return formatPB(GAME_META[game], pb);
}

function resultLabel(game, r) {
  if (game === 'aim') return r.detail.hits + ' hits · ' + r.detail.accuracy + '% accuracy';
  if (game === 'chimp') return 'Reached level ' + r.detail.maxLevel;
  if (game === 'sequence' || game === 'visual') return 'Reached level ' + r.detail.maxLevel;
  if (game === 'number') return 'Recalled ' + r.detail.maxLevel + ' digits';
  if (game === 'verbal') return r.detail.score + ' words tracked';
  if (game === 'typing') return r.detail.wpm + ' WPM · ' + r.detail.accuracy + '% accuracy';
  if (r.detail.disqualified) return 'False start — disqualified';
  return 'Average of ' + (r.detail.trials?.length || 0) + ' trials';
}

function detailCells(game, r) {
  const cell = (k, v) => el('div.result-cell', {}, [el('div.rk', {}, k), el('div.rv', {}, v)]);
  if (game === 'aim') return [
    cell('Hits', r.detail.hits), cell('Accuracy', r.detail.accuracy + '%'),
    cell('Best combo', '×' + r.detail.bestCombo),
    cell('Avg reaction', r.detail.avgReaction != null ? r.detail.avgReaction + ' ms' : '—'),
  ];
  if (game === 'chimp') return [
    cell('Top level', r.detail.maxLevel),
    cell('Numbers held', r.detail.maxLevel),
    cell('Lives used', r.detail.livesUsed),
  ];
  if (game === 'sequence' || game === 'visual') return [
    cell('Top level', r.detail.maxLevel),
    cell('Steps held', r.detail.maxLevel),
    cell('Lives used', r.detail.livesUsed),
  ];
  if (game === 'number') return [
    cell('Digits', r.detail.maxLevel),
    cell('Lives used', r.detail.livesUsed),
  ];
  if (game === 'verbal') return [
    cell('Words', r.detail.score),
    cell('Unique seen', r.detail.wordsSeen),
    cell('Lives used', r.detail.livesUsed),
  ];
  if (game === 'typing') return [
    cell('WPM', r.detail.wpm),
    cell('Accuracy', r.detail.accuracy + '%'),
    cell('Characters', r.detail.chars),
  ];
  return [
    cell('Average', r.detail.avg != null ? r.detail.avg + ' ms' : '—'),
    cell('Fastest', r.detail.best != null ? r.detail.best + ' ms' : '—'),
    cell('Trials', r.detail.trials?.length || 0),
  ];
}
