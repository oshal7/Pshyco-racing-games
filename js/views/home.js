/* Home / landing view: hero, warm-up + multiplayer entry, and the three game
   cards with live personal bests. */

import { el, mount } from '../util/dom.js';
import { navigate } from '../router.js';
import { GAME_META } from '../state/stats.js';
import { getPB, getName } from '../state/persistence.js';
import * as A from '../audio/engine.js';

export function renderHome({ main }) {
  const cards = Object.values(GAME_META).map((m) => {
    const pb = getPB(m.id);
    return el('button.game-card', {
      style: { '--_glow': m.glow, '--_soft': m.soft },
      onclick: () => { A.click(); navigate('/play/' + m.id); },
    }, [
      el('div.game-icon', { style: { background: m.soft } }, m.emoji),
      el('div.game-tag', {}, gameTag(m.id)),
      el('h3', {}, m.name),
      el('p', {}, m.blurb),
      el('div.game-pb', {}, [
        el('span.muted', {}, 'Personal best'),
        el('b', {}, pb ? pbText(m.id, pb) : '—'),
      ]),
    ]);
  });

  mount(main,
    el('div.view', {}, [
      el('section.home-hero', {}, [
        el('div.eyebrow', {}, 'Cognitive self-testing · serverless · P2P'),
        el('h1.page-title', { style: { fontSize: 'clamp(30px,6vw,52px)' } }, [
          'Sharpen focus. ',
          el('span', { style: { color: 'var(--primary-600)' } }, 'Beat yourself.'),
        ]),
        el('p.page-sub', {}, 'Three fast cognitive tests for calibrating attention before deep work — with personal-best tracking, ghost replays, and real-time peer-to-peer rooms.'),
        el('div.row.wrap.gap-3.mt-6', {}, [
          el('button.btn.btn--primary.btn--lg', { onclick: () => { A.click(); navigate('/warmup'); } }, '⚡ 3-minute warm-up'),
          el('button.btn.btn--dark.btn--lg', { onclick: () => { A.click(); navigate('/rooms'); } }, '👥 Multiplayer rooms'),
          el('button.btn.btn--lg', { onclick: () => navigate('/stats') }, '📊 My stats'),
        ]),
      ]),

      el('div.divider'),

      el('div.section-head', {}, [
        el('div', {}, [
          el('div.eyebrow', {}, 'Choose a test'),
          el('h2', { style: { fontSize: 'var(--fs-xl)' } }, 'Games'),
        ]),
        el('span.muted', {}, 'Signed in as ' + getName()),
      ]),
      el('div.game-cards', {}, cards),

      el('div.mt-6', {}, el('div.card.card--pad', {}, [
        el('div.row.between.wrap.gap-4', {}, [
          el('div', {}, [
            el('h3', { style: { fontSize: 'var(--fs-md)' } }, '3-Minute Pre-Work Warm-Up Stack'),
            el('p.muted', { style: { marginTop: '4px' } }, '30s Aim → 5 Chimp rounds → 5 Reaction attempts, back-to-back. One score to prime deep work.'),
          ]),
          el('button.btn.btn--primary', { onclick: () => navigate('/warmup') }, 'Start warm-up'),
        ]),
      ])),
    ])
  );
}

function gameTag(id) {
  return { aim: 'Precision · Speed', chimp: 'Memory · Spatial', reaction: 'Reflex · Delta' }[id] || '';
}
function pbText(id, pb) {
  if (id === 'reaction') return Math.round(pb.metric) + ' ms';
  return pb.metric.toLocaleString() + (id === 'chimp' ? ' lvl' : ' pts');
}
