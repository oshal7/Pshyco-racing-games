/* Multiplayer UI: the rooms entry page, the room lobby, the live in-game
   overlay (leaderboard + spectator mode), and the results screen.
   All game state comes from a Room instance; this module owns the DOM. */

import { el, mount } from '../util/dom.js';
import { navigate } from '../router.js';
import { Room, genRoomCode } from './room.js';
import { FORMATS, matchDescriptor, mpGames } from './modes.js';
import { GAME_META } from '../state/stats.js';
import { createAimGame } from '../games/aim.js';
import { createChimpGame } from '../games/chimp.js';
import { createReactionGame } from '../games/reaction.js';
import { createSequenceGame } from '../games/sequence.js';
import { createVisualGame } from '../games/visual.js';
import { createNumberGame } from '../games/number.js';
import { createVerbalGame } from '../games/verbal.js';
import { createTypingGame } from '../games/typing.js';
import { countdown } from '../games/game-base.js';
import { getName, setName } from '../state/persistence.js';
import { toast } from '../ui/overlay.js';
import { ordinal } from '../util/format.js';
import * as A from '../audio/engine.js';

const FACTORY = {
  aim: createAimGame, chimp: createChimpGame, reaction: createReactionGame,
  sequence: createSequenceGame, visual: createVisualGame, number: createNumberGame,
  verbal: createVerbalGame, typing: createTypingGame,
};
const HOST_KEY = 'fb.host';

/* ============================ Rooms entry ============================ */

export function renderRoomsEntry({ main }) {
  let joinCode = '';
  const nameVal = { v: getName() };

  const nameField = el('div.field', {}, [
    el('label', {}, 'Your display name'),
    el('input.input', { value: nameVal.v, maxlength: '20', oninput: (e) => (nameVal.v = e.target.value) }),
  ]);

  mount(main, el('div.view', {}, [
    el('div.section-head', {}, el('div', {}, [
      el('div.eyebrow', {}, 'Peer-to-peer · serverless'),
      el('h1.page-title', {}, 'Multiplayer rooms'),
      el('p.page-sub', {}, 'Create a room and share the link, or join with a code. Games run directly browser-to-browser over WebRTC — no server, no sign-up.'),
    ])),

    el('div.rooms-grid', {}, [
      el('div.card.card--pad', {}, [
        el('div.rooms-emoji', {}, '➕'),
        el('h2', {}, 'Create a room'),
        el('p.muted', {}, 'You become the host. Pick any game and format, and invite up to 8 players.'),
        nameField,
        el('button.btn.btn--primary.btn--block.mt-4', {
          onclick: () => {
            setName(nameVal.v);
            const code = genRoomCode();
            sessionStorage.setItem(HOST_KEY, code);
            navigate('/room/' + code);
          },
        }, 'Create room →'),
      ]),

      el('div.card.card--pad', {}, [
        el('div.rooms-emoji', {}, '🔑'),
        el('h2', {}, 'Join a room'),
        el('p.muted', {}, 'Enter the 6-character code the host shared.'),
        el('div.field.mt-4', {}, [
          el('label', {}, 'Room code'),
          el('input.input.mono', {
            placeholder: 'ABC123', maxlength: '6',
            oninput: (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); joinCode = e.target.value; },
            onkeydown: (e) => { if (e.key === 'Enter') doJoin(); },
          }),
        ]),
        el('button.btn.btn--dark.btn--block.mt-4', { onclick: doJoin }, 'Join room'),
      ]),
    ]),

    el('div.card.card--pad.mt-6', {}, [
      el('div.eyebrow', {}, 'Match formats'),
      el('div.mode-list.mt-4', {}, Object.values(FORMATS).map((f) => el('div.mode-row', {}, [
        el('div.mode-emoji', {}, f.emoji),
        el('div', {}, [
          el('div.row.center.gap-2', {}, [el('b', {}, f.name), el('span.badge', {}, f.sync)]),
          el('p.muted', { style: { fontSize: 'var(--fs-sm)', marginTop: '2px' } }, f.desc),
        ]),
      ]))),
      el('p.muted.mt-4', { style: { fontSize: 'var(--fs-sm)' } }, 'The host picks any game and a compatible format in the lobby.'),
    ]),
  ]));

  function doJoin() {
    if (joinCode.length < 4) { toast('Enter the room code', 'warn'); return; }
    setName(nameVal.v);
    sessionStorage.removeItem(HOST_KEY);
    navigate('/room/' + joinCode);
  }
}

