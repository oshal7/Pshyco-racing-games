/* Deterministic seeded RNG.
   The multiplayer host broadcasts a `roomSeed`; every peer derives an identical
   sequence of target coordinates / grid layouts from it, so seeded matches are
   perfectly synchronized without streaming positions over the wire. */

/** mulberry32 — fast, decent-quality 32-bit PRNG. Returns a function -> [0,1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash a string into a 32-bit unsigned int (for turning room codes into seeds). */
export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A small stateful RNG object with convenience methods. */
export class Rng {
  constructor(seed) {
    this.next = mulberry32(typeof seed === 'string' ? hashSeed(seed) : (seed >>> 0));
  }
  float(min = 0, max = 1) { return min + (max - min) * this.next(); }
  int(min, max) { return Math.floor(this.float(min, max + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  /** Fisher–Yates shuffle (in place) — deterministic for the seed. */
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
}

/** Generate a random room seed (used by the host at match start). */
export function randomSeed() {
  return (Math.random() * 0xffffffff) >>> 0;
}
