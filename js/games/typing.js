/* Typing Test — type the shown passage as fast and accurately as you can.
   Live WPM + accuracy; timer starts on the first keystroke. Seeded passage
   selection keeps a multiplayer race identical. metric = net WPM. */

import { el } from '../util/dom.js';
import { RunRecorder } from './game-base.js';
import { Rng, randomSeed } from '../util/rng.js';
import { PASSAGES } from './content.js';
import * as A from '../audio/engine.js';

export function createTypingGame(container, opts = {}) {
  const cfg = Object.assign({}, opts.config);
  const seed = opts.seed != null ? opts.seed : randomSeed();
  const rng = new Rng(seed);
  const passage = cfg.passage || rng.pick(PASSAGES);
  const rec = new RunRecorder();

  const stage = el('div.stage.stage--typing');
  const hud = el('div.hud', {}, [
    hudCell('WPM', '0', 'wpm'),
    hudCell('Accuracy', '100%', 'acc'),
    hudCell('Progress', '0%', 'prog'),
  ]);
  const passEl = el('div.type-passage');
  const input = el('input.type-input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Type here' });
  const hint = el('div.type-hint.muted', {}, 'Start typing to begin the timer.');
  const panel = el('div.type-panel', {}, [passEl, hint, input]);
  stage.append(hud, panel);
  container.appendChild(stage);

  const chars = passage.split('');
  const spans = chars.map((c) => el('span.tc', {}, c));
  spans[0]?.classList.add('cur');
  passEl.append(...spans);

  let startedAt = 0, ended = false, timerId = 0;

  function setHud(k, v) { const n = hud.querySelector(`[data-k="${k}"] .hud-v`); if (n) n.textContent = v; }

  function stats(typed) {
    let correct = 0;
    for (let i = 0; i < typed.length; i++) if (typed[i] === chars[i]) correct++;
    const minutes = startedAt ? Math.max(1 / 60, (performance.now() - startedAt) / 60000) : 1 / 60;
    const wpm = Math.round((correct / 5) / minutes);
    const acc = typed.length ? Math.round((correct / typed.length) * 100) : 100;
    const prog = Math.round((typed.length / chars.length) * 100);
    return { correct, wpm, acc, prog };
  }

  function onInput() {
    if (ended) return;
    let typed = input.value;
    if (typed.length > chars.length) { typed = typed.slice(0, chars.length); input.value = typed; }
    if (!startedAt && typed.length) { startedAt = performance.now(); hint.textContent = ''; tick(); }

    // Render per-char state
    for (let i = 0; i < spans.length; i++) {
      const s = spans[i];
      s.classList.remove('ok', 'bad', 'cur');
      if (i < typed.length) s.classList.add(typed[i] === chars[i] ? 'ok' : 'bad');
      else if (i === typed.length) s.classList.add('cur');
    }

    const st = stats(typed);
    setHud('wpm', String(st.wpm)); setHud('acc', st.acc + '%'); setHud('prog', st.prog + '%');
    opts.onProgress?.({ wpm: st.wpm, progress: st.prog });

    if (typed.length >= chars.length) end();
  }

  function tick() {
    timerId = setInterval(() => {
      if (ended || !startedAt) return;
      const st = stats(input.value);
      setHud('wpm', String(st.wpm));
      opts.onProgress?.({ wpm: st.wpm, progress: st.prog });
    }, 400);
  }

  function end() {
    if (ended) return; ended = true; clearInterval(timerId);
    input.blur(); input.disabled = true;
    const st = stats(input.value);
    A.newBest();
    opts.onEnd?.({
      metric: st.wpm, better: 'higher', score: st.wpm,
      detail: { wpm: st.wpm, accuracy: st.acc, chars: input.value.length },
      timings: [], replay: [], seed,
    });
  }

  return {
    stage,
    start() { rec.reset(); input.addEventListener('input', onInput); setTimeout(() => input.focus(), 40); },
    forceEnd: end,
    destroy() { ended = true; clearInterval(timerId); input.removeEventListener('input', onInput); stage.remove(); },
    getState: () => ({}),
  };
}

function hudCell(label, value, key) {
  return el('div.hud-cell', { dataset: { k: key } }, [el('div.hud-k', {}, label), el('div.hud-v', {}, value)]);
}