/* ============================ Room ============================ */

export function renderRoom({ main, params }) {
  const code = params.code.toUpperCase();
  const isHost = sessionStorage.getItem(HOST_KEY) === code;
  sessionStorage.removeItem(HOST_KEY);

  const room = new Room({ isHost, code });
  let gameCtl = null, cd = null;
  let renderedPhase = null;
  let myLastRank = null;
  let playBuilt = false;

  const shell = el('div.view--stage', {}, el('div.room-shell', {}, el('div.room-connecting', {}, [
    el('div.spinner', { style: { width: '28px', height: '28px' } }),
    el('div.mt-4.muted', {}, isHost ? 'Opening room ' + code + '…' : 'Connecting to ' + code + '…'),
  ])));
  mount(main, shell);
  const host = shell.querySelector('.room-shell');

  room.on('notice', (t, k) => toast(t, k));
  room.on('closed', (reason) => { toast(reason || 'Room closed', 'err'); cleanup(); navigate('/rooms'); });
  room.on('state', (state) => onState(state));
  room.on('start', (payload) => onStart(payload));
  room.on('gameover', () => {}); // handled via state phase

  room.connect().catch((err) => {
    mount(host, el('div.room-connecting', {}, [
      el('div.rooms-emoji', {}, '📡'),
      el('h2', {}, "Couldn't join"),
      el('p.muted', {}, err.message || 'Connection failed.'),
      el('button.btn.btn--primary.mt-4', { onclick: () => navigate('/rooms') }, 'Back to rooms'),
    ]));
  });

  /* ---------- phase routing ---------- */
  function onState(state) {
    if (state.phase === 'playing') {
      if (!playBuilt) return; // wait for onStart to build the play UI
      updateLeaderboard(state);
      return;
    }
    if (state.phase !== renderedPhase || state.phase === 'lobby') {
      renderedPhase = state.phase;
      if (state.phase === 'lobby') renderLobby(state);
      else if (state.phase === 'gameover') renderGameOver(state);
    }
  }

  /* ---------- lobby ---------- */
  function renderLobby(state) {
    playBuilt = false;
    const me = state.players[room.me];
    const meta = GAME_META[state.game];
    const mode = matchDescriptor(state.game, state.format);
    const activePlayers = Object.values(state.players).filter((p) => p.status !== 'left');

    // Game picker — every MP-capable game.
    const gameCards = mpGames().map((m) => el('button', {
      class: 'game-pick' + (state.game === m.id ? ' active' : ''),
      disabled: !isHost,
      onclick: () => { A.click(); room.setGame(m.id); },
    }, [
      el('div.game-pick-emoji', { style: { background: m.soft } }, m.emoji),
      el('div.game-pick-name', {}, m.short),
    ]));

    // Format picker — the formats the chosen game supports.
    const formatCards = meta.mp.formats.map((fid) => {
      const f = FORMATS[fid];
      return el('button', {
        class: 'mode-pick' + (state.format === fid ? ' active' : ''),
        disabled: !isHost || meta.mp.formats.length < 2,
        onclick: () => { A.click(); room.setFormat(fid); },
      }, [
        el('div.mode-emoji', {}, f.emoji),
        el('div', {}, [el('b', {}, f.name), el('div.muted', { style: { fontSize: 'var(--fs-xs)' } }, f.sync)]),
      ]);
    });

    const playerRows = activePlayers
      .sort((a, b) => a.order - b.order)
      .map((p) => el('div.lobby-player', {}, [
        el('div.avatar', { style: { background: colorFor(p.id) } }, initials(p.name)),
        el('div', { style: { flex: '1' } }, [
          el('div.row.center.gap-2', {}, [
            el('b', {}, p.name + (p.id === room.me ? ' (you)' : '')),
            p.isHost ? el('span.badge.badge--brand', {}, 'Host') : null,
          ]),
        ]),
        p.ready || p.isHost
          ? el('span.badge.badge--brand', {}, el('span.dot'), 'Ready')
          : el('span.badge', {}, 'Not ready'),
      ]));

    mount(host, el('div.room-lobby', {}, [
      roomHeader(state),
      el('div.lobby-grid', {}, [
        el('div.card.card--pad', {}, [
          el('div.eyebrow', {}, 'Game'),
          el('div.game-picks.mt-4', {}, gameCards),
          el('div.eyebrow.mt-6', {}, 'Format'),
          el('div.mode-picks.mt-4', {}, formatCards),
          el('p.muted.mt-4', { style: { fontSize: 'var(--fs-sm)' } }, FORMATS[state.format].desc),
          isHost ? hostConfig(state) : null,
        ]),
        el('div.card.card--pad', {}, [
          el('div.row.between.center', {}, [
            el('div.eyebrow', {}, 'Players (' + activePlayers.length + '/' + (state.config.capacity || 8) + ')'),
          ]),
          el('div.lobby-players.mt-4', {}, playerRows),
          el('div.mt-6', {}, [
            el('button', {
              class: 'btn btn--block ' + ((me && me.ready) ? 'btn--ghost' : 'btn--primary'),
              onclick: () => { A.click(); room.toggleReady(); },
            }, (me && me.ready) ? '✓ Ready — tap to unready' : 'I\'m ready'),
            isHost ? el('button.btn.btn--dark.btn--block.mt-4', {
              disabled: !room.canStart(),
              onclick: () => { A.click(); room.startMatch(); },
            }, room.canStart() ? '▶ Start match' : (activePlayers.length < 2 ? 'Waiting for players…' : 'Waiting for everyone to ready…')) : el('p.muted.text-c.mt-4', { style: { fontSize: 'var(--fs-sm)' } }, 'Waiting for the host to start…'),
          ]),
        ]),
      ]),
    ]));
  }

  function hostConfig(state) {
    const showTimer = state.game === 'aim' && state.format === 'race';
    return el('div.host-config.mt-6', {}, [
      el('div.divider'),
      showTimer ? sliderRow('Round timer', state.config.turnTimer || 30, 15, 60, 5, 's', (v) => room.setConfig({ turnTimer: v })) : null,
      sliderRow('Max players', state.config.capacity || 8, 2, 8, 1, '', (v) => room.setConfig({ capacity: v })),
    ]);
  }

  function sliderRow(label, val, min, max, step, unit, onChange) {
    const out = el('b.mono', {}, val + unit);
    return el('div.field.mt-4', {}, [
      el('div.row.between', {}, [el('label', {}, label), out]),
      el('input.range', {
        type: 'range', min, max, step, value: val,
        oninput: (e) => { out.textContent = e.target.value + unit; onChange(Number(e.target.value)); },
      }),
    ]);
  }

  /* ---------- header (code + invite + leave) ---------- */
  function roomHeader(state) {
    return el('div.room-header', {}, [
      el('div', {}, [
        el('div.eyebrow', {}, 'Room code'),
        el('div.room-code', {}, code),
      ]),
      el('div.row.gap-2.wrap', {}, [
        el('button.btn.btn--sm', {
          onclick: async () => {
            try { await navigator.clipboard.writeText(room.inviteLink()); toast('Invite link copied', 'ok'); }
            catch { toast(room.inviteLink(), 'info', 5000); }
          },
        }, '🔗 Copy invite link'),
        el('button.btn.btn--sm.btn--ghost', { onclick: () => { cleanup(); navigate('/rooms'); } }, 'Leave'),
      ]),
    ]);
  }

  /* ---------- start a round: build play UI + run the local game ---------- */
  async function onStart(payload) {
    renderedPhase = 'playing';
    playBuilt = true;
    myLastRank = null;
    const mePlayer = room.state.players[room.me];
    const amActive = mePlayer && mePlayer.status === 'active';

    const stageArea = el('div.room-stage');
    const side = el('aside.room-side', {}, buildLeaderboard(room.state));
    const layout = el('div.room-play', {}, [stageArea, side]);
    mount(host, layout);

    if (!amActive) {
      renderSpectator(stageArea);
      return;
    }

    const factory = FACTORY[payload.game];
    gameCtl = factory(stageArea, {
      seed: payload.seed,
      config: payload.config,
      onProgress: (data) => room.reportProgress(data),
      onEnd: (result) => {
        room.reportResult(result);
        // Show a brief "waiting for others" over the finished stage
        showWaiting(stageArea, payload);
      },
    });
    cd = countdown(gameCtl.stage, { from: 3 });
    await cd.promise;
    gameCtl.start();
  }

  function showWaiting(stageArea, payload) {
    const note = el('div.play-waiting', {}, [
      el('div.spinner'),
      el('div.mt-4', {}, 'Locked in — waiting for the round to finish…'),
    ]);
    stageArea.appendChild(note);
  }

  function renderSpectator(stageArea) {
    mount(stageArea, el('div.spectator', {}, [
      el('div.rooms-emoji', {}, '👁️'),
      el('h2', {}, 'Spectating'),
      el('p.muted', {}, 'You\'re out — watch the survivors battle it out on the leaderboard.'),
    ]));
  }

  /* ---------- live leaderboard ---------- */
  function buildLeaderboard(state) {
    const d = matchDescriptor(state.game, state.format);
    return el('div.lb', {}, [
      el('div.lb-title', {}, [d.emoji + ' ' + d.gameName, state.round > 1 ? el('span.badge', {}, 'Round ' + state.round) : null]),
      el('div.lb-list', {}, leaderboardRows(state)),
    ]);
  }

  function leaderboardRows(state) {
    const mode = matchDescriptor(state.game, state.format);
    const players = Object.values(state.players).filter((p) => p.status !== 'left');
    const val = (p) => mode.rankBy === 'metric' ? (p.result ? p.result.metric : null) : (p[mode.rankBy] ?? 0);
    players.sort((a, b) => {
      if (a.status === 'eliminated' && b.status !== 'eliminated') return 1;
      if (b.status === 'eliminated' && a.status !== 'eliminated') return -1;
      return mode.better === 'lower' ? (val(a) ?? 1e9) - (val(b) ?? 1e9) : (val(b) ?? -1) - (val(a) ?? -1);
    });
    const max = Math.max(1, ...players.map((p) => Math.abs(val(p) || 0)));
    return players.map((p, i) => {
      const isMe = p.id === room.me;
      const done = p.done;
      const barW = mode.better === 'lower' ? 100 : Math.min(100, (Math.abs(val(p) || 0) / max) * 100);
      return el('div', { class: 'lb-row' + (isMe ? ' me' : '') + (p.status === 'eliminated' ? ' out' : '') }, [
        el('div.lb-rank', {}, p.status === 'eliminated' ? '✕' : String(i + 1)),
        el('div.lb-av', { style: { background: colorFor(p.id) } }, initials(p.name)),
        el('div.lb-main', {}, [
          el('div.lb-name', {}, p.name + (isMe ? ' (you)' : '')),
          el('div.lb-bar', {}, el('div.lb-fill', { style: { width: barW + '%', background: colorFor(p.id) } })),
        ]),
        el('div.lb-score', {}, scoreText(mode, p, done)),
      ]);
    });
  }

  function scoreText(mode, p, done) {
    if (mode.rankBy === 'metric') return p.result ? (p.result.detail?.disqualified ? 'DQ' : Math.round(p.result.metric) + 'ms') : (done ? '—' : '…');
    if (mode.rankBy === 'level') return 'L' + (p.level || 0);
    return (p.score || 0).toLocaleString();
  }

  function fullResultText(mode, p) {
    if (p.status === 'eliminated' && !p.result) return 'Eliminated';
    if (mode.rankBy === 'metric') return p.result ? (p.result.detail?.disqualified ? 'False start' : Math.round(p.result.metric) + ' ' + mode.unit) : '—';
    if (mode.rankBy === 'level') return 'Level ' + (p.level || (p.result ? p.result.metric : 0));
    return (p.score || (p.result ? p.result.score : 0)).toLocaleString() + ' ' + mode.unit;
  }

  function updateLeaderboard(state) {
    const list = host.querySelector('.lb-list');
    if (list) mount(list, ...leaderboardRows(state));
    const title = host.querySelector('.lb-title');
    const d = matchDescriptor(state.game, state.format);
    if (title) mount(title, d.emoji + ' ' + d.gameName, state.round > 1 ? el('span.badge', {}, 'Round ' + state.round) : null);

    // Rank-change audio cue for me
    const mine = Object.values(state.players).filter((p) => p.status !== 'left');
    const meRow = host.querySelectorAll('.lb-row');
    const myIndex = [...meRow].findIndex((r) => r.classList.contains('me'));
    if (myIndex >= 0) {
      const rank = myIndex + 1;
      if (myLastRank != null && rank !== myLastRank) {
        if (rank < myLastRank) A.rankUp(); else A.rankDown();
      }
      myLastRank = rank;
    }
  }

  /* ---------- game over ---------- */
  function renderGameOver(state) {
    playBuilt = false;
    gameCtl && gameCtl.destroy(); gameCtl = null;
    const mode = matchDescriptor(state.game, state.format);
    const ordered = state.ranking.map((id) => state.players[id]).filter(Boolean);
    const winner = state.players[state.winnerId];
    const iWon = state.winnerId === room.me;
    if (iWon) A.victory(); else A.defeat();

    const podium = ordered.slice(0, 3).map((p, i) => el('div', { class: 'podium p' + (i + 1) }, [
      el('div.podium-medal', {}, ['🥇', '🥈', '🥉'][i]),
      el('div.lb-av', { style: { background: colorFor(p.id), width: '46px', height: '46px' } }, initials(p.name)),
      el('div.podium-name', {}, p.name + (p.id === room.me ? ' (you)' : '')),
      el('div.muted', { style: { fontSize: 'var(--fs-sm)' } }, fullResultText(mode, p)),
    ]));

    mount(host, el('div.room-lobby', {}, [
      roomHeader(state),
      el('div.game-results', {}, el('div.results-card', { style: { width: 'min(620px,100%)' } }, [
        el('div.victory-banner', {}, iWon ? '🏆 You win!' : (winner ? winner.name + ' wins' : 'Match complete')),
        el('div.podium-row', {}, podium),
        ordered.length > 3 ? el('div.lb-list.mt-6', {}, ordered.slice(3).map((p, i) => el('div.lb-row', {}, [
          el('div.lb-rank', {}, ordinal(i + 4)),
          el('div.lb-av', { style: { background: colorFor(p.id) } }, initials(p.name)),
          el('div.lb-main', {}, el('div.lb-name', {}, p.name + (p.id === room.me ? ' (you)' : ''))),
          el('div.lb-score', {}, fullResultText(mode, p)),
        ]))) : null,
        el('div.results-actions', {}, [
          el('button.btn.btn--ghost', { onclick: () => { cleanup(); navigate('/rooms'); } }, 'Leave room'),
          isHost
            ? el('button.btn.btn--primary', { onclick: () => { A.click(); room.backToLobby(); } }, '↻ Rematch')
            : el('span.muted', {}, 'Waiting for host to rematch…'),
        ]),
      ])),
    ]));
  }

  function cleanup() {
    cd && cd.abort();
    gameCtl && gameCtl.destroy();
    room && room.leave();
  }

  return { cleanup };
}

/* ---------- helpers ---------- */
function initials(name) {
  const parts = (name || '?').trim().split(/\s+/);
  return (parts[0]?.[0] || '?').toUpperCase() + (parts[1]?.[0] || '').toUpperCase();
}
const PALETTE = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];
function colorFor(id) {
  let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
