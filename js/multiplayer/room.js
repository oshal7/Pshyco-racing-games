/* Room — authoritative P2P room state machine on top of PeerSession.

   The Host holds the single source of truth (`state`) and orchestrates the
   match; clients mirror the broadcast state and run their own seeded game
   instances, streaming progress/results back to the Host. UI (lobby.js)
   subscribes to Room events and never talks to PeerSession directly.

   Room events:
     'state'   (state)                 room state changed → re-render
     'start'   ({mode,config,seed,round}) begin a (new) round locally
     'gameover'({ranking, winnerId})   match finished
     'notice'  (text, kind)            transient message for a toast
     'closed'  (reason)                connection ended
*/

import { Emitter } from '../util/emitter.js';
import { PeerSession } from './peer.js';
import { matchDescriptor, roundConfig, knockoutTarget } from './modes.js';
import { GAME_META } from '../state/stats.js';
import { randomSeed } from '../util/rng.js';
import { getName } from '../state/persistence.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no ambiguous 0/O/1/I
export function genRoomCode(len = 6) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

export class Room extends Emitter {
  constructor({ isHost, code }) {
    super();
    this.isHost = isHost;
    this.code = code.toUpperCase();
    this.name = getName();
    this.session = new PeerSession({ isHost, code: this.code });
    this.me = null; // our peerId
    this._progressTimer = 0;
    this._dirty = false;

    this.state = {
      code: this.code,
      hostId: null,
      game: 'aim',
      format: 'race',
      config: { turnTimer: 30, capacity: 8 },
      phase: 'lobby', // lobby | countdown | playing | gameover
      round: 0,
      seed: null,
      players: {},   // peerId -> player
      ranking: [],
      winnerId: null,
    };
  }

  /** Resolve the current (game, format) into a descriptor. */
  get desc() { return matchDescriptor(this.state.game, this.state.format); }

  /* -------------------- lifecycle -------------------- */

  async connect() {
    this.session.on('error', (err) => this._onError(err));
    this.session.on('message', (peerId, msg) => this._onMessage(peerId, msg));

    if (this.isHost) {
      await this.session.start();
      this.me = this.session.id;
      this.state.hostId = this.me;
      this._addPlayer(this.me, this.name, true);
      this.session.on('peer:join', (pid) => this._onPeerJoin(pid));
      this.session.on('peer:leave', (pid) => this._onPeerLeave(pid));
      this._pushState();
    } else {
      await this.session.start();
      this.me = this.session.id;
      this.session.on('host:close', () => this.emit('closed', 'The host left — the room is closed.'));
      await this.session.connectToHost();
      this.session.toHost({ t: 'join', name: this.name });
    }
    return this;
  }

  leave() {
    try { if (!this.isHost) this.session.toHost({ t: 'leave' }); } catch {}
    this.session.destroy();
  }

  get players() { return Object.values(this.state.players); }
  get me_player() { return this.state.players[this.me]; }
  get amHost() { return this.isHost; }

  inviteLink() {
    const base = location.origin + location.pathname;
    return `${base}?room=${this.code}`;
  }

  /* -------------------- host: room controls -------------------- */

  setGame(game) {
    if (!this.isHost) return;
    const meta = GAME_META[game];
    if (!meta) return;
    this.state.game = game;
    // Snap the format to one the new game supports.
    if (!meta.mp.formats.includes(this.state.format)) this.state.format = meta.mp.formats[0];
    this._resetReady(); this._pushState();
  }
  setFormat(format) { if (!this.isHost) return; this.state.format = format; this._resetReady(); this._pushState(); }
  setConfig(patch) { if (!this.isHost) return; Object.assign(this.state.config, patch); this._pushState(); }

  toggleReady() {
    const p = this.me_player;
    if (!p) return;
    const ready = !p.ready;
    if (this.isHost) { p.ready = ready; this._pushState(); }
    else this.session.toHost({ t: 'ready', ready });
  }

  canStart() {
    const active = this.players.filter((p) => p.status !== 'left');
    return this.isHost && active.length >= 2 && active.every((p) => p.ready || p.isHost);
  }

  startMatch() {
    if (!this.isHost) return;
    this.players.forEach((p) => { p.status = 'active'; p.result = null; p.progress = null; p.done = false; p.rank = null; p.score = 0; p.level = 0; });
    this.state.round = 0;
    this._startRound();
  }

