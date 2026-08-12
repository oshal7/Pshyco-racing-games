/* Analytics: personal best, 7-day moving average, standard-deviation (variance)
   consistency score, and per-tag correlation. Consumed by every game's
   end-screen and the Stats view. */

import { getRuns, getPB } from './persistence.js';

/* Per-game metadata: what the comparable metric means, which direction wins, and
   how it plays in multiplayer.
   mp.formats  — which room formats this game supports (see multiplayer/modes.js)
   mp.rankBy   — the player-state field the leaderboard ranks by ('score'|'level'|'metric')
   mp.liveKey  — the onProgress field that feeds rankBy during play
   mp.tagline  — short "sync · type" label for the format/game picker
   mp.knockout — level-game knockout params (startLevel grows each round) */
export const GAME_META = {
  aim: {
    id: 'aim', name: 'Precision Aim', short: 'Aim', emoji: '🎯',
    metric: 'score', better: 'higher', unit: 'pts', tag: 'Precision · Speed',
    blurb: 'Sequential target popping with drift. Track precision under pressure.',
    glow: '#10b981', soft: '#ecfdf5',
    mp: { formats: ['race'], rankBy: 'score', liveKey: 'score', tagline: 'Simultaneous · aim', race: { duration: 30000 } },
  },
  chimp: {
    id: 'chimp', name: 'Chimp Memory', short: 'Chimp', emoji: '🧠',
    metric: 'level', better: 'higher', unit: 'level', tag: 'Memory · Spatial',
    blurb: 'Numbered tiles vanish — recall the sequence. Spatial working memory.',
    glow: '#3b82f6', soft: '#eff6ff',
    mp: { formats: ['knockout', 'race'], rankBy: 'level', liveKey: 'level', tagline: 'Turn-based · memory', knockout: { startLevel: 4 }, race: { startLevel: 4, lives: 3 } },
  },
  reaction: {
    id: 'reaction', name: 'Micro-Reaction', short: 'Reaction', emoji: '⚡',
    metric: 'avgMs', better: 'lower', unit: 'ms', tag: 'Reflex · Delta',
    blurb: 'Slate turns emerald — click the instant it flips. Raw reaction speed.',
    glow: '#f59e0b', soft: '#fffbeb',
    mp: { formats: ['suddendeath'], rankBy: 'metric', liveKey: 'done', tagline: 'Synchronized · reflex' },
  },
  sequence: {
    id: 'sequence', name: 'Sequence Memory', short: 'Sequence', emoji: '🟪',
    metric: 'level', better: 'higher', unit: 'level', tag: 'Memory · Pattern',
    blurb: 'Watch the tiles light up, then repeat the growing pattern in order.',
    glow: '#8b5cf6', soft: '#f5f3ff',
    mp: { formats: ['knockout', 'race'], rankBy: 'level', liveKey: 'level', tagline: 'Turn-based · pattern', knockout: { startLevel: 3 }, race: { startLevel: 3, lives: 3 } },
  },
  visual: {
    id: 'visual', name: 'Visual Memory', short: 'Visual', emoji: '🖼️',
    metric: 'level', better: 'higher', unit: 'level', tag: 'Memory · Spatial',
    blurb: 'Squares flash on a growing grid. Remember them and pick them back.',
    glow: '#f97316', soft: '#fff7ed',
    mp: { formats: ['knockout', 'race'], rankBy: 'level', liveKey: 'level', tagline: 'Turn-based · spatial', knockout: { startLevel: 3 }, race: { startLevel: 3, lives: 3 } },
  },
  number: {
    id: 'number', name: 'Number Memory', short: 'Number', emoji: '🔢',
    metric: 'level', better: 'higher', unit: 'digits', tag: 'Memory · Digits',
    blurb: 'A number flashes, then vanishes. Type it back — one more digit each level.',
    glow: '#ec4899', soft: '#fdf2f8',
    mp: { formats: ['knockout', 'race'], rankBy: 'level', liveKey: 'level', tagline: 'Turn-based · digits', knockout: { startLevel: 3 }, race: { startLevel: 3, lives: 1 } },
  },
  verbal: {
    id: 'verbal', name: 'Verbal Memory', short: 'Verbal', emoji: '📖',
    metric: 'score', better: 'higher', unit: 'words', tag: 'Memory · Words',
    blurb: 'Words appear one by one. Mark each SEEN or NEW — how long can you track?',
    glow: '#14b8a6', soft: '#f0fdfa',
    mp: { formats: ['race'], rankBy: 'score', liveKey: 'score', tagline: 'Simultaneous · words', race: { lives: 3, maxWords: 40 } },
  },
  typing: {
    id: 'typing', name: 'Typing Test', short: 'Typing', emoji: '⌨️',
    metric: 'wpm', better: 'higher', unit: 'WPM', tag: 'Speed · Accuracy',
    blurb: 'Type the passage as fast and accurately as you can. Measured in WPM.',
    glow: '#0ea5e9', soft: '#f0f9ff',
    mp: { formats: ['race'], rankBy: 'score', liveKey: 'wpm', tagline: 'Simultaneous · typing', race: {} },
  },
};

