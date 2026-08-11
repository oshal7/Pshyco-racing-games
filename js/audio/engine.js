/* Web Audio synth engine.
   All sounds are generated programmatically — zero HTTP asset fetches, so there
   is never an audio-load delay (PRD requirement). A single AudioContext is
   lazily created and resumed on the first user gesture. */

let ctx = null;
let master = null;
let muted = false;

const NOTE = { // frequencies (Hz)
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0,
};
// Ascending pentatonic used for Chimp correct-steps
const PENTA = [NOTE.C4, NOTE.D4, NOTE.E4, NOTE.G4, NOTE.A4, NOTE.C5, NOTE.D5, NOTE.E5, NOTE.G5, NOTE.A5];

export function initAudio() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
  } catch (e) {
    console.warn('Web Audio unavailable', e);
  }
  return ctx;
}

/** Resume the context — call from a user-gesture handler. */
export function resumeAudio() {
  if (!ctx) initAudio();
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

export function setMuted(v) {
  muted = !!v;
  if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.now?.() ?? ctx.currentTime, 0.01);
}
export function isMuted() { return muted; }
export function toggleMuted() { setMuted(!muted); return muted; }

function now() { return ctx.currentTime; }

/** Core voice: an oscillator through an ADSR-ish gain envelope. */
function voice({ type = 'sine', freq = 440, freqEnd = null, dur = 0.15,
                 attack = 0.005, release = 0.08, gain = 0.3, glideShape = 'exp' } = {}) {
  if (!ctx || muted) return;
  const t = now();
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (freqEnd != null) {
    if (glideShape === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t + dur);
    else osc.frequency.linearRampToValueAtTime(freqEnd, t + dur);
  }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
  osc.connect(g); g.connect(master);
  osc.start(t);
  osc.stop(t + dur + release + 0.02);
}

/** Short filtered noise burst (for thumps / debris). */
function noise({ dur = 0.12, gain = 0.25, cutoff = 400, type = 'lowpass' } = {}) {
  if (!ctx || muted) return;
  const t = now();
  const frames = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filt = ctx.createBiquadFilter();
  filt.type = type; filt.frequency.value = cutoff;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filt); filt.connect(g); g.connect(master);
  src.start(t); src.stop(t + dur);
}

/* ---------------- Named cues ---------------- */

// Generic UI click
export function click() { voice({ type: 'triangle', freq: 620, dur: 0.03, gain: 0.14, release: 0.03 }); }

// Aim hit — dual-tone pitch slide 880Hz -> 1760Hz
export function hit() {
  voice({ type: 'sine', freq: 880, freqEnd: 1760, dur: 0.09, gain: 0.28, release: 0.06 });
  voice({ type: 'triangle', freq: 1320, dur: 0.05, gain: 0.08, release: 0.05 });
}

// Aim miss — sub-triangle thump 110Hz
export function miss() {
  voice({ type: 'triangle', freq: 130, freqEnd: 90, dur: 0.14, gain: 0.3, release: 0.1, glideShape: 'lin' });
  noise({ dur: 0.1, gain: 0.14, cutoff: 220 });
}

// Chimp correct step — ascending pentatonic per step index
export function step(i = 0) {
  const f = PENTA[Math.min(i, PENTA.length - 1)];
  voice({ type: 'sine', freq: f, dur: 0.16, gain: 0.26, release: 0.14 });
  voice({ type: 'sine', freq: f * 2, dur: 0.12, gain: 0.06, release: 0.1 });
}

// Chimp wrong tile
export function wrong() {
  voice({ type: 'sawtooth', freq: 180, freqEnd: 120, dur: 0.18, gain: 0.16, release: 0.12, glideShape: 'lin' });
}

// Reaction confirm — ultra-fast click pulse 1200Hz, ~15ms
export function reactConfirm() {
  voice({ type: 'square', freq: 1200, dur: 0.015, gain: 0.22, attack: 0.002, release: 0.02 });
}

// Reaction false start
export function falseStart() {
  voice({ type: 'sawtooth', freq: 320, freqEnd: 120, dur: 0.3, gain: 0.22, release: 0.15, glideShape: 'lin' });
  noise({ dur: 0.18, gain: 0.12, cutoff: 300 });
}

// Countdown tick (3..2..1) and the GO chime
export function countdownTick(n) {
  const f = n <= 1 ? 660 : 440;
  voice({ type: 'sine', freq: f, dur: 0.09, gain: 0.2, release: 0.08 });
}
export function go() {
  voice({ type: 'sine', freq: 880, freqEnd: 1320, dur: 0.14, gain: 0.3, release: 0.12 });
}

// Rank changes in multiplayer — ascending for overtaking, low thump for dropping
export function rankUp() {
  [660, 880, 1100].forEach((f, i) =>
    setTimeout(() => voice({ type: 'sine', freq: f, dur: 0.08, gain: 0.18, release: 0.06 }), i * 55));
}
export function rankDown() {
  voice({ type: 'triangle', freq: 200, freqEnd: 130, dur: 0.2, gain: 0.2, release: 0.12, glideShape: 'lin' });
}

// Victory fanfare
export function victory() {
  [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C5 * 2].forEach((f, i) =>
    setTimeout(() => voice({ type: 'sine', freq: f, dur: 0.18, gain: 0.24, release: 0.16 }), i * 110));
}
export function defeat() {
  [NOTE.E4, NOTE.D4, NOTE.C4].forEach((f, i) =>
    setTimeout(() => voice({ type: 'triangle', freq: f, dur: 0.22, gain: 0.2, release: 0.16 }), i * 150));
}

// New personal best sparkle
export function newBest() {
  [NOTE.G4, NOTE.C5, NOTE.E5, NOTE.G5].forEach((f, i) =>
    setTimeout(() => voice({ type: 'sine', freq: f, dur: 0.14, gain: 0.2, release: 0.14 }), i * 70));
}
