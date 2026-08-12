# FocusBench 🎯🧠⚡

A hyper-responsive, **serverless** cognitive self-testing suite for focus
calibration and flow-state reset — plus real-time **peer-to-peer multiplayer
rooms**. Inspired by Human Benchmark, built to run 100% statically on GitHub
Pages with **zero backend**.

Three fast games, personal-best tracking with ghost replays, a 3-minute warm-up
stack, and live P2P competition over WebRTC — no server, no sign-up, no build
step.

---

## Games

Eight cognitive tests, inspired by the Human Benchmark suite:

| Game | Tests | Mechanic |
| --- | --- | --- |
| **🎯 Precision Aim & Target Drift** | precision · speed | Pop drifting, shrinking targets on a canvas. Particle bursts, combos, floating score popups. |
| **🧠 Dynamic Chimp & Spatial Memory** | working memory · spatial | Numbers 1…N flash then blank — recall the ascending order. 3D tile flips, emerald glow, pentatonic tones. Grid grows each level. |
| **⚡ Micro-Reaction & Delta Precision** | reflex | Slate blue flips to emerald green — click the instant it does. False-start detection, delta-vs-PB tracking. |
| **🟪 Sequence Memory** | pattern memory | A growing sequence of tiles flashes — repeat it in order. |
| **🖼️ Visual Memory** | spatial memory | Squares flash on a growing grid; remember and pick them back. |
| **🔢 Number Memory** | digit span | A number flashes then vanishes — type it back, one more digit each level. |
| **📖 Verbal Memory** | recognition memory | Words stream by; mark each SEEN or NEW. Three lives. |
| **⌨️ Typing Test** | speed · accuracy | Type the passage; live WPM and accuracy. |

## Focus & self-competition features

- **Personal best vs. 7-day moving average** — measures true cognitive stability over lucky outliers.
- **Standard-deviation consistency score** — low variance = calm, steady attentional control.
- **👻 Ghost / shadow replay** — race a semi-transparent replay of your personal-best run (Aim & Reaction).
- **Session pre-tags** (`#Morning`, `#PostCoffee`, `#Fatigued`, …) with a per-tag **correlation engine** in Stats.
- **3-minute Pre-Work Warm-Up Stack** — 30 s Aim → 5 Chimp rounds → 5 Reaction attempts → one composite "focus primed" score.

## Multiplayer rooms (P2P)

Serverless rooms over **WebRTC DataChannels (PeerJS)**. The host creates a
6-character room code; peers connect directly to the host, who acts as the
**authoritative state engine** for timing and synchronized starts. Seeded
matches guarantee every player faces identical grids/targets.

A room match is a **game × format**. The host picks any game and a compatible
format:

- **🏁 Speed Race** — everyone plays the same seeded run at once; highest score wins. (all games)
- **💀 Survival Knockout** — seeded rounds get harder; miss and you're eliminated into **Spectator Mode**; last one standing wins. (memory/level games)
- **⚡ Sudden Death** — one shared flip instant; fastest valid click wins; click early and you're out. (reaction)

Shareable invite links (`?room=CODE`), live leaderboard sidebar with rank-change
audio cues, readiness states, and a podium finish.

---

## Run locally

No build step, no dependencies. Serve the folder over HTTP (ES modules need a
server — opening `index.html` via `file://` won't work):

```bash
python3 -m http.server 8000
# then open http://localhost:8000/
```

To test **multiplayer** locally, open two browser windows/profiles, create a
room in one, and paste the invite link (or code) into the other.

## Deploy to GitHub Pages

1. Push to the `main` branch.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) publishes the repo root
   on every push to `main`.

The app uses only relative paths, so it works under
`https://<user>.github.io/<repo>/`.

---

## Architecture

- **Vanilla JS + ES modules** — no framework, no bundler. A tiny hash router
  (`js/router.js`) mounts views; a minimal `el()` helper (`js/util/dom.js`)
  builds DOM.
- **Web Audio API** (`js/audio/engine.js`) — every sound (hit slides, miss
  thumps, pentatonic steps, countdowns, rank tones) is synthesized in-browser.
  No audio assets, no fetch latency.
- **IndexedDB + LocalStorage** (`js/state/`) — run logs, personal bests, ghost
  replays, prefs, and tags. Stats module computes PB, 7-day average,
  std-deviation, and tag correlation.
- **Deterministic seeded RNG** (`js/util/rng.js`, mulberry32) — the host
  broadcasts a `roomSeed`; every peer derives identical target coordinates and
  grid layouts, so seeded matches sync without streaming positions.
- **PeerJS transport** (`js/multiplayer/`) — a host-centred star mesh. The
  PeerJS library is vendored in `vendor/` so the app is self-contained; only the
  public signaling **broker** is contacted at runtime to bootstrap connections.

### Self-hosted signaling broker (optional)

By default FocusBench uses PeerJS's free public broker for the WebRTC handshake.
To point at your own [PeerServer](https://github.com/peers/peerjs-server) — no
code changes needed:

```js
// in the browser console, then reload:
localStorage.setItem('fb.peerserver', JSON.stringify({ host: 'your.host', port: 443, path: '/myapp', secure: true }));
```

…or append `?peer=host:port:path` to the URL.

---

## Project layout

```
index.html                 App shell (loads vendored PeerJS + module entry)
css/                       tokens · base · components · games · multiplayer
js/
  main.js  router.js
  util/    dom · format · rng · emitter
  audio/   engine (Web Audio synth)
  state/   persistence (IndexedDB/LS) · stats
  games/   game-base · aim · chimp · reaction · game-view
  focus/   warmup
  views/   home · stats
  multiplayer/  peer · room · lobby · modes
vendor/peerjs.min.js
.github/workflows/deploy.yml
```

Built to the FocusBench PRD (Peer-to-Peer & GitHub Pages Edition).