/** Compact personal-best label using the game's unit + direction. */
export function formatPB(meta, pb) {
  if (!pb) return '—';
  const v = Math.round(pb.metric);
  const n = meta.better === 'lower' ? String(v) : v.toLocaleString();
  return n + ' ' + meta.unit;
}

export function mean(arr) {
  if (!arr.length) return null;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

export function stdDev(arr) {
  if (arr.length < 2) return null;
  const m = mean(arr);
  const variance = arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length;
  return Math.sqrt(variance);
}

/** Average metric over the last `days` days. */
export function movingAverage(runs, days = 7) {
  const cutoff = Date.now() - days * 864e5;
  const vals = runs.filter((r) => r.ts >= cutoff).map((r) => r.metric);
  return mean(vals);
}

/**
 * Full summary for a game. Returns nulls gracefully when there is no data.
 * {
 *   meta, count, pb, avg7, prevAvg7, avgDelta, stdev, consistency, last,
 *   trend: number[]  // recent metrics for a sparkline
 * }
 */
export async function summarize(game) {
  const meta = GAME_META[game];
  const runs = await getRuns(game);
  const pb = getPB(game);

  const avg7 = movingAverage(runs, 7);
  // Previous 7-day window (days 8–14) for the trend delta
  const now = Date.now();
  const prevWindow = runs.filter((r) => r.ts >= now - 14 * 864e5 && r.ts < now - 7 * 864e5).map((r) => r.metric);
  const prevAvg7 = mean(prevWindow);

  // Std-dev of raw per-attempt timings across the last 10 runs (attention steadiness)
  const recent = runs.slice(-10);
  const timings = recent.flatMap((r) => r.timings || []);
  const stdev = stdDev(timings);

  // Consistency score 0–100: lower stdev relative to mean timing = higher score
  let consistency = null;
  if (stdev != null) {
    const m = mean(timings) || 1;
    const cv = stdev / m; // coefficient of variation
    consistency = Math.max(0, Math.min(100, Math.round(100 * (1 - cv))));
  }

  const trend = runs.slice(-16).map((r) => r.metric);
  const avgDelta = avg7 != null && prevAvg7 != null ? avg7 - prevAvg7 : null;

  return {
    meta, runs, count: runs.length, pb,
    avg7, prevAvg7, avgDelta, stdev, consistency,
    last: runs[runs.length - 1] || null, trend,
  };
}

/** Per-tag average metric — the "correlation engine" (#Morning vs #Fatigued …). */
export async function tagCorrelation(game) {
  const runs = await getRuns(game);
  const map = new Map();
  for (const r of runs) {
    for (const tag of r.tags || []) {
      if (!map.has(tag)) map.set(tag, []);
      map.get(tag).push(r.metric);
    }
  }
  const rows = [...map.entries()].map(([tag, vals]) => ({
    tag, count: vals.length, avg: mean(vals),
  }));
  const better = GAME_META[game].better;
  rows.sort((a, b) => (better === 'lower' ? a.avg - b.avg : b.avg - a.avg));
  return rows;
}

/** Is `metric` an improvement over the stored PB? */
export function improvesPB(game, metric) {
  const pb = getPB(game);
  if (!pb) return true;
  return GAME_META[game].better === 'lower' ? metric < pb.metric : metric > pb.metric;
}
