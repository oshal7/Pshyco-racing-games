/* PeerJS transport wrapper for the serverless P2P room mesh.

   Topology: a star centred on the Host. The Host owns the room's PeerJS id
   (derived from the room code) and is the authoritative state engine; every
   other peer opens a single DataConnection to the Host. The public PeerJS
   broker is used only for the initial WebRTC handshake — all game state then
   streams directly peer-to-peer.

   Events emitted:
     'open'            (id)          our peer id is ready
     'peer:join'       (peerId, conn) a client connected (host only)
     'peer:leave'      (peerId)       a client disconnected
     'message'         (peerId, msg)  data received from peerId
     'host:open'                      connection to host established (client)
     'host:close'                     lost the host (client)
     'error'           (err)
*/

import { Emitter } from '../util/emitter.js';

const NS = 'focusbench-v1-';
const BROKER_TIMEOUT = 12000;

export function codeToPeerId(code) { return NS + code.toUpperCase(); }

/* By default we use PeerJS's free public broker for the WebRTC handshake.
   Deployments that prefer to run their own signaling server can point at it via
   localStorage 'fb.peerserver' = {"host","port","path","secure"} or a
   ?peer=host:port:path URL param — no code changes needed. */
function brokerOptions() {
  const base = { debug: 1 };
  try {
    const q = new URLSearchParams(location.search).get('peer');
    if (q) {
      const [host, port, path] = q.split(':');
      return { ...base, host, port: Number(port) || 443, path: path ? '/' + path.replace(/^\//, '') : '/', secure: location.protocol === 'https:' };
    }
    const raw = localStorage.getItem('fb.peerserver');
    if (raw) return { ...base, ...JSON.parse(raw) };
  } catch {}
  return base;
}

export class PeerSession extends Emitter {
  constructor({ isHost, code }) {
    super();
    this.isHost = isHost;
    this.code = code;
    this.peer = null;
    this.id = null;
    this.conns = new Map();   // peerId -> DataConnection (host: clients; client: {host})
    this.hostConn = null;
    this.destroyed = false;
  }

  /** Start the peer. Resolves when our id is registered with the broker. */
  start() {
    return new Promise((resolve, reject) => {
      if (typeof window.Peer !== 'function') {
        reject(new Error('PeerJS failed to load. Check your connection and reload.'));
        return;
      }
      const opts = brokerOptions();
      this.peer = this.isHost ? new window.Peer(codeToPeerId(this.code), opts) : new window.Peer(opts);

      const to = setTimeout(() => reject(new Error('Timed out reaching the signaling broker.')), BROKER_TIMEOUT);

      this.peer.on('open', (id) => {
        clearTimeout(to);
        this.id = id;
        this.emit('open', id);
        if (this.isHost) this._listenForClients();
        resolve(id);
      });

      this.peer.on('error', (err) => {
        clearTimeout(to);
        // 'unavailable-id' => a host with this room code already exists
        this.emit('error', err);
        if (!this.id) reject(err);
      });

      this.peer.on('disconnected', () => { if (!this.destroyed) this.peer.reconnect?.(); });
    });
  }

  _listenForClients() {
    this.peer.on('connection', (conn) => {
      conn.on('open', () => {
        this.conns.set(conn.peer, conn);
        this.emit('peer:join', conn.peer, conn);
      });
      conn.on('data', (data) => this.emit('message', conn.peer, data));
      conn.on('close', () => { this.conns.delete(conn.peer); this.emit('peer:leave', conn.peer); });
      conn.on('error', () => { this.conns.delete(conn.peer); this.emit('peer:leave', conn.peer); });
    });
  }

  /** Client: connect to the host. Resolves when the data channel is open. */
  connectToHost() {
    return new Promise((resolve, reject) => {
      const conn = this.peer.connect(codeToPeerId(this.code), { reliable: true, metadata: {} });
      const to = setTimeout(() => reject(new Error("Couldn't reach that room. Check the code and that the host is still online.")), BROKER_TIMEOUT);
      conn.on('open', () => {
        clearTimeout(to);
        this.hostConn = conn;
        this.conns.set('host', conn);
        conn.on('data', (data) => this.emit('message', 'host', data));
        conn.on('close', () => this.emit('host:close'));
        this.emit('host:open');
        resolve(conn);
      });
      conn.on('error', (err) => { clearTimeout(to); reject(err); });
    });
  }

  /** Host: broadcast to all clients (optionally excluding one). */
  broadcast(msg, exceptId = null) {
    for (const [pid, conn] of this.conns) {
      if (pid === exceptId) continue;
      try { conn.send(msg); } catch {}
    }
  }

  /** Send to a specific peer id (host) or to the host (client uses 'host'). */
  send(peerId, msg) {
    const conn = this.conns.get(peerId);
    if (conn) { try { conn.send(msg); } catch {} }
  }

  /** Client convenience: send to host. */
  toHost(msg) { if (this.hostConn) { try { this.hostConn.send(msg); } catch {} } }

  destroy() {
    this.destroyed = true;
    try { this.conns.forEach((c) => c.close()); } catch {}
    try { this.peer && this.peer.destroy(); } catch {}
    this.conns.clear();
  }
}
