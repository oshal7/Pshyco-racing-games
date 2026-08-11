/* FocusBench entry point. */
import { route, setNotFound, startRouter, bootstrapQuery, navigate } from './router.js';
import { initAudio, resumeAudio, setMuted, toggleMuted, isMuted } from './audio/engine.js';
import { getPref, setPref } from './state/persistence.js';
import { el } from './util/dom.js';

/* ---- Audio: create on load, resume + unmute-state on first gesture ---- */
initAudio();
setMuted(getPref('muted', false));
if (getPref('muted', false)) document.body.classList.add('muted');

function firstGesture() {
  resumeAudio();
  window.removeEventListener('pointerdown', firstGesture);
  window.removeEventListener('keydown', firstGesture);
}
window.addEventListener('pointerdown', firstGesture);
window.addEventListener('keydown', firstGesture);

/* ---- Sound toggle ---- */
const soundBtn = document.getElementById('soundToggle');
soundBtn?.addEventListener('click', () => {
  resumeAudio();
  const m = toggleMuted();
  document.body.classList.toggle('muted', m);
  setPref('muted', m);
});

/* ---- Routes (lazy-loaded view modules) ---- */
route('/', async (ctx) => (await import('./views/home.js')).renderHome(ctx));
route('/play/:game', async (ctx) => (await import('./games/game-view.js')).renderGame(ctx));
route('/warmup', async (ctx) => (await import('./focus/warmup.js')).renderWarmup(ctx));
route('/stats', async (ctx) => (await import('./views/stats.js')).renderStats(ctx));
route('/rooms', async (ctx) => (await import('./multiplayer/lobby.js')).renderRoomsEntry(ctx));
route('/room/:code', async (ctx) => (await import('./multiplayer/lobby.js')).renderRoom(ctx));

setNotFound(({ main }) => {
  main.innerHTML = '';
  main.appendChild(
    el('div.view', {}, [
      el('div.empty', {}, [
        el('div.empty-emoji', {}, '🧭'),
        el('h2', {}, 'Lost focus?'),
        el('p.muted', {}, "That screen doesn't exist."),
        el('div.mt-6', {}, el('button.btn.btn--primary', { onclick: () => navigate('/') }, 'Back to games')),
      ]),
    ])
  );
});

bootstrapQuery();
startRouter();