  _startRound() {
    const { game, format } = this.state;
    this.state.round += 1;
    this.state.seed = randomSeed();
    this.state.phase = 'playing';
    const config = roundConfig(game, format, this.state.round, this.state.config);
    this.state._roundConfig = config;

    this.players.forEach((p) => { if (p.status === 'active') { p.done = false; p.result = null; p.progress = null; } });

    const payload = { game, format, config, seed: this.state.seed, round: this.state.round };
    this.session.broadcast({ t: 'start', payload });
    this._pushState();
    // Host plays too
    this.emit('start', payload);
  }

  /* -------------------- play reporting (from local game) -------------------- */

  reportProgress(data) {
    if (this.isHost) { this._applyProgress(this.me, data); this._throttledState(); }
    else this.session.toHost({ t: 'progress', data });
  }

  reportResult(result) {
    if (this.isHost) this._applyResult(this.me, result);
    else this.session.toHost({ t: 'result', result });
  }

  /* -------------------- host: message + state handling -------------------- */

  _onMessage(peerId, msg) {
    if (this.isHost) {
      switch (msg.t) {
        case 'join': this._setName(peerId, msg.name); break;
        case 'ready': { const p = this.state.players[peerId]; if (p) { p.ready = !!msg.ready; this._pushState(); } break; }
        case 'progress': this._applyProgress(peerId, msg.data); this._throttledState(); break;
        case 'result': this._applyResult(peerId, msg.result); break;
        case 'leave': this._onPeerLeave(peerId); break;
      }
    } else {
      switch (msg.t) {
        case 'welcome': this.me = msg.id || this.me; this.state = msg.state; this.emit('state', this.state); break;
        case 'state': this.state = msg.state; this.emit('state', this.state); break;
        case 'start': this.emit('start', msg.payload); break;
        case 'gameover': this.state = msg.state; this.emit('state', this.state); this.emit('gameover', { ranking: msg.ranking, winnerId: msg.winnerId }); break;
      }
    }
  }

  _onPeerJoin(peerId) {
    // Capacity guard
    const active = this.players.filter((p) => p.status !== 'left').length;
    if (active >= (this.state.config.capacity || 8)) {
      this.session.send(peerId, { t: 'state', state: this.state }); // they'll see it's full; keep simple
    }
    this._addPlayer(peerId, 'Guest', false);
    // Send welcome with their id + full state
    this.session.send(peerId, { t: 'welcome', id: peerId, state: this.state });
    this._pushState();
  }

  _onPeerLeave(peerId) {
    const p = this.state.players[peerId];
    if (!p) return;
    if (this.state.phase === 'playing') { p.status = 'left'; p.done = true; this._checkRoundComplete(); }
    else delete this.state.players[peerId];
    this.emit('notice', (p.name || 'A player') + ' left', 'warn');
    this._pushState();
  }

  _addPlayer(peerId, name, isHost) {
    if (this.state.players[peerId]) return;
    this.state.players[peerId] = {
      id: peerId, name, isHost, ready: !!isHost,
      status: 'active', score: 0, level: 0, progress: null, done: false, result: null, rank: null,
      order: Object.keys(this.state.players).length,
    };
  }
  _setName(peerId, name) {
    const p = this.state.players[peerId];
    if (p) { p.name = (name || 'Guest').slice(0, 20); this.emit('notice', p.name + ' joined', 'ok'); this._pushState(); }
  }
  _resetReady() { this.players.forEach((p) => { if (!p.isHost) p.ready = false; }); }

  _applyProgress(peerId, data) {
    const p = this.state.players[peerId];
    if (!p || p.status !== 'active') return;
    p.progress = data;
    const mode = this.desc;
    if (data && data[mode.liveKey] != null) p[mode.rankBy] = data[mode.liveKey];
    if (data && data.score != null) p.score = data.score;
    if (data && data.level != null) p.level = data.level;
    this._recomputeLiveRanks();
  }

  _applyResult(peerId, result) {
    const p = this.state.players[peerId];
    if (!p) return;
    p.result = result;
    p.done = true;
    p.metric = result.metric;
    p.score = result.score ?? p.score;
    if (result.detail && result.detail.maxLevel != null) p.level = result.detail.maxLevel;
    this._pushState();
    this._checkRoundComplete();
  }

