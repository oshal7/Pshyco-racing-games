/* Local persistence: IndexedDB for full run logs, LocalStorage for fast-access
   personal bests, preferences, tags, and the recorded PB replay ("ghost").
   No external database — everything lives in the browser (PRD requirement). */

const DB_NAME = 'focusbench';
const DB_VERSION = 1;
const STORE = 'runs';
const LS = {
  pb: (g) => `fb.pb.${g}`,
  replay: (g) => `fb.replay.${g}`,
  prefs: 'fb.prefs',
  tags: 'fb.tags.recent',
  name: 'fb.name',
};

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { resolve(null); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const os = db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        os.createIndex('game', 'game', { unique: false });
        os.createIndex('game_ts', ['game', 'ts'], { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { console.warn('IndexedDB open failed', req.error); resolve(null); };
  });
  return dbPromise;
}

/* ---------------- Runs ---------------- */

/**
 * Save a completed run. Returns { isBest, pb }.
 * run = { game, ts, metric, better:'higher'|'lower', score, detail, timings, tags, replay }
 */
export async function saveRun(run) {
  run.ts = run.ts || Date.now();
  const db = await openDB();
  if (db) {
    await tx(db, 'readwrite', (store) => store.add(stripReplay(run)));
  } else {
    // Fallback: keep a capped log in localStorage
    const key = `fb.runs.${run.game}`;
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    arr.push(stripReplay(run));
    localStorage.setItem(key, JSON.stringify(arr.slice(-200)));
  }

  const prev = getPB(run.game);
  const isBest = !prev || isBetter(run.metric, prev.metric, run.better);
  if (isBest) {
    setPB(run.game, {
      metric: run.metric, score: run.score, ts: run.ts,
      detail: run.detail || {}, better: run.better,
    });
    if (run.replay && run.replay.length) setReplay(run.game, run.replay);
  }
  return { isBest, pb: getPB(run.game) };
}

function stripReplay(run) {
  const { replay, ...rest } = run; // replays are large; store only the PB replay in LS
  return rest;
}

export async function getRuns(game, { sinceDays = null } = {}) {
  const db = await openDB();
  let runs = [];
  if (db) {
    runs = await tx(db, 'readonly', (store) => {
      const idx = store.index('game');
      return idx.getAll(game);
    });
  } else {
    runs = JSON.parse(localStorage.getItem(`fb.runs.${game}`) || '[]');
  }
  runs.sort((a, b) => a.ts - b.ts);
  if (sinceDays != null) {
    const cutoff = Date.now() - sinceDays * 864e5;
    runs = runs.filter((r) => r.ts >= cutoff);
  }
  return runs;
}

export async function getAllRuns() {
  const games = ['aim', 'chimp', 'reaction'];
  const all = await Promise.all(games.map((g) => getRuns(g)));
  return all.flat().sort((a, b) => b.ts - a.ts);
}

export async function clearGame(game) {
  const db = await openDB();
  if (db) {
    await tx(db, 'readwrite', (store) => {
      const idx = store.index('game');
      const req = idx.openCursor(IDBKeyRange.only(game));
      req.onsuccess = () => {
        const cur = req.result;
        if (cur) { cur.delete(); cur.continue(); }
      };
      return req;
    });
  }
  localStorage.removeItem(`fb.runs.${game}`);
  localStorage.removeItem(LS.pb(game));
  localStorage.removeItem(LS.replay(game));
}

function tx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const req = fn(store);
    t.oncomplete = () => resolve(req && 'result' in req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    if (req && 'onsuccess' in req) req.onsuccess = () => {};
  });
}

/* ---------------- Personal bests ---------------- */

export function isBetter(a, b, better = 'higher') {
  if (b == null) return true;
  return better === 'lower' ? a < b : a > b;
}

export function getPB(game) {
  try { return JSON.parse(localStorage.getItem(LS.pb(game)) || 'null'); }
  catch { return null; }
}
export function setPB(game, pb) { localStorage.setItem(LS.pb(game), JSON.stringify(pb)); }

/* ---------------- Ghost replay ---------------- */

export function getReplay(game) {
  try { return JSON.parse(localStorage.getItem(LS.replay(game)) || 'null'); }
  catch { return null; }
}
export function setReplay(game, frames) {
  try { localStorage.setItem(LS.replay(game), JSON.stringify(frames)); } catch {}
}

/* ---------------- Prefs ---------------- */

export function getPrefs() {
  try { return JSON.parse(localStorage.getItem(LS.prefs) || '{}'); }
  catch { return {}; }
}
export function getPref(key, def = null) {
  const p = getPrefs();
  return key in p ? p[key] : def;
}
export function setPref(key, val) {
  const p = getPrefs();
  p[key] = val;
  localStorage.setItem(LS.prefs, JSON.stringify(p));
}

/* ---------------- Tags ---------------- */

const DEFAULT_TAGS = ['Morning', 'PostCoffee', 'Fatigued', 'Focused', 'Evening'];
export function getTags() {
  try {
    const saved = JSON.parse(localStorage.getItem(LS.tags) || 'null');
    return saved && saved.length ? saved : [...DEFAULT_TAGS];
  } catch { return [...DEFAULT_TAGS]; }
}
export function addTag(tag) {
  tag = tag.replace(/^#/, '').trim();
  if (!tag) return getTags();
  const tags = getTags();
  if (!tags.includes(tag)) tags.unshift(tag);
  localStorage.setItem(LS.tags, JSON.stringify(tags.slice(0, 12)));
  return getTags();
}

/* ---------------- Display name (for multiplayer) ---------------- */

const ADJ = ['Swift', 'Calm', 'Sharp', 'Zen', 'Rapid', 'Keen', 'Bright', 'Steady', 'Nova', 'Flux'];
const NOUN = ['Falcon', 'Otter', 'Comet', 'Lynx', 'Heron', 'Fox', 'Orca', 'Wren', 'Ibis', 'Puma'];
export function getName() {
  let n = localStorage.getItem(LS.name);
  if (!n) {
    n = ADJ[Math.floor(Math.random() * ADJ.length)] + ' ' + NOUN[Math.floor(Math.random() * NOUN.length)];
    localStorage.setItem(LS.name, n);
  }
  return n;
}
export function setName(n) {
  n = (n || '').trim().slice(0, 20);
  if (n) localStorage.setItem(LS.name, n);
  return getName();
}
