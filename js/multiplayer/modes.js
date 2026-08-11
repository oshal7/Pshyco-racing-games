/* Multiplayer game-mode definitions (PRD §4).
   Each mode pairs a synchronization style with one of the three games and a
   ranking rule. Host orchestration in room.js reads these descriptors. */

export const MODES = {
  sprint: {
    id: 'sprint',
    name: 'Speed Sprint',
    game: 'aim',
    emoji: '🎯',
    tagline: 'Simultaneous · aim',
    blurb: 'Everyone pops seeded targets at the same time. Live progress bars on the edges; highest score wins.',
    sync: 'simultaneous',
    rounds: 1,
    rankBy: 'score', better: 'higher',
    liveKey: 'score',
    config: { duration: 30000 },
  },
  knockout: {
    id: 'knockout',
    name: 'Survival Knockout',
    game: 'chimp',
    emoji: '🧠',
    tagline: 'Turn-based · memory',
    blurb: 'Seeded memory grids expand each round. Miss the sequence and you are eliminated — last mind standing wins.',
    sync: 'rounds',
    rounds: 99, // continues until one remains
    rankBy: 'level', better: 'higher',
    liveKey: 'level',
    config: { startLevel: 4, lives: 1, rounds: 1 }, // one grid per round, no second chance
  },
  suddendeath: {
    id: 'suddendeath',
    name: 'Sudden Death',
    game: 'reaction',
    emoji: '⚡',
    tagline: 'Synchronized · reflex',
    blurb: 'Slate flips to emerald at one shared instant. Fastest valid click wins — click early and you are out.',
    sync: 'simultaneous',
    rounds: 1,
    rankBy: 'metric', better: 'lower',
    liveKey: 'done',
    config: { trials: 1, suddenDeath: true, minWait: 2500, maxWait: 6000 },
  },
};

export const MODE_LIST = Object.values(MODES);