  _recomputeLiveRanks() {
    const mode = this.desc;
    const active = this.players.filter((p) => p.status === 'active');
    active.sort((a, b) => mode.better === 'lower'
      ? (a[mode.rankBy] ?? 1e9) - (b[mode.rankBy] ?? 1e9)
      : (b[mode.rankBy] ?? -1) - (a[mode.rankBy] ?? -1));
    active.forEach((p, i) => (p.rank = i + 1));
  }

  _checkRoundComplete() {
    const active = this.players.filter((p) => p.status === 'active');
    if (!active.length) return;
    if (!active.every((p) => p.done)) return;
    this._resolveRound();
  }

  _resolveRound() {
    const mode = this.desc;

    if (mode.id === 'knockout') {
      // Survivors are those who cleared this round's grid (metric >= level target).
      const targetLevel = knockoutTarget(this.state.game, this.state.round);
      const survivors = [];
      this.players.forEach((p) => {
        if (p.status !== 'active') return;
        const cleared = p.result && p.result.metric >= targetLevel;
        if (cleared) survivors.push(p);
        else p.status = 'eliminated';
      });
      // Edge cases: nobody cleared → those who reached the highest level survive.
      if (!survivors.length) {
        const best = Math.max(...this.players.filter((p) => p.result).map((p) => p.result.metric));
        this.players.forEach((p) => {
          if (p.result && p.result.metric === best) { p.status = 'active'; survivors.push(p); }
        });
      }
      const stillIn = this.players.filter((p) => p.status === 'active');
      if (stillIn.length <= 1) return this._gameOver();
      // Next round after a short breather
      this.emit('notice', 'Round ' + this.state.round + ' — ' + stillIn.length + ' remain', 'ok');
      setTimeout(() => this._startRound(), 1400);
      this._pushState();
      return;
    }

    // Single-round modes (sprint, sudden death)
    this._gameOver();
  }

  _gameOver() {
    const mode = this.desc;
    const ranked = this.players
      .filter((p) => p.result || p.status === 'eliminated')
      .map((p) => ({ p, metric: p.result ? p.result.metric : (mode.better === 'lower' ? 1e9 : -1) }));
    // Eliminated players rank by the round they went out (kept simple: by metric)
    ranked.sort((a, b) => mode.better === 'lower' ? a.metric - b.metric : b.metric - a.metric);
    ranked.forEach((r, i) => (r.p.rank = i + 1));
    this.state.ranking = ranked.map((r) => r.p.id);
    this.state.winnerId = ranked.length ? ranked[0].p.id : null;
    this.state.phase = 'gameover';
    this.session.broadcast({ t: 'gameover', state: this.state, ranking: this.state.ranking, winnerId: this.state.winnerId });
    this.emit('state', this.state);
    this.emit('gameover', { ranking: this.state.ranking, winnerId: this.state.winnerId });
  }

  /** Host: return to lobby for a rematch. */
  backToLobby() {
    if (!this.isHost) return;
    this.state.phase = 'lobby';
    this.state.round = 0; this.state.ranking = []; this.state.winnerId = null;
    this.players.forEach((p) => { p.status = 'active'; p.ready = !!p.isHost; p.result = null; p.progress = null; p.done = false; p.rank = null; p.score = 0; p.level = 0; });
    this._pushState();
  }

  /* -------------------- broadcast helpers -------------------- */

  _pushState() {
    if (this.isHost) this.session.broadcast({ t: 'state', state: this.state });
    this.emit('state', this.state);
  }
  _throttledState() {
    this._dirty = true;
    if (this._progressTimer) return;
    this._progressTimer = setTimeout(() => {
      this._progressTimer = 0;
      if (this._dirty) { this._dirty = false; this._pushState(); }
    }, 180);
  }

  _onError(err) {
    const code = err && err.type;
    let msg = err && err.message ? err.message : 'Connection error';
    if (code === 'unavailable-id') msg = 'That room code is already hosting. Try creating a new room.';
    if (code === 'peer-unavailable') msg = "That room isn't open. Check the code with the host.";
    this.emit('notice', msg, 'err');
    if (!this.me || code === 'unavailable-id' || code === 'peer-unavailable') this.emit('closed', msg);
  }
}
