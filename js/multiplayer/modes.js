/* Multiplayer formats. A room match = a chosen GAME × a compatible FORMAT.
   `matchDescriptor(game, format)` resolves the pair into the shape the room state
   machine and lobby consume (ranking field, direction, live-progress key, …),
   pulling the game-specific bits from GAME_META[game].mp. */

import { GAME_META } from '../state/stats.js';

export const FORMATS = {
  race: {
    id: 'race', name: 'Speed Race', emoji: '🏁', sync: 'simultaneous',
    desc: 'Everyone plays the same seeded run at once — highest score wins.',
  },
  knockout: {
    id: 'knockout', name: 'Survival Knockout', emoji: '💀', sync: 'rounds',
    desc: 'Seeded rounds get harder each time. Miss and you are eliminated — last one standing wins.',
  },
  suddendeath: {
    id: 'suddendeath', name: 'Sudden Death', emoji: '⚡', sync: 'simultaneous',
    desc: 'Slate flips to emerald at one shared instant. Fastest valid click wins — click early and you are out.',
  },
};

/** Games that can be played in a room, with their supported formats. */
export function mpGames() {
  return Object.values(GAME_META).filter((m) => m.mp && m.mp.formats && m.mp.formats.length);
}

/** Resolve a (game, format) pair into a descriptor used across room + lobby. */
export function matchDescriptor(game, format) {
  const meta = GAME_META[game] || GAME_META.aim;
  const fmtId = FORMATS[format] ? format : meta.mp.formats[0];
  const fmt = FORMATS[fmtId];
  return {
    id: fmtId,
    game,
    formatName: fmt.name,
    formatEmoji: fmt.emoji,
    emoji: meta.emoji,
    gameName: meta.name,
    sync: fmt.sync,
    better: fmtId === 'suddendeath' ? 'lower' : meta.better,
    rankBy: meta.mp.rankBy,
    liveKey: meta.mp.liveKey,
    unit: meta.unit,
  };
}

/** Build the per-round game config for a match. round is 1-based. */
export function roundConfig(game, format, round, roomConfig = {}) {
  const meta = GAME_META[game] || GAME_META.aim;
  if (format === 'knockout') {
    const base = meta.mp.knockout || { startLevel: 3 };
    return { ...base, lives: 1, rounds: 1, startLevel: (base.startLevel || 3) + (round - 1) };
  }
  if (format === 'suddendeath') {
    return { trials: 1, suddenDeath: true, minWait: 2500, maxWait: 6000 };
  }
  // race
  const cfg = { ...(meta.mp.race || {}) };
  if (game === 'aim' && roomConfig.turnTimer) cfg.duration = roomConfig.turnTimer * 1000;
  return cfg;
}

/** Knockout survival threshold for a given round (cleared if metric >= this). */
export function knockoutTarget(game, round) {
  const meta = GAME_META[game] || GAME_META.aim;
  const base = (meta.mp.knockout && meta.mp.knockout.startLevel) || 3;
  return base + (round - 1);
}
