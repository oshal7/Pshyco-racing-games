/* Shared game infrastructure: a run recorder (feeds ghost replay + MP sync),
   a countdown overlay, and a requestAnimationFrame loop helper.

   Every game is a factory: createXGame(container, opts) -> controller.
   Controller contract:
     start()            begin play (after any countdown)
     destroy()          tear down listeners / raf / timers
   Opts (all optional):
     seed               deterministic seed for MP-synchronized layouts
     config             game-specific settings
     ghost              recorded PB frames to overlay
     onProgress(state)  streamed during play (MP score sharing)
     onEnd(result)      { metric, better, score, detail, timings, replay }
*/

import { el } from '../util/dom.js';
import * as A from '../audio/engine.js';

/** Records timestamped frames for ghost replay. Keep it light. */
export class RunRecorder {
  constructor() { this.frames = []; this.t0 = performance.now(); this.events = []; }
  reset() { this.frames = []; this.events = []; this.t0 = performance.now(); }
  now() { return performance.now() - this.t0; }
  frame(data) { this.frames.push({ t: Math.round(this.now()), ...data }); }
  event(type, data = {}) { this.events.push({ t: Math.round(this.now()), type, ...data }); }
  /** Downsample to keep localStorage small. */
  export(maxFrames = 900) {
    let frames = this.frames;
    if (frames.length > maxFrames) {
      const stride = Math.ceil(frames.length / maxFrames);
      frames = frames.filter((_, i) => i % stride === 0);
    }
    return { frames, events: this.events };
  }
}

/** A rAF loop that provides delta time (ms) and total elapsed. */
export class Loop {
  constructor(fn) { this.fn = fn; this.raf = 0; this.last = 0; this.elapsed = 0; this.running = false; }
  start() {
    this.running = true; this.last = performance.now();
    const tick = (t) => {
      if (!this.running) return;
      const dt = Math.min(50, t - this.last);
      this.last = t; this.elapsed += dt;
      this.fn(dt, this.elapsed);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
}

/**
 * Show a 3-2-1-GO countdown inside `container`. Resolves when done.
 * Plays audio ticks. Returns a promise + an abort() to cancel early.
 */
export function countdown(container, { from = 3, sound = true } = {}) {
  let aborted = false;
  const overlay = el('div.countdown-overlay', {}, el('div.countdown-num', {}, String(from)));
  container.appendChild(overlay);
  const num = overlay.querySelector('.countdown-num');

  const promise = new Promise((resolve) => {
    let n = from;
    const tick = () => {
      if (aborted) return;
      if (n > 0) {
        num.textContent = String(n);
        num.classList.remove('pop'); void num.offsetWidth; num.classList.add('pop');
        if (sound) A.countdownTick(n);
        n--;
        setTimeout(tick, 700);
      } else {
        num.textContent = 'GO';
        num.classList.add('go');
        if (sound) A.go();
        setTimeout(() => { overlay.remove(); resolve(); }, 450);
      }
    };
    tick();
  });

  return { promise, abort() { aborted = true; overlay.remove(); } };
}

/** Small helper to build a floating "+score" popup at (x,y) within a positioned parent. */
export function floatText(parent, x, y, text, kind = 'good') {
  const node = el('div.float-text', { class: 'float-text float-' + kind }, text);
  node.style.left = x + 'px';
  node.style.top = y + 'px';
  parent.appendChild(node);
  setTimeout(() => node.remove(), 750);
}
