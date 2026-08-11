/* Hash-based router for the static SPA.
   Routes:
     #/                     home
     #/play/:game           solo game (aim | chimp | reaction)
     #/warmup               3-minute warm-up stack
     #/stats                personal analytics
     #/rooms                multiplayer lobby entry (create / join)
     #/room/:code           inside a room
*/

const routes = [];
let notFound = null;
let current = null; // { cleanup, path }

export function route(pattern, handler) {
  // pattern like '/play/:game' -> regex + param names
  const names = [];
  const rx = new RegExp(
    '^' +
      pattern.replace(/:[^/]+/g, (m) => {
        names.push(m.slice(1));
        return '([^/]+)';
      }) +
      '/?$'
  );
  routes.push({ rx, names, handler });
}

export function setNotFound(handler) { notFound = handler; }

export function navigate(path) {
  if (getPath() === path) { render(); return; }
  location.hash = '#' + path;
}

export function getPath() {
  const h = location.hash.replace(/^#/, '');
  return h || '/';
}

/** Parse the "?room=CODE" query on first load and convert to a route. */
export function bootstrapQuery() {
  const params = new URLSearchParams(location.search);
  const room = params.get('room');
  if (room && !location.hash) {
    // Clean the query from the URL bar (keeps invite links tidy after landing)
    history.replaceState(null, '', location.pathname + '#/room/' + encodeURIComponent(room));
  }
}

async function render() {
  const path = getPath();

  // Tear down previous view
  if (current && typeof current.cleanup === 'function') {
    try { current.cleanup(); } catch (e) { console.warn('cleanup error', e); }
  }
  current = null;

  const main = document.getElementById('main');
  main.scrollTo?.(0, 0);
  window.scrollTo(0, 0);

  for (const r of routes) {
    const match = path.match(r.rx);
    if (match) {
      const params = {};
      r.names.forEach((n, i) => (params[n] = decodeURIComponent(match[i + 1])));
      updateNav(path);
      const result = await r.handler({ main, params, path });
      current = { cleanup: result && result.cleanup, path };
      main.focus?.({ preventScroll: true });
      return;
    }
  }
  updateNav(path);
  if (notFound) notFound({ main, path });
}

function updateNav(path) {
  const links = document.querySelectorAll('.app-nav a');
  links.forEach((a) => a.classList.remove('active'));
  let key = 'home';
  if (path.startsWith('/stats')) key = 'stats';
  else if (path.startsWith('/rooms') || path.startsWith('/room/')) key = 'rooms';
  const active = document.querySelector(`.app-nav a[data-nav="${key}"]`);
  active && active.classList.add('active');
}

export function startRouter() {
  window.addEventListener('hashchange', render);
  render();
}
